import React, { createContext, useContext, useState, useEffect, useCallback } from 'react';
import { flushSync } from 'react-dom';
import * as seed from './data.js';
import { sound } from './ui.jsx';
import { getToken, setToken as persistToken, clearToken, api } from './api.js';
import { resetCentrifugeClient } from './adminSocket.js';
import { clearOpsCache } from './cache/db.js';

const StoreContext = createContext(null);
const USER_KEY = 'ambigo_ops_user';
const VIEW_KEY = 'ambigo_ops_view';
const MODE_KEY = 'ambigo_ops_mode';
const VALID_VIEWS = new Set(seed.ALL_PAGES.map((p) => p.id));

const BASE_PATH = (import.meta.env.BASE_URL || '/').replace(/\/+$/, '');

function getInitialMode() {
  try {
    const stored = localStorage.getItem(MODE_KEY);
    if (stored === 'light' || stored === 'dark') return stored;
  } catch {}
  return 'dark';
}

function parseViewFromPath() {
  if (typeof window === 'undefined') return null;
  let path = window.location.pathname.replace(/\/+$/, '');
  if (BASE_PATH && path.startsWith(BASE_PATH)) path = path.slice(BASE_PATH.length);
  const raw = path.replace(/^\/+/, '').trim();
  return VALID_VIEWS.has(raw) ? raw : null;
}

function getInitialView() {
  const fromPath = parseViewFromPath();
  if (fromPath) return fromPath;
  try {
    const stored = sessionStorage.getItem(VIEW_KEY);
    if (stored && VALID_VIEWS.has(stored)) return stored;
  } catch {}
  return 'dashboard';
}

function getStoredUser() {
  try {
    const raw = localStorage.getItem(USER_KEY);
    return raw ? JSON.parse(raw) : null;
  } catch {
    return null;
  }
}

export function StoreProvider({ children }) {
  const [view, setView] = useState(getInitialView);
  const [mode, setMode] = useState(getInitialMode);
  const [paletteOpen, setPaletteOpen] = useState(false);
  const [intent, setIntent] = useState(null);
  const [appearance, setAppearance] = useState({ hue: 22, blur: 26, alpha: 1, motion: 1, grain: 1, sound: true });
  const [token, setTokenState] = useState(() => getToken());
  const [currentUser, setCurrentUser] = useState(getStoredUser);
  const [badges, setBadges] = useState({ approvals: 0, bookings: 0 });

  const [bookings, setBookings] = useState(seed.bookings);
  const [approvals, setApprovals] = useState(seed.approvals);
  const [drivers, setDrivers] = useState(seed.drivers);
  const [hospitals, setHospitals] = useState(seed.hospitals);
  const [onboarding, setOnboarding] = useState(seed.onboarding);
  const [users, setUsers] = useState(seed.users);
  const [sosAlerts, setSosAlerts] = useState(seed.sosAlerts);
  const [referrals, setReferrals] = useState(seed.referrals);
  const [feedback, setFeedback] = useState(seed.feedback);
  const [staff, setStaff] = useState(seed.staff);
  const [ambTypes, setAmbTypes] = useState(seed.ambulanceTypes);

  useEffect(() => { sound.setEnabled(appearance.sound); }, [appearance.sound]);

  useEffect(() => {
    try { localStorage.setItem(MODE_KEY, mode); } catch {}
  }, [mode]);

  useEffect(() => {
    if (typeof window === 'undefined') return;
    const expectedPath = `${BASE_PATH}/${view}`;
    if (window.location.pathname !== expectedPath) {
      window.history.replaceState(null, '', expectedPath);
    }
    try { sessionStorage.setItem(VIEW_KEY, view); } catch {}
  }, [view]);

  useEffect(() => {
    if (typeof window === 'undefined') return;
    const onPopState = () => {
      const next = parseViewFromPath();
      if (next) {
        setView(next);
        try { sessionStorage.setItem(VIEW_KEY, next); } catch {}
      }
    };
    window.addEventListener('popstate', onPopState);
    return () => window.removeEventListener('popstate', onPopState);
  }, []);

  const navigate = useCallback((id) => {
    const target = VALID_VIEWS.has(id) ? id : 'dashboard';
    setView((prev) => {
      if (prev !== target) sound.play('tap');
      return target;
    });
    const nextPath = `${BASE_PATH}/${target}`;
    if (typeof window !== 'undefined' && window.location.pathname !== nextPath) {
      window.history.pushState(null, '', nextPath);
    }
    try { sessionStorage.setItem(VIEW_KEY, target); } catch {}
  }, []);

  const logout = useCallback(() => {
    resetCentrifugeClient();
    clearToken();
    try {
      localStorage.removeItem(USER_KEY);
      sessionStorage.removeItem(VIEW_KEY);
    } catch {}
    if (typeof window !== 'undefined') {
      window.history.replaceState(null, '', `${BASE_PATH}/dashboard`);
    }
    clearOpsCache();
    setTokenState(null);
    setCurrentUser(null);
    setView('dashboard');
  }, []);

  const login = useCallback((t, userObj) => {
    persistToken(t);
    setTokenState(t);
    if (userObj) {
      setCurrentUser(userObj);
      try { localStorage.setItem(USER_KEY, JSON.stringify(userObj)); } catch {}
    }
  }, []);

  useEffect(() => {
    if (!token) return;
    let active = true;
    const controller = new AbortController();
    api('/api/v2/admin/me', { method: 'GET', signal: controller.signal })
      .then((data) => {
        if (!active || !data) return;
        setCurrentUser(data);
        try { localStorage.setItem(USER_KEY, JSON.stringify(data)); } catch {}
      })
      .catch((err) => {
        if (!active) return;
        if (err?.name === 'AbortError') return;
        if (err?.status === 401) {
          logout();
        }
      });
    return () => { active = false; controller.abort(); };
  }, [token, logout]);

  const patchAppearance = useCallback((patch) => setAppearance((a) => ({ ...a, ...patch })), []);
  const toggleMode = useCallback(() => {
    const apply = () => { setMode((m) => (m === 'dark' ? 'light' : 'dark')); sound.play('toggle'); };
    const still = appearance.motion < 0.05 || window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    if (!still && typeof document.startViewTransition === 'function') {
      document.startViewTransition(() => flushSync(apply));
    } else {
      apply();
    }
  }, [appearance.motion]);

  const value = {
    view, navigate, mode, toggleMode, paletteOpen, setPaletteOpen,
    intent, setIntent,
    appearance, setAppearance, patchAppearance,
    token, login, logout,
    user: currentUser, currentUser,
    role: currentUser?.role || 'admin',
    isSuperAdmin: currentUser?.role === 'super_admin',
    badges, setBadges,
    bookings, setBookings, approvals, setApprovals, drivers, setDrivers,
    hospitals, setHospitals, onboarding, setOnboarding,
    users, setUsers, sosAlerts, setSosAlerts, referrals, setReferrals,
    feedback, setFeedback, staff, setStaff, ambTypes, setAmbTypes,
  };
  return <StoreContext.Provider value={value}>{children}</StoreContext.Provider>;
}

export const useStore = () => useContext(StoreContext);