import React, { useState, useEffect, useMemo, useRef, useCallback, lazy, Suspense } from 'react';
import { AppShell } from '@astryxdesign/core/AppShell';
import { SideNav, SideNavSection, SideNavItem } from '@astryxdesign/core/SideNav';
import { TopNav } from '@astryxdesign/core/TopNav';
import { Button } from '@astryxdesign/core/Button';
import { IconButton } from '@astryxdesign/core/IconButton';
import { Text } from '@astryxdesign/core/Text';
import { Badge } from '@astryxdesign/core/Badge';
import { Avatar } from '@astryxdesign/core/Avatar';
import { Tooltip } from '@astryxdesign/core/Tooltip';
import { Dialog } from '@astryxdesign/core/Dialog';
import { TextInput } from '@astryxdesign/core/TextInput';
import { HStack } from '@astryxdesign/core/HStack';
import { VStack } from '@astryxdesign/core/VStack';
import { StackItem } from '@astryxdesign/core/Stack';
import { useStore } from './store.jsx';
import { Aurora, GlassCard, sound, useHaptic } from './ui.jsx';
import { api, setOnUnauthorized } from './api.js';
import { invalidateCachedPrefix } from './cache/db.js';
import { useCentrifugeChannel } from './adminSocket.js';
import * as I from './icons.jsx';
import { NAV, ALL_PAGES, pageMeta } from './data.js';
import Login from './Login.jsx';

const lazyNamed = (loader, name) => lazy(() => loader().then((m) => ({ default: m[name] })));

const Dashboard = lazy(() => import('./pages/Dashboard.jsx'));
const LiveMap = lazy(() => import('./pages/LiveMap.jsx'));
const Bookings = lazy(() => import('./pages/Bookings.jsx'));
const Approvals = lazy(() => import('./pages/Approvals.jsx'));
const Sos = lazyNamed(() => import('./pages/Operations.jsx'), 'Sos');
const Drivers = lazyNamed(() => import('./pages/Fleet.jsx'), 'Drivers');
const AmbTypes = lazyNamed(() => import('./pages/Fleet.jsx'), 'AmbTypes');
const Hospitals = lazyNamed(() => import('./pages/Fleet.jsx'), 'Hospitals');
const Onboarding = lazyNamed(() => import('./pages/Fleet.jsx'), 'Onboarding');
const Users = lazyNamed(() => import('./pages/Customers.jsx'), 'Users');
const Referrals = lazyNamed(() => import('./pages/Customers.jsx'), 'Referrals');
const Feedback = lazyNamed(() => import('./pages/Customers.jsx'), 'Feedback');
const Analytics = lazyNamed(() => import('./pages/Insights.jsx'), 'Analytics');
const Cities = lazyNamed(() => import('./pages/Insights.jsx'), 'Cities');
const PricingRegions = lazy(() => import('./pages/Pricing.jsx'));
const Finance = lazy(() => import('./pages/Finance.jsx'));
const Staff = lazyNamed(() => import('./pages/Admin.jsx'), 'Staff');
const Audit = lazy(() => import('./pages/Audit.jsx'));
const Settings = lazyNamed(() => import('./pages/Admin.jsx'), 'Settings');

const PAGES = {
  dashboard: Dashboard, livemap: LiveMap, bookings: Bookings, approvals: Approvals,
  sos: Sos, drivers: Drivers, ambtypes: AmbTypes, hospitals: Hospitals,
  onboarding: Onboarding, users: Users, referrals: Referrals, feedback: Feedback,
  analytics: Analytics, cities: Cities, pricing: PricingRegions, finance: Finance,
  staff: Staff, audit: Audit, settings: Settings,
};

function Logo({ size = 34 }) {
  return (
    <span style={{ display: 'inline-flex', width: size, height: size, borderRadius: 11, alignItems: 'center', justifyContent: 'center', background: 'linear-gradient(140deg, hsl(var(--lg-hue) 95% 60%), hsl(calc(var(--lg-hue) + 28) 92% 52%))', boxShadow: 'inset 0 1px 0 rgba(255,255,255,0.5), 0 6px 18px -6px hsl(var(--lg-hue) 90% 50% / 0.7)', flexShrink: 0 }}>
      <svg width={size * 0.62} height={size * 0.62} viewBox="0 0 24 24" fill="none" stroke="#fff" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round"><path d="M3 12h3l2-5 4 10 2-5h7" /></svg>
    </span>
  );
}

function NavContent({ onNavigate }) {
  const { view, navigate, badges } = useStore();
  const liveBadge = { sos: 0, approvals: badges.approvals, bookings: badges.bookings };
  const go = (id) => { navigate(id); onNavigate?.(); };
  return (
    <SideNav
      header={<HStack vAlign="center" padding={3} style={{ padding: '18px 16px', gap: 'clamp(8px, 1vw + 5px, 16px)' }}><Logo /><VStack gap={0}><Text weight="bold" style={{ letterSpacing: '-0.02em', fontSize: 17 }}>Ambigo</Text><Text type="supporting" size="sm" style={{ fontSize: 11 }}>Ops Console</Text></VStack></HStack>}
      footer={<HStack gap={2} vAlign="center" style={{ padding: '12px 16px', borderTop: '1px solid var(--color-border)' }}><Text type="supporting" size="sm">Admin operations</Text></HStack>}>
      {NAV.map((g) => (
        <SideNavSection key={g.group} title={g.group}>
          {g.items.map((item) => {
            const Icon = I[item.icon] || I.IGrid;
            const badge = liveBadge[item.id] ?? item.badge;
            return (
              <SideNavItem key={item.id} data-nav={item.id} label={item.label} icon={<Icon size={18} />} isSelected={view === item.id} onClick={() => go(item.id)}
                endContent={badge ? <span className="lg-nav-badge" style={item.id === 'sos' ? { background: 'var(--color-background-error)', color: 'var(--color-error)' } : undefined}>{badge}</span> : (!item.ready ? <span title="Needs backend endpoint" style={{ width: 6, height: 6, borderRadius: 3, background: 'var(--color-warning)', display: 'inline-block' }} /> : null)} />
            );
          })}
        </SideNavSection>
      ))}
    </SideNav>
  );
}

function CommandPalette() {
  const { paletteOpen, setPaletteOpen, navigate, mode, toggleMode, appearance, patchAppearance, setIntent } = useStore();
  const [q, setQ] = useState('');
  const [idx, setIdx] = useState(0);
  const listRef = useRef(null);

  const items = useMemo(() => {
    const actions = [
      { id: 'a-theme', label: `Switch to ${mode === 'dark' ? 'light' : 'dark'} mode`, hint: 'Appearance', icon: mode === 'dark' ? 'ISun' : 'IMoon', run: toggleMode },
      { id: 'a-sound', label: appearance.sound ? 'Mute interface sound' : 'Unmute interface sound', hint: 'Appearance', icon: appearance.sound ? 'IVolumeMute' : 'IVolume', run: () => patchAppearance({ sound: !appearance.sound }) },
      { id: 'a-rand', label: 'Randomize appearance', hint: 'Appearance', icon: 'IZap', run: () => patchAppearance({ hue: Math.floor(Math.random() * 360), blur: 12 + Math.floor(Math.random() * 26) }) },
      { id: 'a-settings', label: 'Open settings', hint: 'Administration', icon: 'ISettings', run: () => navigate('settings') },
    ];
    const pages = ALL_PAGES.map((p) => ({ id: p.id, label: p.label, hint: NAV.find((g) => g.items.includes(p))?.group || 'Page', icon: p.icon, run: () => navigate(p.id) }));
    const all = [...actions, ...pages];
    const s = q.trim().toLowerCase();
    return s ? all.filter((it) => it.label.toLowerCase().includes(s) || it.hint.toLowerCase().includes(s)) : all;
  }, [q, mode, appearance.sound, navigate, toggleMode, patchAppearance, setIntent]);

  useEffect(() => { setIdx(0); }, [q]);
  useEffect(() => { if (!paletteOpen) setQ(''); }, [paletteOpen]);
  useEffect(() => { const el = listRef.current?.querySelector(`[data-i="${idx}"]`); el?.scrollIntoView({ block: 'nearest', behavior: 'smooth' }); }, [idx]);

  const exec = (it) => { if (!it) return; it.run(); setPaletteOpen(false); sound.play('open'); };
  const onKey = (e) => {
    if (e.key === 'ArrowDown') { e.preventDefault(); setIdx((i) => Math.min(i + 1, items.length - 1)); sound.play('tap'); }
    else if (e.key === 'ArrowUp') { e.preventDefault(); setIdx((i) => Math.max(i - 1, 0)); sound.play('tap'); }
    else if (e.key === 'Enter') { e.preventDefault(); exec(items[idx]); }
  };

  return (
    <Dialog isOpen={paletteOpen} onOpenChange={(v) => { if (!v) setPaletteOpen(false); }} width={580} purpose="form" label="Command palette">
      <VStack gap={0}>
        <div style={{ padding: '6px 6px 10px', borderBottom: '1px solid var(--color-border)' }}>
          <TextInput label="Search commands" isLabelHidden hasAutoFocus value={q} onChange={setQ} onKeyDown={onKey} placeholder="Search pages and actions…" startIcon={<I.ISearch size={18} />} size="lg" width="100%" />
        </div>
        <div ref={listRef} className="lg-scroll" style={{ maxHeight: 380, overflowY: 'auto', padding: 6 }}>
          {items.length === 0 && <div style={{ padding: 32, textAlign: 'center' }}><Text type="supporting">No matches for “{q}”.</Text></div>}
          {items.map((it, i) => {
            const Icon = I[it.icon] || I.IGrid;
            const sel = i === idx;
            return (
              <button key={it.id} data-i={i} type="button" className="lg-cmd-row" onClick={() => exec(it)} onMouseEnter={() => setIdx(i)}
                style={{ display: 'flex', alignItems: 'center', gap: 12, width: '100%', padding: '10px 12px', borderRadius: 12, border: 0, cursor: 'pointer', font: 'inherit', textAlign: 'left', background: sel ? 'var(--color-accent-muted)' : 'transparent', color: 'var(--color-text-primary)', transition: 'background-color 160ms var(--lg-spring), scale 220ms var(--lg-spring)' }}>
                <span style={{ display: 'inline-flex', color: sel ? 'var(--color-text-accent)' : 'var(--color-text-secondary)' }}><Icon size={18} /></span>
                <StackItem size="fill"><Text size="sm" weight={sel ? 'semibold' : 'normal'}>{it.label}</Text></StackItem>
                <Text type="supporting" size="sm" style={{ fontSize: 11 }}>{it.hint}</Text>
                {sel && <span style={{ display: 'inline-flex', color: 'var(--color-text-accent)' }}><I.IArrowRight size={15} /></span>}
              </button>
            );
          })}
        </div>
        <HStack gap={3} vAlign="center" style={{ padding: '8px 14px', borderTop: '1px solid var(--color-border)' }}>
          <Text type="supporting" size="sm" style={{ fontSize: 11 }}><kbd className="lg-kbd">↑</kbd> <kbd className="lg-kbd">↓</kbd> navigate</Text>
          <Text type="supporting" size="sm" style={{ fontSize: 11 }}><kbd className="lg-kbd">↵</kbd> open</Text>
          <StackItem size="fill" />
          <Text type="supporting" size="sm" style={{ fontSize: 11 }}><kbd className="lg-kbd">esc</kbd> close</Text>
        </HStack>
      </VStack>
    </Dialog>
  );
}

export default function App() {
  const { view, mode, toggleMode, appearance, patchAppearance, setPaletteOpen, navigate, setIntent, token, login, logout, setBadges, currentUser, isSuperAdmin } = useStore();
  const [mobileOpen, setMobileOpen] = useState(false);
  const mainRef = useRef(null);
  const rubberRef = useRef(null);
  const Page = PAGES[view] || Dashboard;
  const meta = pageMeta(view);
  const preview = !meta.ready && view !== 'settings';

  useEffect(() => { setOnUnauthorized(logout); }, [logout]);

  // Live nav badges: pending approval queues + active rides. Initialized once and
  // updated via Centrifuge admin:* events instead of continuous 30s polling.
  const loadBadges = useCallback(async () => {
    if (!token) return;
    try {
      const [drvCount, hospCount, ongoing] = await Promise.all([
        api('/api/v2/admin/drivers/unverified/counter'),
        api('/api/v2/admin/hospitals/pending/counter'),
        api('/api/v2/admin/rides/ongoing/count', { method: 'GET' }),
      ]);
      setBadges({
        approvals: (parseInt(drvCount, 10) || 0) + (hospCount && typeof hospCount.count === 'number' ? hospCount.count : 0),
        bookings: typeof ongoing?.total === 'number' ? ongoing.total : 0,
      });
    } catch { /* keep last known counts */ }
  }, [token, setBadges]);

  useEffect(() => {
    if (!token) return;
    loadBadges();
    window.addEventListener('ambigo-approvals-refresh', loadBadges);
    return () => { window.removeEventListener('ambigo-approvals-refresh', loadBadges); };
  }, [token, loadBadges]);

  const onGlobalActivity = useCallback((message) => {
    if (message?.type !== 'ADMIN_ACTIVITY') return;
    const ch = message.payload?.channel;
    if (['ride:requested', 'ride:accepted', 'ride:arrived', 'ride:started', 'ride:completed', 'ride:cancelled'].includes(ch)) {
      invalidateCachedPrefix('analytics:');
      loadBadges();
    }
  }, [loadBadges]);

  const onApprovalQueueEvent = useCallback(() => {
    invalidateCachedPrefix('drivers:');
    invalidateCachedPrefix('onboarding:');
    loadBadges();
  }, [loadBadges]);

  useCentrifugeChannel(token ? 'admin:activity' : null, onGlobalActivity, loadBadges);
  useCentrifugeChannel(token ? 'admin:approvals' : null, onApprovalQueueEvent, loadBadges);

  useEffect(() => {
    const onKey = (e) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') { e.preventDefault(); setPaletteOpen(true); sound.play('open'); }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [setPaletteOpen]);

  useEffect(() => { if (mainRef.current) mainRef.current.scrollTo({ top: 0, behavior: 'instant' }); }, [view]);

  // ── True iOS Physical Rubber-Band & Fluid Stretch Physics ──
  // Based on Apple's UIScrollView tension equations & WWDC Fluid Interfaces.
  // 1. Direct manipulation: wheel & touch overscroll stretches content with log resistance.
  // 2. Physical volume preservation: vertical stretch (scaleY) with horizontal pinch (scaleX).
  // 3. Fluid spring release: mass-spring-damper solver with overshoot bounce on release.
  // 4. 100% interruptible: catch current velocity/position if new gesture arrives.
  useEffect(() => {
    const scrollEl = mainRef.current;
    const contentEl = rubberRef.current;
    if (!scrollEl || !contentEl) return;

    let rawDisplacement = 0;
    let currentRubberY = 0;
    let wheelTimer = null;
    let springRaf = null;
    let hasPlayedHaptic = false;

    const D = 65;   // Refined, subtle Apple resistance depth
    const c = 0.85; // Taut elastic tension coefficient

    // Apple's UIScrollView rubber-band formula
    const calcRubberY = (d) => {
      const sign = Math.sign(d);
      const abs = Math.abs(d);
      return sign * (1 - (1 / ((abs * c / D) + 1))) * D;
    };

    // Inverse Apple formula to seed displacement smoothly on interruption
    const invRubberY = (r) => {
      const sign = Math.sign(r);
      const abs = Math.abs(r);
      if (abs >= D) return sign * 500;
      return sign * ((D / (D - abs) - 1) * D) / c;
    };

    const renderRubber = (y) => {
      currentRubberY = y;
      if (Math.abs(y) < 0.15) {
        contentEl.style.transform = '';
        contentEl.style.transformOrigin = '';
        contentEl.classList.remove('lg-rubber-active');
        hasPlayedHaptic = false;
        return;
      }
      contentEl.classList.add('lg-rubber-active');
      const sign = Math.sign(y);
      // Subtle Apple volume preservation: micro-stretch (max 2.8%)
      const stretch = Math.min(Math.abs(y) * 0.0006, 0.028);
      const scaleY = 1 + stretch;
      const scaleX = 1 - stretch * 0.15;
      const origin = sign >= 0 ? 'top center' : 'bottom center';

      contentEl.style.transformOrigin = origin;
      contentEl.style.transform = `translate3d(0, ${y.toFixed(2)}px, 0) scale3d(${scaleX.toFixed(4)}, ${scaleY.toFixed(4)}, 1)`;

      if (!hasPlayedHaptic && Math.abs(y) > 18) {
        sound.play('tap');
        hasPlayedHaptic = true;
      }
    };

    // Spring solver: crisp Apple Butterworth response (fast, snappy return in ~150ms)
    const startSpring = (initialVel = 0) => {
      if (springRaf) cancelAnimationFrame(springRaf);
      let pos = currentRubberY;
      let vel = initialVel;
      const stiffness = 580; // High stiffness for quick snap
      const damping = 34;    // Optimal damping (ζ ≈ 0.707) for minimal overshoot
      const mass = 1;
      let lastT = performance.now();

      const tick = (now) => {
        const dt = Math.min((now - lastT) / 1000, 0.024);
        lastT = now;

        const fSpring = -stiffness * pos;
        const fDamper = -damping * vel;
        const accel = (fSpring + fDamper) / mass;

        vel += accel * dt;
        pos += vel * dt;

        if (Math.abs(pos) < 0.3 && Math.abs(vel) < 3) {
          renderRubber(0);
          rawDisplacement = 0;
          springRaf = null;
          return;
        }

        renderRubber(pos);
        springRaf = requestAnimationFrame(tick);
      };

      springRaf = requestAnimationFrame(tick);
    };

    // Dialogs and drawers live in the DOM under scrollEl, so their events bubble here too.
    const ownedByInnerScroller = (target, dy) => {
      for (let n = target; n && n !== scrollEl; n = n.parentElement) {
        if (n.tagName === 'DIALOG') return true;
        if (n.scrollHeight > n.clientHeight && /auto|scroll/.test(getComputedStyle(n).overflowY)
          && (dy < 0 ? n.scrollTop > 0 : n.scrollTop + n.clientHeight < n.scrollHeight - 1)) return true;
      }
      return false;
    };

    // ── Wheel handling (Trackpad & Mouse wheel) ──
    const onWheel = (e) => {
      if (rawDisplacement === 0 && ownedByInnerScroller(e.target, e.deltaY)) return;
      const atTop = scrollEl.scrollTop <= 0;
      const atBottom = scrollEl.scrollTop + scrollEl.clientHeight >= scrollEl.scrollHeight - 1;

      const overTop = atTop && e.deltaY < 0;
      const overBottom = atBottom && e.deltaY > 0;

      if (overTop || overBottom || rawDisplacement !== 0) {
        // Taut wheel accumulation (0.35x resistance)
        const stepDelta = -e.deltaY * 0.35;

        // If returning back to zero boundary, smoothly clear rubber-band
        if (rawDisplacement > 0 && e.deltaY > 0) {
          rawDisplacement += stepDelta;
          if (rawDisplacement <= 0) {
            rawDisplacement = 0;
            renderRubber(0);
            return;
          }
        } else if (rawDisplacement < 0 && e.deltaY < 0) {
          rawDisplacement += stepDelta;
          if (rawDisplacement >= 0) {
            rawDisplacement = 0;
            renderRubber(0);
            return;
          }
        } else {
          rawDisplacement += stepDelta;
        }

        if (springRaf) {
          cancelAnimationFrame(springRaf);
          springRaf = null;
        }

        e.preventDefault();

        // Prevent dragging in the wrong direction once settled
        if (atTop && rawDisplacement < 0 && scrollEl.scrollTop <= 0) rawDisplacement = 0;
        if (atBottom && rawDisplacement > 0 && scrollEl.scrollTop >= scrollEl.scrollHeight - scrollEl.clientHeight - 1) rawDisplacement = 0;

        renderRubber(calcRubberY(rawDisplacement));

        clearTimeout(wheelTimer);
        wheelTimer = setTimeout(() => {
          startSpring(0);
        }, 28);
      }
    };

    // ── Touch drag handling (Touchscreen devices only) ──
    // Desktop mouse uses wheel/trackpad. Touch devices (iOS, Android) drag to rubber-band.
    let isTouchActive = false;
    let isTouchDragging = false;
    let touchStartY = 0;
    let lastTouchY = 0;
    let lastTouchTime = 0;
    let touchReleaseVel = 0;

    const onPointerDown = (e) => {
      // ONLY trigger drag on touch devices when finger is pressed down!
      if (e.pointerType !== 'touch' || e.target.closest?.('dialog')) return;
      isTouchActive = true;
      isTouchDragging = false;
      touchStartY = e.clientY;
      lastTouchY = e.clientY;
      lastTouchTime = performance.now();
      touchReleaseVel = 0;
      if (springRaf) {
        cancelAnimationFrame(springRaf);
        springRaf = null;
        rawDisplacement = invRubberY(currentRubberY);
      }
    };

    const onPointerMove = (e) => {
      // Never run unless touch is actively pressed down
      if (!isTouchActive) return;

      const now = performance.now();
      const dt = Math.max((now - lastTouchTime) / 1000, 0.001);
      const dy = e.clientY - lastTouchY;
      touchReleaseVel = (dy / dt) * 0.25; // record handoff velocity
      lastTouchY = e.clientY;
      lastTouchTime = now;

      const atTop = scrollEl.scrollTop <= 0;
      const atBottom = scrollEl.scrollTop + scrollEl.clientHeight >= scrollEl.scrollHeight - 1;
      const totalDelta = e.clientY - touchStartY;

      if ((atTop && totalDelta > 6) || (atBottom && totalDelta < -6) || isTouchDragging) {
        isTouchDragging = true;
        rawDisplacement = totalDelta;
        renderRubber(calcRubberY(rawDisplacement));
      }
    };

    const onPointerEnd = () => {
      if (!isTouchActive) return;
      isTouchActive = false;
      if (isTouchDragging) {
        isTouchDragging = false;
        startSpring(touchReleaseVel);
      }
    };

    // Normal scroll event: just pauses aurora orb raster during active scrolling
    let scrollPauseTimer;
    let isScrolling = false;
    const html = document.documentElement;

    const onScroll = () => {
      if (!isScrolling) {
        isScrolling = true;
        html.classList.add('lg-scrolling');
      }
      clearTimeout(scrollPauseTimer);
      scrollPauseTimer = setTimeout(() => {
        isScrolling = false;
        html.classList.remove('lg-scrolling');
      }, 150);
    };

    scrollEl.addEventListener('wheel', onWheel, { passive: false });
    scrollEl.addEventListener('pointerdown', onPointerDown, { passive: true });
    window.addEventListener('pointermove', onPointerMove, { passive: true });
    window.addEventListener('pointerup', onPointerEnd, { passive: true });
    window.addEventListener('pointercancel', onPointerEnd, { passive: true });
    scrollEl.addEventListener('scroll', onScroll, { passive: true });

    return () => {
      scrollEl.removeEventListener('wheel', onWheel);
      scrollEl.removeEventListener('pointerdown', onPointerDown);
      window.removeEventListener('pointermove', onPointerMove);
      window.removeEventListener('pointerup', onPointerEnd);
      window.removeEventListener('pointercancel', onPointerEnd);
      scrollEl.removeEventListener('scroll', onScroll);
      clearTimeout(wheelTimer);
      clearTimeout(scrollPauseTimer);
      if (springRaf) cancelAnimationFrame(springRaf);
      html.classList.remove('lg-scrolling');
    };
  }, [view]);

  const vars = {
    '--lg-hue': appearance.hue,
    '--lg-blur': `${appearance.blur}px`,
    '--lg-alpha': appearance.alpha,
    '--lg-motion': appearance.motion <= 0 ? 0.0001 : appearance.motion,
    '--lg-grain': appearance.grain,
    '--lg-accent': `hsl(${appearance.hue} 96% 62%)`,
    '--lg-accent-soft': `hsl(${appearance.hue} 96% 62% / 0.16)`,
  };

  const soundBtn = (
    <Tooltip content={appearance.sound ? 'Mute sound' : 'Unmute sound'}>
      <IconButton label={appearance.sound ? 'Mute sound' : 'Unmute sound'} icon={appearance.sound ? <I.IVolume size={18} /> : <I.IVolumeMute size={18} />} variant="ghost" onClick={() => { patchAppearance({ sound: !appearance.sound }); if (!appearance.sound) sound.play('toggle'); }} />
    </Tooltip>
  );
  const themeBtn = (
    <Tooltip content={mode === 'dark' ? 'Light mode' : 'Dark mode'}>
      <IconButton label="Toggle theme" icon={mode === 'dark' ? <I.ISun size={18} /> : <I.IMoon size={18} />} variant="ghost" onClick={toggleMode} />
    </Tooltip>
  );

  if (!token) return <Login onLogin={login} />;

  return (
    <div id="lg-root" style={vars}>
      <Aurora />
      <div className="lg-shell">
        <AppShell
          height="fill"
          variant="wash"
          sideNav={<NavContent />}
          mobileNav={{ hasToggle: true, isOpen: mobileOpen, onOpenChange: setMobileOpen, breakpoint: 'md', content: <NavContent onNavigate={() => setMobileOpen(false)} /> }}
          topNav={
            <TopNav
              label="Primary"
              heading={<HStack gap={2} vAlign="center"><Text weight="semibold" style={{ fontSize: 15 }}>{meta.label}</Text>{!meta.ready && <Badge label="Planned" variant="warning" />}</HStack>}
              centerContent={
                <button type="button" className="lg-search-trigger lg-hide-mobile" onClick={() => { setPaletteOpen(true); sound.play('open'); }}>
                  <I.ISearch size={16} /><span>Search pages, actions…</span><kbd className="lg-kbd">⌘K</kbd>
                </button>
              }
              endContent={
                <HStack gap={1} vAlign="center">
                  <span className="lg-show-mobile"><IconButton label="Search" icon={<I.ISearch size={18} />} variant="ghost" onClick={() => { setPaletteOpen(true); sound.play('open'); }} /></span>
                  {themeBtn}
                  {soundBtn}
                  <span className="lg-hide-mobile" style={{ position: 'relative', display: 'inline-flex' }}>
                    <Tooltip content="Safety preview — live alerts are not connected">
                      <IconButton label="Safety preview" icon={<I.IBell size={18} />} variant="ghost" onClick={() => navigate('sos')} />
                    </Tooltip>
                  </span>
                  <Tooltip content="Sign out">
                    <IconButton label="Sign out" icon={<I.ILogout size={18} />} variant="ghost" onClick={() => { sound.play('toggle'); logout(); }} />
                  </Tooltip>
                  <Tooltip content={`${currentUser?.name || currentUser?.username || 'Administrator'} · ${isSuperAdmin ? 'Super Admin' : 'Admin'}`}>
                    <HStack gap={1.5} vAlign="center" style={{ marginLeft: 6, padding: '3px 8px 3px 4px', borderRadius: 20, background: 'var(--color-background-muted)' }}>
                      <Avatar name={currentUser?.name || currentUser?.username || 'Admin'} size="sm" shape="rounded" status={<span className="lg-live-dot" style={{ width: 7, height: 7 }} />} />
                      <VStack gap={0} className="lg-hide-mobile">
                        <Text size="sm" weight="medium" style={{ fontSize: 12, lineHeight: 1.2 }}>{currentUser?.name || currentUser?.username || 'Admin'}</Text>
                        <Text type="supporting" size="sm" style={{ fontSize: 10 }}>{isSuperAdmin ? 'Super Admin' : 'Admin'}</Text>
                      </VStack>
                      <Badge label={isSuperAdmin ? 'Super' : 'Admin'} variant={isSuperAdmin ? 'purple' : 'info'} size="sm" />
                    </HStack>
                  </Tooltip>
                </HStack>
              } />
          }>
          <div ref={mainRef} className="lg-main-scroll lg-scroll" style={{ padding: '24px clamp(16px, 3vw, 32px) 64px' }}>
            <div ref={rubberRef} className="lg-rubber-canvas">
              <div key={view} className="lg-page">
                {!meta.ready && <div role="note" className="lg-glass" style={{ padding: 16, marginBottom: 20, border: '1px solid var(--color-warning)', borderRadius: 16 }}><Text weight="semibold">{preview ? 'Design preview — sample data only' : 'Local appearance settings'}</Text><br /><Text size="sm">{preview ? 'This page is not connected to operational data. Preview controls are disabled; no real alerts, metrics or staff changes are shown.' : 'Appearance changes affect this browser only. Dispatch and notification settings below are previews, not backend configuration.'}</Text></div>}
                <div inert={preview || undefined}>
                  <Suspense fallback={<GlassCard padding={5}><Text type="supporting" role="status">Loading view…</Text></GlassCard>}>
                    <Page />
                  </Suspense>
                </div>
              </div>
            </div>
          </div>
        </AppShell>
      </div>
      <CommandPalette />
    </div>
  );
}