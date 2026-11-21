// Seeded, deterministic domain data for the Ambigo Ops Console (Hyderabad ambulance ops).
let _s = 42;
const rnd = () => { _s = (_s * 1103515245 + 12345) & 0x7fffffff; return _s / 0x7fffffff; };
const pick = (a) => a[Math.floor(rnd() * a.length)];
const int = (min, max) => Math.floor(rnd() * (max - min + 1)) + min;

export const CHART_HUES = [22, 200, 152, 280, 330, 45, 174, 2];
export const hue = (i, s = 90, l = 60) => `hsl(${CHART_HUES[i % CHART_HUES.length]} ${s}% ${l}%)`;

export const AREAS = ['Banjara Hills', 'Jubilee Hills', 'Gachibowli', 'Madhapur', 'Kukatpally', 'Secunderabad', 'Ameerpet', 'Dilsukhnagar', 'Uppal', 'LB Nagar', 'Hitech City', 'Kondapur'];
export const HOSPITALS = ['Apollo Hospitals', 'Yashoda Hospitals', 'CARE Hospitals', 'KIMS Hospitals', 'AIG Hospitals', 'Rainbow Children’s', 'Continental Hospitals', 'Medicover Hospitals'];
export const TYPES = ['BLS', 'ALS', 'ICU'];
export const FIRST = ['Ravi', 'Sita', 'Arjun', 'Priya', 'Kiran', 'Lakshmi', 'Vikram', 'Ananya', 'Rahul', 'Divya', 'Sanjay', 'Meera', 'Aditya', 'Pooja', 'Naveen', 'Swathi', 'Rohit', 'Kavya', 'Manoj', 'Deepa', 'Suresh', 'Anjali', 'Varun', 'Nisha'];
export const LAST = ['Kumar', 'Devi', 'Rao', 'Reddy', 'Sharma', 'Naidu', 'Patel', 'Iyer', 'Menon', 'Gupta', 'Verma', 'Chowdary'];
const name = () => `${pick(FIRST)} ${pick(LAST)}`;
const phone = () => `+91 ${int(70000, 99999)} ${int(10000, 99999)}`;

export const STATUS_META = {
  in_progress: { label: 'In progress', variant: 'info' },
  en_route: { label: 'En route', variant: 'cyan' },
  assigned: { label: 'Assigned', variant: 'warning' },
  completed: { label: 'Completed', variant: 'success' },
  cancelled: { label: 'Cancelled', variant: 'error' },
};

const minsAgo = (m) => new Date(Date.now() - m * 60000).toISOString();

export const bookings = Array.from({ length: 28 }, (_, i) => {
  const status = pick(['in_progress', 'en_route', 'assigned', 'completed', 'completed', 'completed', 'cancelled']);
  const type = pick(TYPES);
  const base = type === 'ICU' ? 3200 : type === 'ALS' ? 1700 : 850;
  return {
    id: `AMB-${1040 + i}`,
    patient: name(),
    phone: phone(),
    pickup: pick(AREAS),
    drop: pick(HOSPITALS),
    type,
    status,
    fare: base + int(0, 12) * 50,
    driver: name(),
    distance: (rnd() * 14 + 2).toFixed(1),
    eta: int(4, 22),
    priority: pick(['standard', 'standard', 'urgent', 'critical']),
    createdAt: minsAgo(int(5, 1400)),
    notes: pick(['Cardiac emergency', 'Accident trauma', 'Inter-facility transfer', 'Maternity', 'Respiratory distress', 'Routine discharge', 'Dialysis transfer', '']),
  };
});

export const drivers = Array.from({ length: 16 }, (_, i) => {
  const online = rnd() > 0.3;
  return {
    id: `DRV-${200 + i}`,
    name: name(),
    phone: phone(),
    vehicle: `TS ${int(10, 99)} ${pick(['AB', 'CD', 'EF', 'GH'])} ${int(1000, 9999)}`,
    type: pick(TYPES),
    status: online ? pick(['available', 'on_trip', 'available', 'en_route']) : 'offline',
    rating: (rnd() * 1.4 + 3.6).toFixed(1),
    rides: int(40, 1200),
    area: pick(AREAS),
    online,
    lat: 17.36 + rnd() * 0.14,
    lng: 78.40 + rnd() * 0.16,
    earnings: int(18000, 92000),
    joined: minsAgo(int(2000, 40000)),
  };
});

export const approvals = Array.from({ length: 9 }, (_, i) => ({
  id: `APR-${300 + i}`,
  name: i % 3 === 0 ? pick(HOSPITALS) : name(),
  kind: i % 3 === 0 ? 'Hospital partner' : 'Driver',
  doc: pick(['Aadhaar + License', 'RC + Insurance', 'Medical council reg.', 'PAN + GST', 'NABH certificate']),
  submitted: minsAgo(int(30, 4000)),
  status: 'pending',
  risk: pick(['low', 'low', 'medium', 'high']),
  area: pick(AREAS),
}));

export const ambulanceTypes = [
  { id: 'BLS', name: 'Basic Life Support', count: 22, base: 850, perKm: 22, equipment: 'O₂ cylinder, stretcher, first-aid, BP monitor', crew: '1 EMT + driver', color: 3 },
  { id: 'ALS', name: 'Advanced Life Support', count: 14, base: 1700, perKm: 34, equipment: 'Defibrillator, ventilator, cardiac monitor, IV kit', crew: '1 paramedic + EMT + driver', color: 0 },
  { id: 'ICU', name: 'ICU / Critical Care', count: 6, base: 3200, perKm: 52, equipment: 'Ventilator, multi-para monitor, infusion pumps, suction', crew: '1 doctor + 2 paramedics + driver', color: 4 },
];

export const hospitals = HOSPITALS.map((h, i) => ({
  id: `HSP-${400 + i}`,
  name: h,
  area: AREAS[i % AREAS.length],
  beds: int(80, 600),
  icuBeds: int(10, 80),
  partner: rnd() > 0.25,
  status: pick(['active', 'active', 'active', 'onboarding']),
  contact: phone(),
  lat: 17.36 + rnd() * 0.14,
  lng: 78.40 + rnd() * 0.16,
  rides: int(120, 2400),
}));

export const onboarding = Array.from({ length: 10 }, (_, i) => ({
  id: `ONB-${600 + i}`,
  name: name(),
  stage: pick(['Applied', 'Docs verified', 'Training', 'Vehicle check', 'Approved', 'Rejected']),
  type: pick(TYPES),
  applied: minsAgo(int(100, 9000)),
  area: pick(AREAS),
  score: int(40, 98),
}));

export const users = Array.from({ length: 18 }, (_, i) => ({
  id: `USR-${700 + i}`,
  name: name(),
  phone: phone(),
  rides: int(1, 64),
  spent: int(800, 48000),
  joined: minsAgo(int(500, 60000)),
  status: pick(['active', 'active', 'active', 'blocked']),
  area: pick(AREAS),
}));

export const sosAlerts = Array.from({ length: 6 }, (_, i) => ({
  id: `SOS-${800 + i}`,
  booking: `AMB-${1040 + int(0, 27)}`,
  driver: name(),
  type: pick(['Panic button', 'Route deviation', 'No movement', 'Medical escalation', 'Accident detected']),
  location: pick(AREAS),
  time: minsAgo(int(1, 90)),
  status: i < 2 ? 'active' : pick(['acknowledged', 'resolved']),
  severity: i < 2 ? 'critical' : pick(['high', 'medium']),
}));

export const referrals = Array.from({ length: 10 }, (_, i) => ({
  id: `REF-${900 + i}`,
  code: `AMBIG${pick(['RIDE', 'CARE', 'SAVE', 'FAST'])}${int(10, 99)}`,
  owner: name(),
  uses: int(0, 42),
  reward: int(1, 8) * 100,
  status: pick(['active', 'active', 'expired', 'flagged']),
  created: minsAgo(int(200, 30000)),
}));

export const cities = [
  { id: 'HYD', name: 'Hyderabad', status: 'live', drivers: 42, rides: 18420, launch: '2026-08-01', growth: 18 },
  { id: 'BLR', name: 'Bengaluru', status: 'pilot', drivers: 12, rides: 2140, launch: '2026-10-15', growth: 32 },
  { id: 'CHN', name: 'Chennai', status: 'planned', drivers: 0, rides: 0, launch: '2027-01-10', growth: 0 },
  { id: 'PUNE', name: 'Pune', status: 'planned', drivers: 0, rides: 0, launch: '2027-02-01', growth: 0 },
  { id: 'VIZ', name: 'Visakhapatnam', status: 'waitlist', drivers: 0, rides: 0, launch: 'TBD', growth: 0 },
];

export const feedback = Array.from({ length: 12 }, (_, i) => ({
  id: `FDB-${1000 + i}`,
  user: name(),
  rating: int(1, 5),
  comment: pick(['Driver arrived quickly, very professional.', 'Ambulance was clean and well equipped.', 'Wait time was too long at pickup.', 'Paramedic was caring and calm.', 'App tracking was accurate.', 'Fare felt high for the distance.', 'Smooth hospital handover.', 'Vehicle could be newer.']),
  ride: `AMB-${1040 + int(0, 27)}`,
  date: minsAgo(int(60, 20000)),
  category: pick(['Service', 'Timeliness', 'Equipment', 'Pricing', 'App']),
}));

export const staff = Array.from({ length: 8 }, (_, i) => ({
  id: `STF-${1100 + i}`,
  name: name(),
  role: pick(['Super admin', 'Ops manager', 'Dispatcher', 'Support lead', 'Finance', 'Analyst']),
  email: `ops${i}@ambigo.in`,
  lastActive: minsAgo(int(2, 5000)),
  status: pick(['active', 'active', 'invited', 'suspended']),
}));

export const audit = Array.from({ length: 16 }, (_, i) => ({
  id: `AUD-${1200 + i}`,
  actor: pick(['admin@ambigo.in', 'ops.manager', 'dispatcher1', 'system', 'finance']),
  action: pick(['booking.cancel', 'driver.approve', 'offer.broadcast', 'settings.update', 'hospital.create', 'user.block', 'refund.issue', 'sos.acknowledge', 'staff.invite', 'fare.update']),
  target: pick(['AMB-1042', 'DRV-204', 'OFR-512', 'appearance', 'HSP-403', 'USR-707', 'AMB-1051', 'SOS-800', 'STF-1103', 'ALS']),
  time: minsAgo(int(1, 3000)),
  ip: `10.${int(0, 40)}.${int(0, 255)}.${int(1, 254)}`,
}));

// ---- Navigation + backend mapping ----
export const NAV = [
  { group: 'Overview', items: [
    { id: 'dashboard', label: 'Dashboard', icon: 'IDashboard', ready: true, ep: 'POST /admin/dashboard/stats' },
    { id: 'livemap', label: 'Live Map', icon: 'IMap', ready: true, ep: 'GET /admin/fleet · WS /ws' },
  ]},
  { group: 'Operations', items: [
    { id: 'bookings', label: 'Bookings', icon: 'IBookings', ready: true, ep: 'POST /admin/rides/list' },
    { id: 'approvals', label: 'Approvals', icon: 'IApprovals', ready: true, ep: 'POST /admin/drivers/unverified/list · POST /admin/hospitals/pending/list' },
    { id: 'sos', label: 'SOS & Safety', icon: 'ISos', ready: true, ep: 'GET /admin/safety/alerts · POST /admin/safety/alerts/*' },
  ]},
  { group: 'Fleet', items: [
    { id: 'drivers', label: 'Drivers', icon: 'IDrivers', ready: true, ep: 'POST /admin/drivers/list' },
    { id: 'ambtypes', label: 'Ambulance Types', icon: 'IAmbulance', ready: true, ep: 'GET /admin/ambulance_types' },
    { id: 'hospitals', label: 'Hospitals', icon: 'IHospital', ready: true, ep: 'POST /shared/hospitals/list' },
    { id: 'onboarding', label: 'Onboarding', icon: 'IOnboarding', ready: true, ep: 'POST /admin/drivers/unverified/list/all' },
  ]},
  { group: 'Customers', items: [
    { id: 'users', label: 'Users', icon: 'IUsers', ready: true, ep: 'POST /admin/users/list' },
    { id: 'referrals', label: 'Referrals', icon: 'IReferrals', ready: true, ep: 'GET / POST /admin/referral/config' },
    { id: 'feedback', label: 'Feedback', icon: 'IFeedback', ready: true, ep: 'POST /admin/feedback/list' },
  ]},
  { group: 'Insights', items: [
    { id: 'analytics', label: 'Analytics', icon: 'IAnalytics', ready: true, ep: 'POST /admin/analytics/summary' },
    { id: 'cities', label: 'Hospital service areas', icon: 'ICities', ready: true, ep: 'POST /admin/hospital/cities/list' },
  ]},
  { group: 'Administration', items: [
    { id: 'pricing', label: 'Pricing Regions', icon: 'IRupee', ready: true, ep: 'GET /admin/regions · POST /admin/regions/prices' },
    { id: 'finance', label: 'Financial Ledger', icon: 'IWallet', ready: true, ep: 'POST /api/v2/admin/finance/summary · /ledger/transactions · /payments/list' },
    { id: 'staff', label: 'Staff & Roles', icon: 'IStaff', ready: true, ep: 'GET / POST /api/v2/admin/staff/list' },
    { id: 'audit', label: 'Audit Log', icon: 'IAudit', ready: true, ep: 'POST /api/v2/admin/audit-logs/list' },
    { id: 'settings', label: 'Settings', icon: 'ISettings', ready: true, ep: 'GET / POST /admin/pricing/settings' },
  ]},
];
export const ALL_PAGES = NAV.flatMap((g) => g.items);
export const pageMeta = (id) => ALL_PAGES.find((p) => p.id === id) || ALL_PAGES[0];