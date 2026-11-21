import puppeteer from 'puppeteer-core';
import fs from 'node:fs';

const CHROME = 'C:/Users/puran/.cache/puppeteer/chrome-headless-shell/win64-148.0.7778.167/chrome-headless-shell-win64/chrome-headless-shell.exe';
const URL = process.env.QA_URL || 'http://localhost:5180/';
const W = parseInt(process.env.QA_W || '1440', 10);
const H = parseInt(process.env.QA_H || '900', 10);
const TAG = process.env.QA_TAG || 'desktop';
const DIR = `qa/tour/${TAG}`;
fs.mkdirSync(DIR, { recursive: true });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const MOBILE = W < 768;

const browser = await puppeteer.launch({ executablePath: CHROME, headless: true, args: ['--no-sandbox', '--disable-setuid-sandbox', '--force-color-profile=srgb', '--font-render-hinting=none'] });
const page = await browser.newPage();
await page.setViewport({ width: W, height: H, deviceScaleFactor: 2 });
const errors = [], warns = [];
page.on('pageerror', (e) => errors.push('PAGEERROR: ' + e.message));
page.on('console', (m) => { const t = m.type(); if (t === 'error') errors.push('[console.error] ' + m.text()); else if (t === 'warning') warns.push(m.text()); });
page.on('requestfailed', (r) => errors.push('REQFAIL: ' + r.url() + ' ' + (r.failure()?.errorText || '')));

const results = [];
const log = (name, ok, detail = '') => { results.push({ name, ok, detail }); console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${detail ? '  — ' + detail : ''}`); };

async function overflow() {
  return page.evaluate(() => {
    const de = document.documentElement;
    const main = document.querySelector('.lg-main-scroll');
    return { docOver: de.scrollWidth - de.clientWidth, mainOver: main ? main.scrollWidth - main.clientWidth : 0, heading: document.querySelector('h2')?.textContent || '' };
  });
}
async function goto(id, label) {
  if (MOBILE) {
    await page.evaluate(() => { const b = [...document.querySelectorAll('button')].find((e) => e.getAttribute('aria-label') === 'Search'); b?.click(); });
    await sleep(350);
    await page.evaluate((l) => { const i = document.querySelector('input[placeholder="Search pages and actions…"]'); if (i) { const set = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value').set; set.call(i, l); i.dispatchEvent(new Event('input', { bubbles: true })); } }, label);
    await sleep(250);
    await page.keyboard.press('Enter');
  } else {
    await page.evaluate((i) => { const els = [...document.querySelectorAll(`[data-nav="${i}"]`)]; const v = els.find((e) => e.offsetParent !== null) || els[0]; v?.click(); }, id);
  }
  await sleep(650);
}

await page.goto(URL, { waitUntil: 'networkidle0', timeout: 30000 });
await sleep(1500);

const PAGES = [
  ['dashboard', 'Dashboard'], ['livemap', 'Live Map'], ['bookings', 'Bookings'], ['approvals', 'Approvals'],
  ['offers', 'Dispatch Offers'], ['sos', 'SOS & Safety'], ['drivers', 'Drivers'], ['ambtypes', 'Ambulance Types'],
  ['hospitals', 'Hospitals'], ['onboarding', 'Onboarding'], ['users', 'Users'], ['referrals', 'Referrals'],
  ['feedback', 'Feedback'], ['analytics', 'Analytics'], ['cities', 'Cities'], ['staff', 'Staff & Roles'],
  ['audit', 'Audit Log'], ['settings', 'Settings'],
];
const SHOT = new Set(['dashboard', 'bookings', 'livemap', 'drivers', 'analytics', 'sos', 'settings', 'feedback', 'cities', 'ambtypes', 'approvals', 'users']);

for (const [id, label] of PAGES) {
  try {
    await goto(id, label);
    const o = await overflow();
    const ok = o.docOver <= 1 && o.mainOver <= 1;
    log(`page:${id}`, ok, `heading="${o.heading}" docOver=${o.docOver} mainOver=${o.mainOver}`);
    if (SHOT.has(id)) await page.screenshot({ path: `${DIR}/${id}.png` });
  } catch (e) { log(`page:${id}`, false, e.message); }
}

// ---- Theme toggle ----
try {
  await goto('dashboard', 'Dashboard');
  const before = await page.evaluate(() => document.documentElement.getAttribute('data-theme'));
  await page.evaluate(() => [...document.querySelectorAll('button')].find((b) => b.getAttribute('aria-label') === 'Toggle theme')?.click());
  await sleep(500);
  const after = await page.evaluate(() => document.documentElement.getAttribute('data-theme'));
  log('theme-toggle', before !== after, `${before} -> ${after}`);
  await page.screenshot({ path: `${DIR}/theme-${after}.png` });
  await page.evaluate(() => [...document.querySelectorAll('button')].find((b) => b.getAttribute('aria-label') === 'Toggle theme')?.click());
  await sleep(400);
} catch (e) { log('theme-toggle', false, e.message); }

// ---- Sound mute ----
try {
  await page.evaluate(() => [...document.querySelectorAll('button')].find((b) => b.getAttribute('aria-label') === 'Mute sound')?.click());
  await sleep(300);
  const muted = await page.evaluate(() => !![...document.querySelectorAll('button')].find((b) => b.getAttribute('aria-label') === 'Unmute sound'));
  log('sound-mute', muted, muted ? 'muted state shown' : 'no unmute button');
  await page.evaluate(() => [...document.querySelectorAll('button')].find((b) => b.getAttribute('aria-label') === 'Unmute sound')?.click());
  await sleep(200);
} catch (e) { log('sound-mute', false, e.message); }

// ---- Command palette ----
try {
  await page.keyboard.down('Control'); await page.keyboard.press('k'); await page.keyboard.up('Control');
  await sleep(450);
  const open = await page.evaluate(() => !!document.querySelector('input[placeholder="Search pages and actions…"]'));
  await page.evaluate(() => { const i = document.querySelector('input[placeholder="Search pages and actions…"]'); const set = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value').set; set.call(i, 'Analytics'); i.dispatchEvent(new Event('input', { bubbles: true })); });
  await sleep(300);
  await page.screenshot({ path: `${DIR}/palette.png` });
  await page.keyboard.press('Enter');
  await sleep(600);
  const h = await page.evaluate(() => document.querySelector('h2')?.textContent || '');
  log('command-palette', open && /Analytics/.test(h), `open=${open} heading="${h}"`);
} catch (e) { log('command-palette', false, e.message); }

// ---- Bookings CRUD ----
const countBookings = () => page.evaluate(() => [...document.querySelectorAll('button')].filter((b) => /^AMB-\d+$/.test(b.textContent.trim())).length);
try {
  await goto('bookings', 'Bookings');
  const before = await countBookings();
  await page.evaluate(() => [...document.querySelectorAll('button')].find((b) => b.textContent.trim() === 'New booking')?.click());
  await sleep(500);
  await page.type('input[placeholder="e.g. Ravi Kumar"]', 'QA Test Patient');
  await page.type('input[placeholder="+91 …"]', '+91 90000 12345');
  await page.screenshot({ path: `${DIR}/booking-form.png` });
  await page.evaluate(() => [...document.querySelectorAll('button')].find((b) => b.textContent.trim() === 'Create booking')?.click());
  await sleep(600);
  const afterCreate = await countBookings();
  log('booking-create', afterCreate === before + 1, `${before} -> ${afterCreate}`);
  // open newest drawer + delete + undo
  await page.evaluate(() => { const b = [...document.querySelectorAll('button')].find((x) => /^AMB-\d+$/.test(x.textContent.trim())); b?.click(); });
  await sleep(500);
  await page.screenshot({ path: `${DIR}/booking-drawer.png` });
  await page.evaluate(() => [...document.querySelectorAll('button')].find((b) => b.textContent.trim() === 'Delete')?.click());
  await sleep(500);
  const afterDelete = await countBookings();
  const undoShown = await page.evaluate(() => [...document.querySelectorAll('button')].some((b) => b.textContent.trim() === 'Undo'));
  log('booking-delete', afterDelete === afterCreate - 1 && undoShown, `${afterCreate} -> ${afterDelete}, undo=${undoShown}`);
  await page.evaluate(() => { const us = [...document.querySelectorAll('button')].filter((b) => b.textContent.trim() === 'Undo'); us[us.length - 1]?.click(); });
  await sleep(500);
  const afterUndo = await countBookings();
  log('booking-undo', afterUndo === afterCreate, `${afterDelete} -> ${afterUndo}`);
} catch (e) { log('booking-crud', false, e.message); }

// ---- Settings live appearance ----
try {
  await goto('settings', 'Settings');
  const before = await page.evaluate(() => getComputedStyle(document.getElementById('lg-root')).getPropertyValue('--lg-hue').trim());
  const focused = await page.evaluate(() => { const t = document.querySelector('[role="slider"]'); if (!t) return false; t.focus(); return true; });
  for (let i = 0; i < 8; i++) { await page.keyboard.press('ArrowRight'); await sleep(40); }
  await sleep(300);
  const changed = await page.evaluate(() => getComputedStyle(document.getElementById('lg-root')).getPropertyValue('--lg-hue').trim());
  log('settings-hue-slider', focused && changed !== before && changed !== '', `${before} -> ${changed}`);
  await page.screenshot({ path: `${DIR}/settings-hue.png` });
} catch (e) { log('settings-hue-slider', false, e.message); }

// ---- Map lens drag ----
try {
  await goto('livemap', 'Live Map');
  await sleep(500);
  const box = await page.evaluate(() => { const l = document.querySelector('.lg-lens'); if (!l) return null; const r = l.getBoundingClientRect(); return { x: r.x + r.width / 2, y: r.y + r.height / 2, left: l.style.left, top: l.style.top }; });
  if (!box) { log('map-lens-drag', false, 'no lens element'); }
  else {
    await page.mouse.move(box.x, box.y); await page.mouse.down();
    await page.mouse.move(box.x + 120, box.y + 60, { steps: 12 }); await page.mouse.up();
    await sleep(300);
    const after = await page.evaluate(() => { const l = document.querySelector('.lg-lens'); return { left: l.style.left, top: l.style.top }; });
    log('map-lens-drag', after.left !== box.left || after.top !== box.top, `${box.left},${box.top} -> ${after.left},${after.top}`);
    await page.screenshot({ path: `${DIR}/map-drag.png` });
  }
} catch (e) { log('map-lens-drag', false, e.message); }

// ---- Mobile drawer ----
if (MOBILE) {
  try {
    await goto('dashboard', 'Dashboard');
    const toggled = await page.evaluate(() => {
      const btns = [...document.querySelectorAll('button')];
      const t = btns.find((b) => /navigation|menu/i.test(b.getAttribute('aria-label') || ''));
      if (t) { t.click(); return true; } return false;
    });
    await sleep(500);
    const navVisible = await page.evaluate(() => [...document.querySelectorAll('[data-nav]')].some((e) => e.offsetParent !== null));
    log('mobile-drawer', toggled && navVisible, `toggle=${toggled} navVisible=${navVisible}`);
    await page.screenshot({ path: `${DIR}/mobile-drawer.png` });
  } catch (e) { log('mobile-drawer', false, e.message); }
}

const pass = results.filter((r) => r.ok).length;
console.log(`\n==== ${TAG} ${W}x${H}: ${pass}/${results.length} passed ====`);
console.log('ERRORS:', JSON.stringify(errors.slice(0, 30), null, 2));
console.log('WARNINGS:', JSON.stringify([...new Set(warns)].slice(0, 15), null, 2));
fs.writeFileSync(`${DIR}/report.json`, JSON.stringify({ viewport: { w: W, h: H }, results, errors, warns: [...new Set(warns)] }, null, 2));
await browser.close();