import React, { useState, useEffect, useCallback, useMemo } from 'react';
import { api } from '../api.js';
import { getCachedPage, setCachedPage } from '../cache/db.js';
import { HStack } from '@astryxdesign/core/HStack';
import { VStack } from '@astryxdesign/core/VStack';
import { StackItem } from '@astryxdesign/core/Stack';
import { Button } from '@astryxdesign/core/Button';
import { Text } from '@astryxdesign/core/Text';
import { Badge } from '@astryxdesign/core/Badge';
import { Selector } from '@astryxdesign/core/Selector';
import { pixel, proportional } from '@astryxdesign/core/Table';
import { useToast } from '@astryxdesign/core/Toast';
import {
  GlassCard,
  DataTable,
  DetailDrawer,
  DetailRow,
  SearchField,
  PageHeader,
  KpiCard,
  sound,
  fmtDate,
  fmtTime,
} from '../ui.jsx';
import * as I from '../icons.jsx';
import { useDebouncedValue } from './common.jsx';

const shortId = (id) => (id && id.length > 10 ? `${id.slice(0, 6)}…${id.slice(-4)}` : (id || '—'));

const DOMAIN_OPTIONS = [
  { value: 'all', label: 'All Domains' },
  { value: 'admin', label: 'Admin & Privileged' },
  { value: 'ride', label: 'Ride Operations' },
  { value: 'auth', label: 'Auth & Access' },
  { value: 'finance', label: 'Finance & Wallet' },
  { value: 'safety', label: 'Safety & SOS' },
  { value: 'referral', label: 'Referrals' },
];

const DOMAIN_CHANNELS = {
  admin: [
    { value: 'all', label: 'All Admin Channels' },
    { value: 'admin:staff_created', label: 'Staff Created' },
    { value: 'admin:staff_updated', label: 'Staff Updated' },
    { value: 'admin:staff_toggled', label: 'Staff Status Toggled' },
    { value: 'admin:staff_deleted', label: 'Staff Deleted' },
    { value: 'admin:hospital_added', label: 'Hospital Added' },
    { value: 'admin:hospital_updated', label: 'Hospital Updated' },
    { value: 'admin:hospital_deleted', label: 'Hospital Deleted' },
    { value: 'admin:ambulance_type_created', label: 'Ambulance Type Created' },
    { value: 'admin:ambulance_type_deleted', label: 'Ambulance Type Deleted' },
    { value: 'admin:offer_created', label: 'Offer Created' },
    { value: 'admin:offer_deleted', label: 'Offer Deleted' },
    { value: 'admin:driver_rejected', label: 'Driver Rejected' },
    { value: 'auth:driver_approved', label: 'Driver Approved' },
  ],
  ride: [
    { value: 'all', label: 'All Ride Channels' },
    { value: 'ride:requested', label: 'Ride Requested' },
    { value: 'ride:driver_offered', label: 'Driver Offered' },
    { value: 'ride:withdrawn', label: 'Ride Withdrawn' },
    { value: 'ride:accepted', label: 'Ride Accepted' },
    { value: 'ride:arrived', label: 'Ambulance Arrived' },
    { value: 'ride:started', label: 'Ride Started' },
    { value: 'ride:completed', label: 'Ride Completed' },
    { value: 'ride:cancelled', label: 'Ride Cancelled' },
    { value: 'ride:destination_changed', label: 'Destination Rerouted' },
    { value: 'ride:condition_updated', label: 'Condition Updated' },
  ],
  auth: [
    { value: 'all', label: 'All Auth Channels' },
    { value: 'auth:otp_requested', label: 'OTP Requested' },
    { value: 'auth:user_registered', label: 'User Registered' },
    { value: 'auth:user_logged_in', label: 'User Logged In' },
    { value: 'auth:driver_created', label: 'Driver Created' },
    { value: 'auth:driver_logged_in', label: 'Driver Logged In' },
    { value: 'auth:session_replaced', label: 'Session Replaced' },
    { value: 'auth:logged_out', label: 'Logged Out' },
  ],
  finance: [
    { value: 'all', label: 'All Finance Channels' },
    { value: 'payment:completed', label: 'Payment Completed' },
    { value: 'wallet:withdrawal', label: 'Wallet Withdrawal' },
  ],
  safety: [
    { value: 'all', label: 'All Safety Channels' },
    { value: 'safety:stopped_warning', label: 'Vehicle Stopped Warning' },
    { value: 'safety:stopped_emergency', label: 'Vehicle Stopped Emergency SOS' },
  ],
  referral: [
    { value: 'all', label: 'All Referral Channels' },
    { value: 'referral:credited', label: 'Referral Bonus Credited' },
  ],
};

const domainBadgeVariant = {
  admin: 'purple',
  ride: 'info',
  auth: 'neutral',
  finance: 'success',
  safety: 'error',
  referral: 'warning',
  system: 'neutral',
};

export default function Audit() {
  const showToast = useToast();
  const toast = useCallback((body, type = 'info') => {
    showToast({ body, type, isAutoHide: true, autoHideDuration: 4000 });
  }, [showToast]);

  const [range, setRange] = useState('30d'); // '24h' | '7d' | '30d'
  const [domain, setDomain] = useState('all');
  const [selectedChannel, setSelectedChannel] = useState('all');
  const [search, setSearch] = useState('');
  const [offset, setOffset] = useState(0);
  const limit = 50;

  // Data states
  const [rows, setRows] = useState([]);
  const [total, setTotal] = useState(0);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [selectedEvent, setSelectedEvent] = useState(null);

  // Summary state
  const [summary, setSummary] = useState(null);
  const debouncedSearch = useDebouncedValue(search, 350);

  // Compute date_from based on range
  const dateFrom = useMemo(() => {
    const now = new Date();
    if (range === '24h') {
      return new Date(now.getTime() - 24 * 60 * 60 * 1000).toISOString();
    }
    if (range === '7d') {
      return new Date(now.getTime() - 7 * 24 * 60 * 60 * 1000).toISOString();
    }
    return new Date(now.getTime() - 30 * 24 * 60 * 60 * 1000).toISOString();
  }, [range]);

  // Load Overview Summary
  const loadSummary = useCallback(async (force = false) => {
    const cacheKey = `audit_summary:${range}`;
    try {
      if (!force) {
        const cached = await getCachedPage(cacheKey, 60 * 1000);
        if (cached?.data && cached.data.total_events !== undefined) {
          setSummary(cached.data);
          return;
        }
      }
      const res = await api('/api/v2/admin/audit/summary', {
        method: 'POST',
        body: { date_from: dateFrom },
      });
      if (res && res.total_events !== undefined) {
        await setCachedPage(cacheKey, res, 1);
        setSummary(res);
      }
    } catch (err) {
      console.warn('Failed to fetch audit summary:', err);
    }
  }, [range, dateFrom]);

  // Load Audit Records
  const loadAuditLogs = useCallback(async (force = false) => {
    setLoading(true);
    setError('');
    const q = debouncedSearch.trim();
    const cacheKey = `audit:${range}:${domain}:${selectedChannel}:${q}:${offset}`;
    const cacheTTL = offset > 0 ? 10 * 60 * 1000 : 60 * 1000;
    try {
      if (!force) {
        const cached = await getCachedPage(cacheKey, cacheTTL);
        if (cached) {
          setRows(cached.data || []);
          setTotal(cached.total || 0);
          setLoading(false);
          return;
        }
      }

      const body = {
        date_from: dateFrom,
        limit,
        offset,
        sort_order: 'desc',
      };
      if (domain !== 'all') {
        body.domain = domain;
      }
      if (selectedChannel !== 'all') {
        body.channels = [selectedChannel];
      }
      if (q) {
        body.search = q;
      }

      const res = await api('/api/v2/admin/audit-logs/list', {
        method: 'POST',
        body,
      });

      if (res && Array.isArray(res.items)) {
        await setCachedPage(cacheKey, res.items, res.total || 0);
        setRows(res.items);
        setTotal(res.total || 0);
      } else {
        setRows([]);
        setTotal(0);
      }
    } catch (err) {
      setError(err.message || 'Failed to retrieve audit log records');
      setRows([]);
      setTotal(0);
    } finally {
      setLoading(false);
    }
  }, [range, dateFrom, domain, selectedChannel, debouncedSearch, offset]);

  // Initial and reactive data fetching
  useEffect(() => {
    loadSummary();
  }, [loadSummary]);

  useEffect(() => {
    loadAuditLogs();
  }, [loadAuditLogs]);

  // Reset pagination offset when filters change
  const handleDomainChange = (newDomain) => {
    sound.play('tap');
    setDomain(newDomain);
    setSelectedChannel('all');
    setOffset(0);
  };

  const handleChannelChange = (ch) => {
    sound.play('tap');
    setSelectedChannel(ch);
    setOffset(0);
  };

  const handleRangeChange = (newRange) => {
    sound.play('tap');
    setRange(newRange);
    setOffset(0);
  };

  const handleSearchChange = (val) => {
    setSearch(val);
    setOffset(0);
  };

  // Export Audit Log as JSON
  const exportJSON = () => {
    sound.play('tap');
    if (!rows.length) return;
    const jsonStr = JSON.stringify(rows, null, 2);
    const blob = new Blob([jsonStr], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `ambigo_audit_${range}_${Date.now()}.json`;
    link.click();
    toast('Audit records exported as JSON', 'success');
  };

  // Export Audit Log as CSV
  const exportCSV = () => {
    sound.play('tap');
    if (!rows.length) return;
    const headers = ['ID', 'Timestamp', 'Domain', 'Channel', 'Event Type', 'Actor Type', 'Actor Name', 'Target Type', 'Target ID', 'Target Name', 'Request ID'];
    const csvRows = rows.map((r) => [
      r.id,
      new Date(r.created_at).toLocaleString('en-IN'),
      r.domain,
      r.channel,
      r.event_type,
      r.actor?.type || '',
      `"${r.actor?.name || ''}"`,
      r.target?.type || '',
      r.target?.id || '',
      `"${r.target?.name || ''}"`,
      r.request_id || '',
    ]);
    const csvContent = [headers.join(','), ...csvRows.map((e) => e.join(','))].join('\n');
    const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `ambigo_audit_${range}_${Date.now()}.csv`;
    link.click();
    toast('Audit records exported as CSV', 'success');
  };

  const copyToClipboard = (text, label) => {
    sound.play('tap');
    navigator.clipboard.writeText(text);
    toast(`${label} copied to clipboard`, 'info');
  };

  // Dynamic channels based on domain
  const availableChannels = useMemo(() => {
    if (domain === 'all') {
      const all = [{ value: 'all', label: 'All Channels across Domains' }];
      Object.keys(DOMAIN_CHANNELS).forEach((d) => {
        all.push(...DOMAIN_CHANNELS[d].filter((c) => c.value !== 'all'));
      });
      return all;
    }
    return DOMAIN_CHANNELS[domain] || [{ value: 'all', label: 'All Channels' }];
  }, [domain]);

  // Actor renderer
  const renderActor = (actor) => {
    if (!actor) return <Text size="sm">—</Text>;
    const icon = actor.type === 'staff' ? (
      <I.IShield size={14} style={{ color: 'var(--color-primary-base)' }} />
    ) : actor.type === 'driver' ? (
      <I.IDrivers size={14} style={{ color: 'var(--color-info)' }} />
    ) : actor.type === 'user' ? (
      <I.IUsers size={14} style={{ color: 'var(--color-text-secondary)' }} />
    ) : (
      <I.IZap size={14} style={{ color: 'var(--color-warning)' }} />
    );

    return (
      <HStack gap={1.5} vAlign="center">
        {icon}
        <VStack gap={0}>
          <Text type="code" size="sm" weight="semibold">
            {actor.name || actor.id || 'System'}
          </Text>
          {actor.role && (
            <Text type="supporting" size="xs" style={{ textTransform: 'uppercase', fontSize: '10px' }}>
              {actor.role}
            </Text>
          )}
        </VStack>
      </HStack>
    );
  };

  // Target renderer
  const renderTarget = (target) => {
    if (!target || (!target.id && !target.name)) {
      return <Text type="supporting" size="sm">—</Text>;
    }
    return (
      <VStack gap={0}>
        <HStack gap={1} vAlign="center">
          {target.type && (
            <Badge label={target.type} variant="neutral" size="sm" />
          )}
          <Text type="code" size="sm">
            {shortId(target.id)}
          </Text>
        </HStack>
        {target.name && (
          <Text type="supporting" size="xs">
            {target.name}
          </Text>
        )}
      </VStack>
    );
  };

  // Table Columns
  const columns = useMemo(() => [
    {
      key: 'created_at',
      header: 'Time',
      sortable: true,
      width: pixel(115),
      render: (r) => (
        <VStack gap={0}>
          <Text type="supporting" size="sm" className="lg-tnum" weight="semibold">
            {fmtTime(r.created_at)}
          </Text>
          <Text type="supporting" size="xs" className="lg-tnum">
            {fmtDate(r.created_at)}
          </Text>
        </VStack>
      ),
    },
    {
      key: 'domain',
      header: 'Domain',
      width: pixel(100),
      render: (r) => (
        <Badge
          label={r.domain?.toUpperCase() || 'SYSTEM'}
          variant={domainBadgeVariant[r.domain] || 'neutral'}
          size="sm"
        />
      ),
    },
    {
      key: 'action',
      header: 'Event / Action',
      width: proportional(1, { minWidth: 200 }),
      render: (r) => (
        <VStack gap={0.5}>
          <Text type="code" size="sm" weight="semibold">
            {r.event_type}
          </Text>
          <Text type="supporting" size="xs" className="lg-tnum">
            {r.channel}
          </Text>
        </VStack>
      ),
    },
    {
      key: 'actor',
      header: 'Actor',
      width: pixel(150),
      render: (r) => renderActor(r.actor),
    },
    {
      key: 'target',
      header: 'Target Entity',
      width: pixel(150),
      render: (r) => renderTarget(r.target),
    },
    {
      key: 'request_id',
      header: 'Trace ID',
      width: pixel(110),
      render: (r) => (
        r.request_id ? (
          <Text
            type="code"
            size="xs"
            style={{ color: 'var(--color-text-secondary)', cursor: 'pointer' }}
            onClick={(e) => {
              e.stopPropagation();
              copyToClipboard(r.request_id, 'Trace ID');
            }}
            title="Click to copy request ID"
          >
            {shortId(r.request_id)}
          </Text>
        ) : (
          <Text type="supporting" size="xs">—</Text>
        )
      ),
    },
    {
      key: '__inspect',
      header: '',
      width: pixel(90),
      align: 'end',
      render: (r) => (
        <Button
          label="Inspect"
          size="sm"
          variant="ghost"
          icon={<I.IEye size={14} />}
          onClick={() => {
            sound.play('open');
            setSelectedEvent(r);
          }}
        />
      ),
    },
  ], []);

  const totalPages = Math.ceil(total / limit) || 1;
  const currentPage = Math.floor(offset / limit) + 1;

  return (
    <VStack gap={4}>
      {/* Page Header */}
      <PageHeader
        eyebrow="Administration"
        title="Audit Log"
        subtitle="Immutable, cryptographically verifiable record of every system event, clinical dispatch, and privileged admin mutation."
        endpoint="POST /api/v2/admin/audit-logs/list"
        ready={true}
        actions={
          <HStack gap={2} vAlign="center">
            <Button
              label="Refresh"
              size="sm"
              variant="secondary"
              icon={<I.IRefresh size={14} />}
              onClick={() => {
                sound.play('tap');
                loadSummary(true);
                loadAuditLogs(true);
              }}
            />
            <Button
              label="Export CSV"
              size="sm"
              variant="secondary"
              icon={<I.IDownload size={14} />}
              isDisabled={!rows.length}
              onClick={exportCSV}
            />
            <Button
              label="Export JSON"
              size="sm"
              variant="secondary"
              icon={<I.ICopy size={14} />}
              isDisabled={!rows.length}
              onClick={exportJSON}
            />
          </HStack>
        }
      />

      {/* Overview KPI Cards */}
      <HStack gap={3} wrap="wrap">
        <StackItem size="fill">
          <KpiCard
            label="Total Events (30d)"
            value={summary?.total_events != null ? summary.total_events.toLocaleString() : (total != null ? total.toLocaleString() : '0')}
            icon={I.IAudit}
            delay={1}
          />
        </StackItem>
        <StackItem size="fill">
          <KpiCard
            label="Admin Mutations"
            value={summary?.domains?.admin != null ? summary.domains.admin.toLocaleString() : '—'}
            icon={I.IShield}
            delay={2}
          />
        </StackItem>
        <StackItem size="fill">
          <KpiCard
            label="Ride Lifecycle"
            value={summary?.domains?.ride != null ? summary.domains.ride.toLocaleString() : '—'}
            icon={I.IAmbulance}
            delay={3}
          />
        </StackItem>
        <StackItem size="fill">
          <KpiCard
            label="Auth & Security"
            value={summary?.domains?.auth != null ? summary.domains.auth.toLocaleString() : '—'}
            icon={I.IUsers}
            delay={4}
          />
        </StackItem>
        <StackItem size="fill">
          <KpiCard
            label="Safety & Alerts"
            value={summary?.domains?.safety != null ? summary.domains.safety.toLocaleString() : '—'}
            icon={I.ISos}
            delay={5}
          />
        </StackItem>
      </HStack>

      {/* Domain Navigation Pills */}
      <GlassCard padding={2} className="lg-rise lg-rise-1">
        <HStack gap={2} vAlign="center" wrap="wrap">
          {DOMAIN_OPTIONS.map((opt) => (
            <Button
              key={opt.value}
              label={opt.label}
              size="sm"
              variant={domain === opt.value ? 'primary' : 'ghost'}
              onClick={() => handleDomainChange(opt.value)}
            />
          ))}
          <StackItem size="fill" />
          {/* Period selector */}
          <HStack gap={1} vAlign="center">
            <Button
              label="24h"
              size="sm"
              variant={range === '24h' ? 'secondary' : 'ghost'}
              onClick={() => handleRangeChange('24h')}
            />
            <Button
              label="7d"
              size="sm"
              variant={range === '7d' ? 'secondary' : 'ghost'}
              onClick={() => handleRangeChange('7d')}
            />
            <Button
              label="30d"
              size="sm"
              variant={range === '30d' ? 'secondary' : 'ghost'}
              onClick={() => handleRangeChange('30d')}
            />
          </HStack>
        </HStack>
      </GlassCard>

      {/* Query & Filter Toolbar */}
      <GlassCard padding={3} className="lg-rise lg-rise-1">
        <HStack gap={3} vAlign="center" wrap="wrap">
          <SearchField
            value={search}
            onChange={handleSearchChange}
            placeholder="Search actor, target, trace ID, or event…"
            width={340}
          />
          <Selector
            label="Channel"
            size="sm"
            options={availableChannels}
            value={selectedChannel}
            onChange={handleChannelChange}
          />
          <StackItem size="fill" />
          <Text type="supporting" size="sm" className="lg-tnum">
            {total > 0
              ? `Showing ${offset + 1}–${Math.min(offset + limit, total)} of ${total.toLocaleString()} events`
              : '0 events'}
          </Text>
        </HStack>
      </GlassCard>

      {/* Data Table */}
      {error && (
        <GlassCard padding={3}>
          <Text style={{ color: 'var(--color-error)' }}>{error}</Text>
        </GlassCard>
      )}

      <DataTable
        columns={columns}
        data={rows}
        empty={
          loading
            ? 'Loading audit records…'
            : search || domain !== 'all' || selectedChannel !== 'all'
            ? 'No audit log events match the specified filter criteria.'
            : 'No audit log events found in the current time window.'
        }
      />

      {/* Pagination Footer */}
      {total > limit && (
        <GlassCard padding={3}>
          <HStack gap={3} vAlign="center" hAlign="between">
            <Button
              label="Previous page"
              size="sm"
              variant="secondary"
              icon={<I.IArrowLeft size={14} />}
              isDisabled={offset <= 0 || loading}
              onClick={() => {
                sound.play('tap');
                setOffset((prev) => Math.max(0, prev - limit));
              }}
            />
            <Text type="supporting" size="sm" className="lg-tnum">
              Page {currentPage} of {totalPages}
            </Text>
            <Button
              label="Next page"
              size="sm"
              variant="secondary"
              icon={<I.IArrowRight size={14} />}
              isDisabled={offset + limit >= total || loading}
              onClick={() => {
                sound.play('tap');
                setOffset((prev) => prev + limit);
              }}
            />
          </HStack>
        </GlassCard>
      )}

      {/* Slide-over Detail Drawer */}
      <DetailDrawer
        open={Boolean(selectedEvent)}
        onClose={() => setSelectedEvent(null)}
        title={selectedEvent ? selectedEvent.event_type : 'Audit Event Details'}
        subtitle={selectedEvent ? `${selectedEvent.channel} · ${selectedEvent.domain?.toUpperCase()}` : ''}
        footer={
          <HStack gap={2} vAlign="center" hAlign="end">
            <Button
              label="Copy Raw JSON"
              size="sm"
              variant="secondary"
              icon={<I.ICopy size={14} />}
              onClick={() => {
                if (selectedEvent) {
                  copyToClipboard(JSON.stringify(selectedEvent.payload, null, 2), 'JSON Payload');
                }
              }}
            />
            <Button
              label="Close"
              size="sm"
              variant="primary"
              onClick={() => setSelectedEvent(null)}
            />
          </HStack>
        }
      >
        {selectedEvent && (
          <VStack gap={4} padding={3}>
            {/* Verification & Integrity Banner */}
            <GlassCard padding={3} thick>
              <HStack gap={2} vAlign="center">
                <I.IShield size={18} style={{ color: 'var(--color-primary-base)' }} />
                <VStack gap={0}>
                  <Text weight="semibold" size="sm">
                    Cryptographically Logged · Immutable Record
                  </Text>
                  <Text type="supporting" size="xs">
                    Persisted to PostgreSQL with 30-day retention and continuous audit correlation.
                  </Text>
                </VStack>
              </HStack>
            </GlassCard>

            {/* Core Metadata */}
            <VStack gap={1}>
              <Text weight="semibold" size="sm">Event Attributes</Text>
              <DetailRow icon={I.IAudit} label="Event ID">{selectedEvent.id}</DetailRow>
              <DetailRow icon={I.IClock} label="Timestamp">
                {new Date(selectedEvent.created_at).toLocaleString('en-IN', { timeZone: 'Asia/Kolkata' })} (IST)
              </DetailRow>
              <DetailRow icon={I.ILayers} label="Domain / Channel">
                <HStack gap={1} vAlign="center">
                  <Badge label={selectedEvent.domain?.toUpperCase()} variant={domainBadgeVariant[selectedEvent.domain]} size="sm" />
                  <Text type="code" size="xs">{selectedEvent.channel}</Text>
                </HStack>
              </DetailRow>
              {selectedEvent.request_id && (
                <DetailRow icon={I.IRoute} label="Request / Trace ID">
                  <HStack gap={1.5} vAlign="center">
                    <Text type="code" size="xs">{selectedEvent.request_id}</Text>
                    <Button
                      label="Copy"
                      size="xs"
                      variant="ghost"
                      onClick={() => copyToClipboard(selectedEvent.request_id, 'Request ID')}
                    />
                  </HStack>
                </DetailRow>
              )}
            </VStack>

            {/* Actor Details */}
            <VStack gap={1}>
              <Text weight="semibold" size="sm">Actor & Trigger</Text>
              <DetailRow icon={I.IUsers} label="Actor Type">
                <Badge label={selectedEvent.actor?.type?.toUpperCase() || 'SYSTEM'} variant="neutral" size="sm" />
              </DetailRow>
              <DetailRow icon={I.IShield} label="Actor Name / Identity">
                {selectedEvent.actor?.name || 'System Engine'}
              </DetailRow>
              {selectedEvent.actor?.id && (
                <DetailRow icon={I.ILocate} label="Actor ID">
                  <Text type="code" size="xs">{selectedEvent.actor.id}</Text>
                </DetailRow>
              )}
              {selectedEvent.actor?.role && (
                <DetailRow icon={I.IStaff} label="Actor Role">
                  <Badge label={selectedEvent.actor.role} variant="purple" size="sm" />
                </DetailRow>
              )}
            </VStack>

            {/* Target Entity */}
            {selectedEvent.target && (selectedEvent.target.id || selectedEvent.target.name) && (
              <VStack gap={1}>
                <Text weight="semibold" size="sm">Target Entity</Text>
                {selectedEvent.target.type && (
                  <DetailRow icon={I.IFlag} label="Entity Category">
                    <Badge label={selectedEvent.target.type?.toUpperCase()} variant="info" size="sm" />
                  </DetailRow>
                )}
                {selectedEvent.target.id && (
                  <DetailRow icon={I.ILocate} label="Entity ID">
                    <Text type="code" size="xs">{selectedEvent.target.id}</Text>
                  </DetailRow>
                )}
                {selectedEvent.target.name && (
                  <DetailRow icon={I.IEdit} label="Entity Name">
                    {selectedEvent.target.name}
                  </DetailRow>
                )}
              </VStack>
            )}

            {/* Formatted JSON Payload Inspector */}
            <VStack gap={1}>
              <HStack vAlign="center" hAlign="between">
                <Text weight="semibold" size="sm">JSON Payload</Text>
                <Button
                  label="Copy JSON"
                  size="xs"
                  variant="ghost"
                  icon={<I.ICopy size={12} />}
                  onClick={() => copyToClipboard(JSON.stringify(selectedEvent.payload, null, 2), 'JSON Payload')}
                />
              </HStack>
              <pre
                style={{
                  background: 'rgba(0, 0, 0, 0.45)',
                  border: '1px solid var(--color-border-subtle)',
                  borderRadius: '8px',
                  padding: '12px',
                  fontSize: '11px',
                  lineHeight: '1.5',
                  overflowX: 'auto',
                  fontFamily: 'monospace',
                  color: 'var(--color-text-accent)',
                  maxHeight: '320px',
                }}
              >
                {JSON.stringify(selectedEvent.payload, null, 2)}
              </pre>
            </VStack>
          </VStack>
        )}
      </DetailDrawer>
    </VStack>
  );
}
