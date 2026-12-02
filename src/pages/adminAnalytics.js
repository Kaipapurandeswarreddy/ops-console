import { useCallback, useEffect, useRef, useState } from 'react';
import { api } from '../api.js';
import { getCachedPage, setCachedPage } from '../cache/db.js';
import { useCentrifugeChannel } from '../adminSocket.js';

const FALLBACK_REFRESH_MS = 180000; // 3-minute safety sync when visible
const EVENT_COOLDOWN_MS = 15000;    // Cooldown between event-driven refreshes
const VISIBILITY_STALE_MS = 60000;  // Only refresh on tab resume if older than 60s

const STATS_CHANNELS = new Set([
  'ride:requested',
  'ride:accepted',
  'ride:arrived',
  'ride:started',
  'ride:completed',
  'ride:cancelled',
  'ride:condition_updated',
  'safety:stopped_emergency',
]);

export function useAdminAnalytics(path, range) {
  const [result, setResult] = useState(null);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(true);
  const [revision, setRevision] = useState(0);
  const lastFetchedRef = useRef(0);
  const eventTimerRef = useRef(null);
  const refresh = useCallback(() => setRevision((n) => n + 1), []);

  useEffect(() => {
    const controller = new AbortController();
    let timer;
    let pending = false;
    const schedule = () => {
      clearTimeout(timer);
      timer = setTimeout(() => {
        if (!document.hidden) load();
        else schedule();
      }, FALLBACK_REFRESH_MS);
    };
    const load = async (allowCache = false) => {
      if (pending || controller.signal.aborted) return;
      clearTimeout(timer);
      pending = true;
      setLoading(true);
      setError('');
      const cacheKey = `analytics:${path}:${range}`;
      try {
        if (allowCache) {
          const cached = await getCachedPage(cacheKey, 60 * 1000);
          if (cached?.data && !controller.signal.aborted) {
            lastFetchedRef.current = cached.cachedAt || Date.now();
            setResult({ path, range, payload: cached.data });
            setLoading(false);
            schedule();
            return;
          }
        }
        const payload = await api(path, { body: { range }, signal: controller.signal });
        if (!controller.signal.aborted) {
          await setCachedPage(cacheKey, payload, 1);
          lastFetchedRef.current = Date.now();
          setResult({ path, range, payload });
        }
      } catch (e) {
        if (!controller.signal.aborted) setError(e.message || 'Failed to load analytics');
      } finally {
        pending = false;
        if (!controller.signal.aborted) {
          setLoading(false);
          schedule();
        }
      }
    };
    const onVisibility = () => {
      if (!document.hidden && Date.now() - lastFetchedRef.current > VISIBILITY_STALE_MS) {
        load(false);
      }
    };
    load(revision === 0);
    document.addEventListener('visibilitychange', onVisibility);
    return () => {
      controller.abort();
      clearTimeout(timer);
      clearTimeout(eventTimerRef.current);
      document.removeEventListener('visibilitychange', onVisibility);
    };
  }, [path, range, revision]);

  const onActivityMessage = useCallback((message) => {
    if (message?.type !== 'ADMIN_ACTIVITY') return;
    const ch = message.payload?.channel;
    if (!STATS_CHANNELS.has(ch)) return;
    if (document.hidden) return;
    const elapsed = Date.now() - lastFetchedRef.current;
    const waitMs = elapsed >= EVENT_COOLDOWN_MS ? 1500 : (EVENT_COOLDOWN_MS - elapsed);
    clearTimeout(eventTimerRef.current);
    eventTimerRef.current = setTimeout(() => {
      refresh();
    }, waitMs);
  }, [refresh]);

  useCentrifugeChannel('admin:activity', onActivityMessage, refresh);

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
