/*
 * Memory the page needs, per browser process, and whether the page survives. Usage: node scripts/memory.mjs [folder] [phone|desktop] [rounds] [processor slowdown]
 * Each round is a fresh page: load, whole film down and up, rest. Private bytes, sampled twice a second.
 */
import { spawn } from 'node:child_process';
import { chromium } from 'playwright-core';
import { preview } from 'vite';

const [folder = 'dist', kind = 'phone', rounds = '2', slow = '1'] = process.argv.slice(2);
const server = await preview({ build: { outDir: folder }, preview: { port: 4300, strictPort: false }, logLevel: 'error' });
const browser = await chromium.launch({ channel: 'msedge', headless: true, args: ['--use-angle=d3d11', '--ignore-gpu-blocklist', '--enable-gpu-rasterization'] });
const cdp = await browser.newBrowserCDPSession();
const ps = spawn('powershell', ['-NoProfile', '-Command', `while($true){$o=Get-CimInstance Win32_OperatingSystem; $p=(Get-Process msedge -ErrorAction SilentlyContinue|%{"$($_.Id)=$([int]($_.PrivateMemorySize64/1MB))"}) -join ','; "$([int]($o.FreeVirtualMemory/1KB))|$([int]($o.FreePhysicalMemory/1KB))|$p"; Start-Sleep -Milliseconds 400}`]);
await cdp.send('Target.setDiscoverTargets', { discover: true });
let why = '';
cdp.on('Target.targetCrashed', (e) => { why = `${e.status} code ${e.errorCode}`; });
let now = 'start';
let peak = {};
let types = {};
let buf = '';
ps.stdout.on('data', (d) => {
  buf += d; const lines = buf.split(/\r?\n/); buf = lines.pop();
  for (const l of lines) {
    const [commit, ram, list] = l.split('|');
    if (!list) continue;
    const sum = {};
    for (const x of list.split(',')) { const [id, mb] = x.split('='); if (types[id]) sum[types[id]] = (sum[types[id]] || 0) + +mb; }
    const p = (peak[now] ||= { page: 0, gpu: 0, commit: 1e9, ram: 1e9 });
    p.page = Math.max(p.page, sum.renderer || 0); p.gpu = Math.max(p.gpu, sum.GPU || 0);
    p.commit = Math.min(p.commit, +commit); p.ram = Math.min(p.ram, +ram);
  }
});
const poll = setInterval(async () => { try { const r = await cdp.send('SystemInfo.getProcessInfo'); types = Object.fromEntries(r.processInfo.map((p) => [p.id, p.type])); } catch { /* closing */ } }, 300);
const opts = kind === 'phone' ? { viewport: { width: 360, height: 740 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true } : { viewport: { width: 1440, height: 810 } };
const wait = (ms) => new Promise((ok) => setTimeout(ok, ms));
for (let r = 1; r <= +rounds; r++) {
  peak = {}; now = 'load';
  const ctx = await browser.newContext(opts);
  const page = await ctx.newPage();
  let crashed = '';
  why = '';
  if (+slow > 1) await (await ctx.newCDPSession(page)).send('Emulation.setCPUThrottlingRate', { rate: +slow });
  page.on('crash', () => { crashed = now; });
  try {
    await page.goto(server.resolvedUrls.local[0], { waitUntil: 'commit' });
    await page.waitForFunction(() => window.gaiaFilm?.info().phase === 'intro', null, { timeout: 30000 });
    now = 'start'; await page.evaluate(() => document.querySelector('.skipintro')?.click());
    await page.waitForFunction(() => window.gaiaFilm.info().phase === 'play'); await wait(1000);
    now = 'scroll';
    await page.evaluate(() => new Promise((ok) => { const F = window.gaiaFilm.info(); const len = F.marks.at(-1) * F.unit; let t0 = 0; const f = (t) => { t0 ||= t; const k = (t - t0) / 6000; scrollTo(0, F.top + len * (k < 1 ? k : Math.max(0, 2 - k))); k < 2 ? requestAnimationFrame(f) : ok(); }; requestAnimationFrame(f); }));
    now = 'rest'; await wait(2500);
  } catch (e) { crashed ||= `${now}: ${e.message.split('\n')[0]}`; }
  console.log(`${folder.split('/').pop()} ${kind} round ${r}: ${crashed ? `CRASHED in ${crashed} [${why}]` : 'survived'}  ` + Object.entries(peak).map(([k, p]) => `${k}: page ${p.page} gpu ${p.gpu} MB (free commit ${p.commit}, ram ${p.ram})`).join(' | '));
  await ctx.close().catch(() => {});
}
clearInterval(poll); ps.kill(); await browser.close(); await server.close(); process.exit(0);
