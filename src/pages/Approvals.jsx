import React, { useState, useEffect, useCallback, useRef, useMemo } from 'react';
import { HStack } from '@astryxdesign/core/HStack';
import { VStack } from '@astryxdesign/core/VStack';
import { StackItem } from '@astryxdesign/core/Stack';
import { Button } from '@astryxdesign/core/Button';
import { Text } from '@astryxdesign/core/Text';
import { Badge } from '@astryxdesign/core/Badge';
import { Dialog, DialogHeader } from '@astryxdesign/core/Dialog';
import { TextInput } from '@astryxdesign/core/TextInput';
import { TextArea } from '@astryxdesign/core/TextArea';
import { Selector } from '@astryxdesign/core/Selector';
import { useToast } from '@astryxdesign/core/Toast';
import { api } from '../api.js';
import { invalidateCatalog } from '../cache/db.js';
import { useStore } from '../store.jsx';
import { DocumentLink as DocLink, useAmbulanceTypes } from './common.jsx';
import { PageHeader, GlassCard, StatTile, Segmented, EmptyState, DetailRow, fmtDate, sound, InitialsAvatar } from '../ui.jsx';
import * as I from '../icons.jsx';
import { hue } from '../data.js';

const PAGE_SIZE = 50;
const REFRESH_EVENT = 'ambigo-approvals-refresh';
const DRIVER_QUEUE = '/api/v2/admin/drivers/unverified';
const HOSPITAL_QUEUE = '/api/v2/admin/hospitals/pending';

function useToastMsg() {
  const showToast = useToast();
  return useCallback((body, type = 'info') => {
    showToast({ body, type, isAutoHide: true, autoHideDuration: 5000 });
  }, [showToast]);
}

function parseCount(value) {
  // The driver counter is a bare JSON numeric string, not { count }.
  if (!['number', 'string'].includes(typeof value) || !/^\d+$/.test(String(value))) {
    throw new Error('Invalid counter response');
  }
  const count = Number(value);
  if (!Number.isSafeInteger(count) || count < 0) throw new Error('Invalid counter response');
  return count;
}

function useQueue(endpoint, revision, skip) {
  const [state, setState] = useState(null);
  useEffect(() => {
    const controller = new AbortController();
    api(`${endpoint}/list`, {
      ...(skip === undefined ? {} : { body: { limit: PAGE_SIZE, skip } }),
      signal: controller.signal,
    }).then((rows) => {
      if (!Array.isArray(rows)) throw new Error('Invalid queue response');
      if (!controller.signal.aborted) setState({ revision, skip, list: rows, error: '' });
    }).catch((e) => {
      if (!controller.signal.aborted) setState({ revision, skip, list: null, error: e.message || 'Queue could not be loaded' });
    });
    return () => controller.abort();
  }, [endpoint, revision, skip]);
  // Do not expose the previous page while its replacement is loading.
  return state?.revision === revision && state?.skip === skip ? state : { list: null, error: '' };
}

function ErrorMessage({ error }) {
  return error ? <div role="alert"><Text style={{ color: 'var(--color-error)' }}>{error}</Text></div> : null;
}

function QueueContent({ list, error, onRefresh, kind, icon, children }) {
  if (error) return (
    <GlassCard className="lg-rise" padding={4}>
      <VStack gap={3} hAlign="center"><ErrorMessage error={error} /><Button label="Retry queue" size="sm" variant="secondary" onClick={onRefresh} /></VStack>
    </GlassCard>
  );
  if (!list) return <GlassCard className="lg-rise" padding={4}><Text type="supporting">Loading {kind.toLowerCase()} applications…</Text></GlassCard>;
  if (!list.length) return <GlassCard className="lg-rise"><EmptyState icon={icon} title={`No ${kind.toLowerCase()} applications on this page`} subtitle="Only applications awaiting review appear in this queue." /></GlassCard>;
  return children;
}

function RejectDialog({ onClose, title, kind, onConfirm, busy, error }) {
  const [reason, setReason] = useState('');
  const changeOpen = (open) => { if (!open && !busy) onClose(); };
  return (
    <Dialog isOpen onOpenChange={changeOpen} width={440} purpose={busy ? 'required' : 'form'}>
      <VStack gap={4}>
        <DialogHeader title={`Reject ${title}`} subtitle={kind === 'drivers'
          ? 'The applicant sees this reason in the driver app.'
          : 'This reason is recorded for the hospital application and included in its rejection email.'}
          onOpenChange={busy ? undefined : changeOpen} />
        <TextArea label="Rejection reason" value={reason} onChange={setReason} placeholder="Explain what the applicant needs to correct" isRequired isDisabled={busy} />
        <ErrorMessage error={error} />
        <HStack gap={2} hAlign="end" padding={2}>
          <Button label="Cancel" variant="ghost" isDisabled={busy} onClick={onClose} />
          <Button label={busy ? 'Rejecting…' : 'Reject'} variant="destructive" isDisabled={busy || !reason.trim()} onClick={() => { if (!busy && reason.trim()) onConfirm(reason.trim()); }} />
        </HStack>
      </VStack>
    </Dialog>
  );
}

const VEHICLE_REG_RE = /^[A-Z]{2}[ -][0-9]{1,2}(?: [A-Z])?(?: [A-Z]*)? [0-9]{4}$/;
const normalizeReg = (s) => s.trim().toUpperCase().replace(/\s+/g, ' ');

function ApproveDriverDialog({ onClose, driver, onConfirm, busy, error, ambTypes = [], typeById = {} }) {
  const [dlNumber, setDlNumber] = useState(driver.dl_number || driver.details?.dl_number || '');
  const [rcNumber, setRcNumber] = useState(driver.rc_number || driver.details?.rc_number || '');
  const [reg, setReg] = useState(driver.vehicle_registration || '');
  const [vtype, setVtype] = useState(driver.vehicle_type || '');
  const normalizedReg = normalizeReg(reg);
  const regValid = normalizedReg.length > 0 && VEHICLE_REG_RE.test(normalizedReg);
  const regInvalid = normalizedReg.length > 0 && !regValid;
  const typeOptions = useMemo(
    () => ambTypes.map((t) => ({ value: t._id, label: t.name || t._id })),
    [ambTypes],
  );
  const recordedTypeLabel = typeById[driver.vehicle_type] || driver.vehicle_type || 'Not supplied';
  const ready = Boolean(dlNumber.trim() && rcNumber.trim() && regValid && vtype.trim());
  const changeOpen = (open) => { if (!open && !busy) onClose(); };
  return (
    <Dialog isOpen onOpenChange={changeOpen} width={540} purpose={busy ? 'required' : 'form'}>
      <VStack gap={3}>
        <DialogHeader title={`Approve ${driver.name}`} subtitle="Creates the verified driver account. Verify the documents and fill every registration field." onOpenChange={busy ? undefined : changeOpen} />
        <VStack gap={0}>
          <DetailRow icon={I.IPhone} label="Mobile">{driver.mobile || '—'}</DetailRow>
          <DetailRow icon={I.IAmbulance} label="Recorded vehicle type">{recordedTypeLabel}</DetailRow>
        </VStack>
        <HStack gap={2} wrap="wrap">
          <DocLink label="Portrait" path={driver.portrait_image} />
          <DocLink label="POI" path={driver.poi_image} />
          <DocLink label="DL" path={driver.dl_image} />
          <DocLink label="RC" path={driver.rc_image} />
          <DocLink label="Ambulance front" path={driver.amb_front} />
          <DocLink label="Ambulance inside" path={driver.amb_inside} />
        </HStack>
        <TextInput label="DL number" value={dlNumber} onChange={setDlNumber} placeholder="Enter driving licence number" isRequired isDisabled={busy} />
        <TextInput label="RC number" value={rcNumber} onChange={setRcNumber} placeholder="Enter RC number" isRequired isDisabled={busy} />
        <TextInput label="Vehicle registration number" value={reg} onChange={setReg} placeholder="TS 09 AB 1234" isRequired isDisabled={busy} />
        {regInvalid && (
          <Text type="danger" size="sm">Enter a valid registration number (e.g. TS 09 AB 1234).</Text>
        )}
        {typeOptions.length > 0 ? (
          <Selector
            label="Ambulance type"
            options={typeOptions}
            value={vtype}
            onChange={setVtype}
            placeholder="Select an ambulance type"
            isDisabled={busy}
          />
        ) : (
          <TextInput label="Ambulance type (ID)" value={vtype} onChange={setVtype} placeholder="Enter the ambulance type ID" isRequired isDisabled={busy} />
        )}
        <ErrorMessage error={error} />
        <HStack gap={2} hAlign="end" padding={2}>
          <Button label="Cancel" variant="ghost" isDisabled={busy} onClick={onClose} />
          <Button
            label={busy ? 'Approving…' : 'Approve driver'}
            variant="primary"
            isDisabled={busy || !ready}
            onClick={() => {
              if (!busy && ready) {
                onConfirm({
                  dl_number: dlNumber.trim(),
                  rc_number: rcNumber.trim(),
                  vehicle_registration: normalizedReg,
                  vehicle_type: vtype.trim(),
                });
              }
            }}
          />
        </HStack>
      </VStack>
    </Dialog>
  );
}

function ApproveHospitalDialog({ onClose, hospital, onConfirm, busy, error }) {
  const changeOpen = (open) => { if (!open && !busy) onClose(); };
  return (
    <Dialog isOpen onOpenChange={changeOpen} width={480} purpose={busy ? 'required' : 'form'}>
      <VStack gap={4}>
        <DialogHeader title={`Approve ${hospital.name}`} subtitle="Confirm the hospital identity and address before approving." onOpenChange={busy ? undefined : changeOpen} />
        <VStack gap={0}>
          <DetailRow icon={I.ILocate} label="Address">{hospital.address || '—'}</DetailRow>
          <DetailRow icon={I.ICities} label="City">{hospital.city || '—'}</DetailRow>
          <DetailRow icon={I.IUsers} label="MD number">{hospital.md_number || '—'}</DetailRow>
        </VStack>
        <Text>The backend may link this application and its MD to a matching nearby existing hospital instead of creating a new hospital. Approval activates the linked MD account.</Text>
        <ErrorMessage error={error} />
        <HStack gap={2} hAlign="end" padding={2}>
          <Button label="Cancel" variant="ghost" isDisabled={busy} onClick={onClose} />
          <Button label={busy ? 'Approving…' : 'Confirm hospital approval'} variant="primary" isDisabled={busy} onClick={() => { if (!busy) onConfirm(); }} />
        </HStack>
      </VStack>
    </Dialog>
  );
}

function driverStatus(driver) {
  if (driver.error_message) return { label: 'Rejected', variant: 'error' };
  if (driver.under_progress) return { label: 'In review', variant: 'info' };
  return { label: 'Not submitted', variant: 'warning' };
}

function DriversQueue({ revision, onRefresh, onReview, busy, typeById = {} }) {
  const [position, setPosition] = useState({ revision, skip: 0 });
  // Decisions and refreshes restart pagination because removing a row shifts offsets.
  const skip = position.revision === revision ? position.skip : 0;
  const { list, error } = useQueue(DRIVER_QUEUE, revision, skip);
  return (
    <VStack gap={3}>
      <Text type="supporting" size="sm">Submitted applications only · {PAGE_SIZE} per page · Refresh returns to page 1.</Text>
      <QueueContent list={list} error={error} onRefresh={onRefresh} kind="Driver" icon={I.IApprovals}>
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill,minmax(min(100%,340px),1fr))', gap: 16 }}>
          {list?.map((d, i) => (
            <GlassCard key={d._id} className={`lg-rise lg-rise-${(i % 6) + 1}`} padding={4}>
              <VStack gap={3}>
                <HStack gap={3} vAlign="center">
                  <InitialsAvatar name={d.name} size="md" />
                  <StackItem size="fill"><Text weight="semibold" maxLines={1}>{d.name}</Text></StackItem>
                  <Badge {...driverStatus(d)} />
                </HStack>
                <VStack gap={0}>
                  <DetailRow icon={I.IAudit} label="Application ID">{d._id}</DetailRow>
                  <DetailRow icon={I.IPhone} label="Mobile">{d.mobile || '—'}</DetailRow>
                  <DetailRow icon={I.IAmbulance} label="Vehicle type">{typeById[d.vehicle_type] || d.vehicle_type || 'Not supplied'}</DetailRow>
                  {d.error_message && <DetailRow icon={I.IX} label="Rejection reason" color="var(--color-error)">{d.error_message}</DetailRow>}
                </VStack>
                <HStack gap={1.5} wrap="wrap">
                  <DocLink label="Portrait" path={d.portrait_image} />
                  <DocLink label="POI" path={d.poi_image} />
                  <DocLink label="DL" path={d.dl_image} />
                  <DocLink label="RC" path={d.rc_image} />
                  <DocLink label="Ambulance front" path={d.amb_front} />
                  <DocLink label="Ambulance inside" path={d.amb_inside} />
                </HStack>
                {d.under_progress && !d.error_message ? (
                  <HStack gap={2}>
                    <StackItem size="fill"><Button label="Approve" variant="primary" size="sm" width="100%" icon={<I.ICheck size={15} />} isDisabled={busy} onClick={() => onReview('drivers', d, 'approve')} /></StackItem>
                    <StackItem size="fill"><Button label="Reject" variant="destructive" size="sm" width="100%" icon={<I.IX size={15} />} isDisabled={busy} onClick={() => onReview('drivers', d, 'reject')} /></StackItem>
                  </HStack>
                ) : <Text type="supporting" size="sm">Waiting for the applicant to submit documents for review.</Text>}
              </VStack>
            </GlassCard>
          ))}
        </div>
      </QueueContent>
      <HStack gap={2} vAlign="center" wrap="wrap">
        <Text type="supporting" size="sm">Page {skip / PAGE_SIZE + 1}{list?.length ? ` · Applications ${skip + 1}–${skip + list.length}` : ''}</Text>
        <StackItem size="fill" />
        <Button label="Previous" size="sm" variant="secondary" icon={<I.IChevronLeft size={15} />} isDisabled={busy || skip === 0 || (!list && !error)} onClick={() => setPosition({ revision, skip: Math.max(0, skip - PAGE_SIZE) })} />
        <Button label="Next page" size="sm" variant="secondary" icon={<I.IChevronRight size={15} />} isDisabled={busy || !list || list.length < PAGE_SIZE} onClick={() => setPosition({ revision, skip: skip + PAGE_SIZE })} />
      </HStack>
    </VStack>
  );
}

function HospitalsQueue({ revision, onRefresh, onReview, busy }) {
  const { list, error } = useQueue(HOSPITAL_QUEUE, revision);
  return (
    <QueueContent list={list} error={error} onRefresh={onRefresh} kind="Hospital" icon={I.IHospital}>
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill,minmax(min(100%,360px),1fr))', gap: 16 }}>
        {list?.map((h, i) => (
          <GlassCard key={h._id} className={`lg-rise lg-rise-${(i % 6) + 1}`} padding={4}>
            <VStack gap={3}>
              <HStack gap={3} vAlign="center">
                <InitialsAvatar name={h.name} size="md" />
                <StackItem size="fill"><Text weight="semibold" maxLines={1}>{h.name}</Text></StackItem>
                <Badge label={h.status || 'Unknown'} variant={h.status === 'pending' ? 'warning' : h.status === 'approved' ? 'success' : 'error'} />
              </HStack>
              <VStack gap={0}>
                <DetailRow icon={I.IAudit} label="Application ID">{h._id}</DetailRow>
                <DetailRow icon={I.ICities} label="City">{h.city || '—'}</DetailRow>
                <DetailRow icon={I.ILocate} label="Address">{h.address || '—'}</DetailRow>
                <DetailRow icon={I.IPhone} label="Official number">{h.official_number || '—'}</DetailRow>
                <DetailRow icon={I.IUsers} label="MD number">{h.md_number || '—'}</DetailRow>
                <DetailRow icon={I.IFeedback} label="Email">{h.email || '—'}</DetailRow>
                <DetailRow icon={I.IClock} label="Submitted">{h.created_at ? fmtDate(h.created_at) : '—'}</DetailRow>
                {h.rejection_reason && <DetailRow icon={I.IX} label="Rejection reason" color="var(--color-error)">{h.rejection_reason}</DetailRow>}
              </VStack>
              {h.status === 'pending' ? (
                <HStack gap={2}>
                  <StackItem size="fill"><Button label="Approve" variant="primary" size="sm" width="100%" icon={<I.ICheck size={15} />} isDisabled={busy} onClick={() => onReview('hospitals', h, 'approve')} /></StackItem>
                  <StackItem size="fill"><Button label="Reject" variant="destructive" size="sm" width="100%" icon={<I.IX size={15} />} isDisabled={busy} onClick={() => onReview('hospitals', h, 'reject')} /></StackItem>
                </HStack>
              ) : <Text type="supporting" size="sm">Reviewed {h.reviewed_at ? fmtDate(h.reviewed_at) : '—'}</Text>}
            </VStack>
          </GlassCard>
        ))}
      </div>
    </QueueContent>
  );
}

export default function Approvals() {
  const toast = useToastMsg();
  const { setBadges } = useStore();
  const [tab, setTab] = useState('drivers');
  const [revision, setRevision] = useState(0);
  const [counts, setCounts] = useState({ drivers: null, hospitals: null });
  const [countErrors, setCountErrors] = useState({});
  const [countsLoading, setCountsLoading] = useState(true);
  const [selection, setSelection] = useState(null);
  const [saving, setSaving] = useState(false);
  const [decisionError, setDecisionError] = useState('');
  const { types: ambTypes, typeById } = useAmbulanceTypes();
  const pending = useRef(false);
  const mounted = useRef(false);

  useEffect(() => {
    mounted.current = true;
    return () => { mounted.current = false; };
  }, []);

  const refresh = useCallback(() => {
    setRevision((n) => n + 1);
    // Notify other consumers; our listener ignores this source to avoid a second load.
    window.dispatchEvent(new CustomEvent(REFRESH_EVENT, { detail: { source: 'approvals' } }));
  }, []);

  useEffect(() => {
    const onRefresh = (event) => {
      if (event.detail?.source !== 'approvals') setRevision((n) => n + 1);
    };
    window.addEventListener(REFRESH_EVENT, onRefresh);
    return () => window.removeEventListener(REFRESH_EVENT, onRefresh);
  }, []);

  useEffect(() => {
    const controller = new AbortController();
    setCountsLoading(true);
    // One owner for counts, no page polling alongside the shell's existing poll.
    Promise.allSettled([
      api(`${DRIVER_QUEUE}/counter`, { signal: controller.signal }).then(parseCount),
      api(`${HOSPITAL_QUEUE}/counter`, { signal: controller.signal }).then((n) => parseCount(n?.count)),
    ]).then(([d, h]) => {
      if (controller.signal.aborted) return;
      setCounts((previous) => ({
        drivers: d.status === 'fulfilled' ? d.value : previous.drivers,
        hospitals: h.status === 'fulfilled' ? h.value : previous.hospitals,
      }));
      setCountErrors({
        drivers: d.status === 'rejected' ? d.reason?.message || 'Counter unavailable' : '',
        hospitals: h.status === 'rejected' ? h.reason?.message || 'Counter unavailable' : '',
      });
      if (d.status === 'fulfilled' && h.status === 'fulfilled') {
        setBadges((previous) => ({ ...previous, approvals: d.value + h.value }));
      }
      setCountsLoading(false);
    });
    return () => controller.abort();
  }, [revision, setBadges]);

  const openReview = (kind, record, action) => {
    if (pending.current || selection || !record?._id) return;
    if (kind === 'drivers' ? !record.under_progress || record.error_message : record.status !== 'pending') return;
    setDecisionError('');
    setSelection({ kind, record, action });
    sound.play('open');
  };
  const closeReview = () => {
    if (pending.current) return;
    setSelection(null);
    setDecisionError('');
  };

  const decide = async (path, body) => {
    if (pending.current || !selection) return;
    pending.current = true; // Synchronous lock: even two clicks before a render send only once.
    setSaving(true);
    setDecisionError('');
    try {
      await api(path, { body });
      if (selection.kind === 'hospitals') {
        await invalidateCatalog('livemap_hospitals');
      }
      if (!mounted.current) return;
      setSelection(null);
      refresh();
      toast(`${selection.record.name} ${selection.action === 'approve' ? 'approved' : 'rejected'}`, 'success');
      sound.play(selection.action === 'approve' ? 'success' : 'delete');
    } catch (e) {
      if (mounted.current) setDecisionError(e.message || 'Decision failed. Please try again.');
    } finally {
      pending.current = false;
      if (mounted.current) setSaving(false);
    }
  };

  const approveDriver = ({ dl_number, rc_number, vehicle_registration, vehicle_type }) => {
    if (selection?.kind !== 'drivers' || selection.action !== 'approve') return;
    if (!dl_number?.trim() || !rc_number?.trim() || !vehicle_registration?.trim() || !vehicle_type?.trim()) return;
    const d = selection.record;
    const body = {
      _id: d._id,
      name: d.name,
      mobile: d.mobile,
      photo: d.portrait_image,
      vehicle_type: vehicle_type.trim(),
      vehicle_registration: vehicle_registration.trim(),
      details: {
        poi_image: d.poi_image,
        rc_number: rc_number.trim(),
        rc_image: d.rc_image,
        dl_number: dl_number.trim(),
        dl_image: d.dl_image,
        amb_front: d.amb_front,
        amb_inside: d.amb_inside,
      },
    };
    if (d.location != null) body.location = d.location;
    if (d.fcm_token) body.fcm_token = d.fcm_token;
    if (d.jwt_token) body.jwt_token = d.jwt_token;
    return decide(`${DRIVER_QUEUE}/accept`, body);
  };
  const approveHospital = () => {
    if (selection?.kind !== 'hospitals' || selection.action !== 'approve') return;
    return decide(`${HOSPITAL_QUEUE}/approve`, { id: selection.record._id });
  };
  const reject = (reason) => {
    if (selection?.action !== 'reject' || !reason.trim()) return;
    return selection.kind === 'drivers'
      ? decide(`${DRIVER_QUEUE}/reject`, { driver_id: selection.record._id, error_message: reason.trim() })
      : decide(`${HOSPITAL_QUEUE}/reject`, { id: selection.record._id, error_message: reason.trim() });
  };

  const countValue = (kind) => counts[kind] ?? (countErrors[kind] ? 'Unavailable' : '…');
  const queueProps = { revision, onRefresh: refresh, onReview: openReview, busy: saving };
  const dialogProps = { busy: saving, error: decisionError, onClose: closeReview };
  return (
    <VStack gap={4}>
      <PageHeader eyebrow="Operations" title="Approvals" subtitle="Driver onboarding and hospital partner signups. Decisions apply on the backend immediately; refresh to check for new applications."
        endpoint="POST /api/v2/admin/drivers/unverified/list · POST /api/v2/admin/hospitals/pending/list" ready />
      <HStack gap={3} wrap="wrap" className="lg-rise lg-rise-1">
        <StatTile label="Driver applications" value={countValue('drivers')} color={hue(5)} sub={countErrors.drivers ? 'Count refresh failed — any displayed count is last known' : 'awaiting document review'} />
        <StatTile label="Hospital applications" value={countValue('hospitals')} color={hue(4)} sub={countErrors.hospitals ? 'Count refresh failed — any displayed count is last known' : 'awaiting review'} />
      </HStack>
      {(countErrors.drivers || countErrors.hospitals) && (
        <GlassCard padding={3}>
          <VStack gap={2}>
            <ErrorMessage error={countErrors.drivers && `Driver count: ${countErrors.drivers}`} />
            <ErrorMessage error={countErrors.hospitals && `Hospital count: ${countErrors.hospitals}`} />
            <Button label="Retry counts and queue" size="sm" variant="secondary" isDisabled={saving || countsLoading} onClick={refresh} />
          </VStack>
        </GlassCard>
      )}
      <GlassCard padding={3} className="lg-rise lg-rise-1">
        <HStack gap={3} vAlign="center" wrap="wrap">
          <Segmented value={tab} onChange={(v) => { if (!pending.current) { setTab(v); sound.play('tap'); } }} label="Queue"
            options={[{ value: 'drivers', label: `Drivers (${countErrors.drivers ? '?' : countValue('drivers')})` }, { value: 'hospitals', label: `Hospitals (${countErrors.hospitals ? '?' : countValue('hospitals')})` }]} />
          <StackItem size="fill" />
          <Button label={countsLoading ? 'Refreshing…' : 'Refresh'} size="sm" variant="ghost" icon={<I.IRefresh size={15} />} isDisabled={saving || countsLoading} onClick={refresh} />
        </HStack>
      </GlassCard>
      {tab === 'drivers' ? <DriversQueue {...queueProps} typeById={typeById} /> : <HospitalsQueue {...queueProps} />}
      {selection?.action === 'reject' && <RejectDialog {...dialogProps} kind={selection.kind} title={selection.record.name} onConfirm={reject} />}
      {selection?.action === 'approve' && (selection.kind === 'drivers'
        ? <ApproveDriverDialog {...dialogProps} driver={selection.record} ambTypes={ambTypes} typeById={typeById} onConfirm={approveDriver} />
        : <ApproveHospitalDialog {...dialogProps} hospital={selection.record} onConfirm={approveHospital} />)}
    </VStack>
  );
}
