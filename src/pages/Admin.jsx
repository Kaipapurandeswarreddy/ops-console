import React, { useCallback, useEffect, useState } from 'react';
import { HStack } from '@astryxdesign/core/HStack';
import { VStack } from '@astryxdesign/core/VStack';
import { StackItem } from '@astryxdesign/core/Stack';
import { Button } from '@astryxdesign/core/Button';
import { Text } from '@astryxdesign/core/Text';
import { Heading } from '@astryxdesign/core/Heading';
import { Badge } from '@astryxdesign/core/Badge';
import { TextInput } from '@astryxdesign/core/TextInput';
import { Selector } from '@astryxdesign/core/Selector';
import { Dialog, DialogHeader } from '@astryxdesign/core/Dialog';
import { Switch } from '@astryxdesign/core/Switch';
import { Slider } from '@astryxdesign/core/Slider';
import { pixel } from '@astryxdesign/core/Table';
import { useToast } from '@astryxdesign/core/Toast';
import { useStore } from '../store.jsx';
import { api, getApiBase, setApiBase, resetApiBase, getEnvApiBase, isApiBaseOverridden } from '../api.js';
import { getCachedPage, setCachedPage, invalidateCachedPrefix } from '../cache/db.js';
import { RecordTablePage } from './common.jsx';
import { GlassCard, Panel, PageHeader, DetailRow, InitialsAvatar, Segmented, useUndoToast, fmtDate, fmtTime, parseDecimal, sound } from '../ui.jsx';
import * as I from '../icons.jsx';
import { hue } from '../data.js';

const ROLE_OPTIONS = [
  { value: 'admin', label: 'Admin (Operations)' },
  { value: 'super_admin', label: 'Super Admin' },
];

const roleVariant = {
  super_admin: 'purple',
  'Super Admin': 'purple',
  admin: 'info',
  Admin: 'info',
  '': 'info',
};

const roleLabel = (role) => {
  if (role === 'super_admin') return 'Super Admin';
  if (role === 'admin') return 'Admin';
  return role || 'Admin';
};

function StaffDrawerEditor({ staffMember, onSave }) {
  const [name, setName] = useState(staffMember.name || '');
  const [mobile, setMobile] = useState(staffMember.mobile || '');
  const [role, setRole] = useState(staffMember.role || 'admin');
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    setName(staffMember.name || '');
    setMobile(staffMember.mobile || '');
    setRole(staffMember.role || 'admin');
    setPassword('');
    setError('');
  }, [staffMember]);

  const save = async () => {
    if (busy) return;
    setBusy(true);
    setError('');
    try {
      await onSave({ id: staffMember.id, name, mobile, role, password });
    } catch (err) {
      setError(err.message || 'Update failed');
    } finally {
      setBusy(false);
    }
  };

  return (
    <VStack gap={3} padding={3}>
      {error && <Text style={{ color: 'var(--color-error)' }}>{error}</Text>}
      <DetailRow icon={I.IUsers} label="Username / Email">{staffMember.username || staffMember.email}</DetailRow>
      <DetailRow icon={I.IShield} label="Status">
        <Badge label={staffMember.active ? 'Active' : 'Suspended'} variant={staffMember.active ? 'success' : 'error'} />
      </DetailRow>
      <DetailRow icon={I.IClock} label="Created">{fmtDate(staffMember.created_at)}</DetailRow>
      {staffMember.updated_at && <DetailRow icon={I.IClock} label="Last updated">{fmtTime(staffMember.updated_at)}</DetailRow>}
      
      <TextInput label="Full name" value={name} onChange={setName} isRequired />
      <TextInput label="Mobile" value={mobile} onChange={setMobile} placeholder="10-digit mobile" />
      <VStack gap={1}>
        <span className="lg-eyebrow" aria-hidden="true">Role</span>
        <Selector label="Role" options={ROLE_OPTIONS} value={role} onChange={setRole} />
      </VStack>
      <TextInput label="Reset password" type="password" value={password} onChange={setPassword} placeholder="Leave empty to keep unchanged" />
      <Button label={busy ? "Saving…" : "Save changes"} variant="secondary" isDisabled={busy || !name.trim()} onClick={save} />
    </VStack>
  );
}

function CreateStaffDialog({ isSuperAdmin, onClose, onCreate }) {
  const [name, setName] = useState('');
  const [username, setUsername] = useState('');
  const [mobile, setMobile] = useState('');
  const [role, setRole] = useState('admin');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  const roleOptions = isSuperAdmin
    ? ROLE_OPTIONS
    : ROLE_OPTIONS.filter((o) => o.value !== 'super_admin');

  const submit = async (e) => {
    e.preventDefault();
    if (busy) return;
    if (!name.trim()) {
      setError('Full name is required');
      return;
    }
    if (username.trim().length < 3) {
      setError('Username must be at least 3 characters');
      return;
    }
    if (password.length < 6) {
      setError('Password must be at least 6 characters');
      return;
    }
    if (password !== confirmPassword) {
      setError('Passwords do not match');
      return;
    }
    setBusy(true);
    setError('');
    try {
      await onCreate({
        name: name.trim(),
        username: username.trim(),
        mobile: mobile.trim(),
        role,
        password,
      });
      onClose();
    } catch (err) {
      setError(err.message || 'Failed to create staff member');
    } finally {
      setBusy(false);
    }
  };

  return (
    <Dialog isOpen onOpenChange={(open) => { if (!open && !busy) onClose(); }} width={460} purpose="form">
      <form onSubmit={submit}>
        <VStack gap={3}>
          <DialogHeader title="Add staff member" subtitle="Provision an administrator account with role-based console access." onOpenChange={(open) => { if (!open && !busy) onClose(); }} />
          {error && <Text size="sm" role="alert" style={{ color: 'var(--color-error)' }}>{error}</Text>}
          <TextInput label="Full name" value={name} onChange={setName} placeholder="e.g. Ananya Rao" width="100%" hasAutoFocus isRequired />
          <TextInput label="Username or Work email" value={username} onChange={setUsername} placeholder="e.g. ananya@ambigo.in" width="100%" isRequired />
          <TextInput label="Mobile (optional)" value={mobile} onChange={setMobile} placeholder="10-digit phone for OTP login" width="100%" />
          <VStack gap={1}>
            <span className="lg-eyebrow" aria-hidden="true">Role</span>
            <Selector label="Role" options={roleOptions} value={role} onChange={setRole} />
          </VStack>
          <TextInput label="Password" type="password" value={password} onChange={setPassword} placeholder="Min 6 characters" width="100%" isRequired />
          <TextInput label="Confirm password" type="password" value={confirmPassword} onChange={setConfirmPassword} placeholder="Repeat password" width="100%" isRequired />
          <HStack gap={2} hAlign="end" style={{ paddingTop: 6 }}>
            <Button label="Cancel" variant="ghost" isDisabled={busy} onClick={onClose} />
            <Button label={busy ? 'Creating…' : 'Create staff'} type="submit" variant="primary" isDisabled={busy || !name.trim() || username.trim().length < 3 || password.length < 6} />
          </HStack>
        </VStack>
      </form>
    </Dialog>
  );
}

export function Staff() {
  const { isSuperAdmin } = useStore();
  const showToast = useToast();
  const toast = useCallback((body, type = 'info') => {
    showToast({ body, type, isAutoHide: true, autoHideDuration: 5000 });
  }, [showToast]);

  const [staff, setStaff] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [creating, setCreating] = useState(false);

  const loadStaff = useCallback(async (force = false) => {
    setLoading(true);
    setError('');
    try {
      if (!force) {
        const cached = await getCachedPage('staff:list', 5 * 60 * 1000);
        if (cached && Array.isArray(cached.data)) {
          setStaff(cached.data);
          setLoading(false);
          return;
        }
      }
      const data = await api('/api/v2/admin/staff/list', { method: 'POST' });
      const list = Array.isArray(data) ? data : [];
      await setCachedPage('staff:list', list, list.length);
      setStaff(list);
    } catch (err) {
      setError(err.message || 'Failed to load staff list');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadStaff();
  }, [loadStaff]);

  const handleCreate = async (payload) => {
    await api('/api/v2/admin/staff/create', { method: 'POST', body: payload });
    await invalidateCachedPrefix('staff:');
    sound.play('success');
    toast(`${payload.name} added to staff`, 'success');
    loadStaff(true);
  };

  const handleUpdate = async (patch) => {
    try {
      await api('/api/v2/admin/staff/update', { method: 'POST', body: patch });
      await invalidateCachedPrefix('staff:');
      sound.play('success');
      toast(`Staff details updated`, 'success');
      loadStaff(true);
    } catch (err) {
      toast(err.message || 'Failed to update staff', 'error');
      throw err;
    }
  };

  const handleToggle = async (r) => {
    const nextActive = !r.active;
    const action = nextActive ? 'activate' : 'suspend';
    if (!window.confirm(`Are you sure you want to ${action} ${r.name || r.username}?`)) return;
    try {
      await api('/api/v2/admin/staff/toggle', { method: 'POST', body: { id: r.id, active: nextActive } });
      await invalidateCachedPrefix('staff:');
      sound.play('toggle');
      toast(`Staff member ${action}d`, 'success');
      loadStaff(true);
    } catch (err) {
      toast(err.message || `Failed to ${action} staff member`, 'error');
    }
  };

  const handleDelete = async (r) => {
    if (!window.confirm(`Permanently remove staff member "${r.name || r.username}"? This cannot be undone.`)) return;
    try {
      await api('/api/v2/admin/staff/delete', { method: 'POST', body: { id: r.id } });
      await invalidateCachedPrefix('staff:');
      sound.play('delete');
      toast(`Staff member removed`, 'success');
      loadStaff(true);
    } catch (err) {
      toast(err.message || 'Failed to remove staff member', 'error');
    }
  };

  const handleBulkToggle = async (ids, active, clear) => {
    const action = active ? 'activate' : 'suspend';
    try {
      for (const id of ids) {
        await api('/api/v2/admin/staff/toggle', { method: 'POST', body: { id, active } });
      }
      await invalidateCachedPrefix('staff:');
      sound.play('success');
      toast(`${ids.length} staff member(s) ${action}d`, 'success');
      clear();
      loadStaff(true);
    } catch (err) {
      toast(err.message || `Bulk ${action} failed`, 'error');
    }
  };

  const columns = [
    { key: 'id', header: 'ID', sortable: true, width: pixel(120), render: (r) => <Text type="code" size="sm">{(r.id || '').slice(0, 8)}</Text> },
    { key: 'name', header: 'Member', sortable: true, render: (r) => (
      <HStack gap={2} vAlign="center">
        <InitialsAvatar name={r.name || r.username || 'Staff'} size="sm" />
        <VStack gap={0}>
          <Text size="sm" weight="medium">{r.name || 'Unnamed'}</Text>
          <Text type="supporting" size="sm">{r.username || r.email}</Text>
        </VStack>
      </HStack>
    )},
    { key: 'role', header: 'Role', sortable: true, width: pixel(140), render: (r) => <Badge label={roleLabel(r.role)} variant={roleVariant[r.role] || 'info'} /> },
    { key: 'mobile', header: 'Mobile', sortable: true, width: pixel(130), render: (r) => <Text size="sm" type="supporting">{r.mobile || '—'}</Text> },
    { key: 'status', header: 'Status', sortable: true, width: pixel(110), render: (r) => <Badge label={r.active ? 'Active' : 'Suspended'} variant={r.active ? 'success' : 'error'} /> },
    { key: 'created_at', header: 'Created', sortable: true, width: pixel(120), render: (r) => <Text type="supporting" size="sm">{fmtDate(r.created_at)}</Text> },
    { key: '__open', header: '', width: pixel(80), align: 'end' },
  ];

  return (
    <>
      {error && (
        <GlassCard padding={3} style={{ marginBottom: 16 }}>
          <VStack gap={2}>
            <Text style={{ color: 'var(--color-error)' }}>{error}</Text>
            <Button label="Retry" size="sm" variant="secondary" onClick={() => loadStaff(true)} />
          </VStack>
        </GlassCard>
      )}
      <RecordTablePage eyebrow="Administration" title="Staff & Roles" subtitle="Console access, role-based permissions and team management."
        endpoint="GET / POST /api/v2/admin/staff/list" ready data={staff} columns={columns}
        searchKeys={['id', 'name', 'username', 'email', 'mobile', 'role']} initialSort={{ key: 'name', dir: 'asc' }}
        headerActions={
          <HStack gap={2}>
            <Button label="Refresh" size="sm" variant="secondary" icon={<I.IRefresh size={15} />} onClick={() => { sound.play('tap'); loadStaff(true); }} isDisabled={loading} />
            <Button label="Add staff" size="sm" variant="primary" icon={<I.IPlus size={15} />} onClick={() => { sound.play('open'); setCreating(true); }} />
          </HStack>
        }
        filters={[
          { key: 'role', label: 'Role', field: 'role', options: [{ value: 'admin', label: 'Admin' }, { value: 'super_admin', label: 'Super Admin' }] },
          { key: 'status', label: 'Status', field: 'status', options: [{ value: 'active', label: 'Active' }, { value: 'suspended', label: 'Suspended' }] },
        ]}
        selectable bulkActions={(ids, clear) => (
          <>
            <Button label="Activate" size="sm" variant="secondary" onClick={() => handleBulkToggle(ids, true, clear)} />
            <Button label="Suspend" size="sm" variant="destructive" onClick={() => handleBulkToggle(ids, false, clear)} />
          </>
        )}
        drawerTitle={(r) => r.name || r.username} drawerSubtitle={(r) => `${r.id} · ${r.username || r.email}`}
        renderDrawer={(r) => <StaffDrawerEditor staffMember={r} onSave={handleUpdate} />}
        drawerFooter={(r, close) => (
          <HStack gap={2}>
            <StackItem size="fill">
              <Button label={r.active ? 'Suspend account' : 'Activate account'} size="sm" variant={r.active ? 'destructive' : 'primary'} width="100%" onClick={() => { handleToggle(r); close?.(); }} />
            </StackItem>
            <Button label="Remove" size="sm" variant="ghost" icon={<I.ITrash size={15} />} onClick={() => { handleDelete(r); close?.(); }} />
          </HStack>
        )} />
      {creating && <CreateStaffDialog isSuperAdmin={isSuperAdmin} onClose={() => setCreating(false)} onCreate={handleCreate} />}
    </>
  );
}

export { default as Audit } from './Audit.jsx';

const DEFAULTS = { hue: 22, blur: 26, alpha: 1, motion: 1, grain: 1, sound: true };

export function Settings() {
  const { appearance, patchAppearance, mode, toggleMode } = useStore();
  const showToast = useToast();
  const [targetApi, setTargetApi] = useState(getApiBase());
  const envApi = getEnvApiBase();
  const isCustomApi = isApiBaseOverridden();

  const handleSwitchApi = (newUrl) => {
    sound.play('tap');
    setApiBase(newUrl);
    setTargetApi(newUrl);
    toast(`Switched backend target to ${newUrl}. Reloading console…`, 'success');
    setTimeout(() => window.location.reload(), 700);
  };

  const handleResetApi = () => {
    sound.play('tap');
    resetApiBase();
    const fallback = getApiBase();
    setTargetApi(fallback);
    toast(`Reset backend to default (${fallback}). Reloading console…`, 'info');
    setTimeout(() => window.location.reload(), 700);
  };

  const [dispatch, setDispatch] = useState({ radius: '10', buffer: 16, autoAssign: true, timeout: 45 });
  const [notify, setNotify] = useState({ sos: true, booking: true, approval: true, payout: false });
  const [surcharges, setSurcharges] = useState(null);
  const [surchargeDraft, setSurchargeDraft] = useState({ emergency: '', night: '' });
  const [surchargeError, setSurchargeError] = useState('');
  const [savingSurcharges, setSavingSurcharges] = useState(false);
  const setA = (k) => (v) => patchAppearance({ [k]: v });
  const randomize = () => { patchAppearance({ hue: Math.floor(Math.random() * 360), blur: 12 + Math.floor(Math.random() * 28), alpha: 0.5 + Math.random() * 0.5 }); sound.play('toggle'); };
  const reset = () => { patchAppearance(DEFAULTS); sound.play('tap'); };
  const toast = useCallback((body, type = 'info') => {
    showToast({ body, type, isAutoHide: true, autoHideDuration: 5000 });
  }, [showToast]);
  const loadSurcharges = useCallback(async () => {
    setSurchargeError('');
    try {
      const data = await api('/api/v2/admin/pricing/settings', { method: 'GET' });
      setSurcharges(data);
      setSurchargeDraft({ emergency: String(data.emergency_pct), night: String(data.night_pct) });
    } catch (requestError) {
      setSurchargeError(requestError.message || 'Failed to load fare surcharges');
    }
  }, []);
  useEffect(() => { loadSurcharges(); }, [loadSurcharges]);
  const saveSurcharges = async () => {
    if (savingSurcharges) return;
    const emergencyPct = parseDecimal(surchargeDraft.emergency);
    const nightPct = parseDecimal(surchargeDraft.night);
    if (!Number.isFinite(emergencyPct) || emergencyPct < 0 || emergencyPct > 500 || !Number.isFinite(nightPct) || nightPct < 0 || nightPct > 500) {
      setSurchargeError('Enter percentage values between 0 and 500.');
      return;
    }
    setSavingSurcharges(true);
    setSurchargeError('');
    try {
      const data = await api('/api/v2/admin/pricing/settings', { body: { emergency_pct: emergencyPct, night_pct: nightPct } });
      setSurcharges(data);
      setSurchargeDraft({ emergency: String(data.emergency_pct), night: String(data.night_pct) });
      sound.play('success');
      toast('Fare surcharges updated', 'success');
    } catch (requestError) {
      setSurchargeError(requestError.message || 'Could not save fare surcharges');
      toast(requestError.message || 'Could not save fare surcharges', 'error');
    } finally {
      setSavingSurcharges(false);
    }
  };

  return (
    <VStack gap={4}>
      <PageHeader eyebrow="Administration" title="Settings" subtitle="Fare surcharges are live. Appearance affects this console session only; dispatch and notification controls remain disabled previews."
        endpoint="GET / POST /api/v2/admin/pricing/settings" ready
        actions={<HStack gap={2}><Button label="Randomize" variant="secondary" icon={<I.IZap size={15} />} onClick={randomize} /><Button label="Reset" variant="ghost" icon={<I.IRefresh size={15} />} onClick={reset} /></HStack>} />

      {/* Backend API Connection Control */}
      <Panel
        title="Backend API Connection"
        subtitle="Active backend host URL used for all operations, queries, WebSockets, and audit logs."
        className="lg-rise lg-rise-1"
      >
        <VStack gap={3}>
          <HStack gap={2} vAlign="center" wrap="wrap">
            <Text weight="semibold" size="sm">Active Endpoint:</Text>
            <code className="lg-mono" style={{ fontSize: 13, background: 'var(--color-background-muted)', padding: '4px 10px', borderRadius: 8, border: '1px solid var(--color-border)' }}>
              {targetApi}
            </code>
            {isCustomApi && <Badge label="Custom override" variant="warning" size="sm" />}
            {targetApi.includes('onrender.com') && <Badge label="Render Cloud" variant="success" size="sm" />}
            {targetApi.includes('localhost') && <Badge label="Localhost" variant="neutral" size="sm" />}
          </HStack>

          <HStack gap={2} vAlign="center" wrap="wrap">
            <Button
              label="Connect to Render Cloud"
              size="sm"
              variant={targetApi.includes('onrender.com') ? 'primary' : 'secondary'}
              onClick={() => handleSwitchApi('https://go-backend-1-7gdj.onrender.com')}
            />
            <Button
              label="Connect to Localhost:8080"
              size="sm"
              variant={targetApi.includes('localhost') ? 'primary' : 'secondary'}
              onClick={() => handleSwitchApi('http://localhost:8080')}
            />
            {isCustomApi && (
              <Button
                label="Reset to .env default"
                size="sm"
                variant="ghost"
                onClick={handleResetApi}
              />
            )}
          </HStack>
          {envApi && (
            <Text type="supporting" size="xs">
              Configured in .env: <span className="lg-mono">{envApi}</span>
            </Text>
          )}
        </VStack>
      </Panel>

      <div className="lg-dash-grid">
        <Panel title="Appearance" subtitle="Liquid Glass material — every control updates the whole console instantly" className="lg-rise lg-rise-1">
          <VStack gap={4}>
            <HStack gap={3} vAlign="center">
              <StackItem size="fill"><Text size="sm" weight="medium">Theme mode</Text></StackItem>
              <Segmented value={mode} onChange={(v) => { if (v !== mode) toggleMode(); }} options={[{ value: 'dark', label: 'Dark', icon: <I.IMoon size={14} /> }, { value: 'light', label: 'Light', icon: <I.ISun size={14} /> }]} />
            </HStack>
            <Slider label="Accent hue" description={`${Math.round(appearance.hue)}°`} value={appearance.hue} onChange={setA('hue')} min={0} max={360} step={1} valueDisplay="text" />
            <Slider label="Glass blur" description={`${Math.round(appearance.blur)}px`} value={appearance.blur} onChange={setA('blur')} min={0} max={40} step={1} valueDisplay="text" />
            <Slider label="Aurora intensity" value={appearance.alpha} onChange={setA('alpha')} min={0} max={1} step={0.05} valueDisplay="text" />
            <Slider label="Motion" value={appearance.motion} onChange={setA('motion')} min={0} max={1} step={0.05} valueDisplay="text" />
            <Slider label="Film grain" value={appearance.grain} onChange={setA('grain')} min={0} max={1} step={0.05} valueDisplay="text" />
            <Switch label="Interface sound" description="Subtle feedback tied to visible actions" value={appearance.sound} onChange={(v) => patchAppearance({ sound: v })} />
          </VStack>
        </Panel>

        <VStack gap={4}>
          <GlassCard padding={4} className="lg-rise lg-rise-2">
            <VStack gap={3}>
              <Text type="supporting" size="sm" className="lg-eyebrow">Live preview</Text>
              <div className="lg-glass" style={{ borderRadius: 18, padding: 20, background: `linear-gradient(135deg, hsl(${appearance.hue} 90% 55% / 0.22), transparent)` }}>
                <HStack gap={3} vAlign="center">
                  <span style={{ display: 'inline-flex', padding: 12, borderRadius: 14, background: `hsl(${appearance.hue} 90% 55% / 0.25)`, color: `hsl(${appearance.hue} 92% 66%)` }}><I.IAmbulance size={26} /></span>
                  <VStack gap={0.5}><Text weight="bold">Ambigo Ops</Text><Text type="supporting" size="sm">hsl({Math.round(appearance.hue)}°) · blur {Math.round(appearance.blur)}px</Text></VStack>
                  <StackItem size="fill" />
                  <span className="lg-live-dot" />
                </HStack>
              </div>
              <HStack gap={2} wrap="wrap">
                {[0, 1, 2, 3, 4, 5].map((i) => <span key={i} style={{ width: 28, height: 28, borderRadius: 8, background: `hsl(${(appearance.hue + i * 40) % 360} 85% 58%)` }} />)}
              </HStack>
            </VStack>
          </GlassCard>
          <div inert><Panel title="Dispatch strategy · preview" subtitle="Sample settings — not connected" className="lg-rise lg-rise-3">
            <VStack gap={4}>
              <HStack gap={3} vAlign="center"><StackItem size="fill"><Text size="sm" weight="medium">Broadcast radius</Text></StackItem><Segmented value={dispatch.radius} onChange={(v) => { setDispatch((d) => ({ ...d, radius: v })); sound.play('tap'); }} options={[{ value: '5', label: '5 km' }, { value: '10', label: '10 km' }]} /></HStack>
              <Slider label="Driver buffer" description={`${dispatch.buffer} drivers`} value={dispatch.buffer} onChange={(v) => setDispatch((d) => ({ ...d, buffer: v }))} min={8} max={24} step={1} valueDisplay="text" />
              <Slider label="Offer timeout" description={`${dispatch.timeout}s`} value={dispatch.timeout} onChange={(v) => setDispatch((d) => ({ ...d, timeout: v }))} min={15} max={120} step={5} valueDisplay="text" />
              <Switch label="Auto-assign nearest" description="Skip manual dispatch when a driver is clearly closest" value={dispatch.autoAssign} onChange={(v) => { setDispatch((d) => ({ ...d, autoAssign: v })); sound.play('toggle'); }} />
            </VStack>
          </Panel></div>
        </VStack>
      </div>

      <Panel title="Fare surcharges" subtitle="Live percentages added after base fare plus distance fare. Night hours are 10 PM–5 AM."
        className="lg-rise lg-rise-4"
        action={<Button label={savingSurcharges ? 'Saving…' : 'Save surcharges'} size="sm" variant="primary" icon={<I.IRupee size={15} />} isDisabled={!surcharges || savingSurcharges} onClick={saveSurcharges} />}>
        {!surcharges && !surchargeError && <Text type="supporting">Loading fare surcharges…</Text>}
        {surchargeError && <VStack gap={2}><Text role="alert" style={{ color: 'var(--color-error)' }}>{surchargeError}</Text>{!surcharges && <Button label="Retry" size="sm" variant="secondary" onClick={loadSurcharges} />}</VStack>}
        {surcharges && (
          <VStack gap={3}>
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit,minmax(260px,1fr))', gap: 16 }}>
              <GlassCard padding={3}>
                <VStack gap={2}>
                  <HStack gap={2} vAlign="center"><span style={{ display: 'inline-flex', color: 'var(--color-error)' }}><I.ISos size={18} /></span><span className="lg-eyebrow">SOS emergency</span></HStack>
                  <TextInput label="Extra percentage" value={surchargeDraft.emergency} onChange={(value) => setSurchargeDraft((current) => ({ ...current, emergency: value }))} placeholder="50" />
                  <Text type="supporting" size="sm">At {surchargeDraft.emergency || 0}%, a ₹1,000 base + distance fare gets ₹{Number.isFinite(parseDecimal(surchargeDraft.emergency)) ? (1000 * parseDecimal(surchargeDraft.emergency) / 100).toLocaleString('en-IN') : '—'} added.</Text>
                </VStack>
              </GlassCard>
              <GlassCard padding={3}>
                <VStack gap={2}>
                  <HStack gap={2} vAlign="center"><span style={{ display: 'inline-flex', color: 'var(--color-text-accent)' }}><I.IMoon size={18} /></span><span className="lg-eyebrow">Night hours</span></HStack>
                  <TextInput label="Extra percentage" value={surchargeDraft.night} onChange={(value) => setSurchargeDraft((current) => ({ ...current, night: value }))} placeholder="20" />
                  <Text type="supporting" size="sm">At {surchargeDraft.night || 0}%, a ₹1,000 base + distance fare gets ₹{Number.isFinite(parseDecimal(surchargeDraft.night)) ? (1000 * parseDecimal(surchargeDraft.night) / 100).toLocaleString('en-IN') : '—'} added.</Text>
                </VStack>
              </GlassCard>
            </div>
            <Text type="supporting" size="sm">Last updated {surcharges.updated_at ? fmtDate(surcharges.updated_at) : 'using backend defaults'}.</Text>
          </VStack>
        )}
      </Panel>

      <div inert><Panel title="Notifications · preview" subtitle="Sample preferences — not connected" className="lg-rise lg-rise-5">
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit,minmax(240px,1fr))', gap: 16 }}>
          <Switch label="SOS & safety alerts" description="Critical field signals" value={notify.sos} onChange={(v) => { setNotify((n) => ({ ...n, sos: v })); sound.play('toggle'); }} />
          <Switch label="New bookings" description="Every incoming ride" value={notify.booking} onChange={(v) => { setNotify((n) => ({ ...n, booking: v })); sound.play('toggle'); }} />
          <Switch label="Approval requests" description="Driver & hospital onboarding" value={notify.approval} onChange={(v) => { setNotify((n) => ({ ...n, approval: v })); sound.play('toggle'); }} />
          <Switch label="Payout settlements" description="Daily finance digest" value={notify.payout} onChange={(v) => { setNotify((n) => ({ ...n, payout: v })); sound.play('toggle'); }} />
        </div>
      </Panel></div>
    </VStack>
  );
}