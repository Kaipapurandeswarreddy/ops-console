import puppeteer from 'puppeteer-core';
import assert from 'node:assert/strict';
import fs from 'node:fs';

const origin = 'http://127.0.0.1:5180';
const out = new URL('./tour/core/', import.meta.url);
fs.mkdirSync(out, { recursive: true });
const browser = await puppeteer.launch({ executablePath: 'C:/Program Files/Google/Chrome/Application/chrome.exe', headless: true });
const page = await browser.newPage();
await page.setViewport({ width: 1440, height: 900 });
page.setDefaultTimeout(10000);
const requests = [], errors = [], consoleErrors = [], results = [];
const failures = new Map();
let unauthorized = false, loginFails = true;
const id = (n) => `${String(n).padStart(8, '0')}-1111-4111-8111-000000000001`;
let rides = Array.from({ length: 101 }, (_, i) => ({
  _id: id(i + 1), user_id: id(500), user_name: `Test Patient ${i + 1}`, user_mobile: '9000000001',
  driver_id: id(600), driver_name: 'Test Driver', pickup_address: 'Test Pickup', drop_address: 'Test Hospital', amb_type_name: 'BLS',
  status: i === 0 ? 'CANCELLED' : 'COMPLETED', payment_mode: 'cash', cancellation_reason: i === 0 ? 'Fixture cancellation' : '',
  pickup: { coordinates: [78.48, 17.4] }, drop: { coordinates: [78.5, 17.5] }, route: { distance_km: 8, duration_seconds: 900 },
  fare: { total: 1500 + i, base_fare: 1000, distance_fare: 500, driver_share: 1350, currency: 'INR' },
  time: { created_at: new Date(Date.UTC(2026, 10, 16, 12, 0, -i)).toISOString() },
  dispatch_metadata: { candidates_searched: 5, offers_sent: 2, offers_declined: 1, offers_timed_out: 0, assignment_latency_ms: 850 },
}));
let offers = Array.from({ length: 51 }, (_, i) => ({ _id: id(1000 + i), description: `Promo ${String(i + 1).padStart(2, '0')}`, offer_percentage: 10, offer_amount: null, max_discount: null, user_id: null }));
await page.evaluateOnNewDocument((base) => {
  localStorage.setItem('ambigo_api_base', base + '/');
  localStorage.setItem('ambigo_api_key', 'synthetic-qa-key');
}, origin);
page.on('pageerror', (error) => errors.push(error.message));
page.on('console', (message) => { if (message.type() === 'error') consoleErrors.push(message.text()); });
await page.setRequestInterception(true);
page.on('request', async (request) => {
  const url = new URL(request.url());
  if (url.protocol === 'blob:' || url.protocol === 'data:') return request.continue();
  if (url.origin !== origin) return request.abort();
  if (!url.pathname.startsWith('/api/v2/')) return request.continue();
  const path = url.pathname.replace('/api/v2', '');
  const method = request.method();
  const body = request.postData() ? JSON.parse(request.postData()) : undefined;
  const record = { path, method, body, query: Object.fromEntries(url.searchParams) };
  requests.push(record);
  const respond = (data, status = 200) => request.respond({ status, contentType: 'application/json', body: JSON.stringify(data) });
  try {
    if (failures.has(path)) { const status = failures.get(path); failures.delete(path); return await respond({ detail: 'Simulated request failure' }, status); }
    if (path === '/admin/login') return await respond(loginFails ? { detail: 'Invalid test credentials' } : { token: 'synthetic-qa-token' }, loginFails ? 401 : 200);
    if (unauthorized) return await respond({ detail: 'Session expired' }, 401);
    assert.equal(request.headers()['authorization'], 'Bearer synthetic-qa-token');
    assert.equal(request.headers()['x-api-key'], 'synthetic-qa-key');
    if (path === '/admin/drivers/unverified/counter') return await respond('1');
    if (path === '/admin/hospitals/pending/counter') return await respond({ count: 1 });
    if (path === '/admin/rides/ongoing/list') return await respond([]);
    if (path === '/admin/rides/list') {
      const filtered = rides.filter((ride) => !body.status || ride.status === body.status);
      return await respond(filtered.slice(body.skip, body.skip + body.limit));
    }
    if (path === '/admin/offers' && method === 'GET') return await respond(offers.slice(Number(url.searchParams.get('skip')), Number(url.searchParams.get('skip')) + Number(url.searchParams.get('limit'))));
    if (path === '/admin/offers' && method === 'POST') { const row = { _id: id(2000 + offers.length), ...body }; offers.unshift(row); return await respond({ id: row._id }); }
    if (path.startsWith('/admin/offers/') && method === 'DELETE') { offers = offers.filter((row) => row._id !== path.split('/').at(-1)); return await respond({ detail: 'Deleted' }); }
    throw new Error(`Unexpected mock request ${method} ${path}`);
  } catch (error) { errors.push(error.message); if (!request.isInterceptResolutionHandled()) await respond({ detail: error.message }, 500); }
});

const text = () => page.evaluate(() => document.body.innerText);
const waitText = (value) => page.waitForFunction((s) => document.body.innerText.toLowerCase().includes(s.toLowerCase()), {}, value);
async function click(label, index = 0) {
  const handle = await page.evaluateHandle((s, i) => [...document.querySelectorAll('button')].filter((b) => b.getClientRects().length && (b.textContent.trim() === s || b.getAttribute('aria-label') === s))[i], label, index);
  const element = handle.asElement();
  assert.ok(element, `Button not found: ${label}`);
  await element.click(); await handle.dispose();
}
async function fill(label, value) {
  await page.waitForFunction((s) => [...document.querySelectorAll('input')].some((e) => e.getClientRects().length && ([...(e.labels || [])].some((l) => l.textContent.trim().startsWith(s)) || e.getAttribute('aria-label') === s)), {}, label);
  const input = (await page.evaluateHandle((s) => [...document.querySelectorAll('input')].find((e) => e.getClientRects().length && ([...(e.labels || [])].some((l) => l.textContent.trim().startsWith(s)) || e.getAttribute('aria-label') === s)), label)).asElement();
  await input.click({ clickCount: 3 }); await page.keyboard.press('Backspace');
  if (value) await input.type(value);
}
async function nav(id, title) {
  await page.keyboard.press('Escape');
  await page.waitForFunction(() => !document.querySelector('dialog[open]'));
  if (page.viewport().width < 768) {
    await click('Search');
    const input = await page.waitForSelector('input[placeholder="Search pages and actions…"]');
    await input.type(title); await page.keyboard.press('Enter');
  } else { await page.$eval(`[data-nav="${id}"]`, (e) => e.scrollIntoView({ block: 'center' })); await page.click(`[data-nav="${id}"]`); }
  await page.waitForFunction((title) => [...document.querySelectorAll('h2')].some((h) => h.textContent.trim().startsWith(title)), {}, title);
}
async function shot(name) { await page.screenshot({ path: new URL(`${name}.png`, out).pathname.replace(/^\/(\w:)/, '$1') }); }
async function check(name, action) {
  try { await action(); results.push({ name, ok: true }); console.log(`PASS ${name}`); }
  catch (error) { results.push({ name, ok: false, error: error.message }); console.log(`FAIL ${name}: ${error.message}`); console.log(JSON.stringify(await page.evaluate(() => ({ h2: [...document.querySelectorAll('h2')].map((h) => h.textContent), banner: document.body.innerText.includes('Design preview — sample data only'), theme: [...document.querySelectorAll('[data-theme]')].map((e) => e.tagName + ':' + e.getAttribute('data-theme')) })))); await shot(`failure-${name}`); throw error; }
}
const count = (path, method) => requests.filter((r) => r.path === path && (!method || r.method === method)).length;
const last = (path, method) => requests.filter((r) => r.path === path && (!method || r.method === method)).at(-1);
async function settleRequest(path, method, before) {
  await page.waitForFunction(() => ![...document.querySelectorAll('button')].some((b) => b.textContent === 'Signing in…'));
  assert.ok(count(path, method) > before);
}

try {
  await page.goto(origin, { waitUntil: 'networkidle0' });
  await check('login-validation-and-failure', async () => {
    await click('Sign in'); await waitText('Enter your admin username');
    await fill('Username', 'synthetic-admin'); await fill('Password', 'synthetic-password');
    await click('Sign in'); await waitText('Invalid test credentials');
    assert.equal(count('/admin/login'), 1);
  });
  await check('login-success-reload-persistence', async () => {
    loginFails = false; await click('Sign in'); await waitText('Design preview — sample data only');
    assert.equal(await page.evaluate(() => localStorage.getItem('ambigo_ops_token')), 'synthetic-qa-token');
    await page.reload({ waitUntil: 'networkidle0' }); await waitText('Design preview — sample data only');
    assert.equal(await page.$('input[autocomplete="current-password"]'), null);
  });
  await check('bookings-details-refresh-and-pagination', async () => {
    await nav('bookings', 'Bookings'); await waitText('Test Patient 1');
    assert.deepEqual(last('/admin/rides/list').body, { status: '', limit: 100, skip: 0 });
    await click('#00000001'); await waitText('Fixture cancellation'); await waitText('Base fare');
    assert.ok(!(await text()).includes('undefined'));
    await shot('booking-detail'); await page.keyboard.press('Escape');
    await click('Next'); await waitText('Test Patient 101');
    assert.equal(last('/admin/rides/list').body.skip, 100);
    await click('Previous'); await waitText('Test Patient 1');
    rides[0].user_name = 'Updated Test Patient';
    await click('#00000001'); await waitText('Test Patient 1'); await page.keyboard.press('Escape');
    await click('Refresh'); await waitText('Updated Test Patient');
  });
  await check('bookings-status-error-empty', async () => {
    await page.click('::-p-aria(Status filter)'); await (await page.waitForSelector('::-p-aria(Cancelled)')).click(); await waitText('Updated Test Patient');
    assert.equal(last('/admin/rides/list').body.status, 'CANCELLED');
    assert.equal(last('/admin/rides/list').body.skip, 0);
    failures.set('/admin/rides/list', 500); await click('Refresh'); await waitText('Simulated request failure');
    await click('Retry'); await waitText('Updated Test Patient');
    await page.click('::-p-aria(Status filter)'); await (await page.waitForSelector('::-p-aria(Searching)')).click(); await waitText('No rides yet');
  });
  await check('offers-pagination-and-invalid-input', async () => {
    await nav('offers', 'Promo Offers'); await waitText('Promo 01');
    await click('Next'); await waitText('Promo 51'); assert.equal(last('/admin/offers', 'GET').query.skip, '50');
    await click('Previous'); await waitText('Promo 01');
    await click('New offer'); await fill('Description', 'Synthetic promo'); await fill('Percentage', '20bad');
    const before = count('/admin/offers', 'POST'); await click('Create offer'); await waitText('positive discount');
    assert.equal(count('/admin/offers', 'POST'), before);
    await fill('Percentage', '20'); await fill('Max discount (₹, optional)', '-1'); await click('Create offer'); await waitText('discount cap');
    assert.equal(count('/admin/offers', 'POST'), before);
    await fill('Max discount (₹, optional)', '200'); await fill('User ID (optional — leave empty for all users)', 'bad');
    await click('Create offer'); await waitText('full user UUID'); assert.equal(count('/admin/offers', 'POST'), before);
  });
  await check('offer-create-failure-retention-success-delete', async () => {
    await fill('User ID (optional — leave empty for all users)', ''); failures.set('/admin/offers', 500);
    await click('Create offer'); await waitText('Simulated request failure');
    assert.equal(await page.$eval('input[placeholder="e.g. Monsoon 20% off"]', (e) => e.value), 'Synthetic promo');
    await click('Create offer'); await waitText('Offer created');
    assert.deepEqual(last('/admin/offers', 'POST').body, { description: 'Synthetic promo', user_id: null, offer_percentage: 20, offer_amount: null, max_discount: 200 });
    await page.type('input[placeholder="Search promo offers…"]', 'Synthetic promo');
    await click('View'); await waitText('· all users');
    await page.waitForFunction(() => !document.body.innerText.includes('Offer created'), { timeout: 15000 });
    await click('Delete offer'); await waitText('Delete this offer?');
    let before = requests.filter((r) => r.method === 'DELETE').length;
    await click('Cancel'); assert.equal(requests.filter((r) => r.method === 'DELETE').length, before);
    await page.waitForFunction(() => !document.body.innerText.includes('Delete this offer?'));
    await click('Delete offer'); await waitText('Delete this offer?'); await click('Delete offer', 1); await waitText('Offer deleted');
    assert.equal(requests.filter((r) => r.method === 'DELETE').length, before + 1);
  });
  await check('preview-controls-and-theme', async () => {
    await nav('dashboard', 'Operations Dashboard'); await waitText('Design preview — sample data only');
    assert.ok(await page.$('.lg-page [inert]'));
    const theme = await page.$eval('[data-theme]', (e) => e.getAttribute('data-theme'));
    await click('Toggle theme'); await page.waitForFunction((before) => document.querySelector('[data-theme]').getAttribute('data-theme') !== before, {}, theme);
    await nav('settings', 'Settings'); await waitText('Local appearance settings');
    assert.equal(await page.$$eval('.lg-page [inert]', (items) => items.length), 2);
  });
  await check('mobile-core-navigation-and-overflow', async () => {
    await page.setViewport({ width: 390, height: 844 });
    for (const [id, title] of [['bookings', 'Bookings'], ['offers', 'Promo Offers'], ['settings', 'Settings']]) {
      await nav(id, title); await page.waitForNetworkIdle({ idleTime: 300 });
      const overflow = await page.evaluate(() => ({ document: document.documentElement.scrollWidth - document.documentElement.clientWidth, main: document.querySelector('.lg-main-scroll').scrollWidth - document.querySelector('.lg-main-scroll').clientWidth }));
      assert.ok(overflow.document <= 1 && overflow.main <= 1, `${id}: ${JSON.stringify(overflow)}`); await shot(`mobile-${id}`);
    }
  });
  await check('expired-session-logs-out', async () => {
    unauthorized = true; await nav('bookings', 'Bookings'); await waitText('Admin sign in');
    assert.equal(await page.evaluate(() => localStorage.getItem('ambigo_ops_token')), null);
    await shot('mobile-login');
  });
  assert.deepEqual(errors, []);
} catch (error) {
  process.exitCode = 1;
  console.error(error.message);
} finally {
  fs.writeFileSync(new URL('report.json', out), JSON.stringify({ results, errors, consoleErrors, requests: requests.map(({ path, method, body, query }) => ({ path, method, body: path === '/admin/login' ? '[synthetic credentials omitted]' : body, query })) }, null, 2));
  await browser.close();
}
