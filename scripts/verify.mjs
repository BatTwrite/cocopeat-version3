/*
 * Checks the built site in a real browser (Edge). Usage: npm run build && npm run verify [-- part ...]
 * Parts: pacing first swipe edges sizes desktop mobile fps-desktop fps-mobile form modes. Pictures go to shots/.
 * The fps parts run alone, one after the other, so that nothing else disturbs the measurement.
 */
import fs from 'node:fs';
import { chromium } from 'playwright-core';
import { preview } from 'vite';

const asked = process.argv.slice(2);
fs.mkdirSync('shots', { recursive: true });
const server = await preview({ build: { outDir: process.env.SITE || 'dist' }, preview: { port: 4199, strictPort: false }, logLevel: 'error' });
const URL = server.resolvedUrls.local[0];
const browser = await chromium.launch({ channel: 'msedge', headless: true, args: ['--use-angle=d3d11', '--ignore-gpu-blocklist', '--enable-gpu-rasterization'] });
{ const c = await browser.newBrowserCDPSession(); await c.send('Target.setDiscoverTargets', { discover: true }); c.on('Target.targetCrashed', (e) => console.log(`CRASH ${e.targetId.slice(0, 4)} ${new Date().toLocaleTimeString()} ${e.status} code ${e.errorCode}`)); }
const results = [];
const ok = (part, name, pass, more = '') => { results.push(pass); console.log(`${pass ? 'pass' : 'FAIL'}  ${part}: ${name}${more ? ` (${more})` : ''}`); };
const DESK = { viewport: { width: 1440, height: 810 } };
const PHONE = { viewport: { width: 390, height: 780 }, deviceScaleFactor: 2.6, isMobile: true, hasTouch: true };
const info = (p) => p.evaluate(() => { const { marks, ...i } = window.gaiaFilm.info(); return i; });

async function open(part, opts, { path = '', wait = true, route } = {}) {
  const ctx = await browser.newContext(opts);
  const page = await ctx.newPage();
  const log = [];
  page.on('console', (m) => ['error', 'warning'].includes(m.type()) && log.push(m.text()));
  page.on('pageerror', (e) => log.push(String(e)));
  if (route) await route(page);
  await page.goto(URL + path, { waitUntil: 'commit' });
  if (wait) await page.waitForFunction(() => window.gaiaFilm?.info().phase === 'intro', null, { timeout: 30000 });
  return { ctx, page, log };
}
const skip = async (page) => { await page.evaluate(() => document.querySelector('.skipintro')?.click()); await page.waitForFunction(() => window.gaiaFilm.info().phase === 'play'); await page.waitForTimeout(1500); };
/** Scrolls to a point of a clip and waits until the picture has arrived and is at rest. */
async function at(page, id, u) {
  await page.evaluate(([c, k]) => {
    const f = window.gaiaFilm.info();
    const ids = ['hero', 'origin', 'pour', 'press', 'pack', 'load', 'lift', 'road', 'port', 'sea', 'product'];
    const i = ids.indexOf(c);
    window.scrollTo(0, f.top + (f.marks[i] + (f.marks[i + 1] - f.marks[i]) * k) * f.unit);
  }, [id, u]);
  await page.waitForFunction(([c, k]) => { const f = window.gaiaFilm.info(); return f.clip === c && Math.abs(f.u - k) < 0.02; }, [id, u], { timeout: 8000 });
  await page.waitForTimeout(1450);
}
/** Visible blocks of text that lie on top of each other, or stick out of the screen. */
const overlaps = (page) => page.evaluate(() => {
  const sel = '.head, .dots, .card.is-on, .hero.is-on .hero__title, .hero.is-on .hero__note, .origin.is-on .origin__title, .origin.is-on .origin__text, .origin.is-on .place, .show.is-on .show__title, .show.is-on .show__text, .show.is-on .show__side, .word.is-on';
  const stuck = [];
  document.querySelectorAll('.head > *, .show.is-on .show__side > *').forEach((e) => { const r = e.getBoundingClientRect(); const o = e.parentElement.getBoundingClientRect(); if (e.tagName !== 'NAV' && r.width && (r.right > o.right + 1 || r.left < o.left - 1)) stuck.push(`${e.className} sticks out of ${e.parentElement.className}`); });
  const box = [...document.querySelectorAll(sel)].filter((e) => getComputedStyle(e).display !== 'none').map((e) => {
    let r = e.getBoundingClientRect();
    if (e.matches('.giant')) { // the letters, not the box they are in
      const g = document.createRange(); g.selectNodeContents(e); r = g.getBoundingClientRect();
      const em = parseFloat(getComputedStyle(e).fontSize) * 0.27; // the line is taller than its capitals
      r = { left: r.left, right: r.right, top: r.top + em, bottom: r.bottom - em };
      const w = [...e.querySelectorAll('.mask')].map((m) => m.getBoundingClientRect());
      w.forEach((a, i) => { const b = w[i + 1]; if (b && Math.abs(a.top - b.top) < 9 && b.left - a.right < 6) stuck.push(`words run together in ${e.className}`); });
    }
    return { n: e.className.split(' ').slice(0, 2).join('.'), l: r.left, t: r.top, r: r.right, b: r.bottom };
  });
  const bad = stuck;
  box.forEach((a, i) => {
    if (a.l < -1 || a.r > innerWidth + 1 || a.t < -1 || a.b > innerHeight + 1) bad.push(`${a.n} off screen ${[a.l, a.t, a.r, a.b].map(Math.round)}`);
    box.slice(i + 1).forEach((b) => { if (Math.min(a.r, b.r) - Math.max(a.l, b.l) > 2 && Math.min(a.b, b.b) - Math.max(a.t, b.t) > 2) bad.push(`${a.n} on ${b.n}`); });
  });
  document.querySelectorAll('.card.is-on, .card.is-on *, .show.is-on .show__side, .show.is-on .show__side *').forEach((e) => { if (e.scrollWidth > e.clientWidth + 2 && getComputedStyle(e).display !== 'inline' && e.clientWidth) bad.push(`text cut in ${e.className || e.tagName}`); });
  return bad;
});
const canvasSum = (page) => page.evaluate(() => { const c = document.createElement('canvas'); c.width = 32; c.height = 32; const g = c.getContext('2d'); g.drawImage(document.querySelector('canvas'), 0, 0, 32, 32); return [...g.getImageData(0, 0, 32, 32).data]; });
const differ = (a, b) => a.reduce((n, x, i) => n + Math.abs(x - b[i]), 0) / a.length;

async function walk(part, opts) {
  const { ctx, page, log } = await open(part, opts, { wait: false });
  const seen = [];
  await page.waitForSelector('.ld__pc');
  await page.screenshot({ path: `shots/${part}-00-loader.png` });
  for (let i = 0; i < 400; i++) {
    const v = await page.evaluate(() => ({ pc: parseInt(document.querySelector('.ld__pc')?.textContent || '-1', 10), done: !document.documentElement.classList.contains('is-loading') }));
    if (v.pc >= 0) seen.push(v.pc);
    if (v.done) break;
    await page.waitForTimeout(25);
  }
  ok(part, 'loader only counts up and ends at 100 %', seen.every((x, i) => !i || x >= seen[i - 1]) && seen.at(-1) === 100, `${new Set(seen).size} steps`);
  await page.mouse.wheel(0, 900).catch(() => {});
  await page.waitForTimeout(150);
  const lock = await page.evaluate(() => [window.gaiaFilm.info().phase, scrollY]);
  ok(part, 'scrolling is locked during the intro', lock[0] === 'intro' && lock[1] === 0, lock.join(' '));
  await page.waitForTimeout(900);
  await page.screenshot({ path: `shots/${part}-01-intro.png` });
  await page.waitForFunction(() => window.gaiaFilm.info().phase === 'play', null, { timeout: 15000 }).catch(async (e) => { console.log(part, JSON.stringify(await info(page))); throw e; });
  ok(part, 'intro plays to its end by itself', true);
  await page.waitForTimeout(2600);
  const bad = [];
  let n = 2;
  const shoot = async (id, u, name) => {
    await at(page, id, u);
    const f = (await info(page)).mix;
    if (f > 0.001 && f < 0.999) bad.push(`${id} ${u}: at rest between two frames`);
    for (const b of await overlaps(page)) bad.push(`${id} ${u}: ${b}`);
    await page.screenshot({ path: `shots/${part}-${String(n++).padStart(2, '0')}-${name}.png` });
  };
  await shoot('hero', 0, 'hero');
  await shoot('origin', 0.45, 'origin');
  const first = {};
  for (const id of ['pour', 'press', 'pack', 'load', 'lift', 'road', 'port', 'sea']) {
    await shoot(id, 0.01, `${id}-word`);
    await shoot(id, 0.45, id);
    first[id] = await canvasSum(page);
  }
  await shoot('product', 0.85, 'product');
  ok(part, 'nothing overlaps or leaves the screen', !bad.length, bad.join('; '));
  let worst = 0;
  for (const id of ['sea', 'pack', 'press']) { await at(page, id, 0.45); worst = Math.max(worst, differ(first[id], await canvasSum(page))); }
  ok(part, 'scrolling back shows the same pictures', worst < 0.6, `difference ${worst.toFixed(2)} of 255`);
  // Next and Previous, and the menu
  await page.click('.card.is-on .btn--solid');
  await page.waitForFunction(() => window.gaiaFilm.info().clip === 'pack' && document.querySelector('.card.is-on'), null, { timeout: 9000 });
  await page.waitForTimeout(1200);
  await page.click('.card.is-on .btn--line');
  await page.waitForFunction(() => { const f = window.gaiaFilm.info(); return f.clip === 'press' && f.u > 0.4; }, null, { timeout: 9000 });
  ok(part, 'Next and Previous move one stage', true);
  await page.click('.head > .btn');
  await page.waitForFunction(() => Math.abs(document.getElementById('enquiry').getBoundingClientRect().top) < 4, null, { timeout: 9000 });
  await page.waitForTimeout(1200);
  await page.screenshot({ path: `shots/${part}-${n++}-enquiry.png` });
  await page.evaluate(() => scrollTo(0, 1e7));
  await page.waitForTimeout(400);
  await page.screenshot({ path: `shots/${part}-${n++}-footer.png` });
  ok(part, 'Get a quote leads to the form', true);
  ok(part, 'no sideways scrolling', await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
  ok(part, 'console is clean', !log.length, log.slice(0, 3).join(' | '));
  await ctx.close();
}

async function fps(part, opts, slow) {
  const { ctx, page, log } = await open(part, opts);
  await skip(page);
  const cdp = await ctx.newCDPSession(page);
  if (slow) await cdp.send('Emulation.setCPUThrottlingRate', { rate: slow });
  const run = (from, to, ms) => page.evaluate(([a, b, t]) => new Promise((done) => {
    const f = window.gaiaFilm.info();
    const len = f.marks.at(-1) * f.unit;
    const times = []; const blank = []; const t0 = performance.now(); let last = t0;
    window.gaiaFilm.resetStats();
    const step = (now) => {
      times.push(now - last); last = now;
      const k = Math.min(1, (now - t0) / t);
      scrollTo(0, f.top + (a + (b - a) * k) * len);
      if (k < 1) requestAnimationFrame(step);
      else { const s = window.gaiaFilm.info(); times.shift(); times.sort((x, y) => x - y); done({ fps: 1000 / (times.reduce((x, y) => x + y, 0) / times.length), p95: times[Math.floor(times.length * 0.95)], worst: times.at(-1), late: s.late, drawn: s.drawn, frames: times.length, scale: s.scale, decode: s.decodeMs / s.decoded, blank }); }
    };
    requestAnimationFrame(step);
  }), [from, to, ms]);
  for (const [name, a, b] of [['forward', 0, 1], ['back', 1, 0]]) {
    const r = await run(a, b, 14000);
    ok(part, `${name}, whole film in 14 s`, r.fps > (slow ? 30 : 55) && r.late / r.frames < 0.05, `${r.fps.toFixed(1)} fps, 95 % of frames under ${r.p95.toFixed(1)} ms, worst ${r.worst.toFixed(0)} ms, ${r.late} of ${r.frames} waited for a picture, decode ${r.decode.toFixed(0)} ms, scale ${r.scale}`);
  }
  ok(part, 'console is clean', !log.length, log.slice(0, 3).join(' | '));
  await ctx.close();
}

async function form(part) {
  const { ctx, page, log } = await open(part, { ...DESK, permissions: ['clipboard-read', 'clipboard-write'] });
  await page.keyboard.press('Escape');
  await page.waitForFunction(() => window.gaiaFilm.info().phase === 'play');
  ok(part, 'Escape skips the intro', true);
  await page.waitForTimeout(900);
  await page.click('.head > .btn');
  await page.waitForFunction(() => Math.abs(document.getElementById('enquiry').getBoundingClientRect().top) < 4);
  await page.waitForTimeout(900);
  await page.click('text=Prepare enquiry');
  ok(part, 'empty form: three messages, first field focused', (await page.locator('.field__error').count()) === 3 && (await page.evaluate(() => document.activeElement.name)) === 'company');
  await page.fill('#f-company', 'Test Growers'); await page.fill('#f-country', 'Netherlands'); await page.fill('#f-email', 'wrong@');
  await page.click('text=Prepare enquiry');
  ok(part, 'wrong email is refused', (await page.locator('.field__error').count()) === 1 && !(await page.locator('#summary').count()));
  await page.fill('#f-email', 'test@example.com');
  await page.click('text=Can I test it first?'); await page.click('text=Minimum order?');
  ok(part, 'questions go into the notes', (await page.inputValue('#f-notes')) === 'Can I test it first?\nMinimum order?');
  await page.click('text=Prepare enquiry');
  await page.waitForSelector('#summary');
  await page.click('text=Copy enquiry');
  await page.waitForFunction(() => document.querySelector('.summary__go p').textContent);
  const clip = (await page.evaluate(() => navigator.clipboard.readText())).replace(/\r/g, '');
  ok(part, 'summary is copied', ['Test Growers', 'Netherlands', 'test@example.com', 'Paid sample', 'Minimum order?'].every((x) => clip.includes(x)));
  await page.locator('#summary').scrollIntoViewIfNeeded();
  await page.screenshot({ path: 'shots/form-summary.png' });
  ok(part, 'console is clean', !log.length, log.join(' | '));
  await ctx.close();
}

async function modes(part) {
  await Promise.all([
    (async () => { // reduced motion
      const { ctx, page, log } = await open(part, { ...DESK, reducedMotion: 'reduce' }, { wait: false });
      await page.waitForFunction(() => !document.getElementById('loader'), null, { timeout: 15000 });
      ok(part, 'reduced motion: plain sections, no intro', (await page.locator('.still').count()) === 11 && !(await page.locator('canvas').count()) && !log.length, log.join(' | '));
      await page.screenshot({ path: 'shots/still-00.png' });
      await page.evaluate(() => document.getElementById('story-press').scrollIntoView()); await page.waitForTimeout(700);
      await page.screenshot({ path: 'shots/still-01.png' });
      await ctx.close();
    })(),
    (async () => { // no manifest: the loader must offer a way on
      const { ctx, page } = await open(part, PHONE, { wait: false, route: (p) => p.route('**/manifest.json', (r) => r.abort()) });
      await page.waitForSelector('.ld__more:not([hidden])', { timeout: 15000 });
      await page.screenshot({ path: 'shots/loader-failed.png' });
      await page.click('.ld__lite');
      await page.waitForFunction(() => !document.getElementById('loader'), null, { timeout: 15000 });
      await page.waitForTimeout(500);
      ok(part, 'failed download: Retry and Reduced quality offered, the latter works', (await page.locator('.still').count()) === 11);
      await page.screenshot({ path: 'shots/still-mobile.png' });
      await ctx.close();
    })(),
    (async () => { // one clip missing: its still takes over
      const { ctx, page } = await open(part, DESK, { route: (p) => p.route('**/press.*.bin', (r) => r.fulfill({ status: 404, body: '' })) });
      await skip(page);
      await at(page, 'press', 0.6);
      const px = await canvasSum(page);
      ok(part, 'missing clip: still picture instead of an empty scene', new Set(px).size > 60);
      await page.screenshot({ path: 'shots/fallback-press.png' });
      await ctx.close();
    })(),
    (async () => { // turned round while running
      const { ctx, page } = await open(part, DESK);
      await skip(page);
      await at(page, 'load', 0.6);
      await page.setViewportSize({ width: 600, height: 900 });
      await page.waitForFunction(() => window.gaiaFilm.info().set === 'tall', null, { timeout: 15000 });
      await page.waitForTimeout(1200);
      ok(part, 'turning the screen keeps the place and changes the frames', (await info(page)).clip === 'load');
      await ctx.close();
    })(),
  ]);
}

/** Every stage on other common screens. */
async function sizes(part) {
  const list = [[360, 640, 1], [360, 740, 1], [412, 915, 1], [820, 1180, 1], [844, 390, 1], [1366, 657, 0], [1920, 1080, 0]];
  await Promise.all(list.map(async ([width, height, touch]) => {
    const { ctx, page, log } = await open(part, { viewport: { width, height }, isMobile: !!touch, hasTouch: !!touch });
    await skip(page);
    const bad = [];
    for (const [id, u] of [['hero', 0], ['origin', 0.45], ['pour', 0.45], ['press', 0.01], ['press', 0.45], ['lift', 0.45], ['pack', 0.45], ['load', 0.45], ['road', 0.01], ['port', 0.45], ['product', 0.85]]) {
      await at(page, id, u);
      for (const b of await overlaps(page)) bad.push(`${id} ${u}: ${b}`);
      if (['origin', 'press', 'product'].includes(id) && u > 0.1) await page.screenshot({ path: `shots/size-${width}-${id}.png` });
    }
    ok(part, `${width} × ${height}`, !bad.length && !log.length, [...bad, ...log].slice(0, 6).join('; '));
    await ctx.close();
  }));
}

/** The first scroll after a refresh, five times over: nothing may start up late. */
async function first(part) {
  for (const [name, opts, slow] of [['desktop', DESK, 1], ['phone, processor 6x slower', { ...PHONE, viewport: { width: 360, height: 740 } }, 6]]) {
    const rows = [];
    let load = 0;
    for (let n = 0; n < 5; n++) {
      const { ctx, page } = await open(part, opts, { wait: false });
      const cdp = await ctx.newCDPSession(page);
      if (slow > 1) await cdp.send('Emulation.setCPUThrottlingRate', { rate: slow });
      await page.waitForFunction(() => window.gaiaFilm?.info().phase === 'intro', null, { timeout: 60000 });
      load = Math.max(load, await page.evaluate(() => performance.now()));
      await page.click('.skipintro');
      await page.waitForFunction(() => window.gaiaFilm.info().phase === 'play');
      rows.push(await page.evaluate(() => new Promise((ok) => { // at once, no pause
        const t = []; const t0 = performance.now(); let last = 0; const h = innerHeight;
        const f = (now) => { if (last) t.push(now - last); last = now; scrollTo(0, Math.min(1, (now - t0) / 1200) * h); now - t0 < 1500 ? requestAnimationFrame(f) : ok([1000 * t.length / t.reduce((a, b) => a + b, 0), Math.max(...t), window.gaiaFilm.info().late]); };
        requestAnimationFrame(f);
      })));
      await ctx.close();
    }
    const low = Math.min(...rows.map((q) => q[0]));
    ok(part, `first scroll after a refresh, ${name}`, low > (slow > 1 ? 30 : 60) && rows.every((q) => q[1] < 60 && !q[2]), `fps ${rows.map((q) => q[0].toFixed(0)).join(' ')}, worst frame ${rows.map((q) => q[1].toFixed(0)).join(' ')} ms, longest load ${(load / 1000).toFixed(1)} s`);
  }
}
/** A real finger, the moment the intro is over. */
async function swipe(part) {
  const { ctx, page } = await open(part, { ...PHONE, viewport: { width: 360, height: 740 } });
  const cdp = await ctx.newCDPSession(page);
  await page.evaluate(() => window.gaiaFilm.skip());
  await page.waitForFunction(() => window.gaiaFilm.info().phase === 'play', null, { polling: 5 });
  const touch = (type, y) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: type === 'touchEnd' ? [] : [{ x: 180, y }] });
  await touch('touchStart', 620);
  for (let k = 1; k <= 12; k++) { await touch('touchMove', 620 - 30 * k); await page.waitForTimeout(14); }
  await touch('touchEnd');
  const y = await page.evaluate(() => scrollY);
  ok(part, 'the first swipe counts, even at once', y > 200, `moved ${Math.round(y)} pixels`);
  await ctx.close();
}
/** Small movements to and fro over every point where something appears, and over every cut. */
async function edges(part) {
  await Promise.all([['desktop', DESK], ['phone', { ...PHONE, viewport: { width: 360, height: 740 } }]].map(async ([name, opts]) => {
    const { ctx, page, log } = await open(part, opts);
    await skip(page);
    const res = await page.evaluate(async () => {
      const F = window.gaiaFilm; const i = F.info(); const sleep = (ms) => new Promise((ok) => setTimeout(ok, ms));
      const small = document.createElement('canvas'); small.width = small.height = 8; const g = small.getContext('2d', { willReadFrequently: true });
      const cv = document.querySelector('canvas'); let blank = 0; let flips = 0; let most = 0; let cuts = 0;
      let count = new Map(); new MutationObserver((l) => l.forEach((m) => { const was = (m.oldValue || '').includes('is-on'); if (was !== m.target.classList.contains('is-on') && m.target.dataset.clip) count.set(m.target, (count.get(m.target) || 0) + 1); })).observe(document.querySelector('.stage'), { subtree: true, attributes: true, attributeFilter: ['class'], attributeOldValue: true });
      const points = [];
      for (let k = 1; k < i.marks.length - 1; k++) for (const u of [0.015, 0.04, 0.4, 0.71, 0.78]) points.push(i.marks[k] + u * (i.marks[k + 1] - i.marks[k]));
      for (const p of points) {
        scrollTo(0, i.top + p * i.unit); await sleep(420); count = new Map(); cuts++;
        for (let n = 0; n < 10; n++) { // a finger that is not quite still: 6 pixels to and fro
          scrollTo(0, i.top + p * i.unit + (n % 2 ? 3 : -3)); await sleep(34);
          g.clearRect(0, 0, 8, 8); g.drawImage(cv, 0, 0, 8, 8); const d = g.getImageData(0, 0, 8, 8).data; let sum = 0; for (let q = 0; q < d.length; q += 4) sum += d[q] + d[q + 1] + d[q + 2]; if (sum < 200) blank++;
        }
        count.forEach((c) => { most = Math.max(most, c); if (c > 1) flips++; });
      }
      document.getElementById('enquiry').scrollIntoView(); await sleep(700); scrollBy(0, 400); await sleep(700);
      const asleep = F.info().asleep; scrollTo(0, i.top + i.marks[4] * i.unit + 50); await sleep(1200);
      return { cuts, blank, flips, most, asleep, woke: !F.info().asleep && F.info().clip === 'pack', late: F.info().late };
    });
    ok(part, `${name}: no flicker at ${res.cuts} boundaries`, !res.blank && !res.flips, `blank pictures ${res.blank}, switched back and forth ${res.flips}`);
    ok(part, `${name}: sleeps while off the screen and wakes again`, res.asleep && res.woke);
    ok(part, `${name}: console is clean`, !log.length, log.join(' | '));
    await ctx.close();
  }));
}

/** Is there time to see and read? Scrolls through all stages at a normal and at a slow pace, and tries single notches, swipes and flicks. */
async function pacing(part) {
  await Promise.all([['desktop', DESK], ['phone', { ...PHONE, viewport: { width: 360, height: 740 } }]].map(async ([name, opts]) => {
    const { ctx, page } = await open(part, opts);
    await skip(page);
    const cdp = await ctx.newCDPSession(page);
    const f = await info(page);
    const run = (speed, back) => page.evaluate(([sp, bk]) => new Promise((ok) => {
      const F = window.gaiaFilm; const s = F.info(); const end = s.marks.at(-1); const from = s.marks[2]; const to = s.marks[7]; // pour to lift: five cards
      const seen = {}; const cards = [...document.querySelectorAll('.card')]; let t0 = 0; let last = 0; const shown = {};
      const f = (now) => {
        t0 ||= now; const k = Math.min(1, ((now - t0) / 1000) * sp / (to - from));
        scrollTo(0, s.top + (bk ? to - (to - from) * k : from + (to - from) * k) * s.unit);
        if (last) {
          const i = F.info(); shown[i.clip] = (shown[i.clip] || 0) + now - last;
          for (const c of cards) if (c.classList.contains('is-on')) { const m = getComputedStyle(c); const t = getComputedStyle(c.querySelector('.card__title')).transform; const scale = t === 'none' ? 1 : +t.slice(7).split(',')[0]; if (+m.opacity > 0.97 && scale < 1.02) seen[c.dataset.clip] = (seen[c.dataset.clip] || 0) + now - last; }
        }
        last = now;
        k < 1 ? requestAnimationFrame(f) : setTimeout(() => ok({ seen, shown }), 100);
      };
      scrollTo(0, s.top + (bk ? to : from) * s.unit); setTimeout(() => requestAnimationFrame(f), 3200);
    }), [speed, back]);
    const words = (o, ids) => ids.map((id) => `${id} ${((o[id] || 0) / 1000).toFixed(1)}`).join(', ');
    const ids = ['pour', 'press', 'pack', 'load', 'lift'];
    const normal = f.vh[2] / 3.7; // a stage in 3.7 seconds
    for (const [what, sp, back, least] of [['normal pace', normal, false, 1800], ['normal pace, backwards', normal, true, 1800], ['slow pace', 47, false, 2000]]) {
      const r = await run(sp, back);
      ok(part, `${name}, ${what}: seconds each card stands still and can be read`, ids.every((id) => r.seen[id] >= least), words(r.seen, ids));
    }
    // Every stage gets its time on the screen however fast the page is moved
    const fast = await page.evaluate(() => new Promise((ok) => {
      const F = window.gaiaFilm; const s = F.info(); scrollTo(0, s.top); const shown = {}; let last = 0; let t0 = 0;
      const f = (now) => { t0 ||= now; const k = Math.min(1, (now - t0) / 3500); scrollTo(0, s.top + s.marks.at(-1) * s.unit * k); const i = F.info(); if (last) shown[i.clip] = (shown[i.clip] || 0) + now - last; last = now; i.clip !== 'product' ? requestAnimationFrame(f) : ok(shown); };
      setTimeout(() => requestAnimationFrame(f), 6500);
    }));
    ok(part, `${name}, whole film in 3.5 s: seconds each stage is on the screen`, ids.concat('hero', 'origin', 'road', 'port', 'sea').every((id) => fast[id] > 150), words(fast, Object.keys(fast).filter((id) => id !== 'product')));
    await at(page, 'pack', 0.1);
    const pos = () => page.evaluate(() => window.gaiaFilm.info().pos);
    const p0 = await pos();
    if (!opts.hasTouch) {
      await page.mouse.move(700, 400); await page.mouse.wheel(0, 100); await page.waitForTimeout(1500);
      ok(part, 'desktop: one wheel notch', (await pos()) - p0 < 0.12 * f.vh[2], `${(((await pos()) - p0) / f.vh[2] * 100).toFixed(0)} % of a stage`);
    } else for (const [what, step, wait] of [['one swipe', 28, 16], ['one hard flick', 60, 9]]) {
      await at(page, 'pack', 0.1); const a = await pos();
      await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: 180, y: 640 }] });
      for (let k = 1; k <= Math.floor(480 / step); k++) { await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x: 180, y: 640 - step * k }] }); await page.waitForTimeout(wait); }
      await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] }); await page.waitForTimeout(3200);
      ok(part, `phone: ${what}`, (await pos()) - a < f.vh[2], `${(((await pos()) - a) / f.vh[2] * 100).toFixed(0)} % of a stage`);
    }
    for (const id of ['pour', 'press']) for (const [ph, u] of [['1enter', 0.13], ['2hold', 0.45], ['3exit', 0.8]]) { await at(page, id, u); await page.screenshot({ path: `shots/pace-${name}-${id}-${ph}.png` }); }
    await ctx.close();
  }));
}

const PARTS = {
  pacing: () => pacing('pacing'),
  first: () => first('first'), edges: () => edges('edges'), swipe: () => swipe('swipe'),
  sizes: () => sizes('sizes'),
  desktop: () => walk('desktop', DESK), mobile: () => walk('mobile', PHONE), form: () => form('form'), modes: () => modes('modes'),
  'fps-desktop': () => fps('fps-desktop', DESK), 'fps-mobile': () => fps('fps-mobile', PHONE, 4),
};
const want = (n) => !asked.length || asked.includes(n);
const go = (n) => PARTS[n]().catch((e) => ok(n, 'ran to the end', false, e.message.split('\n')[0]));
for (const n of ['fps-desktop', 'fps-mobile', 'first']) if (want(n)) await go(n);
if (want('pacing')) await go('pacing');
if (want('sizes')) await go('sizes');
for (const group of [['desktop', 'mobile', 'swipe'], ['form', 'modes', 'edges']]) await Promise.all(group.filter(want).map(go));
await browser.close();
await new Promise((r) => server.httpServer.close(r));
console.log(`${results.filter(Boolean).length} of ${results.length} checks passed`);
process.exit(results.every(Boolean) ? 0 : 1);
