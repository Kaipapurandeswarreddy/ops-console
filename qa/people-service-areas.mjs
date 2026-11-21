import puppeteer from 'puppeteer-core';
import fs from 'node:fs/promises';
import path from 'node:path';
import assert from 'node:assert/strict';
import { fileURLToPath } from 'node:url';

// Isolated synthetic browser only. Run: node D:/Ambigo/ambigo-ops-console/qa/people-service-areas.mjs
const ROOT = path.dirname(fileURLToPath(import.meta.url));
const OUT = path.join(ROOT, 'tour', 'people-service-areas');
const ORIGIN = 'http://127.0.0.1:5180';
const CHROME = 'C:/Program Files/Google/Chrome/Application/chrome.exe';
const API = '/api/v2';
const USERS = `${API}/admin/users/list`;
const HISTORY = `${API}/admin/rides/user/list`;
const REFERRALS = `${API}/admin/referral/config`;
const FEEDBACK = `${API}/admin/feedback/list`;
const CITIES = `${API}/admin/hospital/cities/list`;
const STATUS = `${API}/admin/hospital/city/sync/status`;
const SYNC = `${API}/admin/hospital/city/sync`;
const ADD = `${API}/admin/hospital/cities/add`;
const UPDATE = `${API}/admin/hospital/cities/update`;
const TYPES = ['user_to_user', 'user_to_driver', 'driver_to_user', 'driver_to_driver'];
const source = {
  users: 'D:/Ambigo/ambigo-ops-console/src/pages/Customers.jsx:35-158',
  referrals: 'D:/Ambigo/ambigo-ops-console/src/pages/Customers.jsx:184-287',
  numbers: 'D:/Ambigo/ambigo-ops-console/src/pages/Customers.jsx:194-198 (Number(value) accepts non-decimal numeric prefixes)',
  feedback: 'D:/Ambigo/ambigo-ops-console/src/pages/Customers.jsx:292-357',
  cities: 'D:/Ambigo/ambigo-ops-console/src/pages/Insights.jsx:96-424',
  sync: 'D:/Ambigo/ambigo-ops-console/src/pages/Insights.jsx:165-231,254-313,336-379',
  layout: 'D:/Ambigo/ambigo-ops-console/src/ui.jsx:255-270,293-338; D:/Ambigo/ambigo-ops-console/src/styles.css:158-161,362-369',
};
const report = { started: new Date().toISOString(), origin: ORIGIN, syntheticOnly: true, results: [], environments: [], harnessErrors: [] };
const unhandled = (error) => { report.harnessErrors.push({ type: 'unhandledRejection', message: String(error?.stack || error) }); process.exitCode = 1; };
process.on('unhandledRejection', unhandled);
const clone = (value) => JSON.parse(JSON.stringify(value));
const stamp = (n) => new Date(Date.UTC(2026, 0, 1) + n * 3600000).toISOString();
const userRows = Array.from({ length: 100 }, (_, i) => ({
  _id: `synthetic-user-${String(i + 1).padStart(3, '0')}`, name: `QA User ${String(i + 1).padStart(3, '0')}`,
  mobile: `+91 00000 ${String(i + 1).padStart(5, '0')}`, my_referral_code: `OWN${i + 1}`, referral_code: i % 2 ? '' : 'USED-QA',
  location: { type: 'Point', coordinates: [78.4867, 17.385] }, created_at: stamp(200 - i),
}));
const rides = (id, count = 3) => Array.from({ length: count }, (_, i) => ({
  _id: `${id}-ride-${String(i + 1).padStart(3, '0')}`, status: i % 2 ? 'CANCELLED' : 'COMPLETED',
  time: { created_at: stamp(i + 1) }, fare: { total: 1250.5 + i }, pickup_address: `Synthetic pickup ${i + 1}`,
  drop_address: `Synthetic drop ${i + 1}`, driver_id: 'synthetic-driver', driver_name: 'QA Driver',
  hospital_id: 'synthetic-hospital', hospital_name: 'QA Hospital', amb_type_id: 'synthetic-ambulance', amb_type_name: 'Basic',
}));
const feedbackRows = [5, 4.5, 3.75, 2.25, 1.5, 0, 6, '4', null].map((rating, i) => ({
  _id: `synthetic-feedback-${i}`, user_id: `synthetic-user-${i}`, user_name: i < 5 ? `QA Reviewer ${i}` : null,
  driver_id: `synthetic-driver-${i}`, driver_name: i < 5 ? `QA Driver ${i}` : null, ride_id: `synthetic-ride-${i}`,
  rating, content: i === 1 ? 'Exact fractional score 4.5\nSecond line stays verbatim.' : `Synthetic comment ${i}`,
  created_at: stamp(100 - i),
}));
const originalCities = [
  { _id: 'synthetic-area-enabled', name: 'QA Hyderabad', lat: 17.385, lng: 78.4867, radius_m: 12500, max_per_category: 40, enabled: true, last_fetched: '0001-01-01T00:00:00Z' },
  { _id: 'synthetic-area-disabled', name: 'QA Disabled', lat: 12.9716, lng: 77.5946, radius_m: 60000, max_per_category: 5, enabled: false, last_fetched: stamp(10) },
];

function fixtures(env) {
  const state = {
    users: clone(userRows), history: new Map(), referrals: [{ _id: 'synthetic-config-1', type: TYPES[0], enabled: true, referrer_amount: 10.5, new_user_amount: 20, rides_required: 2 }],
    feedback: clone(feedbackRows), cities: clone(originalCities), status: { running: false }, syncMode: 'accepted', queues: new Map(), pending: new Set(),
  };
  state.queue = (key, response) => {
    const q = state.queues.get(key) || []; q.push(response); state.queues.set(key, q);
  };
  state.hold = (key, data, status = 200) => {
    let release;
    const gate = new Promise((resolve) => { release = resolve; });
    const entry = { data, status, gate, release, started: false, done: false };
    state.pending.add(entry); state.queue(key, entry); return entry;
  };
  state.releaseAll = () => { for (const p of state.pending) p.release(); };
  state.error = (key, detail, status = 503) => state.queue(key, { status, data: { detail } });
  state.requests = (pathname, method) => env.requests.filter((r) => r.path === pathname && (!method || r.method === method));
  state.wait = async (predicate, label) => {
    const end = Date.now() + 8000;
    while (!predicate()) {
      if (Date.now() > end) throw new Error(`Fixture event timed out: ${label}`);
      await new Promise((resolve) => setTimeout(resolve, 20));
    }
  };
  state.route = async (request) => {
    const url = new URL(request.url());
    if (!url.pathname.includes('/api/v2/')) {
      if (url.origin === ORIGIN && request.method() === 'GET') return request.continue();
      if (['data:', 'blob:', 'about:'].includes(url.protocol)) return request.continue();
      env.blockedRemote.push({ url: request.url(), method: request.method() });
      return request.abort('blockedbyclient');
    }
    const body = request.postData() ? JSON.parse(request.postData()) : undefined;
    const record = { path: url.pathname, method: request.method(), body, time: new Date().toISOString(), url: request.url() };
    env.requests.push(record);
    assert.equal(url.origin, ORIGIN, 'Synthetic API must use the local base');
    assert.equal(request.headers().authorization, 'Bearer synthetic-ops-token-not-a-credential');
    assert.equal(request.headers()['x-api-key'], 'synthetic-api-key');
    const key = `${request.method()} ${url.pathname}`;
    const userKey = url.pathname === HISTORY ? `${key} ${body.id}` : key;
    const q = state.queues.get(userKey) || state.queues.get(key);
    let response = q?.shift();
    if (response) {
      response.started = true;
      if (response.gate) await response.gate;
    } else {
      switch (url.pathname) {
        case `${API}/admin/drivers/unverified/counter`: response = { data: '2' }; break;
        case `${API}/admin/hospitals/pending/counter`: response = { data: { count: 1 } }; break;
        case `${API}/admin/rides/ongoing/list`: response = { data: [] }; break;
        case USERS: response = { data: state.users.slice(body.skip, body.skip + body.limit) }; break;
        case HISTORY: response = { data: state.history.get(body.id) ?? rides(body.id) }; break;
        case REFERRALS:
          if (request.method() === 'POST') { state.referrals = clone(body); response = { data: { saved: true } }; }
          else response = { data: state.referrals };
          break;
        case FEEDBACK: response = { data: state.feedback }; break;
        case CITIES: response = { data: state.cities }; break;
        case STATUS: response = { data: state.status }; break;
        case ADD:
        case UPDATE: {
          const city = { ...body, _id: body._id || 'synthetic-added-area', radius_m: body.radius_km * 1000, last_fetched: '0001-01-01T00:00:00Z' };
          delete city.radius_km;
          if (url.pathname === ADD) state.cities.push(city);
          else state.cities = state.cities.map((old) => old._id === city._id ? city : old);
          response = { data: { saved: true } }; break;
        }
        case SYNC:
          state.status = { running: true, city_id: body.id };
          response = state.syncMode === 'conflict' ? { status: 409, data: { detail: 'Synthetic sync conflict' } } : { status: 202, data: { accepted: true } };
          break;
        default:
          env.unexpectedApi.push(record); response = { status: 501, data: { detail: 'Synthetic fixture deliberately blocks unknown API route' } };
      }
    }
    record.status = response.status || 200;
    record.response = clone(response.data);
    await request.respond({ status: record.status, contentType: 'application/json', body: JSON.stringify(response.data) });
    response.done = true;
    if (response.gate) state.pending.delete(response);
  };
  return state;
}

async function runViewport(browser, viewport) {
  const env = { tag: viewport.tag, viewport, requests: [], blockedRemote: [], unexpectedApi: [], consoleErrors: [], warnings: [], pageErrors: [], requestFailures: [], dialogs: [], screenshots: [], overflows: [], actions: [] };
  report.environments.push(env);
  const context = await browser.createBrowserContext();
  const page = await context.newPage();
  const state = fixtures(env);
  let dialogDecision = false;
  let currentSource = source.users;
  let currentCase = 'startup';
  let closing = false;
  let shotNumber = 0;
  const pendingTasks = new Set();
  const tracked = (promise) => {
    const task = promise.catch((error) => { if (!closing) report.harnessErrors.push({ viewport: env.tag, case: currentCase, message: String(error.stack || error) }); }).finally(() => pendingTasks.delete(task));
    pendingTasks.add(task);
  };
  page.on('request', (request) => tracked(state.route(request)));
  page.on('dialog', (dialog) => tracked((async () => {
    env.dialogs.push({ type: dialog.type(), message: dialog.message(), accept: dialogDecision, case: currentCase });
    if (dialogDecision) await dialog.accept(); else await dialog.dismiss();
  })()));
  page.on('console', (message) => {
    const entry = { case: currentCase, message: message.text(), location: message.location() };
    if (message.type() === 'error') env.consoleErrors.push(entry);
    if (message.type() === 'warning') env.warnings.push(entry);
  });
  page.on('pageerror', (error) => env.pageErrors.push({ case: currentCase, message: error.stack || error.message }));
  page.on('requestfailed', (request) => env.requestFailures.push({ url: request.url(), failure: request.failure(), case: currentCase }));
  await page.setViewport({ width: viewport.width, height: viewport.height, deviceScaleFactor: 1, isMobile: viewport.tag === 'mobile', hasTouch: viewport.tag === 'mobile' });
  page.setDefaultTimeout(8000);
  await page.setBypassServiceWorker(true);
  await page.setCacheEnabled(false);
  await page.setRequestInterception(true);
  await page.evaluateOnNewDocument((origin) => {
    localStorage.setItem('ambigo_ops_token', 'synthetic-ops-token-not-a-credential');
    localStorage.setItem('ambigo_api_key', 'synthetic-api-key');
    localStorage.setItem('ambigo_api_base', origin);
    window.__qaUnhandled = [];
    window.addEventListener('unhandledrejection', (event) => window.__qaUnhandled.push(String(event.reason?.stack || event.reason)));
  }, ORIGIN);

  const text = (selector = 'body') => page.$eval(selector, (el) => el.innerText);
  const waitText = (value, selector = 'body', present = true) => page.waitForFunction((s, v, expected) => (document.querySelector(s)?.innerText.includes(v) || false) === expected, {}, selector, value, present);
  const noDialog = () => page.waitForFunction(() => !document.querySelector('dialog[open]'));
  const element = async (kind, value, index = 0, scope = 'body') => {
    const handle = await page.evaluateHandle((kind, value, index, scope) => {
      const root = document.querySelector(scope);
      const visible = (el) => !!(el && el.getClientRects().length && getComputedStyle(el).visibility !== 'hidden');
      if (!root) return null;
      if (kind === 'button') return [...root.querySelectorAll('button')].filter((el) => visible(el) && (el.textContent.trim() === value || el.getAttribute('aria-label') === value))[index] || null;
      if (kind === 'input') return [...root.querySelectorAll('input:not([type="checkbox"])')].filter((el) => visible(el) && ([...(el.labels || [])].some((label) => label.textContent.trim().startsWith(value)) || el.placeholder === value || el.getAttribute('aria-label') === value))[index] || null;
      if (kind === 'rowbutton') {
        const [needle, label] = value;
        const row = [...root.querySelectorAll('tbody tr')].find((el) => el.textContent.includes(needle));
        return [...(row?.querySelectorAll('button') || [])].find((el) => visible(el) && el.textContent.trim() === label) || null;
      }
      return [...root.querySelectorAll(value)].filter(visible)[index] || null;
    }, kind, value, index, scope);
    const el = handle.asElement();
    if (!el) { await handle.dispose(); throw new Error(`No visible ${kind}: ${JSON.stringify(value)} index=${index} scope=${scope}`); }
    return el;
  };
  const click = async (label, scope = 'body', index = 0) => {
    const el = await element('button', label, index, scope);
    env.actions.push({ case: currentCase, action: 'click', label, scope });
    await el.click(); await el.dispose();
  };
  const rowClick = async (needle, label) => {
    const el = await element('rowbutton', [needle, label]);
    env.actions.push({ case: currentCase, action: 'row-click', needle, label });
    await el.click(); await el.dispose();
  };
  const fill = async (label, value, index = 0, scope = 'body') => {
    const el = await element('input', label, index, scope);
    await el.click({ clickCount: 3 });
    await page.keyboard.down('Control'); await page.keyboard.press('a'); await page.keyboard.up('Control');
    await page.keyboard.press('Backspace'); if (value) await page.keyboard.type(value);
    env.actions.push({ case: currentCase, action: 'type', label, value, index });
    await el.dispose();
  };
  const inputValue = async (label, index = 0, scope = 'body') => {
    const el = await element('input', label, index, scope); const value = await el.evaluate((e) => e.value); await el.dispose(); return value;
  };
  const disabled = async (label, scope = 'body', index = 0) => {
    const el = await element('button', label, index, scope); const result = await el.evaluate((e) => e.disabled || e.getAttribute('aria-disabled') === 'true'); await el.dispose(); return result;
  };
  const rowDisabled = async (needle, label) => {
    const el = await element('rowbutton', [needle, label]); const result = await el.evaluate((e) => e.disabled || e.getAttribute('aria-disabled') === 'true'); await el.dispose(); return result;
  };
  const switchClick = async (index = 0, scope = 'body') => {
    const el = await element('css', '[role="switch"]', index, scope); await el.click(); await el.dispose();
    env.actions.push({ case: currentCase, action: 'switch-click', index, scope });
  };
  const navigate = async (id) => {
    await noDialog();
    if (viewport.tag === 'mobile') {
      await click('Search');
      await page.waitForSelector('input[placeholder="Search pages and actions…"]', { visible: true });
      await fill('Search pages and actions…', id === 'cities' ? 'Cities' : id);
      const el = await element('css', '.lg-cmd-row', 0, 'dialog[open]'); await el.click(); await el.dispose();
    } else {
      const el = await element('css', `[data-nav="${id}"]`); await el.click(); await el.dispose();
    }
    env.actions.push({ case: currentCase, action: 'navigate', id, method: viewport.tag === 'mobile' ? 'Search palette click/type/click' : 'data-nav click' });
    const heading = { users: 'Users', referrals: 'Referrals', feedback: 'Feedback', cities: 'Hospital service areas' }[id];
    await page.waitForFunction((heading) => [...document.querySelectorAll('h2')].some((e) => e.textContent.trim() === heading), {}, heading);
  };
  const reenter = async (id) => {
    state.releaseAll();
    if (await page.$('dialog[open]')) { await page.keyboard.press('Escape'); await noDialog(); }
    await navigate(id === 'users' ? 'feedback' : 'users');
    await navigate(id);
  };
  const screenshot = async (name) => {
    const filename = `${env.tag}-${String(++shotNumber).padStart(3, '0')}-${name.replace(/[^a-z0-9-]+/gi, '-').slice(0, 95)}.png`;
    const filepath = path.join(OUT, filename);
    await page.screenshot({ path: filepath }); env.screenshots.push(filepath); return filepath;
  };
  const snapshot = async (name) => {
    const filename = path.join(OUT, `${env.tag}-${name.replace(/[^a-z0-9-]+/gi, '-').slice(0, 100)}.json`);
    const data = await page.evaluate(() => ({ text: document.body.innerText, inputs: [...document.querySelectorAll('input')].map((el) => ({ labels: [...el.labels || []].map((l) => l.textContent), value: el.value, checked: el.checked, invalid: el.getAttribute('aria-invalid') })), buttons: [...document.querySelectorAll('button')].filter((el) => el.getClientRects().length).map((el) => ({ text: el.textContent.trim(), label: el.getAttribute('aria-label'), disabled: el.disabled || el.getAttribute('aria-disabled') === 'true' })) }));
    await fs.writeFile(filename, JSON.stringify(data, null, 2)); return filename;
  };
  const check = async (name, condition, evidence = {}, suspected = currentSource) => {
    const result = { viewport: env.tag, case: currentCase, name, passed: !!condition, evidence, suspectedSource: condition ? undefined : suspected };
    report.results.push(result);
    if (!condition) {
      result.screenshot = await screenshot(`FAIL-${name}`);
      result.snapshot = await snapshot(`FAIL-${name}`);
    }
    console.log(`${condition ? 'PASS' : 'FAIL'} [${env.tag}] ${name}${condition ? '' : ` ${JSON.stringify(evidence)}`}`);
    return condition;
  };
  const scenario = async (name, suspected, fn) => {
    currentCase = name; currentSource = suspected;
    try { await fn(); }
    catch (error) { await check(`${name}: flow completed`, false, { error: error.stack || error.message, text: (await text().catch(() => '')).slice(-18000) }); }
  };
  const overflow = async (name) => {
    const detail = await page.evaluate(() => {
      const main = document.querySelector('.lg-main-scroll');
      const dialogs = [...document.querySelectorAll('dialog[open]')].map((el) => {
        const r = el.getBoundingClientRect(); return { label: el.getAttribute('aria-label'), left: r.left, right: r.right, top: r.top, bottom: r.bottom, scrollWidth: el.scrollWidth, clientWidth: el.clientWidth, scrollHeight: el.scrollHeight, clientHeight: el.clientHeight };
      });
      const tables = [...document.querySelectorAll('table')].map((table) => {
        let scroll = table.parentElement;
        while (scroll && !['auto', 'scroll'].includes(getComputedStyle(scroll).overflowX)) scroll = scroll.parentElement;
        return { width: table.getBoundingClientRect().width, containedScroller: !!scroll, scrollerClientWidth: scroll?.clientWidth, scrollerScrollWidth: scroll?.scrollWidth };
      });
      return { docOver: document.documentElement.scrollWidth - document.documentElement.clientWidth, mainOver: main ? main.scrollWidth - main.clientWidth : null, viewportWidth: innerWidth, viewportHeight: innerHeight, dialogs, tables };
    });
    env.overflows.push({ name, ...detail });
    await check(`${name}: no horizontal viewport overflow`, detail.docOver <= 1 && detail.mainOver <= 1 && detail.dialogs.every((d) => d.left >= -1 && d.right <= detail.viewportWidth + 1 && d.scrollWidth <= d.clientWidth + 1), detail, source.layout);
    await screenshot(name);
  };
  const top = () => page.evaluate(() => document.querySelector('.lg-main-scroll')?.scrollTo({ top: 0, left: 0, behavior: 'instant' }));
  const waitUsers = () => waitText('50 users loaded on this page');
  const waitCities = () => waitText('QA Hyderabad');
  const waitReferrals = () => page.waitForFunction(() => document.querySelectorAll('[role="switch"]').length === 4);
  const fields = { name: 'Name', lat: 'Latitude', lng: 'Longitude', radius_km: 'Radius (km', max_per_category: 'Maximum per category' };
  const fillArea = async (data) => { for (const [key, value] of Object.entries(data)) await fill(fields[key], value, 0, 'dialog[open]'); };
  const mutationCount = () => env.requests.filter((r) => [ADD, UPDATE, SYNC].includes(r.path)).length;

  try {
    await page.goto(`${ORIGIN}/`, { waitUntil: 'domcontentloaded', timeout: 30000 });
    await page.waitForSelector('[data-nav="users"]');
    await scenario('Users paging and read-only details', source.users, async () => {
      await navigate('users'); await waitUsers();
      await check('Users request limit=50 skip=0', JSON.stringify(state.requests(USERS).at(-1).body) === JSON.stringify({ limit: 50, skip: 0 }), state.requests(USERS).at(-1));
      await check('Users renders 50 rows and previous is disabled', await page.$$eval('tbody tr', (rows) => rows.length) === 50 && await disabled('Previous'));
      await top(); await overflow('users');
      await fill('Search users…', 'QA User 001');
      await waitText('1 of 50');
      await check('Users search filters current page only', await page.$$eval('tbody tr', (rows) => rows.length) === 1);
      await fill('Search users…', '');
      await click('Next'); await waitText('Page 2 · 50 users loaded on this page');
      await check('Users next page sends skip=50', state.requests(USERS).at(-1).body.skip === 50 && (await text()).includes('QA User 051') && !(await text()).includes('QA User 001'));
      await click('Next'); await waitText('No users on this page. Use Previous to return.');
      await check('Full final page permits an empty next page', state.requests(USERS).at(-1).body.skip === 100 && await disabled('Next') && !(await disabled('Previous')));
      await screenshot('users-empty-page');
      await click('Previous'); await waitText('Page 2 · 50 users loaded on this page');
      await click('Previous'); await waitUsers();
      state.history.set('synthetic-user-001', rides('synthetic-user-001', 105));
      await rowClick('QA User 001', 'View'); await waitText('History includes up to 100 recent rides', 'dialog[open]');
      await page.waitForFunction(() => document.querySelectorAll('dialog[open] details').length === 100);
      const detail = await text('dialog[open]');
      await check('User details show identity, referral codes and longitude/latitude', ['synthetic-user-001', 'OWN1', 'USED-QA', '78.4867, 17.385'].every((value) => detail.includes(value)), { detail: detail.slice(0, 1200) });
      const summaries = await page.$$eval('dialog[open] summary', (rows) => rows.map((r) => r.textContent));
      await check('History sorted newest first and capped at 100', summaries.length === 100 && summaries[0].includes('1,354.5') && summaries.at(-1).includes('1,255.5'), { count: summaries.length, first: summaries[0], last: summaries.at(-1) });
      const summary = await element('css', 'summary', 0, 'dialog[open]'); await summary.click(); await summary.dispose();
      const expandedHistory = await page.$eval('dialog[open] details', (e) => ({ open: e.open, text: e.innerText }));
      await check('Expandable history shows addresses, fare and related IDs', expandedHistory.open && ['synthetic-user-001-ride-105', 'Synthetic pickup 105', 'Synthetic drop 105', 'synthetic-hospital', 'synthetic-ambulance'].every((value) => expandedHistory.text.includes(value)), { request: state.requests(HISTORY).at(-1), expandedHistory });
      await overflow('user-details-history');
      await click('Close', 'dialog[open]'); await noDialog();
    });

    await scenario('Users stale response and errors', source.users, async () => {
      await reenter('users'); await waitUsers();
      const held = state.hold(`POST ${HISTORY} synthetic-user-001`, [{ ...rides('synthetic-user-001')[0], pickup_address: 'STALE-ALICE-ONLY' }]);
      await rowClick('QA User 001', 'View'); await state.wait(() => held.started, 'held Alice history requested');
      await waitText('Loading ride history', 'dialog[open]');
      await click('Close', 'dialog[open]'); await noDialog();
      await rowClick('QA User 002', 'View'); await page.waitForSelector('dialog[open] details');
      held.release(); await state.wait(() => held.done, 'held Alice response delivered');
      await page.evaluate(() => new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve))));
      await check('Switching users ignores stale history response', (await text('dialog[open]')).includes('synthetic-user-002') && !(await text('dialog[open]')).includes('STALE-ALICE-ONLY') && await page.$$eval('dialog[open] details', (els) => els.length) === 3);
      await screenshot('users-stale-response');
      state.error(`POST ${HISTORY} synthetic-user-002`, 'Synthetic history unavailable', 403);
      await click('Refresh', 'dialog[open]'); await waitText('Synthetic history unavailable', 'dialog[open]');
      await check('History error retains data and offers actionable retry', (await text('dialog[open]')).includes('Check your admin access and API key') && (await text('dialog[open]')).includes('Previously loaded data may be outdated.'));
      state.history.set('synthetic-user-002', []);
      await click('Retry', 'dialog[open]'); await waitText('No recent rides returned for this user.', 'dialog[open]');
      await check('History retry recovers to explicit empty state', await page.$$eval('dialog[open] details', (rows) => rows.length) === 0);
      await click('Close', 'dialog[open]'); await noDialog();
      state.error(`POST ${USERS}`, 'Synthetic user list unavailable');
      await reenter('users'); await waitText('Synthetic user list unavailable');
      await check('Initial users error exposes retry and disables next', await disabled('Next') && (await text()).includes('Check the API connection/settings'));
      await click('Retry'); await waitUsers();
      await check('Users retry restores data', await page.$$eval('tbody tr', (rows) => rows.length) === 50);
      state.queue(`POST ${USERS}`, { data: { items: [] } });
      await click('Refresh'); await waitText('Unexpected response: expected a list.');
      await check('Malformed users response rejected without discarding loaded page', (await text()).includes('Previously loaded data may be outdated.') && await page.$$eval('tbody tr', (rows) => rows.length) === 50 && await disabled('Next'));
      state.users = [];
      await click('Retry'); await waitText('No user accounts returned.');
      await check('Users empty first page disables both pagination controls', await disabled('Previous') && await disabled('Next'));
      await screenshot('users-empty');
      state.users = clone(userRows);
    });

    await scenario('Referrals defaults and strict numbers', source.referrals, async () => {
      await reenter('referrals'); await waitReferrals();
      const defaults = await page.$$eval('.lg-dash-grid > *', (cards) => cards.map((c) => ({ values: [...c.querySelectorAll('input:not([type="checkbox"])')].map((e) => e.value), checked: c.querySelector('[role="switch"]')?.checked, text: c.innerText })));
      await check('Three missing referral types use disabled unsaved zero defaults', defaults.length === 4 && defaults.slice(1).every((c) => !c.checked && c.values.every((v) => v === '0') && c.text.includes('Unsaved default')), defaults);
      await check('Existing referral ID and enabled setting preserved', defaults[0].checked && defaults[0].text.includes('synthetic-config-1'));
      await top(); await overflow('referrals');
      const invalid = [
        ['Referrer reward', '', 'blank'], ['Referrer reward', '   ', 'whitespace'], ['Referrer reward', '-1', 'negative'],
        ['Referrer reward', 'Infinity', 'infinity'], ['Referrer reward', 'NaN', 'NaN'], ['Referrer reward', '12oops', 'numeric-suffix'],
        ['Referrer reward', '1e309', 'overflow'], ['Rides required', '1.5', 'fractional-rides'],
        ['Referrer reward', '0x10', 'hexadecimal'], ['Referrer reward', '0b10', 'binary'],
      ];
      for (const [label, value, name] of invalid) {
        await fill(label, value);
        const isDisabled = await disabled('Save all settings');
        await check(`Referral strict numeric rejects ${name}`, isDisabled, { label, typed: value, saveDisabled: isDisabled, inlineErrors: await page.$$eval('[aria-invalid="true"]', (els) => els.length) }, source.numbers);
        await fill(label, label === 'Rides required' ? '2' : '10.5');
      }
      await fill('Referrer reward', '12.75');
      await fill('Rides required', '3');
      await switchClick(1);
      await check('Valid decimal rewards and integer rides enable save', !(await disabled('Save all settings')));
    });

    await scenario('Referrals confirm, whole-array save and failure retention', source.referrals, async () => {
      await waitReferrals();
      await fill('Referrer reward', '12.75'); await fill('Rides required', '3');
      const before = state.requests(REFERRALS, 'POST').length;
      dialogDecision = false;
      await click('Save all settings');
      await state.wait(() => env.dialogs.some((d) => d.case === currentCase), 'referral confirmation');
      await check('Cancel referral confirmation sends no save', state.requests(REFERRALS, 'POST').length === before && env.dialogs.at(-1).message.includes('all four'));
      state.error(`POST ${REFERRALS}`, 'Synthetic referral save failed');
      dialogDecision = true; await click('Save all settings'); await waitText('Synthetic referral save failed');
      const failed = state.requests(REFERRALS, 'POST').at(-1);
      await check('Confirmed referral save posts all four configurations as numeric/boolean data', Array.isArray(failed.body) && failed.body.length === 4 && failed.body.every((c) => TYPES.includes(c.type) && ['referrer_amount', 'new_user_amount', 'rides_required'].every((k) => typeof c[k] === 'number') && typeof c.enabled === 'boolean' && !('missing' in c)) && failed.body[0]._id === 'synthetic-config-1', failed);
      await check('Save failure retains editable drafts', await inputValue('Referrer reward') === '12.75' && await inputValue('Rides required') === '3' && (await text()).includes('Your drafts are retained') && !(await disabled('Save all settings')));
      await screenshot('referrals-save-failure-retained');
      await click('Save all settings'); await waitText('Reward settings saved. Check the configuration below;');
      await check('Retry saves and verifies stored configs', await disabled('Save all settings') && state.referrals[0].referrer_amount === 12.75 && state.referrals[0].rides_required === 3 && !(await text()).includes('Unsaved default'));
      await fill('Referrer reward', '99.25');
      const reads = state.requests(REFERRALS, 'GET').length;
      dialogDecision = false; await click('Refresh');
      await check('Declining discard retains draft and avoids refresh request', await inputValue('Referrer reward') === '99.25' && state.requests(REFERRALS, 'GET').length === reads);
      dialogDecision = true; await click('Refresh');
      await page.waitForFunction(() => [...document.querySelectorAll('input')].some((el) => el.value === '12.75'));
      await check('Confirmed discard reloads stored reward', await inputValue('Referrer reward') === '12.75');
      state.queue(`GET ${REFERRALS}`, { data: [] }); await reenter('referrals'); await waitReferrals();
      await check('Entirely missing configs show four disabled defaults', await page.$$eval('[role="switch"]', (els) => els.length === 4 && els.every((el) => !el.checked)) && (await text()).includes('No saved referral configurations returned'));
      state.error(`GET ${REFERRALS}`, 'Synthetic referral load failed'); await reenter('referrals'); await waitText('Synthetic referral load failed');
      await click('Retry'); await waitReferrals();
      await check('Referral load error retries successfully', !(await text()).includes('Synthetic referral load failed'));
    });

    await scenario('Feedback fractional ratings and empty states', source.feedback, async () => {
      await reenter('feedback'); await waitText('5 valid ratings from 9 records.');
      const stats = await page.$$eval('.lg-glass', (els) => els.map((e) => e.innerText).filter((t) => /Average rating|Satisfaction|Needs attention/.test(t)));
      await check('Fractional ratings use valid-only average and satisfaction', stats.some((s) => s.includes('Average rating') && s.includes('3.40')) && stats.some((s) => s.includes('Satisfaction') && s.includes('40%')) && stats.some((s) => s.includes('Needs attention') && /\b1\b/.test(s)), stats);
      const buckets = await page.evaluate(() => [...document.querySelectorAll('[aria-hidden="true"]')].filter((el) => el.style.height === '8px').map((el) => ({ text: el.parentElement.innerText, width: el.firstElementChild?.style.width })));
      await check('Fractional distribution covers five non-overlapping buckets', buckets.length === 5 && buckets.every((b) => b.width === '20%') && ['5', '4–<5', '3–<4', '2–<3', '1–<2'].every((label, i) => buckets[i]?.text.startsWith(label)), buckets);
      await top(); await overflow('feedback');
      await fill('Search feedback…', 'Exact fractional score'); await waitText('1 of 9');
      await rowClick('QA Reviewer 1', 'View'); await waitText('Exact rating', 'dialog[open]');
      const feedbackDetail = await text('dialog[open]');
      await check('Feedback drawer preserves fractional rating, IDs and multiline comment', ['4.5 / 5', 'synthetic-feedback-1', 'synthetic-user-1', 'synthetic-driver-1', 'synthetic-ride-1', 'Exact fractional score 4.5\nSecond line stays verbatim.'].every((v) => feedbackDetail.includes(v)), { feedbackDetail });
      await overflow('feedback-details');
      await click('Close', 'dialog[open]'); await noDialog();
      await check('Feedback search does not change all-loaded summary', (await text()).includes('5 valid ratings from 9 records.'));
      state.error(`POST ${FEEDBACK}`, 'Synthetic feedback failure'); await click('Refresh'); await waitText('Synthetic feedback failure');
      state.feedback = []; await click('Retry'); await waitText('No feedback has been returned.');
      await check('Feedback empty state has zero valid ratings and no NaN', (await text()).includes('0 valid ratings from 0 records.') && !(await text()).includes('NaN') && (await text()).includes('0%'));
      await top(); await screenshot('feedback-empty');
      state.feedback = clone(feedbackRows);
    });

    await scenario('Service areas read, bounds and typed add payload', source.cities, async () => {
      await reenter('cities'); await waitCities(); await waitText('No completed sync is recorded');
      await check('City list converts radius_m to km and Go zero time to Not recorded', await page.$$eval('tbody tr', (rows) => rows.some((r) => r.innerText.includes('QA Hyderabad') && r.innerText.includes('12.5') && r.innerText.includes('Not recorded'))));
      await top(); await overflow('cities');
      const before = state.requests(SYNC).length;
      await check('Disabled service area sync is disabled', await rowDisabled('QA Disabled', 'Sync'));
      await rowClick('QA Disabled', 'Sync');
      await check('Clicking disabled sync opens no confirmation or request', !(await page.$('dialog[open]')) && state.requests(SYNC).length === before);
      await click('Add service area'); await page.waitForSelector('dialog[open] form');
      await fillArea({ name: '  QA Boundary Area  ', lat: '17.385', lng: '78.4867', radius_km: '12.5', max_per_category: '40' });
      await overflow('city-add-form');
      const invalid = [
        ['name', '   ', 'Enter a service area name.', 'empty-name'],
        ['lat', '-90.1', 'Latitude must be a number from -90 to 90.', 'latitude-low'], ['lat', '90.1', 'Latitude must be a number from -90 to 90.', 'latitude-high'],
        ['lng', '-180.1', 'Longitude must be a number from -180 to 180.', 'longitude-low'], ['lng', '180.1', 'Longitude must be a number from -180 to 180.', 'longitude-high'],
        ['lat', '0', 'backend currently rejects zero latitude or longitude', 'zero-latitude'], ['lng', '0', 'backend currently rejects zero latitude or longitude', 'zero-longitude'],
        ['radius_km', '0.99', 'Radius (km) must be a number from 1 to 60.', 'radius-low'], ['radius_km', '60.1', 'Radius (km) must be a number from 1 to 60.', 'radius-high'],
        ['max_per_category', '4', 'Maximum per category must be an integer from 5 to 60.', 'maximum-low'], ['max_per_category', '61', 'Maximum per category must be an integer from 5 to 60.', 'maximum-high'],
        ['max_per_category', '5.5', 'Maximum per category must be an integer from 5 to 60.', 'fractional-maximum'],
        ['lat', '0x10', 'Latitude must be a number from -90 to 90.', 'hexadecimal'], ['lat', '17oops', 'Latitude must be a number from -90 to 90.', 'numeric-suffix'],
        ['lat', 'Infinity', 'Latitude must be a number from -90 to 90.', 'nonfinite'], ['lat', '', 'Latitude must be a number from -90 to 90.', 'blank-coordinate'],
      ];
      const base = { name: '  QA Boundary Area  ', lat: '17.385', lng: '78.4867', radius_km: '12.5', max_per_category: '40' };
      const mutations = mutationCount();
      for (const [key, value, message, name] of invalid) {
        await fillArea({ [key]: value }); await click('Save service area', 'dialog[open]'); await waitText(message, 'dialog[open]');
        await check(`Service area rejects ${name} before request`, mutationCount() === mutations, { field: key, typed: value, message });
        await fillArea({ [key]: base[key] });
      }
      await fillArea({ lat: '-90', lng: '180', radius_km: '1', max_per_category: '5' }); await switchClick(0, 'dialog[open]');
      await click('Save service area', 'dialog[open]'); await noDialog(); await waitText('Service area added.'); await waitText('QA Boundary Area');
      const request = state.requests(ADD).at(-1);
      await check('Add accepts inclusive bounds and sends trimmed name, numeric fields, boolean enabled', request.body.name === 'QA Boundary Area' && request.body.lat === -90 && request.body.lng === 180 && request.body.radius_km === 1 && request.body.max_per_category === 5 && request.body.enabled === false && !('radius_m' in request.body), request);
      await check('Saving area definition never starts sync', state.requests(SYNC).length === before && await rowDisabled('QA Boundary Area', 'Sync'));
    });

    await scenario('Service area edit conversion and failure retention', source.cities, async () => {
      await reenter('cities'); await waitCities();
      await rowClick('QA Hyderabad', 'Edit'); await page.waitForSelector('dialog[open] form');
      await check('Edit displays 12500 metres as 12.5 kilometres', await inputValue('Radius (km', 0, 'dialog[open]') === '12.5');
      const before = state.requests(UPDATE).length;
      await fillArea({ radius_km: '61' }); await click('Save service area', 'dialog[open]'); await waitText('Radius (km) must be a number from 1 to 60.', 'dialog[open]');
      await check('Edit enforces bounds without update request', state.requests(UPDATE).length === before);
      await fillArea({ lat: '90', lng: '-180', radius_km: '60', max_per_category: '60' });
      state.error(`POST ${UPDATE}`, 'Synthetic area update failed');
      await click('Save service area', 'dialog[open]'); await waitText('Synthetic area update failed', 'dialog[open]');
      await check('Failed area save keeps dialog, fields and retry enabled', await inputValue('Radius (km', 0, 'dialog[open]') === '60' && await inputValue('Latitude', 0, 'dialog[open]') === '90' && !(await disabled('Save service area', 'dialog[open]')));
      await overflow('city-edit-failure');
      await click('Save service area', 'dialog[open]'); await noDialog(); await waitText('Service area updated.');
      const request = state.requests(UPDATE).at(-1);
      await check('Edit accepts opposite inclusive bounds and includes _id with numeric/boolean payload', request.body._id === 'synthetic-area-enabled' && request.body.lat === 90 && request.body.lng === -180 && request.body.radius_km === 60 && request.body.max_per_category === 60 && request.body.enabled === true, request);
    });

    await scenario('Sync confirmation, 202 and navigation recovery', source.sync, async () => {
      state.status = { running: false }; state.syncMode = 'accepted';
      await reenter('cities'); await waitCities(); await waitText('No completed sync is recorded');
      const before = state.requests(SYNC).length;
      await rowClick('QA Hyderabad', 'Sync'); await waitText('Sync hospitals from Google?', 'dialog[open]');
      await check('Opening sync confirmation makes no sync request and explains costs/writes', state.requests(SYNC).length === before && (await text('dialog[open]')).includes('may incur charges') && (await text('dialog[open]')).includes('creates or updates hospital records'));
      await overflow('city-sync-confirmation');
      await click('Cancel', 'dialog[open]'); await noDialog();
      await check('Cancel sync sends no request', state.requests(SYNC).length === before);
      await rowClick('QA Hyderabad', 'Sync'); await page.waitForSelector('dialog[open]');
      const held = state.hold(`POST ${STATUS}`, { running: true, city_id: 'synthetic-area-enabled' });
      await click('Start sync', 'dialog[open]'); await noDialog(); await waitText('Sync request accepted. Waiting for server status; completion is not yet confirmed.');
      await state.wait(() => held.started, 'post-202 status check');
      await check('202 means accepted, not completed; sync remains blocked', state.requests(SYNC).length === before + 1 && state.requests(SYNC).at(-1).status === 202 && !(await text()).includes('Sync completed.') && await rowDisabled('QA Hyderabad', 'Sync'), state.requests(SYNC).at(-1));
      await top(); await screenshot('city-sync-202-not-completed');
      held.release(); await waitText('Sync is running on the server.');
      await check('Polling running status blocks additional sync', await rowDisabled('QA Hyderabad', 'Sync'));
      await navigate('users'); await waitUsers(); await navigate('cities'); await waitText('Sync is running on the server.');
      await check('Navigating away/back recovers server running state', await rowDisabled('QA Hyderabad', 'Sync'));
      state.status = { running: false, city_id: 'synthetic-area-enabled', updated_at: stamp(250), changed: 7 };
      await click('Refresh'); await waitText('Sync completed. Hospitals changed: 7.');
      await check('Only completed server status enables sync and shows changed count', !(await rowDisabled('QA Hyderabad', 'Sync')));
      await top(); await screenshot('city-sync-completed');
    });

    await scenario('Sync 409, status/list errors and stale navigation responses', source.sync, async () => {
      state.status = { running: false }; state.syncMode = 'conflict';
      await reenter('cities'); await waitCities(); await waitText('No completed sync is recorded');
      await rowClick('QA Hyderabad', 'Sync'); await page.waitForSelector('dialog[open]'); await click('Start sync', 'dialog[open]');
      await waitText('Synthetic sync conflict', 'dialog[open]'); await waitText('Sync is running on the server.');
      await check('409 leaves confirmation error and blocks retry until status recovers', (await text('dialog[open]')).includes('Another sync is running.') && (await text('dialog[open]')).includes('Check the refreshed server status before retrying.') && await disabled('Start sync', 'dialog[open]'), state.requests(SYNC).at(-1));
      await screenshot('city-sync-409');
      await click('Cancel', 'dialog[open]'); await noDialog();
      await navigate('feedback'); await waitText('5 valid ratings from 9 records.'); await navigate('cities'); await waitText('Sync is running on the server.');
      await check('409 navigation recovery uses live synthetic status, not stale idle state', await rowDisabled('QA Hyderabad', 'Sync'));
      state.status = { running: false, city_id: 'synthetic-area-enabled', updated_at: stamp(251), error: 'Synthetic server sync failed' };
      await click('Refresh'); await waitText('Sync failed: Synthetic server sync failed');
      await check('Failed terminal status renders failure, not completion, and unlocks retry', !(await text()).includes('Sync completed.') && !(await rowDisabled('QA Hyderabad', 'Sync')));
      state.error(`POST ${STATUS}`, 'Synthetic status unavailable'); await click('Refresh'); await waitText('Synthetic status unavailable');
      await check('Status fetch error treats status as unknown and disables sync', await rowDisabled('QA Hyderabad', 'Sync') && (await text()).includes('Status is unknown; sync is disabled'));
      state.status = { running: false }; await click('Retry status'); await waitText('No completed sync is recorded');
      await check('Retry status restores eligible sync action', !(await rowDisabled('QA Hyderabad', 'Sync')));
      state.error(`POST ${CITIES}`, 'Synthetic cities unavailable'); await click('Refresh'); await waitText('Synthetic cities unavailable');
      await check('List refresh error retains last known areas', (await text()).includes('Previously loaded data is shown.') && (await text()).includes('QA Hyderabad'));
      await click('Retry list'); await waitText('Synthetic cities unavailable', 'body', false);
      await check('Retry list recovers areas', (await text()).includes('QA Hyderabad'));
      const held = state.hold(`POST ${STATUS}`, { running: false, city_id: 'STALE-NAVIGATION-ONLY', updated_at: stamp(252), changed: 999 });
      await click('Refresh'); await state.wait(() => held.started, 'held old city status');
      await navigate('users'); await waitUsers();
      state.status = { running: true, city_id: 'synthetic-area-enabled' };
      await navigate('cities'); await waitText('Sync is running on the server.');
      held.release(); await state.wait(() => held.done, 'stale city status released');
      await page.evaluate(() => new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve))));
      await check('Old status response after navigation cannot overwrite new running state', !(await text()).includes('STALE-NAVIGATION-ONLY') && !(await text()).includes('Hospitals changed: 999') && await rowDisabled('QA Hyderabad', 'Sync'));
      const cities = state.cities; state.cities = []; await click('Refresh'); await waitText('No service areas defined. Add an area to get started.');
      await check('Empty service area list stays actionable', !(await disabled('Add service area')));
      await top(); await screenshot('cities-empty'); state.cities = cities;
    });

    currentCase = 'Safety and runtime';
    const unhandledInPage = await page.evaluate(() => window.__qaUnhandled);
    await check('No page errors or browser unhandled rejections', env.pageErrors.length === 0 && unhandledInPage.length === 0, { pageErrors: env.pageErrors, unhandledInPage }, 'Runtime; see captured console and request evidence');
    await check('All API requests synthetic; no unexpected API routes', env.unexpectedApi.length === 0 && env.requests.every((r) => r.status && r.url.startsWith(ORIGIN)), { count: env.requests.length, unexpected: env.unexpectedApi, blockedRemote: env.blockedRemote }, 'QA interception boundary');
  } finally {
    state.releaseAll();
    await Promise.allSettled([...pendingTasks]);
    closing = true;
    await context.close();
  }
}

let browser;
try {
  await fs.mkdir(OUT, { recursive: true });
  browser = await puppeteer.launch({ executablePath: CHROME, headless: true, args: ['--disable-background-networking', '--disable-component-update', '--disable-default-apps', '--disable-extensions', '--disable-sync', '--no-first-run', '--no-default-browser-check', '--force-color-profile=srgb'] });
  for (const viewport of [{ tag: 'desktop', width: 1440, height: 900 }, { tag: 'mobile', width: 390, height: 844 }]) {
    try { await runViewport(browser, viewport); }
    catch (error) { report.harnessErrors.push({ viewport: viewport.tag, message: error.stack || error.message }); console.error(error); }
  }
} catch (error) {
  report.harnessErrors.push({ message: error.stack || error.message }); console.error(error);
} finally {
  if (browser) await browser.close().catch((error) => report.harnessErrors.push({ message: error.message }));
  report.finished = new Date().toISOString();
  report.summary = { passed: report.results.filter((r) => r.passed).length, failed: report.results.filter((r) => !r.passed).length, harnessErrors: report.harnessErrors.length };
  await fs.writeFile(path.join(OUT, 'report.json'), JSON.stringify(report, null, 2));
  console.log(JSON.stringify({ ...report.summary, report: path.join(OUT, 'report.json') }, null, 2));
  process.exitCode = report.summary.failed || report.summary.harnessErrors ? 1 : 0;
}
