import React, { useState, useMemo, useCallback, useRef, useLayoutEffect, useEffect } from 'react';
import { Card } from '@astryxdesign/core/Card';
import { Badge } from '@astryxdesign/core/Badge';
import { Button } from '@astryxdesign/core/Button';
import { IconButton } from '@astryxdesign/core/IconButton';
import { Table, proportional, pixel } from '@astryxdesign/core/Table';
import { CheckboxInput } from '@astryxdesign/core/CheckboxInput';
import { TextInput } from '@astryxdesign/core/TextInput';
import { Drawer, DrawerHeader } from '@astryxdesign/core/Drawer';
import { HStack } from '@astryxdesign/core/HStack';
import { VStack } from '@astryxdesign/core/VStack';
import { StackItem } from '@astryxdesign/core/Stack';
import { Heading } from '@astryxdesign/core/Heading';
import { Text } from '@astryxdesign/core/Text';
import { SegmentedControl, SegmentedControlItem } from '@astryxdesign/core/SegmentedControl';
import { useToast } from '@astryxdesign/core/Toast';
import { Avatar } from '@astryxdesign/core/Avatar';
import { STATUS_META } from './data.js';
import { Sparkline } from './charts.jsx';
import * as I from './icons.jsx';

/* ---------------- Sound engine — iOS-style haptic audio ----------------
   Modelled on UIKit's haptic feedback patterns:
   • tap       → light impact: crisp click with harmonic overtone
   • toggle    → selection changed: two-tone ascending chime
   • success   → notification success: rising major third chord
   • error     → notification error: descending minor buzz
   • open      → sheet/modal present: airy rising sweep
   • close     → sheet/modal dismiss: soft descending settle
   • delete    → destructive: heavy impact thud
   • notify    → alert: bright two-note ping
   Each sound uses 2-3 layered oscillators for richness, kept very short
   (<200ms) and quiet (gain ≤ 0.04) so they feel tactile, not musical. */
class SoundEngine {
  constructor() { this.enabled = true; this.ctx = null; }
  setEnabled(v) { this.enabled = v; }
  ensure() {
    if (!this.ctx) { try { this.ctx = new (window.AudioContext || window.webkitAudioContext)(); } catch (e) { this.ctx = null; } }
    if (this.ctx && this.ctx.state === 'suspended') this.ctx.resume();
  }
  /* Core tone with natural ADSR envelope */
  tone(freq, dur, type = 'sine', gain = 0.04, delay = 0, slideTo = null) {
    const ctx = this.ctx; if (!ctx) return;
    const t0 = ctx.currentTime + delay;
    const osc = ctx.createOscillator(); const g = ctx.createGain();
    osc.type = type; osc.frequency.setValueAtTime(freq, t0);
    if (slideTo) osc.frequency.exponentialRampToValueAtTime(slideTo, t0 + dur);
    /* Snappy attack (3ms), gentle decay */
    g.gain.setValueAtTime(0.0001, t0);
    g.gain.linearRampToValueAtTime(gain, t0 + 0.003);
    g.gain.setValueAtTime(gain, t0 + dur * 0.4);
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    osc.connect(g); g.connect(ctx.destination);
    osc.start(t0); osc.stop(t0 + dur + 0.02);
  }
  play(name) {
    if (!this.enabled) return; this.ensure(); if (!this.ctx) return;
    switch (name) {
      /* Light impact — crisp click + soft harmonic at 2× */
      case 'tap':
        this.tone(680, 0.04, 'triangle', 0.03);
        this.tone(1360, 0.025, 'sine', 0.012, 0.002);
        break;
      /* Selection change — ascending two-tone chime */
      case 'toggle':
        this.tone(784, 0.06, 'sine', 0.03);
        this.tone(1047, 0.08, 'sine', 0.025, 0.04);
        break;
      /* Success — bright rising major third with shimmer */
      case 'success':
        this.tone(523, 0.12, 'sine', 0.04);
        this.tone(659, 0.14, 'sine', 0.035, 0.06);
        this.tone(784, 0.16, 'sine', 0.03, 0.12);
        break;
      /* Error — low descending buzz, heavy impact feel */
      case 'error':
        this.tone(220, 0.18, 'sawtooth', 0.025, 0, 160);
        this.tone(165, 0.12, 'square', 0.015, 0.04);
        break;
      /* Sheet open — airy rising sweep with harmonic tail */
      case 'open':
        this.tone(440, 0.16, 'sine', 0.03, 0, 880);
        this.tone(660, 0.12, 'triangle', 0.015, 0.04, 1100);
        break;
      /* Sheet close — soft descending settle */
      case 'close':
        this.tone(780, 0.14, 'sine', 0.025, 0, 390);
        this.tone(520, 0.10, 'triangle', 0.012, 0.03, 280);
        break;
      /* Destructive — heavy thud */
      case 'delete':
        this.tone(260, 0.18, 'triangle', 0.035, 0, 120);
        this.tone(130, 0.14, 'square', 0.015, 0.02);
        break;
      /* Alert ping — bright crystalline two-note */
      case 'notify':
        this.tone(1047, 0.08, 'sine', 0.03);
        this.tone(1319, 0.12, 'sine', 0.025, 0.06);
        this.tone(1568, 0.06, 'sine', 0.01, 0.14);
        break;
      default: break;
    }
  }
}
export const sound = new SoundEngine();

/* ── useHaptic: iOS-style haptic feedback on pointer-down ──
   Apple's #1 rule: respond instantly. This hook fires haptic feedback
   on pointerdown (not click), calls navigator.vibrate when available,
   and returns event handlers to spread onto any interactive element.
   Usage: <button {...haptic('tap')} onClick={...} />  */
export function useHaptic(soundName = 'tap') {
  const handler = useCallback((e) => {
    sound.play(soundName);
    // Native haptic if available (Android Chrome)
    if (navigator.vibrate) {
      const pattern = soundName === 'error' || soundName === 'delete'
        ? [12, 40, 8]   // heavy impact
        : soundName === 'success'
        ? [6, 30, 6]     // success pattern
        : [4];           // light tap
      navigator.vibrate(pattern);
    }
  }, [soundName]);
  return { onPointerDown: handler };
}

/* ---------------- Background ---------------- */
/* One fixed composite surface: blurred depth field inside, crisp grain and
   vignette above it. Keeping the stack in a single layer means scrolling
   blends one cached texture per frame instead of three full-screen layers. */
export function Aurora() {
  return (
    <div className="lg-aurora">
      <div className="lg-aurora-blur">
        <div className="lg-orb lg-orb-1" /><div className="lg-orb lg-orb-2" /><div className="lg-orb lg-orb-3" /><div className="lg-orb lg-orb-4" />
      </div>
      <div className="lg-grain" /><div className="lg-vignette" />
    </div>
  );
}

/* ---------------- Surfaces ---------------- */
export function GlassCard({ children, className = '', thick = false, padding, ...rest }) {
  return <Card className={`${thick ? 'lg-glass-thick' : 'lg-glass'} ${className}`} padding={padding} {...rest}>{children}</Card>;
}

export function Panel({ title, subtitle, action, children, className = '', pad = 4 }) {
  return (
    <GlassCard className={className} padding={0}>
      {(title || action) && (
        <HStack gap={3} vAlign="center" padding={4} style={{ borderBottom: '1px solid var(--color-border)' }}>
          <StackItem size="fill">
            <VStack gap={0.5}>
              {title && <Heading level={4}>{title}</Heading>}
              {subtitle && <Text type="supporting" size="sm">{subtitle}</Text>}
            </VStack>
          </StackItem>
          {action}
        </HStack>
      )}
      <div style={{ padding: pad === 0 ? 0 : undefined }} className={pad === 0 ? '' : 'lg-panel-body'}>{children}</div>
    </GlassCard>
  );
}

/* ---------------- KPI ---------------- */
/* Tweens the numeric part of a formatted KPI string (₹1,24,500 / 94.2% / 7.4m)
   from zero on mount, preserving prefix, grouping and suffix. Honors the
   appearance motion scale and prefers-reduced-motion by showing the final
   value immediately. */
function useCountUp(text, duration = 900) {
  const ref = useRef(null);
  const [display, setDisplay] = useState(text);
  useLayoutEffect(() => {
    const el = ref.current;
    const m = String(text).match(/^([^\d]*)([\d,]+(?:\.\d+)?)(.*)$/s);
    if (!m || !el) { setDisplay(text); return; }
    const scale = parseFloat(getComputedStyle(el).getPropertyValue('--lg-motion')) || 1;
    if (scale < 0.05 || window.matchMedia('(prefers-reduced-motion: reduce)').matches) { setDisplay(text); return; }
    const [, prefix, numStr, suffix] = m;
    const target = parseFloat(numStr.replace(/,/g, ''));
    if (!Number.isFinite(target) || target === 0) { setDisplay(text); return; }
    const decimals = (numStr.split('.')[1] || '').length;
    const grouped = numStr.includes(',');
    const fmt = (v) => prefix + (grouped
      ? v.toLocaleString('en-IN', { minimumFractionDigits: decimals, maximumFractionDigits: decimals })
      : v.toFixed(decimals)) + suffix;
    setDisplay(fmt(0));
    const t0 = performance.now();
    const dur = duration * scale;
    let raf;
    const tick = (t) => {
      const p = Math.min((t - t0) / dur, 1);
      const e = 1 - Math.pow(1 - p, 3);
      setDisplay(p >= 1 ? text : fmt(target * e));
      if (p < 1) raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [text, duration]);
  return [display, ref];
}

export function KpiCard({ label, value, delta, deltaLabel, spark, color, icon: IconCmp, delay = 1 }) {
  const up = delta >= 0;
  const [shown, valueRef] = useCountUp(value);
  const haptic = useHaptic('tap');

  return (
    <GlassCard className={`lg-rise lg-rise-${delay} lg-press`} padding={4} {...haptic}>
      <VStack gap={2}>
        <HStack gap={2} vAlign="center">
          <StackItem size="fill"><Text type="supporting" size="sm">{label}</Text></StackItem>
          {IconCmp && <span style={{ color, display: 'inline-flex', opacity: 0.9 }}><IconCmp size={18} /></span>}
        </HStack>
        <HStack gap={2} vAlign="end" hAlign="between">
          <span ref={valueRef} className="lg-kpi-value lg-tnum" style={{ color: 'var(--color-text-primary)' }}>{shown}</span>
          {spark && <Sparkline data={spark} color={color} width={92} height={34} />}
        </HStack>
        {delta != null && (
          <HStack gap={1} vAlign="center">
            <span style={{ color: up ? 'var(--color-success)' : 'var(--color-error)', display: 'inline-flex' }}>{up ? <I.ITrendUp size={14} /> : <I.ITrendDown size={14} />}</span>
            <Text size="sm" weight="semibold" style={{ color: up ? 'var(--color-success)' : 'var(--color-error)' }}>{up ? '+' : ''}{delta}%</Text>
            <Text type="supporting" size="sm">{deltaLabel || 'vs last week'}</Text>
          </HStack>
        )}
      </VStack>
    </GlassCard>
  );
}

/* ---------------- Badges ---------------- */
export function StatusBadge({ status }) {
  const m = STATUS_META[status] || { label: status, variant: 'neutral' };
  return <Badge label={m.label} variant={m.variant} />;
}
export function TypeBadge({ type }) {
  if (!type) return <Text type="supporting" size="sm">—</Text>;
  const upper = String(type).toUpperCase();
  const v = upper.includes('ICU') ? 'purple' : upper.includes('ALS') ? 'orange' : 'teal';
  return <Badge label={type} variant={v} />;
}
export function PriorityBadge({ priority }) {
  const v = priority === 'critical' ? 'error' : priority === 'urgent' ? 'warning' : 'neutral';
  return <Badge label={priority} variant={v} />;
}
export function RiskBadge({ risk }) {
  const v = risk === 'high' ? 'error' : risk === 'medium' ? 'warning' : 'success';
  return <Badge label={`${risk} risk`} variant={v} />;
}
export function ReadyBadge({ ready }) {
  return <Badge label={ready ? 'Live endpoint' : 'Needs endpoint'} variant={ready ? 'success' : 'warning'} />;
}

/* ---------------- Page header ---------------- */
export function PageHeader({ eyebrow, title, subtitle, actions, endpoint, ready }) {
  return (
    <VStack gap={2} className="lg-rise">
      <HStack gap={3} vAlign="start" wrap="wrap">
        <StackItem size="fill">
          <VStack gap={1}>
            {eyebrow && <span className="lg-eyebrow">{eyebrow}</span>}
            <Heading level={2} weight="bold">{title}</Heading>
            {subtitle && <Text type="supporting">{subtitle}</Text>}
          </VStack>
        </StackItem>
        {actions && <HStack gap={2} vAlign="center" wrap="wrap">{actions}</HStack>}
      </HStack>
      {endpoint && (
        <HStack gap={2} vAlign="center" wrap="wrap">
          <code className="lg-mono" style={{ fontSize: 12, color: 'var(--color-text-secondary)', background: 'var(--color-background-muted)', padding: '3px 9px', borderRadius: 8, border: '1px solid var(--color-border)' }}>{endpoint}</code>
          {ready != null && <ReadyBadge ready={ready} />}
        </HStack>
      )}
    </VStack>
  );
}

/* ---------------- Search ---------------- */
export function SearchField({ value, onChange, placeholder = 'Search…', width = 260 }) {
  return <TextInput label="Search" isLabelHidden value={value} onChange={onChange} placeholder={placeholder} type="search" size="md" width={width} />;
}

/* ---------------- Segmented ---------------- */
export function Segmented({ value, onChange, options, label, size = 'sm' }) {
  return (
    <SegmentedControl value={value} onChange={onChange} label={label} size={size}>
      {options.map((o) => <SegmentedControlItem key={o.value} value={o.value} label={o.label} icon={o.icon} />)}
    </SegmentedControl>
  );
}

/* ---------------- Data table ---------------- */
export function DataTable({ columns, data, idKey = 'id', selectable, selected, onToggle, onToggleAll, sort, onSort, density = 'balanced', empty = 'No records match your filters.' }) {
  const cols = useMemo(() => {
    const out = [];
    if (selectable) {
      const all = data.length > 0 && data.every((r) => selected?.has(r[idKey]));
      const some = data.some((r) => selected?.has(r[idKey]));
      out.push({
        key: '__sel', width: pixel(46), align: 'center',
        header: <CheckboxInput label="Select all" isLabelHidden value={all ? true : some ? 'indeterminate' : false} onChange={() => onToggleAll?.()} />,
        renderCell: (r) => <CheckboxInput label={`Select ${r[idKey]}`} isLabelHidden value={!!selected?.has(r[idKey])} onChange={() => onToggle?.(r[idKey])} />,
      });
    }
    for (const c of columns) {
      out.push({
        key: c.key, align: c.align, width: c.width ?? proportional(1, { minWidth: 160 }),
        header: c.sortable ? (
          <button type="button" className="lg-sort-btn" onClick={() => { sound.play('tap'); onSort?.(c.key); }}
            style={{ display: 'flex', width: '100%', justifyContent: c.align === 'end' ? 'flex-end' : c.align === 'center' ? 'center' : 'flex-start', alignItems: 'center', gap: 5, background: 'none', border: 0, cursor: 'pointer', font: 'inherit', fontWeight: 600, color: sort?.key === c.key ? 'var(--color-text-accent)' : 'var(--color-text-secondary)', padding: 0 }}>
            {c.header}
            <span style={{ display: 'inline-flex', opacity: sort?.key === c.key ? 1 : 0.4 }}>
              {sort?.key === c.key ? (sort.dir === 'asc' ? <I.IChevronDown size={13} /> : <I.IChevronDown size={13} style={{ transform: 'rotate(180deg)' }} />) : <I.ISort size={13} />}
            </span>
          </button>
        ) : c.header,
        renderCell: c.render ? (r) => c.render(r) : undefined,
      });
    }
    return out;
  }, [columns, data, selectable, selected, sort, idKey, onToggle, onToggleAll, onSort]);

  if (!data.length) {
    return <div style={{ padding: 40, textAlign: 'center' }}><Text type="supporting">{empty}</Text></div>;
  }
  return <Table data={data} columns={cols} idKey={idKey} hasHover density={density} dividers="rows" textOverflow="truncate" />;
}

/* ---------------- Detail drawer ---------------- */
export function DetailDrawer({ open, onClose, title, subtitle, children, footer, width = 420 }) {
  return (
    <Drawer isOpen={open} onOpenChange={(v) => { if (!v) { sound.play('close'); onClose(); } }} label={title} width={width} side="end" purpose="info">
      <VStack gap={0} style={{ height: '100%' }}>
        <DrawerHeader title={title} subtitle={subtitle} onOpenChange={(v) => { if (!v) { sound.play('close'); onClose(); } }} />
        <div className="lg-scroll" style={{ flex: 1, overflowY: 'auto', padding: 20 }}>{children}</div>
        {footer && <div style={{ padding: 16, borderTop: '1px solid var(--color-border)' }}>{footer}</div>}
      </VStack>
    </Drawer>
  );
}

export function DetailRow({ icon: IconCmp, label, children, color }) {
  return (
    <HStack gap={3} vAlign="start" padding={2} style={{ borderBottom: '1px solid var(--color-border)' }}>
      <span style={{ display: 'inline-flex', color: color || 'var(--color-text-accent)', marginTop: 2, flexShrink: 0 }}>{IconCmp && <IconCmp size={17} />}</span>
      <VStack gap={0.5} style={{ minWidth: 0, flex: 1 }}>
        <span className="lg-eyebrow" style={{ fontSize: 10.5 }}>{label}</span>
        <div style={{ fontSize: 14, color: 'var(--color-text-primary)', wordBreak: 'break-word' }}>{children}</div>
      </VStack>
    </HStack>
  );
}

/* ---------------- Misc ---------------- */
export function InitialsAvatar({ name, size = 'md', status }) {
  return <Avatar name={name} size={size} shape="rounded" status={status} />;
}

export function EmptyState({ icon: IconCmp = I.IGrid, title, subtitle, action }) {
  return (
    <VStack gap={3} hAlign="center" padding={8} style={{ textAlign: 'center' }}>
      <span style={{ display: 'inline-flex', padding: 16, borderRadius: 20, background: 'var(--color-background-muted)', color: 'var(--color-text-secondary)' }}><IconCmp size={30} /></span>
      <VStack gap={1} hAlign="center">
        <Heading level={4}>{title}</Heading>
        {subtitle && <Text type="supporting" style={{ maxWidth: 360 }}>{subtitle}</Text>}
      </VStack>
      {action}
    </VStack>
  );
}

export function StatTile({ label, value, sub, color }) {
  return (
    <VStack gap={0.5} padding={3} className="lg-glass" style={{ borderRadius: 'var(--radius-element)', flex: 1, minWidth: 120 }}>
      <Text type="supporting" size="sm">{label}</Text>
      <span className="lg-tnum" style={{ fontSize: 22, fontWeight: 700, color: color || 'var(--color-text-primary)', letterSpacing: '-0.02em' }}>{value}</span>
      {sub && <Text type="supporting" size="sm">{sub}</Text>}
    </VStack>
  );
}

/* ---------------- Undo toast ---------------- */
export function useUndoToast() {
  const showToast = useToast();
  return useCallback((message, onUndo, type = 'info') => {
    let dismiss;
    dismiss = showToast({
      body: message, type, isAutoHide: true, autoHideDuration: 6500,
      endContent: onUndo ? (
        <Button label="Undo" size="sm" variant="ghost" onClick={() => { sound.play('tap'); onUndo(); dismiss?.(); }} />
      ) : undefined,
    });
    return dismiss;
  }, [showToast]);
}

export function useSortFilter(initialSort = null) {
  const [sort, setSort] = useState(initialSort);
  const [query, setQuery] = useState('');
  const onSort = useCallback((key) => {
    setSort((s) => (s?.key === key ? { key, dir: s.dir === 'asc' ? 'desc' : 'asc' } : { key, dir: 'asc' }));
  }, []);
  const apply = useCallback((rows, searchKeys) => {
    let out = rows;
    if (query.trim()) {
      const q = query.trim().toLowerCase();
      out = out.filter((r) => searchKeys.some((k) => String(k.split('.').reduce((v, part) => v?.[part], r) ?? '').toLowerCase().includes(q)));
    }
    if (sort) {
      const { key, dir } = sort;
      out = [...out].sort((a, b) => {
        const av = key.split('.').reduce((v, part) => v?.[part], a);
        const bv = key.split('.').reduce((v, part) => v?.[part], b);
        if (typeof av === 'number' && typeof bv === 'number') return dir === 'asc' ? av - bv : bv - av;
        return dir === 'asc' ? String(av).localeCompare(String(bv)) : String(bv).localeCompare(String(av));
      });
    }
    return out;
  }, [query, sort]);
  return { sort, onSort, query, setQuery, apply };
}

export const fmtMoney = (n) => '₹' + Number(n).toLocaleString('en-IN');
// Plain decimals only: Number() would also accept '0x10', '1e3' and '' (as 0).
export const parseDecimal = (text) => /^-?\d+(\.\d+)?$/.test(String(text).trim()) ? Number(String(text).trim()) : NaN;
export const fmtTime = (iso) => {
  const d = new Date(iso); const diff = (Date.now() - d.getTime()) / 60000;
  if (diff < 1) return 'just now';
  if (diff < 60) return `${Math.round(diff)}m ago`;
  if (diff < 1440) return `${Math.round(diff / 60)}h ago`;
  return `${Math.round(diff / 1440)}d ago`;
};
export const fmtDate = (iso) => new Date(iso).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' });