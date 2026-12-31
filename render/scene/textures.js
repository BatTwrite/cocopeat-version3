import * as THREE from 'three';
import fontUrl from '@fontsource-variable/plus-jakarta-sans/files/plus-jakarta-sans-latin-wght-normal.woff2?url';
import { paintSheets, tinted } from './paint.js';
import { TUNE } from './tune.js';

/* Sharpness at a slant. Set once per device, see createWorld */
let anisotropy = 8;
export const setAnisotropy = (n) => (anisotropy = n);

const settle = (t, { srgb = true, repeat = null } = {}) => {
  if (srgb) t.colorSpace = THREE.SRGBColorSpace;
  if (repeat) {
    t.wrapS = t.wrapT = THREE.RepeatWrapping;
    t.repeat.set(...repeat);
  }
  t.anisotropy = anisotropy;
  return t;
};
export const tex = (c, o) => settle(new THREE.CanvasTexture(c), o);

const linear = { srgb: false };
const tiled = { srgb: false, repeat: [1, 1] };
const SHEETS = {
  blockMap: {}, blockNormal: linear, blockOrm: linear, wrapMap: {}, wrapNormal: linear, wrapRough: linear, cartonMap: {}, cartonNormal: linear,
  sideMap: {}, sideNormal: linear, doorMap: {}, doorNormal: linear, beltMap: { repeat: [1, 1] }, beltNormal: tiled, stretch: tiled,
};
export const SHEET_COUNT = Object.keys(SHEETS).length;

/**
 * Textures that exist straight away and get their picture when it has been painted. Shaders do not
 * need the picture, so they compile meanwhile. `ready` resolves when every one is on the graphics card.
 */
export function createSheets(renderer, artwork, size, onSheet) {
  const sheets = Object.fromEntries(Object.entries(SHEETS).map(([n, o]) => [n, settle(new THREE.Texture(), o)]));
  const put = (name, image, flipY) => {
    const t = sheets[name];
    t.image = image;
    t.flipY = flipY;
    t.needsUpdate = true;
    renderer.initTexture(t);
    onSheet();
  };
  const here = () => paintSheets(tinted(artwork, TUNE.label.print), size, (n, c) => put(n, c, true));
  const ready = new Promise((ok, no) => {
    if (typeof OffscreenCanvas === 'undefined' || typeof Worker === 'undefined') return setTimeout(() => { try { here(); ok(); } catch (e) { no(e); } });
    let got = 0;
    const w = new Worker(new URL('./paint.worker.js', import.meta.url), { type: 'module' });
    // Some browsers have the pieces but not all of them: then the page paints the sheets itself
    const self = () => {
      w.terminate();
      try { if (!got) { here(); ok(); } else no(new Error('texture worker stopped')); } catch (e) { no(e); }
    };
    w.onerror = self;
    w.onmessage = ({ data }) => {
      if (data.error) return self();
      if (data.done) {
        w.terminate();
        return ok();
      }
      got++;
      put(data.name, data.image, false);
    };
    createImageBitmap(artwork).then((logo) => w.postMessage({ logo, size, label: { ...TUNE.label }, font: new URL(fontUrl, window.location.href).href }, [logo]), self);
    return undefined;
  });
  ready.catch(() => {}); // reported where it is awaited
  return { sheets, ready };
}
