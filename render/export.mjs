/*
 * Renders the film offline into frames.   node render/export.mjs <wide|tall> <scene> [clip[:from-to[/step]]] [--test]
 * Frames go to render/out/<set>/<clip>/0000.webp in high quality; render/pack.mjs compresses them for the site.
 * Frames that exist already are kept unless --force is given, so a stopped render can go on.
 */
import { createServer } from 'vite';
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright-core';
import sharp from 'sharp';
import { SETS } from './shots.js';

const here = path.dirname(fileURLToPath(import.meta.url));
const args = process.argv.slice(2);
const flags = args.filter((a) => a.startsWith('--'));
const [setName = 'wide', scene = 'world', only] = args.filter((a) => !a.startsWith('--'));
const test = flags.includes('--test');
const force = flags.includes('--force') || test;
const S = SETS[setName];
const samples = +(flags.find((f) => f.startsWith('--samples='))?.split('=')[1] || 32); // pictures per frame
const out = path.join(here, 'out', test ? 'test' : setName);
sharp.concurrency(4);

const port = 5200 + Math.floor(Math.random() * 600);
const vite = await createServer({ configFile: path.join(here, 'vite.config.js'), cacheDir: path.join(here, `../node_modules/.vite-render`), server: { port, strictPort: true } });
await vite.listen();
const jobs = new Set();
const sink = http.createServer((q, r) => {
  r.setHeader('Access-Control-Allow-Origin', '*');
  if (q.method !== 'POST') return r.end();
  const parts = [];
  q.on('data', (d) => parts.push(d));
  q.on('end', () => {
    r.end('ok');
    const file = path.join(out, decodeURIComponent(q.url.slice(1)));
    fs.mkdirSync(path.dirname(file), { recursive: true });
    const p = sharp(Buffer.concat(parts)).resize(S.w, S.h, { kernel: 'lanczos3' }).webp({ quality: 95, effort: 2, smartSubsample: true }).toFile(file).finally(() => jobs.delete(p));
    jobs.add(p);
  });
}).listen(0);
const post = `http://localhost:${sink.address().port}`;
const browser = await chromium.launch({ channel: 'msedge', headless: true, args: ['--use-angle=d3d11', '--enable-gpu', '--ignore-gpu-blocklist', '--force_high_performance_gpu', '--disable-web-security', '--disable-background-timer-throttling'] });
const page = await browser.newPage({ viewport: { width: 800, height: 600 } });
page.on('console', (m) => ['error', 'warning'].includes(m.type()) && console.log('  page:', m.text().slice(0, 400)));
page.on('pageerror', (e) => console.log('  page error:', e.message));
let code = 0;
// A broken module never sets window.ready: stop at once instead of waiting for the timeout
const broken = new Promise((_, no) => { page.on('pageerror', no); page.on('response', (r) => r.status() >= 500 && no(new Error(`${r.status()} ${r.url()}`))); });
broken.catch(() => {});
try {
  await page.goto(`http://localhost:${port}/`);
  await Promise.race([page.waitForFunction('window.ready', null, { timeout: 25000 }), broken]);
  const t0 = Date.now();
  const info = await Promise.race([page.evaluate(([a, b, n]) => window.prepare(a, b, n), [setName, scene, samples]), broken]);
  console.log(info.gpu, `ready in ${((Date.now() - t0) / 1000).toFixed(1)}s`);
  const [clip, range] = (only || '').split(':');
  for (const c of info.clips) {
    if (clip && c.id !== clip && clip !== '*') continue;
    let ks = Array.from({ length: c.n }, (_, i) => i);
    if (range) {
      const [r, step = 1] = range.split('/');
      const [a, b = a] = r.split('-').map(Number);
      ks = ks.filter((k) => k >= a && k <= b && (k - a) % +step === 0);
    }
    const t1 = Date.now();
    let made = 0;
    let tris = 0;
    for (const k of ks) {
      const name = test ? `${setName}-${c.id}-${String(k).padStart(4, '0')}.webp` : `${c.id}/${String(k).padStart(4, '0')}.webp`;
      if (!force && fs.existsSync(path.join(out, name))) continue;
      tris = Math.max(tris, await page.evaluate(([i, q, u]) => window.shoot(i, q, u), [c.id, k, `${post}/${name}`]));
      made++;
      while (jobs.size > 6) await Promise.race(jobs);
    }
    if (made === c.n) { fs.mkdirSync(path.join(here, 'out/tris'), { recursive: true }); fs.writeFileSync(path.join(here, 'out/tris', `${setName}-${c.id}.txt`), String(tris)); }
    console.log(`${setName}/${c.id}: ${made} of ${c.n} frames, ${((Date.now() - t1) / Math.max(1, made)).toFixed(0)} ms each`);
  }
  await Promise.all(jobs);
} catch (e) { console.error(e); code = 1; }
await browser.close();
sink.close();
await vite.close();
process.exit(code);
