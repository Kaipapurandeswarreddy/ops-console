import React, { useCallback, useEffect, useState } from 'react';
import { HStack } from '@astryxdesign/core/HStack';
import { VStack } from '@astryxdesign/core/VStack';
import { StackItem } from '@astryxdesign/core/Stack';
import { Button } from '@astryxdesign/core/Button';
import { Text } from '@astryxdesign/core/Text';
import { PageHeader, KpiCard, Panel, GlassCard, DetailRow, fmtMoney } from '../ui.jsx';
import { AreaChart, BarChart, Donut, ChartLegend } from '../charts.jsx';
import * as I from '../icons.jsx';
import { hue } from '../data.js';
import { api } from '../api.js';
import { useAdminSocket } from '../adminSocket.js';
import { useAdminAnalytics, chartSeries, changePct, percent, assignmentTime, updatedTime } from './adminAnalytics.js';

const shortRef = (id) => String(id || '').replaceAll('-', '').slice(-6).toUpperCase();

function activityView(event) {
  const payload = event.payload || {};
  const ride = payload.ride_id ? `Trip ${shortRef(payload.ride_id)}` : '';
  switch (event.channel) {
    case 'ride:requested': return { title: payload.is_sos ? 'SOS booking created' : 'Booking created', detail: ride, icon: I.IBookings, color: payload.is_sos ? hue(7) : hue(0) };
    case 'ride:accepted': return { title: 'Driver assigned', detail: ride, icon: I.IDrivers, color: hue(1) };
    case 'ride:arrived': return { title: 'Driver arrived', detail: ride, icon: I.ILocate, color: hue(1) };
    case 'ride:started': return { title: 'Ride started', detail: ride, icon: I.IActivity, color: hue(0) };
    case 'ride:completed': return { title: 'Ride completed', detail: ride, icon: I.ICheck, color: hue(2) };
    case 'ride:cancelled': return { title: 'Ride cancelled', detail: `${ride}${payload.reason ? ` · ${payload.reason.replaceAll('_', ' ')}` : ''}`, icon: I.IBookings, color: hue(7) };
    case 'ride:destination_changed': return { title: 'Hospital destination changed', detail: `${ride}${payload.hospital_name ? ` · ${payload.hospital_name}` : ''}`, icon: I.IHospital, color: hue(4) };
    case 'ride:condition_updated': return { title: `Patient condition · ${payload.level || 'updated'}`, detail: ride, icon: I.IActivity, color: payload.severity >= 3 ? hue(7) : hue(5) };
    case 'safety:stopped_warning': return { title: 'Stopped-vehicle warning', detail: ride, icon: I.IClock, color: hue(5) };
    case 'safety:stopped_emergency': return { title: 'Stopped vehicle escalated', detail: ride, icon: I.ISos, color: hue(7) };
    default: return { title: event.event_type?.replaceAll('_', ' ') || 'Operational update', detail: ride, icon: I.IActivity, color: hue(0) };
  }
}

export default function Dashboard() {
  const { data, error, loading, refresh } = useAdminAnalytics('/api/v2/admin/dashboard/stats', '14d');
  const series = data ? chartSeries(data.trends) : null;
  const totals = data?.trends.totals;
  const [activity, setActivity] = useState([]);
  const [activityError, setActivityError] = useState('');

  const loadActivity = useCallback(async () => {
    try {
      const result = await api('/api/v2/admin/activity?limit=20', { method: 'GET' });
      setActivity(Array.isArray(result.events) ? result.events : []);
      setActivityError('');
    } catch (requestError) {
      setActivityError(requestError.message || 'Failed to load activity');
    }
  }, []);

  useEffect(() => {
    loadActivity();
    const timer = window.setInterval(() => {
      if (document.visibilityState === 'visible') loadActivity();
    }, 30000);
    return () => window.clearInterval(timer);
  }, [loadActivity]);

  const onSocketMessage = useCallback((message) => {
    if (message.type !== 'ADMIN_ACTIVITY') return;
    const event = message.payload || {};
    setActivity((current) => [{ ...event, id: `live-${event.channel}-${event.created_at}` }, ...current].slice(0, 20));
  }, []);
  const activityConnected = useAdminSocket(onSocketMessage, loadActivity);

  return (
    <VStack gap={5}>
      <PageHeader eyebrow="Overview · Network" title="Operations Dashboard"
        subtitle="Current rides and today's results. Day boundaries use Indian Standard Time."
        endpoint="POST /api/v2/admin/dashboard/stats" ready
        actions={<Button label={loading ? 'Refreshing…' : 'Refresh'} variant="secondary" size="sm" isDisabled={loading} icon={<I.IRefresh size={16} />} onClick={refresh} />} />

      {error && <GlassCard padding={4}><HStack gap={3} wrap="wrap" vAlign="center"><Text role="alert" style={{ color: 'var(--color-error)' }}>{error}{data ? ' · Showing the last successful update.' : ''}</Text><Button label="Retry" size="sm" variant="secondary" isDisabled={loading} onClick={refresh} /></HStack></GlassCard>}
      {!data ? (!error && <GlassCard padding={5}><Text type="supporting" role="status">Loading dashboard…</Text></GlassCard>) : (
        <>
          <Text type="supporting" size="sm">Updated {updatedTime(data.generated_at)} IST · Refreshes every 30 seconds while visible</Text>
          <div className="lg-kpi-grid">
            <KpiCard label="Active rides · now" value={data.active.total} color={hue(0)} icon={I.IActivity} delay={1} />
            <KpiCard label="Revenue · completed today" value={fmtMoney(data.today.revenue)} delta={changePct(data.today.revenue, data.yesterday.revenue)} deltaLabel="vs yesterday" color={hue(2)} icon={I.IRupee} delay={2} />
            <KpiCard label="Avg assignment · 14d" value={assignmentTime(totals.avg_assign_seconds)} color={hue(1)} icon={I.IClock} delay={3} />
            <KpiCard label="Completion · finished rides 14d" value={percent(totals.completion_rate_pct)} color={hue(3)} icon={I.ICheck} delay={4} />
            <KpiCard label="Drivers online · this server" value={data.drivers.total} color={hue(5)} icon={I.IDrivers} delay={5} />
            <KpiCard label="Active SOS-priority rides" value={data.active.sos} color={hue(7)} icon={I.ISos} delay={6} />
            <KpiCard label="Completed today" value={data.today.completed} delta={changePct(data.today.completed, data.yesterday.completed)} deltaLabel="vs yesterday" color={hue(0)} icon={I.IBookings} delay={1} />
            <KpiCard label={`Average rating · 30d (${data.rating_30d.count})`} value={data.rating_30d.average == null ? '—' : `${data.rating_30d.average.toFixed(2)} / 5`} color={hue(3)} icon={I.ICheck} delay={2} />
          </div>

          <div className="lg-dash-grid">
            <VStack gap={4}>
              <Panel title="Completed bookings" subtitle="Booked in the last 14 IST days; dashed line is the previous 14 days" className="lg-rise lg-rise-2">
                <AreaChart data={series.completed} compare={series.prevCompleted} color={hue(0)} height={250} />
              </Panel>
              <div className="lg-dash-2col">
                <Panel title="Completed fares by booking day" subtitle="Gross fares before referral credits · 14 days" className="lg-rise lg-rise-3">
                  <AreaChart data={series.revenue} color={hue(2)} height={200} valueFmt={(v) => `₹${Math.round(v).toLocaleString('en-IN')}`} />
                </Panel>
                <Panel title="Hourly demand" subtitle="Bookings per IST hour · last 14 days" className="lg-rise lg-rise-4">
                  <BarChart data={series.byHour} height={200} colors={[hue(1)]} />
                </Panel>
              </div>
              <div className="lg-dash-2col">
                <Panel title="Patient condition" subtitle="Latest recorded level; includes unrecorded · 14 days" className="lg-rise lg-rise-5">
                  {series.byCondition.length ? <BarChart data={series.byCondition} horizontal /> : <Text type="supporting">No bookings in this period.</Text>}
                </Panel>
                <Panel title="Cancellation reasons" subtitle="Cancelled bookings from the last 14 days" className="lg-rise lg-rise-6">
                  {series.cancelReasons.length ? <BarChart data={series.cancelReasons} horizontal colors={[hue(7), hue(5), hue(0), hue(3), hue(1)]} /> : <Text type="supporting">No cancellations in this period.</Text>}
                </Panel>
              </div>
            </VStack>

            <VStack gap={4}>
              <Panel title="Bookings by ambulance type" subtitle="Requested type, not online fleet units · 14 days" className="lg-rise lg-rise-3">
                {series.byType.length ? <HStack gap={4} vAlign="center" wrap="wrap"><Donut data={series.byType} size={168} thickness={24} centerValue={totals.rides} centerLabel="bookings" /><StackItem size="fill"><ChartLegend data={series.byType} /></StackItem></HStack> : <Text type="supporting">No bookings in this period.</Text>}
              </Panel>
              <Panel title="Ride status" subtitle="Current status of bookings made in the last 14 days" className="lg-rise lg-rise-4">
                {series.byStatus.length ? <HStack gap={4} vAlign="center" wrap="wrap"><Donut data={series.byStatus} size={168} thickness={24} centerValue={totals.rides} centerLabel="bookings" /><StackItem size="fill"><ChartLegend data={series.byStatus} /></StackItem></HStack> : <Text type="supporting">No bookings in this period.</Text>}
              </Panel>
              <Panel title="Live activity" subtitle={`${activityConnected ? 'Connected' : 'Reconnecting'} · latest operational events`} className="lg-rise lg-rise-5" pad={0}>
                {activityError && !activity.length ? <Text role="alert" style={{ color: 'var(--color-error)', padding: 16 }}>{activityError}</Text> : activity.length ? (
                  <VStack gap={0}>
                    {activity.slice(0, 8).map((event) => {
                      const view = activityView(event);
                      const Icon = view.icon;
                      return <HStack key={event.id} gap={3} vAlign="center" padding={3} style={{ borderBottom: '1px solid var(--color-border)' }}>
                        <span style={{ display: 'inline-flex', padding: 8, borderRadius: 10, color: view.color, background: `color-mix(in srgb, ${view.color} 14%, transparent)` }}><Icon size={17} /></span>
                        <StackItem size="fill"><VStack gap={0}><Text size="sm" weight="semibold">{view.title}</Text><Text type="supporting" size="sm">{view.detail || 'Network event'}</Text></VStack></StackItem>
                        <Text type="supporting" size="sm">{updatedTime(event.created_at)}</Text>
                      </HStack>;
                    })}
                  </VStack>
                ) : <Text type="supporting" style={{ padding: 16 }}>No operational activity recorded yet.</Text>}
              </Panel>
              <Panel title="Current operations" subtitle="Live ride statuses; location counts are local to this backend" className="lg-rise lg-rise-5">
                <VStack gap={0}>
                  <DetailRow icon={I.IBookings} label="Searching">{data.active.searching}</DetailRow>
                  <DetailRow icon={I.IDrivers} label="Assigned">{data.active.assigned}</DetailRow>
                  <DetailRow icon={I.ILocate} label="Arrived">{data.active.arrived}</DetailRow>
                  <DetailRow icon={I.IActivity} label="In progress">{data.active.in_progress}</DetailRow>
                  <DetailRow icon={I.IDrivers} label="Available drivers">{data.drivers.available}</DetailRow>
                  <DetailRow icon={I.IDrivers} label="Busy drivers">{data.drivers.busy}</DetailRow>
                </VStack>
              </Panel>
              <Panel title="Today's results" subtitle="Bookings created, rides completed and rides cancelled today · IST" className="lg-rise lg-rise-6">
                <VStack gap={0}>
                  <DetailRow icon={I.IBookings} label="New bookings">{data.today.rides}</DetailRow>
                  <DetailRow icon={I.ICheck} label="Completed">{data.today.completed}</DetailRow>
                  <DetailRow icon={I.IBookings} label="Cancelled">{data.today.cancelled}</DetailRow>
                </VStack>
              </Panel>
              <Text type="supporting" size="sm">Assignment time runs from booking to driver assignment. Completion rate excludes unfinished rides. Acknowledge and resolve safety alerts from SOS & Safety.</Text>
            </VStack>
          </div>
        </>
      )}
    </VStack>
  );
}
