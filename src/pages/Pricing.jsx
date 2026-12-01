import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Badge } from '@astryxdesign/core/Badge';
import { Button } from '@astryxdesign/core/Button';
import { Dialog, DialogHeader } from '@astryxdesign/core/Dialog';
import { HStack } from '@astryxdesign/core/HStack';
import { StackItem } from '@astryxdesign/core/Stack';
import { Switch } from '@astryxdesign/core/Switch';
import { Text } from '@astryxdesign/core/Text';
import { TextInput } from '@astryxdesign/core/TextInput';
import { useToast } from '@astryxdesign/core/Toast';
import { VStack } from '@astryxdesign/core/VStack';
import { pixel } from '@astryxdesign/core/Table';
import { api } from '../api.js';
import { getCatalog, setCatalog, invalidateCatalog } from '../cache/db.js';
import { RecordTablePage } from './common.jsx';
import { DetailRow, GlassCard, PageHeader, fmtDate, fmtMoney, parseDecimal, sound } from '../ui.jsx';
import * as I from '../icons.jsx';

const shortId = (id) => (id || '').slice(0, 8).toUpperCase();

function useToastMessage() {
  const showToast = useToast();
  return useCallback((body, type = 'info') => {
    showToast({ body, type, isAutoHide: true, autoHideDuration: 5000 });
  }, [showToast]);
}

function PriceDialog({ region, type, entry, busy, onClose, onSave }) {
  const initial = entry?.price || type;
  const [baseFare, setBaseFare] = useState('');
  const [driverShare, setDriverShare] = useState('');
  const [listingThreshold, setListingThreshold] = useState('');
  const [helperIncluded, setHelperIncluded] = useState(false);
  const [otpRequired, setOtpRequired] = useState(false);
  const [tiers, setTiers] = useState([{ threshold: '', cost: '' }]);
  const [validation, setValidation] = useState('');

  useEffect(() => {
    setBaseFare(String(initial?.base_fare ?? ''));
    setDriverShare(String(initial?.driver_share ?? ''));
    setListingThreshold(String(initial?.listing_threshold ?? ''));
    setHelperIncluded(!!initial?.helper_included);
    setOtpRequired(!!initial?.otp_required);
    setTiers(Array.isArray(initial?.pricing_tier) && initial.pricing_tier.length
      ? initial.pricing_tier.map((tier) => ({ threshold: String(tier.threshold_distance ?? ''), cost: String(tier.cost_per_km ?? '') }))
      : [{ threshold: '', cost: '' }]);
    setValidation('');
  }, [initial, region._id, type._id]);

  const setTier = (index, key, value) => {
    setTiers((current) => current.map((tier, i) => (i === index ? { ...tier, [key]: value } : tier)));
  };

  const submit = () => {
    if (busy) return;
    const values = {
      base_fare: parseDecimal(baseFare),
      driver_share: parseDecimal(driverShare),
      listing_threshold: parseDecimal(listingThreshold),
    };
    if (Object.values(values).some((value) => !Number.isFinite(value) || value < 0) || values.driver_share > 100) {
      setValidation('Enter nonnegative values and a driver share between 0 and 100%.');
      return;
    }
    const pricingTier = tiers
      .map((tier) => ({ threshold_distance: parseDecimal(tier.threshold), cost_per_km: parseDecimal(tier.cost) }))
      .sort((a, b) => a.threshold_distance - b.threshold_distance);
    if (tiers.some((tier) => !tier.threshold.trim() || !tier.cost.trim()) || pricingTier.some((tier, index) => !Number.isFinite(tier.threshold_distance) || tier.threshold_distance <= 0 || !Number.isFinite(tier.cost_per_km) || tier.cost_per_km < 0 || (index > 0 && tier.threshold_distance === pricingTier[index - 1].threshold_distance))) {
      setValidation('Every tier needs a unique positive upper distance and a nonnegative rate.');
      return;
    }
    setValidation('');
    onSave({
      region_id: region._id,
      amb_type_id: type._id,
      ...values,
      pricing_tier: pricingTier,
      helper_included: helperIncluded,
      otp_required: otpRequired,
    });
  };

  return (
    <Dialog isOpen onOpenChange={(open) => { if (!open && !busy) onClose(); }} width={500} purpose="form">
      <VStack gap={4}>
        <DialogHeader title={`${type.name} · ${region.name}`} subtitle={entry?.mode === 'direct' ? 'Update this region override.' : `Create an override from the current ${entry?.mode || 'global'} fare.`} onOpenChange={(open) => { if (!open && !busy) onClose(); }} />
        <div className="lg-scroll" style={{ padding: '0 4px 4px', display: 'grid', gap: 14, maxHeight: '60vh', overflowY: 'auto' }}>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit,minmax(130px,1fr))', gap: 10 }}>
            <TextInput label="Base fare (₹)" value={baseFare} onChange={setBaseFare} isRequired />
            <TextInput label="Driver share (%)" value={driverShare} onChange={setDriverShare} isRequired />
            <TextInput label="Listing threshold" value={listingThreshold} onChange={setListingThreshold} isRequired />
          </div>
          <HStack gap={3} vAlign="center" wrap="wrap">
            <Switch label="Helper included" value={helperIncluded} onChange={setHelperIncluded} />
            <Switch label="OTP required" value={otpRequired} onChange={setOtpRequired} />
          </HStack>
          <VStack gap={2}>
            <Text type="supporting" size="sm">Distance tiers (upper distance in km → ₹/km)</Text>
            {tiers.map((tier, index) => (
              <HStack key={index} gap={2} vAlign="center">
                <StackItem size="fill"><TextInput label={`Tier ${index + 1} threshold`} value={tier.threshold} onChange={(value) => setTier(index, 'threshold', value)} placeholder="10" /></StackItem>
                <StackItem size="fill"><TextInput label={`Tier ${index + 1} cost/km`} value={tier.cost} onChange={(value) => setTier(index, 'cost', value)} placeholder="35" /></StackItem>
                <Button label="" icon={<I.ITrash size={15} />} size="sm" variant="ghost" isDisabled={tiers.length === 1} onClick={() => setTiers((current) => current.filter((_, i) => i !== index))} />
              </HStack>
            ))}
            <Button label="Add tier" size="sm" variant="ghost" icon={<I.IPlus size={14} />} onClick={() => setTiers((current) => [...current, { threshold: '', cost: '' }])} />
          </VStack>
        </div>
        {validation && <Text role="alert" style={{ color: 'var(--color-error)' }}>{validation}</Text>}
        <HStack gap={2} hAlign="end" padding={2}>
          <Button label="Cancel" variant="ghost" isDisabled={busy} onClick={onClose} />
          <Button label={entry?.mode === 'direct' ? 'Save override' : 'Create override'} variant="primary" isDisabled={busy} onClick={submit} />
        </HStack>
      </VStack>
    </Dialog>
  );
}

function RegionPricing({ region, types, regionById }) {
  const toast = useToastMessage();
  const [prices, setPrices] = useState(null);
  const [error, setError] = useState('');
  const [editing, setEditing] = useState(null);
  const [busy, setBusy] = useState(false);

  const load = useCallback(async (signal) => {
    setError('');
    try {
      const res = await api(`/api/v2/admin/regions/prices/all?region_id=${encodeURIComponent(region._id)}`, { method: 'GET', signal });
      const raw = res?.prices || {};
      const mapped = {};
      for (const type of types) {
        const entry = raw[type._id];
        if (entry?.mode === 'inherited') {
          mapped[type._id] = { mode: 'inherited', price: entry.price, inheritedFrom: entry.inherited_from };
        } else if (entry?.price) {
          mapped[type._id] = { mode: 'direct', price: entry.price };
        } else {
          mapped[type._id] = { mode: 'global', price: type };
        }
      }
      if (!signal?.aborted) setPrices(mapped);
    } catch (requestError) {
      if (!signal?.aborted) setError(requestError.message || 'Failed to load region fares');
    }
  }, [region._id, types]);

  useEffect(() => {
    const controller = new AbortController();
    setPrices(null);
    load(controller.signal);
    return () => controller.abort();
  }, [load]);

  const save = async (payload) => {
    if (busy) return;
    setBusy(true);
    try {
      await api('/api/v2/admin/regions/prices', { body: payload });
      sound.play('success');
      toast(`${editing.type.name} override saved for ${region.name}`, 'success');
      setEditing(null);
      await load();
    } catch (requestError) {
      toast(requestError.message || 'Could not save region fare', 'error');
    } finally {
      setBusy(false);
    }
  };

  const parent = region.parent_id ? regionById.get(region.parent_id) : null;

  return (
    <VStack gap={4}>
      <VStack gap={0}>
        <DetailRow icon={I.ILocate} label="Region">{region.display_name || region.name}</DetailRow>
        <DetailRow icon={I.ILayers} label="Coverage"><span className="lg-tnum">{(region.cell_count ?? (region.cells || []).length).toLocaleString('en-IN')} H3 cells · resolution {region.cell_res}</span></DetailRow>
        <DetailRow icon={I.IGrid} label="Level"><Badge label={region.level || 'region'} variant={region.level === 'state' ? 'purple' : region.level === 'district' ? 'info' : 'neutral'} /></DetailRow>
        <DetailRow icon={I.IRoute} label="Parent">{parent?.name || 'None'}</DetailRow>
        <DetailRow icon={I.IShield} label="Source">{region.source || 'Unknown'}</DetailRow>
        <DetailRow icon={I.IClock} label="Fetched">{region.fetched_at ? fmtDate(region.fetched_at) : 'Not recorded'}</DetailRow>
      </VStack>

      <div className="lg-divider" />
      <VStack gap={1}>
        <span className="lg-eyebrow">Ambulance fare overrides</span>
        <Text type="supporting" size="sm">A direct override wins first, then the parent state, then the global ambulance-type fare.</Text>
      </VStack>

      {error && <GlassCard padding={3}><VStack gap={2}><Text style={{ color: 'var(--color-error)' }}>{error}</Text><Button label="Retry fares" size="sm" variant="secondary" onClick={() => load()} /></VStack></GlassCard>}
      {!prices && !error && <Text type="supporting">Loading fares…</Text>}
      {prices && types.map((type) => {
        const entry = prices[type._id];
        const inheritedName = entry.inheritedFrom ? regionById.get(entry.inheritedFrom)?.name : null;
        const sourceLabel = entry.mode === 'direct' ? 'Direct override' : entry.mode === 'inherited' ? `Inherited${inheritedName ? ` · ${inheritedName}` : ''}` : 'Global fare';
        const variant = entry.mode === 'direct' ? 'success' : entry.mode === 'inherited' ? 'info' : 'neutral';
        const price = entry.price;
        return (
          <GlassCard key={type._id} padding={3}>
            <VStack gap={2}>
              <HStack gap={2} vAlign="center">
                <StackItem size="fill"><Text weight="semibold">{type.name}</Text></StackItem>
                <Badge label={sourceLabel} variant={variant} />
              </HStack>
              <HStack gap={2} wrap="wrap">
                <VStack gap={0} style={{ minWidth: 92 }}><span className="lg-eyebrow">Base fare</span><Text className="lg-tnum" weight="semibold">{fmtMoney(price.base_fare)}</Text></VStack>
                <VStack gap={0} style={{ minWidth: 92 }}><span className="lg-eyebrow">Driver share</span><Text className="lg-tnum" weight="semibold">{price.driver_share}%</Text></VStack>
                <VStack gap={0} style={{ minWidth: 92 }}><span className="lg-eyebrow">Distance tiers</span><Text className="lg-tnum" weight="semibold">{(price.pricing_tier || []).length}</Text></VStack>
              </HStack>
              <Button label={entry.mode === 'direct' ? 'Edit override' : 'Create override'} size="sm" variant={entry.mode === 'direct' ? 'secondary' : 'ghost'} icon={<I.IEdit size={14} />} onClick={() => { sound.play('open'); setEditing({ type, entry }); }} />
            </VStack>
          </GlassCard>
        );
      })}

      {editing && <PriceDialog region={region} type={editing.type} entry={editing.entry} busy={busy} onClose={() => setEditing(null)} onSave={save} />}
    </VStack>
  );
}

function CreateRegionDialog({ busy, onClose, onSave }) {
  const [name, setName] = useState('');
  const [lat, setLat] = useState('');
  const [lng, setLng] = useState('');
  const [radius, setRadius] = useState('30');
  const [validation, setValidation] = useState('');

  const submit = () => {
    const latitude = parseDecimal(lat);
    const longitude = parseDecimal(lng);
    const radiusKm = parseDecimal(radius);
    if (!name.trim() || !Number.isFinite(latitude) || latitude < -90 || latitude > 90 || !Number.isFinite(longitude) || longitude < -180 || longitude > 180 || !Number.isFinite(radiusKm) || radiusKm <= 0 || radiusKm > 100) {
      setValidation('Enter a name, valid latitude/longitude, and a radius between 0 and 100 km.');
      return;
    }
    onSave({ name: name.trim(), lat: latitude, lng: longitude, radius_m: radiusKm * 1000 });
  };

  return (
    <Dialog isOpen onOpenChange={(open) => { if (!open && !busy) onClose(); }} width={460} purpose="form">
      <VStack gap={4}>
        <DialogHeader title="Add circle region" subtitle="Use this for a service zone that is not covered by the seeded state and district boundaries." onOpenChange={(open) => { if (!open && !busy) onClose(); }} />
        <div style={{ padding: '0 4px 4px', display: 'grid', gap: 14 }}>
          <TextInput label="Region name" value={name} onChange={setName} placeholder="e.g. Hyderabad Central" isRequired />
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10 }}>
            <TextInput label="Latitude" value={lat} onChange={setLat} placeholder="17.385" isRequired />
            <TextInput label="Longitude" value={lng} onChange={setLng} placeholder="78.4867" isRequired />
          </div>
          <TextInput label="Radius (km)" value={radius} onChange={setRadius} placeholder="30" isRequired />
        </div>
        {validation && <Text role="alert" style={{ color: 'var(--color-error)' }}>{validation}</Text>}
        <HStack gap={2} hAlign="end" padding={2}>
          <Button label="Cancel" variant="ghost" isDisabled={busy} onClick={onClose} />
          <Button label="Add region" variant="primary" isDisabled={busy} onClick={submit} />
        </HStack>
      </VStack>
    </Dialog>
  );
}

export default function PricingRegions() {
  const toast = useToastMessage();
  const [regions, setRegions] = useState(null);
  const [types, setTypes] = useState(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [creating, setCreating] = useState(false);
  const [deleting, setDeleting] = useState(null);

  const load = useCallback(async (force = false) => {
    setError('');
    try {
      const [cachedRegions, cachedTypes, typeVer] = await Promise.all([
        force ? null : getCatalog('pricing_regions', 10 * 60 * 1000),
        force ? null : getCatalog('ambulance_types', 15 * 60 * 1000),
        api('/api/v2/shared/updates/ambulance_types/check').catch(() => ''),
      ]);

      const regionsPromise = cachedRegions?.fresh
        ? Promise.resolve(cachedRegions.data)
        : api('/api/v2/admin/regions', { method: 'GET' }).then((regionData) => {
            const list = Array.isArray(regionData.regions) ? regionData.regions : [];
            setCatalog('pricing_regions', list);
            return list;
          });

      const verStr = String(typeVer ?? '');
      const typesValid = cachedTypes?.fresh && (!verStr || cachedTypes.version === verStr);
      const typesPromise = typesValid
        ? Promise.resolve(cachedTypes.data)
        : api('/api/v2/admin/ambulance_types', { method: 'GET' }).then((typeData) => {
            const list = Array.isArray(typeData) ? typeData : [];
            setCatalog('ambulance_types', list, verStr);
            return list;
          });

      const [nextRegions, nextTypes] = await Promise.all([regionsPromise, typesPromise]);
      setRegions(nextRegions);
      setTypes(nextTypes);
    } catch (requestError) {
      setError(requestError.message || 'Failed to load pricing regions');
    }
  }, []);

  useEffect(() => { load(false); }, [load]);

  const create = async (payload) => {
    if (busy) return;
    setBusy(true);
    try {
      await api('/api/v2/admin/regions/fetch', { body: payload });
      await invalidateCatalog('pricing_regions');
      sound.play('success');
      toast(`${payload.name} added`, 'success');
      setCreating(false);
      await load(true);
    } catch (requestError) {
      toast(requestError.message || 'Could not add region', 'error');
    } finally {
      setBusy(false);
    }
  };

  const refresh = async (region) => {
    if (busy) return;
    setBusy(true);
    try {
      const result = await api('/api/v2/admin/regions/refresh', { body: { id: region._id } });
      await invalidateCatalog('pricing_regions');
      sound.play('success');
      toast(`${region.name} coverage ${result.matched === 'unchanged' ? 'is unchanged' : 'refreshed'}`, 'success');
      await load(true);
    } catch (requestError) {
      toast(requestError.message || 'Could not refresh coverage', 'error');
    } finally {
      setBusy(false);
    }
  };

  const remove = async () => {
    if (!deleting || busy) return;
    setBusy(true);
    try {
      await api(`/api/v2/admin/regions/${deleting._id}`, { method: 'DELETE' });
      await invalidateCatalog('pricing_regions');
      sound.play('delete');
      toast(`${deleting.name} deleted`, 'error');
      setDeleting(null);
      await load(true);
    } catch (requestError) {
      toast(requestError.message || 'Could not delete region', 'error');
    } finally {
      setBusy(false);
    }
  };

  const regionById = useMemo(() => new Map((regions || []).map((region) => [region._id, region])), [regions]);

  if (error) return (
    <VStack gap={4}>
      <PageHeader eyebrow="Administration" title="Pricing Regions" subtitle="H3 service boundaries and ambulance fare overrides." endpoint="GET /api/v2/admin/regions" ready />
      <GlassCard className="lg-rise" padding={4}><VStack gap={3} hAlign="center"><Text style={{ color: 'var(--color-error)' }}>{error}</Text><Button label="Retry" variant="secondary" onClick={() => load(true)} /></VStack></GlassCard>
    </VStack>
  );

  if (!regions || !types) return (
    <VStack gap={4}>
      <PageHeader eyebrow="Administration" title="Pricing Regions" subtitle="H3 service boundaries and ambulance fare overrides." endpoint="GET /api/v2/admin/regions" ready />
      <GlassCard className="lg-rise" padding={4}><Text type="supporting">Loading pricing regions…</Text></GlassCard>
    </VStack>
  );

  const columns = [
    { key: 'name', header: 'Region', sortable: true, render: (region) => <VStack gap={0}><Text size="sm" weight="medium">{region.name}</Text><Text type="supporting" size="sm">{region.display_name || shortId(region._id)}</Text></VStack> },
    { key: 'level', header: 'Level', sortable: true, width: pixel(110), render: (region) => <Badge label={region.level || 'region'} variant={region.level === 'state' ? 'purple' : region.level === 'district' ? 'info' : 'neutral'} /> },
    { key: 'parent_id', header: 'Parent', sortable: true, render: (region) => <Text size="sm">{region.parent_id ? regionById.get(region.parent_id)?.name || shortId(region.parent_id) : '—'}</Text> },
    { key: 'cells', header: 'H3 cells', width: pixel(110), align: 'end', render: (region) => <Text size="sm" className="lg-tnum">{(region.cell_count ?? (region.cells || []).length).toLocaleString('en-IN')}</Text> },
    { key: 'cell_res', header: 'Resolution', sortable: true, width: pixel(105), align: 'end', render: (region) => <Text size="sm" className="lg-tnum">{region.cell_res}</Text> },
    { key: '__open', header: '', width: pixel(80), align: 'end' },
  ];

  const levels = [...new Set(regions.map((region) => region.level || 'region'))].sort();

  return (
    <>
      <RecordTablePage eyebrow="Administration" title="Pricing Regions" subtitle="H3 service boundaries and ambulance fare overrides. Unset overrides fall back to parent-state and global pricing."
        endpoint="GET /api/v2/admin/regions · POST /api/v2/admin/regions/prices" ready data={regions} columns={columns} idKey="_id"
        searchKeys={['name', 'display_name', 'level', 'source']} initialSort={{ key: 'name', dir: 'asc' }}
        filters={[{ key: 'level', label: 'Level', field: 'level', options: levels.map((level) => ({ value: level, label: level })) }]}
        headerActions={<><Button label="Refresh" size="sm" variant="secondary" icon={<I.IRefresh size={15} />} onClick={() => load(true)} /><Button label="Add circle region" size="sm" variant="primary" icon={<I.IPlus size={15} />} onClick={() => { sound.play('open'); setCreating(true); }} /></>}
        drawerTitle={(region) => region.name} drawerSubtitle={(region) => `${region.level || 'region'} · ${shortId(region._id)}`}
        renderDrawer={(region) => <RegionPricing key={region._id} region={region} types={types} regionById={regionById} />}
        drawerFooter={(region) => <HStack gap={2}><StackItem size="fill"><Button label="Refresh coverage" size="sm" variant="secondary" width="100%" icon={<I.IRefresh size={14} />} isDisabled={busy} onClick={() => refresh(region)} /></StackItem><Button label="Delete" size="sm" variant="destructive" icon={<I.ITrash size={14} />} isDisabled={busy} onClick={() => { sound.play('open'); setDeleting(region); }} /></HStack>} />

      {creating && <CreateRegionDialog busy={busy} onClose={() => setCreating(false)} onSave={create} />}

      <Dialog isOpen={!!deleting} onOpenChange={(open) => { if (!open && !busy) setDeleting(null); }} width={440} purpose="form">
        <VStack gap={4}>
          <DialogHeader title={`Delete ${deleting?.name || ''}?`} subtitle="This removes its H3 coverage and every fare override attached to it. This cannot be undone." onOpenChange={(open) => { if (!open && !busy) setDeleting(null); }} />
          <HStack gap={2} hAlign="end" padding={2}>
            <Button label="Cancel" variant="ghost" isDisabled={busy} onClick={() => setDeleting(null)} />
            <Button label="Delete region" variant="destructive" isDisabled={busy} onClick={remove} />
          </HStack>
        </VStack>
      </Dialog>
    </>
  );
}
