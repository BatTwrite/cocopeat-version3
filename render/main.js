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
    const w = await createWorld(canvas, { logoUrl, progress: () => {}, alive: () => true, size: { ...size, ss: 2 } });
    return (t, clock) => { w.update(t, clock); w.render(1 / 30); w.finish(); };
  },
  studio: async (size, name) => (await import('./studio/index.js')).createStudio(canvas, { ...size, logoUrl, name }),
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
/** Prepares one group of clips: 'world', or one of the studio scenes. */
window.prepare = async (setName, scene) => {
  set = SETS[setName];
  clipsOf = CLIPS.filter((c) => c.scene === scene);
  draw = scene === 'world' ? await makers.world(set) : await makers.studio(set, scene);
  mix.width = set.w;
  mix.height = set.h;
  curtain = createCurtain(set.w, set.h);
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
  draw(track(c.t)(u), 40 + before + u * c.frames * c.dt, id);
  const [kind, amount] = CURTAIN[id]?.(u) || ['', 0];
  let from = canvas;
  if (amount > 0 && amount < 2) {
    const g = mix.getContext('2d');
    g.imageSmoothingQuality = 'high';
    g.drawImage(canvas, 0, 0, set.w, set.h);
    g.drawImage(curtain(kind, amount), 0, 0);
    from = mix;
  }
  const blob = await new Promise((ok) => from.toBlob(ok, 'image/jpeg', 0.98));
  if (post) await fetch(post, { method: 'POST', body: blob });
  return triangles();
};
window.ready = true;
