import React, { useState, useMemo, useEffect, useCallback } from 'react';
import { Dialog, DialogHeader } from '@astryxdesign/core/Dialog';
import { api } from '../api.js';
import { getCatalog, setCatalog } from '../cache/db.js';
import { HStack } from '@astryxdesign/core/HStack';
import { VStack } from '@astryxdesign/core/VStack';
import { StackItem } from '@astryxdesign/core/Stack';
import { Button } from '@astryxdesign/core/Button';
import { IconButton } from '@astryxdesign/core/IconButton';
import { Text } from '@astryxdesign/core/Text';
import { Badge } from '@astryxdesign/core/Badge';
import { Selector } from '@astryxdesign/core/Selector';
import { GlassCard, DataTable, DetailDrawer, SearchField, useSortFilter, PageHeader, sound } from '../ui.jsx';
import * as I from '../icons.jsx';

/** Debounces rapid value changes (e.g., search inputs) before querying backend endpoints. */
export function useDebouncedValue(value, delayMs = 350) {
  const [debounced, setDebounced] = useState(value);
  useEffect(() => {
    const timer = window.setTimeout(() => setDebounced(value), delayMs);
    return () => window.clearTimeout(timer);
  }, [value, delayMs]);
  return debounced;
}

/** Fetches ambulance types using the IndexedDB catalog cache and version check. */
export async function loadAmbulanceTypesCatalog(force = false) {
  const [cached, ver] = await Promise.all([
    force ? null : getCatalog('ambulance_types', 15 * 60 * 1000),
    api('/api/v2/shared/updates/ambulance_types/check').catch(() => ''),
  ]);
  const verStr = String(ver ?? '');
  if (cached?.fresh && (!verStr || cached.version === verStr)) {
    return Array.isArray(cached.data) ? cached.data : [];
  }
  const list = await api('/api/v2/admin/ambulance_types', { method: 'GET' });
  const normalized = Array.isArray(list) ? list : [];
  await setCatalog('ambulance_types', normalized, verStr);
  return normalized;
}

/** Loads the ambulance type catalog (cached in IndexedDB with version check) and exposes ID -> name lookup helpers. */
export function useAmbulanceTypes() {
  const [types, setTypes] = useState([]);

  useEffect(() => {
    let active = true;
    loadAmbulanceTypesCatalog(false)
      .then((normalized) => {
        if (active) setTypes(normalized);
      })
      .catch(() => {
        // Callers fall back to the raw value if the catalog cannot be reached.
      });
    return () => { active = false; };
  }, []);

  const typeById = useMemo(
    () => Object.fromEntries(types.map((t) => {
      const label = typeof t.name === 'string'
        ? t.name
        : (t.name?.en || Object.values(t.name || {})[0] || t._id);
      return [t._id, label || t._id];
    })),
    [types],
  );
  const typeName = useCallback(
    (id) => (id ? (typeById[id] || id) : ''),
    [typeById],
  );

  return { types, typeById, typeName };
}

export function resolveMediaSource(rawPath) {
  const raw = String(rawPath || '').trim();
  if (!raw) return null;
  if (raw.startsWith('data:image/')) return { directUrl: raw };

  let objectPath = raw;
  const viewIdx = raw.indexOf('api/v2/media/view');
  if (viewIdx !== -1) {
    const qIdx = raw.indexOf('?', viewIdx);
    if (qIdx !== -1) {
      const inner = new URLSearchParams(raw.slice(qIdx + 1)).get('path');
      if (inner) objectPath = inner;
    }
  } else if (raw.includes('storage.googleapis.com/')) {
    const afterHost = raw.split('storage.googleapis.com/')[1] || '';
    const slashIdx = afterHost.indexOf('/');
    if (slashIdx !== -1) objectPath = afterHost.slice(slashIdx + 1);
  }
  objectPath = objectPath.replace(/^\/+/, '');

  if (!objectPath.includes('/') && !objectPath.includes('\\') && !objectPath.startsWith('http')) {
    return { directUrl: `data:image/jpeg;base64,${objectPath.replace(/\s+/g, '')}` };
  }
  return { endpoint: `/api/v2/media/view?path=${encodeURIComponent(objectPath)}` };
}

export function DocumentLink({ label, path }) {
  const [open, setOpen] = useState(false);
  const [url, setUrl] = useState('');
  const [error, setError] = useState('');
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    if (!open || !path) return;
    const resolved = resolveMediaSource(path);
    if (!resolved) return;
    if (resolved.directUrl) {
      setError('');
      setUrl(resolved.directUrl);
      return;
    }
    const controller = new AbortController();
    let objectUrl;
    setUrl('');
    setError('');
    api(resolved.endpoint, { method: 'GET', responseType: 'blob', signal: controller.signal })
      .then((blob) => {
        if (controller.signal.aborted) return;
        if (!['image/jpeg', 'image/png', 'image/webp', 'image/gif'].includes(blob.type)) throw new Error('This document is not a supported image.');
        objectUrl = URL.createObjectURL(blob);
        setUrl(objectUrl);
      })
      .catch((e) => { if (!controller.signal.aborted) setError(e.message || 'Document could not be loaded'); });
    return () => { controller.abort(); if (objectUrl) URL.revokeObjectURL(objectUrl); };
  }, [open, path, attempt]);
  if (!path) return null;
  return <>
    <Button label={label} size="sm" variant="secondary" onClick={() => setOpen(true)} />
    <Dialog isOpen={open} onOpenChange={setOpen} width={600} purpose="info">
      <VStack gap={3}>
        <DialogHeader title={label} onOpenChange={setOpen} />
        {error ? <><Text style={{ color: 'var(--color-error)' }}>{error}</Text><Button label="Retry document" onClick={() => setAttempt((n) => n + 1)} /></>
          : url ? <img src={url} alt={label} style={{ width: '100%', maxHeight: '65vh', objectFit: 'contain' }} />
            : <Text type="supporting">Loading document…</Text>}
      </VStack>
    </Dialog>
  </>;
}

export function RecordTablePage({
  eyebrow, title, subtitle, endpoint, ready, data, columns, searchKeys,
  filters = [], drawerTitle, drawerSubtitle, renderDrawer, drawerFooter,
  headerActions, idKey = 'id', selectable = false, bulkActions, initialSort,
}) {
  const { sort, onSort, query, setQuery, apply } = useSortFilter(initialSort || null);
  const [fv, setFv] = useState({});
  const [selected, setSelected] = useState(new Set());
  const [drawerId, setDrawerId] = useState(null);
  const drawer = data.find((row) => row[idKey] === drawerId) || null;

  const filtered = useMemo(() => {
    let rows = data;
    for (const f of filters) {
      const v = fv[f.key] ?? 'all';
      if (v !== 'all') rows = rows.filter((r) => String(r[f.field]) === v);
    }
    return apply(rows, searchKeys);
  }, [data, fv, filters, apply, searchKeys]);

  const toggle = (id) => setSelected((s) => { const n = new Set(s); n.has(id) ? n.delete(id) : n.add(id); return n; });
  const toggleAll = () => setSelected((s) => (filtered.every((r) => s.has(r[idKey])) ? new Set() : new Set(filtered.map((r) => r[idKey]))));

  const cols = columns.map((c) => c.key === '__open'
    ? { ...c, render: (r) => <IconButton label="View details" icon={<I.IEye size={16} />} size="sm" variant="ghost" onClick={() => { sound.play('open'); setDrawerId(r[idKey]); }} /> }
    : c);

  return (
    <VStack gap={4}>
      <PageHeader eyebrow={eyebrow} title={title} subtitle={subtitle} endpoint={endpoint} ready={ready} actions={headerActions} />

      <GlassCard padding={3} className="lg-rise lg-rise-1">
        <HStack gap={3} vAlign="center" wrap="wrap">
          <SearchField value={query} onChange={setQuery} placeholder={`Search ${title.toLowerCase()}…`} width={260} />
          {filters.map((f) => (
            <Selector key={f.key} label={f.label} size="sm" value={fv[f.key] ?? 'all'}
              options={[{ value: 'all', label: f.allLabel || `All ${f.label.toLowerCase()}` }, ...f.options]}
              onChange={(v) => { setFv((s) => ({ ...s, [f.key]: v })); sound.play('tap'); }} />
          ))}
          <StackItem size="fill" />
          <Text type="supporting" size="sm" className="lg-tnum">{filtered.length} of {data.length}</Text>
        </HStack>
      </GlassCard>

      {selectable && selected.size > 0 && bulkActions && (
        <GlassCard thick padding={3} className="lg-rise">
          <HStack gap={3} vAlign="center" wrap="wrap">
            <Badge label={`${selected.size} selected`} variant="info" />
            <StackItem size="fill" />
            {bulkActions([...selected], () => setSelected(new Set()))}
            <Button label="Clear" size="sm" variant="ghost" onClick={() => setSelected(new Set())} />
          </HStack>
        </GlassCard>
      )}

      <GlassCard padding={0} className="lg-rise lg-rise-2">
        <DataTable columns={cols} data={filtered} idKey={idKey} selectable={selectable} selected={selected}
          onToggle={toggle} onToggleAll={toggleAll} sort={sort} onSort={onSort} />
      </GlassCard>

      <DetailDrawer open={!!drawer} onClose={() => setDrawerId(null)} width={440}
        title={drawer ? drawerTitle(drawer) : ''} subtitle={drawer && drawerSubtitle ? drawerSubtitle(drawer) : ''}
        footer={drawer && drawerFooter ? drawerFooter(drawer, () => setDrawerId(null)) : null}>
        {drawer && renderDrawer(drawer)}
      </DetailDrawer>
    </VStack>
  );
}