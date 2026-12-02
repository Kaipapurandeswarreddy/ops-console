import React, { useEffect, useRef, useState } from 'react';
import { HStack } from '@astryxdesign/core/HStack';
import { VStack } from '@astryxdesign/core/VStack';
import { StackItem } from '@astryxdesign/core/Stack';
import { Button } from '@astryxdesign/core/Button';
import { Text } from '@astryxdesign/core/Text';
import { Badge } from '@astryxdesign/core/Badge';
import { TextInput } from '@astryxdesign/core/TextInput';
import { Switch } from '@astryxdesign/core/Switch';
import { pixel } from '@astryxdesign/core/Table';
import { api } from '../api.js';
import { getCachedPage, setCachedPage, invalidateCachedPrefix } from '../cache/db.js';
import { RecordTablePage } from './common.jsx';
import { GlassCard, DetailRow, PageHeader, StatTile, InitialsAvatar, fmtMoney } from '../ui.jsx';
import * as I from '../icons.jsx';

const PAGE_SIZE = 50;
const EMPTY = [];
const valueOrDash = (value) => value === undefined || value === null || value === '' ? '—' : String(value);
const dateLabel = (value) => value && Number.isFinite(Date.parse(value)) ? new Date(value).toLocaleString('en-IN') : '—';
const moneyLabel = (value) => Number.isFinite(value) ? fmtMoney(value) : '—';

function requestError(error) {
  const detail = error?.message || 'The request could not be completed.';
  if (error?.status === 401) return `${detail} Sign in again, then retry.`;
  if (error?.status === 403) return `${detail} Check your admin access and API key, then retry.`;
  return `${detail} Check the API connection/settings and retry; contact an administrator if it persists.`;
}

function requireArray(data) {
  if (!Array.isArray(data)) throw new Error('Unexpected response: expected a list. Check the backend API version.');
  return data;
}

// Keep refresh data visible, but never expose another page/user's response.
function useArrayResource(path, { body, method = 'POST', validate = requireArray, cachePrefix = '', cacheTtlMs = 0 } = {}) {
  const payload = JSON.stringify(body);
  const scope = `${method}:${path}:${payload}`;
  const [revision, setRevision] = useState(0);
  const [state, setState] = useState({ scope, data: EMPTY, loading: true, loaded: false, error: '' });
  useEffect(() => {
    let active = true;
    const cacheKey = cachePrefix ? `${cachePrefix}${scope}` : '';
    setState((previous) => ({
      scope, data: previous.scope === scope ? previous.data : EMPTY,
      loaded: previous.scope === scope && previous.loaded, loading: true, error: '',
    }));
    (async () => {
      try {
        if (cacheKey && cacheTtlMs > 0 && revision === 0) {
          const cached = await getCachedPage(cacheKey, cacheTtlMs);
          if (cached && Array.isArray(cached.data)) {
            if (active) setState({ scope, data: cached.data, loading: false, loaded: true, error: '' });
            return;
          }
        }
        const raw = await api(path, { method, body: payload === undefined ? undefined : JSON.parse(payload) });
        const data = validate(raw);
        if (cacheKey && cacheTtlMs > 0) await setCachedPage(cacheKey, data, data.length);
        if (active) setState({ scope, data, loading: false, loaded: true, error: '' });
      } catch (error) {
        if (active) setState((previous) => ({ ...previous, loading: false, error: requestError(error) }));
      }
    })();
    return () => { active = false; };
  }, [path, method, payload, scope, revision, validate, cachePrefix, cacheTtlMs]);
  const refresh = () => {
    if (cachePrefix) invalidateCachedPrefix(cachePrefix);
    setState((previous) => ({ ...previous, loading: true, error: '' }));
    setRevision((n) => n + 1);
  };
  return {
    ...(state.scope === scope ? state : { data: EMPTY, loading: true, loaded: false, error: '' }),
    refresh,
  };
}

function ResourceNotice({ resource, noun, empty, onRetry = resource.refresh }) {
  if (resource.loading) return <div role="status"><Text type="supporting">{resource.loaded ? 'Refreshing' : 'Loading'} {noun}…</Text></div>;
  if (resource.error) return (
    <GlassCard padding={3}>
      <VStack gap={2}>
        <div role="alert"><Text>{resource.error}{resource.loaded ? ' Previously loaded data may be outdated.' : ''}</Text></div>
        <Button label="Retry" size="sm" variant="secondary" onClick={onRetry} />
      </VStack>
    </GlassCard>
  );
  if (resource.loaded && !resource.data.length) return <div role="status"><Text type="supporting">{empty}</Text></div>;
  return null;
}

function RefreshButton({ resource, onClick = resource.refresh, disabled = false }) {
  return <Button label="Refresh" size="sm" variant="secondary" icon={<I.IRefresh size={16} />} isDisabled={resource.loading || disabled} onClick={onClick} />;
}

function UserRideHistory({ userId }) {
  const resource = useArrayResource('/api/v2/admin/rides/user/list', { body: { id: userId } });
  const rides = [...resource.data].sort((a, b) => (Date.parse(b.time?.created_at) || 0) - (Date.parse(a.time?.created_at) || 0)).slice(0, 100);
  return (
    <VStack gap={3} style={{ marginTop: 24 }}>
      <HStack gap={2} vAlign="center">
        <StackItem size="fill"><Text weight="semibold">Ride history</Text></StackItem>
        <RefreshButton resource={resource} />
      </HStack>
      <Text type="supporting" size="sm">History includes up to 100 recent rides, not a lifetime count.</Text>
      <ResourceNotice resource={resource} noun="ride history" empty="No recent rides returned for this user." />
      {rides.map((ride) => (
        <details key={ride._id} style={{ borderBottom: '1px solid var(--color-border)', paddingBottom: 8 }}>
          <summary style={{ cursor: 'pointer' }}>
            <Text size="sm">{dateLabel(ride.time?.created_at)} · {valueOrDash(ride.status)} · {moneyLabel(ride.fare?.total)}</Text>
          </summary>
          <DetailRow icon={I.IBookings} label="Ride ID">{valueOrDash(ride._id)}</DetailRow>
          <DetailRow icon={I.IActivity} label="Status"><Badge label={ride.status || 'Unknown'} variant={ride.status === 'COMPLETED' ? 'success' : 'neutral'} /></DetailRow>
          <DetailRow icon={I.ILocate} label="Pickup address">{valueOrDash(ride.pickup_address)}</DetailRow>
          <DetailRow icon={I.ILocate} label="Drop address">{valueOrDash(ride.drop_address)}</DetailRow>
          <DetailRow icon={I.IRupee} label="Total fare">{moneyLabel(ride.fare?.total)}</DetailRow>
          <DetailRow icon={I.IClock} label="Created">{dateLabel(ride.time?.created_at)}</DetailRow>
          {ride.driver_name && <DetailRow icon={I.IDrivers} label="Driver">{ride.driver_name}</DetailRow>}
          <DetailRow icon={I.IDrivers} label="Driver ID">{valueOrDash(ride.driver_id)}</DetailRow>
          {ride.hospital_name && <DetailRow icon={I.IHospital} label="Hospital">{ride.hospital_name}</DetailRow>}
          <DetailRow icon={I.IHospital} label="Hospital ID">{valueOrDash(ride.hospital_id)}</DetailRow>
          {ride.amb_type_name && <DetailRow icon={I.IAmbulance} label="Ambulance type">{ride.amb_type_name}</DetailRow>}
          <DetailRow icon={I.IAmbulance} label="Ambulance type ID">{valueOrDash(ride.amb_type_id)}</DetailRow>
        </details>
      ))}
    </VStack>
  );
}

export function Users() {
  const [skip, setSkip] = useState(0);
  const resource = useArrayResource('/api/v2/admin/users/list', {
    body: { limit: PAGE_SIZE, skip },
    cachePrefix: 'users:',
    cacheTtlMs: skip > 0 ? 10 * 60 * 1000 : 3 * 60 * 1000,
  });
  const columns = [
    { key: '_id', header: 'User ID', sortable: true, width: pixel(180), render: (r) => <Text type="code" size="sm">{r._id}</Text> },
    { key: 'name', header: 'Customer', sortable: true, render: (r) => <HStack gap={2} vAlign="center"><InitialsAvatar name={r.name || 'Unknown user'} size="sm" /><VStack gap={0}><Text size="sm" weight="medium">{r.name || 'Unknown user'}</Text><Text type="supporting" size="sm">{valueOrDash(r.mobile)}</Text></VStack></HStack> },
    { key: 'my_referral_code', header: 'Own referral code', sortable: true, render: (r) => valueOrDash(r.my_referral_code) },
    { key: 'referral_code', header: 'Referral code used', sortable: true, render: (r) => valueOrDash(r.referral_code) },
    { key: 'created_at', header: 'Member since', sortable: true, render: (r) => <Text size="sm">{dateLabel(r.created_at)}</Text> },
    { key: '__open', header: '', width: pixel(80), align: 'end' },
  ];
  const header = {
    eyebrow: 'Customers', title: 'Users', subtitle: 'Read-only rider accounts. Search and sorting apply to the current page only (up to 50 users).',
    endpoint: 'POST /api/v2/admin/users/list', ready: true,
  };
  return (
    <VStack gap={4}>
      <ResourceNotice resource={resource} noun="users" empty={skip ? 'No users on this page. Use Previous to return.' : 'No user accounts returned.'} />
      {!resource.loaded ? <PageHeader {...header} actions={<RefreshButton resource={resource} />} /> : (
        <RecordTablePage {...header} data={resource.data} columns={columns} idKey="_id"
          searchKeys={['_id', 'name', 'mobile', 'referral_code', 'my_referral_code']} initialSort={{ key: 'created_at', dir: 'desc' }}
          headerActions={<RefreshButton resource={resource} />}
          drawerTitle={(r) => r.name || 'Unknown user'} drawerSubtitle={(r) => r._id}
          renderDrawer={(r) => (
            <VStack gap={0}>
              <DetailRow icon={I.IUsers} label="Full user ID">{r._id}</DetailRow>
              <DetailRow icon={I.IUsers} label="Name">{valueOrDash(r.name)}</DetailRow>
              <DetailRow icon={I.IPhone} label="Mobile">{valueOrDash(r.mobile)}</DetailRow>
              <DetailRow icon={I.IReferrals} label="Own referral code">{valueOrDash(r.my_referral_code)}</DetailRow>
              <DetailRow icon={I.IReferrals} label="Referral code used">{valueOrDash(r.referral_code)}</DetailRow>
              <DetailRow icon={I.ILocate} label="Location (longitude, latitude)">{Array.isArray(r.location?.coordinates) && r.location.coordinates.length >= 2 ? r.location.coordinates.slice(0, 2).map(valueOrDash).join(', ') : '—'}</DetailRow>
              <DetailRow icon={I.IClock} label="Created">{dateLabel(r.created_at)}</DetailRow>
              <UserRideHistory key={r._id} userId={r._id} />
            </VStack>
          )} />
      )}
      <HStack gap={3} vAlign="center" wrap="wrap">
        <Button label="Previous" size="sm" variant="secondary" isDisabled={skip === 0 || resource.loading} onClick={() => setSkip((n) => Math.max(0, n - PAGE_SIZE))} />
        <Text size="sm">Page {skip / PAGE_SIZE + 1} · {resource.loaded ? `${resource.data.length} users loaded on this page` : 'Not loaded'}</Text>
        <Button label="Next" size="sm" variant="secondary" isDisabled={resource.loading || !!resource.error || !resource.loaded || resource.data.length < PAGE_SIZE} onClick={() => setSkip((n) => n + PAGE_SIZE)} />
        <Text type="supporting" size="sm">No total available; a full page may be followed by an empty page.</Text>
      </HStack>
    </VStack>
  );
}

const REFERRAL_TYPES = [
  { type: 'user_to_user', label: 'User to user' },
  { type: 'user_to_driver', label: 'User to driver' },
  { type: 'driver_to_user', label: 'Driver to user' },
  { type: 'driver_to_driver', label: 'Driver to driver' },
];
const REWARD_FIELDS = [
  { key: 'referrer_amount', label: 'Referrer reward (₹)' },
  { key: 'new_user_amount', label: 'New user / driver reward (₹)' },
  { key: 'rides_required', label: 'Rides required', integer: true },
];

function validateConfigs(data) {
  requireArray(data);
  const seen = new Set();
  for (const config of data) {
    if (!config || !REFERRAL_TYPES.some(({ type }) => type === config.type) || seen.has(config.type) || typeof config.enabled !== 'boolean') {
      throw new Error('Unexpected referral configuration. Ask an administrator to check types, duplicates and enabled values before editing.');
    }
    seen.add(config.type);
  }
  return data;
}

function configDrafts(configs) {
  return REFERRAL_TYPES.map(({ type }) => {
    const config = configs.find((row) => row.type === type);
    return {
      ...(config?._id ? { _id: config._id } : {}), type, enabled: config ? config.enabled : false, missing: !config,
      ...Object.fromEntries(REWARD_FIELDS.map(({ key }) => [key, config ? String(config[key] ?? '') : '0'])),
    };
  });
}

function numericError(value, integer) {
  const text = String(value).trim();
  const number = Number(text);
  if (!/^\d+(\.\d+)?$/.test(text) || !Number.isFinite(number)) return 'Enter a finite number of 0 or more.';
  if (integer && !/^\d+$/.test(text)) return 'Enter a whole number of 0 or more.';
  return '';
}

export function Referrals() {
  const resource = useArrayResource('/api/v2/admin/referral/config', {
    method: 'GET',
    validate: validateConfigs,
    cachePrefix: 'referrals:',
    cacheTtlMs: 5 * 60 * 1000,
  });
  const [drafts, setDrafts] = useState([]);
  const [baseline, setBaseline] = useState([]);
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState('');
  const [message, setMessage] = useState('');
  const saveLock = useRef(false);
  const mounted = useRef(false);
  useEffect(() => { mounted.current = true; return () => { mounted.current = false; }; }, []);
  useEffect(() => {
    if (!resource.loaded) return;
    const next = configDrafts(resource.data);
    setDrafts(next);
    setBaseline(next);
    setSaveError('');
  }, [resource.data, resource.loaded]);

  const dirty = drafts.some((row) => row.missing) || JSON.stringify(drafts) !== JSON.stringify(baseline);
  const invalid = drafts.some((row) => REWARD_FIELDS.some(({ key, integer }) => numericError(row[key], integer)));
  const edit = (type, key, value) => {
    if (saveLock.current || resource.loading) return;
    setDrafts((rows) => rows.map((row) => row.type === type ? { ...row, [key]: value } : row));
    setSaveError('');
    setMessage('');
  };
  const refresh = () => {
    if (saveLock.current || resource.loading) return;
    if (dirty && !window.confirm('Discard unsaved referral drafts and reload the saved reward settings?')) return;
    setMessage('');
    resource.refresh();
  };
  const save = async () => {
    if (saveLock.current || resource.loading || resource.error || drafts.length !== 4 || invalid || !dirty) return;
    if (!window.confirm('Save all four referral configurations? This changes referral reward settings, including amounts, required rides and enabled states.')) return;
    saveLock.current = true;
    setSaving(true);
    setSaveError('');
    setMessage('');
    const body = drafts.map(({ missing, ...row }) => ({
      ...row, ...Object.fromEntries(REWARD_FIELDS.map(({ key }) => [key, Number(row[key])])),
    }));
    try {
      await api('/api/v2/admin/referral/config', { method: 'POST', body });
      if (!mounted.current) return;
      const saved = drafts.map((row) => ({ ...row, missing: false }));
      setDrafts(saved);
      setBaseline(saved);
      setMessage('Reward settings saved. Reloading stored configuration to verify.');
      resource.refresh();
    } catch (error) {
      if (mounted.current) setSaveError(`${requestError(error)} Your drafts are retained. Review them before retrying Save.`);
    } finally {
      saveLock.current = false;
      if (mounted.current) setSaving(false);
    }
  };
  return (
    <VStack gap={4}>
      <PageHeader eyebrow="Customers" title="Referrals" subtitle="Referral reward configuration. Changes remain drafts until you explicitly save all settings."
        endpoint="GET / POST /api/v2/admin/referral/config" ready actions={<RefreshButton resource={resource} onClick={refresh} disabled={saving} />} />
      <ResourceNotice resource={resource} noun="referral settings" empty="No saved referral configurations returned. All four types below start as disabled, unsaved defaults." onRetry={refresh} />
      {message && <div role="status"><Text>{resource.loading ? message : 'Reward settings saved. Check the configuration below; any reload error is shown above.'}</Text></div>}
      {saveError && <div role="alert"><Text style={{ color: 'var(--color-error)' }}>{saveError}</Text></div>}
      <div className="lg-dash-grid">
        {drafts.map((row, index) => (
          <GlassCard key={row.type} padding={4}>
            <VStack gap={3}>
              <HStack gap={2} vAlign="center" wrap="wrap">
                <Text weight="semibold">{REFERRAL_TYPES[index].label}</Text>
                <Badge label={row.missing ? 'Unsaved default' : JSON.stringify(row) !== JSON.stringify(baseline[index]) ? 'Unsaved changes' : 'Saved'} variant={row.missing || JSON.stringify(row) !== JSON.stringify(baseline[index]) ? 'warning' : 'neutral'} />
              </HStack>
              <Text type="code" size="sm">{row.type}</Text>
              {row._id && <Text type="supporting" size="sm">ID: {row._id}</Text>}
              {row.missing && <Text type="supporting" size="sm">This type was not returned by the server. Zero amounts and disabled state are editable defaults, not saved settings.</Text>}
              {REWARD_FIELDS.map(({ key, label, integer }) => {
                const error = numericError(row[key], integer);
                return <TextInput key={key} label={label} value={row[key]} onChange={(value) => edit(row.type, key, value)}
                  inputMode={integer ? 'numeric' : 'decimal'} isRequired isDisabled={saving || resource.loading} width="100%"
                  status={error ? { type: 'error', message: error } : undefined} />;
              })}
              <Switch label="Enabled" description="Draft only; use Save all settings to apply." value={row.enabled} isDisabled={saving || resource.loading} onChange={(value) => edit(row.type, 'enabled', value)} />
            </VStack>
          </GlassCard>
        ))}
      </div>
      {resource.loaded && <Button label={saving ? 'Saving…' : 'Save all settings'} variant="primary" isDisabled={saving || resource.loading || !!resource.error || drafts.length !== 4 || invalid || !dirty} onClick={save} />}
    </VStack>
  );
}

export function Feedback() {
  const resource = useArrayResource('/api/v2/admin/feedback/list', {
    cachePrefix: 'feedback:',
    cacheTtlMs: 3 * 60 * 1000,
  });
  const feedback = resource.data.map((row) => ({ ...row, user_label: row.user_name || row.user_id || 'Unknown user', driver_label: row.driver_name || row.driver_id || 'Unknown driver' }));
  const ratings = feedback.map((row) => row.rating).filter((rating) => Number.isFinite(rating) && rating >= 1 && rating <= 5);
  const count = ratings.length;
  const average = count ? (ratings.reduce((sum, rating) => sum + rating, 0) / count).toFixed(2) : '—';
  const satisfaction = count ? Math.round(ratings.filter((rating) => rating >= 4).length / count * 100) : 0;
  // Non-overlapping ranges account for every fractional rating without rounding it.
  const distribution = [5, 4, 3, 2, 1].map((lower) => ({
    label: lower === 5 ? '5' : `${lower}–<${lower + 1}`,
    count: ratings.filter((rating) => lower === 5 ? rating === 5 : rating >= lower && rating < lower + 1).length,
  }));
  const columns = [
    { key: 'user_label', header: 'Customer', sortable: true, render: (r) => <Text size="sm" weight="medium">{r.user_label}</Text> },
    { key: 'driver_label', header: 'Driver', sortable: true, render: (r) => <Text size="sm">{r.driver_label}</Text> },
    { key: 'rating', header: 'Rating', sortable: true, width: pixel(100), render: (r) => <Text size="sm" className="lg-tnum">{valueOrDash(r.rating)} / 5</Text> },
    { key: 'content', header: 'Comment', render: (r) => <Text size="sm">{valueOrDash(r.content)}</Text> },
    { key: 'ride_id', header: 'Ride ID', sortable: true, render: (r) => <Text type="code" size="sm">{valueOrDash(r.ride_id)}</Text> },
    { key: 'created_at', header: 'Created', sortable: true, render: (r) => <Text size="sm">{dateLabel(r.created_at)}</Text> },
    { key: '__open', header: '', width: pixel(80), align: 'end' },
  ];
  const header = {
    eyebrow: 'Customers', title: 'Feedback', subtitle: 'Read-only rider ratings and verbatim comments. Search by names, IDs, rating or comment.',
    endpoint: 'POST /api/v2/admin/feedback/list', ready: true,
  };
  return (
    <VStack gap={4}>
      <ResourceNotice resource={resource} noun="feedback" empty="No feedback has been returned." />
      {!resource.loaded ? <PageHeader {...header} actions={<RefreshButton resource={resource} />} /> : (
        <>
          <RecordTablePage {...header} data={feedback} columns={columns} idKey="_id"
            searchKeys={['_id', 'user_id', 'user_name', 'driver_id', 'driver_name', 'ride_id', 'rating', 'content']}
            initialSort={{ key: 'created_at', dir: 'desc' }} headerActions={<RefreshButton resource={resource} />}
            drawerTitle={(r) => `Feedback from ${r.user_label}`} drawerSubtitle={(r) => r._id}
            renderDrawer={(r) => (
              <VStack gap={0}>
                <DetailRow icon={I.IFeedback} label="Feedback ID">{r._id}</DetailRow>
                <DetailRow icon={I.IUsers} label="User name">{valueOrDash(r.user_name)}</DetailRow>
                <DetailRow icon={I.IUsers} label="User ID">{valueOrDash(r.user_id)}</DetailRow>
                <DetailRow icon={I.IDrivers} label="Driver name">{valueOrDash(r.driver_name)}</DetailRow>
                <DetailRow icon={I.IDrivers} label="Driver ID">{valueOrDash(r.driver_id)}</DetailRow>
                <DetailRow icon={I.IBookings} label="Ride ID">{valueOrDash(r.ride_id)}</DetailRow>
                <DetailRow icon={I.IStar} label="Exact rating">{valueOrDash(r.rating)} / 5</DetailRow>
                <DetailRow icon={I.IFeedback} label="Comment"><span style={{ whiteSpace: 'pre-wrap' }}>{valueOrDash(r.content)}</span></DetailRow>
                <DetailRow icon={I.IClock} label="Created">{dateLabel(r.created_at)}</DetailRow>
              </VStack>
            )} />
          <Text type="supporting" size="sm">Summary covers all loaded feedback; search filters the table only. {count} valid ratings from {feedback.length} records.</Text>
          <HStack gap={3} wrap="wrap">
            <StatTile label="Average rating" value={average} sub="Out of 5" />
            <StatTile label="Satisfaction" value={`${satisfaction}%`} sub="Rated 4 or higher" color="var(--color-success)" />
            <StatTile label="Needs attention" value={ratings.filter((rating) => rating <= 2).length} sub="Rated 2 or lower" color="var(--color-error)" />
          </HStack>
          <GlassCard padding={4}>
            <VStack gap={2}>
              <Text weight="semibold">Rating distribution (exact-value ranges)</Text>
              {distribution.map((bucket) => (
                <HStack key={bucket.label} gap={3} vAlign="center">
                  <Text size="sm" style={{ width: 55 }}>{bucket.label}</Text>
                  <div aria-hidden="true" style={{ flex: 1, height: 8, borderRadius: 4, background: 'var(--color-background-muted)', overflow: 'hidden' }}>
                    <div style={{ width: `${count ? bucket.count / count * 100 : 0}%`, height: '100%', background: 'var(--color-text-accent)' }} />
                  </div>
                  <Text size="sm" className="lg-tnum">{bucket.count}</Text>
                </HStack>
              ))}
            </VStack>
          </GlassCard>
        </>
      )}
    </VStack>
  );
}
