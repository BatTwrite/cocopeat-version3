/*
 * Turns the supplied clips into the frames of the site.   node scripts/frames.mjs [stage ...]
 * With names of stages (machine, package, ...) only those are made again.
 * Needs ffmpeg: on the PATH, or its full path in the variable FFMPEG. Nothing is installed and no clip is changed.
 *
 *   public/frames/<stage>/<set>.<hash>.bin        all frames of a stage as WebP, one after the other: the light copy, loaded first
 *   public/frames/<stage>/<set>.full.<hash>.bin   the same frames at 1600 px (wide) or 900 px (tall)
 *   public/frames/<stage>/poster-<card>-<set>.webp
 *   public/frames/manifest.json                   where each frame starts
 *
 * The sparkle in the corner of the clips lies at x 1136-1184, y 576-624 of 1280x720: higher than the lowest 8 %. So the
 * picture is cut to its left 1132 x 637 pixels, which leaves out both and keeps 16:9.
 */
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import crypto from 'node:crypto';
import { spawn } from 'node:child_process';
import sharp from 'sharp';

const FFMPEG = process.env.FFMPEG || 'ffmpeg';
const OUT = 'public/frames';
const only = process.argv.slice(2);
const KEEP = 90; // the last 90 pictures of every clip, none left out between them: a gap would show as a stutter
const CUT = { w: 1132, h: 637 };
/*
 * top: first row that is kept. x: left edge of the upright picture at points of the clip, in source pixels.
 * lift: how far the upright picture is pushed up, in pixels of the frame, so that the card does not cover the subject.
 * flop: mirrored, so that the block comes out on the side without the card. posters: card -> place in the clip
 */
const STAGES = [
  // No card lies over the start, so its upright picture fills the whole frame
  { id: 'hero', names: ['00-hero', 'hero'], top: 25, tall: 1700, x: [[0, 600], [1, 600]], posters: { hero: 0 } },
  { id: 'machine', names: ['01-machine', 'machine'], top: 20, flop: true, x: [[0, 400], [0.18, 400], [0.3, 470], [1, 560]], lift: [[0, 0], [0.17, 0], [0.32, 180], [1, 180]], posters: { press: 0.8 } },
  { id: 'package', names: ['02-package', 'package'], top: 25, x: [[0, 500], [1, 470]], posters: { pack: 0.62 } },
  { id: 'container', names: ['03-container', 'container'], top: 12, x: [[0, 330], [1, 260]], posters: { load: 0.3 } },
  { id: 'export', names: ['04-export', 'export'], top: 0, x: [[0, 570], [1, 570]], posters: { port: 0.75 } },
  { id: 'ship', names: ['05-ship', 'ship'], top: 25, x: [[0, 250], [1, 250]], posters: { sea: 0.5 } },
  // Behind the product passport: the finished pack, the last 60 pictures of the packing clip
  { id: 'product', names: ['02-package', 'package'], keep: 60, top: 25, x: [[0, 480], [1, 470]], posters: { product: 0.9 } },
];
const SETS = {
  wide: { w: 1600, h: 900, light: [1120, 630], q: 72, lightQ: 46 },
  tall: { w: 900, h: 1700, light: [720, 1360], q: 68, lightQ: 42 },
};
const PIC = 1100; // height of the picture itself in an upright frame; below it the cream of the page, for the card
const FADE = 210;
const mask = (h) => Buffer.from(`<svg width="900" height="${h}"><defs><linearGradient id="g" x1="0" y1="0" x2="0" y2="1"><stop offset="${1 - FADE / h}" stop-color="#fff"/><stop offset="${1 - FADE / h / 2}" stop-color="#fff" stop-opacity=".55"/><stop offset="1" stop-color="#fff" stop-opacity="0"/></linearGradient></defs><rect width="900" height="${h}" fill="url(#g)"/></svg>`);

sharp.concurrency(1);
const LANES = Math.max(2, Math.min(10, os.cpus().length - 2));
async function each(list, fn) {
  const res = new Array(list.length); let i = 0;
  await Promise.all(Array.from({ length: LANES }, async () => { while (i < list.length) { const k = i++; res[k] = await fn(list[k], k); } }));
  return res;
}
const along = (pts, p) => { let k = 0; while (k < pts.length - 2 && p > pts[k + 1][0]) k++; const [a, b] = [pts[k], pts[k + 1]]; return a[1] + (b[1] - a[1]) * Math.min(1, Math.max(0, (p - a[0]) / (b[0] - a[0]))); };

async function picture(file, s, set, p) {
  if (set === 'wide') {
    const img = sharp(file).extract({ left: 0, top: s.top, width: CUT.w, height: CUT.h });
    return (s.flop ? img.flop() : img).resize(1600, 900, { kernel: 'lanczos3', fit: 'fill' }).sharpen({ sigma: 0.8, m1: 0.3, m2: 1.2 }).removeAlpha().raw().toBuffer();
  }
  const H = s.tall || PIC;
  const w = Math.round((CUT.h * 900) / H);
  // Cut out of an enlarged picture, so that the window moves in thirds of a pixel and not in jumps
  const big = 900 / w;
  const row = sharp(file).extract({ left: 0, top: s.top, width: CUT.w, height: CUT.h }).resize(Math.round(CUT.w * big), H, { kernel: 'lanczos3', fit: 'fill' });
  const left = Math.round(Math.min(CUT.w * big - 900, along(s.x, p) * big));
  const up = Math.round(s.lift ? along(s.lift, p) : 0);
  const h = H - up;
  const box = { left, top: up, width: 900, height: h };
  let fg = await row.removeAlpha().png({ compressionLevel: 1 }).toBuffer();
  fg = await (s.flop ? sharp(fg).extract(box).flop() : sharp(fg).extract(box)).sharpen({ sigma: 0.9, m1: 0.3, m2: 1.2 }).png({ compressionLevel: 1 }).toBuffer();
  if (h >= 1700) return sharp(fg).removeAlpha().raw().toBuffer();
  const top = await sharp(fg).ensureAlpha().composite([{ input: mask(h), blend: 'dest-in' }]).png({ compressionLevel: 1 }).toBuffer();
  return sharp({ create: { width: 900, height: 1700, channels: 3, background: '#F1F3E0' } }).composite([{ input: top, left: 0, top: 0 }]).removeAlpha().raw().toBuffer();
}

/** How much the busiest spot changes between two frames: pairs below 10 can be blended without a double picture. */
function change(a, b) {
  let most = 0;
  for (let y = 0; y < 8; y++) for (let x = 0; x < 8; x++) {
    let n = 0;
    for (let v = 0; v < 12; v++) for (let u = 0; u < 12; u++) { const k = (y * 12 + v) * 96 + x * 12 + u; n += Math.abs(a[k] - b[k]); }
    most = Math.max(most, n / 144);
  }
  return most;
}
const blended = (px) => { const d = px.slice(1).map((p, i) => change(px[i], p)); return d.map((_, i) => { const near = d.slice(Math.max(0, i - 4), i + 5).sort((a, b) => a - b); return near[near.length >> 1] < 10 ? 1 : 0; }).join(''); };

const write = (stage, name, list) => {
  const bin = Buffer.concat(list);
  const file = `${stage}/${name}.${crypto.createHash('sha1').update(bin).digest('hex').slice(0, 8)}.bin`;
  fs.writeFileSync(`${OUT}/${file}`, bin);
  return { file, bytes: bin.length, sizes: list.map((b) => b.length) };
};
const run = (args) => new Promise((ok, no) => { const p = spawn(FFMPEG, args, { stdio: ['ignore', 'inherit', 'inherit'] }); p.on('error', no); p.on('exit', (c) => (c ? no(new Error(`ffmpeg: ${c}`)) : ok())); });

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'gaia-frames-'));
try {
  const made = { wide: {}, tall: {} };
  const source = (s) => s.names.flatMap((n) => [`public/clips/${n}.mp4`, `public/clip/${n}.mp4`]).find((f) => fs.existsSync(f));
  const DO = STAGES.filter((s) => !only.length || only.includes(s.id));
  const before = only.length ? JSON.parse(fs.readFileSync(`${OUT}/manifest.json`, 'utf8')).sets : null;
  for (const s of DO) if (!source(s)) throw new Error(`No clip for ${s.id}`);
  await Promise.all(DO.map((s) => { fs.mkdirSync(`${tmp}/${s.id}`); return run(['-v', 'error', '-i', source(s), '-an', '-vsync', '0', `${tmp}/${s.id}/%04d.png`]); }));
  for (const d of only.length ? DO.map((s) => `${OUT}/${s.id}`) : [OUT]) fs.rmSync(d, { recursive: true, force: true }); // made by this script only
  for (const s of STAGES) fs.mkdirSync(`${OUT}/${s.id}`, { recursive: true });

  const jobs = [];
  for (const s of DO) {
    const files = fs.readdirSync(`${tmp}/${s.id}`).sort().slice(-(s.keep || KEEP));
    if (files.length < 60) throw new Error(`${s.id}: only ${files.length} pictures`);
    for (const set of Object.keys(SETS)) { made[set][s.id] = { full: [], light: [], tiny: [] }; files.forEach((f, k) => jobs.push({ s, set, k, n: files.length, file: `${tmp}/${s.id}/${f}` })); }
  }
  await each(jobs, async ({ s, set, k, n, file }) => {
    const S = SETS[set]; const m = made[set][s.id]; const p = k / (n - 1);
    const raw = { raw: { width: S.w, height: S.h, channels: 3 } };
    const px = await picture(file, s, set, p);
    m.full[k] = await sharp(px, raw).webp({ quality: S.q, effort: 4, smartSubsample: true }).toBuffer();
    m.light[k] = await sharp(px, raw).resize(...S.light, { fit: 'fill' }).webp({ quality: S.lightQ, effort: 4, smartSubsample: true }).toBuffer();
    m.tiny[k] = await sharp(px, raw).greyscale().resize(96, 96, { fit: 'fill' }).blur(1).raw().toBuffer();
    for (const [card, at] of Object.entries(s.posters)) if (k === Math.round(at * (n - 1))) await sharp(px, raw).webp({ quality: 82, effort: 6 }).toFile(`${OUT}/${s.id}/poster-${card}-${set}.webp`);
  });

  const sets = {};
  for (const [set, S] of Object.entries(SETS)) {
    const clips = [];
    const same = (id) => clips.push(before[set].clips.find((c) => c.id === id));
    for (const s of STAGES) { const m = made[set][s.id]; if (!m) { same(s.id); continue; } clips.push({ id: s.id, ...write(s.id, set, m.light), soft: blended(m.tiny), full: write(s.id, `${set}.full`, m.full) }); }
    sets[set] = { w: S.w, h: S.h, clips };
    console.log(`\n${set} ${S.w}x${S.h}\nstage      frames  loader MB  full MB  blended`);
    const mb = (n) => (n / 1e6).toFixed(2).padStart(9);
    for (const c of clips) console.log(`${c.id.padEnd(10)} ${String(c.sizes.length).padStart(6)} ${mb(c.bytes)} ${mb(c.full.bytes)}  ${c.soft.split('1').length - 1}/${c.soft.length}`);
    console.log(`${'total'.padEnd(10)} ${String(clips.reduce((n, c) => n + c.sizes.length, 0)).padStart(6)} ${mb(clips.reduce((n, c) => n + c.bytes, 0))} ${mb(clips.reduce((n, c) => n + c.full.bytes, 0))}`);
  }
  fs.writeFileSync(`${OUT}/manifest.json`, JSON.stringify({ sets }));
} finally { fs.rmSync(tmp, { recursive: true, force: true }); }
