import React, { useState, useRef, useEffect, useCallback, useMemo } from 'react';
import L from 'leaflet';
import { CircleMarker, MapContainer, Marker, Polyline, Popup, TileLayer, useMap, useMapEvents } from 'react-leaflet';
import 'leaflet/dist/leaflet.css';
import { HStack } from '@astryxdesign/core/HStack';
import { VStack } from '@astryxdesign/core/VStack';
import { StackItem } from '@astryxdesign/core/Stack';
import { Button } from '@astryxdesign/core/Button';
import { Text } from '@astryxdesign/core/Text';
import { Badge } from '@astryxdesign/core/Badge';
import { api } from '../api.js';
import { getCatalog, setCatalog } from '../cache/db.js';
import { useCentrifugeChannel } from '../adminSocket.js';
import { useAmbulanceTypes } from './common.jsx';
import { PageHeader, GlassCard, Panel, InitialsAvatar, SearchField, Segmented, DetailDrawer, DetailRow as InspectorRow, fmtMoney, sound } from '../ui.jsx';
import * as I from '../icons.jsx';
import { hue } from '../data.js';

const HYDERABAD = [17.385, 78.4867];
const DRIVER_MARKER_SIZE = 40;
const HOSPITAL_MARKER_SIZE = 36;
const statusColor = { available: hue(2), busy: hue(0), offline: 'rgba(150,160,180,0.5)' };
const shortRef = (id) => String(id || '').replaceAll('-', '').slice(-6).toUpperCase();
const validLocation = ({ lat, lng }) => Number.isFinite(lat) && Number.isFinite(lng);

const ASSET_BASE = import.meta.env.BASE_URL || '/';
const DRIVER_IMAGE_SIZE = 30;
const DEFAULT_DRIVER_IMAGE = `${ASSET_BASE}basic_life_support.png`;
const VEHICLE_IMAGE_BY_TYPE = [
  { match: /\b(bls|basic life support)\b/i, src: `${ASSET_BASE}basic_life_support.png` },
  { match: /\b(als|advanced? life support)\b/i, src: `${ASSET_BASE}advance_life_support.png` },
  { match: /patient[ _-]*transport|\b(pts|transport)\b/i, src: `${ASSET_BASE}patient_transport.png` },
  { match: /car[ _-]*cab|carcab/i, src: `${ASSET_BASE}ambigo_carcab.png` },
  { match: /ambigo[ _-]*auto|\bauto\b/i, src: `${ASSET_BASE}ambigoAuto.png` },
];
const driverIconCache = new Map();

function getDriverImage(vehicleType) {
  const normalizedType = String(vehicleType || '').trim()
    .replace(/([a-z])([A-Z])/g, '$1 $2')
    .replace(/[_-]+/g, ' ');
  const typeImage = VEHICLE_IMAGE_BY_TYPE.find(({ match }) => match.test(normalizedType));
  return typeImage?.src || DEFAULT_DRIVER_IMAGE;
}

function getDriverIcon(vehicleType, status) {
  const image = getDriverImage(vehicleType);
  const normalizedStatus = status === 'online' ? 'available' : (['available', 'busy', 'offline'].includes(status) ? status : 'offline');
  const cacheKey = `${image}:${normalizedStatus}`;
  if (!driverIconCache.has(cacheKey)) {
    driverIconCache.set(cacheKey, L.divIcon({
      className: `lg-map-marker lg-map-driver-${normalizedStatus}`,
      html: `<span class="lg-map-driver-ring"></span><img class="lg-map-driver-image" src="${image}" alt="" style="width:${DRIVER_IMAGE_SIZE}px;height:${DRIVER_IMAGE_SIZE}px" />`,
      iconSize: [DRIVER_MARKER_SIZE, DRIVER_MARKER_SIZE],
      iconAnchor: [DRIVER_MARKER_SIZE / 2, DRIVER_MARKER_SIZE / 2],
      popupAnchor: [0, -DRIVER_MARKER_SIZE / 2],
    }));
  }
  return driverIconCache.get(cacheKey);
}

function getHospitalIcon() {
  return L.divIcon({
    className: 'lg-map-marker lg-map-hospital-marker',
    html: `<img class="lg-map-hospital-image" src="${ASSET_BASE}hospital.webp" alt="" />`,
    iconSize: [HOSPITAL_MARKER_SIZE, HOSPITAL_MARKER_SIZE],
    iconAnchor: [HOSPITAL_MARKER_SIZE / 2, HOSPITAL_MARKER_SIZE / 2],
    popupAnchor: [0, -HOSPITAL_MARKER_SIZE / 2],
  });
}

const hospitalIcon = getHospitalIcon();

function translated(value, fallback) {
  if (typeof value === 'string') return value;
  return value?.en || Object.values(value || {})[0] || fallback;
}

function normalizeDriver(driver) {
  const id = driver.driver_id || driver.id;
  return {
    id,
    name: driver.driver_name || `Driver ${shortRef(id)}`,
    lat: Number(driver.lat),
    lng: Number(driver.lng),
    status: String(driver.status || 'available').toLowerCase(),
    typeId: driver.vehicle_type || '',
    rideId: driver.ride_id || '',
    updatedAt: driver.updated_at || driver.last_updated || new Date().toISOString(),
  };
}

function normalizeHospital(hospital) {
  const coordinates = hospital.location?.coordinates || [];
  return {
    id: hospital._id,
    name: translated(hospital.name, 'Hospital'),
    lat: Number(coordinates[1]),
    lng: Number(coordinates[0]),
  };
}

function freshness(value, now) {
  const seconds = Math.max(0, Math.floor((now - Date.parse(value)) / 1000));
  if (seconds < 2) return 'Now';
  if (seconds < 60) return `${seconds}s ago`;
  return `${Math.floor(seconds / 60)}m ago`;
}

const RIDE_STATUS = {
  ASSIGNED: { label: 'Assigned', variant: 'info' },
  ARRIVED: { label: 'Arrived', variant: 'cyan' },
  IN_PROGRESS: { label: 'In progress', variant: 'orange' },
  COMPLETED: { label: 'Completed', variant: 'success' },
  CANCELLED: { label: 'Cancelled', variant: 'error' },
};
const EVENT_LABELS = {
  'ride:requested': 'Ride requested',
  'ride:accepted': 'Driver accepted',
  'ride:arrived': 'Driver arrived',
  'ride:started': 'Ride started',
  'ride:completed': 'Ride completed',
  'ride:cancelled': 'Ride cancelled',
  'ride:destination_changed': 'Destination changed',
  'ride:condition_updated': 'Patient condition updated',
  'safety:stopped_warning': 'Stopped warning sent',
  'safety:stopped_emergency': 'Stopped vehicle escalated',
};

function decodePolyline(encoded) {
  if (!encoded) return [];
  const points = [];
  let index = 0;
  let lat = 0;
  let lng = 0;
  while (index < encoded.length) {
    let result = 0;
    let shift = 0;
    let byte;
    do {
      if (index >= encoded.length) return [];
      byte = encoded.charCodeAt(index++) - 63;
      result |= (byte & 0x1f) << shift;
      shift += 5;
    } while (byte >= 0x20);
    lat += (result & 1) ? ~(result >> 1) : (result >> 1);
    result = 0;
    shift = 0;
    do {
      if (index >= encoded.length) return [];
      byte = encoded.charCodeAt(index++) - 63;
      result |= (byte & 0x1f) << shift;
      shift += 5;
    } while (byte >= 0x20);
    lng += (result & 1) ? ~(result >> 1) : (result >> 1);
    points.push([lat / 1e5, lng / 1e5]);
  }
  return points;
}

function pointCoordinates(point) {
  const coordinates = point?.coordinates;
  if (!Array.isArray(coordinates) || coordinates.length < 2) return null;
  const lat = Number(coordinates[1]);
  const lng = Number(coordinates[0]);
  return Number.isFinite(lat) && Number.isFinite(lng) ? [lat, lng] : null;
}

/** Projects (lat, lng) onto the closest point along the decoded polyline segments. */
function snapToPolyline(lat, lng, points) {
  if (!Number.isFinite(lat) || !Number.isFinite(lng) || !Array.isArray(points) || points.length < 2) return null;
  const cosLat = Math.cos((lat * Math.PI) / 180) || 1;
  const px = lng * cosLat;
  const py = lat;
  let bestDistSq = Infinity;
  let bestPoint = points[0];

  for (let i = 0; i < points.length - 1; i += 1) {
    const [aLat, aLng] = points[i];
    const [bLat, bLng] = points[i + 1];
    const ax = aLng * cosLat;
    const ay = aLat;
    const bx = bLng * cosLat;
    const by = bLat;
    const dx = bx - ax;
    const dy = by - ay;
    const lenSq = dx * dx + dy * dy;
    const t = lenSq > 0 ? Math.max(0, Math.min(1, ((px - ax) * dx + (py - ay) * dy) / lenSq)) : 0;
    const projLat = aLat + t * (bLat - aLat);
    const projLng = aLng + t * (bLng - aLng);
    const ex = projLng * cosLat - px;
    const ey = projLat - py;
    const distSq = ex * ex + ey * ey;
    if (distSq < bestDistSq) {
      bestDistSq = distSq;
      bestPoint = [projLat, projLng];
    }
  }
  return bestPoint;
}

function fullDate(value) {
  if (!value) return '—';
  return new Date(value).toLocaleString('en-IN', { dateStyle: 'medium', timeStyle: 'short' });
}

function duration(seconds) {
  const total = Math.max(0, Math.floor(Number(seconds) || 0));
  const hours = Math.floor(total / 3600);
  const minutes = Math.floor((total % 3600) / 60);
  const remaining = total % 60;
  return [hours && `${hours}h`, (hours || minutes) && `${minutes}m`, `${remaining}s`].filter(Boolean).join(' ');
}

function FleetViewport({ drivers, fitRequest, focus }) {
  const map = useMap();
  const fitted = useRef(false);
  const lastRequest = useRef(fitRequest);

  useEffect(() => {
    if (!drivers.length) return;
    const requested = lastRequest.current !== fitRequest;
    if (!fitted.current || requested) {
      const points = drivers.map((driver) => [driver.lat, driver.lng]);
      if (points.length === 1) map.setView(points[0], 15, { animate: true });
      else map.fitBounds(L.latLngBounds(points), { padding: [48, 48], maxZoom: 15, animate: true });
      fitted.current = true;
      lastRequest.current = fitRequest;
    }
  }, [drivers, fitRequest, map]);

  useEffect(() => {
    if (focus) map.flyTo([focus.lat, focus.lng], Math.max(map.getZoom(), 15), { animate: true });
  }, [focus, map]);

  return null;
}

function RideViewport({ points, pickup, drop, rideId }) {
  const map = useMap();
  const fittedRideRef = useRef('');
  useEffect(() => {
    if (!rideId) {
      fittedRideRef.current = '';
      return;
    }
    const boundsPoints = [...points, pickup, drop].filter(Boolean);
    if (!boundsPoints.length || fittedRideRef.current === rideId) return;
    fittedRideRef.current = rideId;
    if (boundsPoints.length === 1) map.flyTo(boundsPoints[0], 15, { animate: true });
    else map.fitBounds(L.latLngBounds(boundsPoints), { padding: [56, 56], maxZoom: 16, animate: true });
  }, [drop, map, pickup, points, rideId]);
  return null;
}

function MapInteractionWatcher({ drawerOpen, onPopupChange, onClearActiveRide }) {
  const drawerOpenRef = useRef(drawerOpen);
  drawerOpenRef.current = drawerOpen;
  const popupOpenRef = useRef(false);
  useMapEvents({
    popupopen: () => {
      popupOpenRef.current = true;
      onPopupChange(true);
    },
    popupclose: () => {
      popupOpenRef.current = false;
      onPopupChange(false);
      window.setTimeout(() => {
        if (!popupOpenRef.current && !drawerOpenRef.current) onClearActiveRide();
      }, 0);
    },
    click: () => {
      if (!drawerOpenRef.current) onClearActiveRide();
    },
  });
  return null;
}

function DetailRow({ label, children }) {
  return <HStack gap={3} vAlign="center"><Text type="supporting" size="sm" style={{ minWidth: 82 }}>{label}</Text><StackItem size="fill"><Text size="sm" weight="medium">{children}</Text></StackItem></HStack>;
}

export default function LiveMap() {
  const { typeById } = useAmbulanceTypes();
  const [drivers, setDrivers] = useState([]);
  const [hospitals, setHospitals] = useState([]);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(true);
  const [staleAfter, setStaleAfter] = useState(40);
  const [query, setQuery] = useState('');
  const [status, setStatus] = useState('all');
  const [fitRequest, setFitRequest] = useState(0);
  const [focus, setFocus] = useState(null);
  const [now, setNow] = useState(Date.now());
  const [activeRideId, setActiveRideId] = useState('');
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [inspector, setInspector] = useState(null);
  const [inspectorLoading, setInspectorLoading] = useState(false);
  const [inspectorError, setInspectorError] = useState('');
  const inspectorRequest = useRef(null);
  const popupOpenRef = useRef(false);
  const clockOffsetRef = useRef(0);

  const loadFleet = useCallback(async () => {
    try {
      const data = await api('/api/v2/admin/fleet', { method: 'GET' });
      const serverMs = Date.parse(data?.generated_at);
      if (Number.isFinite(serverMs)) {
        clockOffsetRef.current = serverMs - Date.now();
        setNow(serverMs);
      }
      setDrivers((data.drivers || []).map(normalizeDriver).filter(validLocation));
      setStaleAfter(data.stale_after_seconds || 40);
      setError('');
    } catch (requestError) {
      setError(requestError.message || 'Failed to load live fleet');
    } finally {
      setLoading(false);
    }
  }, []);

  const loadInspector = useCallback(async (rideId, quiet = false) => {
    if (!rideId) return;
    inspectorRequest.current?.abort();
    const controller = new AbortController();
    inspectorRequest.current = controller;
    if (!quiet) setInspectorLoading(true);
    setInspectorError('');
    try {
      const data = await api(`/api/v2/admin/rides/${rideId}/live`, { method: 'GET', signal: controller.signal });
      if (!controller.signal.aborted) setInspector(data);
    } catch (requestError) {
      if (!controller.signal.aborted) setInspectorError(requestError.message || 'Failed to load live ride');
    } finally {
      if (!controller.signal.aborted) setInspectorLoading(false);
    }
  }, []);

  useEffect(() => {
    if (!activeRideId) {
      inspectorRequest.current?.abort();
      setInspector(null);
      setInspectorError('');
      return undefined;
    }
    loadInspector(activeRideId);
    return () => inspectorRequest.current?.abort();
  }, [loadInspector, activeRideId]);

  useEffect(() => {
    const controller = new AbortController();
    (async () => {
      try {
        const cached = await getCatalog('livemap_hospitals', 15 * 60 * 1000);
        if (cached?.fresh && Array.isArray(cached.data)) {
          if (!controller.signal.aborted) setHospitals(cached.data);
          return;
        }
        const hospitalData = await api('/api/v2/shared/hospitals/list', {
          body: { lat: HYDERABAD[0], lng: HYDERABAD[1], radius_km: 30 },
          signal: controller.signal,
        });
        const normalized = (hospitalData || []).map(normalizeHospital).filter(validLocation);
        await setCatalog('livemap_hospitals', normalized);
        if (!controller.signal.aborted) setHospitals(normalized);
      } catch (requestError) {
        if (!controller.signal.aborted) setError(requestError.message || 'Failed to load map reference data');
      }
    })();
    loadFleet();
    return () => controller.abort();
  }, [loadFleet]);

  const onSocketMessage = useCallback((message) => {
    const payload = message.payload || {};
    if (message.type === 'FLEET_LOCATION_UPDATE' || message.type === 'FLEET_STATUS_UPDATE') {
      const next = normalizeDriver(payload);
      if (next.id && validLocation(next)) {
        setDrivers((current) => {
          const index = current.findIndex((driver) => driver.id === next.id);
          if (index < 0) return [...current, next];
          const updated = [...current];
          updated[index] = { ...current[index], ...next };
          return updated;
        });
      }
      if (activeRideId && payload.ride_id === activeRideId && message.type === 'FLEET_LOCATION_UPDATE') {
        setInspector((current) => current ? {
          ...current,
          driver_location: {
            ...(current.driver_location || {}),
            driver_id: payload.driver_id,
            driver_name: payload.driver_name,
            lat: payload.lat,
            lng: payload.lng,
            status: payload.status,
            vehicle_type: payload.vehicle_type,
            ride_id: payload.ride_id,
            last_updated: payload.updated_at,
          },
          stopped_state: payload.stopped_state || null,
        } : current);
      }
      return;
    }
    const messageRideId = message.type === 'ADMIN_ACTIVITY' ? payload.payload?.ride_id : payload.ride_id;
    if (activeRideId && messageRideId === activeRideId && ['ADMIN_ACTIVITY', 'SAFETY_ALERT_UPDATED', 'SOS_ALERT'].includes(message.type)) {
      loadInspector(activeRideId, true);
    }
  }, [loadInspector, activeRideId]);
  const connected = useCentrifugeChannel('admin:fleet', onSocketMessage, loadFleet);

  const onRideMessage = useCallback((message) => {
    if (!activeRideId) return;
    const payload = message.payload || {};
    if (message.type === 'LOCATION_UPDATE' && Number.isFinite(payload.lat) && Number.isFinite(payload.lng)) {
      setInspector((current) => current ? {
        ...current,
        driver_location: {
          ...(current.driver_location || {}),
          lat: payload.lat,
          lng: payload.lng,
          ride_id: activeRideId,
          last_updated: new Date().toISOString(),
        },
      } : current);
      return;
    }
    if (message.type === 'RIDE_UPDATE') {
      setInspector((current) => current?.ride ? {
        ...current,
        ride: { ...current.ride, status: payload.status || current.ride.status },
      } : current);
      return;
    }
    if (['CONDITION_UPDATE', 'SOS_ALERT', 'SAFETY_ALERT_UPDATED'].includes(message.type)) {
      loadInspector(activeRideId, true);
    }
  }, [loadInspector, activeRideId]);

  useCentrifugeChannel(activeRideId ? `ride:${activeRideId}` : null, onRideMessage);

  useEffect(() => {
    const timer = window.setInterval(() => {
      const serverNow = Date.now() + clockOffsetRef.current;
      setNow(serverNow);
      const cutoff = serverNow - (staleAfter + 5) * 1000;
      setDrivers((current) => current.filter((driver) => {
        const ts = Date.parse(driver.updatedAt);
        return !Number.isFinite(ts) || ts >= cutoff;
      }));
    }, 1000);
    return () => window.clearInterval(timer);
  }, [staleAfter]);

  const counts = useMemo(() => ({
    available: drivers.filter((driver) => driver.status === 'available').length,
    busy: drivers.filter((driver) => driver.status === 'busy').length,
  }), [drivers]);
  const filteredDrivers = useMemo(() => {
    const needle = query.trim().toLowerCase();
    return drivers.filter((driver) => {
      const matchesStatus = status === 'all' || driver.status === status;
      const matchesQuery = !needle || driver.name.toLowerCase().includes(needle) || shortRef(driver.id).toLowerCase().includes(needle);
      return matchesStatus && matchesQuery;
    }).sort((a, b) => a.name.localeCompare(b.name));
  }, [drivers, query, status]);
  const ride = inspector?.ride || null;
  const routePoints = useMemo(() => decodePolyline(ride?.route?.polyline), [ride?.route?.polyline]);
  const pickupPoint = useMemo(() => pointCoordinates(ride?.pickup), [ride?.pickup]);
  const dropPoint = useMemo(() => pointCoordinates(ride?.drop), [ride?.drop]);
  const destinationChanges = useMemo(() => (inspector?.activity || []).filter((event) => event.channel === 'ride:destination_changed'), [inspector?.activity]);
  const stoppedSeconds = inspector?.stopped_state?.stopped_since
    ? Math.max(Number(inspector.stopped_state.stopped_seconds) || 0, Math.floor((now - Date.parse(inspector.stopped_state.stopped_since)) / 1000))
    : 0;

  const locate = (driver) => {
    setFocus({ id: driver.id, lat: driver.lat, lng: driver.lng, request: Date.now() });
    sound.play('tap');
  };

  const selectRideOnMap = (driver) => {
    if (driver.status !== 'busy' || !driver.rideId) {
      if (!drawerOpen) setActiveRideId('');
      return;
    }
    if (activeRideId !== driver.rideId) {
      setActiveRideId(driver.rideId);
      setInspector(null);
      setInspectorError('');
    }
    setDrawerOpen(false);
    sound.play('tap');
  };

  const inspectRide = (driver) => {
    if (driver.status !== 'busy' || !driver.rideId) return;
    if (activeRideId !== driver.rideId) {
      setActiveRideId(driver.rideId);
      setInspector(null);
      setInspectorError('');
    }
    setDrawerOpen(true);
    sound.play('open');
  };

  const closeInspector = () => {
    setDrawerOpen(false);
    if (!popupOpenRef.current) {
      setActiveRideId('');
      setInspector(null);
    }
  };

  return (
    <VStack gap={4}>
      <PageHeader eyebrow="Operations · Fleet" title="Live Map" subtitle="Fresh fleet positions on a real street map. Drivers disappear after their GPS feed becomes stale."
        endpoint="GET /api/v2/admin/fleet · WS /ws" ready
        actions={<HStack gap={2} vAlign="center"><span className={connected ? 'lg-live-dot' : ''} style={!connected ? { width: 8, height: 8, borderRadius: '50%', background: 'var(--color-warning)' } : undefined} /><Text type="supporting" size="sm">{connected ? 'Live' : 'Reconnecting'} · {drivers.length} units</Text><Button label="Refresh" size="sm" variant="secondary" isDisabled={loading} icon={<I.IRefresh size={15} />} onClick={loadFleet} /></HStack>} />

      {error && <GlassCard padding={4}><HStack gap={3} wrap="wrap" vAlign="center"><Text role="alert" style={{ color: 'var(--color-error)' }}>{error}</Text><Button label="Retry" size="sm" variant="secondary" onClick={loadFleet} /></HStack></GlassCard>}

      <GlassCard padding={3} className="lg-rise lg-rise-1">
        <HStack gap={3} wrap="wrap" vAlign="center">
          <SearchField value={query} onChange={setQuery} placeholder="Search driver or 6-character ref…" width={280} />
          <Segmented label="Driver status" value={status} onChange={(value) => { setStatus(value); sound.play('tap'); }} options={[
            { value: 'all', label: `All ${drivers.length}` },
            { value: 'available', label: `Available ${counts.available}` },
            { value: 'busy', label: `Busy ${counts.busy}` },
          ]} />
          <StackItem size="fill" />
          <HStack gap={2} wrap="wrap" vAlign="center">
            <Badge label={`${hospitals.length} hospitals`} variant="neutral" />
            <Button label="Fit fleet" size="sm" variant="secondary" icon={<I.ILocate size={15} />} isDisabled={!filteredDrivers.length} onClick={() => { setFitRequest((value) => value + 1); sound.play('tap'); }} />
          </HStack>
        </HStack>
      </GlassCard>

      <GlassCard padding={0} className="lg-rise lg-rise-2" style={{ overflow: 'hidden' }}>
        <MapContainer center={HYDERABAD} zoom={12} minZoom={10} maxZoom={18} scrollWheelZoom className="lg-leaflet-map">
          <TileLayer
            attribution='&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors'
            url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png"
          />
          <FleetViewport drivers={filteredDrivers} fitRequest={fitRequest} focus={focus} />
          <MapInteractionWatcher
            drawerOpen={drawerOpen}
            onPopupChange={(open) => { popupOpenRef.current = open; }}
            onClearActiveRide={() => setActiveRideId('')}
          />
          {activeRideId && <RideViewport points={routePoints} pickup={pickupPoint} drop={dropPoint} rideId={activeRideId} />}
          {activeRideId && routePoints.length > 1 && <Polyline positions={routePoints} pathOptions={{ color: '#3867f4', weight: 5, opacity: 0.82 }} />}
          {activeRideId && pickupPoint && (
            <CircleMarker center={pickupPoint} radius={8} pathOptions={{ color: '#fff', weight: 3, fillColor: '#27ae60', fillOpacity: 1 }}>
              <Popup><VStack gap={1}><Text weight="semibold">Pickup</Text><Text size="sm">{ride?.pickup_address || 'Pickup point'}</Text></VStack></Popup>
            </CircleMarker>
          )}
          {activeRideId && dropPoint && (
            <CircleMarker center={dropPoint} radius={8} pathOptions={{ color: '#fff', weight: 3, fillColor: '#c83c83', fillOpacity: 1 }}>
              <Popup><VStack gap={1}><Text weight="semibold">Destination</Text><Text size="sm">{ride?.drop_address || 'Destination'}</Text></VStack></Popup>
            </CircleMarker>
          )}
          {hospitals.map((hospital) => (
            <Marker key={hospital.id} position={[hospital.lat, hospital.lng]} icon={hospitalIcon}
              eventHandlers={{ click: () => { if (!drawerOpen) setActiveRideId(''); } }}>
              <Popup>
                <VStack gap={2}>
                  <Text weight="semibold">{hospital.name}</Text>
                  <Badge label="Hospital" variant="neutral" />
                  <Text type="supporting" size="sm" className="lg-mono">{hospital.lat.toFixed(5)}, {hospital.lng.toFixed(5)}</Text>
                </VStack>
              </Popup>
            </Marker>
          ))}
          {filteredDrivers.map((driver) => {
            const isActiveRide = Boolean(activeRideId && driver.rideId === activeRideId);
            const loc = isActiveRide && inspector?.driver_location?.ride_id === driver.rideId ? inspector.driver_location : null;
            const liveLat = Number(loc?.lat);
            const liveLng = Number(loc?.lng);
            const rawLat = Number.isFinite(liveLat) ? liveLat : driver.lat;
            const rawLng = Number.isFinite(liveLng) ? liveLng : driver.lng;
            const snappedPos = isActiveRide && routePoints.length > 1 ? snapToPolyline(rawLat, rawLng, routePoints) : null;
            const markerPos = snappedPos || [rawLat, rawLng];
            return (
              <Marker key={driver.id} position={markerPos} icon={getDriverIcon(typeById[driver.typeId] || driver.typeId, driver.status)}
                eventHandlers={{ click: () => selectRideOnMap(driver) }}>
                <Popup>
                  <VStack gap={3} style={{ minWidth: 220 }}>
                    <HStack gap={2} vAlign="center"><StackItem size="fill"><Text weight="semibold">{driver.name}</Text></StackItem><Badge label={driver.status} variant={driver.status === 'available' ? 'success' : 'orange'} /></HStack>
                    <div className="lg-divider" />
                    <VStack gap={2}>
                      <DetailRow label="Driver ref">{shortRef(driver.id)}</DetailRow>
                      <DetailRow label="Ambulance">{typeById[driver.typeId] || 'Ambulance'}</DetailRow>
                      {driver.rideId && <DetailRow label="Active ride">{shortRef(driver.rideId)}</DetailRow>}
                      <DetailRow label="Last GPS">{freshness(loc?.last_updated || driver.updatedAt, now)}</DetailRow>
                      <DetailRow label="Coordinates"><span className="lg-mono">{markerPos[0].toFixed(5)}, {markerPos[1].toFixed(5)}</span></DetailRow>
                    </VStack>
                    {driver.status === 'busy' && driver.rideId && <Button label="View live ride" size="sm" variant="primary" icon={<I.IEye size={14} />} onClick={() => inspectRide(driver)} />}
                  </VStack>
                </Popup>
              </Marker>
            );
          })}
        </MapContainer>
        <HStack gap={4} wrap="wrap" padding={3} className="lg-map-legend" vAlign="center">
          {[['Available', 'lg-map-key-available'], ['Busy', 'lg-map-key-busy'], ['Hospital', 'lg-map-key-hospital']].map(([label, className]) => (
            <HStack key={label} gap={2} vAlign="center"><span className={`lg-map-key ${className}`} /><Text size="sm">{label}</Text></HStack>
          ))}
          <StackItem size="fill" />
          <Text type="supporting" size="sm">Showing {filteredDrivers.length} of {drivers.length} fresh drivers</Text>
        </HStack>
      </GlassCard>

      <Panel title="Online fleet" subtitle={`${filteredDrivers.length} matching drivers with a fresh location ping`} className="lg-rise lg-rise-3" pad={0}>
        {filteredDrivers.length ? <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill,minmax(280px,1fr))', gap: 12, padding: 16 }}>
          {filteredDrivers.map((driver) => (
            <HStack key={driver.id} gap={3} vAlign="center" padding={3} className="lg-glass" style={{ borderRadius: 'var(--radius-element)' }}>
              <InitialsAvatar name={driver.name} size="md" status={<span style={{ width: 9, height: 9, borderRadius: '50%', background: statusColor[driver.status] || statusColor.offline, display: 'block' }} />} />
              <StackItem size="fill">
                <VStack gap={0}><Text size="sm" weight="semibold">{driver.name}</Text><Text type="supporting" size="sm">{typeById[driver.typeId] || 'Ambulance'} · {shortRef(driver.id)}</Text><Text type="supporting" size="sm">GPS {freshness(driver.updatedAt, now)}</Text></VStack>
              </StackItem>
              <VStack gap={2} hAlign="end"><Badge label={driver.status} variant={driver.status === 'available' ? 'success' : 'orange'} />{driver.status === 'busy' && driver.rideId && <Button label="Inspect" size="sm" variant="primary" icon={<I.IEye size={14} />} onClick={() => inspectRide(driver)} />}<Button label="Locate" size="sm" variant="secondary" icon={<I.ILocate size={14} />} onClick={() => locate(driver)} /></VStack>
            </HStack>
          ))}
        </div> : <VStack gap={1} padding={5}><Text weight="semibold">No drivers match this view</Text><Text type="supporting">Change the search or status filter, or wait for a fresh GPS ping.</Text></VStack>}
      </Panel>

      <DetailDrawer open={drawerOpen && !!activeRideId} onClose={closeInspector}
        title={activeRideId ? `Live ride #${shortRef(activeRideId)}` : ''}
        subtitle={inspector?.patient ? `${inspector.patient.name || 'Patient'} · ${inspector.ambulance_type?.name || 'Ambulance'}` : 'Loading live ride…'} width={520}
        footer={<HStack gap={2}><StackItem size="fill"><Text type="supporting" size="sm">Live GPS continues through the admin WebSocket.</Text></StackItem><Button label="Refresh" size="sm" variant="secondary" icon={<I.IRefresh size={14} />} isDisabled={inspectorLoading} onClick={() => loadInspector(activeRideId)} /></HStack>}>
        {inspectorLoading && !inspector && <VStack padding={5} hAlign="center"><Text type="supporting">Loading live ride…</Text></VStack>}
        {inspectorError && <VStack gap={3} padding={4} className="lg-inspector-error"><Text role="alert" style={{ color: 'var(--color-error)' }}>{inspectorError}</Text><Button label="Retry" size="sm" variant="secondary" onClick={() => loadInspector(activeRideId)} /></VStack>}
        {inspector && ride && (
          <VStack gap={4}>
            <VStack gap={2} className="lg-inspector-summary">
              <HStack gap={2} wrap="wrap">
                <Badge label={(RIDE_STATUS[ride.status] || { label: ride.status }).label} variant={(RIDE_STATUS[ride.status] || { variant: 'neutral' }).variant} />
                <Badge label={ride.payment_mode || 'Payment unknown'} variant="neutral" />
                {ride.emergency_type && <Badge label={ride.emergency_type} variant={ride.emergency_priority > 0 ? 'error' : 'neutral'} />}
                {destinationChanges.length > 0 && <Badge label={`${destinationChanges.length} destination change${destinationChanges.length === 1 ? '' : 's'}`} variant="warning" />}
              </HStack>
              <Text type="supporting" size="sm">Updated {fullDate(inspector.generated_at)}</Text>
            </VStack>

            <section className="lg-inspector-section">
              <span className="lg-eyebrow">People and vehicle</span>
              <InspectorRow icon={I.IBookings} label="Ride ID"><span className="lg-mono">{ride._id}</span></InspectorRow>
              <InspectorRow icon={I.IUsers} label="Patient">{inspector.patient ? [inspector.patient.name, inspector.patient.mobile].filter(Boolean).join(' · ') : '—'}</InspectorRow>
              <InspectorRow icon={I.IDrivers} label="Driver">{inspector.driver ? [inspector.driver.name, inspector.driver.mobile].filter(Boolean).join(' · ') : '—'}</InspectorRow>
              <InspectorRow icon={I.IAmbulance} label="Ambulance">{[inspector.ambulance_type?.name, inspector.driver?.vehicle_registration].filter(Boolean).join(' · ') || '—'}{inspector.ambulance_type?.helper_included ? ' · Helper included' : ''}</InspectorRow>
              <InspectorRow icon={I.IHospital} label="Hospital">{translated(inspector.hospital?.name, '—')}{inspector.hospital?.address ? ` · ${translated(inspector.hospital.address, '')}` : ''}</InspectorRow>
            </section>

            <section className="lg-inspector-section">
              <span className="lg-eyebrow">Route and live position</span>
              <InspectorRow icon={I.ILocate} label="Pickup">{ride.pickup_address || '—'}</InspectorRow>
              <InspectorRow icon={I.IFlag} label="Destination">{ride.drop_address || '—'}</InspectorRow>
              <InspectorRow icon={I.IRoute} label="Stored route">{ride.route ? `${ride.route.distance_km.toFixed(1)} km · ${Math.round(ride.route.duration_seconds / 60)} min · ${routePoints.length ? `${routePoints.length} route points` : 'polyline unavailable'}` : '—'}</InspectorRow>
              <InspectorRow icon={I.ILocate} label="Live driver GPS">{inspector.driver_location ? <>{Number(inspector.driver_location.lat).toFixed(5)}, {Number(inspector.driver_location.lng).toFixed(5)} · {freshness(inspector.driver_location.last_updated, now)}</> : 'No fresh GPS position'}</InspectorRow>
            </section>

            <section className="lg-inspector-section">
              <span className="lg-eyebrow">Fare and payment</span>
              <InspectorRow icon={I.IRupee} label="Total fare">{ride.fare ? `${fmtMoney(ride.fare.total)} ${ride.fare.currency || ''}` : '—'}</InspectorRow>
              {ride.fare && <InspectorRow icon={I.IRupee} label="Fare breakdown">Base {fmtMoney(ride.fare.base_fare)} · Distance {fmtMoney(ride.fare.distance_fare)} · Emergency {fmtMoney(ride.fare.emergency_surcharge)} · Night {fmtMoney(ride.fare.night_surcharge)} · Waiting {fmtMoney(ride.fare.waiting_charge)} · Driver {fmtMoney(ride.fare.driver_share)}</InspectorRow>}
              <InspectorRow icon={I.IWallet} label="Payment">{ride.payment_mode || '—'}{ride.payment_id ? ` · ${ride.payment_id}` : ' · Pending'}</InspectorRow>
            </section>

            <section className="lg-inspector-section">
              <span className="lg-eyebrow">Ride timing</span>
              {[['Requested', ride.time?.created_at], ['Assigned', ride.time?.assigned_at], ['Arrived', ride.time?.arrived_at], ['Started', ride.time?.started_at], ['Completed', ride.time?.completed_at], ['Cancelled', ride.time?.cancelled_at]].filter(([, value]) => value).map(([label, value]) => (
                <InspectorRow key={label} icon={I.IClock} label={label}>{fullDate(value)}</InspectorRow>
              ))}
            </section>

            <section className="lg-inspector-section">
              <HStack gap={2} vAlign="center"><StackItem size="fill"><span className="lg-eyebrow">Stopped-vehicle safety</span></StackItem>{inspector.stopped_state && <Badge label={inspector.stopped_state.stage} variant={inspector.stopped_state.stage === 'emergency' ? 'error' : inspector.stopped_state.stage === 'warning' ? 'warning' : 'neutral'} />}</HStack>
              {inspector.stopped_state ? <>
                <InspectorRow icon={I.IClock} label="Stopped timer"><span className="lg-inspector-timer">{duration(stoppedSeconds)}</span></InspectorRow>
                <InspectorRow icon={I.ILocate} label="Stopped since">{fullDate(inspector.stopped_state.stopped_since)}</InspectorRow>
              </> : <Text type="supporting" size="sm" style={{ paddingTop: 10 }}>No active stopped-vehicle timer.</Text>}
              {(inspector.alerts || []).map((alert) => <InspectorRow key={alert.id} icon={I.ISos} label={`${alert.alert_type.replaceAll('_', ' ')} · ${alert.status}`} color="var(--color-error)">{fullDate(alert.raised_at)}{alert.resolution ? ` · ${alert.resolution}` : ''}</InspectorRow>)}
            </section>

            <section className="lg-inspector-section">
              <span className="lg-eyebrow">Patient condition history</span>
              {ride.condition_updates?.length ? ride.condition_updates.map((condition, index) => (
                <InspectorRow key={`${condition.created_at}-${index}`} icon={I.IHeart} label={`${condition.level} · severity ${condition.severity}`}>{condition.note || 'No note'} · {condition.source} · {fullDate(condition.created_at)}</InspectorRow>
              )) : <Text type="supporting" size="sm" style={{ paddingTop: 10 }}>No condition updates recorded.</Text>}
            </section>

            {destinationChanges.length > 0 && <section className="lg-inspector-section">
              <span className="lg-eyebrow">Destination changes</span>
              {destinationChanges.map((event) => <InspectorRow key={event.id} icon={I.IHospital} label={fullDate(event.created_at)}>{event.payload?.hospital_name || event.payload?.drop_address || 'Destination changed'}</InspectorRow>)}
            </section>}

            <section className="lg-inspector-section">
              <span className="lg-eyebrow">Ride and SOS timeline</span>
              {(inspector.activity || []).length ? <div className="lg-inspector-timeline">{inspector.activity.map((event) => (
                <div key={event.id} className={`lg-inspector-event ${event.channel.startsWith('safety:') ? 'lg-inspector-event-alert' : ''}`}>
                  <span className="lg-inspector-event-dot" />
                  <VStack gap={0.5}><Text size="sm" weight="semibold">{EVENT_LABELS[event.channel] || event.event_type}</Text><Text type="supporting" size="sm">{fullDate(event.created_at)}</Text>{event.payload?.note && <Text size="sm">{event.payload.note}</Text>}</VStack>
                </div>
              ))}</div> : <Text type="supporting" size="sm" style={{ paddingTop: 10 }}>No ride activity recorded.</Text>}
            </section>
          </VStack>
        )}
      </DetailDrawer>
    </VStack>
  );
}
