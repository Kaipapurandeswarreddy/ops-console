import React, { useState, useEffect, useCallback, useMemo } from 'react';
import { api } from '../api.js';
import { getCachedPage, setCachedPage } from '../cache/db.js';
import { HStack } from '@astryxdesign/core/HStack';
import { VStack } from '@astryxdesign/core/VStack';
import { StackItem } from '@astryxdesign/core/Stack';
import { Button } from '@astryxdesign/core/Button';
import { IconButton } from '@astryxdesign/core/IconButton';
import { Text } from '@astryxdesign/core/Text';
import { Badge } from '@astryxdesign/core/Badge';
import { Selector } from '@astryxdesign/core/Selector';
import { pixel, proportional } from '@astryxdesign/core/Table';
import {
  GlassCard,
  DataTable,
  DetailDrawer,
  DetailRow,
  SearchField,
  PageHeader,
  KpiCard,
  InitialsAvatar,
  TypeBadge,
  sound,
  fmtMoney,
  fmtDate,
  fmtTime,
} from '../ui.jsx';
import { hue } from '../data.js';
import * as I from '../icons.jsx';
import { useAmbulanceTypes, useDebouncedValue } from './common.jsx';

const shortId = (id) => (id && id.length > 8 ? `${id.slice(0, 4)}…${id.slice(-4)}` : (id || '—'));

export default function Finance() {
  const { typeName } = useAmbulanceTypes();
  const [tab, setTab] = useState('ledger'); // 'ledger' | 'payments'
  const [range, setRange] = useState('30d'); // '1d' | '7d' | '30d'

  // Summary state
  const [summary, setSummary] = useState(null);
  const [summaryLoading, setSummaryLoading] = useState(false);

  // Tab 1: Ledger state
  const [ledgerRows, setLedgerRows] = useState([]);
  const [ledgerTotal, setLedgerTotal] = useState(0);
  const [ledgerLoading, setLedgerLoading] = useState(true);
  const [ledgerError, setLedgerError] = useState('');
  const [ledgerOffset, setLedgerOffset] = useState(0);
  const [ledgerQuery, setLedgerQuery] = useState('');
  const [txnType, setTxnType] = useState('all');
  const [ledgerStatus, setLedgerStatus] = useState('all');
  const [ledgerDirection, setLedgerDirection] = useState('all');
  const [selectedLedger, setSelectedLedger] = useState(null);

  // Tab 2: Payments state
  const [paymentRows, setPaymentRows] = useState([]);
  const [paymentTotal, setPaymentTotal] = useState(0);
  const [paymentLoading, setPaymentLoading] = useState(false);
  const [paymentError, setPaymentError] = useState('');
  const [paymentOffset, setPaymentOffset] = useState(0);
  const [paymentQuery, setPaymentQuery] = useState('');
  const [payMode, setPayMode] = useState('all');
  const [payStatus, setPayStatus] = useState('all');
  const [selectedPayment, setSelectedPayment] = useState(null);

  const debouncedLedgerQuery = useDebouncedValue(ledgerQuery, 350);
  const debouncedPaymentQuery = useDebouncedValue(paymentQuery, 350);

  // Compute date_from based on range
  const dateFrom = useMemo(() => {
    const now = new Date();
    if (range === '1d') {
      const d = new Date(now.getFullYear(), now.getMonth(), now.getDate());
      return d.toISOString();
    }
    if (range === '7d') {
      const d = new Date(now.getTime() - 7 * 24 * 60 * 60 * 1000);
      return d.toISOString();
    }
    const d = new Date(now.getTime() - 30 * 24 * 60 * 60 * 1000);
    return d.toISOString();
  }, [range]);

  // Load Financial Summary
  const loadSummary = useCallback(async (force = false) => {
    setSummaryLoading(true);
    const cacheKey = `finance_summary:${range}`;
    try {
      if (!force) {
        const cached = await getCachedPage(cacheKey, 60 * 1000);
        if (cached?.data?.inflow) {
          setSummary(cached.data);
          setSummaryLoading(false);
          return;
        }
      }
      const res = await api('/api/v2/admin/finance/summary', {
        method: 'POST',
        body: { date_from: dateFrom },
      });
      if (res && res.inflow) {
        await setCachedPage(cacheKey, res, 1);
        setSummary(res);
      }
    } catch (err) {
      console.warn('Failed to fetch finance summary:', err);
    } finally {
      setSummaryLoading(false);
    }
  }, [range, dateFrom]);

  // Load Ledger Transactions
  const loadLedger = useCallback(async (force = false) => {
    setLedgerLoading(true);
    setLedgerError('');
    const q = debouncedLedgerQuery.trim();
    const cacheKey = `ledger:${range}:${txnType}:${ledgerStatus}:${ledgerDirection}:${q}:${ledgerOffset}`;
    const cacheTTL = ledgerOffset > 0 ? 10 * 60 * 1000 : 60 * 1000;
    try {
      if (!force) {
        const cached = await getCachedPage(cacheKey, cacheTTL);
        if (cached) {
          setLedgerRows(cached.data || []);
          setLedgerTotal(cached.total || 0);
          setLedgerLoading(false);
          return;
        }
      }
      const body = {
        date_from: dateFrom,
        txn_type: txnType === 'all' ? '' : txnType,
        status: ledgerStatus === 'all' ? '' : ledgerStatus,
        direction: ledgerDirection === 'all' ? '' : ledgerDirection,
        search: q,
        limit: 50,
        offset: ledgerOffset,
      };
      const res = await api('/api/v2/admin/ledger/transactions', {
        method: 'POST',
        body,
      });
      if (res && Array.isArray(res.data)) {
        await setCachedPage(cacheKey, res.data, res.total || 0);
        setLedgerRows(res.data);
        setLedgerTotal(res.total || 0);
      } else {
        setLedgerRows([]);
        setLedgerTotal(0);
      }
    } catch (err) {
      setLedgerError(err.message || 'Failed to load wallet ledger transactions');
    } finally {
      setLedgerLoading(false);
    }
  }, [range, dateFrom, txnType, ledgerStatus, ledgerDirection, debouncedLedgerQuery, ledgerOffset]);

  // Load Ride Payments
  const loadPayments = useCallback(async (force = false) => {
    setPaymentLoading(true);
    setPaymentError('');
    const q = debouncedPaymentQuery.trim();
    const cacheKey = `payments:${range}:${payMode}:${payStatus}:${q}:${paymentOffset}`;
    const cacheTTL = paymentOffset > 0 ? 10 * 60 * 1000 : 60 * 1000;
    try {
      if (!force) {
        const cached = await getCachedPage(cacheKey, cacheTTL);
        if (cached) {
          setPaymentRows(cached.data || []);
          setPaymentTotal(cached.total || 0);
          setPaymentLoading(false);
          return;
        }
      }
      const body = {
        date_from: dateFrom,
        payment_mode: payMode === 'all' ? '' : payMode,
        search: q,
        limit: 50,
        offset: paymentOffset,
      };
      if (payStatus === 'paid') body.paid = true;
      if (payStatus === 'unpaid') body.paid = false;

      const res = await api('/api/v2/admin/payments/list', {
        method: 'POST',
        body,
      });
      if (res && Array.isArray(res.data)) {
        await setCachedPage(cacheKey, res.data, res.total || 0);
        setPaymentRows(res.data);
        setPaymentTotal(res.total || 0);
      } else {
        setPaymentRows([]);
        setPaymentTotal(0);
      }
    } catch (err) {
      setPaymentError(err.message || 'Failed to load payments list');
    } finally {
      setPaymentLoading(false);
    }
  }, [range, dateFrom, payMode, payStatus, debouncedPaymentQuery, paymentOffset]);

  // Trigger loads on range/filter changes
  useEffect(() => {
    loadSummary();
  }, [loadSummary]);

  useEffect(() => {
    if (tab === 'ledger') {
      loadLedger();
    }
  }, [tab, loadLedger]);

  useEffect(() => {
    if (tab === 'payments') {
      loadPayments();
    }
  }, [tab, loadPayments]);

  // CSV Exporter
  const exportCSV = () => {
    sound.play('tap');
    if (tab === 'ledger') {
      if (!ledgerRows.length) return;
      const headers = ['ID', 'Date', 'Driver Name', 'Driver Mobile', 'Vehicle', 'Type', 'Direction', 'Amount', 'Balance After', 'Status', 'Reference / UTR'];
      const rows = ledgerRows.map((r) => [
        r.id,
        new Date(r.created_at).toLocaleString('en-IN'),
        `"${r.driver_name || ''}"`,
        r.driver_mobile || '',
        r.vehicle_registration || '',
        r.txn_type,
        r.direction,
        r.amount,
        r.balance_after ?? '',
        r.status,
        `"${r.bank_reference_no || r.reference_id || ''}"`,
      ]);
      const csv = [headers.join(','), ...rows.map((e) => e.join(','))].join('\n');
      const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
      const url = URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.setAttribute('href', url);
      link.setAttribute('download', `ambigo_ledger_${range}_${Date.now()}.csv`);
      link.click();
    } else {
      if (!paymentRows.length) return;
      const headers = ['Payment ID', 'Date', 'Ride ID', 'Passenger', 'Driver', 'Original Amount', 'Charged Amount', 'Driver Share', 'Platform Margin', 'Mode', 'Paid', 'Razorpay ID'];
      const rows = paymentRows.map((p) => [
        p.id,
        new Date(p.created_at).toLocaleString('en-IN'),
        p.ride_id,
        `"${p.user_name || ''}"`,
        `"${p.driver_name || ''}"`,
        p.original_amount,
        p.charged_amount,
        p.driver_share,
        p.platform_commission,
        p.payment_mode,
        p.paid ? 'Paid' : 'Unpaid',
        p.razorpay_payment_id || '',
      ]);
      const csv = [headers.join(','), ...rows.map((e) => e.join(','))].join('\n');
      const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
      const url = URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.setAttribute('href', url);
      link.setAttribute('download', `ambigo_payments_${range}_${Date.now()}.csv`);
      link.click();
    }
  };

  // Status badge helper for wallet transactions
  const renderTxnStatus = (status) => {
    const s = String(status).toLowerCase();
    if (s === 'success') return <Badge label="Success" variant="success" />;
    if (s === 'pending') return <Badge label="Pending" variant="warning" />;
    return <Badge label="Failed" variant="error" />;
  };

  // Badge for TxnType
  const renderTxnType = (type) => {
    switch (type) {
      case 'withdrawal':
        return <Badge label="Withdrawal" variant="neutral" />;
      case 'ride_credit':
        return <Badge label="Ride Credit" variant="success" />;
      case 'commission_debit':
        return <Badge label="Cash Comm." variant="neutral" />;
      case 'admin_adjust':
        return <Badge label="Admin Adjust" variant="info" />;
      case 'refund':
        return <Badge label="Refund" variant="warning" />;
      case 'fee':
        return <Badge label="Payout Fee" variant="neutral" />;
      case 'referral_credit':
        return <Badge label="Referral" variant="success" />;
      default:
        return <Badge label={type || 'Txn'} variant="neutral" />;
    }
  };

  // Ledger table columns
  const ledgerColumns = [
    {
      key: 'created_at',
      header: 'Time',
      width: pixel(115),
      render: (r) => (
        <VStack gap={0}>
          <Text size="sm" weight="medium">{fmtDate(r.created_at)}</Text>
          <Text size="xs" type="supporting">{fmtTime(r.created_at)}</Text>
        </VStack>
      ),
    },
    {
      key: 'driver_name',
      header: 'Driver & Vehicle',
      width: proportional(1, { minWidth: 230 }),
      render: (r) => (
        <HStack gap={2} vAlign="center">
          <InitialsAvatar name={r.driver_name} size="sm" />
          <VStack gap={0}>
            <Text size="sm" weight="medium">{r.driver_name}</Text>
            <HStack gap={1} vAlign="center" wrap="wrap">
              <Text size="xs" type="supporting">{r.driver_mobile}</Text>
              {r.vehicle_registration && <Text size="xs" type="code">· {r.vehicle_registration}</Text>}
              {r.vehicle_type && <TypeBadge type={typeName(r.vehicle_type)} />}
            </HStack>
          </VStack>
        </HStack>
      ),
    },
    {
      key: 'txn_type',
      header: 'Type',
      width: pixel(120),
      render: (r) => renderTxnType(r.txn_type),
    },
    {
      key: 'amount',
      header: 'Amount',
      align: 'end',
      width: pixel(135),
      render: (r) => {
        const isCredit = r.direction === 'credit';
        return (
          <VStack gap={0} hAlign="end">
            <Text
              size="sm"
              weight="semibold"
              className="lg-tnum"
              style={{ color: isCredit ? 'var(--color-success)' : 'inherit' }}
            >
              {isCredit ? `+${fmtMoney(r.amount)}` : `-${fmtMoney(r.amount)}`}
            </Text>
            {r.balance_after != null && (
              <Text size="xs" type="supporting" className="lg-tnum">
                Bal: {fmtMoney(r.balance_after)}
              </Text>
            )}
          </VStack>
        );
      },
    },
    {
      key: 'status',
      header: 'Status',
      width: pixel(96),
      render: (r) => renderTxnStatus(r.status),
    },
    {
      key: 'ref',
      header: 'Reference / UTR',
      width: pixel(125),
      render: (r) => (
        <VStack gap={0}>
          <Text size="xs" type="code">
            {r.bank_reference_no || r.zwitch_transfer_id || shortId(r.reference_id)}
          </Text>
          {r.error_message && (
            <Text size="xs" style={{ color: 'var(--color-error)' }} numberOfLines={1}>
              {r.error_message}
            </Text>
          )}
        </VStack>
      ),
    },
    {
      key: '__open',
      header: '',
      width: pixel(56),
      align: 'end',
      render: (r) => (
        <IconButton
          label="View transaction"
          icon={<I.IEye size={16} />}
          size="sm"
          variant="ghost"
          onClick={() => {
            sound.play('open');
            setSelectedLedger(r);
          }}
        />
      ),
    },
  ];

  // Payments table columns
  const paymentColumns = [
    {
      key: 'created_at',
      header: 'Time',
      width: pixel(115),
      render: (p) => (
        <VStack gap={0}>
          <Text size="sm" weight="medium">{fmtDate(p.created_at)}</Text>
          <Text size="xs" type="supporting">{fmtTime(p.created_at)}</Text>
        </VStack>
      ),
    },
    {
      key: 'ride_id',
      header: 'Ride',
      width: pixel(115),
      render: (p) => (
        <VStack gap={0}>
          <Text size="sm" type="code" weight="medium">{shortId(p.ride_id)}</Text>
          <Text size="xs" type="supporting">{p.ride_status || 'COMPLETED'}</Text>
        </VStack>
      ),
    },
    {
      key: 'user_name',
      header: 'Passenger',
      width: proportional(1, { minWidth: 140 }),
      render: (p) => (
        <VStack gap={0}>
          <Text size="sm" weight="medium">{p.user_name}</Text>
          <Text size="xs" type="supporting">{p.user_mobile}</Text>
        </VStack>
      ),
    },
    {
      key: 'driver_name',
      header: 'Driver',
      width: proportional(1, { minWidth: 140 }),
      render: (p) => (
        <VStack gap={0}>
          <Text size="sm" weight="medium">{p.driver_name}</Text>
          <Text size="xs" type="supporting">{p.driver_mobile}</Text>
        </VStack>
      ),
    },
    {
      key: 'charged_amount',
      header: 'Fare Breakdown',
      align: 'end',
      width: pixel(175),
      render: (p) => (
        <VStack gap={0} hAlign="end">
          <Text size="sm" weight="semibold" className="lg-tnum">
            {fmtMoney(p.charged_amount)}
          </Text>
          <Text size="xs" type="supporting" className="lg-tnum">
            Driver: {fmtMoney(p.driver_share)} · Take: {fmtMoney(p.platform_commission)}
          </Text>
        </VStack>
      ),
    },
    {
      key: 'payment_mode',
      header: 'Mode',
      width: pixel(88),
      render: (p) => (
        <Badge
          label={p.payment_mode === 'online' ? 'Online' : 'Cash'}
          variant={p.payment_mode === 'online' ? 'info' : 'neutral'}
        />
      ),
    },
    {
      key: 'paid',
      header: 'Settlement',
      width: pixel(92),
      render: (p) => (
        <Badge
          label={p.paid ? 'Paid' : 'Unpaid'}
          variant={p.paid ? 'success' : 'warning'}
        />
      ),
    },
    {
      key: '__open',
      header: '',
      width: pixel(56),
      align: 'end',
      render: (p) => (
        <IconButton
          label="View payment"
          icon={<I.IEye size={16} />}
          size="sm"
          variant="ghost"
          onClick={() => {
            sound.play('open');
            setSelectedPayment(p);
          }}
        />
      ),
    },
  ];

  return (
    <VStack gap={4}>
      {/* Page Header */}
      <PageHeader
        eyebrow="Administration"
        title="Financial & Transaction Ledger"
        subtitle="Platform cashflow, driver wallet journal, bank payouts (Zwitch), and ride settlements (Razorpay/Cash)."
        endpoint="POST /api/v2/admin/finance/summary · /ledger/transactions · /payments/list"
        ready
        actions={
          <HStack gap={2} vAlign="center">
            <Selector
              label="Period"
              size="sm"
              value={range}
              options={[
                { value: '1d', label: 'Today (IST)' },
                { value: '7d', label: 'Last 7 Days' },
                { value: '30d', label: 'Last 30 Days' },
              ]}
              onChange={(v) => {
                setRange(v);
                setLedgerOffset(0);
                setPaymentOffset(0);
                sound.play('tap');
              }}
            />
            <Button
              label="Export CSV"
              size="sm"
              variant="secondary"
              icon={<I.ICopy size={15} />}
              onClick={exportCSV}
            />
            <Button
              label="Refresh"
              size="sm"
              variant="secondary"
              icon={<I.IRefresh size={15} />}
              isDisabled={summaryLoading || ledgerLoading || paymentLoading}
              onClick={() => {
                sound.play('tap');
                loadSummary(true);
                if (tab === 'ledger') loadLedger(true);
                if (tab === 'payments') loadPayments(true);
              }}
            />
          </HStack>
        }
      />

      {/* KPI Cards Grid */}
      {summary && (
        <div className="lg-kpi-grid">
          <KpiCard
            label={`Gross Volume (GMV) · ${summary.inflow.online_count + summary.inflow.cash_count} rides`}
            value={fmtMoney(summary.inflow.gross_volume)}
            color={hue(2)}
            icon={I.IRupee}
            delay={1}
          />
          <KpiCard
            label={`Platform Net Take · ${summary.inflow.gross_volume > 0 ? ((summary.inflow.platform_revenue / summary.inflow.gross_volume) * 100).toFixed(1) : '0'}% margin`}
            value={fmtMoney(summary.inflow.platform_revenue)}
            color={hue(0)}
            icon={I.ITrendUp}
            delay={2}
          />
          <KpiCard
            label={`Online / Cash Volume Ratio · ${range.toUpperCase()}`}
            value={`${fmtMoney(summary.inflow.online_volume)} / ${fmtMoney(summary.inflow.cash_volume)}`}
            color={hue(1)}
            icon={I.IWallet}
            delay={3}
          />
          <KpiCard
            label={`Driver Payouts Settled · ${summary.outflow.payouts_settled_count} Zwitch txns`}
            value={fmtMoney(summary.outflow.payouts_settled_volume)}
            color={hue(3)}
            icon={I.ICheck}
            delay={4}
          />
          <KpiCard
            label={`Pending Payouts Alert · ${summary.outflow.payouts_pending_count} pending`}
            value={fmtMoney(summary.outflow.payouts_pending_volume)}
            color={summary.outflow.payouts_pending_count > 0 ? hue(5) : hue(2)}
            icon={I.IClock}
            delay={5}
          />
          <KpiCard
            label={`Driver Float Liability · ${summary.wallet_liability.active_wallets_count} active wallets`}
            value={fmtMoney(summary.wallet_liability.total_driver_float)}
            color={hue(4)}
            icon={I.IShield}
            delay={6}
          />
        </div>
      )}

      {/* Tabs */}
      <GlassCard padding={2} className="lg-rise lg-rise-1">
        <HStack gap={2} vAlign="center">
          <Button
            label={`Driver Wallet Ledger (${ledgerTotal || 0})`}
            size="sm"
            variant={tab === 'ledger' ? 'primary' : 'ghost'}
            icon={<I.IWallet size={16} />}
            onClick={() => {
              setTab('ledger');
              sound.play('tap');
            }}
          />
          <Button
            label={`Ride Payments & Billing (${paymentTotal || 0})`}
            size="sm"
            variant={tab === 'payments' ? 'primary' : 'ghost'}
            icon={<I.IBookings size={16} />}
            onClick={() => {
              setTab('payments');
              sound.play('tap');
            }}
          />
        </HStack>
      </GlassCard>

      {/* TAB 1: LEDGER */}
      {tab === 'ledger' && (
        <VStack gap={3}>
          {/* Filters Bar */}
          <GlassCard padding={3} className="lg-rise lg-rise-2">
            <HStack gap={3} vAlign="center" wrap="wrap">
              <SearchField
                value={ledgerQuery}
                onChange={(q) => {
                  setLedgerQuery(q);
                  setLedgerOffset(0);
                }}
                placeholder="Search UTR, Ref, Driver name, Mobile…"
                width={300}
              />
              <Selector
                label="Type"
                size="sm"
                value={txnType}
                options={[
                  { value: 'all', label: 'All types' },
                  { value: 'withdrawal', label: 'Withdrawal' },
                  { value: 'ride_credit', label: 'Ride Credit' },
                  { value: 'commission_debit', label: 'Cash Commission' },
                  { value: 'admin_adjust', label: 'Admin Adjust' },
                  { value: 'refund', label: 'Refund' },
                  { value: 'fee', label: 'Payout Fee' },
                  { value: 'referral_credit', label: 'Referral' },
                ]}
                onChange={(v) => {
                  setTxnType(v);
                  setLedgerOffset(0);
                  sound.play('tap');
                }}
              />
              <Selector
                label="Status"
                size="sm"
                value={ledgerStatus}
                options={[
                  { value: 'all', label: 'All statuses' },
                  { value: 'success', label: 'Success' },
                  { value: 'pending', label: 'Pending' },
                  { value: 'failed', label: 'Failed' },
                ]}
                onChange={(v) => {
                  setLedgerStatus(v);
                  setLedgerOffset(0);
                  sound.play('tap');
                }}
              />
              <Selector
                label="Direction"
                size="sm"
                value={ledgerDirection}
                options={[
                  { value: 'all', label: 'All directions' },
                  { value: 'credit', label: 'Credit (+)' },
                  { value: 'debit', label: 'Debit (-)' },
                ]}
                onChange={(v) => {
                  setLedgerDirection(v);
                  setLedgerOffset(0);
                  sound.play('tap');
                }}
              />
              <StackItem size="fill" />
              <Text type="supporting" size="sm" className="lg-tnum">
                {ledgerLoading
                  ? 'Loading…'
                  : `Showing ${ledgerRows.length} of ${ledgerTotal} transactions`}
              </Text>
            </HStack>
          </GlassCard>

          {ledgerError && (
            <GlassCard padding={3}>
              <HStack gap={2} vAlign="center">
                <Text style={{ color: 'var(--color-error)' }}>{ledgerError}</Text>
                <Button label="Retry" size="sm" variant="secondary" onClick={() => loadLedger(true)} />
              </HStack>
            </GlassCard>
          )}

          {/* Table */}
          <GlassCard padding={0} className="lg-rise lg-rise-3">
            <DataTable
              columns={ledgerColumns}
              data={ledgerRows}
              idKey="id"
              empty={ledgerLoading ? 'Fetching wallet transactions…' : 'No transactions match filters.'}
            />
          </GlassCard>

          {/* Pagination */}
          {ledgerTotal > 50 && (
            <HStack gap={2} hAlign="end" vAlign="center">
              <Button
                label="Previous"
                size="sm"
                variant="secondary"
                isDisabled={ledgerOffset === 0 || ledgerLoading}
                onClick={() => {
                  setLedgerOffset((o) => Math.max(0, o - 50));
                  sound.play('tap');
                }}
              />
              <Text size="sm" type="supporting" className="lg-tnum">
                {ledgerOffset + 1}–{Math.min(ledgerOffset + 50, ledgerTotal)} of {ledgerTotal}
              </Text>
              <Button
                label="Next"
                size="sm"
                variant="secondary"
                isDisabled={ledgerOffset + 50 >= ledgerTotal || ledgerLoading}
                onClick={() => {
                  setLedgerOffset((o) => o + 50);
                  sound.play('tap');
                }}
              />
            </HStack>
          )}
        </VStack>
      )}

      {/* TAB 2: PAYMENTS */}
      {tab === 'payments' && (
        <VStack gap={3}>
          {/* Filters Bar */}
          <GlassCard padding={3} className="lg-rise lg-rise-2">
            <HStack gap={3} vAlign="center" wrap="wrap">
              <SearchField
                value={paymentQuery}
                onChange={(q) => {
                  setPaymentQuery(q);
                  setPaymentOffset(0);
                }}
                placeholder="Search Ride ID, Razorpay ID, Phone…"
                width={300}
              />
              <Selector
                label="Mode"
                size="sm"
                value={payMode}
                options={[
                  { value: 'all', label: 'All modes' },
                  { value: 'online', label: 'Online (Razorpay)' },
                  { value: 'cash', label: 'Cash (Driver)' },
                ]}
                onChange={(v) => {
                  setPayMode(v);
                  setPaymentOffset(0);
                  sound.play('tap');
                }}
              />
              <Selector
                label="Status"
                size="sm"
                value={payStatus}
                options={[
                  { value: 'all', label: 'All' },
                  { value: 'paid', label: 'Paid' },
                  { value: 'unpaid', label: 'Unpaid' },
                ]}
                onChange={(v) => {
                  setPayStatus(v);
                  setPaymentOffset(0);
                  sound.play('tap');
                }}
              />
              <StackItem size="fill" />
              <Text type="supporting" size="sm" className="lg-tnum">
                {paymentLoading
                  ? 'Loading…'
                  : `Showing ${paymentRows.length} of ${paymentTotal} payments`}
              </Text>
            </HStack>
          </GlassCard>

          {paymentError && (
            <GlassCard padding={3}>
              <HStack gap={2} vAlign="center">
                <Text style={{ color: 'var(--color-error)' }}>{paymentError}</Text>
                <Button label="Retry" size="sm" variant="secondary" onClick={() => loadPayments(true)} />
              </HStack>
            </GlassCard>
          )}

          {/* Table */}
          <GlassCard padding={0} className="lg-rise lg-rise-3">
            <DataTable
              columns={paymentColumns}
              data={paymentRows}
              idKey="id"
              empty={paymentLoading ? 'Fetching ride payments…' : 'No ride payments match filters.'}
            />
          </GlassCard>

          {/* Pagination */}
          {paymentTotal > 50 && (
            <HStack gap={2} hAlign="end" vAlign="center">
              <Button
                label="Previous"
                size="sm"
                variant="secondary"
                isDisabled={paymentOffset === 0 || paymentLoading}
                onClick={() => {
                  setPaymentOffset((o) => Math.max(0, o - 50));
                  sound.play('tap');
                }}
              />
              <Text size="sm" type="supporting" className="lg-tnum">
                {paymentOffset + 1}–{Math.min(paymentOffset + 50, paymentTotal)} of {paymentTotal}
              </Text>
              <Button
                label="Next"
                size="sm"
                variant="secondary"
                isDisabled={paymentOffset + 50 >= paymentTotal || paymentLoading}
                onClick={() => {
                  setPaymentOffset((o) => o + 50);
                  sound.play('tap');
                }}
              />
            </HStack>
          )}
        </VStack>
      )}

      {/* Ledger Detail Drawer */}
      <DetailDrawer
        open={!!selectedLedger}
        onClose={() => setSelectedLedger(null)}
        title={selectedLedger ? `${selectedLedger.driver_name || 'Driver'} · ${renderTxnType(selectedLedger.txn_type).props.label}` : ''}
        subtitle={selectedLedger ? shortId(selectedLedger.id) : ''}
        width={460}
      >
        {selectedLedger && (
          <VStack gap={2}>
            <DetailRow icon={I.IClock} label="Transaction Time">
              {new Date(selectedLedger.created_at).toLocaleString('en-IN')}
            </DetailRow>
            <DetailRow icon={I.IRupee} label="Transaction Amount">
              <Text
                weight="bold"
                className="lg-tnum"
                style={{
                  color: selectedLedger.direction === 'credit' ? 'var(--color-success)' : 'inherit',
                }}
              >
                {selectedLedger.direction === 'credit'
                  ? `+${fmtMoney(selectedLedger.amount)}`
                  : `-${fmtMoney(selectedLedger.amount)}`}
              </Text>
            </DetailRow>
            {selectedLedger.balance_after != null && (
              <DetailRow icon={I.IWallet} label="Balance After Mutation">
                <Text weight="medium" className="lg-tnum">{fmtMoney(selectedLedger.balance_after)}</Text>
              </DetailRow>
            )}
            <DetailRow icon={I.ICheck} label="Settlement Status">
              {renderTxnStatus(selectedLedger.status)}
            </DetailRow>
            <DetailRow icon={I.IUsers} label="Driver Account">
              <VStack gap={0}>
                <Text weight="medium">{selectedLedger.driver_name}</Text>
                <Text size="xs" type="supporting">{selectedLedger.driver_mobile}</Text>
                <Text size="xs" type="code">{selectedLedger.driver_id}</Text>
              </VStack>
            </DetailRow>
            {selectedLedger.vehicle_registration && (
              <DetailRow icon={I.IAmbulance} label="Registered Vehicle">
                <Text type="code">{selectedLedger.vehicle_registration} ({typeName(selectedLedger.vehicle_type) || 'Ambulance'})</Text>
              </DetailRow>
            )}
            {selectedLedger.account_no && (
              <DetailRow icon={I.IWallet} label="Target Bank Account">
                <Text type="code">{selectedLedger.account_no}</Text>
              </DetailRow>
            )}
            {selectedLedger.bank_reference_no && (
              <DetailRow icon={I.IShield} label="Bank UTR Number">
                <Text type="code">{selectedLedger.bank_reference_no}</Text>
              </DetailRow>
            )}
            {selectedLedger.zwitch_transfer_id && (
              <DetailRow icon={I.IFlag} label="Zwitch Transfer ID">
                <Text type="code">{selectedLedger.zwitch_transfer_id}</Text>
              </DetailRow>
            )}
            {selectedLedger.reference_id && (
              <DetailRow icon={I.IRoute} label="Reference Cause">
                <Text size="sm">{selectedLedger.reference_id}</Text>
              </DetailRow>
            )}
            {selectedLedger.error_message && (
              <div
                style={{
                  padding: 12,
                  marginTop: 8,
                  backgroundColor: 'rgba(239, 68, 68, 0.1)',
                  borderRadius: 8,
                  border: '1px solid var(--color-error)',
                }}
              >
                <Text size="xs" style={{ color: 'var(--color-error)' }} weight="medium">
                  Bank / Gateway Failure: {selectedLedger.error_message}
                </Text>
              </div>
            )}
          </VStack>
        )}
      </DetailDrawer>

      {/* Payment Detail Drawer */}
      <DetailDrawer
        open={!!selectedPayment}
        onClose={() => setSelectedPayment(null)}
        title={selectedPayment ? `Payment · ${fmtMoney(selectedPayment.charged_amount)}` : ''}
        subtitle={selectedPayment ? shortId(selectedPayment.id) : ''}
        width={460}
      >
        {selectedPayment && (
          <VStack gap={2}>
            <DetailRow icon={I.IClock} label="Payment Created">
              {new Date(selectedPayment.created_at).toLocaleString('en-IN')}
            </DetailRow>
            <DetailRow icon={I.ICheck} label="Payment Status">
              <Badge
                label={selectedPayment.paid ? 'Paid' : 'Unpaid'}
                variant={selectedPayment.paid ? 'success' : 'warning'}
              />
            </DetailRow>
            <DetailRow icon={I.IWallet} label="Payment Mode">
              <Badge
                label={selectedPayment.payment_mode === 'online' ? 'Online Gateway' : 'Cash on Road'}
                variant={selectedPayment.payment_mode === 'online' ? 'info' : 'neutral'}
              />
            </DetailRow>
            <DetailRow icon={I.IRoute} label="Ride ID">
              <Text type="code">{selectedPayment.ride_id}</Text>
            </DetailRow>
            {selectedPayment.pickup_address && (
              <DetailRow icon={I.ILocate} label="Route Details">
                <VStack gap={0}>
                  <Text size="xs"><Text weight="semibold">Pickup:</Text> {selectedPayment.pickup_address}</Text>
                  <Text size="xs"><Text weight="semibold">Drop:</Text> {selectedPayment.drop_address}</Text>
                </VStack>
              </DetailRow>
            )}
            <DetailRow icon={I.IUsers} label="Passenger">
              <VStack gap={0}>
                <Text weight="medium">{selectedPayment.user_name}</Text>
                <Text size="xs" type="supporting">{selectedPayment.user_mobile}</Text>
              </VStack>
            </DetailRow>
            <DetailRow icon={I.IDrivers} label="Driver Partner">
              <VStack gap={0}>
                <Text weight="medium">{selectedPayment.driver_name}</Text>
                <Text size="xs" type="supporting">{selectedPayment.driver_mobile}</Text>
              </VStack>
            </DetailRow>

            {/* Fare Breakdown Box */}
            <div
              style={{
                padding: 12,
                marginTop: 8,
                backgroundColor: 'rgba(255, 255, 255, 0.04)',
                borderRadius: 8,
                border: '1px solid rgba(255, 255, 255, 0.1)',
              }}
            >
              <VStack gap={1}>
                <HStack vAlign="center">
                  <Text size="sm" type="supporting">Original Amount</Text>
                  <StackItem size="fill" />
                  <Text size="sm" className="lg-tnum">{fmtMoney(selectedPayment.original_amount)}</Text>
                </HStack>
                <HStack vAlign="center">
                  <Text size="sm" weight="semibold">Total Charged Amount</Text>
                  <StackItem size="fill" />
                  <Text size="sm" weight="semibold" className="lg-tnum">{fmtMoney(selectedPayment.charged_amount)}</Text>
                </HStack>
                <HStack vAlign="center">
                  <Text size="sm" type="supporting">Driver Share</Text>
                  <StackItem size="fill" />
                  <Text size="sm" style={{ color: 'var(--color-success)' }} className="lg-tnum">
                    {fmtMoney(selectedPayment.driver_share)}
                  </Text>
                </HStack>
                <HStack vAlign="center">
                  <Text size="sm" type="supporting">Platform Net Margin</Text>
                  <StackItem size="fill" />
                  <Text size="sm" weight="medium" className="lg-tnum">
                    {fmtMoney(selectedPayment.platform_commission)}
                  </Text>
                </HStack>
              </VStack>
            </div>

            {selectedPayment.razorpay_payment_id && (
              <DetailRow icon={I.IShield} label="Razorpay Payment ID">
                <Text type="code">{selectedPayment.razorpay_payment_id}</Text>
              </DetailRow>
            )}
            {selectedPayment.razorpay_order_id && (
              <DetailRow icon={I.IShield} label="Razorpay Order ID">
                <Text type="code">{selectedPayment.razorpay_order_id}</Text>
              </DetailRow>
            )}
          </VStack>
        )}
      </DetailDrawer>
    </VStack>
  );
}
