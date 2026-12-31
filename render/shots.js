/*
 * The whole film as a list of clips, played end to end by scroll. This file is the only place that
 * says how many frames a clip has. `t` maps clip progress (0..1) to scene time; for `world` clips that is
 * the film time of scene/world.js (0 pour, 1 press, 2 pack, 3 load, 4 lift, 5 road, 6 port, 7 sea).
 * The flat part of `t` is the reading pause. `dt`: seconds of clock per frame (belts, dust, waves).
 */
const HOLD = [0.34, 0.76];
const w = (a, h0, h1, b) => [[0, a], [HOLD[0], h0], [HOLD[1], h1], [1, b]];
export const CLIPS = [
  { id: 'intro', scene: 'mascot', frames: 88, t: [[0, 0], [1, 1]], dt: 1 / 24, auto: true },
  { id: 'hero', scene: 'grove', frames: 60, t: [[0, 0], [0.55, 0.06], [1, 0.22]], dt: 0.03 },
  { id: 'origin', scene: 'grove', frames: 60, t: [[0, 0.22], [0.3, 0.5], [0.8, 0.86], [1, 1]], dt: 0.05 },
  { id: 'pour', scene: 'world', frames: 60, t: w(0, 0.3, 0.6, 1), dt: 0.029 },
  { id: 'press', scene: 'world', frames: 64, t: [[0, 1], [0.34, 1.52], [0.5, 1.845], [0.8, 1.932], [1, 2]], dt: 0.035 },
  { id: 'pack', scene: 'world', frames: 60, t: w(2, 2.425, 2.5, 3), dt: 0.028 },
  { id: 'load', scene: 'world', frames: 60, t: w(3, 3.4, 3.56, 4), dt: 0.029 },
  { id: 'lift', scene: 'world', frames: 60, t: w(4, 4.68, 4.84, 5), dt: 0.027 },
  { id: 'road', scene: 'world', frames: 60, t: w(5, 5.44, 5.56, 6), dt: 0.014 },
  { id: 'port', scene: 'world', frames: 60, t: w(6, 6.5, 6.66, 7), dt: 0.027 },
  { id: 'sea', scene: 'world', frames: 60, t: [[0, 7], [0.4, 7.45], [0.75, 7.6], [1, 7.95]], dt: 0.035 },
  { id: 'product', scene: 'product', frames: 60, t: [[0, 0], [1, 1]], dt: 0.033 },
];
/** Frame sizes, and the most a visitor may have to download for the whole film, in bytes. */
export const SETS = {
  wide: { w: 1280, h: 720, budget: 20e6 },
  tall: { w: 720, h: 1360, budget: 8e6 },
};
/** Computers get 60 to 90 frames for every clip. 8 MB is not enough for that on phones: clips that move little get fewer. */
const PHONE = { intro: 66, press: 60, load: 36, lift: 36, road: 45, port: 36, sea: 36, product: 30 };
export const count = (clip, set) => (set === SETS.tall && PHONE[clip.id]) || clip.frames;
