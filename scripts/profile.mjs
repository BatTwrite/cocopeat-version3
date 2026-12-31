/*
 * Measures how scrolling feels, in numbers.   node scripts/profile.mjs [folder=dist] [case ...]
 * Cases: edge (1440x810), edge-hd (1920x1080 at 125 %), phone (360x740, processor 4x slower), phone-slow (6x),
 * nogpu (no graphics chip at all), firefox (the installed one, own empty profile, opens a window for half a minute)
 */
import http from 'node:http';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawn, spawnSync } from 'node:child_process';
import { chromium } from 'playwright-core';
const [folder = 'dist', ...asked] = process.argv.slice(2);
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.webp': 'image/webp', '.png': 'image/png', '.woff2': 'font/woff2', '.bin': 'application/octet-stream' };

/* Runs inside the page */
function bench() {
  const sleep = (ms) => new Promise((ok) => setTimeout(ok, ms));
  const tasks = [];
  try { new PerformanceObserver((l) => l.getEntries().forEach((e) => tasks.push([e.startTime, e.duration]))).observe({ entryTypes: ['longtask'] }); } catch { /* not in Firefox */ }
  const measure = async (name, drive, after = 0) => {
    const t = []; const lag = []; let pics = 0; let was = -1; let gap = 0; let gapStart = 0; let maxGap = 0; let moves = 0; let shownWas = 0; let on = true; let last = 0;
    const F = window.gaiaFilm; const late0 = F.info().late; const small0 = F.info().smallShown || 0; const t0 = performance.now();
    const len = F.info().marks.at(-1);
    const tick = (now) => {
      if (last) t.push(now - last);
      last = now;
      const i = F.info();
      const p = Math.round(i.frame * 1e3) / 1e3; const whole = Math.round(p);
      const shown = i.frame + (i.mix || 0); if (Math.abs(shown - shownWas) > 0.015) { moves++; shownWas = shown; }
      if (whole !== was) { if (was >= 0) { pics++; maxGap = Math.max(maxGap, now - gapStart); } was = whole; gapStart = now; }
      lag.push(Math.abs(Math.min(len, Math.max(0, (scrollY - i.top) / i.unit)) - i.pos));
      if (on) requestAnimationFrame(tick);
    };
    requestAnimationFrame(tick);
    await drive();
    const end = performance.now();
    // How long the picture goes on moving after the page itself has stopped
    let still = performance.now(); let at = F.info().frame;
    while (performance.now() - still < 220 && performance.now() - end < 3000) { await new Promise(requestAnimationFrame); const f = F.info().frame; if (Math.abs(f - at) > 0.004) { at = f; still = performance.now(); } }
    on = false;
    if (after) await sleep(after);
    t.sort((a, b) => a - b); const sum = t.reduce((a, b) => a + b, 0);
    const mine = tasks.filter(([s, d]) => s + d > t0 && d > 50);
    return { name, fps: 1000 * t.length / sum, p95: t[Math.floor(t.length * 0.95)], worst: t.at(-1), over50: t.filter((x) => x > 50).length, long: mine.length, longMax: Math.max(0, ...mine.map((m) => m[1])), pics: pics / ((end - t0) / 1000), moves: moves / ((end - t0) / 1000), hold: maxGap, trail: still - end, behind: Math.max(...lag), late: F.info().late - late0, small: (F.info().smallShown || 0) - small0 };
  };
  const go = (from, to, ms) => () => new Promise((ok) => { // even movement of the page
    const f = window.gaiaFilm.info(); const len = f.marks.at(-1) * f.unit; const t0 = performance.now();
    const s = (n) => { const k = Math.max(0, Math.min(1, (n - t0) / ms)); scrollTo(0, f.top + (from + (to - from) * k) * len); k < 1 ? requestAnimationFrame(s) : ok(); };
    requestAnimationFrame(s);
  });
  // The same speed for every version, however long its film is: slow 47 %, fast 510 % of a screen per second
  const screens = () => window.gaiaFilm.info().marks.at(-1);
  const slow = (a, up) => { const b = a + (47 * 6.5) / screens(); return up ? go(a, b, 6500) : go(b, a, 6500); };
  window.runBench = async () => {
    const out = [];
    out.push(await measure('first', go(0, 76 / screens(), 900)));
    { const f = window.gaiaFilm.info(); scrollTo(0, f.top + 0.28 * f.marks.at(-1) * f.unit); await sleep(3000); } // gets there first, not counted
    out.push(await measure('slow fwd', slow(0.28, 1)));
    out.push(await measure('slow back', slow(0.28, 0)));
    scrollTo(0, 0); await sleep(1500);
    out.push(await measure('fast fwd', go(0, 1, screens() / 510 * 1000)));
    out.push(await measure('fast back', go(1, 0, screens() / 510 * 1000)));
    const i = window.gaiaFilm.info();
    return { rows: out, canvas: `${document.querySelector('canvas').width}x${document.querySelector('canvas').height}`, dpr: devicePixelRatio, decode: i.decodeMs / i.decoded, ua: navigator.userAgent.match(/(Firefox|Edg)\/\d+/)?.[0], hz: 0 };
  };
  window.startLive = (name) => { window.live = measure(name, () => new Promise((ok) => { window.stopLive = ok; })); };
  window.whenReady = async () => { for (;;) { const p = window.gaiaFilm?.info?.().phase; if (p === 'intro') document.querySelector('.skipintro')?.click(); if (p === 'play') break; await sleep(40); } await sleep(900); };
}
/** Ends only the test browser, known by its own profile folder. */
const stopFirefox = (profile) => spawnSync('powershell', ['-NoProfile', '-Command', `Get-CimInstance Win32_Process -Filter "Name='firefox.exe'" | Where-Object CommandLine -like '*${path.basename(profile)}*' | ForEach-Object { Stop-Process -Id $_.ProcessId -Force -ErrorAction SilentlyContinue }`]);
const heard = [];
let done;
const server = http.createServer((q, r) => {
  const url = decodeURIComponent(q.url.split('?')[0]);
  if (q.method === 'POST') { let b = ''; q.on('data', (d) => (b += d)); q.on('end', () => { r.end(); done?.(JSON.parse(b)); }); return; }
  if (url === '/say') { heard.push(q.url.slice(5)); return r.end(); }
  const file = path.join(folder, url === '/' ? 'index.html' : url);
  if (!fs.existsSync(file)) { r.statusCode = 404; return r.end(); }
  r.setHeader('Content-Type', TYPES[path.extname(file)] || 'application/octet-stream');
  if (url !== '/') return r.end(fs.readFileSync(file));
  const auto = q.url.includes('auto') ? `window.addEventListener('load', async () => { const say = (w) => fetch('/say?' + w); say('loaded'); const iv = setInterval(() => { const i = window.gaiaFilm?.info?.(); say([i?.phase, document.querySelector('.ld__pc')?.textContent, document.visibilityState, Math.round(performance.now())].join('+')); }, 4000); try { await whenReady(); clearInterval(iv); say('start'); const b = await runBench(); b.ready = 0; await fetch('/done', { method: 'POST', body: JSON.stringify(b) }); } catch (e) { fetch('/done', { method: 'POST', body: JSON.stringify({ error: String(e) }) }); } });` : '';
  r.end(fs.readFileSync(file, 'utf8').replace('<div id="root">', `<script>(${bench})();${auto}</script><div id="root">`));
}).listen(0);
const base = `http://localhost:${server.address().port}/`;
const show = (id, b) => {
  if (b.error) return console.log(id, 'failed:', b.error);
  console.log(`\n== ${id} · ${b.ua} · canvas ${b.canvas} · device pixel ratio ${b.dpr} · decode ${b.decode.toFixed(1)} ms`);
  console.log('               fps  p95ms worst >50ms longtasks  new frames/s  picture changes/s  longest hold  still moving after stop  behind(%screen)  late  small copy');
  for (const r of b.rows) console.log(r.name.padEnd(12), [r.fps.toFixed(0).padStart(5), r.p95.toFixed(1).padStart(6), r.worst.toFixed(0).padStart(5), String(r.over50).padStart(5), `${r.long} (${r.longMax.toFixed(0)}ms)`.padStart(10), r.pics.toFixed(0).padStart(11), r.moves.toFixed(0).padStart(17), `${r.hold.toFixed(0)} ms`.padStart(14), `${r.trail.toFixed(0)} ms`.padStart(18), r.behind.toFixed(0).padStart(20), String(r.late).padStart(9), String(r.small).padStart(8)].join(' '));
};
const EDGE = {
  edge: [{ viewport: { width: 1440, height: 810 } }],
  'edge-hd': [{ viewport: { width: 1536, height: 864 }, deviceScaleFactor: 1.25 }],
  phone: [{ viewport: { width: 360, height: 740 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true }, 4],
  'phone-slow': [{ viewport: { width: 360, height: 740 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true }, 6],
  nogpu: [{ viewport: { width: 1440, height: 810 } }, 1, ['--disable-gpu', '--disable-gpu-compositing']],
};
for (const id of asked.length ? asked : ['edge', 'phone', 'firefox']) {
  if (id === 'firefox') {
    const profile = fs.mkdtempSync(path.join(os.tmpdir(), 'gaia-ff-'));
    fs.writeFileSync(path.join(profile, 'user.js'), ['browser.shell.checkDefaultBrowser", false', 'browser.aboutwelcome.enabled", false', 'widget.windows.window_occlusion_tracking.enabled", false', 'datareporting.policy.dataSubmissionEnabled", false', 'toolkit.telemetry.enabled", false', 'app.update.enabled", false', 'termsofuse.bypassNotification", true', 'browser.startup.homepage_override.mstone", "ignore"', 'browser.sessionstore.resume_from_crash", false'].map((l) => `user_pref("${l});`).join('\n').replace('"ignore");', '"ignore");'));
    const res = new Promise((ok) => { done = ok; });
    spawn('C:/Program Files/Mozilla Firefox/firefox.exe', ['-no-remote', '-new-instance', '-profile', profile, '-width', '1440', '-height', '900', `${base}?auto`], { stdio: 'ignore' });
    show(id, await Promise.race([res, new Promise((ok) => setTimeout(() => ok({ error: `no answer in 45 s; heard: ${heard.join(' | ')}` }), 45000))]));
    stopFirefox(profile);
    await new Promise((ok) => setTimeout(ok, 1500));
    try { fs.rmSync(profile, { recursive: true, force: true, maxRetries: 5, retryDelay: 400 }); } catch { console.log('left behind:', profile); }
    continue;
  }
  const [opts, slow, flags] = EDGE[id];
  const b = await chromium.launch({ channel: 'msedge', headless: true, args: flags || ['--use-angle=d3d11', '--ignore-gpu-blocklist', '--enable-gpu-rasterization'] });
  { const c = await b.newBrowserCDPSession(); await c.send('Target.setDiscoverTargets', { discover: true }); c.on('Target.targetCrashed', (e) => console.log(`CRASH ${new Date().toLocaleTimeString()} ${e.status} code ${e.errorCode}`)); }
  const page = await (await b.newContext(opts)).newPage();
  const cdp = await page.context().newCDPSession(page);
  if (slow > 1) await cdp.send('Emulation.setCPUThrottlingRate', { rate: slow });
  await page.goto(base);
  await page.evaluate(() => window.whenReady());
  const res = await page.evaluate(() => window.runBench());
  // Real input, through the browser's own scrolling: a mouse wheel turned slowly, or a thumb
  await page.evaluate(() => { const f = window.gaiaFilm.info(); scrollTo(0, f.top + 0.5 * f.marks.at(-1) * f.unit); });
  await page.waitForTimeout(2600);
  const live = async (name, fn) => { await page.evaluate((n) => { window.startLive(n); }, name); await fn(); await page.evaluate(() => window.stopLive()); res.rows.push(await page.evaluate(() => window.live)); };
  if (opts.hasTouch) await live('3 swipes', async () => { for (let i = 0; i < 3; i++) { await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: 180, y: 620 }] }); for (let k = 1; k <= 14; k++) { await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x: 180, y: 620 - 28 * k }] }); await page.waitForTimeout(14); } await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] }); await page.waitForTimeout(350); } });
  else await live('wheel 4/s', async () => { for (let i = 0; i < 16; i++) { await page.mouse.move(700, 400); await page.mouse.wheel(0, 100); await page.waitForTimeout(250); } });
  show(id, res);
  await b.close();
}
server.close();
process.exit(0);
