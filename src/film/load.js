/*
 * Fetches the film. Everything is downloaded behind the loader and kept compressed in memory; pictures
 * are decoded a little ahead of where they are needed (player.js).
 */
const base = `${import.meta.env.BASE_URL}film/`;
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
  const bytes = (n) => { got += n; onProgress(Math.max(0, Math.min(1, got / total))); };
  const out = new Array(set.clips.length);
  let next = 0;
  let missing = 0;
  const worker = async () => {
    while (next < set.clips.length) {
      const i = next++;
      const c = set.clips[i];
      try {
        const all = await fetchBlob(`${base}${name}/${c.file}`, bytes);
        if (all.size !== c.bytes) throw new Error(`${c.id}: incomplete`);
        let at = 0;
        out[i] = { id: c.id, count: c.sizes.length, soft: c.soft, frames: c.sizes.map((s) => all.slice(at, (at += s), 'image/webp')) };
      } catch {
        missing++;
        const still = await fetchBlob(`${base}${name}/still-${c.id}.webp`, () => {}, { tries: 2 }).catch(() => null);
        out[i] = { id: c.id, count: c.sizes.length, frames: null, still };
        bytes(c.bytes);
      }
    }
  };
  await Promise.all([worker(), worker(), worker(), worker()]);
  if (missing > set.clips.length / 2) throw new Error('film not available');
  return { name, w: set.w, h: set.h, clips: out };
}
export const stillUrl = (name, id) => `${base}${name}/still-${id}.webp`;
