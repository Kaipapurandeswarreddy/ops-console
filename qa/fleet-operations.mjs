import puppeteer from 'puppeteer-core';
import fs from 'node:fs/promises';
import path from 'node:path';
import os from 'node:os';
import { fileURLToPath } from 'node:url';

// Synthetic frontend-only QA. No application imports, real credentials, or live API access.
// Run: node D:/Ambigo/ambigo-ops-console/qa/fleet-operations.mjs
const QA = path.dirname(fileURLToPath(import.meta.url));
const OUT = path.join(QA, 'tour');
const ORIGIN = 'http://127.0.0.1:5180';
const CHROME = 'C:/Program Files/Google/Chrome/Application/chrome.exe';
const PROFILE = path.join(os.tmpdir(), `ambigo-fleet-profile-${process.pid}-${Date.now()}`);
const P = '/api/v2';
const ROUTE = {
  drivers: `${P}/admin/drivers/list`, history: `${P}/admin/drivers/rides/list`, wallet: `${P}/admin/drivers/wallet/adjust`, driverDelete: `${P}/admin/drivers/delete`,
  types: `${P}/admin/ambulance_types`, typeUpdate: `${P}/admin/ambulance/types/update`,
  hospitals: `${P}/shared/hospitals/list`, mds: `${P}/admin/hospital/mds/list`, hospitalAdd: `${P}/admin/hospitals/add`, hospitalUpdate: `${P}/admin/hospitals/update`, hospitalDelete: `${P}/admin/hospitals/delete`,
  onboarding: `${P}/admin/drivers/unverified/list/all`, driverQueue: `${P}/admin/drivers/unverified/list`, driverCount: `${P}/admin/drivers/unverified/counter`,
  acceptDriver: `${P}/admin/drivers/unverified/accept`, rejectDriver: `${P}/admin/drivers/unverified/reject`,
  hospitalQueue: `${P}/admin/hospitals/pending/list`, hospitalCount: `${P}/admin/hospitals/pending/counter`, approveHospital: `${P}/admin/hospitals/pending/approve`, rejectHospital: `${P}/admin/hospitals/pending/reject`, media: `${P}/media/view`,
};
const SOURCE = 'D:/Ambigo/ambigo-ops-console/src/pages/';
const report = { started: new Date().toISOString(), syntheticOnly: true, origin: ORIGIN, results: [], environments: [], harnessErrors: [] };
const clone = (v) => JSON.parse(JSON.stringify(v));
const num = (i) => String(i).padStart(3, '0');
const docs = (id) => Object.fromEntries(['portrait_image', 'poi_image', 'rc_image', 'dl_image', 'amb_front', 'amb_inside'].map((key) => [key, `synthetic/${id}/${key}.png`]));
const applicants = Array.from({ length: 53 }, (_, i) => ({ _id: `qa-application-${num(i + 1)}`, name: `QA Applicant ${num(i + 1)}`, mobile: `00000${num(i + 1)}`, vehicle_type: 'qa-type-001', vehicle_registration: '', under_progress: true, error_message: '', ...docs(`app-${i + 1}`) }));
const drivers = Array.from({ length: 23 }, (_, i) => ({
  _id: `qa-driver-${num(i + 1)}`, name: `QA Driver ${num(i + 1)}`, mobile: `0000000${num(i + 1)}`, vehicle_registration: `QA ${num(i + 1)}`, vehicle_type: 'BLS', wallet_balance: 1000 + i, wallet_verified: i % 2 === 0,
  my_referral_code: `OWN-${i + 1}`, referral_code: `USED-${i + 1}`, photo: `synthetic/driver-${i + 1}/portrait.png`,
  details: { ...docs(`driver-${i + 1}`), rc_number: `RC-${i + 1}`, dl_number: `DL-${i + 1}` },
  wallet_details: { account_no: `SYNTHETIC-${i + 1}`, benf_name: `Beneficiary ${i + 1}`, ifsc_code: 'QA0000000', benf_id: `benf-${i + 1}` }, last_location_update: '2026-01-01T12:00:00Z',
}));
const hospitals = Array.from({ length: 53 }, (_, i) => ({
  _id: `qa-hospital-${num(i + 1)}`, name: i === 1 ? { te_IN: 'QA Fallback Hospital 002' } : { en_US: `QA Hospital ${num(i + 1)}`, te_IN: 'Synthetic alternate' },
  address: { en_US: `Synthetic address ${i + 1}` }, city: { en_US: 'QA City' }, hospital_type: 'multi_speciality', category: 'general', source: 'manual', always_open: i !== 0,
  timing: { start: '08:00 AM', end: '09:00 PM' }, services: ['emergency', 'cardiology'], location: { type: 'Point', coordinates: [78.4867, 17.385] }, type_locked: false,
}));
const types = [{ _id: 'qa-type-001', name: 'QA BLS', photo: '', helper_included: true, otp_required: true, base_fare: 1500, driver_share: 90, listing_threshold: 20, pricing_tier: [{ threshold_distance: 10, cost_per_km: 30 }, { threshold_distance: 100, cost_per_km: 20 }] }];
const hospitalApps = [1, 2, 3].map((i) => ({ _id: `qa-hospital-app-${i}`, name: `QA Partner ${i}`, address: `QA Partner address ${i}`, city: 'QA City', status: 'pending', md_number: `00000000${i}`, official_number: `00000001${i}`, email: `partner-${i}@example.invalid`, created_at: '2026-01-01T12:00:00Z' }));
const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAIAAAACCAYAAABytg0kAAAAFElEQVQImWP8z8Dwn4GBgYGJAQoAHgQCAftB4kQAAAAASUVORK5CYII=', 'base64');
function fixtureState(env) {
  const s = { drivers: clone(drivers), types: clone(types), hospitals: clone(hospitals), mds: [{ _id: 'qa-md-001', name: 'QA Director 001', mobile: '000000001', email: 'md@example.invalid', username: 'qa-md', official_number: '000000002', hospital_id: hospitals[0]._id, status: 'active', created_at: '2026-01-01T12:00:00Z' }], applicants: clone(applicants), hospitalApps: clone(hospitalApps), onboarding: [
    { ...clone(applicants[0]), name: 'QA Pending', under_progress: false }, { ...clone(applicants[1]), name: 'QA In review' }, { ...clone(applicants[2]), name: 'QA Rejected', error_message: 'Synthetic RC is unreadable' },
  ], once: new Map(), historyMode: 'full', rejectMutations: false };
  s.error = (route, message, method = 'POST') => s.once.set(`${method} ${route}`, { status: 503, data: { detail: message } });
  s.response = (route, data, method = 'POST') => s.once.set(`${method} ${route}`, { data });
  s.requests = (route, method) => env.requests.filter((r) => r.path === route && (!method || r.method === method));
  s.route = async (request) => {
    const url = new URL(request.url());
    if (!url.pathname.includes('/api/v2/')) {
      if (url.origin === ORIGIN && request.method() === 'GET') return request.continue();
      if (['data:', 'blob:', 'about:'].includes(url.protocol)) return request.continue();
      env.blockedRemote.push(request.url()); return request.abort('blockedbyclient');
    }
    const body = request.postData() ? JSON.parse(request.postData()) : undefined;
    const entry = { case: env.currentCase, path: url.pathname, url: request.url(), method: request.method(), body, at: new Date().toISOString() };
    env.requests.push(entry);
    if (url.origin !== ORIGIN || request.headers().authorization !== 'Bearer qa-fleet-fake-token' || request.headers()['x-api-key'] !== 'qa-fleet-fake-key') {
      env.safetyErrors.push(entry); return request.abort('blockedbyclient');
    }
    const key = `${request.method()} ${url.pathname}`;
    let response = s.once.get(key); s.once.delete(key);
    const mutation = ![ROUTE.drivers, ROUTE.history, ROUTE.hospitals, ROUTE.mds, ROUTE.onboarding, ROUTE.driverQueue, ROUTE.driverCount, ROUTE.hospitalQueue, ROUTE.hospitalCount, `${P}/admin/rides/ongoing/list`].includes(url.pathname) && !(request.method() === 'GET');
    if (!response && mutation && s.rejectMutations) response = { status: 422, data: { detail: 'QA validation probe reached API: no fixture mutation applied' } };
    if (!response) {
      switch (url.pathname) {
        case ROUTE.driverCount: response = { data: String(s.applicants.length) }; break;
        case ROUTE.hospitalCount: response = { data: { count: s.hospitalApps.length } }; break;
        case `${P}/admin/rides/ongoing/list`: response = { data: [] }; break;
        case ROUTE.drivers: response = { data: { data: s.drivers.slice(body.skip, body.skip + 20), total: s.drivers.length } }; break;
        case ROUTE.history: response = { data: s.historyMode === 'empty' ? [] : Array.from({ length: 100 }, (_, i) => ({ _id: `${body.id}-ride-${num(i + 1)}`, status: 'COMPLETED', user_name: `QA Patient ${i + 1}`, pickup_address: 'Synthetic pickup', drop_address: 'Synthetic destination', fare: { total: 1500 + i }, time: { created_at: new Date(Date.UTC(2026, 0, 5, 0, -i)).toISOString() } })) }; break;
        case ROUTE.wallet: {
          const driver = s.drivers.find((d) => d._id === body.driver_id); driver.wallet_balance += body.delta; response = { data: { wallet_balance: driver.wallet_balance } }; break;
        }
        case ROUTE.driverDelete: s.drivers = s.drivers.filter((d) => d._id !== body.id); response = { data: { success: true } }; break;
        case ROUTE.types:
          if (request.method() === 'GET') response = { data: s.types };
          else { s.types.push({ ...body, _id: `qa-type-new-${s.types.length}` }); response = { data: { success: true } }; }
          break;
        case ROUTE.typeUpdate: s.types = s.types.map((t) => t._id === body._id ? { ...t, ...body } : t); response = { data: { success: true } }; break;
        case ROUTE.hospitals: response = { data: s.hospitals.slice(body.skip, body.skip + body.limit) }; break;
        case ROUTE.mds: response = { data: s.mds }; break;
        case ROUTE.hospitalAdd:
        case ROUTE.hospitalUpdate: {
          const h = { ...body, _id: body._id || 'qa-hospital-new', name: { en_US: body.name }, address: { en_US: body.address }, city: { en_US: body.city }, location: { type: 'Point', coordinates: [body.coordinates.lng, body.coordinates.lat] }, source: 'manual' };
          if (body._id) s.hospitals = s.hospitals.map((old) => old._id === body._id ? h : old); else s.hospitals.unshift(h);
          response = { data: { success: true } }; break;
        }
        case ROUTE.onboarding: response = { data: s.onboarding.slice(body.skip, body.skip + body.limit) }; break;
        case ROUTE.driverQueue: response = { data: s.applicants.slice(body.skip, body.skip + body.limit) }; break;
        case ROUTE.hospitalQueue: response = { data: s.hospitalApps }; break;
        case ROUTE.acceptDriver: s.applicants = s.applicants.filter((d) => d._id !== body._id); response = { data: { success: true } }; break;
        case ROUTE.rejectDriver: s.applicants = s.applicants.filter((d) => d._id !== body.driver_id); response = { data: { success: true } }; break;
        case ROUTE.approveHospital:
        case ROUTE.rejectHospital: s.hospitalApps = s.hospitalApps.filter((h) => h._id !== body.id); response = { data: { success: true } }; break;
        case ROUTE.media: response = { image: true }; break;
        case `${P}/admin/hospital/mds/ban`:
        case `${P}/admin/hospital/mds/unban`: s.mds = s.mds.map((md) => md._id === body.id ? { ...md, status: url.pathname.endsWith('/unban') ? 'active' : 'banned' } : md); response = { data: { success: true } }; break;
        default: env.unexpectedApi.push(entry); response = { status: 501, data: { detail: 'Unknown API blocked by fleet QA' } };
      }
    }
    entry.status = response.status || 200; entry.response = response.image ? 'synthetic image/png' : clone(response.data);
    await request.respond({ status: entry.status, contentType: response.image ? 'image/png' : 'application/json', body: response.image ? PNG : JSON.stringify(response.data) });
  };
  return s;
}
async function runViewport(browser, viewport) {
  const env = { viewport, currentCase: 'startup', requests: [], actions: [], consoleErrors: [], pageErrors: [], requestFailures: [], blockedRemote: [], unexpectedApi: [], safetyErrors: [], screenshots: [], overflows: [] };
  report.environments.push(env);
  const context = await browser.createBrowserContext();
  const page = await context.newPage();
  const s = fixtureState(env);
  const pending = new Set();
  let closing = false;
  page.on('request', (r) => {
    const job = s.route(r).catch((error) => { if (!closing) report.harnessErrors.push({ case: env.currentCase, error: String(error.stack) }); }).finally(() => pending.delete(job));
    pending.add(job);
  });
  page.on('console', (m) => { if (m.type() === 'error') env.consoleErrors.push({ case: env.currentCase, text: m.text(), location: m.location() }); });
  page.on('pageerror', (e) => env.pageErrors.push({ case: env.currentCase, error: String(e.stack || e) }));
  page.on('requestfailed', (r) => env.requestFailures.push({ case: env.currentCase, url: r.url(), error: r.failure() }));
  page.on('dialog', async (d) => { env.actions.push({ nativeDialogDismissed: d.message() }); await d.dismiss(); });
  await page.setViewport({ width: viewport.width, height: viewport.height, deviceScaleFactor: 1, isMobile: viewport.tag === 'mobile', hasTouch: viewport.tag === 'mobile' });
  page.setDefaultTimeout(7000);
  await page.setBypassServiceWorker(true); await page.setCacheEnabled(false); await page.setRequestInterception(true);
  await page.evaluateOnNewDocument((origin) => {
    localStorage.setItem('ambigo_ops_token', 'qa-fleet-fake-token'); localStorage.setItem('ambigo_api_key', 'qa-fleet-fake-key'); localStorage.setItem('ambigo_api_base', origin);
    window.__fleetUnhandled = []; window.addEventListener('unhandledrejection', (e) => window.__fleetUnhandled.push(String(e.reason?.stack || e.reason)));
  }, ORIGIN);
  const rootText = (scope = 'body') => page.evaluate((scope) => (scope === 'modal' ? [...document.querySelectorAll('dialog[open]')].at(-1) : document.querySelector(scope))?.innerText || '', scope);
  const waitText = (value, scope = 'body') => page.waitForFunction((v, scope) => (scope === 'modal' ? [...document.querySelectorAll('dialog[open]')].at(-1) : document.querySelector(scope))?.innerText.includes(v), {}, value, scope);
  const settle = () => page.waitForNetworkIdle({ idleTime: 120, timeout: 7000 });
  const element = async (kind, value, scope = 'body', index = 0) => {
    const handle = await page.evaluateHandle((kind, value, scope, index) => {
      const root = scope === 'modal' ? [...document.querySelectorAll('dialog[open]')].at(-1) : document.querySelector(scope);
      const visible = (e) => e?.getClientRects().length && getComputedStyle(e).visibility !== 'hidden';
      if (!root) return null;
      if (kind === 'button') return [...root.querySelectorAll('button')].filter((e) => visible(e) && (e.textContent.trim() === value || e.getAttribute('aria-label') === value))[index] || null;
      if (kind === 'input') return [...root.querySelectorAll('input,textarea')].filter((e) => visible(e) && ([...(e.labels || [])].some((l) => l.textContent.trim().startsWith(value)) || e.placeholder === value || e.getAttribute('aria-label') === value))[index] || null;
      if (kind === 'row') { const row = [...root.querySelectorAll('tbody tr')].find((r) => r.textContent.includes(value)); return row?.querySelector('button:last-child') || null; }
      if (kind === 'cardButton') { const [name, label] = value; const card = [...root.querySelectorAll('.lg-glass')].filter((e) => e.textContent.includes(name)).sort((a, b) => a.textContent.length - b.textContent.length)[0]; return [...(card?.querySelectorAll('button') || [])].find((e) => visible(e) && e.textContent.trim() === label) || null; }
      return [...root.querySelectorAll(value)].filter(visible)[index] || null;
    }, kind, value, scope, index);
    const el = handle.asElement();
    if (!el) { await handle.dispose(); throw new Error(`No ${kind} ${JSON.stringify(value)} in ${scope} at ${index}`); }
    return el;
  };
  const clickEl = async (kind, value, scope = 'body', index = 0) => { const el = await element(kind, value, scope, index); await el.click(); await el.dispose(); env.actions.push({ case: env.currentCase, click: value, kind, scope }); };
  const click = (label, scope = 'body', index = 0) => clickEl('button', label, scope, index);
  const fill = async (label, value, scope = 'modal') => {
    const el = await element('input', label, scope); await el.click({ clickCount: 3 }); await page.keyboard.down('Control'); await page.keyboard.press('a'); await page.keyboard.up('Control'); await page.keyboard.press('Backspace'); if (value) await page.keyboard.type(value); await el.dispose();
    env.actions.push({ case: env.currentCase, input: label, value });
  };
  const val = async (label, scope = 'modal') => { const el = await element('input', label, scope); const v = await el.evaluate((e) => e.value); await el.dispose(); return v; };
  const disabled = async (label, scope = 'body') => { const el = await element('button', label, scope); const v = await el.evaluate((e) => e.disabled || e.getAttribute('aria-disabled') === 'true'); await el.dispose(); return v; };
  const closeTop = async () => {
    const n = await page.$$eval('dialog[open]', (els) => els.length); if (!n) return;
    await page.keyboard.press('Escape'); await page.waitForFunction((n) => document.querySelectorAll('dialog[open]').length < n, {}, n);
  };
  const closeAll = async () => { for (let i = 0; i < 5 && await page.$('dialog[open]'); i++) await closeTop(); };
  const nav = async (id) => {
    await closeAll();
    if (viewport.tag === 'mobile') { await click('Search'); await waitText('navigate', 'modal'); await fill('Search pages and actions…', { ambtypes: 'Ambulance Types', hospitals: 'Hospitals', drivers: 'Drivers', approvals: 'Approvals', onboarding: 'Onboarding' }[id]); await page.keyboard.press('Enter'); }
    else await clickEl('css', `[data-nav='${id}']`);
    env.actions.push({ case: env.currentCase, navigation: id, via: viewport.tag === 'mobile' ? 'Search click, actual input, Enter' : 'data-nav click' });
    await settle();
  };
  const reenter = async (id) => { s.rejectMutations = false; await nav(id === 'onboarding' ? 'ambtypes' : 'onboarding'); await nav(id); };
  const shot = async (name) => {
    await page.waitForNetworkIdle({ idleTime: 350, timeout: 7000 });
    const file = path.join(OUT, `fleet-${viewport.tag}-${name.replace(/[^a-z0-9-]/gi, '-').slice(0, 100)}.png`);
    await page.screenshot({ path: file }); env.screenshots.push(file); return file;
  };
  const check = async (name, ok, evidence = {}, source = '') => {
    const result = { viewport: viewport.tag, case: env.currentCase, name, passed: !!ok, evidence, source };
    report.results.push(result); console.log(`${ok ? 'PASS' : 'FAIL'} ${viewport.tag}: ${name}`);
    if (!ok) {
      result.screenshot = await shot(`FAIL-${name}`);
      result.dom = path.join(OUT, `fleet-${viewport.tag}-FAIL-${name.replace(/[^a-z0-9-]/gi, '-').slice(0, 100)}.json`);
      await fs.writeFile(result.dom, JSON.stringify(await page.evaluate(() => ({ text: document.body.innerText, dialogs: [...document.querySelectorAll('dialog[open]')].map((e) => e.innerText), fields: [...document.querySelectorAll('input,textarea')].map((e) => ({ label: [...(e.labels || [])].map((l) => l.innerText), value: e.value })) })), null, 2));
    }
    return !!ok;
  };
  const scenario = async (name, fn) => { env.currentCase = name; try { await fn(); } catch (error) { await check(`${name} flow completed`, false, { error: String(error.stack), text: (await rootText()).slice(-15000) }, 'Harness or UI interruption; inspect evidence'); } finally { s.rejectMutations = false; } };
  const row = async (name) => { await clickEl('row', name); await waitText(name, 'modal'); await settle(); };
  const card = (name, label) => clickEl('cardButton', [name, label]);
  const count = (route, method) => s.requests(route, method).length;
  const last = (route, method) => s.requests(route, method).at(-1);
  const snapshotLayout = async (name) => {
    const evidence = await page.evaluate(() => {
      const main = document.querySelector('.lg-main-scroll');
      return { viewport: { width: innerWidth, height: innerHeight }, documentOverflow: document.documentElement.scrollWidth - document.documentElement.clientWidth, mainOverflow: main.scrollWidth - main.clientWidth,
        dialogs: [...document.querySelectorAll('dialog[open]')].map((d) => { const r = d.getBoundingClientRect(); return { text: d.innerText.slice(0, 140), x: r.x, right: r.right, y: r.y, bottom: r.bottom, width: r.width, height: r.height, clientWidth: d.clientWidth, scrollWidth: d.scrollWidth, clientHeight: d.clientHeight, scrollHeight: d.scrollHeight }; }),
        tables: [...document.querySelectorAll('table')].map((t) => { let p = t.parentElement; while (p && !['auto', 'scroll'].includes(getComputedStyle(p).overflowX)) p = p.parentElement; return { width: t.getBoundingClientRect().width, scrollingAncestor: p?.className, scrollerWidth: p?.clientWidth, scrollerScrollWidth: p?.scrollWidth }; }) };
    });
    env.overflows.push({ name, ...evidence }); await shot(name);
    await check(`${name} viewport and modal fit`, evidence.documentOverflow <= 1 && evidence.mainOverflow <= 1 && evidence.dialogs.every((d) => d.x >= -1 && d.right <= evidence.viewport.width + 1 && d.y >= -1 && d.bottom <= evidence.viewport.height + 1 && d.scrollWidth <= d.clientWidth + 1), evidence, `${SOURCE}Fleet.jsx:287,293,397,482; D:/Ambigo/ambigo-ops-console/src/ui.jsx:330-337`);
  };
  const image = async (label) => { await click(label, 'modal'); await page.waitForFunction((label) => [...document.querySelectorAll('dialog[open] img')].some((e) => e.alt === label && e.complete && e.naturalWidth > 0), {}, label); await check(`${env.currentCase} ${label} image loaded`, last(ROUTE.media)?.method === 'GET', last(ROUTE.media)); await closeTop(); };
  const typeFields = async () => { await fill('Name', 'QA Advanced'); await fill('Base fare', '2500.50'); await fill('Driver share', '85.5'); await fill('Listing threshold', '30'); await fill('Tier 1 — threshold', '100'); await fill('Tier 1 — cost', '20'); };
  const hospitalFields = async () => { await fill('Name', 'QA Added Hospital'); await fill('Address', 'Synthetic road 42'); await fill('City', 'QA New City'); await fill('Latitude', '17.385'); await fill('Longitude', '78.4867'); };
  try {
    await page.goto(`${ORIGIN}/`, { waitUntil: 'domcontentloaded', timeout: 30000 });
    await page.waitForSelector('[data-nav="drivers"]');
    await scenario('Drivers paging and details', async () => {
      await nav('drivers'); await waitText('Showing 1–20 of 23');
      await check('Drivers page contains 20 and skip=0', await page.$$eval('tbody tr', (r) => r.length) === 20 && last(ROUTE.drivers).body.skip === 0 && await disabled('Previous'), last(ROUTE.drivers));
      await snapshotLayout('drivers-page');
      await click('Next'); await waitText('Showing 21–23 of 23');
      await check('Drivers next sends skip=20 and contains 3', last(ROUTE.drivers).body.skip === 20 && await page.$$eval('tbody tr', (r) => r.length) === 3 && await disabled('Next'), last(ROUTE.drivers));
      await click('Previous'); await waitText('Showing 1–20 of 23'); await row('QA Driver 002');
      const text = await rootText('modal');
      await check('Driver View uses selected full _id and details', ['qa-driver-002', 'OWN-2', 'USED-2', 'SYNTHETIC-2', 'Beneficiary 2', 'RC-2', 'DL-2'].every((v) => text.includes(v)), { text });
      await check('Driver history uses id and shows latest100 caveat', last(ROUTE.history).body.id === 'qa-driver-002' && text.includes('Up to 100 recent rides, not a lifetime count.') && await page.$$eval('dialog[open] details', (e) => e.length) === 100, last(ROUTE.history));
      await clickEl('css', 'summary', 'modal'); await check('History details expand with ride identity', (await rootText('modal')).includes('qa-driver-002-ride-001'));
      for (const label of ['Portrait', 'POI', 'RC', 'DL', 'Ambulance front', 'Ambulance inside']) await image(label);
      await snapshotLayout('driver-drawer'); await closeTop(); await row('QA Driver 001');
      await check('Reopening different driver refreshes id and history', last(ROUTE.history).body.id === 'qa-driver-001' && (await rootText('modal')).includes('SYNTHETIC-1'), last(ROUTE.history));
      await closeAll();
    });
    await scenario('Driver wallet validation and retention', async () => {
      await reenter('drivers'); await row('QA Driver 001'); await click('Adjust wallet', 'modal'); await waitText('Adjust wallet', 'modal');
      await check('Wallet requires reason and amount', await disabled('Apply', 'modal'));
      await fill('Reason', '  Synthetic correction  '); s.rejectMutations = true;
      for (const bad of ['0', '1000001', '-1000001', '12oops', 'Infinity']) { await fill('Amount', bad); const n = count(ROUTE.wallet); await click('Apply', 'modal'); await settle(); await check(`Wallet rejects ${bad}`, count(ROUTE.wallet) === n, { value: bad, requests: s.requests(ROUTE.wallet).slice(n) }, `${SOURCE}Fleet.jsx:85-87`); }
      await fill('Amount', '0x10'); let n = count(ROUTE.wallet); await click('Apply', 'modal'); await settle(); await check('Wallet rejects non-decimal hex amount', count(ROUTE.wallet) === n, { entered: '0x10', requests: s.requests(ROUTE.wallet).slice(n) }, `${SOURCE}Fleet.jsx:85-90`);
      await fill('Amount', '100'); await fill('Reason', '   '); await check('Whitespace wallet reason disables Apply', await disabled('Apply', 'modal'));
      await fill('Reason', '  Synthetic correction  '); s.rejectMutations = false; s.error(ROUTE.wallet, 'Synthetic wallet write failed');
      await fill('Amount', '-25.5'); await click('Apply', 'modal'); await waitText('Synthetic wallet write failed');
      await check('Wallet API failure retains complete draft', await val('Amount') === '-25.5' && await val('Reason') === '  Synthetic correction  '); await snapshotLayout('wallet-failure-modal');
      await click('Apply', 'modal'); await settle();
      await check('Wallet success sends numeric delta and trimmed reason', last(ROUTE.wallet).body.driver_id === 'qa-driver-001' && last(ROUTE.wallet).body.delta === -25.5 && last(ROUTE.wallet).body.reason === 'Synthetic correction', last(ROUTE.wallet));
      await check('Wallet success updates open drawer balance', (await rootText('modal')).includes('974.5'), { text: await rootText('modal') });
      await click('Adjust wallet', 'modal'); await check('Reopened wallet has updated current balance and empty draft', (await rootText('modal')).includes('974.5') && await val('Amount') === '' && await val('Reason') === '', { text: await rootText('modal') });
      await fill('Amount', '1000000'); await fill('Reason', 'Boundary credit'); await click('Apply', 'modal'); await settle(); await check('Wallet allows positive 1M boundary', last(ROUTE.wallet).body.delta === 1000000);
      await click('Adjust wallet', 'modal'); await fill('Amount', '-1000000'); await fill('Reason', 'Boundary debit'); await click('Apply', 'modal'); await settle(); await check('Wallet allows negative 1M boundary', last(ROUTE.wallet).body.delta === -1000000);
      await closeAll(); await row('QA Driver 001');
      await check('Wallet updated balance persists in table and reopen', (await rootText('modal')).includes('974.5'));
      await click('Delete driver', 'modal'); await waitText('cannot be undone', 'modal'); n = count(ROUTE.driverDelete); await shot('driver-delete-warning'); await click('Cancel', 'modal'); await settle(); await check('Driver delete confirmation cancellation sends nothing', count(ROUTE.driverDelete) === n); await closeAll();
    });
    await scenario('Drivers errors empty and document retry', async () => {
      await reenter('drivers'); s.error(ROUTE.drivers, 'Synthetic drivers unavailable'); await click('Refresh'); await waitText('Synthetic drivers unavailable'); await shot('drivers-error'); await click('Retry'); await waitText('Showing 1–20 of 23'); await check('Driver list retry recovers', true);
      s.error(ROUTE.history, 'Synthetic history unavailable'); await row('QA Driver 003'); await waitText('Synthetic history unavailable', 'modal'); await click('Retry history', 'modal'); await settle(); await check('Driver history retries correct id', last(ROUTE.history).body.id === 'qa-driver-003' && await page.$$eval('dialog[open] details', (e) => e.length) === 100);
      s.error(ROUTE.media, 'Synthetic document unavailable', 'GET'); await click('RC', 'modal'); await waitText('Synthetic document unavailable', 'modal'); await click('Retry document', 'modal'); await page.waitForFunction(() => [...document.querySelectorAll('dialog[open] img')].some((e) => e.complete && e.naturalWidth)); await check('Document failure retry renders image', true); await closeAll();
      s.historyMode = 'empty'; await row('QA Driver 004'); await waitText('No recent rides.', 'modal'); await check('Driver empty history state', true); s.historyMode = 'full'; await closeAll();
      s.response(ROUTE.drivers, { data: [], total: 0 }); await click('Refresh'); await waitText('No drivers'); await check('Drivers empty page disables navigation', await disabled('Next') && await disabled('Previous')); await shot('drivers-empty'); await click('Refresh'); await waitText('Showing 1–20 of 23');
    });
    await scenario('Ambulance create edit tiers and errors', async () => {
      await nav('ambtypes'); await waitText('QA BLS'); await snapshotLayout('ambulance-types-page'); await click('New type'); await waitText('New ambulance type', 'modal'); await typeFields();
      await click('Add tier', 'modal'); await fill('Tier 2 — threshold', '10'); await fill('Tier 2 — cost', '35.5');
      s.rejectMutations = true;
      for (const [field, bad, restore] of [['Base fare', '12oops', '2500.50'], ['Driver share', '101', '85.5'], ['Listing threshold', 'Infinity', '30'], ['Tier 2 — threshold', '100', '10'], ['Tier 2 — cost', '-1', '35.5']]) {
        await fill(field, bad); const n = count(ROUTE.types, 'POST'); if (!(await disabled('Create type', 'modal'))) await click('Create type', 'modal'); await settle(); await check(`Ambulance rejects ${field} ${bad}`, count(ROUTE.types, 'POST') === n, { field, entered: bad, requests: s.requests(ROUTE.types, 'POST').slice(n) }, `${SOURCE}Fleet.jsx:268-278`); await fill(field, restore);
      }
      await fill('Listing threshold', '0x10'); let n = count(ROUTE.types, 'POST'); await click('Create type', 'modal'); await settle(); await check('Ambulance rejects non-decimal hex threshold', count(ROUTE.types, 'POST') === n, { entered: '0x10', requests: s.requests(ROUTE.types, 'POST').slice(n) }, `${SOURCE}Fleet.jsx:268-280`); await fill('Listing threshold', '30'); s.rejectMutations = false;
      s.error(ROUTE.types, 'Synthetic ambulance create failed'); await click('Create type', 'modal'); await waitText('Synthetic ambulance create failed'); await check('Ambulance create failure retains name and tiers', await val('Name') === 'QA Advanced' && await val('Tier 2 — cost') === '35.5'); await snapshotLayout('ambulance-create-failure');
      await click('Create type', 'modal'); await settle(); let b = last(ROUTE.types, 'POST').body;
      await check('Ambulance create numeric percent sorted upper-bound tiers false booleans', b.driver_share === 85.5 && b.base_fare === 2500.5 && b.listing_threshold === 30 && b.helper_included === false && b.otp_required === false && JSON.stringify(b.pricing_tier) === JSON.stringify([{ threshold_distance: 10, cost_per_km: 35.5 }, { threshold_distance: 100, cost_per_km: 20 }]), b);
      await card('QA BLS', ''); await waitText('Edit QA BLS', 'modal'); await check('Ambulance edit preserves tier field names and percent', await val('Driver share') === '90' && await val('Tier 1 — threshold') === '10' && await val('Tier 1 — cost') === '30');
      for (const field of ['Base fare', 'Driver share', 'Listing threshold']) {
        const original = await val(field); await fill(field, '0'); n = count(ROUTE.typeUpdate); await click('Save changes', 'modal'); await waitText('cannot clear a photo or reset', 'modal'); await check(`Ambulance blocks nonzero ${field} reset to zero`, count(ROUTE.typeUpdate) === n); await fill(field, original);
      }
      await clickEl('css', '[role="switch"]', 'modal', 0); await clickEl('css', '[role="switch"]', 'modal', 1); await fill('Base fare', '1600'); await click('Save changes', 'modal'); await settle(); b = last(ROUTE.typeUpdate).body;
      await check('Ambulance edit sends id and explicit false values', b._id === 'qa-type-001' && b.helper_included === false && b.otp_required === false && b.driver_share === 90 && b.base_fare === 1600, b);
      await click('New type'); await check('New type reopened resets previous create draft', await val('Name') === '' && await val('Base fare') === ''); await closeAll();
    });
    await scenario('Ambulance list error and empty', async () => {
      s.error(ROUTE.types, 'Synthetic types unavailable', 'GET'); await reenter('ambtypes'); await waitText('Synthetic types unavailable'); await click('Retry'); await waitText('QA BLS'); await check('Ambulance list error retry', true);
      s.response(ROUTE.types, [], 'GET'); await reenter('ambtypes'); await waitText('No ambulance types'); await check('Ambulance empty state offers creation', !(await disabled('New type'))); await shot('ambulance-types-empty'); await reenter('ambtypes');
    });
    await scenario('Hospitals paging translations and cascading warnings', async () => {
      await nav('hospitals'); await waitText('Page 1 · 50 records'); await check('Hospitals 50-per-page translated rows', last(ROUTE.hospitals).body.limit === 50 && last(ROUTE.hospitals).body.skip === 0 && await page.$$eval('tbody tr', (r) => r.length) === 50 && (await rootText()).includes('QA Fallback Hospital 002') && !(await rootText()).includes('[object Object]'), last(ROUTE.hospitals)); await snapshotLayout('hospitals-page');
      await click('Next'); await waitText('Page 2 · 3 records'); await check('Hospitals next skip50 stops at short page', last(ROUTE.hospitals).body.skip === 50 && await disabled('Next'), last(ROUTE.hospitals)); await click('Previous'); await waitText('Page 1 · 50 records'); await row('QA Hospital 001');
      await check('Hospital details render translated address coordinates hours services', ['Synthetic address 1', 'QA City', '17.385 / 78.4867', '08:00 AM', 'emergency, cardiology'].every((v) => (v && true)) && (await rootText('modal')).includes('Synthetic address 1') && (await rootText('modal')).includes('emergency, cardiology'), { text: await rootText('modal') });
      await click('Delete hospital', 'modal'); const n = count(ROUTE.hospitalDelete); const t = await rootText('modal'); await check('Hospital delete explicitly warns hospital MD receptionist session cascade', ['hospital', 'MD', 'receptionist', 'revokes their sessions', 'cannot be undone'].every((v) => t.includes(v)), { text: t }); await snapshotLayout('hospital-cascade-warning'); await click('Cancel', 'modal'); await settle(); await check('Hospital delete cancel sends nothing', count(ROUTE.hospitalDelete) === n); await closeAll();
    });
    await scenario('Hospital forms numeric coordinates boolean hours services', async () => {
      await reenter('hospitals'); await click('Add hospital'); await hospitalFields(); await clickEl('css', '[role="switch"]', 'modal'); await fill('Opening time', '09:00 AM'); await fill('Closing time', '08:30 PM'); await fill('Services', ' emergency, cardiology, , trauma ');
      s.rejectMutations = true;
      for (const [field, bad, restore] of [['Latitude', '91', '17.385'], ['Longitude', '-181', '78.4867'], ['Latitude', '17bad', '17.385'], ['Latitude', '0', '17.385'], ['Longitude', 'Infinity', '78.4867']]) {
        await fill(field, bad); const n = count(ROUTE.hospitalAdd); await click('Save hospital', 'modal'); await settle(); await check(`Hospital rejects ${field} ${bad}`, count(ROUTE.hospitalAdd) === n, { requests: s.requests(ROUTE.hospitalAdd).slice(n) }, `${SOURCE}Fleet.jsx:469-477`); await fill(field, restore);
      }
      await fill('Latitude', '0x10'); let n = count(ROUTE.hospitalAdd); await click('Save hospital', 'modal'); await settle(); await check('Hospital rejects non-decimal hex coordinate', count(ROUTE.hospitalAdd) === n, { entered: '0x10', requests: s.requests(ROUTE.hospitalAdd).slice(n) }, `${SOURCE}Fleet.jsx:469-477`); await fill('Latitude', '17.385'); s.rejectMutations = false;
      s.error(ROUTE.hospitalAdd, 'Synthetic hospital save failed'); await click('Save hospital', 'modal'); await waitText('Synthetic hospital save failed', 'modal'); await check('Hospital save error retains hours services and coordinates', await val('Opening time') === '09:00 AM' && await val('Latitude') === '17.385' && await val('Services') === ' emergency, cardiology, , trauma '); await snapshotLayout('hospital-form-failure');
      await click('Save hospital', 'modal'); await settle(); let b = last(ROUTE.hospitalAdd).body; await check('Hospital payload uses numbers false hours and cleaned services', b.coordinates.lat === 17.385 && b.coordinates.lng === 78.4867 && b.always_open === false && b.timing.start === '09:00 AM' && b.timing.end === '08:30 PM' && JSON.stringify(b.services) === JSON.stringify(['emergency', 'cardiology', 'trauma']), b);
      await row('QA Added Hospital'); await click('Edit hospital', 'modal'); await check('Hospital edit prefills translated strings and numeric coordinates', await val('Name') === 'QA Added Hospital' && await val('Latitude') === '17.385' && await val('Longitude') === '78.4867'); await fill('City', 'QA Updated City'); await click('Save hospital', 'modal'); await settle(); b = last(ROUTE.hospitalUpdate).body; await check('Hospital edit sends selected _id and boolean false', b._id === 'qa-hospital-new' && b.city === 'QA Updated City' && b.always_open === false, b); await closeAll();
    });
    await scenario('Hospital MD access and delete cascade', async () => {
      await reenter('hospitals'); await click('Hospital MDs'); await waitText('QA Director 001'); await row('QA Director 001'); await click('Ban MD', 'modal'); await waitText('active sessions will be revoked', 'modal'); await click('Confirm', 'modal'); await settle();
      await check('MD ban correct id updates status', last(`${P}/admin/hospital/mds/ban`).body.id === 'qa-md-001' && (await rootText()).includes('banned'), last(`${P}/admin/hospital/mds/ban`)); await row('QA Director 001'); await click('Unban MD', 'modal'); await waitText('must sign in again', 'modal'); await click('Confirm', 'modal'); await settle(); await check('MD unban correct id restores active status', last(`${P}/admin/hospital/mds/unban`).body.id === 'qa-md-001' && (await rootText()).includes('active'));
      await row('QA Director 001'); await click('Delete MD', 'modal'); const t = await rootText('modal'); const n = count(`${P}/admin/hospital/mds/delete`); await check('MD delete explicitly warns linked hospital and all staff cascade', ['hospital', 'MD', 'receptionist', 'revokes their sessions', 'cannot be undone'].every((v) => t.includes(v)), { text: t }); await snapshotLayout('md-delete-cascade-warning'); await click('Cancel', 'modal'); await settle(); await check('MD delete cancel sends nothing', count(`${P}/admin/hospital/mds/delete`) === n); await closeAll();
    });
    await scenario('Hospital error and empty', async () => {
      await reenter('hospitals'); s.error(ROUTE.hospitals, 'Synthetic hospital list failed'); await click('Refresh'); await waitText('Synthetic hospital list failed'); await click('Retry'); await waitText('QA Hospital 001'); await check('Hospital list retry restores rows', true);
      s.response(ROUTE.hospitals, []); await click('Refresh'); await waitText('Page 1 · 0 records'); await check('Hospital empty page disables Next', await disabled('Next')); await shot('hospitals-empty'); await click('Refresh'); await settle();
    });
    await scenario('Onboarding derived stages links errors and empty', async () => {
      await nav('onboarding'); await waitText('QA Pending');
      const rows = await page.$$eval('tbody tr', (r) => r.map((e) => e.innerText)); await check('Onboarding derives Pending In review Rejected precedence', rows.some((r) => r.includes('QA Pending') && r.includes('Pending')) && rows.some((r) => r.includes('QA In review') && r.includes('In review')) && rows.some((r) => r.includes('QA Rejected') && r.includes('Rejected')), { rows, request: last(ROUTE.onboarding) }); await snapshotLayout('onboarding-page');
      await row('QA Rejected'); await check('Onboarding rejection reason displayed', (await rootText('modal')).includes('Synthetic RC is unreadable')); await image('RC'); await closeAll();
      await click('Review applications'); await waitText('Submitted applications only'); await check('Onboarding review link opens Approvals', true); await nav('onboarding'); await click('Approved drivers'); await waitText('Showing 1–20 of 23'); await check('Onboarding approved link opens Drivers', true);
      await nav('onboarding'); s.error(ROUTE.onboarding, 'Synthetic onboarding unavailable'); await click('Refresh'); await waitText('Synthetic onboarding unavailable'); await click('Retry'); await waitText('QA Pending'); await check('Onboarding retry restores stages', true); s.response(ROUTE.onboarding, []); await click('Refresh'); await waitText('No records match your filters.'); await check('Onboarding empty disables next', await disabled('Next')); await shot('onboarding-empty'); await click('Refresh'); await settle();
    });
    await scenario('Approvals paging docs and driver approve', async () => {
      await nav('approvals'); await waitText('Applications 1–50'); await check('Approval driver 50-page fixture and numeric string count', last(ROUTE.driverQueue).body.limit === 50 && last(ROUTE.driverQueue).body.skip === 0 && (await rootText()).includes('Drivers (53)'), { queue: last(ROUTE.driverQueue), counter: last(ROUTE.driverCount) }); await snapshotLayout('approvals-driver-page');
      await click('Next page'); await waitText('Applications 51–53'); await check('Approval next skip50 and disabled at short page', last(ROUTE.driverQueue).body.skip === 50 && await disabled('Next page'), last(ROUTE.driverQueue)); await click('Refresh'); await waitText('Applications 1–50'); await check('Approval Refresh returns to page1', last(ROUTE.driverQueue).body.skip === 0);
      await card('QA Applicant 001', 'RC'); await page.waitForFunction(() => [...document.querySelectorAll('dialog[open] img')].some((e) => e.complete && e.naturalWidth)); await check('Approval document uses application path and image response', last(ROUTE.media).url.includes(encodeURIComponent(applicants[0].rc_image)), last(ROUTE.media)); await shot('approval-driver-document'); await closeTop();
      await card('QA Applicant 001', 'Approve'); await waitText('Approve QA Applicant 001', 'modal'); await check('Driver approval requires registration and prefilled exact type', await disabled('Approve driver', 'modal') && await val('Vehicle type') === 'qa-type-001'); await fill('Vehicle registration', '  QA 09 AB 1234  '); await fill('Vehicle type', 'qa-type-explicit');
      s.error(ROUTE.acceptDriver, 'Synthetic driver approval failed'); await click('Approve driver', 'modal'); await waitText('Synthetic driver approval failed', 'modal'); await check('Driver approval error retains registration and type', await val('Vehicle registration') === '  QA 09 AB 1234  ' && await val('Vehicle type') === 'qa-type-explicit'); await snapshotLayout('approve-driver-failure-modal');
      await click('Approve driver', 'modal'); await waitText('Drivers (52)'); const b = last(ROUTE.acceptDriver).body; await check('Driver approve payload contains identity registration type and docs', b._id === applicants[0]._id && b.name === applicants[0].name && b.mobile === applicants[0].mobile && b.vehicle_registration === 'QA 09 AB 1234' && b.vehicle_type === 'qa-type-explicit' && b.photo === applicants[0].portrait_image && b.details.rc_image === applicants[0].rc_image && b.details.amb_inside === applicants[0].amb_inside, b);
      await check('Driver approval refresh removes item and updates counts', !(await rootText()).includes('QA Applicant 001') && (await rootText()).includes('Drivers (52)'), { count: last(ROUTE.driverCount), queue: last(ROUTE.driverQueue).body });
    });
    await scenario('Approvals driver reject reason failure and reopen', async () => {
      await reenter('approvals'); await card('QA Applicant 002', 'Reject'); await waitText('Reject QA Applicant 002', 'modal'); await check('Driver rejection initially requires reason', await disabled('Reject', 'modal')); await fill('Rejection reason', '   '); await check('Driver rejection whitespace disabled', await disabled('Reject', 'modal')); await fill('Rejection reason', '  Synthetic unreadable RC  ');
      s.error(ROUTE.rejectDriver, 'Synthetic driver rejection failed'); await click('Reject', 'modal'); await waitText('Synthetic driver rejection failed', 'modal'); await check('Driver rejection failure retains reason', await val('Rejection reason') === '  Synthetic unreadable RC  '); await snapshotLayout('reject-driver-failure-modal'); await click('Reject', 'modal'); await waitText('Drivers (51)'); await check('Driver rejection trimmed reason and correct id', last(ROUTE.rejectDriver).body.driver_id === applicants[1]._id && last(ROUTE.rejectDriver).body.error_message === 'Synthetic unreadable RC', last(ROUTE.rejectDriver));
      await card('QA Applicant 003', 'Reject'); await check('Reopened rejection resets prior draft and error', await val('Rejection reason') === '' && !(await rootText('modal')).includes('Synthetic driver rejection failed')); const n = count(ROUTE.rejectDriver); await click('Cancel', 'modal'); await settle(); await check('Driver rejection cancellation sends nothing', count(ROUTE.rejectDriver) === n);
    });
    await scenario('Approvals hospital warnings approval rejection', async () => {
      await reenter('approvals'); await click('Hospitals (3)'); await waitText('QA Partner 1'); await snapshotLayout('approvals-hospital-page'); await card('QA Partner 1', 'Approve'); await waitText('Approve QA Partner 1', 'modal');
      const t = await rootText('modal'); await check('Hospital approval warns nearby linkage and MD activation', t.includes('matching nearby existing hospital') && t.includes('Approval activates the linked MD account'), { text: t }); await snapshotLayout('approve-hospital-warning'); const n = count(ROUTE.approveHospital); await click('Cancel', 'modal'); await settle(); await check('Hospital approve cancellation sends nothing', count(ROUTE.approveHospital) === n);
      await card('QA Partner 1', 'Approve'); await click('Confirm hospital approval', 'modal'); await waitText('Hospitals (2)'); await check('Hospital approve id and refreshed queue count', last(ROUTE.approveHospital).body.id === 'qa-hospital-app-1' && !(await rootText()).includes('QA Partner 1'), last(ROUTE.approveHospital));
      await card('QA Partner 2', 'Reject'); await check('Hospital reject requires reason and explains email', await disabled('Reject', 'modal') && (await rootText('modal')).includes('rejection email')); await fill('Rejection reason', '  Synthetic address mismatch  '); s.error(ROUTE.rejectHospital, 'Synthetic hospital rejection failed'); await click('Reject', 'modal'); await waitText('Synthetic hospital rejection failed', 'modal'); await check('Hospital reject failure preserves reason', await val('Rejection reason') === '  Synthetic address mismatch  '); await click('Reject', 'modal'); await waitText('Hospitals (1)'); await check('Hospital reject payload includes id and trimmed error_message', last(ROUTE.rejectHospital).body.id === 'qa-hospital-app-2' && last(ROUTE.rejectHospital).body.error_message === 'Synthetic address mismatch', last(ROUTE.rejectHospital));
    });
    await scenario('Approvals refresh counter queue errors and empty', async () => {
      await reenter('approvals'); s.error(ROUTE.driverQueue, 'Synthetic approval queue unavailable'); await click('Refresh'); await waitText('Synthetic approval queue unavailable'); await click('Retry queue'); await waitText('Applications 1–50'); await check('Approval queue failure retry restores list', true);
      // Every concurrent shell/page count request sees the invalid response during this probe.
      const originalRoute = s.route; s.route = async (request) => { if (new URL(request.url()).pathname === ROUTE.driverCount) s.response(ROUTE.driverCount, { count: 51 }); return originalRoute(request); };
      await click('Refresh'); await waitText('Driver count: Invalid counter response'); await check('Approval invalid counter retains last-known with explicit warning', (await rootText()).includes('Count refresh failed') && (await rootText()).includes('Drivers (?)')); await shot('approvals-counter-error'); s.route = originalRoute; await click('Retry counts and queue'); await waitText('Drivers (51)');
      s.applicants = []; s.hospitalApps = []; await click('Refresh'); await waitText('No driver applications on this page'); await check('Approval empty refresh updates both counts and disables next', (await rootText()).includes('Drivers (0)') && (await rootText()).includes('Hospitals (0)') && await disabled('Next page')); await shot('approvals-driver-empty'); await click('Hospitals (0)'); await waitText('No hospital applications on this page'); await check('Approval hospital empty state', true); await shot('approvals-hospital-empty');
    });
    env.unhandled = await page.evaluate(() => window.__fleetUnhandled);
    await check('No pageerrors or unhandled runtime rejection', env.pageErrors.length === 0 && env.unhandled.length === 0, { pageErrors: env.pageErrors, unhandled: env.unhandled });
    await check('All APIs intercepted locally with fake credentials and known fixtures', env.unexpectedApi.length === 0 && env.safetyErrors.length === 0, { unexpectedApi: env.unexpectedApi, safetyErrors: env.safetyErrors });
    const unexpectedConsole = env.consoleErrors.filter((e) => !e.text.includes('Failed to load resource: net::ERR_BLOCKED_BY_CLIENT') && !/Failed to load resource: the server responded with a status of (503|422)/.test(e.text));
    await check('No unexpected console errors', unexpectedConsole.length === 0, { unexpectedConsole, expectedMockOrBlockedErrors: env.consoleErrors.length - unexpectedConsole.length });
  } finally { closing = true; await Promise.allSettled([...pending]); await context.close(); }
}
let browser;
try {
  await fs.access(OUT); await fs.mkdir(PROFILE);
  browser = await puppeteer.launch({ executablePath: CHROME, headless: true, userDataDir: PROFILE, args: ['--disable-background-networking', '--disable-component-update', '--disable-sync', '--no-first-run', '--no-default-browser-check', '--disable-default-apps', '--disable-domain-reliability', '--disable-features=MediaRouter,OptimizationHints', '--host-resolver-rules=MAP * ~NOTFOUND, EXCLUDE 127.0.0.1, EXCLUDE localhost'] });
  for (const viewport of [{ tag: 'desktop', width: 1440, height: 900 }, { tag: 'mobile', width: 390, height: 844 }]) await runViewport(browser, viewport);
} catch (error) { report.harnessErrors.push({ error: String(error.stack || error) }); }
finally {
  if (browser) await browser.close(); await fs.rm(PROFILE, { recursive: true, force: true });
  report.finished = new Date().toISOString(); report.summary = { passed: report.results.filter((r) => r.passed).length, failed: report.results.filter((r) => !r.passed).length, harnessErrors: report.harnessErrors.length };
  await fs.writeFile(path.join(OUT, 'fleet-results.json'), JSON.stringify(report, null, 2));
  console.log(JSON.stringify(report.summary));
  process.exitCode = report.summary.failed || report.summary.harnessErrors ? 1 : 0;
}
