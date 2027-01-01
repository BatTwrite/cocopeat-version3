/*
 * Fetches the film. Everything is downloaded behind the loader and kept compressed in memory; pictures
 * are decoded a little ahead of where they are needed (player.js).
 */
const base = `${import.meta.env.BASE_URL}frames/`;
const SLOW = 3; // Mbit/s
const wait = (ms) => new Promise((ok) => setTimeout(ok, ms));
export const setFor = (w, h) => (w / h < 0.95 ? 'tall' : 'wide');

/** Fetch with progress in real bytes. A silent connection is given up after `idle` ms, and tried again. */
async function fetchBlob(url, onBytes, { tries = 3, idle = 20000 } = {}) {
  for (let n = 1; ; n++) {
    let got = 0;
    const stop = new AbortController();
    let timer = setTimeout(() => stop.abort(), idle);
    try {
      const r = await fetch(url, { signal: stop.signal });
      if (!r.ok) throw new Error(`${url}: ${r.status}`);
      if ((r.headers.get('content-type') || '').includes('text/html')) throw new Error(`${url}: not found`);
      const parts = [];
      const reader = r.body.getReader();
      for (;;) {
        const { done, value } = await reader.read();
        if (done) break;
        clearTimeout(timer);
        timer = setTimeout(() => stop.abort(), idle);
        parts.push(value);
        got += value.length;
        onBytes(value.length);
      }
      clearTimeout(timer);
      return new Blob(parts, { type: 'image/webp' });
    } catch (e) {
      clearTimeout(timer);
      onBytes(-got);
      if (n >= tries) throw e;
      await wait(500 * n);
    }
  }
}

export async function loadManifest() {
  for (let n = 1; ; n++) {
    try {
      const r = await fetch(`${base}manifest.json`, { cache: 'no-cache' });
      if (!r.ok) throw new Error(`manifest: ${r.status}`);
      return await r.json();
    } catch (e) {
      if (n >= 3) throw e;
      await wait(500 * n);
    }
  }
}

/**
 * Loads one frame set ('wide' or 'tall'). Resolves to { w, h, clips: [{ id, frames: Blob[], still }] }.
 * A clip that cannot be loaded is replaced by its still picture, which the player moves slowly.
 */
export async function loadSet(manifest, name, onProgress = () => {}) {
  const set = manifest.sets[name];
  const total = set.clips.reduce((n, c) => n + c.bytes, 0);
  let got = 0;
  const out = new Array(set.clips.length);
  const bytes = (n) => { got += n; onProgress(Math.max(0, Math.min(1, got / total)), (set.clips.find((_, i) => !out[i]) || set.clips[set.clips.length - 1]).id); };
  let next = 0;
  let missing = 0;
  const worker = async () => {
    while (next < set.clips.length) {
      const i = next++;
      const c = set.clips[i];
      try {
        const all = await fetchBlob(`${base}${c.file}`, bytes);
        if (all.size !== c.bytes) throw new Error(`${c.id}: incomplete`);
        let at = 0;
        out[i] = { id: c.id, count: c.sizes.length, soft: c.soft, frames: c.sizes.map((s) => all.slice(at, (at += s), 'image/webp')) };
      } catch {
        missing++;
        const still = await fetchBlob(posterUrl(name, c.id), () => {}, { tries: 2 }).catch(() => null);
        out[i] = { id: c.id, count: c.sizes.length, frames: null, still };
        bytes(c.bytes);
      }
    }
  };
  const t0 = performance.now();
  await Promise.all([worker(), worker(), worker(), worker()]);
  // Measured here: what the browser says about the connection (navigator.connection.downlink) is a guess and often far too low
  const speed = (total * 8) / 1000 / Math.max(1, performance.now() - t0);
  if (missing > set.clips.length / 2) throw new Error('film not available');
  return { name, w: set.w, h: set.h, clips: out, speed };
}
/**
 * The full pictures, a whole stage at a time: the one on the screen, then what comes next. Stages far away wait until
 * they come near, so nobody downloads what they never look at. The light copy stays on slow or metered connections.
 *   where(): number of the stage on the screen.   onClip(id, frames): frames is null when a stage is let go of again
 */
export async function loadFull(manifest, name, { speed, where, alive, onClip, ahead, keep }) {
  const net = navigator.connection;
  if (net?.saveData) return; // effectiveType is a guess that says 3g on fast lines too: the measured speed decides
  if (speed < SLOW) return;
  const list = manifest.sets[name].clips.filter((c) => c.full);
  const have = new Set();
  const failed = new Map();
  while (alive()) {
    const at = where();
    const c = [at, ...Array.from({ length: ahead }, (_, k) => at + k + 1), at - 1].map((i) => list[i]).find((q) => q && !have.has(q) && (failed.get(q) || 0) < 2);
    if (!c) { await wait(250); continue; }
    try {
      const all = await fetchBlob(`${base}${c.full.file}`, () => {}, { tries: 1 });
      if (all.size !== c.full.bytes) throw new Error(`${c.id}: incomplete`);
      if (!alive()) return;
      let from = 0;
      onClip(c.id, c.full.sizes.map((s) => all.slice(from, (from += s), 'image/webp')));
      have.add(c);
      for (const q of [...have]) if (Math.abs(list.indexOf(q) - where()) > keep) { have.delete(q); onClip(q.id, null); }
    } catch { failed.set(c, (failed.get(c) || 0) + 1); await wait(1000); /* the film goes on with the light copy */ }
  }
}
const POSTER = { machine: 'press', package: 'pack', container: 'load', export: 'port', ship: 'sea' };
const posterUrl = (name, clip) => stillUrl(name, clip, POSTER[clip] || clip);
/** One picture for every card: for reduced motion, and for a clip that cannot be loaded. */
export const stillUrl = (name, clip, card) => `${base}${clip}/poster-${card}-${name}.webp`;
