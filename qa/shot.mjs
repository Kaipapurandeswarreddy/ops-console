import puppeteer from 'puppeteer-core';

const CHROME = 'C:/Users/puran/.cache/puppeteer/chrome-headless-shell/win64-148.0.7778.167/chrome-headless-shell-win64/chrome-headless-shell.exe';
const URL = process.env.QA_URL || 'http://localhost:5180/';
const W = parseInt(process.env.QA_W || '1440', 10);
const H = parseInt(process.env.QA_H || '900', 10);
const OUT = process.env.QA_OUT || 'qa/shot.png';
const WAIT = parseInt(process.env.QA_WAIT || '1200', 10);

const browser = await puppeteer.launch({
  executablePath: CHROME,
  headless: true,
  args: ['--no-sandbox', '--disable-setuid-sandbox', '--force-color-profile=srgb', '--font-render-hinting=none'],
});
const page = await browser.newPage();
await page.setViewport({ width: W, height: H, deviceScaleFactor: 2 });

const errors = [];
const consoleMsgs = [];
page.on('pageerror', (e) => errors.push('PAGEERROR: ' + e.message));
page.on('console', (m) => {
  const t = m.type();
  if (t === 'error' || t === 'warning') consoleMsgs.push(`[${t}] ${m.text()}`);
});
page.on('requestfailed', (r) => errors.push('REQFAIL: ' + r.url() + ' ' + (r.failure()?.errorText || '')));

await page.goto(URL, { waitUntil: 'networkidle0', timeout: 30000 });
await new Promise((r) => setTimeout(r, WAIT));

const info = await page.evaluate(() => ({
  title: document.title,
  viewport: { w: window.innerWidth, h: window.innerHeight },
  bodyTextLen: document.body.innerText.length,
  rootChildren: document.getElementById('root')?.children.length || 0,
  theme: document.documentElement.getAttribute('data-astryx-theme'),
  colorScheme: document.documentElement.getAttribute('data-theme'),
  buttons: document.querySelectorAll('button').length,
  scrollW: document.documentElement.scrollWidth,
  clientW: document.documentElement.clientWidth,
}));

await page.screenshot({ path: OUT, fullPage: false });

console.log(JSON.stringify({ info, errors, consoleMsgs: consoleMsgs.slice(0, 20), out: OUT }, null, 2));
await browser.close();