import puppeteer from 'puppeteer-core';

const CHROME = 'C:/Users/puran/.cache/puppeteer/chrome-headless-shell/win64-148.0.7778.167/chrome-headless-shell-win64/chrome-headless-shell.exe';
const browser = await puppeteer.launch({
  executablePath: CHROME, headless: true,
  args: ['--no-sandbox', '--disable-setuid-sandbox', '--force-color-profile=srgb'],
});
const page = await browser.newPage();
await page.setViewport({ width: Number(process.env.QA_W) || 1440, height: Number(process.env.QA_H) || 900 });
await page.goto(process.env.QA_URL || 'http://localhost:5180/', { waitUntil: 'networkidle0' });
await new Promise((r) => setTimeout(r, 1500));
if (process.env.QA_CSS) await page.addStyleTag({ content: process.env.QA_CSS });
if (process.env.QA_EVAL) await page.evaluate(process.env.QA_EVAL);
if (process.env.QA_CLICK) {
  await page.click(process.env.QA_CLICK);
  await new Promise((r) => setTimeout(r, 900));
}
await new Promise((r) => setTimeout(r, 300));

const sel = process.env.QA_SEL || '.lg-main-scroll';
const axis = process.env.QA_AXIS === 'x' ? 'scrollLeft' : 'scrollTop';
const gx = Number(process.env.QA_X) || 760;
const gy = Number(process.env.QA_Y) || 500;

// Record frame gaps + target scroll position while a synthesized wheel gesture runs.
await page.evaluate((sel, axis) => {
  window.__rec = { frames: [], scroll: [], t0: performance.now() };
  const el = document.querySelector(sel) || document.scrollingElement;
  window.__target = el.className || el.tagName;
  const tick = (t) => {
    window.__rec.frames.push(Math.round(t - (window.__rec.last || t)));
    window.__rec.last = t;
    window.__rec.scroll.push([Math.round(t - window.__rec.t0), el[axis]]);
    if (t - window.__rec.t0 < 2600) requestAnimationFrame(tick);
  };
  requestAnimationFrame(tick);
}, sel, axis);

const cdp = await page.createCDPSession();
await cdp.send('Input.synthesizeScrollGesture', {
  x: gx, y: gy,
  xDistance: axis === 'scrollLeft' ? -600 : 0,
  yDistance: axis === 'scrollLeft' ? 0 : -1400,
  speed: 900, gestureSourceType: 'mouse', preventFling: true,
});
await new Promise((r) => setTimeout(r, 2800));

const rec = await page.evaluate(() => {
  const { frames, scroll } = window.__rec;
  const gaps = frames.slice(2);
  const maxGap = Math.max(...gaps);
  const longFrames = gaps.filter((g) => g > 34).length;
  let stalls = 0;
  for (let i = 2; i < scroll.length - 2; i++) {
    const [t, v] = scroll[i];
    if (t > 200 && t < 1600 && v === scroll[i - 1][1] && v === scroll[i + 1][1] && v !== scroll[scroll.length - 1][1]) stalls++;
  }
  const movedAfterGesture = scroll[scroll.length - 1][1] - scroll.find(([t]) => t >= 1700)?.[1];
  const big = frames.map((g, i) => [i, g]).filter(([, g]) => g > 24);
  return { target: window.__target, maxGap, longFrames, stalls, endScroll: scroll[scroll.length - 1][1], movedAfterGesture, big, samples: scroll.filter((_, i) => i % 6 === 0) };
});
console.log(JSON.stringify(rec, null, 2));
await browser.close();