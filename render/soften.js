/*
 * Decides where a frame may be soft, so that its bytes go where people look:
 *  - crumbs falling past the camera between two scenes are in motion: blurred as a shutter would
 *  - phones: the ground in the lower part of the picture lies behind the card: out of focus, more so further down.
 *    Only while the card is there: during a change of stage the whole picture is sharp
 */
import sharp from 'sharp';
const ramp = (a, b, x) => { const k = Math.min(1, Math.max(0, (x - a) / (b - a))); return k * k * (3 - 2 * k); };
const masks = new Map();
/** Opaque where the picture stays sharp, fading out between y0 and y1 (shares of the height). */
function mask(w, h, y0, y1) {
  const key = [w, h, y0, y1].join();
  if (!masks.has(key)) masks.set(key, Buffer.from(`<svg width="${w}" height="${h}"><linearGradient id="g" x1="0" y1="0" x2="0" y2="1"><stop offset="${y0}" stop-color="#fff"/><stop offset="${y1}" stop-color="#fff" stop-opacity="0"/></linearGradient><rect width="100%" height="100%" fill="url(#g)"/></svg>`));
  return masks.get(key);
}
// Where the subject ends on phones; clips without an entry stay sharp everywhere
const GROUND = { origin: [0.5, 0.64], pour: [0.5, 0.64], press: [0.52, 0.66], pack: [0.48, 0.62], load: [0.42, 0.56], lift: [0.44, 0.58], road: [0.42, 0.54], port: [0.5, 0.64], sea: [0.42, 0.58] };
/** Busy textures hide compression, smooth surfaces show it: quality added per clip. */
export const BIAS = { hero: -5, origin: -5, road: -3, intro: 4, product: 8, sea: 5, press: 4 };
/** Raw picture of one frame, ready to be compressed. u: place in the clip, 0..1 */
export async function soften(file, set, clip, u) {
  const { w, h } = set;
  const tall = h > w;
  // How much of the view the crumbs fill: the blur comes and goes with them, so nothing jumps out of focus
  const crumbs = clip === 'origin' ? ramp(0.88, 0.95, u) : clip === 'pour' ? 1 - ramp(0.05, 0.15, u) : 0;
  const dive = clip === 'intro' ? ramp(0.68, 0.8, u) : 0; // the mascot rushes at the camera
  const base = tall && clip === 'hero' ? 0.5 : tall && clip === 'origin' ? 0.4 : 0.3;
  const blur = base + crumbs * (tall ? 3 : 1.8) + dive * 1.2;
  const raw = { raw: { width: w, height: h, channels: 3 } };
  let img = await sharp(file).removeAlpha().blur(blur).raw().toBuffer();
  const g = tall && crumbs < 1 && GROUND[clip];
  const card = clip === 'origin' ? 1 : ramp(0.03, 0.12, u) * (1 - ramp(0.84, 0.94, u));
  if (g && card > 0.05) {
    const soft = (s) => sharp(img, raw).blur(Math.max(0.3, s * card)).raw().toBuffer();
    const [a, b] = await Promise.all([soft(3), soft(8)]);
    const top = async (src, y0, y1) => sharp(src, raw).ensureAlpha().composite([{ input: mask(w, h, y0, y1), blend: 'dest-in' }]).png({ compressionLevel: 0 }).toBuffer();
    const mid = g[1] - g[0];
    const under = await sharp(b, raw).composite([{ input: await top(a, g[1], g[1] + mid) }]).removeAlpha().raw().toBuffer();
    img = await sharp(under, raw).composite([{ input: await top(img, g[0], g[1]) }]).removeAlpha().raw().toBuffer();
  }
  return sharp(img, raw);
}
