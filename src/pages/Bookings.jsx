import React, { useState, useEffect, useMemo, useCallback, useRef } from 'react';
import { HStack } from '@astryxdesign/core/HStack';
import { VStack } from '@astryxdesign/core/VStack';
import { StackItem } from '@astryxdesign/core/Stack';
import { Button } from '@astryxdesign/core/Button';
import { IconButton } from '@astryxdesign/core/IconButton';
import { Badge } from '@astryxdesign/core/Badge';
import { Text } from '@astryxdesign/core/Text';
import { Selector } from '@astryxdesign/core/Selector';
import { pixel } from '@astryxdesign/core/Table';
import { api, apiWithMeta } from '../api.js';
import { useCentrifugeChannel } from '../adminSocket.js';
import { getCachedPage, setCachedPage } from '../cache/db.js';
import { PageHeader, GlassCard, DataTable, DetailDrawer, DetailRow, SearchField, useSortFilter, fmtMoney, fmtTime, fmtDate, sound, InitialsAvatar, EmptyState } from '../ui.jsx';
import * as I from '../icons.jsx';

const STATUS_META = {
  SEARCHING: { label: 'Searching', variant: 'warning' },
  ASSIGNED: { label: 'Assigned', variant: 'info' },
  ARRIVED: { label: 'Arrived', variant: 'cyan' },
  IN_PROGRESS: { label: 'In progress', variant: 'orange' },
  COMPLETED: { label: 'Completed', variant: 'success' },
  CANCELLED: { label: 'Cancelled', variant: 'error' },
};
const STATUS_OPTS = [{ value: '', label: 'All statuses' }, ...Object.keys(STATUS_META).map((s) => ({ value: s, label: STATUS_META[s].label }))];
const shortId = (id) => (id || '').slice(0, 8).toUpperCase();

export default function Bookings() {
  const { sort, onSort, query, setQuery, apply } = useSortFilter({ key: 'time.created_at', dir: 'desc' });
  const [status, setStatus] = useState('');
  const [drawerId, setDrawerId] = useState(null);
  const [rides, setRides] = useState(null);
  const [skip, setSkip] = useState(0);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [liveDetail, setLiveDetail] = useState(null);
  const request = useRef(null);
  const serverTimeRef = useRef('');
  const ridesRef = useRef(null);
  ridesRef.current = rides;
  const summaryDrawer = rides?.find((r) => r._id === drawerId) || null;
  const drawer = liveDetail?.ride?._id === drawerId
    ? { ...summaryDrawer, ...liveDetail.ride }
    : summaryDrawer;

  const load = useCallback(async (force = false) => {
    request.current?.abort();
    const controller = new AbortController();
    request.current = controller;
    setBusy(true); setError('');
    const isImmutableFilter = status === 'COMPLETED' || status === 'CANCELLED';
    const cacheKey = isImmutableFilter ? `bookings:${status}:${skip}` : '';
    const cacheTTL = skip > 0 ? 15 * 60 * 1000 : 3 * 60 * 1000;
    try {
      if (cacheKey && !force) {
        const cached = await getCachedPage(cacheKey, cacheTTL);
        if (cached && !controller.signal.aborted) {
          setRides(cached.data || []);
          setBusy(false);
          return;
        }
      }
      const { data, serverTime } = await apiWithMeta('/api/v2/admin/rides/list', {
        body: { status, limit: 100, skip },
        signal: controller.signal,
      });
      if (!controller.signal.aborted) {
        if (serverTime) serverTimeRef.current = serverTime;
        const list = data || [];
        if (cacheKey) await setCachedPage(cacheKey, list, list.length);
        setRides(list);
      }
    } catch (e) {
      if (!controller.signal.aborted) setError(e.message || 'Failed to load rides');
    } finally {
      if (!controller.signal.aborted) setBusy(false);
    }
  }, [status, skip]);

  // Delta sync fetches only rides updated since the last server cursor.
  const deltaSync = useCallback(async () => {
    if (skip !== 0 || !serverTimeRef.current) {
      if (skip === 0) load();
      return;
    }
    try {
      const { data, serverTime } = await apiWithMeta('/api/v2/admin/rides/list', {
        body: { status: '', limit: 100, skip: 0, updated_since: serverTimeRef.current },
      });
      if (serverTime) serverTimeRef.current = serverTime;
      if (!Array.isArray(data) || data.length === 0) return;
      setRides((prev) => {
        if (!prev) return prev;
        const byId = new Map(prev.map((r) => [r._id, r]));
        for (const item of data) {
          if (status && item.status !== status) {
            byId.delete(item._id);
          } else {
            byId.set(item._id, item);
          }
        }
        return Array.from(byId.values())
          .sort((a, b) => (Date.parse(b.time?.created_at) || 0) - (Date.parse(a.time?.created_at) || 0))
          .slice(0, 100);
      });
    } catch {
      // Keep current list on transient delta error; next event or manual refresh recovers.
    }
  }, [skip, status, load]);

  useEffect(() => {
    serverTimeRef.current = '';
    setRides(null);
    load();
    return () => { request.current?.abort(); };
  }, [load]);

  const onActivityMessage = useCallback((message) => {
    if (message?.type !== 'ADMIN_ACTIVITY') return;
    const ch = message.payload?.channel;
    const payload = message.payload?.payload || {};
    if (!ch || !ch.startsWith('ride:')) return;

    const rid = payload.ride_id;
    const nextStatus = payload.status || (ch === 'ride:completed' ? 'COMPLETED' : ch === 'ride:cancelled' ? 'CANCELLED' : ch === 'ride:arrived' ? 'ARRIVED' : ch === 'ride:started' ? 'IN_PROGRESS' : ch === 'ride:accepted' ? 'ASSIGNED' : ch === 'ride:requested' ? 'SEARCHING' : '');
    if (rid && nextStatus) {
      const exists = Boolean(ridesRef.current?.some((r) => r._id === rid));
      if (exists) {
        setRides((prev) => {
          if (!prev) return prev;
          if (status && nextStatus !== status) {
            return prev.filter((r) => r._id !== rid);
          }
          return prev.map((r) => (r._id === rid ? { ...r, status: nextStatus } : r));
        });
      } else if (skip === 0) {
        deltaSync();
      }
    } else if (skip === 0) {
      deltaSync();
    }
  }, [status, skip, deltaSync]);

  useCentrifugeChannel('admin:activity', onActivityMessage, deltaSync);

  // Hydrate full ride details (polyline, condition history) on drawer open,
  // then dynamically subscribe to ride:<id> over the shared Centrifuge socket.
  const loadLiveDetail = useCallback(async (id, signal) => {
    try {
      const detail = await api(`/api/v2/admin/rides/${id}/live`, { method: 'GET', signal });
      if (!signal?.aborted) setLiveDetail(detail);
    } catch {
      // Drawer still displays summary fields from the list row if live fetch fails.
    }
  }, []);

  useEffect(() => {
    if (!drawerId) {
      setLiveDetail(null);
      return undefined;
    }
    const controller = new AbortController();
    loadLiveDetail(drawerId, controller.signal);
    return () => controller.abort();
  }, [drawerId, loadLiveDetail]);

  const onRideChannelMessage = useCallback((message) => {
    if (!drawerId) return;
    const payload = message?.payload || {};
    if (message?.type === 'RIDE_UPDATE') {
      setLiveDetail((cur) => cur?.ride ? { ...cur, ride: { ...cur.ride, status: payload.status || cur.ride.status } } : cur);
    } else if (['CONDITION_UPDATE', 'SOS_ALERT', 'SAFETY_ALERT_UPDATED'].includes(message?.type)) {
      loadLiveDetail(drawerId);
    }
  }, [drawerId, loadLiveDetail]);

  useCentrifugeChannel(drawerId ? `ride:${drawerId}` : null, onRideChannelMessage);

  const filtered = useMemo(() => {
    const rows = rides || [];
    return apply(rows, ['user_name', 'user_mobile', 'pickup_address', 'drop_address', 'driver_name', 'hospital_name', 'amb_type_name', '_id', 'status']);
  }, [rides, apply]);

  const columns = [
    { key: '_id', header: 'Ride', sortable: true, width: pixel(110), render: (r) => (
      <button type="button" onClick={() => { sound.play('open'); setDrawerId(r._id); }} style={{ background: 'none', border: 0, cursor: 'pointer', font: 'inherit', fontWeight: 600, color: 'var(--color-text-accent)', padding: 0 }}>#{shortId(r._id)}</button>
    )},
    { key: 'user_name', header: 'Patient', sortable: true, render: (r) => (
      <HStack gap={2} vAlign="center"><InitialsAvatar name={r.user_name || '—'} size="sm" /><VStack gap={0}><Text size="sm" weight="medium">{r.user_name || 'Unknown user'}</Text><Text type="supporting" size="sm">{r.user_mobile || r.user_id?.slice(0, 8)}</Text></VStack></HStack>
    )},
    { key: 'pickup_address', header: 'Route', render: (r) => (
      <HStack gap={1} vAlign="center"><Text size="sm" maxLines={1}>{r.pickup_address || '—'}</Text><span style={{ color: 'var(--color-text-secondary)', display: 'inline-flex' }}><I.IArrowRight size={13} /></span><Text size="sm" maxLines={1}>{r.drop_address || r.hospital_name || '—'}</Text></HStack>
    )},
    { key: 'amb_type_name', header: 'Type', sortable: true, width: pixel(110), render: (r) => <Badge label={r.amb_type_name || '—'} variant="neutral" /> },
    { key: 'status', header: 'Status', sortable: true, width: pixel(130), render: (r) => { const m = STATUS_META[r.status] || { label: r.status, variant: 'neutral' }; return <Badge label={m.label} variant={m.variant} />; } },
    { key: 'fare.total', header: 'Fare', sortable: true, align: 'end', width: pixel(100), render: (r) => <Text type="code" size="sm">{r.fare?.total != null ? fmtMoney(r.fare.total) : '—'}</Text> },
    { key: 'time.created_at', header: 'Created', sortable: true, width: pixel(110), render: (r) => <Text type="supporting" size="sm" className="lg-tnum">{fmtTime(r.time?.created_at)}</Text> },
    { key: '__act', header: '', width: pixel(56), align: 'end', render: (r) => (
      <IconButton label={`Details for ride ${r._id}`} icon={<I.IMore size={17} />} variant="ghost" size="sm" onClick={() => { sound.play('open'); setDrawerId(r._id); }} />
    )},
  ];

  return (
    <VStack gap={4}>
      <PageHeader eyebrow="Operations" title="Bookings" subtitle="Every ambulance ride, live from the backend — search, filter and inspect."
        endpoint="POST /api/v2/admin/rides/list" ready
        actions={<Button label="Refresh" variant="secondary" icon={<I.IRefresh size={16} />} isDisabled={busy} onClick={() => load(true)} />} />

      <GlassCard padding={3} className="lg-rise lg-rise-1">
        <HStack gap={3} vAlign="center" wrap="wrap">
          <SearchField value={query} onChange={setQuery} placeholder="Search patient, driver, hospital…" width={280} />
          <Selector label="Status filter" options={STATUS_OPTS} value={status} onChange={(v) => { setStatus(v); setSkip(0); setDrawerId(null); sound.play('tap'); }} size="sm" />
          <StackItem size="fill" />
          <Text type="supporting" size="sm" className="lg-tnum">{rides ? `${filtered.length} of ${rides.length}` : '…'}</Text>
        </HStack>
      </GlassCard>

      <GlassCard padding={0} className="lg-rise lg-rise-2">
        {error && <div style={{ padding: 32, textAlign: 'center' }}><VStack gap={3} hAlign="center"><Text style={{ color: 'var(--color-error)' }}>{error}</Text><Button label="Retry" size="sm" variant="secondary" onClick={() => load(true)} /></VStack></div>}
        {!error && rides === null && <div style={{ padding: 40, textAlign: 'center' }}><Text type="supporting">Loading rides…</Text></div>}
        {!error && rides !== null && rides.length === 0 && (
          <div style={{ padding: 24 }}><EmptyState icon={I.IBookings} title="No rides yet" subtitle="Rides created by users appear here as soon as they are requested." /></div>
        )}
        {!error && rides !== null && rides.length > 0 && (
          <DataTable columns={columns} data={filtered} idKey="_id" sort={sort} onSort={onSort} empty="No rides match your filters." />
        )}
      </GlassCard>

      <HStack gap={2} wrap="wrap"><Text type="supporting" size="sm">Page {skip / 100 + 1} · Search and sorting apply to this page (up to 100 rides).</Text><StackItem size="fill" /><Button label="Previous" variant="ghost" isDisabled={busy || skip === 0} onClick={() => { setSkip((s) => Math.max(0, s - 100)); setDrawerId(null); }} /><Button label="Next" variant="ghost" isDisabled={busy || !!error || !rides || rides.length < 100} onClick={() => { setSkip((s) => s + 100); setDrawerId(null); }} /></HStack>

      <DetailDrawer open={!!drawer} onClose={() => setDrawerId(null)} title={drawer ? `Ride #${shortId(drawer._id)}` : ''} subtitle={drawer ? `${drawer.user_name || 'Unknown user'} · ${drawer.amb_type_name || 'Unknown type'}` : ''} width={440}>
        {drawer && (
          <VStack gap={0}>
            <HStack gap={2} padding={2} style={{ borderBottom: '1px solid var(--color-border)' }}>
              {(() => { const m = STATUS_META[drawer.status] || { label: drawer.status, variant: 'neutral' }; return <Badge label={m.label} variant={m.variant} />; })()}
              {drawer.emergency_type && <Badge label={drawer.emergency_type} variant={drawer.emergency_priority > 0 ? 'error' : 'neutral'} />}
              <Badge label={drawer.payment_mode || '—'} variant="neutral" />
            </HStack>
            <DetailRow icon={I.IBookings} label="Ride ID">{drawer._id}</DetailRow>
            <DetailRow icon={I.IUsers} label="Patient">{drawer.user_name || '—'} {drawer.user_mobile ? `· ${drawer.user_mobile}` : ''}</DetailRow>
            <DetailRow icon={I.ILocate} label="Pickup">{drawer.pickup_address || '—'}</DetailRow>
            <DetailRow icon={I.IHospital} label="Destination">{drawer.drop_address || '—'}{drawer.hospital_name ? ` (${drawer.hospital_name})` : ''}</DetailRow>
            <DetailRow icon={I.IDrivers} label="Driver">{drawer.driver_name ? [drawer.driver_name, drawer.driver_mobile].filter(Boolean).join(' · ') : drawer.driver_id || 'Unassigned'}</DetailRow>
            <DetailRow icon={I.ILocate} label="Pickup coordinates (lng, lat)">{drawer.pickup?.coordinates?.join(', ') || '—'}</DetailRow>
            <DetailRow icon={I.ILocate} label="Destination coordinates (lng, lat)">{drawer.drop?.coordinates?.join(', ') || '—'}</DetailRow>
            <DetailRow icon={I.IRupee} label="Fare">{drawer.fare?.total != null ? fmtMoney(drawer.fare.total) : '—'} {drawer.fare?.currency || ''}</DetailRow>
            {drawer.fare && [['base_fare', 'Base fare'], ['distance_fare', 'Distance fare'], ['emergency_surcharge', 'Emergency surcharge'], ['night_surcharge', 'Night surcharge'], ['waiting_charge', 'Waiting charge'], ['referral_discount', 'Referral discount'], ['driver_share', 'Driver payout']].map(([key, label]) => <DetailRow key={key} icon={I.IRupee} label={label}>{fmtMoney(drawer.fare[key] ?? 0)}</DetailRow>)}
            <DetailRow icon={I.IWallet} label="Payment ID">{drawer.payment_id || '—'}</DetailRow>
            <DetailRow icon={I.IRoute} label="Distance / duration">{drawer.route ? `${drawer.route.distance_km ?? '—'} km · ${Math.round((drawer.route.duration_seconds || 0) / 60)} min` : '—'}</DetailRow>
            <DetailRow icon={I.IClock} label="Requested">{drawer.time?.created_at ? `${fmtDate(drawer.time.created_at)} · ${fmtTime(drawer.time.created_at)}` : '—'}</DetailRow>
            {drawer.dispatch_metadata && (drawer.dispatch_metadata.candidates_searched > 0 || drawer.dispatch_metadata.offers_sent > 0) && (
              <DetailRow icon={I.IZap} label="Dispatch funnel">
                {drawer.dispatch_metadata.candidates_searched} searched · {drawer.dispatch_metadata.offers_sent} offered · {drawer.dispatch_metadata.offers_declined} declined · {drawer.dispatch_metadata.offers_timed_out} timed out
              </DetailRow>
            )}
            {drawer.dispatch_metadata?.assignment_latency_ms > 0 && (
              <DetailRow icon={I.IZap} label="Assignment latency">{drawer.dispatch_metadata.assignment_latency_ms} ms</DetailRow>
            )}
            {drawer.cancellation_reason && <DetailRow icon={I.IX} label="Cancellation reason" color="var(--color-error)">{drawer.cancellation_reason}</DetailRow>}
            {['assigned', 'arrived', 'started', 'completed', 'cancelled'].map((stage) => drawer.time?.[`${stage}_at`] && <DetailRow key={stage} icon={I.IClock} label={stage[0].toUpperCase() + stage.slice(1)}>{fmtDate(drawer.time[`${stage}_at`])} · {fmtTime(drawer.time[`${stage}_at`])}</DetailRow>)}
            {drawer.latest_condition && <DetailRow icon={I.IHeart} label="Latest condition">{drawer.latest_condition.level} · {drawer.latest_condition.note || 'no note'}</DetailRow>}
            {drawer.condition_on_arrival && <DetailRow icon={I.IHeart} label="Condition on arrival">{drawer.condition_on_arrival.level} · {drawer.condition_on_arrival.note || 'no note'}</DetailRow>}
            {drawer.condition_updates?.map((condition, i) => <DetailRow key={i} icon={I.IHeart} label={`Condition update ${i + 1}`}>{condition.level} · {condition.note || 'no note'} · {condition.source} · {fmtTime(condition.created_at)}</DetailRow>)}
          </VStack>
        )}
      </DetailDrawer>
    </VStack>
  );
}
