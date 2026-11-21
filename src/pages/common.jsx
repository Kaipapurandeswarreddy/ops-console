import React, { useState, useMemo, useEffect } from 'react';
import { Dialog, DialogHeader } from '@astryxdesign/core/Dialog';
import { api } from '../api.js';
import { HStack } from '@astryxdesign/core/HStack';
import { VStack } from '@astryxdesign/core/VStack';
import { StackItem } from '@astryxdesign/core/Stack';
import { Button } from '@astryxdesign/core/Button';
import { Text } from '@astryxdesign/core/Text';
import { Badge } from '@astryxdesign/core/Badge';
import { Selector } from '@astryxdesign/core/Selector';
import { GlassCard, DataTable, DetailDrawer, SearchField, useSortFilter, PageHeader, sound } from '../ui.jsx';

export function DocumentLink({ label, path }) {
  const [open, setOpen] = useState(false);
  const [url, setUrl] = useState('');
  const [error, setError] = useState('');
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    if (!open || !path) return;
    const controller = new AbortController();
    let objectUrl;
    setUrl('');
    setError('');
    api(`/api/v2/media/view?path=${encodeURIComponent(path)}`, { method: 'GET', responseType: 'blob', signal: controller.signal })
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
    ? { ...c, render: (r) => <Button label="View" size="sm" variant="ghost" onClick={() => { sound.play('open'); setDrawerId(r[idKey]); }} /> }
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