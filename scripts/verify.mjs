/*
 * Checks the built site in a real browser (Edge). Usage: npm run build && npm run verify [-- part ...]
 * Parts: pace-desktop pace-mobile first swipe jumps edges sizes desktop mobile steady fps-desktop fps-mobile form modes. Pictures go to shots/.
 * No window is opened, and the browser is closed whatever happens.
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
const PHONE = { viewport: { width: 360, height: 740 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true };
const info = (p) => p.evaluate(() => { const { marks, ...i } = window.gaiaFilm.info(); return { ...i, marks10: marks[11] }; });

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
  const sel = '.head, .dots, .card.is-on, .hero.is-on .hero__title, .hero.is-on .hero__note, .origin.is-on .origin__card, .show.is-on .show__title, .show.is-on .show__text, .show.is-on .show__side, .word.is-on';
  const stuck = [];
  document.querySelectorAll('.head > *, .show.is-on .show__side > *').forEach((e) => { const r = e.getBoundingClientRect(); const o = e.parentElement.getBoundingClientRect(); if (e.tagName !== 'NAV' && r.width && (r.right > o.right + 1 || r.left < o.left - 1)) stuck.push(`${e.className} sticks out of ${e.parentElement.className}`); });
  const box = [...document.querySelectorAll(sel)].filter((e) => getComputedStyle(e).display !== 'none').map((e) => {
    let r = e.getBoundingClientRect();
    if (e.matches('.giant')) { // the letters, not the box they are in
      const g = document.createRange(); g.selectNodeContents(e); r = g.getBoundingClientRect();
      const em = parseFloat(getComputedStyle(e).fontSize) * 0.27; // the line is taller than its capitals
      r = { left: r.left, right: r.right, top: r.top + em, bottom: r.bottom - em };
      const w = [...e.querySelectorAll('.mask')].map((m) => m.getBoundingClientRect());
      w.forEach((a, i) => { const b = w[i + 1]; if (b && Math.abs(a.top - b.top) < 9 && b.left - a.right < 4) stuck.push(`words run together in ${e.className}`); });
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
/** Runs in the page: records stage, speed and flat pictures while real input drives the film. */
const record = (page) => page.evaluate(() => {
  const small = document.createElement('canvas'); small.width = small.height = 12; const g = small.getContext('2d', { willReadFrequently: true });
  const cv = document.querySelectorAll('.lens canvas'); const F = window.gaiaFilm;
  const R = { shown: {}, hold: {}, read: {}, order: [], bare: 0, bareMax: 0, flat: [], most: 0, on: true }; window.rec = R;
  let last = 0; let was = F.info().pos; let n = 0; let bare = 0;
  const f = (now) => {
    const i = F.info();
    if (last) {
      const dt = now - last;
      R.shown[i.clip] = (R.shown[i.clip] || 0) + dt;
      if (i.u >= 0.25 && i.u <= 0.65) R.hold[i.clip] = (R.hold[i.clip] || 0) + dt;
      const text = document.querySelector('.card.is-on, .origin.is-on, .hero.is-on, .show.is-on');
      if (text) R.read[text.dataset.clip] = (R.read[text.dataset.clip] || 0) + dt;
      bare = text ? 0 : bare + dt; R.bareMax = Math.max(R.bareMax, bare);
      R.most = Math.max(R.most, dt > 4 && dt < 40 ? Math.abs(i.pos - was) / dt * 1000 : 0);
      if (R.order.at(-1) !== i.clip) R.order.push(i.clip);
    }
    if (n++ % 4 === 0) { // one flat colour, or nothing at all?
      g.drawImage(cv[0], 0, 0, 12, 12); const d = g.getImageData(0, 0, 12, 12).data; let lo = 765; let hi = 0;
      for (let q = 0; q < d.length; q += 4) { const v = d[q] + d[q + 1] + d[q + 2]; lo = Math.min(lo, v); hi = Math.max(hi, v); }
      if (hi - lo < 24) R.flat.push(`${i.clip} ${i.u.toFixed(2)}`);
    }
    was = i.pos; last = now; if (R.on) requestAnimationFrame(f);
  };
  requestAnimationFrame(f);
});
const recorded = (page) => page.evaluate(() => { window.rec.on = false; return window.rec; });
const finger = (cdp) => (type, y) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: type === 'touchEnd' ? [] : [{ x: 180, y }] });
async function swipeOnce(cdp, page, { from = 620, dist = 400, ms = 180, down }) {
  const t = finger(cdp); const n = Math.max(4, Math.round(ms / 16)); const y0 = down ? from - dist : from;
  await t('touchStart', y0);
  for (let k = 1; k <= n; k++) { await t('touchMove', y0 + (down ? 1 : -1) * dist * k / n); await page.waitForTimeout(ms / n); }
  await t('touchEnd');
}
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
    await page.waitForFunction((c) => window.gaiaFilm.info().full.includes(c), id, { timeout: 6000 }).then(() => page.waitForTimeout(500), () => bad.push(`${id}: still the light copy`));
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
  await page.waitForFunction(() => window.gaiaFilm.info().sharp >= 3, null, { timeout: 20000 }).catch(() => ok(part, 'full pictures arrive', false)); // measured with these, not with the light copy
  const cdp = await ctx.newCDPSession(page);
  if (slow) await cdp.send('Emulation.setCPUThrottlingRate', { rate: slow });
  await page.evaluate(() => { window.tasks = []; new PerformanceObserver((l) => l.getEntries().forEach((e) => window.tasks.push(e.duration))).observe({ entryTypes: ['longtask'] }); });
  for (const [name, dir] of [['forward', 1], ['back', -1]]) {
    await page.evaluate(() => {
      window.tasks.length = 0; window.gaiaFilm.resetStats(); const t = []; const pics = new Set(); let last = 0; window.meter = { on: true };
      const f = (now) => { if (last) t.push(now - last); last = now; pics.add(window.gaiaFilm.info().frame); if (window.meter.on) requestAnimationFrame(f); else { t.sort((a, b) => a - b); const sum = t.reduce((a, b) => a + b, 0); const i = window.gaiaFilm.info(); window.meter.res = { fps: 1000 * t.length / sum, p50: t[t.length >> 1], p95: t[Math.floor(t.length * 0.95)], worst: t.at(-1), pics: pics.size / sum * 1000, long: window.tasks.length, longest: Math.max(0, ...window.tasks), late: i.late, small: i.smallShown, drawn: i.drawn, decode: i.decodeMs / i.decoded, canvas: i.canvas, scale: i.scale }; } };
      requestAnimationFrame(f);
    });
    const end = Date.now() + 13000;
    if (opts.hasTouch) while (Date.now() < end) { await swipeOnce(cdp, page, { down: dir < 0 }); await page.waitForTimeout(260); }
    else { await page.mouse.move(700, 400); while (Date.now() < end) { await page.mouse.wheel(0, 120 * dir); await page.waitForTimeout(70); } }
    const q = await page.evaluate(() => new Promise((ok) => { window.meter.on = false; setTimeout(() => ok(window.meter.res), 200); }));
    ok(part, `${name}, 13 s of real input`, q.fps > (slow ? 30 : 55) && q.late === 0, `${q.fps.toFixed(0)} fps, frame time ${q.p50.toFixed(1)} ms typical, 95 % under ${q.p95.toFixed(1)}, worst ${q.worst.toFixed(0)}; long tasks ${q.long}, longest ${q.longest.toFixed(0)} ms; ${q.pics.toFixed(0)} new pictures/s; pictures late ${q.late}, small copy ${q.small} of ${q.drawn}; decode ${q.decode.toFixed(0)} ms; canvas ${q.canvas}, scale ${q.scale}`);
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
  ok(part, 'errors are red with an icon', await page.evaluate(() => { const e = document.querySelector('.field__error'); return getComputedStyle(e).color === 'rgb(179, 38, 30)' && !!e.querySelector('svg'); }));
  await page.waitForTimeout(700); await page.screenshot({ path: 'shots/form-errors.png' });
  await page.fill('#f-company', 'Test Growers'); await page.fill('#f-country', 'Netherlands'); await page.fill('#f-email', 'wrong@');
  await page.click('text=Prepare enquiry');
  ok(part, 'wrong email is refused', (await page.locator('.field__error').count()) === 1 && !(await page.locator('#summary').count()));
  await page.fill('#f-email', 'test@example.com');
  await page.click('text=Can I test it first?'); await page.click('text=Minimum order?');
  ok(part, 'questions go into the notes', (await page.inputValue('#f-notes')) === 'Can I test it first?\nMinimum order?');
  ok(part, 'answers are shown, First step follows, chips are marked', (await page.locator('.answers dd').count()) === 2 && (await page.inputValue('#f-step')) === 'First container' && (await page.locator('.asks [aria-pressed=true]').count()) === 2);
  await page.locator('.answers').scrollIntoViewIfNeeded(); await page.waitForTimeout(400); await page.screenshot({ path: 'shots/form-chips.png' });
  await page.click('text=Prepare enquiry');
  await page.waitForSelector('#summary');
  await page.click('text=Copy enquiry');
  await page.waitForFunction(() => document.querySelector('.summary [role=status]').textContent);
  const clip = (await page.evaluate(() => navigator.clipboard.readText())).replace(/\r/g, '');
  ok(part, 'no contact details yet: said so, nothing pretends to send', (await page.locator('.summary__go button:disabled').count()) === 2 && (await page.locator('#soon').innerText()).includes('Contact details coming soon'));
  ok(part, 'summary is copied', ['Test Growers', 'Netherlands', 'test@example.com', 'First container', 'Minimum order?'].every((x) => clip.includes(x)));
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

/** The first scroll after a refresh, three times over: nothing may start up late. */
async function first(part) {
  for (const [name, opts, slow] of [['desktop', DESK, 1], ['phone, processor 4x slower', PHONE, 4]]) {
    const rows = [];
    let load = 0;
    for (let n = 0; n < 3; n++) {
      const { ctx, page } = await open(part, opts, { wait: false });
      const cdp = await ctx.newCDPSession(page);
      if (slow > 1) await cdp.send('Emulation.setCPUThrottlingRate', { rate: slow });
      await page.waitForFunction(() => window.gaiaFilm?.info().phase === 'intro', null, { timeout: 60000 });
      load = Math.max(load, await page.evaluate(() => performance.now()));
      await page.click('.skipintro');
      await page.waitForFunction(() => window.gaiaFilm.info().phase === 'play');
      await page.evaluate(() => { const t = []; let last = 0; window.m = { t, on: true }; const f = (now) => { if (last) t.push(now - last); last = now; if (window.m.on) requestAnimationFrame(f); }; requestAnimationFrame(f); });
      if (opts.hasTouch) { await swipeOnce(cdp, page, {}); await page.waitForTimeout(700); } else { await page.mouse.move(700, 400); for (let k = 0; k < 12; k++) { await page.mouse.wheel(0, 100); await page.waitForTimeout(70); } }
      rows.push(await page.evaluate(() => { window.m.on = false; const { t } = window.m; return [1000 * t.length / t.reduce((a, b) => a + b, 0), Math.max(...t), window.gaiaFilm.info().late, window.gaiaFilm.info().pos]; }));
      await ctx.close();
    }
    ok(part, `first scroll after a refresh, ${name}`, rows.every((q) => q[0] > (slow > 1 ? 30 : 55) && q[1] < 80 && !q[2] && q[3] > 20), `fps ${rows.map((q) => q[0].toFixed(0)).join(' ')}, worst frame ${rows.map((q) => q[1].toFixed(0)).join(' ')} ms, longest load ${(load / 1000).toFixed(1)} s`);
  }
}
/** A real finger, the moment the intro is over. */
async function swipe(part) {
  const { ctx, page } = await open(part, PHONE);
  const cdp = await ctx.newCDPSession(page);
  await page.evaluate(() => window.gaiaFilm.skip());
  await page.waitForFunction(() => window.gaiaFilm.info().phase === 'play', null, { polling: 5 });
  await record(page);
  await swipeOnce(cdp, page, { dist: 360 });
  await page.waitForTimeout(500);
  const q = await recorded(page); const i = await info(page);
  ok(part, 'the first swipe counts, even at once, without a flat picture', i.pos > 20 && !q.flat.length, `moved ${Math.round(i.pos)} % of the screen height`);
  await at(page, 'product', 0.85);
  for (let k = 0; k < 4; k++) { await swipeOnce(cdp, page, {}); await page.waitForTimeout(250); }
  await page.waitForTimeout(900);
  ok(part, 'swiping on leaves the film and reaches the form', await page.evaluate(() => document.getElementById('enquiry').getBoundingClientRect().top < innerHeight * 0.3));
  for (let k = 0; k < 9; k++) { await swipeOnce(cdp, page, { from: 640, dist: 440, ms: 110, down: true }); await page.waitForTimeout(120); }
  await page.waitForTimeout(1500);
  const b = await info(page);
  ok(part, 'and back from the form into the film', b.pos < b.marks10 && b.pos > 0, `${b.clip} ${b.u.toFixed(2)}`);
  await ctx.close();
}
/** Dots, Next, Previous, menu: time, landing place, pictures on the way. */
async function jumps(part) {
  await Promise.all([['desktop', DESK], ['phone', PHONE]].map(async ([name, opts]) => {
    const { ctx, page, log } = await open(part, opts);
    await skip(page);
    await record(page);
    const rows = [];
    const go = async (what, click, id, u) => {
      await page.evaluate(() => { window.clicked = 0; addEventListener('click', () => { window.clicked = performance.now(); }, { capture: true, once: false }); });
      await click();
      const ms = await (await page.waitForFunction(([c, k]) => { const f = window.gaiaFilm.info(); return !f.busy && f.clip === c && Math.abs(f.u - k) < 0.01 && Math.round(performance.now() - window.clicked); }, [id, u], { timeout: 6000, polling: 'raf' })).jsonValue();
      rows.push([what, ms]); await page.waitForTimeout(500);
    };
    const dot = (n) => () => page.locator('[data-dot]').nth(n).click();
    if (name === 'desktop') await go('Our process', () => page.click('text=Our process'), 'origin', 0.45);
    else await go('Our process', async () => { await page.click('.head__menu'); await page.waitForTimeout(300); await page.click('#menu >> text=Our process'); }, 'origin', 0.45);
    await go('Next', () => page.click('.origin.is-on .btn--solid'), 'pour', 0.45);
    await go('Next', () => page.click('.card.is-on .btn--solid'), 'press', 0.45);
    await go('Previous', () => page.click('.card.is-on .btn--line'), 'pour', 0.45);
    await go('dot Sea', dot(9), 'sea', 0.45);
    await go('dot Product', dot(10), 'product', 0.8);
    await go('dot Load', dot(5), 'load', 0.45);
    await go('dot Start', dot(0), 'hero', 0);
    const q = await recorded(page);
    ok(part, `${name}: every jump lands on its stage within 1.2 s`, rows.every(([w, ms]) => ms <= 1250), rows.map(([w, ms]) => `${w} ${ms} ms`).join(', '));
    ok(part, `${name}: no flat picture on the way`, !q.flat.length, [...new Set(q.flat)].join(', '));
    await page.click('.head > .btn');
    await page.waitForFunction(() => Math.abs(document.getElementById('enquiry').getBoundingClientRect().top) < 4, null, { timeout: 6000 });
    await page.waitForTimeout(500); // the header stays while nothing is under it, and makes way for the rows
    const head = () => page.evaluate(() => { const h = document.querySelector('.head'); return getComputedStyle(h).visibility === 'visible' ? h.getBoundingClientRect().bottom : 0; });
    const top = await head();
    const bad = await page.evaluate(async () => {
      const bad = []; const sleep = (ms) => new Promise((ok) => setTimeout(ok, ms)); const y0 = scrollY;
      for (let y = y0; y < document.documentElement.scrollHeight - innerHeight + 200; y += 170) {
        scrollTo(0, y); await sleep(380); const h = document.querySelector('.head'); if (getComputedStyle(h).visibility !== 'visible') continue; const b = h.getBoundingClientRect().bottom;
        document.querySelectorAll('.enq h2, .enq__top p, .pass h3, .pass dl > div, .asks button, .field, .form__go, .summary').forEach((e) => { const q = e.getBoundingClientRect(); if (q.top < b && q.bottom > 0) bad.push(e.textContent.slice(0, 20)); });
      }
      return bad;
    });
    ok(part, `${name}: header is there on arrival and never covers a row of the form`, top > 0 && !bad.length, bad.slice(0, 4).join('; '));
    ok(part, `${name}: console is clean`, !log.length, log.join(' | '));
    await ctx.close();
  }));
}
/** Small movements to and fro over every point where something appears, and over every cut. */
async function edges(part) {
  await Promise.all([['desktop', DESK], ['phone', PHONE]].map(async ([name, opts]) => {
    const { ctx, page, log } = await open(part, opts);
    await skip(page);
    const res = await page.evaluate(async () => {
      const F = window.gaiaFilm; const i = F.info(); const sleep = (ms) => new Promise((ok) => setTimeout(ok, ms));
      const small = document.createElement('canvas'); small.width = small.height = 8; const g = small.getContext('2d', { willReadFrequently: true });
      const cv = document.querySelector('canvas'); let blank = 0; let flips = 0; let most = 0; let cuts = 0;
      let count = new Map(); new MutationObserver((l) => l.forEach((m) => { const was = (m.oldValue || '').includes('is-on'); if (was !== m.target.classList.contains('is-on') && m.target.dataset.clip) count.set(m.target, (count.get(m.target) || 0) + 1); })).observe(document.querySelector('.stage'), { subtree: true, attributes: true, attributeFilter: ['class'], attributeOldValue: true });
      const points = [];
      for (let k = 1; k < i.marks.length - 1; k++) for (const u of [0.005, 0.03, 0.79, 0.845]) points.push(i.marks[k] + u * (i.marks[k + 1] - i.marks[k]));
      for (const p of points) {
        scrollTo(0, i.top + p * i.unit); { const t = performance.now(); while (performance.now() - t < 2500) { await sleep(60); const q = F.info(); if (!q.busy && Math.abs(q.pos - p) < 0.5) break; } await sleep(160); } count = new Map(); cuts++;
        for (let n = 0; n < 10; n++) { // a finger that is not quite still: 6 pixels to and fro
          scrollTo(0, i.top + p * i.unit + (n % 2 ? 3 : -3)); await sleep(34);
          g.clearRect(0, 0, 8, 8); g.drawImage(cv, 0, 0, 8, 8); const d = g.getImageData(0, 0, 8, 8).data; let sum = 0; for (let q = 0; q < d.length; q += 4) sum += d[q] + d[q + 1] + d[q + 2]; if (sum < 200) blank++;
        }
        count.forEach((c) => { most = Math.max(most, c); if (c > 1) flips++; });
      }
      document.getElementById('enquiry').scrollIntoView(); await sleep(700); scrollBy(0, 400); await sleep(700);
      const asleep = F.info().asleep; scrollTo(0, i.top + i.marks[4] * i.unit + 50); await sleep(1500);
      return { cuts, blank, flips, most, asleep, woke: !F.info().asleep && F.info().clip === 'pack', late: F.info().late };
    });
    ok(part, `${name}: no flicker at ${res.cuts} boundaries`, !res.blank && !res.flips, `blank pictures ${res.blank}, switched back and forth ${res.flips}`);
    ok(part, `${name}: sleeps while off the screen and wakes again`, res.asleep && res.woke);
    ok(part, `${name}: console is clean`, !log.length, log.join(' | '));
    await ctx.close();
  }));
}

/** Is there time to see and read? Real input: as fast as anybody can, and at a normal pace. */
async function pace(part, opts) {
  const { ctx, page } = await open(part, opts);
  await skip(page);
  const cdp = await ctx.newCDPSession(page);
  const ids = ['hero', 'origin', 'pour', 'press', 'pack', 'load', 'lift', 'road', 'port', 'sea'];
  const words = (o, l) => l.map((id) => `${id} ${((o[id] || 0) / 1000).toFixed(1)}`).join(', ');
  const drive = async (once, until, max) => { const t0 = Date.now(); while (Date.now() - t0 < max) { await once(); if ((await page.evaluate(() => window.gaiaFilm.info().clip)) === until) return true; } return false; };
  await page.mouse.move(700, 400).catch(() => {});
  await record(page);
  const there = await drive(opts.hasTouch ? () => swipeOnce(cdp, page, { from: 700, dist: 600, ms: 70 }) : async () => { await page.mouse.wheel(0, 900); await page.waitForTimeout(25); }, 'product', 45000);
  const q = await recorded(page);
  ok(part, 'as fast as possible: seconds per stage, none under 2', there && ids.every((id) => q.shown[id] >= (id === 'hero' ? 1700 : 2000)), words(q.shown, ids));
  ok(part, 'as fast as possible: no stage is skipped', q.order.join() === [...ids, 'product'].join(), q.order.join(' '));
  ok(part, 'as fast as possible: seconds each text is on the screen', ids.every((id) => q.read[id] >= 1300), words(q.read, ids));
  ok(part, 'as fast as possible: longest time without a text', q.bareMax < 900, `${q.bareMax.toFixed(0)} ms`);
  ok(part, 'as fast as possible: no flat or blank picture', !q.flat.length, [...new Set(q.flat)].join(', '));
  await at(page, 'pour', 0.02);
  await record(page);
  let swipes = 0; const t1 = Date.now();
  await drive(opts.hasTouch ? async () => { swipes++; await swipeOnce(cdp, page, { dist: 300, ms: 260 }); await page.waitForTimeout(600); } : async () => { await page.mouse.wheel(0, 100); await page.waitForTimeout(185); }, 'load', 25000);
  const every = ((Date.now() - t1) / 1000 / Math.max(1, swipes)).toFixed(1); const n = await recorded(page); const mid = ['press', 'pack'];
  ok(part, `normal pace (${opts.hasTouch ? `an easy swipe every ${every} s` : 'a wheel notch every 0.2 s'}): 3 to 4 s per stage`, mid.every((id) => n.shown[id] > 2700 && n.shown[id] < 4500), `${words(n.shown, mid)}; card readable ${words(n.read, mid)}; reading pause ${words(n.hold, mid)}`);
  await ctx.close();
}

/** Slow, even scrolling: the film must move evenly too. Reads the place of the film in every frame the browser shows. */
async function steady(part) {
  await Promise.all([['desktop', DESK], ['phone', PHONE]].map(async ([name, opts]) => {
    const { ctx, page, log } = await open(part, opts);
    await skip(page);
    const cdp = await ctx.newCDPSession(page);
    for (const id of ['pour', 'press', 'port']) {
      await at(page, id, 0.06);
      await page.evaluate(() => {
        const F = window.gaiaFilm; const cv = document.querySelector('.lens canvas'); F.resetStats();
        const R = { p: [], t: [], sizes: new Set(), frames: 0, on: true }; window.calmRec = R; let was = -1;
        const f = (now) => { const i = F.info(); R.p.push(i.pos); R.t.push(now); R.sizes.add(cv.width + 'x' + cv.height + ' ' + cv.getBoundingClientRect().width); if (i.frame !== was) { R.frames++; was = i.frame; } if (R.on) requestAnimationFrame(f); };
        requestAnimationFrame(f);
      });
      if (opts.hasTouch) { // one long slow drag
        const t = finger(cdp); await t('touchStart', 680);
        for (let y = 678; y > 120; y -= 3) { await t('touchMove', y); await page.waitForTimeout(14); }
        await t('touchEnd');
      } else { await page.mouse.move(700, 400); for (let k = 0; k < 130; k++) { await page.mouse.wheel(0, 6); await page.waitForTimeout(24); } }
      await page.waitForTimeout(700);
      const q = await page.evaluate(() => { const R = window.calmRec; R.on = false; const i = window.gaiaFilm.info(); return { p: R.p, t: R.t, sizes: [...R.sizes], frames: R.frames, drawn: i.drawn, late: i.late }; });
      let back = 0;
      const v = [];
      for (let k = 1; k < q.p.length; k++) { const d = q.p[k] - q.p[k - 1]; if (d < -0.001) back++; v.push(d); }
      const run = v.slice(Math.floor(v.length * 0.2), Math.floor(v.length * 0.7)); // while the hand is moving evenly
      const wide = run.map((_, k) => run.slice(Math.max(0, k - 12), k + 13)).map((a) => a.reduce((x, y) => x + y, 0) / a.length);
      const jump = Math.max(...run.map((d, k) => Math.abs(d - wide[k])));
      ok(part, `${name}, slowly through ${id}`, !back && jump < 0.6 && q.sizes.length === 1 && q.late === 0 && q.drawn <= q.frames + 4, `steps back ${back}, unevenness ${jump.toFixed(2)} % of the screen height, canvas sizes ${q.sizes.length}, frames ${q.frames}, drawn ${q.drawn}, late ${q.late}`);
    }
    ok(part, `${name}: console is clean`, !log.length, log.join(' | '));
    await ctx.close();
  }));
}

const PARTS = { steady: () => steady('steady'),
  'pace-desktop': () => pace('pace-desktop', DESK), 'pace-mobile': () => pace('pace-mobile', PHONE), jumps: () => jumps('jumps'),
  first: () => first('first'), edges: () => edges('edges'), swipe: () => swipe('swipe'),
  sizes: () => sizes('sizes'),
  desktop: () => walk('desktop', DESK), mobile: () => walk('mobile', PHONE), form: () => form('form'), modes: () => modes('modes'),
  'fps-desktop': () => fps('fps-desktop', DESK), 'fps-mobile': () => fps('fps-mobile', PHONE, 4),
};
const want = (n) => !asked.length || asked.includes(n);
const go = (n) => PARTS[n]().catch((e) => ok(n, 'ran to the end', false, e.message.split('\n')[0]));
const stop = async () => { await browser.close().catch(() => {}); await new Promise((r) => { server.httpServer.close(r); server.httpServer.closeAllConnections?.(); }); };
for (const sig of ['SIGINT', 'SIGTERM']) process.on(sig, () => stop().finally(() => process.exit(1)));
try {
  for (const n of ['fps-desktop', 'fps-mobile', 'first']) if (want(n)) await go(n); // alone: they measure
  for (const group of [['steady'], ['pace-desktop', 'pace-mobile'], ['sizes'], ['desktop', 'mobile', 'swipe'], ['form', 'modes', 'edges', 'jumps']]) await Promise.all(group.filter(want).map(go));
} finally { await stop(); }
console.log(`${results.filter(Boolean).length} of ${results.length} checks passed`);
process.exit(results.every(Boolean) ? 0 : 1);
