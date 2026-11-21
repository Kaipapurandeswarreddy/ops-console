import React, { useState, useMemo, useEffect, useCallback, useRef } from 'react';
import { HStack } from '@astryxdesign/core/HStack';
import { VStack } from '@astryxdesign/core/VStack';
import { StackItem } from '@astryxdesign/core/Stack';
import { Button } from '@astryxdesign/core/Button';
import { Text } from '@astryxdesign/core/Text';
import { Badge } from '@astryxdesign/core/Badge';
import { Switch } from '@astryxdesign/core/Switch';
import { Dialog, DialogHeader } from '@astryxdesign/core/Dialog';
import { TextInput } from '@astryxdesign/core/TextInput';
import { pixel } from '@astryxdesign/core/Table';
import { api } from '../api.js';
import { Panel, PageHeader, KpiCard, Segmented, DataTable, DetailRow, fmtMoney, sound } from '../ui.jsx';
import { AreaChart, BarChart, Donut, ChartLegend } from '../charts.jsx';
import * as I from '../icons.jsx';
import { hue } from '../data.js';
import { useAdminAnalytics, chartSeries, changePct, percent, updatedTime } from './adminAnalytics.js';

export function Analytics() {
  const [range, setRange] = useState('14d');
  const [metric, setMetric] = useState('rides');
  const [compare, setCompare] = useState(true);
  const { data, error, loading, refresh } = useAdminAnalytics('/api/v2/admin/analytics/summary', range);
  const series = data ? chartSeries(data) : null;
  const totals = data?.totals;
  const main = metric === 'rides' ? series?.rides : series?.revenue;
  const cmp = metric === 'rides' ? series?.prevRides : series?.prevRevenue;

  return (
    <VStack gap={4}>
      <PageHeader eyebrow="Insights" title="Analytics" subtitle="Bookings in the selected IST days, including today. Completed fares are grouped by booking date."
        endpoint="POST /api/v2/admin/analytics/summary" ready
        actions={<HStack gap={2} vAlign="center" wrap="wrap">
          <Segmented value={metric} onChange={(v) => { setMetric(v); sound.play('tap'); }} options={[{ value: 'rides', label: 'Rides' }, { value: 'revenue', label: 'Revenue' }]} />
          <Segmented value={range} onChange={(v) => { setRange(v); sound.play('tap'); }} options={[{ value: '7d', label: '7 days' }, { value: '14d', label: '14 days' }, { value: '30d', label: '30 days' }]} />
          <Button label={loading ? 'Refreshing…' : 'Refresh'} size="sm" variant="secondary" isDisabled={loading} icon={<I.IRefresh size={15} />} onClick={refresh} />
        </HStack>} />

      {error && <Panel title="Could not refresh analytics"><HStack gap={3} wrap="wrap" vAlign="center"><Text role="alert" style={{ color: 'var(--color-error)' }}>{error}{data ? ' · Showing the last successful update.' : ''}</Text><Button label="Retry" size="sm" variant="secondary" isDisabled={loading} onClick={refresh} /></HStack></Panel>}
      {!data ? (!error && <Panel title="Analytics"><Text type="supporting" role="status">Loading analytics…</Text></Panel>) : (
        <>
          <Text type="supporting" size="sm">Updated {updatedTime(data.generated_at)} IST · Refreshes every 30 seconds while visible · Comparison includes today's partial day against a full previous period</Text>
          {totals.rides === 0 && <Panel title="No bookings in this period"><Text type="supporting">Choose a longer range to view older rides. No demo data is shown.</Text></Panel>}
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit,minmax(200px,1fr))', gap: 16 }}>
            <KpiCard label={`Bookings · ${range}`} value={totals.rides.toLocaleString('en-IN')} delta={changePct(totals.rides, data.prev_totals.rides)} deltaLabel="vs previous period" spark={series.rides.map((d) => d.value)} color={hue(0)} icon={I.IActivity} delay={1} />
            <KpiCard label={`Completed gross fares · ${range}`} value={fmtMoney(totals.revenue)} delta={changePct(totals.revenue, data.prev_totals.revenue)} deltaLabel="vs previous period" spark={series.revenue.map((d) => d.value)} color={hue(2)} icon={I.IRupee} delay={2} />
            <KpiCard label="Avg completed fare" value={totals.avg_fare_completed == null ? '—' : fmtMoney(totals.avg_fare_completed)} color={hue(1)} icon={I.IWallet} delay={3} />
            <KpiCard label="Completion · finished rides" value={percent(totals.completion_rate_pct)} color={hue(6)} icon={I.ICheck} delay={4} />
          </div>

          <Panel title={metric === 'rides' ? 'Booking volume' : 'Completed fares by booking day'} subtitle={`Last ${data.days} IST days; dashed line is the previous ${data.days} days`} className="lg-rise lg-rise-2"
            action={<Switch label="Compare previous" value={compare} onChange={(v) => { setCompare(v); sound.play('toggle'); }} />}>
            <AreaChart data={main} compare={compare ? cmp : null} color={metric === 'rides' ? hue(0) : hue(2)} height={280} valueFmt={metric === 'revenue' ? (v) => `₹${Math.round(v).toLocaleString('en-IN')}` : (v) => v} />
          </Panel>

          <div className="lg-dash-2col">
            <Panel title="Demand by hour" subtitle="Total bookings by hour · Indian Standard Time" className="lg-rise lg-rise-3">
              <BarChart data={series.byHour} height={240} colors={series.byHour.map((_, i) => hue(i % 8, 85, 58))} />
            </Panel>
            <Panel title="Patient condition" subtitle="Latest recorded level, including unrecorded bookings" className="lg-rise lg-rise-3">
              {series.byCondition.length ? <BarChart data={series.byCondition} horizontal /> : <Text type="supporting">No condition data in this period.</Text>}
            </Panel>
          </div>

          <div className="lg-dash-grid">
            <Panel title="Cancellation reasons" subtitle={`${totals.cancelled} cancelled bookings · counts, not percentages`} className="lg-rise lg-rise-4">
              {series.cancelReasons.length ? <BarChart data={series.cancelReasons} horizontal /> : <Text type="supporting">No cancellations in this period.</Text>}
            </Panel>
            <VStack gap={4}>
              <Panel title="Bookings by ambulance type" subtitle="Requested type, not online fleet units" className="lg-rise lg-rise-4">
                {series.byType.length ? <HStack gap={4} vAlign="center" hAlign="center" wrap="wrap"><Donut data={series.byType} size={160} thickness={22} centerValue={totals.rides} centerLabel="bookings" /><StackItem size="fill" style={{ minWidth: 130 }}><ChartLegend data={series.byType} /></StackItem></HStack> : <Text type="supporting">No bookings in this period.</Text>}
              </Panel>
              <Panel title="Ride status" subtitle="Current status of bookings in the selected period" className="lg-rise lg-rise-5">
                {series.byStatus.length ? <HStack gap={4} vAlign="center" hAlign="center" wrap="wrap"><Donut data={series.byStatus} size={160} thickness={22} centerValue={totals.rides} centerLabel="bookings" /><StackItem size="fill" style={{ minWidth: 130 }}><ChartLegend data={series.byStatus} /></StackItem></HStack> : <Text type="supporting">No bookings in this period.</Text>}
              </Panel>
            </VStack>
          </div>
          <Text type="supporting" size="sm">Completion rate = completed ÷ (completed + cancelled). Average fare includes completed rides only. Gross fares are before referral credits, not payment settlements.</Text>
        </>
      )}
    </VStack>
  );
}

const HOSPITAL_API = '/api/v2/admin/hospital';

function serviceAreaTime(value, fallback = 'Not recorded') {
  if (!value) return fallback;
  const date = new Date(value);
  // Go's zero time is returned for areas that have not been fetched.
  return Number.isFinite(date.getTime()) && date.getUTCFullYear() > 1
    ? date.toLocaleString('en-IN') : fallback;
}

function serviceAreaPayload(form) {
  const name = form.name.trim();
  if (!name) throw new Error('Enter a service area name.');
  const number = (key, label, min, max, integer = false) => {
    const text = form[key].trim();
    const value = Number(text);
    const decimal = /^[+-]?(?:\d+(?:\.\d*)?|\.\d+)(?:e[+-]?\d+)?$/i.test(text);
    if (!text || !decimal || !Number.isFinite(value) || value < min || value > max || (integer && !Number.isInteger(value))) {
      throw new Error(`${label} must be ${integer ? 'an integer' : 'a number'} from ${min} to ${max}.`);
    }
    return value;
  };
  const lat = number('lat', 'Latitude', -90, 90);
  const lng = number('lng', 'Longitude', -180, 180);
  if (lat === 0 || lng === 0) {
    throw new Error('The backend currently rejects zero latitude or longitude. Areas centred exactly on the equator or prime meridian cannot be saved.');
  }
  return {
    name, lat, lng,
    radius_km: number('radius_km', 'Radius (km)', 1, 60),
    max_per_category: number('max_per_category', 'Maximum per category', 5, 60, true),
    enabled: form.enabled,
  };
}

export function Cities() {
  const [cities, setCities] = useState(null);
  const [loading, setLoading] = useState(true);
  const [listError, setListError] = useState('');
  const [syncStatus, setSyncStatus] = useState(null);
  const [statusError, setStatusError] = useState('');
  const [awaitingSync, setAwaitingSync] = useState(false);
  const [dialog, setDialog] = useState(null);
  const [form, setForm] = useState({});
  const [dialogError, setDialogError] = useState('');
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState('');
  const lifecycle = useRef(0);
  const listRequest = useRef(null);
  const statusRequest = useRef(null);
  const lastStatus = useRef(null);
  const statusRevision = useRef(0);
  const refreshStatus = useRef(() => {});
  const saving = useRef(false);
  const startingSync = useRef(false);

  const load = useCallback(async () => {
    const generation = lifecycle.current;
    // Queue a fresh read after an in-flight read, including after a mutation.
    while (listRequest.current) await listRequest.current;
    if (generation !== lifecycle.current) return;
    setLoading(true);
    setListError('');
    const request = api(`${HOSPITAL_API}/cities/list`)
      .then((list) => {
        if (!Array.isArray(list)) throw new Error('Unexpected service area list response.');
        if (generation === lifecycle.current) setCities(list);
      })
      .catch((error) => {
        if (generation === lifecycle.current) setListError(error.message || 'Could not load service areas.');
      })
      .finally(() => {
        if (listRequest.current === request) listRequest.current = null;
        if (generation === lifecycle.current) setLoading(false);
      });
    listRequest.current = request;
    await request;
  }, []);

  useEffect(() => {
    lifecycle.current += 1;
    let stopped = false;
    let timer;
    let checking = false;
    let checkAgain = false;

    const poll = async () => {
      if (stopped) return;
      clearTimeout(timer);
      if (checking) { checkAgain = true; return; }
      checking = true;
      const revision = statusRevision.current;
      let request;
      try {
        if (statusRequest.current) await statusRequest.current.catch(() => {});
        if (stopped) return;
        request = api(`${HOSPITAL_API}/city/sync/status`);
        statusRequest.current = request;
        const status = await request;
        if (stopped || startingSync.current || revision !== statusRevision.current) return;
        if (!status || typeof status.running !== 'boolean') throw new Error('Unexpected sync status response.');
        const previous = lastStatus.current;
        lastStatus.current = status;
        setSyncStatus(status);
        setStatusError('');
        setAwaitingSync(false);
        if (previous && !status.running && (previous.running || previous.updated_at !== status.updated_at)) {
          void load();
        }
      } catch (error) {
        if (!stopped && !startingSync.current && revision === statusRevision.current) {
          setStatusError(error.message || 'Could not retrieve sync status.');
        }
      } finally {
        if (statusRequest.current === request) statusRequest.current = null;
        checking = false;
        if (!stopped) {
          timer = setTimeout(poll, checkAgain ? 0 : 5000);
          checkAgain = false;
        }
      }
    };

    refreshStatus.current = () => {
      statusRevision.current += 1;
      void poll();
    };
    const resume = () => {
      if (document.visibilityState === 'hidden') return;
      refreshStatus.current();
      void load();
    };
    void load();
    void poll();
    window.addEventListener('online', resume);
    window.addEventListener('focus', resume);
    document.addEventListener('visibilitychange', resume);
    return () => {
      stopped = true;
      lifecycle.current += 1;
      clearTimeout(timer);
      refreshStatus.current = () => {};
      window.removeEventListener('online', resume);
      window.removeEventListener('focus', resume);
      document.removeEventListener('visibilitychange', resume);
    };
  }, [load]);

  const openDialog = (type, city = null) => {
    if (saving.current) return;
    setDialogError('');
    setNotice('');
    setDialog({ type, city });
    if (type === 'add' || type === 'edit') {
      setForm({
        name: city?.name ?? '',
        lat: city?.lat == null ? '' : String(city.lat),
        lng: city?.lng == null ? '' : String(city.lng),
        radius_km: city?.radius_m == null ? '' : String(city.radius_m / 1000),
        max_per_category: String(city?.max_per_category ?? 40),
        enabled: city ? city.enabled : true,
      });
    }
  };
  const closeDialog = () => { if (!saving.current) setDialog(null); };
  const setField = (key) => (value) => {
    if (!saving.current) setForm((current) => ({ ...current, [key]: value }));
  };
  const syncBlocked = !syncStatus || !!statusError || syncStatus.running || awaitingSync;

  const submit = async (event) => {
    event.preventDefault();
    if (!dialog || saving.current) return;
    const { type, city } = dialog;
    const isSync = type === 'sync';
    let body;
    try {
      if (type === 'add' || type === 'edit') {
        body = serviceAreaPayload(form);
        if (type === 'edit') body._id = city._id;
      } else if (isSync) {
        if (!city.enabled) throw new Error('Enable this service area before syncing.');
        if (syncBlocked) throw new Error('Sync is unavailable while another sync is running or server status is unknown.');
        body = { id: city._id };
      } else {
        body = { _id: city._id };
      }
    } catch (error) {
      setDialogError(error.message);
      return;
    }

    const generation = lifecycle.current;
    saving.current = true;
    setBusy(true);
    setDialogError('');
    if (isSync) {
      startingSync.current = true;
      statusRevision.current += 1;
      setSyncStatus(null);
      setStatusError('');
    }
    try {
      const path = isSync ? '/city/sync' : `/cities/${type === 'edit' ? 'update' : type}`;
      await api(`${HOSPITAL_API}${path}`, { body });
      if (generation !== lifecycle.current) return;
      setDialog(null);
      if (isSync) {
        // 202 only acknowledges the request; completion comes from status polling.
        setAwaitingSync(true);
      } else {
        setNotice(`Service area ${type === 'add' ? 'added' : type === 'edit' ? 'updated' : 'deleted'}.`);
        await load();
      }
    } catch (error) {
      if (generation === lifecycle.current) {
        setDialogError(isSync
          ? `${error.message || 'Could not confirm sync start.'} ${error.status === 409 ? 'Another sync is running.' : 'The request may not have started.'} Check the refreshed server status before retrying.`
          : error.message || 'Could not save the service area.');
      }
    } finally {
      saving.current = false;
      startingSync.current = false;
      if (generation === lifecycle.current) {
        setBusy(false);
        if (isSync) refreshStatus.current();
      }
    }
  };

  const columns = [
    { key: 'name', header: 'Service area', width: pixel(240), render: (city) => (
      <VStack gap={0.5}>
        <Text weight="semibold">{city.name}</Text>
        <Text type="code" size="sm">{city._id}</Text>
      </VStack>
    ) },
    { key: 'lat', header: 'Centre (lat, lng)', width: pixel(185), render: (city) => `${city.lat}, ${city.lng}` },
    { key: 'radius_m', header: 'Radius (km)', width: pixel(110), render: (city) => city.radius_m / 1000 },
    { key: 'max_per_category', header: 'Max / category', width: pixel(130) },
    { key: 'last_fetched', header: 'Last fetched', width: pixel(200), render: (city) => serviceAreaTime(city.last_fetched) },
    { key: 'enabled', header: 'Status', width: pixel(100), render: (city) => <Badge label={city.enabled ? 'Enabled' : 'Disabled'} variant={city.enabled ? 'success' : 'neutral'} /> },
    { key: 'actions', header: 'Actions', width: pixel(230), render: (city) => (
      <HStack gap={1}>
        <Button label="Edit" size="sm" variant="ghost" isDisabled={busy || loading} onClick={() => openDialog('edit', city)} />
        <Button label="Delete" size="sm" variant="ghost" isDisabled={busy || loading} onClick={() => openDialog('delete', city)} />
        <Button label="Sync" size="sm" variant="secondary" isDisabled={busy || loading || !city.enabled || syncBlocked} onClick={() => openDialog('sync', city)} />
      </HStack>
    ) },
  ];
  const completedAt = serviceAreaTime(syncStatus?.updated_at, '');
  const syncLabel = statusError ? 'Status unavailable' : !syncStatus ? 'Checking status'
    : syncStatus.running ? 'Running' : syncStatus.error ? 'Failed'
      : syncStatus.city_id && completedAt ? 'Completed' : 'Idle';
  const syncArea = cities?.find((city) => city._id === syncStatus?.city_id);
  const editing = dialog?.type === 'add' || dialog?.type === 'edit';
  const dialogTitle = dialog?.type === 'add' ? 'Add service area' : dialog?.type === 'edit' ? 'Edit service area'
    : dialog?.type === 'delete' ? 'Delete service area?' : 'Sync hospitals from Google?';

  return (
    <VStack gap={4}>
      <PageHeader eyebrow="Insights" title="Hospital service areas"
        subtitle="Configure the areas used to discover and sync hospitals from Google."
        endpoint="POST /api/v2/admin/hospital/cities/list" ready
        actions={<>
          <Button label={loading ? 'Refreshing…' : 'Refresh'} size="sm" variant="secondary" isDisabled={busy || loading}
            onClick={() => { void load(); refreshStatus.current(); }} />
          <Button label="Add service area" size="sm" variant="primary" isDisabled={busy} onClick={() => openDialog('add')} />
        </>} />

      {notice && <div role="status"><Text style={{ color: 'var(--color-success)' }}>{notice}</Text></div>}
      <Panel title="Hospital sync" subtitle="Server status refreshes every 5 seconds. Only one service area can sync at a time."
        action={<Badge label={syncLabel} variant={statusError || syncStatus?.error ? 'error' : syncStatus?.running ? 'info' : 'neutral'} />}>
        <VStack gap={2}>
          {awaitingSync && <Text>Sync request accepted. Waiting for server status; completion is not yet confirmed.</Text>}
          {statusError ? (
            <div role="alert">
              <Text style={{ color: 'var(--color-error)' }}>{statusError} Status is unknown; sync is disabled until a status check succeeds.</Text>
              <Button label="Retry status" size="sm" variant="secondary" onClick={() => refreshStatus.current()} />
            </div>
          ) : !syncStatus ? <Text type="supporting">Checking server sync status…</Text> : (
            <>
              {syncStatus.city_id && <DetailRow label="Service area">{syncArea ? `${syncArea.name} · ${syncStatus.city_id}` : syncStatus.city_id}</DetailRow>}
              {syncStatus.running ? <Text>Sync is running on the server. You can leave this page and return to check its status.</Text> : (
                <>
                  {syncStatus.error ? <div role="alert"><Text style={{ color: 'var(--color-error)' }}>Sync failed: {syncStatus.error}</Text></div>
                    : syncStatus.city_id && completedAt ? <Text>Sync completed. Hospitals changed: {syncStatus.changed ?? 'Not reported'}.</Text>
                      : <Text type="supporting">No completed sync is recorded in the current server status.</Text>}
                  {completedAt && <DetailRow label="Status updated">{completedAt}</DetailRow>}
                </>
              )}
            </>
          )}
          <Text type="supporting" size="sm">Sync uses Google API requests and writes hospital records. Disabled areas cannot be synced.</Text>
        </VStack>
      </Panel>

      <Panel title="Defined service areas" subtitle={cities ? `${cities.length} service areas` : undefined} pad={0}>
        {listError && <div role="alert" style={{ padding: 16 }}>
          <Text style={{ color: 'var(--color-error)' }}>{listError} {cities ? 'Previously loaded data is shown.' : ''}</Text>
          <Button label="Retry list" size="sm" variant="secondary" isDisabled={busy || loading} onClick={() => void load()} />
        </div>}
        {loading && <div role="status" style={{ padding: 16 }}><Text type="supporting">Loading service areas…</Text></div>}
        {cities && <DataTable data={cities} columns={columns} idKey="_id" empty="No service areas defined. Add an area to get started." />}
      </Panel>

      {dialog && <Dialog isOpen onOpenChange={(open) => { if (!open) closeDialog(); }} width={520} purpose={busy ? 'required' : 'form'} label={dialogTitle}>
        <form onSubmit={submit} noValidate>
          <VStack gap={4}>
            <DialogHeader title={dialogTitle} subtitle={dialog.city?.name} onOpenChange={(open) => { if (!open) closeDialog(); }} />
            {editing ? <VStack gap={3} padding={1}>
              <TextInput label="Name" value={form.name} onChange={setField('name')} isRequired isDisabled={busy} width="100%" />
              <TextInput label="Latitude (−90 to 90)" value={form.lat} onChange={setField('lat')} isRequired isDisabled={busy} width="100%" />
              <TextInput label="Longitude (−180 to 180)" value={form.lng} onChange={setField('lng')} isRequired isDisabled={busy} width="100%" />
              <Text type="supporting" size="sm">The backend currently rejects 0 for either coordinate, including the equator and prime meridian. Do not substitute an approximate coordinate to bypass this restriction.</Text>
              <TextInput label="Radius (km, 1–60)" value={form.radius_km} onChange={setField('radius_km')} inputMode="decimal" isRequired isDisabled={busy} width="100%" />
              <TextInput label="Maximum per category (integer, 5–60)" value={form.max_per_category} onChange={setField('max_per_category')} inputMode="numeric" isRequired isDisabled={busy} width="100%" />
              <Switch label="Enabled for hospital syncing" value={form.enabled} onChange={setField('enabled')} isDisabled={busy} />
              <Text type="supporting" size="sm">Saving the definition does not start a sync.</Text>
            </VStack> : dialog.type === 'delete' ? (
              <Text>Delete “{dialog.city.name}”? This removes only the service area definition. Existing hospitals are not deleted, and a running sync is not cancelled. This cannot be undone.</Text>
            ) : (
              <VStack gap={2}>
                <Text>Sync hospitals for “{dialog.city.name}” within {dialog.city.radius_m / 1000} km, with a maximum of {dialog.city.max_per_category} per category?</Text>
                <Text>This sends Google API requests, which may incur charges, and creates or updates hospital records. The work continues on the server after you leave this page.</Text>
                {syncBlocked && <Text type="supporting">Sync is unavailable while another sync is running or server status is unknown.</Text>}
              </VStack>
            )}
            {dialogError && <div role="alert"><Text style={{ color: 'var(--color-error)' }}>{dialogError}</Text></div>}
            <HStack gap={2} hAlign="end" padding={1}>
              <Button label="Cancel" type="button" variant="ghost" isDisabled={busy} onClick={closeDialog} />
              <Button label={busy ? 'Submitting…' : editing ? 'Save service area' : dialog.type === 'delete' ? 'Delete service area' : 'Start sync'}
                type="submit" variant={dialog.type === 'delete' ? 'destructive' : 'primary'} isDisabled={busy || (dialog.type === 'sync' && syncBlocked)} />
            </HStack>
          </VStack>
        </form>
      </Dialog>}
    </VStack>
  );
}