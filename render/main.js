import '@fontsource-variable/plus-jakarta-sans';
import '@fontsource-variable/bricolage-grotesque';
import '@fontsource-variable/figtree';
import logoUrl from './assets/logo-light.png';
import { CLIPS, SETS, count } from './shots.js';
import { CURTAIN, createCurtain } from './curtain.js';
import { track } from './scene/curve.js';

const canvas = document.getElementById('c');
const makers = {
  world: async (size) => {
    const { createWorld } = await import('./scene/world.js');
    const w = await createWorld(canvas, { logoUrl, progress: () => {}, alive: () => true, size: { ...size, ss: 1 } });
    const shutter = 0.16; // of the time between two frames, like a film camera
    let next = '';
    return (at, u, step, id, k, before) => {
      // Belts, wheels and scenery add up the time that has passed: run through what comes before when a clip starts here
      if (next !== id + k) before((t, clock) => w.update(t, clock));
      next = id + (k + 1);
      w.expose(at, u, step * shutter, size.samples);
      w.finish();
    };
  },
  studio: async (size, name) => {
    const s = await (await import('./studio/index.js')).createStudio(canvas, { ...size, logoUrl, name });
    return (at, u, step, id) => s(...at(u), id);
  },
};
/** Triangles of everything switched on in the scene, counted once (shadow and mirror passes not included). */
function triangles() {
  let n = 0;
  globalThis.shownScene?.traverseVisible((o) => { if (!o.isMesh) return; const g = o.geometry; const v = Math.min(g.drawRange.count, g.index ? g.index.count : g.attributes.position.count); n += (v / 3) * (o.isInstancedMesh ? o.count : g.isInstancedBufferGeometry ? Math.min(g.instanceCount, 1e7) : 1); });
  return Math.round(n);
}
let draw;
let clipsOf = [];
let set;
let curtain;
const mix = document.createElement('canvas');
/** First or last finished frame of another clip, e.g. 'hero/first'. That clip has to be rendered before. */
const stills = new Map();
async function still(name) {
  if (!stills.has(name)) {
    const [id, end] = name.split('/');
    const k = end === 'first' ? 0 : count(CLIPS.find((c) => c.id === id), set) - 1;
    const file = `/out/${set === SETS.tall ? 'tall' : 'wide'}/${id}/${String(k).padStart(4, '0')}.webp`;
    const r = await fetch(file);
    if (!r.ok || !(r.headers.get('content-type') || '').includes('image')) throw new Error(`render ${id} first: ${file} is missing`);
    stills.set(name, await createImageBitmap(await r.blob()));
  }
  return stills.get(name);
}
/** Prepares one group of clips: 'world', or one of the studio scenes. */
window.prepare = async (setName, scene, samples) => {
  set = SETS[setName];
  const size = { ...set.from, samples };
  clipsOf = CLIPS.filter((c) => c.scene === scene);
  draw = scene === 'world' ? await makers.world(size) : await makers.studio(size, scene);
  mix.width = size.w;
  mix.height = size.h;
  curtain = createCurtain(size.w, size.h);
  const gl = canvas.getContext('webgl2');
  const info = gl.getExtension('WEBGL_debug_renderer_info');
  return { gpu: info ? gl.getParameter(info.UNMASKED_RENDERER_WEBGL) : '?', clips: clipsOf.map((c) => ({ id: c.id, n: count(c, set) })) };
};
/** Draws frame k of a clip and returns it as a high quality JPEG. */
window.shoot = async (id, k, post) => {
  const c = CLIPS.find((q) => q.id === id);
  const n = count(c, set);
  const u = k / (n - 1);
  // The clock runs on across the clips of a scene, so belts and waves never jump at a cut
  let before = 0;
  for (const q of clipsOf) { if (q === c) break; before += q.frames * q.dt; }
  const way = track(c.t, c.ends);
  const at = (v) => [way(v), 40 + before + v * c.frames * c.dt];
  draw(at, u, 1 / (n - 1), id, k, (visit) => {
    let clock = 40;
    for (const q of clipsOf) {
      const go = track(q.t, q.ends);
      const end = q === c ? u : 1;
      for (let i = 0; i <= 60 * end; i++) visit(go(i / 60), clock + (i / 60) * q.frames * q.dt);
      if (q === c) break;
      clock += q.frames * q.dt;
    }
  });
  const [kind, amount, other] = CURTAIN[id]?.(u) || ['', 0];
  let from = canvas;
  if (other) {
    const behind = await still(other);
    const g = mix.getContext('2d');
    g.imageSmoothingQuality = 'high';
    const [inside, outside] = kind === 'iris' ? [behind, canvas] : [canvas, behind]; // of the opening
    g.globalCompositeOperation = 'copy';
    g.drawImage(curtain(kind, amount), 0, 0);
    g.globalCompositeOperation = 'source-in';
    g.drawImage(inside, 0, 0, mix.width, mix.height);
    g.globalCompositeOperation = 'destination-over';
    g.drawImage(outside, 0, 0, mix.width, mix.height);
    g.globalCompositeOperation = 'source-over';
    from = mix;
  } else if (amount > 0 && amount < 2) {
    const g = mix.getContext('2d');
    g.imageSmoothingQuality = 'high';
    g.drawImage(canvas, 0, 0, mix.width, mix.height);
    g.drawImage(curtain(kind, amount), 0, 0);
    from = mix;
  }
  const blob = await new Promise((ok) => from.toBlob(ok, 'image/jpeg', 0.98));
  if (post) await fetch(post, { method: 'POST', body: blob });
  return triangles();
};
window.ready = true;
