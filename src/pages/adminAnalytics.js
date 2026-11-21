import { useCallback, useEffect, useState } from 'react';
import { api } from '../api.js';

export function useAdminAnalytics(path, range) {
  const [result, setResult] = useState(null);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(true);
  const [revision, setRevision] = useState(0);
  const refresh = useCallback(() => setRevision((n) => n + 1), []);

  useEffect(() => {
    const controller = new AbortController();
    let timer;
    let pending = false;
    const load = async () => {
      if (pending || controller.signal.aborted) return;
      clearTimeout(timer);
      pending = true;
      setLoading(true);
      setError('');
      try {
        const payload = await api(path, { body: { range }, signal: controller.signal });
        if (!controller.signal.aborted) setResult({ path, range, payload });
      } catch (e) {
        if (!controller.signal.aborted) setError(e.message || 'Failed to load analytics');
      } finally {
        pending = false;
        if (!controller.signal.aborted) {
          setLoading(false);
          timer = setTimeout(() => { if (!document.hidden) load(); else schedule(); }, 30000);
        }
      }
    };
    const schedule = () => {
      timer = setTimeout(() => { if (!document.hidden) load(); else schedule(); }, 30000);
    };
    const onVisibility = () => { if (!document.hidden) load(); };
    load();
    document.addEventListener('visibilitychange', onVisibility);
    return () => {
      controller.abort();
      clearTimeout(timer);
      document.removeEventListener('visibilitychange', onVisibility);
    };
  }, [path, range, revision]);

  const data = result?.path === path && result?.range === range ? result.payload : null;
  return { data, error, loading, refresh };
}

const labels = {
  SEARCHING: 'Searching', ASSIGNED: 'Assigned', ARRIVED: 'Arrived', IN_PROGRESS: 'In progress', COMPLETED: 'Completed', CANCELLED: 'Cancelled',
  stable: 'Stable', serious: 'Serious', critical: 'Critical', worsening: 'Worsening', unrecorded: 'Not recorded',
  no_drivers: 'No drivers available', all_drivers_exhausted: 'No driver accepted', user_cancelled_before_assignment: 'User cancelled before assignment',
  user_cancelled: 'User cancelled', driver_cancelled: 'Driver cancelled', unspecified: 'Not specified',
};

export function chartSeries(data) {
  const dateLabel = (value) => new Date(`${value}T00:00:00+05:30`).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', timeZone: 'Asia/Kolkata' });
  const daily = (points, key) => points.map((p) => ({ label: dateLabel(p.date), value: p[key] }));
  const counts = (points) => points.map((p) => ({ label: labels[p.label] || p.label.replaceAll('_', ' '), value: p.count }));
  return {
    rides: daily(data.daily, 'rides'), prevRides: daily(data.prev_daily, 'rides'),
    completed: daily(data.daily, 'completed'), prevCompleted: daily(data.prev_daily, 'completed'),
    revenue: daily(data.daily, 'revenue'), prevRevenue: daily(data.prev_daily, 'revenue'),
    byHour: data.by_hour.map((value, hour) => ({ label: `${hour}:00`, value })),
    byCondition: counts(data.by_condition), byType: counts(data.by_type), byStatus: counts(data.by_status), cancelReasons: counts(data.cancel_reasons),
  };
}

export function changePct(current, previous) {
  return previous > 0 ? Math.round((current - previous) / previous * 1000) / 10 : null;
}

export function percent(value) {
  return value == null ? '—' : `${value.toFixed(1)}%`;
}

export function assignmentTime(seconds) {
  return seconds == null ? '—' : seconds < 60 ? `${seconds.toFixed(1)}s` : `${(seconds / 60).toFixed(1)}m`;
}

export function updatedTime(value) {
  return new Date(value).toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit', second: '2-digit', timeZone: 'Asia/Kolkata' });
}
