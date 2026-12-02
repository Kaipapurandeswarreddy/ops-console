import React, { useState, useEffect, useCallback, useMemo, useRef } from 'react';
import { HStack } from '@astryxdesign/core/HStack';
import { VStack } from '@astryxdesign/core/VStack';
import { StackItem } from '@astryxdesign/core/Stack';
import { Button } from '@astryxdesign/core/Button';
import { Text } from '@astryxdesign/core/Text';
import { Badge } from '@astryxdesign/core/Badge';
import { Switch } from '@astryxdesign/core/Switch';
import { Selector } from '@astryxdesign/core/Selector';
import { Dialog, DialogHeader } from '@astryxdesign/core/Dialog';
import { TextInput } from '@astryxdesign/core/TextInput';
import { useToast } from '@astryxdesign/core/Toast';
import { pixel, proportional } from '@astryxdesign/core/Table';
import { useStore } from '../store.jsx';
import { api } from '../api.js';
import { useCentrifugeChannel } from '../adminSocket.js';
import { getCatalog, setCatalog, invalidateCatalog, getCachedPage, setCachedPage, invalidateCachedPrefix } from '../cache/db.js';
import { RecordTablePage, DocumentLink as DocLink, useAmbulanceTypes, resolveMediaSource } from './common.jsx';
import { GlassCard, TypeBadge, DetailRow, InitialsAvatar, PageHeader, EmptyState, Segmented, fmtMoney, fmtDate, fmtTime, sound, parseDecimal } from '../ui.jsx';
import * as I from '../icons.jsx';
import { hue } from '../data.js';

const shortId = (id) => (id || '').slice(0, 8).toUpperCase();

function useToastMsg() {
  const showToast = useToast();
  return useCallback((body, type = 'info') => {
    showToast({ body, type, isAutoHide: true, autoHideDuration: 5000 });
  }, [showToast]);
}

const PAGE_SIZE = 20;

function DriverRideHistory({ driverId }) {
  const [rides, setRides] = useState(null);
  const [error, setError] = useState('');
  const [revision, setRevision] = useState(0);
  useEffect(() => {
    const controller = new AbortController();
    setRides(null); setError('');
    api('/api/v2/admin/drivers/rides/list', { body: { id: driverId }, signal: controller.signal })
      .then((data) => { if (!controller.signal.aborted) setRides(data || []); })
      .catch((e) => { if (!controller.signal.aborted) setError(e.message); });
    return () => controller.abort();
  }, [driverId, revision]);
  return <VStack gap={2} padding={2}>
    <Text weight="semibold">Recent rides</Text>
    <Text type="supporting" size="sm">Up to 100 recent rides, not a lifetime count.</Text>
    {error ? <><Text role="alert">{error}</Text><Button label="Retry history" onClick={() => setRevision((r) => r + 1)} /></> : !rides ? <Text>Loading ride history…</Text> : !rides.length ? <Text>No recent rides.</Text> : rides.map((r) => <details key={r._id}>
      <summary style={{ cursor: 'pointer' }}>{fmtDate(r.time?.created_at)} · {r.status} · {r.fare?.total != null ? fmtMoney(r.fare.total) : '—'}</summary>
      <DetailRow icon={I.IBookings} label="Ride ID">{r._id}</DetailRow>
      <DetailRow icon={I.IUsers} label="Patient">{r.user_name || r.user_id || '—'}</DetailRow>
      <DetailRow icon={I.ILocate} label="Pickup">{r.pickup_address || '—'}</DetailRow>
      <DetailRow icon={I.IHospital} label="Destination">{r.drop_address || r.hospital_name || '—'}</DetailRow>
    </details>)}
  </VStack>;
}

const escapeHtml = (value) => String(value ?? '')
  .replaceAll('&', '&amp;')
  .replaceAll('<', '&lt;')
  .replaceAll('>', '&gt;')
  .replaceAll('"', '&quot;')
  .replaceAll("'", '&#39;');

function blobToDataUrl(blob) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(typeof reader.result === 'string' ? reader.result : '');
    reader.onerror = () => reject(reader.error || new Error('Failed to read media blob'));
    reader.readAsDataURL(blob);
  });
}

async function fetchMediaDataUrl(path) {
  const resolved = resolveMediaSource(path);
  if (!resolved) return '';
  if (resolved.directUrl) return resolved.directUrl;
  const blob = await api(resolved.endpoint, { method: 'GET', responseType: 'blob' });
  if (!['image/jpeg', 'image/png', 'image/webp', 'image/gif'].includes(blob.type)) return '';
  return blobToDataUrl(blob);
}

function buildDriverReportHtml(driver, rides, docs, exportedAt) {
  const row = (label, value) => (
    `<tr><th>${escapeHtml(label)}</th><td>${escapeHtml(value || '—')}</td></tr>`
  );
  const ridesRows = rides.length
    ? rides.map((ride) => `
      <tr>
        <td>${escapeHtml(ride.time?.created_at ? fmtDate(ride.time.created_at) : '—')}</td>
        <td><code>${escapeHtml(ride._id || '—')}</code></td>
        <td>${escapeHtml(ride.status || '—')}</td>
        <td>${escapeHtml(ride.fare?.total != null ? fmtMoney(ride.fare.total) : '—')}</td>
        <td>${escapeHtml(ride.user_name || ride.user_id || '—')}</td>
        <td>${escapeHtml(ride.pickup_address || '—')}</td>
        <td>${escapeHtml(ride.drop_address || ride.hospital_name || '—')}</td>
      </tr>`).join('')
    : '<tr><td colspan="7" class="muted">No recent rides recorded.</td></tr>';
  const docsCards = docs.map((doc) => `
    <div class="doc-card">
      <div class="doc-title">${escapeHtml(doc.label)}</div>
      ${doc.dataUrl
        ? `<img src="${doc.dataUrl}" alt="${escapeHtml(doc.label)}" />`
        : `<div class="muted">${escapeHtml(doc.note || 'Not uploaded')}</div>`}
    </div>`).join('');

  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8" />
<title>${escapeHtml(driver.name || 'Driver')} — Ambigo Driver Dossier</title>
<style>
  body { font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif; color: #0f172a; margin: 28px; line-height: 1.45; }
  .head { display: flex; justify-content: space-between; align-items: flex-start; gap: 16px; border-bottom: 2px solid #e2e8f0; padding-bottom: 14px; margin-bottom: 20px; }
  h1 { margin: 0 0 4px; font-size: 22px; }
  h2 { font-size: 15px; text-transform: uppercase; letter-spacing: .04em; color: #475569; margin: 22px 0 8px; }
  .muted { color: #64748b; font-size: 13px; }
  .pill { display: inline-block; padding: 2px 10px; border-radius: 999px; font-size: 12px; font-weight: 600; background: #e2e8f0; }
  .btn { padding: 8px 14px; border-radius: 8px; border: 1px solid #cbd5e1; background: #fff; cursor: pointer; font-weight: 600; }
  table { width: 100%; border-collapse: collapse; margin-bottom: 12px; font-size: 13px; }
  th, td { text-align: left; padding: 7px 10px; border: 1px solid #e2e8f0; vertical-align: top; }
  th { width: 220px; background: #f8fafc; color: #334155; font-weight: 600; }
  .docs { display: grid; grid-template-columns: repeat(auto-fill, minmax(240px, 1fr)); gap: 12px; }
  .doc-card { border: 1px solid #e2e8f0; border-radius: 10px; padding: 10px; background: #f8fafc; break-inside: avoid; }
  .doc-title { font-weight: 600; font-size: 13px; margin-bottom: 8px; }
  .doc-card img { width: 100%; max-height: 240px; object-fit: contain; border-radius: 6px; background: #fff; }
  @media print { .no-print { display: none; } body { margin: 12px; } }
</style>
</head>
<body>
  <div class="head">
    <div>
      <h1>${escapeHtml(driver.name || 'Driver')}</h1>
      <div class="muted">Driver ID: <code>${escapeHtml(driver._id || '—')}</code> · Exported ${escapeHtml(exportedAt)}</div>
    </div>
    <div style="display:flex;gap:8px;align-items:center;">
      <span class="pill">${escapeHtml(driver.online_status || 'Offline')}</span>
      <button class="btn no-print" onclick="window.print()">Print / Save PDF</button>
    </div>
  </div>

  <h2>Profile &amp; Vehicle</h2>
  <table>
    ${row('Name', driver.name)}
    ${row('Mobile', driver.mobile)}
    ${row('Live Status', driver.online_status || 'Offline')}
    ${row('Vehicle Registration', driver.vehicle_registration)}
    ${row('Ambulance Type', driver.vehicle_type_name ? `${driver.vehicle_type_name} (${driver.vehicle_type || ''})` : driver.vehicle_type)}
    ${row('Own Referral Code', driver.my_referral_code)}
    ${row('Referral Code Used', driver.referral_code)}
    ${row('Last Location Update', driver.last_location_update ? fmtTime(driver.last_location_update) : '—')}
  </table>

  <h2>Wallet &amp; Bank Details</h2>
  <table>
    ${row('Wallet Balance', fmtMoney(driver.wallet_balance ?? 0))}
    ${row('Wallet Verification', driver.wallet_verified ? 'Verified' : 'Unverified')}
    ${row('Account No', driver.wallet_details?.account_no)}
    ${row('Beneficiary Name', driver.wallet_details?.benf_name)}
    ${row('IFSC Code', driver.wallet_details?.ifsc_code)}
    ${row('Beneficiary ID', driver.wallet_details?.benf_id)}
  </table>

  <h2>KYC Numbers</h2>
  <table>
    ${row('RC Number', driver.details?.rc_number)}
    ${row('DL Number', driver.details?.dl_number)}
  </table>

  <h2>Documents</h2>
  <div class="docs">${docsCards}</div>

  <h2>Recent Rides (${rides.length})</h2>
  <table>
    <thead><tr><th>Date</th><th>Ride ID</th><th>Status</th><th>Fare</th><th>Patient</th><th>Pickup</th><th>Destination</th></tr></thead>
    <tbody>${ridesRows}</tbody>
  </table>
</body>
</html>`;
}

export function Drivers() {
  const toast = useToastMsg();
  const { typeName } = useAmbulanceTypes();
  const [rows, setRows] = useState(null);
  const [total, setTotal] = useState(0);
  const [skip, setSkip] = useState(0);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [revision, setRevision] = useState(0);
  const [fleetById, setFleetById] = useState({});
  const [downloadingId, setDownloadingId] = useState(null);
  const [adjusting, setAdjusting] = useState(null);
  const [delta, setDelta] = useState('');
  const [reason, setReason] = useState('');
  const [saving, setSaving] = useState(false);
  const [deleting, setDeleting] = useState(null);
  const staleAfterRef = useRef(40);
  const clockOffsetRef = useRef(0);

  const loadFleet = useCallback(async () => {
    try {
      const data = await api('/api/v2/admin/fleet', { method: 'GET' });
      const serverMs = Date.parse(data?.generated_at);
      if (Number.isFinite(serverMs)) {
        clockOffsetRef.current = serverMs - Date.now();
      }
      staleAfterRef.current = data?.stale_after_seconds || 40;
      const next = {};
      for (const d of data?.drivers || []) {
        const id = d.driver_id || d.id;
        if (!id) continue;
        next[id] = {
          status: String(d.status || 'available').toLowerCase(),
          updatedAtMs: Date.parse(d.last_updated || d.updated_at || '') || (Date.now() + clockOffsetRef.current),
        };
      }
      setFleetById(next);
    } catch {
      // Keep last known presence if fleet snapshot temporarily fails.
    }
  }, []);

  const onFleetSocket = useCallback((message) => {
    const payload = message?.payload || {};
    if (message?.type !== 'FLEET_LOCATION_UPDATE' && message?.type !== 'FLEET_STATUS_UPDATE') return;
    const id = payload.driver_id || payload.id;
    if (!id) return;
    const status = String(payload.status || 'available').toLowerCase();
    const updatedAtMs = Date.parse(payload.updated_at || payload.last_updated || '') || (Date.now() + clockOffsetRef.current);
    setFleetById((prev) => {
      if (status === 'offline') {
        if (!prev[id]) return prev;
        const copy = { ...prev };
        delete copy[id];
        return copy;
      }
      return { ...prev, [id]: { status, updatedAtMs } };
    });
  }, []);

  useCentrifugeChannel('admin:fleet', onFleetSocket, loadFleet);

  useEffect(() => {
    loadFleet();
    const timer = window.setInterval(() => {
      const cutoff = Date.now() + clockOffsetRef.current - (staleAfterRef.current + 5) * 1000;
      setFleetById((prev) => {
        let changed = false;
        const next = {};
        for (const [id, entry] of Object.entries(prev)) {
          if (entry.updatedAtMs >= cutoff) next[id] = entry;
          else changed = true;
        }
        return changed ? next : prev;
      });
    }, 5000);
    return () => window.clearInterval(timer);
  }, [loadFleet]);

  const load = () => {
    invalidateCachedPrefix('drivers:');
    setRevision((r) => r + 1);
    loadFleet();
  };
  useEffect(() => {
    const controller = new AbortController();
    const cacheKey = `drivers:${skip}`;
    const cacheTTL = skip > 0 ? 10 * 60 * 1000 : 3 * 60 * 1000;
    setError(''); setBusy(true);
    (async () => {
      try {
        if (revision === 0) {
          const cached = await getCachedPage(cacheKey, cacheTTL);
          if (cached && Array.isArray(cached.data) && !controller.signal.aborted) {
            setRows(cached.data);
            setTotal(cached.total || 0);
            setBusy(false);
            return;
          }
        }
        const res = await api('/api/v2/admin/drivers/list', { body: { skip }, signal: controller.signal });
        if (!controller.signal.aborted) {
          const list = res.data || [];
          const count = res.total || 0;
          await setCachedPage(cacheKey, list, count);
          setRows(list);
          setTotal(count);
        }
      } catch (e) {
        if (!controller.signal.aborted) setError(e.message || 'Failed to load drivers');
      } finally {
        if (!controller.signal.aborted) setBusy(false);
      }
    })();
    return () => controller.abort();
  }, [skip, revision]);

  const downloadDriverDetails = async (driver) => {
    if (!driver?._id || downloadingId) return;
    setDownloadingId(driver._id);
    sound.play('tap');
    try {
      const docSpecs = [
        ['Portrait', driver.photo],
        ['POI', driver.details?.poi_image],
        ['RC', driver.details?.rc_image],
        ['DL', driver.details?.dl_image],
        ['Ambulance front', driver.details?.amb_front],
        ['Ambulance inside', driver.details?.amb_inside],
      ];
      const [ridesRes, ...docResults] = await Promise.allSettled([
        api('/api/v2/admin/drivers/rides/list', { body: { id: driver._id } }),
        ...docSpecs.map(([, path]) => (path ? fetchMediaDataUrl(path) : Promise.resolve(''))),
      ]);
      const rides = ridesRes.status === 'fulfilled' && Array.isArray(ridesRes.value) ? ridesRes.value : [];
      const docs = docSpecs.map(([label, path], idx) => {
        const res = docResults[idx];
        if (!path) return { label, dataUrl: '', note: 'Not uploaded' };
        if (res.status === 'fulfilled' && res.value) return { label, dataUrl: res.value };
        return { label, dataUrl: '', note: 'Image unavailable' };
      });
      const html = buildDriverReportHtml(driver, rides, docs, new Date().toLocaleString('en-IN'));
      const blob = new Blob([html], { type: 'text/html;charset=utf-8;' });
      const url = URL.createObjectURL(blob);
      const link = document.createElement('a');
      const safeName = String(driver.name || 'driver').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'driver';
      link.href = url;
      link.download = `ambigo_driver_${safeName}_${shortId(driver._id)}.html`;
      document.body.appendChild(link);
      link.click();
      link.remove();
      URL.revokeObjectURL(url);
      sound.play('success');
      toast(`Downloaded details for ${driver.name}`, 'success');
    } catch (e) {
      toast(e.message || 'Failed to download driver details', 'error');
    } finally {
      setDownloadingId(null);
    }
  };

  const applyAdjust = async () => {
    const d = adjusting;
    if (!d || saving) return;
    const val = parseDecimal(delta);
    if (!delta.trim() || !Number.isFinite(val) || val === 0 || Math.abs(val) > 1000000) { toast('Enter a non-zero amount between −1,000,000 and 1,000,000', 'error'); return; }
    if (!reason.trim()) { toast('A reason is required for the ledger', 'error'); return; }
    setSaving(true);
    try {
      const res = await api('/api/v2/admin/drivers/wallet/adjust', { body: { driver_id: d._id, delta: val, reason: reason.trim() } });
      sound.play('success');
      toast(`Wallet adjusted · new balance ${fmtMoney(res.wallet_balance)}`, 'success');
      const nb = res.wallet_balance;
      setRows((rs) => rs.map((x) => (x._id === d._id ? { ...x, wallet_balance: nb } : x)));
      invalidateCachedPrefix('drivers:');
      setAdjusting(null); setDelta(''); setReason('');
    } catch (e) {
      toast(e.message || 'Adjustment failed', 'error');
    } finally {
      setSaving(false);
    }
  };

  const confirmDelete = async () => {
    const d = deleting;
    if (!d || saving) return;
    setSaving(true);
    try {
      await api('/api/v2/admin/drivers/delete', { body: { id: d._id } });
      await invalidateCachedPrefix('drivers:');
      sound.play('delete');
      toast(`${d.name} deleted`, 'success');
      setDeleting(null);
      setRows((list) => list.filter((row) => row._id !== d._id));
      if (rows.length === 1 && skip > 0) setSkip((s) => Math.max(0, s - PAGE_SIZE));
      else load();
    } catch (e) {
      toast(e.message || 'Delete failed', 'error');
    } finally {
      setSaving(false);
    }
  };

  const displayRows = useMemo(
    () => (rows ? rows.map((r) => {
      const live = fleetById[r._id];
      const online_status = !live ? 'Offline' : live.status === 'busy' ? 'Busy' : 'Online';
      return { ...r, vehicle_type_name: typeName(r.vehicle_type), online_status };
    }) : null),
    [rows, typeName, fleetById],
  );

  const renderOnlineBadge = (status) => (
    <Badge
      label={status}
      variant={status === 'Online' ? 'success' : status === 'Busy' ? 'orange' : 'neutral'}
    />
  );

  const columns = [
    { key: '_id', header: 'ID', sortable: true, width: pixel(92), render: (r) => <Text type="code" size="sm">{shortId(r._id)}</Text> },
    { key: 'name', header: 'Driver', sortable: true, width: proportional(1.9, { minWidth: 200 }), render: (r) => <HStack gap={2} vAlign="center"><InitialsAvatar name={r.name} size="sm" /><VStack gap={0}><Text size="sm" weight="medium">{r.name}</Text><Text type="supporting" size="sm">{r.mobile}</Text></VStack></HStack> },
    { key: 'vehicle_registration', header: 'Vehicle', sortable: true, width: proportional(1.1, { minWidth: 145 }), render: (r) => <Text type="code" size="sm">{r.vehicle_registration || '—'}</Text> },
    { key: 'vehicle_type_name', header: 'Type', sortable: true, width: proportional(1.2, { minWidth: 160 }), render: (r) => <TypeBadge type={r.vehicle_type_name} /> },
    { key: 'online_status', header: 'Status', sortable: true, width: pixel(105), render: (r) => renderOnlineBadge(r.online_status) },
    { key: 'wallet_balance', header: 'Wallet', sortable: true, align: 'end', width: pixel(140), render: (r) => <VStack gap={0} hAlign="end"><Text size="sm" className="lg-tnum">{fmtMoney(r.wallet_balance)}</Text><Badge label={r.wallet_verified ? 'Verified' : 'Unverified'} variant={r.wallet_verified ? 'success' : 'warning'} /></VStack> },
    { key: '__open', header: '', width: pixel(56), align: 'end' },
  ];

  const pageStart = skip + 1;
  const pageEnd = Math.min(skip + PAGE_SIZE, total);

  return (
    <VStack gap={4}>
      {error ? (
        <>
          <PageHeader eyebrow="Fleet" title="Drivers" subtitle="Verified driver accounts, wallets and documents." endpoint="POST /api/v2/admin/drivers/list" ready={false} />
          <GlassCard className="lg-rise"><div style={{ padding: 32, textAlign: 'center' }}><VStack gap={3} hAlign="center"><Text style={{ color: 'var(--color-error)' }}>{error}</Text><Button label="Retry" size="sm" variant="secondary" onClick={() => load(skip)} /></VStack></div></GlassCard>
        </>
      ) : !displayRows ? (
        <>
          <PageHeader eyebrow="Fleet" title="Drivers" subtitle="Verified driver accounts, wallets and documents." endpoint="POST /api/v2/admin/drivers/list" ready={false} />
          <GlassCard className="lg-rise"><div style={{ padding: 40, textAlign: 'center' }}><Text type="supporting">Loading drivers…</Text></div></GlassCard>
        </>
      ) : (
        <>
          {busy && <Text role="status">Refreshing drivers…</Text>}
          <RecordTablePage eyebrow="Fleet" title="Drivers" subtitle="Verified driver accounts, wallets and documents. Search and filters apply to this page of 20 drivers."
            headerActions={<Button label="Refresh" variant="secondary" isDisabled={busy || saving} onClick={load} />}
            endpoint="POST /api/v2/admin/drivers/list" ready data={displayRows} idKey="_id" columns={columns}
            searchKeys={['_id', 'name', 'mobile', 'vehicle_type', 'vehicle_type_name', 'vehicle_registration', 'online_status']} initialSort={{ key: 'name', dir: 'asc' }}
            filters={[
              { key: 'online_status', label: 'Status', field: 'online_status', options: [{ value: 'Online', label: 'Online' }, { value: 'Busy', label: 'Busy' }, { value: 'Offline', label: 'Offline' }] },
              { key: 'wallet_verified', label: 'Wallet', field: 'wallet_verified', options: [{ value: 'true', label: 'Verified' }, { value: 'false', label: 'Unverified' }] },
            ]}
            drawerTitle={(r) => r.name} drawerSubtitle={(r) => `${shortId(r._id)} · ${r.vehicle_type_name || r.vehicle_type || '—'}`}
            renderDrawer={(r) => (
              <VStack gap={0}>
                <DetailRow icon={I.IUsers} label="Driver ID">{r._id}</DetailRow>
                <DetailRow icon={I.IActivity} label="Live status">{renderOnlineBadge(r.online_status)}</DetailRow>
                <DetailRow icon={I.IPhone} label="Mobile">{r.mobile}</DetailRow>
                <DetailRow icon={I.IReferrals} label="Own referral code">{r.my_referral_code || '—'}</DetailRow>
                <DetailRow icon={I.IReferrals} label="Referral code used">{r.referral_code || '—'}</DetailRow>
                <DetailRow icon={I.IAmbulance} label="Vehicle / type">{r.vehicle_registration || '—'} · {r.vehicle_type_name || r.vehicle_type || '—'}</DetailRow>
                <DetailRow icon={I.IRupee} label="Wallet balance">
                  <HStack gap={1.5} vAlign="center"><Text className="lg-tnum">{fmtMoney(r.wallet_balance)}</Text><Badge label={r.wallet_verified ? 'Verified' : 'Unverified'} variant={r.wallet_verified ? 'success' : 'warning'} /></HStack>
                </DetailRow>
                {r.wallet_details ? (
                  <>
                    <div className="lg-divider" style={{ margin: '6px 0' }} />
                    <DetailRow icon={I.IWallet} label="Account no">{r.wallet_details.account_no || '—'}</DetailRow>
                    <DetailRow icon={I.IUsers} label="Beneficiary">{r.wallet_details.benf_name || '—'}</DetailRow>
                    <DetailRow icon={I.IFlag} label="IFSC">{r.wallet_details.ifsc_code || '—'}</DetailRow>
                    {r.wallet_details.benf_id && <DetailRow icon={I.IShield} label="Beneficiary ID">{r.wallet_details.benf_id}</DetailRow>}
                  </>
                ) : (
                  <DetailRow icon={I.IWallet} label="Bank details">Not saved yet</DetailRow>
                )}
                <div className="lg-divider" style={{ margin: '6px 0' }} />
                <DetailRow icon={I.IFlag} label="RC number">{r.details?.rc_number || '—'}</DetailRow>
                <DetailRow icon={I.IUsers} label="DL number">{r.details?.dl_number || '—'}</DetailRow>
                {r.last_location_update && <DetailRow icon={I.IClock} label="Last location update">{fmtTime(r.last_location_update)}</DetailRow>}
                <div className="lg-divider" style={{ margin: '6px 0' }} />
                <HStack gap={1.5} wrap="wrap" padding={1}>
                  <DocLink label="Portrait" path={r.photo} />
                  <DocLink label="POI" path={r.details?.poi_image} />
                  <DocLink label="RC" path={r.details?.rc_image} />
                  <DocLink label="DL" path={r.details?.dl_image} />
                  <DocLink label="Ambulance front" path={r.details?.amb_front} />
                  <DocLink label="Ambulance inside" path={r.details?.amb_inside} />
                </HStack>
                <div className="lg-divider" style={{ margin: '10px 0 6px' }} />
                <DriverRideHistory key={r._id} driverId={r._id} />
                <Button label="Delete driver" variant="destructive" size="sm" width="100%" isDisabled={busy || saving} onClick={() => { sound.play('open'); setDeleting(r); }} />
              </VStack>
            )}
            drawerFooter={(r) => (
              <HStack gap={2}>
                <StackItem size="fill">
                  <Button
                    label={downloadingId === r._id ? 'Preparing…' : 'Download'}
                    size="sm"
                    variant="secondary"
                    width="100%"
                    icon={<I.IDownload size={15} />}
                    isDisabled={busy || saving || downloadingId === r._id}
                    onClick={() => downloadDriverDetails(r)}
                  />
                </StackItem>
                <StackItem size="fill">
                  <Button
                    label="Adjust wallet"
                    size="sm"
                    variant="primary"
                    width="100%"
                    isDisabled={busy || saving}
                    onClick={() => { setDelta(''); setReason(''); setAdjusting(r); }}
                  />
                </StackItem>
              </HStack>
            )}
          />

          <GlassCard padding={3} className="lg-rise">
            <HStack gap={3} vAlign="center">
              <Text type="supporting" size="sm" className="lg-tnum">{total === 0 ? 'No drivers' : `Showing ${pageStart}–${pageEnd} of ${total}`}</Text>
              <StackItem size="fill" />
              <Button label="Previous" size="sm" variant="ghost" isDisabled={skip === 0 || busy} onClick={() => { sound.play('tap'); setSkip((s) => Math.max(0, s - PAGE_SIZE)); }} />
              <Button label="Next" size="sm" variant="ghost" isDisabled={skip + PAGE_SIZE >= total || busy} onClick={() => { sound.play('tap'); setSkip((s) => s + PAGE_SIZE); }} />
            </HStack>
          </GlassCard>
        </>
      )}

      <Dialog isOpen={!!adjusting} onOpenChange={(v) => { if (!v && !saving) setAdjusting(null); }} width={440} purpose="form">
        <VStack gap={4}>
          <DialogHeader title={`Adjust wallet · ${adjusting?.name || ''}`} subtitle={`Current balance ${fmtMoney(adjusting?.wallet_balance ?? 0)}. The delta is journaled in the ledger.`} onOpenChange={(v) => { if (!v && !saving) setAdjusting(null); }} />
          <div style={{ padding: '0 4px 4px', display: 'grid', gap: 14 }}>
            <TextInput label="Amount" value={delta} onChange={setDelta} placeholder="500 (credit) or -250 (debit)" isRequired />
            <TextInput label="Reason" value={reason} onChange={setReason} placeholder="e.g. cash adjustment" isRequired />
          </div>
          <HStack gap={2} hAlign="end" padding={2}>
            <Button label="Cancel" variant="ghost" isDisabled={saving} onClick={() => setAdjusting(null)} />
            <Button label="Apply" variant="primary" isDisabled={saving || !delta.trim() || !reason.trim()} onClick={applyAdjust} />
          </HStack>
        </VStack>
      </Dialog>

      <Dialog isOpen={!!deleting} onOpenChange={(v) => { if (!v && !saving) setDeleting(null); }} width={420} purpose="form">
        <VStack gap={4}>
          <DialogHeader title={`Delete ${deleting?.name || ''}?`} subtitle="Removes the verified driver account. This cannot be undone." onOpenChange={(v) => { if (!v && !saving) setDeleting(null); }} />
          <HStack gap={2} hAlign="end" padding={2}>
            <Button label="Cancel" variant="ghost" isDisabled={saving} onClick={() => setDeleting(null)} />
            <Button label="Delete driver" variant="destructive" isDisabled={saving} onClick={confirmDelete} />
          </HStack>
        </VStack>
      </Dialog>
    </VStack>
  );
}

function AmbulanceTypeDialog({ open, onClose, initial, onConfirm, busy }) {
  const [name, setName] = useState('');
  const [photo, setPhoto] = useState('');
  const [helper, setHelper] = useState(false);
  const [otp, setOtp] = useState(false);
  const [threshold, setThreshold] = useState('');
  const [baseFare, setBaseFare] = useState('');
  const [driverShare, setDriverShare] = useState('');
  const [tiers, setTiers] = useState([{ threshold: '', cost: '' }]);
  const [validation, setValidation] = useState('');
  useEffect(() => {
    if (!open) return;
    setValidation('');
    if (initial && initial._id) {
      setName(initial.name || '');
      setPhoto(initial.photo || '');
      setHelper(!!initial.helper_included);
      setOtp(!!initial.otp_required);
      setThreshold(initial.listing_threshold != null ? String(initial.listing_threshold) : '');
      setBaseFare(initial.base_fare != null ? String(initial.base_fare) : '');
      setDriverShare(initial.driver_share != null ? String(initial.driver_share) : '');
      setTiers(Array.isArray(initial.pricing_tier) && initial.pricing_tier.length > 0
        ? initial.pricing_tier.map((t) => ({ threshold: t.threshold_distance != null ? String(t.threshold_distance) : '', cost: t.cost_per_km != null ? String(t.cost_per_km) : '' }))
        : [{ threshold: '', cost: '' }]);
    } else {
      setName(''); setPhoto(''); setHelper(false); setOtp(false);
      setThreshold(''); setBaseFare(''); setDriverShare('');
      setTiers([{ threshold: '', cost: '' }]);
    }
  }, [open, initial]);
  const setTier = (i, key, val) => setTiers((ts) => ts.map((t, j) => (j === i ? { ...t, [key]: val } : t)));
  const submit = () => {
    if (busy) return;
    const numbers = { listing_threshold: parseDecimal(threshold), base_fare: parseDecimal(baseFare), driver_share: parseDecimal(driverShare) };
    if (!name.trim() || !threshold.trim() || !baseFare.trim() || !driverShare.trim() || Object.values(numbers).some((v) => !Number.isFinite(v) || v < 0) || numbers.driver_share > 100) {
      return setValidation('Enter a name, nonnegative fares and threshold, and driver share between 0 and 100%.');
    }
    const parsed = tiers.map((t) => ({ threshold_distance: parseDecimal(t.threshold), cost_per_km: parseDecimal(t.cost) })).sort((a, b) => a.threshold_distance - b.threshold_distance);
    if (tiers.some((t) => !t.threshold.trim() || !t.cost.trim()) || parsed.some((t, i) => !Number.isFinite(t.threshold_distance) || t.threshold_distance <= 0 || !Number.isFinite(t.cost_per_km) || t.cost_per_km < 0 || (i > 0 && t.threshold_distance === parsed[i - 1].threshold_distance))) {
      return setValidation('Every tier needs a unique positive upper distance and a nonnegative rate.');
    }
    if (initial?._id && (Object.entries(numbers).some(([key, value]) => value === 0 && initial[key] !== 0) || (!photo.trim() && initial.photo))) {
      return setValidation('The current update API cannot clear a photo or reset a nonzero fare, share or threshold to zero. No changes were sent.');
    }
    setValidation('');
    onConfirm({ _id: initial?._id, name: name.trim(), photo: photo.trim(), helper_included: helper, otp_required: otp, ...numbers, pricing_tier: parsed });
  };
  const valid = name.trim() && Number.isFinite(parseFloat(baseFare)) && Number.isFinite(parseFloat(driverShare));
  return (
    <Dialog isOpen={open} onOpenChange={(v) => { if (!v && !busy) onClose(); }} width={480} purpose="form">
      <VStack gap={4}>
        <DialogHeader title={initial?._id ? `Edit ${initial.name}` : 'New ambulance type'} subtitle="Each tier charges the distance up to its upper limit. Beyond the final limit, this backend adds no further distance charge." onOpenChange={(v) => { if (!v && !busy) onClose(); }} />
        <div className="lg-scroll" style={{ padding: '0 4px 4px', display: 'grid', gap: 14, maxHeight: '60vh', overflowY: 'auto' }}>
          <TextInput label="Name" value={name} onChange={setName} placeholder="BLS / ALS / ICU" isRequired />
          <HStack gap={2} vAlign="center" padding={1}>
            <Switch label="Helper included" value={helper} onChange={setHelper} />
            <Switch label="OTP required" value={otp} onChange={setOtp} />
          </HStack>
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr 1fr', gap: 10 }}>
            <TextInput label="Base fare (₹)" value={baseFare} onChange={setBaseFare} placeholder="1500" isRequired />
            <TextInput label="Driver share (%)" value={driverShare} onChange={setDriverShare} placeholder="90" isRequired />
            <TextInput label="Listing threshold" value={threshold} onChange={setThreshold} placeholder="0" isRequired />
          </div>
          <VStack gap={2}>
            <Text type="supporting" size="sm">Pricing tiers (upper distance in km → ₹/km within that tier)</Text>
            {tiers.map((t, i) => (
              <HStack key={i} gap={2} vAlign="center">
                <StackItem size="fill"><TextInput label={`Tier ${i + 1} — threshold (km)`} value={t.threshold} onChange={(v) => setTier(i, 'threshold', v)} placeholder="e.g. 10" /></StackItem>
                <StackItem size="fill"><TextInput label={`Tier ${i + 1} — cost per km (₹)`} value={t.cost} onChange={(v) => setTier(i, 'cost', v)} placeholder="e.g. 35" /></StackItem>
                <Button label="" icon={<I.ITrash size={15} />} size="sm" variant="ghost" isDisabled={tiers.length === 1} onClick={() => setTiers((ts) => ts.filter((_, j) => j !== i))} />
              </HStack>
            ))}
            <Button label="Add tier" size="sm" variant="ghost" icon={<I.IPlus size={14} />} onClick={() => setTiers((ts) => [...ts, { threshold: '', cost: '' }])} />
          </VStack>
          <TextInput label="Photo URL (optional)" value={photo} onChange={setPhoto} placeholder="https://…" />
        </div>
        {validation && <Text role="alert" style={{ color: 'var(--color-error)' }}>{validation}</Text>}
        <HStack gap={2} hAlign="end" padding={2}>
          <Button label="Cancel" variant="ghost" isDisabled={busy} onClick={onClose} />
          <Button label={initial?._id ? 'Save changes' : 'Create type'} variant="primary" isDisabled={!valid || busy} onClick={submit} />
        </HStack>
      </VStack>
    </Dialog>
  );
}

export function AmbTypes() {
  const toast = useToastMsg();
  const [rows, setRows] = useState(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [editing, setEditing] = useState(null);
  const [deleting, setDeleting] = useState(null);

  const load = useCallback(async (force = false) => {
    setError('');
    try {
      const [cached, ver] = await Promise.all([
        force ? null : getCatalog('ambulance_types', 15 * 60 * 1000),
        api('/api/v2/shared/updates/ambulance_types/check').catch(() => ''),
      ]);
      const verStr = String(ver ?? '');
      if (cached?.fresh && (!verStr || cached.version === verStr)) {
        setRows(cached.data);
        return;
      }
      const list = await api('/api/v2/admin/ambulance_types', { method: 'GET' });
      const normalized = Array.isArray(list) ? list : [];
      await setCatalog('ambulance_types', normalized, verStr);
      setRows(normalized);
    } catch (e) {
      setError(e.message || 'Failed to load ambulance types');
    }
  }, []);

  useEffect(() => { load(false); }, [load]);

  const save = async (payload) => {
    if (busy) return;
    setBusy(true);
    try {
      if (payload._id) {
        await api('/api/v2/admin/ambulance/types/update', { body: payload });
        toast(`${payload.name} updated`, 'success');
      } else {
        await api('/api/v2/admin/ambulance_types', { body: payload });
        toast(`${payload.name} created`, 'success');
      }
      await invalidateCatalog('ambulance_types');
      sound.play('success');
      setEditing(null);
      load(true);
    } catch (e) {
      toast(e.message || 'Save failed', 'error');
    } finally {
      setBusy(false);
    }
  };

  const remove = async () => {
    const t = deleting;
    if (!t || busy) return;
    setBusy(true);
    try {
      await api(`/api/v2/admin/ambulance_types/${t._id}`, { method: 'DELETE' });
      await invalidateCatalog('ambulance_types');
      sound.play('delete');
      toast(`${t.name} deleted`, 'error');
      setDeleting(null);
      load(true);
    } catch (e) {
      toast(e.message || 'Delete failed', 'error');
    } finally {
      setBusy(false);
    }
  };

  if (error) return (
    <VStack gap={4}>
      <PageHeader eyebrow="Fleet" title="Ambulance Types" subtitle="Clinical tiers, tiered pricing and payout shares." endpoint="GET /api/v2/admin/ambulance_types" ready={false} />
      <GlassCard className="lg-rise"><div style={{ padding: 32, textAlign: 'center' }}><VStack gap={3} hAlign="center"><Text style={{ color: 'var(--color-error)' }}>{error}</Text><Button label="Retry" size="sm" variant="secondary" onClick={load} /></VStack></div></GlassCard>
    </VStack>
  );
  if (!rows) return (
    <VStack gap={4}>
      <PageHeader eyebrow="Fleet" title="Ambulance Types" subtitle="Clinical tiers, tiered pricing and payout shares." endpoint="GET /api/v2/admin/ambulance_types" ready={false} />
      <GlassCard className="lg-rise"><div style={{ padding: 40, textAlign: 'center' }}><Text type="supporting">Loading ambulance types…</Text></div></GlassCard>
    </VStack>
  );

  return (
    <VStack gap={4}>
      <PageHeader eyebrow="Fleet" title="Ambulance Types" subtitle="Clinical tiers, tiered pricing and payout shares."
        endpoint="GET /api/v2/admin/ambulance_types" ready
        actions={<Button label="New type" size="sm" variant="primary" icon={<I.IPlus size={15} />} onClick={() => { sound.play('open'); setEditing({}); }} />} />
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit,minmax(300px,1fr))', gap: 16 }}>
        {rows.map((t, i) => (
          <GlassCard key={t._id} className={`lg-rise lg-rise-${(i % 6) + 1}`} padding={0}>
            <div style={{ padding: 20, borderBottom: '1px solid var(--color-border)', background: 'linear-gradient(135deg, hsl(22 90% 55% / 0.14), transparent)' }}>
              <HStack gap={3} vAlign="center">
                <span style={{ display: 'inline-flex', padding: 12, borderRadius: 14, background: 'var(--color-background-muted)', color: hue(2) }}><I.IAmbulance size={26} /></span>
                <StackItem size="fill"><VStack gap={0.5}><Text weight="bold" size="lg">{t.name}</Text><Text type="supporting" size="sm">{shortId(t._id)}</Text></VStack></StackItem>
                <Button label="" icon={<I.IEdit size={15} />} size="sm" variant="ghost" onClick={() => { sound.play('open'); setEditing(t); }} />
              </HStack>
            </div>
            <VStack gap={3} padding={4}>
              <HStack gap={1.5} wrap="wrap">
                <Badge label={t.helper_included ? 'Helper included' : 'No helper'} variant={t.helper_included ? 'success' : 'neutral'} />
                <Badge label={t.otp_required ? 'OTP required' : 'No OTP'} variant={t.otp_required ? 'info' : 'neutral'} />
              </HStack>
              <HStack gap={2} vAlign="center">
                <VStack gap={0} style={{ flex: 1 }}><Text type="supporting" size="sm">Base fare</Text><Text weight="bold" className="lg-tnum">{fmtMoney(t.base_fare)}</Text></VStack>
                <VStack gap={0} style={{ flex: 1 }}><Text type="supporting" size="sm">Driver share</Text><Text weight="bold" className="lg-tnum">{t.driver_share}%</Text></VStack>
                <VStack gap={0} style={{ flex: 1 }}><Text type="supporting" size="sm">Listing threshold</Text><Text weight="bold" className="lg-tnum">{t.listing_threshold ?? 0}</Text></VStack>
              </HStack>
              <div className="lg-divider" />
              <Text type="supporting" size="sm">Pricing tiers</Text>
              {Array.isArray(t.pricing_tier) && t.pricing_tier.length > 0 ? (
                <VStack gap={1}>
                  {[...t.pricing_tier].sort((a, b) => a.threshold_distance - b.threshold_distance).map((p, j) => (
                    <HStack key={j} vAlign="center">
                      <StackItem size="fill"><Text size="sm" className="lg-tnum">Up to {p.threshold_distance} km</Text></StackItem>
                      <Text size="sm" className="lg-tnum" weight="semibold">{fmtMoney(p.cost_per_km)}/km</Text>
                    </HStack>
                  ))}
                </VStack>
              ) : (
                <Text type="supporting" size="sm">None configured</Text>
              )}
              <Button label="Delete type" size="sm" variant="destructive" width="100%" onClick={() => { sound.play('open'); setDeleting(t); }} />
            </VStack>
          </GlassCard>
        ))}
      </div>
      {rows.length === 0 && (
        <GlassCard className="lg-rise"><EmptyState icon={I.IAmbulance} title="No ambulance types" subtitle="Create the first clinical tier to start pricing rides." /></GlassCard>
      )}

      <AmbulanceTypeDialog open={!!editing} onClose={() => setEditing(null)} initial={editing} onConfirm={save} busy={busy} />

      <Dialog isOpen={!!deleting} onOpenChange={(v) => { if (!v && !busy) setDeleting(null); }} width={420} purpose="form">
        <VStack gap={4}>
          <DialogHeader title={`Delete ${deleting?.name || ''}?`} subtitle="Permanently removes this ambulance type from the catalog. This cannot be undone." onOpenChange={(v) => { if (!v && !busy) setDeleting(null); }} />
          <HStack gap={2} hAlign="end" padding={2}>
            <Button label="Cancel" variant="ghost" isDisabled={busy} onClick={() => setDeleting(null)} />
            <Button label="Delete type" variant="destructive" isDisabled={busy} onClick={remove} />
          </HStack>
        </VStack>
      </Dialog>
    </VStack>
  );
}

const hospitalTypes = ['government', 'multi_speciality', 'private', 'clinic', 'general'];
const translated = (value) => value?.en_US || Object.values(value || {})[0] || '';

function HospitalDialog({ initial, onClose, onSave, busy, error }) {
  const [form, setForm] = useState(() => ({
    name: translated(initial.name), address: translated(initial.address), city: translated(initial.city),
    hospital_type: initial.hospital_type || 'general', always_open: initial.always_open ?? true,
    lat: String(initial.location?.coordinates?.[1] ?? ''), lng: String(initial.location?.coordinates?.[0] ?? ''),
    services: (initial.services || []).join(', '), start: initial.timing?.start || '12:00 AM', end: initial.timing?.end || '11:59 PM',
  }));
  const [validation, setValidation] = useState('');
  const field = (key, value) => setForm((f) => ({ ...f, [key]: value }));
  const close = () => { if (!busy) onClose(); };
  const submit = () => {
    const lat = parseDecimal(form.lat), lng = parseDecimal(form.lng);
    if (!form.name.trim() || !form.address.trim() || !form.city.trim()) return setValidation('Name, address and city are required.');
    if (!form.lat.trim() || !form.lng.trim() || !Number.isFinite(lat) || !Number.isFinite(lng) || Math.abs(lat) > 90 || Math.abs(lng) > 180) return setValidation('Enter valid latitude (−90 to 90) and longitude (−180 to 180).');
    if ((!initial._id && (lat === 0 || lng === 0)) || (lat === 0 && lng === 0)) return setValidation('The current hospital API does not support these zero coordinates.');
    if (!form.always_open && (!form.start.trim() || !form.end.trim())) return setValidation('Enter opening and closing times.');
    setValidation('');
    onSave({ _id: initial._id, name: form.name.trim(), address: form.address.trim(), city: form.city.trim(), hospital_type: form.hospital_type,
      coordinates: { lat, lng }, always_open: form.always_open, services: form.services.split(',').map((s) => s.trim()).filter(Boolean),
      timing: { start: form.start.trim(), end: form.end.trim() } });
  };
  return <Dialog isOpen onOpenChange={(v) => { if (!v) close(); }} width={520} purpose="form">
    <VStack gap={3}>
      <DialogHeader title={initial._id ? 'Edit hospital' : 'Add hospital'} onOpenChange={(v) => { if (!v) close(); }} />
      <div className="lg-scroll" style={{ display: 'grid', gap: 12, maxHeight: '65vh', overflowY: 'auto', padding: 4 }}>
        {['name', 'address', 'city'].map((key) => <TextInput key={key} label={key[0].toUpperCase() + key.slice(1)} value={form[key]} onChange={(v) => field(key, v)} isRequired />)}
        <Selector label="Hospital type" value={form.hospital_type} onChange={(v) => field('hospital_type', v)} options={hospitalTypes.map((value) => ({ value, label: value.replaceAll('_', ' ') }))} />
        <TextInput label="Latitude" value={form.lat} onChange={(v) => field('lat', v)} isRequired />
        <TextInput label="Longitude" value={form.lng} onChange={(v) => field('lng', v)} isRequired />
        <Switch label="Open 24 hours" value={form.always_open} onChange={(v) => field('always_open', v)} />
        {!form.always_open && <><TextInput label="Opening time" value={form.start} onChange={(v) => field('start', v)} placeholder="10:00 AM" /><TextInput label="Closing time" value={form.end} onChange={(v) => field('end', v)} placeholder="09:00 PM" /></>}
        <TextInput label="Services (comma-separated)" value={form.services} onChange={(v) => field('services', v)} />
      </div>
      {(validation || error) && <Text role="alert" style={{ color: 'var(--color-error)' }}>{validation || error}</Text>}
      <HStack gap={2} hAlign="end"><Button label="Cancel" variant="ghost" isDisabled={busy} onClick={close} /><Button label="Save hospital" isDisabled={busy} onClick={submit} /></HStack>
    </VStack>
  </Dialog>;
}

export function Hospitals() {
  const toast = useToastMsg();
  const [tab, setTab] = useState('hospitals');
  const [rows, setRows] = useState([]);
  const [mds, setMds] = useState([]);
  const [skip, setSkip] = useState(0);
  const [revision, setRevision] = useState(0);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [editing, setEditing] = useState(null);
  const [action, setAction] = useState(null);
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState('');
  useEffect(() => {
    const controller = new AbortController();
    const cacheKey = `hospitals:${skip}`;
    const cacheTTL = skip > 0 ? 10 * 60 * 1000 : 5 * 60 * 1000;
    setLoading(true); setError('');
    (async () => {
      try {
        if (revision === 0) {
          const cached = await getCachedPage(cacheKey, cacheTTL);
          if (cached?.data && !controller.signal.aborted) {
            setRows(cached.data.hospitals || []);
            setMds(cached.data.mds || []);
            setLoading(false);
            return;
          }
        }
        const [hospitals, directors] = await Promise.all([
          api('/api/v2/shared/hospitals/list', { body: { limit: 50, skip }, signal: controller.signal }),
          api('/api/v2/admin/hospital/mds/list', { signal: controller.signal }),
        ]);
        if (controller.signal.aborted) return;
        const mappedHospitals = (hospitals || []).map((h) => ({ ...h, display_name: translated(h.name), display_address: translated(h.address), display_city: translated(h.city) }));
        const mdList = directors || [];
        await setCachedPage(cacheKey, { hospitals: mappedHospitals, mds: mdList }, mappedHospitals.length);
        setRows(mappedHospitals);
        setMds(mdList);
      } catch (e) {
        if (!controller.signal.aborted) setError(e.message);
      } finally {
        if (!controller.signal.aborted) setLoading(false);
      }
    })();
    return () => controller.abort();
  }, [skip, revision]);
  const refresh = () => {
    invalidateCachedPrefix('hospitals:');
    setRevision((r) => r + 1);
  };
  const edit = (row) => { setSaveError(''); setEditing(row); };
  const confirm = (kind, row) => { setSaveError(''); setAction({ kind, row }); };
  const save = async (body) => {
    if (saving) return;
    setSaving(true); setSaveError('');
    try {
      await api(`/api/v2/admin/hospitals/${body._id ? 'update' : 'add'}`, { body });
      await invalidateCachedPrefix('hospitals:');
      setEditing(null); refresh(); toast('Hospital saved', 'success');
    } catch (e) { setSaveError(e.message); }
    finally { setSaving(false); }
  };
  const execute = async () => {
    if (saving || !action) return;
    setSaving(true); setSaveError('');
    try {
      await api(action.kind === 'hospital-delete' ? '/api/v2/admin/hospitals/delete' : `/api/v2/admin/hospital/mds/${action.kind}`, {
        body: action.kind === 'hospital-delete' ? { hospital_id: action.row._id } : { id: action.row._id },
      });
      await invalidateCachedPrefix('hospitals:');
      setAction(null); setSkip(0); refresh(); toast('Action completed', 'success');
    } catch (e) { setSaveError(e.message); }
    finally { setSaving(false); }
  };
  const columns = [
    { key: 'display_name', header: 'Hospital', sortable: true, render: (r) => <VStack gap={0}><Text weight="medium" size="sm">{r.display_name}</Text><Text type="supporting" size="sm">{r.display_city}</Text></VStack> },
    { key: 'hospital_type', header: 'Type', sortable: true, render: (r) => r.hospital_type?.replaceAll('_', ' ') || '—' },
    { key: 'category', header: 'Category', sortable: true, render: (r) => r.category?.replaceAll('_', ' ') || '—' },
    { key: 'source', header: 'Source', sortable: true },
    { key: 'always_open', header: 'Hours', render: (r) => r.always_open ? '24 hours' : `${r.timing?.start || '—'} – ${r.timing?.end || '—'}` },
    { key: '__open', header: '', width: pixel(80) },
  ];
  const mdColumns = [
    { key: 'name', header: 'MD', sortable: true },
    { key: 'mobile', header: 'Mobile' },
    { key: 'email', header: 'Email' },
    { key: 'status', header: 'Status', sortable: true, render: (r) => <Badge label={r.status} variant={r.status === 'banned' ? 'error' : 'neutral'} /> },
    { key: '__open', header: '', width: pixel(80) },
  ];
  const actionTitle = action?.kind === 'hospital-delete' ? 'Delete hospital and staff?' : action?.kind === 'delete' ? 'Delete MD and linked hospital?' : action?.kind === 'ban' ? 'Ban hospital MD?' : 'Unban hospital MD?';
  const actionWarning = action?.kind === 'hospital-delete' || (action?.kind === 'delete' && action.row.hospital_id)
    ? 'This permanently deletes the hospital and its linked MD and receptionist accounts, and revokes their sessions. This cannot be undone.'
    : action?.kind === 'delete' ? 'This permanently removes this MD account and revokes its sessions.'
      : action?.kind === 'ban' ? 'This MD will lose access and their active sessions will be revoked.' : 'This restores MD access. They must sign in again.';
  return <VStack gap={4}>
    <HStack gap={3} wrap="wrap"><Segmented label="Hospital records" value={tab} onChange={setTab} options={[{ value: 'hospitals', label: 'Hospitals' }, { value: 'mds', label: 'Hospital MDs' }]} /><StackItem size="fill" /><Button label="Refresh" variant="secondary" isDisabled={loading || saving} onClick={refresh} /></HStack>
    {loading || error ? <>
      <PageHeader eyebrow="Fleet" title="Hospitals" subtitle="Hospital directory and MD access." />
      <GlassCard>{error ? <><Text role="alert" style={{ color: 'var(--color-error)' }}>{error}</Text><Button label="Retry" onClick={refresh} /></> : <Text>Loading hospital records…</Text>}</GlassCard>
    </> : tab === 'hospitals' ? <>
      <RecordTablePage key="hospitals" eyebrow="Fleet" title="Hospitals" subtitle="Hospital directory. Search and filters apply to this page of up to 50 records."
        endpoint="POST /api/v2/shared/hospitals/list" ready data={rows} idKey="_id" columns={columns} searchKeys={['_id', 'display_name', 'display_city', 'display_address']}
        headerActions={<Button label="Add hospital" icon={<I.IPlus size={15} />} onClick={() => edit({})} />}
        filters={[{ key: 'hospital_type', label: 'Type', field: 'hospital_type', options: hospitalTypes.map((value) => ({ value, label: value.replaceAll('_', ' ') })) }]}
        drawerTitle={(r) => r.display_name} drawerSubtitle={(r) => r._id}
        renderDrawer={(r) => <VStack gap={0}>
          <DetailRow icon={I.ILocate} label="Address">{r.display_address} · {r.display_city}</DetailRow>
          <DetailRow icon={I.IHospital} label="Type / category">{r.hospital_type} · {r.category}</DetailRow>
          <DetailRow icon={I.ILocate} label="Latitude / longitude">{r.location?.coordinates?.[1] ?? '—'} / {r.location?.coordinates?.[0] ?? '—'}</DetailRow>
          <DetailRow icon={I.IClock} label="Hours">{r.always_open ? 'Open 24 hours' : `${r.timing?.start || '—'} – ${r.timing?.end || '—'}`}</DetailRow>
          <DetailRow icon={I.IHeart} label="Services">{r.services?.join(', ') || 'None listed'}</DetailRow>
          <DetailRow icon={I.IAudit} label="Source / place ID">{r.source || '—'} · {r.place_id || '—'}</DetailRow>
          <DetailRow icon={I.IClock} label="Last fetched">{r.fetched_at ? fmtDate(r.fetched_at) : '—'}</DetailRow>
          <DetailRow icon={I.IShield} label="Type locked">{r.type_locked ? 'Yes' : 'No'}</DetailRow>
        </VStack>}
        drawerFooter={(r) => <HStack gap={2}><Button label="Edit hospital" onClick={() => edit(r)} /><Button label="Delete hospital" variant="destructive" onClick={() => confirm('hospital-delete', r)} /></HStack>} />
      <HStack gap={2}><Text type="supporting">Page {skip / 50 + 1} · {rows.length} records</Text><StackItem size="fill" /><Button label="Previous" variant="ghost" isDisabled={skip === 0} onClick={() => setSkip((s) => Math.max(0, s - 50))} /><Button label="Next" variant="ghost" isDisabled={rows.length < 50} onClick={() => setSkip((s) => s + 50)} /></HStack>
    </> : <RecordTablePage key="mds" eyebrow="Fleet" title="Hospital MDs" subtitle="Hospital managing directors and account access."
      endpoint="POST /api/v2/admin/hospital/mds/list" ready data={mds} idKey="_id" columns={mdColumns} searchKeys={['_id', 'name', 'mobile', 'email', 'hospital_id', 'username']}
      drawerTitle={(r) => r.name} drawerSubtitle={(r) => r._id}
      renderDrawer={(r) => <VStack gap={0}>
        <DetailRow icon={I.IPhone} label="Mobile / official number">{r.mobile || '—'} / {r.official_number || '—'}</DetailRow>
        <DetailRow icon={I.IUsers} label="Username">{r.username || '—'}</DetailRow>
        <DetailRow icon={I.IFeedback} label="Email">{r.email || '—'}</DetailRow>
        <DetailRow icon={I.IHospital} label="Hospital">{rows.find((h) => h._id === r.hospital_id)?.display_name || r.hospital_id || 'Not linked'}</DetailRow>
        <DetailRow icon={I.IShield} label="Status">{r.status}</DetailRow>
        <DetailRow icon={I.IClock} label="Created">{r.created_at ? fmtDate(r.created_at) : '—'}</DetailRow>
      </VStack>}
      drawerFooter={(r) => <HStack gap={2}><Button label={r.status === 'banned' ? 'Unban MD' : 'Ban MD'} variant="secondary" onClick={() => confirm(r.status === 'banned' ? 'unban' : 'ban', r)} /><Button label="Delete MD" variant="destructive" onClick={() => confirm('delete', r)} /></HStack>} />}
    {editing && <HospitalDialog key={editing._id || 'new'} initial={editing} onClose={() => setEditing(null)} onSave={save} busy={saving} error={saveError} />}
    <Dialog isOpen={!!action} onOpenChange={(v) => { if (!v && !saving) setAction(null); }} width={480} purpose="form">
      <VStack gap={3}><DialogHeader title={actionTitle} subtitle={actionWarning} onOpenChange={(v) => { if (!v && !saving) setAction(null); }} />
        <Text weight="semibold">{action?.row.display_name || action?.row.name}</Text>
        {saveError && <Text role="alert" style={{ color: 'var(--color-error)' }}>{saveError}</Text>}
        <HStack gap={2} hAlign="end"><Button label="Cancel" variant="ghost" isDisabled={saving} onClick={() => setAction(null)} /><Button label="Confirm" variant={action?.kind === 'unban' ? 'primary' : 'destructive'} isDisabled={saving} onClick={execute} /></HStack>
      </VStack>
    </Dialog>
  </VStack>;
}

export function Onboarding() {
  const { navigate } = useStore();
  const { typeName } = useAmbulanceTypes();
  const [rows, setRows] = useState([]);
  const [skip, setSkip] = useState(0);
  const [revision, setRevision] = useState(0);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const refresh = () => {
    invalidateCachedPrefix('onboarding:');
    setRevision((r) => r + 1);
  };
  useEffect(() => {
    const controller = new AbortController();
    const cacheKey = `onboarding:${skip}`;
    const cacheTTL = skip > 0 ? 10 * 60 * 1000 : 3 * 60 * 1000;
    setLoading(true); setError('');
    (async () => {
      try {
        if (revision === 0) {
          const cached = await getCachedPage(cacheKey, cacheTTL);
          if (cached && Array.isArray(cached.data) && !controller.signal.aborted) {
            setRows(cached.data);
            setLoading(false);
            return;
          }
        }
        const list = await api('/api/v2/admin/drivers/unverified/list/all', { body: { limit: 50, skip }, signal: controller.signal });
        if (!controller.signal.aborted) {
          const mapped = (list || []).map((r) => ({ ...r, stage: r.error_message ? 'Rejected' : r.under_progress ? 'In review' : 'Pending' }));
          await setCachedPage(cacheKey, mapped, mapped.length);
          setRows(mapped);
        }
      } catch (e) {
        if (!controller.signal.aborted) setError(e.message);
      } finally {
        if (!controller.signal.aborted) setLoading(false);
      }
    })();
    return () => controller.abort();
  }, [skip, revision]);
  const displayRows = useMemo(
    () => rows.map((r) => ({ ...r, vehicle_type_name: typeName(r.vehicle_type) })),
    [rows, typeName],
  );
  const columns = [
    { key: 'name', header: 'Applicant', sortable: true, width: proportional(1.6, { minWidth: 180 }) },
    { key: 'mobile', header: 'Mobile', width: pixel(140) },
    { key: 'vehicle_type_name', header: 'Type', sortable: true, width: proportional(1.2, { minWidth: 160 }), render: (r) => <TypeBadge type={r.vehicle_type_name} /> },
    { key: 'stage', header: 'Stage', sortable: true, width: pixel(120), render: (r) => <Badge label={r.stage} variant={r.stage === 'Rejected' ? 'error' : r.stage === 'In review' ? 'info' : 'neutral'} /> },
    { key: '__open', header: '', width: pixel(76), align: 'end' },
  ];
  return <VStack gap={4}>
    <HStack gap={2} wrap="wrap"><Button label="Review applications" onClick={() => navigate('approvals')} /><Button label="Approved drivers" variant="secondary" onClick={() => navigate('drivers')} /><StackItem size="fill" /><Button label="Refresh" variant="ghost" isDisabled={loading} onClick={refresh} /></HStack>
    {loading || error ? <><PageHeader eyebrow="Fleet" title="Onboarding" subtitle="Driver applications and document review." /><GlassCard>{error ? <><Text role="alert" style={{ color: 'var(--color-error)' }}>{error}</Text><Button label="Retry" onClick={refresh} /></> : <Text>Loading applications…</Text>}</GlassCard></>
      : <RecordTablePage eyebrow="Fleet" title="Onboarding" subtitle="Stages come from submission and rejection status. Approved accounts move to Drivers. Search applies to this page."
        endpoint="POST /api/v2/admin/drivers/unverified/list/all" ready data={displayRows} idKey="_id" columns={columns} searchKeys={['_id', 'name', 'mobile', 'vehicle_type', 'vehicle_type_name']}
        filters={[{ key: 'stage', label: 'Stage', field: 'stage', options: ['Pending', 'In review', 'Rejected'].map((value) => ({ value, label: value })) }]}
        drawerTitle={(r) => r.name} drawerSubtitle={(r) => r._id}
        renderDrawer={(r) => <VStack gap={0}>
          <DetailRow icon={I.IPhone} label="Mobile">{r.mobile}</DetailRow>
          <DetailRow icon={I.IAmbulance} label="Vehicle type">{r.vehicle_type_name || r.vehicle_type || 'Not submitted'}</DetailRow>
          <DetailRow icon={I.IFlag} label="Stage">{r.stage}</DetailRow>
          {r.error_message && <DetailRow icon={I.IX} label="Rejection reason">{r.error_message}</DetailRow>}
          <HStack gap={2} wrap="wrap" padding={2}>{[['Portrait', 'portrait_image'], ['POI', 'poi_image'], ['DL', 'dl_image'], ['RC', 'rc_image'], ['Ambulance front', 'amb_front'], ['Ambulance inside', 'amb_inside']].map(([label, key]) => <DocLink key={key} label={label} path={r[key]} />)}</HStack>
        </VStack>} />}
    <HStack gap={2}><Text type="supporting">Page {skip / 50 + 1}</Text><StackItem size="fill" /><Button label="Previous" variant="ghost" isDisabled={loading || skip === 0} onClick={() => setSkip((s) => Math.max(0, s - 50))} /><Button label="Next" variant="ghost" isDisabled={loading || !!error || rows.length < 50} onClick={() => setSkip((s) => s + 50)} /></HStack>
  </VStack>;
}