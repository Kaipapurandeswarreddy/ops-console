import React, { createContext, useContext, useState, useEffect, useCallback } from 'react';
import { flushSync } from 'react-dom';
import * as seed from './data.js';
import { sound } from './ui.jsx';
import { getToken, setToken as persistToken, clearToken, api } from './api.js';
import { resetCentrifugeClient } from './adminSocket.js';
import { clearOpsCache } from './cache/db.js';

const StoreContext = createContext(null);
const USER_KEY = 'ambigo_ops_user';

function getStoredUser() {
  try {
    const raw = localStorage.getItem(USER_KEY);
    return raw ? JSON.parse(raw) : null;
  } catch {
    return null;
  }
}

export function StoreProvider({ children }) {
  const [view, setView] = useState('dashboard');
  const [mode, setMode] = useState('dark');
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

  const navigate = useCallback((id) => {
    setView((prev) => {
      if (prev !== id) sound.play('tap');
      return id;
    });
  }, []);

  const logout = useCallback(() => {
    resetCentrifugeClient();
    clearToken();
    try { localStorage.removeItem(USER_KEY); } catch {}
    clearOpsCache();
    setTokenState(null);
    setCurrentUser(null);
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