import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { HStack } from '@astryxdesign/core/HStack';
import { VStack } from '@astryxdesign/core/VStack';
import { StackItem } from '@astryxdesign/core/Stack';
import { Button } from '@astryxdesign/core/Button';
import { Text } from '@astryxdesign/core/Text';
import { Heading } from '@astryxdesign/core/Heading';
import { Badge } from '@astryxdesign/core/Badge';
import { pixel } from '@astryxdesign/core/Table';
import { api } from '../api.js';
import { useAdminSocket } from '../adminSocket.js';
import { GlassCard, Panel, DataTable, DetailRow, PageHeader, StatTile, fmtTime, sound } from '../ui.jsx';
import * as I from '../icons.jsx';

const triggerLabel = { sos_booking: 'SOS booking', stopped_vehicle: 'Stopped vehicle' };
const severityVariant = { critical: 'error', high: 'warning' };
const shortRef = (id) => String(id || '').replaceAll('-', '').slice(-6).toUpperCase();

function alertRef(alert) {
  return `ALT-${shortRef(alert.id)}`;
}

function alertLocation(alert) {
  if (alert.location_label) return alert.location_label;
  if (alert.location_lat != null && alert.location_lng != null) return `${Number(alert.location_lat).toFixed(5)}, ${Number(alert.location_lng).toFixed(5)}`;
  return 'Location unavailable';
}

function driverLabel(alert) {
  if (!alert.driver_id) return 'Awaiting driver assignment';
  return `${alert.driver_name || `Driver ${shortRef(alert.driver_id)}`}${alert.driver_mobile ? ` · ${alert.driver_mobile}` : ''}`;
}

export function Sos() {
  const [alerts, setAlerts] = useState([]);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState('');

  const load = useCallback(async () => {
    try {
      const data = await api('/api/v2/admin/safety/alerts?limit=200', { method: 'GET' });
      setAlerts(Array.isArray(data.alerts) ? data.alerts : []);
      setError('');
    } catch (requestError) {
      setError(requestError.message || 'Failed to load safety alerts');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    load();
    const timer = window.setInterval(() => {
      if (document.visibilityState === 'visible') load();
    }, 30000);
    const onVisible = () => { if (document.visibilityState === 'visible') load(); };
    document.addEventListener('visibilitychange', onVisible);
    return () => {
      window.clearInterval(timer);
      document.removeEventListener('visibilitychange', onVisible);
    };
  }, [load]);

  const onSocketMessage = useCallback((message) => {
    if (message.type === 'SAFETY_ALERT_UPDATED' || message.type === 'SOS_ALERT') load();
  }, [load]);
  const connected = useAdminSocket(onSocketMessage, load);

  const active = alerts.filter((alert) => alert.status === 'active');
  const acknowledged = alerts.filter((alert) => alert.status === 'acknowledged');
  const open = [...active, ...acknowledged];
  const resolvedToday = alerts.filter((alert) => alert.status === 'resolved' && alert.resolved_at && new Date(alert.resolved_at).toDateString() === new Date().toDateString());
  const averageResponse = useMemo(() => {
    const samples = alerts
      .filter((alert) => alert.acknowledged_at)
      .map((alert) => new Date(alert.acknowledged_at) - new Date(alert.raised_at))
      .filter((milliseconds) => milliseconds >= 0);
    if (!samples.length) return '—';
    const seconds = Math.round(samples.reduce((sum, value) => sum + value, 0) / samples.length / 1000);
    return seconds < 60 ? `${seconds}s` : `${Math.floor(seconds / 60)}m ${seconds % 60}s`;
  }, [alerts]);

  const transition = async (alert, action) => {
    if (busy) return;
    setBusy(alert.id);
    try {
      const updated = await api(`/api/v2/admin/safety/alerts/${action}`, {
        body: action === 'resolve' ? { id: alert.id, resolution: 'resolved_by_operator' } : { id: alert.id },
      });
      setAlerts((current) => current.map((item) => item.id === updated.id ? updated : item));
      sound.play(action === 'resolve' ? 'success' : 'notify');
    } catch (requestError) {
      setError(requestError.message || 'Failed to update safety alert');
      await load();
    } finally {
      setBusy('');
    }
  };

  const columns = [
    { key: 'id', header: 'Alert', sortable: true, width: pixel(110), render: (row) => <Text type="code" size="sm">{alertRef(row)}</Text> },
    { key: 'alert_type', header: 'Trigger', sortable: true, render: (row) => <Text size="sm" weight="medium">{triggerLabel[row.alert_type] || row.alert_type}</Text> },
    { key: 'ride_ref', header: 'Booking', width: pixel(120), render: (row) => <Text type="code" size="sm">{row.ride_ref}</Text> },
    { key: 'driver_name', header: 'Driver', render: (row) => <Text size="sm">{driverLabel(row)}</Text> },
    { key: 'location_label', header: 'Location', sortable: true, render: (row) => <Text size="sm">{alertLocation(row)}</Text> },
    { key: 'severity', header: 'Severity', sortable: true, width: pixel(110), render: (row) => <Badge label={row.severity} variant={severityVariant[row.severity]} /> },
    { key: 'status', header: 'Status', sortable: true, width: pixel(130), render: (row) => <Badge label={row.status} variant={row.status === 'active' ? 'error' : row.status === 'acknowledged' ? 'warning' : 'success'} /> },
    { key: 'raised_at', header: 'Raised', sortable: true, align: 'end', width: pixel(100), render: (row) => <Text type="supporting" size="sm">{fmtTime(row.raised_at)}</Text> },
  ];

  return (
    <VStack gap={4}>
      <PageHeader eyebrow="Operations" title="SOS & Safety" subtitle="Real SOS bookings and stopped-vehicle escalations, with persisted acknowledgement and resolution history."
        endpoint="GET /api/v2/admin/safety/alerts · WS /ws" ready
        actions={<HStack gap={2} vAlign="center"><span className={connected ? 'lg-live-dot' : ''} style={!connected ? { width: 8, height: 8, borderRadius: '50%', background: 'var(--color-warning)' } : undefined} /><Text size="sm" weight="semibold" style={{ color: active.length ? 'var(--color-error)' : undefined }}>{connected ? 'Live' : 'Reconnecting'} · {active.length} active</Text><Button label="Refresh" size="sm" variant="secondary" isDisabled={loading} icon={<I.IRefresh size={15} />} onClick={load} /></HStack>} />

      {error && <GlassCard padding={4}><HStack gap={3} wrap="wrap" vAlign="center"><Text role="alert" style={{ color: 'var(--color-error)' }}>{error}</Text><Button label="Retry" size="sm" variant="secondary" onClick={load} /></HStack></GlassCard>}

      <HStack gap={3} wrap="wrap" className="lg-rise lg-rise-1">
        <StatTile label="Active alerts" value={active.length} color="var(--color-error)" sub="Require response" />
        <StatTile label="Acknowledged" value={acknowledged.length} color="var(--color-warning)" sub="Being handled" />
        <StatTile label="Resolved today" value={resolvedToday.length} color="var(--color-success)" sub="Closed safely" />
        <StatTile label="Avg response" value={averageResponse} sub="Acknowledge time" />
      </HStack>

      {open.length > 0 ? (
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit,minmax(320px,1fr))', gap: 16 }}>
          {open.map((alert, index) => (
            <GlassCard key={alert.id} thick padding={0} className={`lg-rise lg-rise-${index + 1}`}>
              <div style={{ padding: 18, borderBottom: '1px solid var(--color-border)', background: 'linear-gradient(135deg, hsl(2 90% 55% / 0.18), transparent)' }}>
                <HStack gap={3} vAlign="center">
                  <span className="lg-sos-ring" style={{ display: 'inline-flex', padding: 11, borderRadius: 14, background: 'var(--color-background-error)', color: 'var(--color-error)' }}><I.ISos size={24} /></span>
                  <StackItem size="fill"><VStack gap={0.5}><Text weight="bold">{triggerLabel[alert.alert_type] || alert.alert_type}</Text><Text type="supporting" size="sm">{alertRef(alert)} · {fmtTime(alert.raised_at)}</Text></VStack></StackItem>
                  <Badge label={alert.status} variant={alert.status === 'active' ? 'error' : 'warning'} />
                </HStack>
              </div>
              <VStack gap={0} padding={3}>
                <DetailRow icon={I.IBookings} label="Booking">{alert.ride_ref}</DetailRow>
                <DetailRow icon={I.IDrivers} label="Driver">{driverLabel(alert)}</DetailRow>
                <DetailRow icon={I.ILocate} label="Location">{alertLocation(alert)}</DetailRow>
                <HStack gap={2} padding={3}>
                  {alert.status === 'active' && <StackItem size="fill"><Button label="Acknowledge" size="sm" variant="primary" width="100%" isDisabled={busy === alert.id} onClick={() => transition(alert, 'acknowledge')} /></StackItem>}
                  <Button label="Resolve" size="sm" variant="secondary" isDisabled={busy === alert.id} onClick={() => transition(alert, 'resolve')} />
                </HStack>
              </VStack>
            </GlassCard>
          ))}
        </div>
      ) : (
        <GlassCard padding={5} className="lg-rise lg-rise-1">
          <HStack gap={3} vAlign="center" hAlign="center"><span style={{ display: 'inline-flex', padding: 12, borderRadius: 14, background: 'var(--color-background-success)', color: 'var(--color-success)' }}><I.IShield size={26} /></span><VStack gap={0.5}><Heading level={4}>All clear</Heading><Text type="supporting">No open safety alerts.</Text></VStack></HStack>
        </GlassCard>
      )}

      <Panel title="Alert history" subtitle={`${alerts.length} most recent safety signals`} className="lg-rise lg-rise-3" pad={0}>
        <DataTable columns={columns} data={alerts} idKey="id" empty="No safety alerts have been recorded." />
      </Panel>
    </VStack>
  );
}
