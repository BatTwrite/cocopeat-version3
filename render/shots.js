/*
 * The whole film as a list of clips, played end to end by scroll. This file is the only place that
 * says how many frames a clip has. `t` maps clip progress (0..1) to scene time; for `world` clips that is
 * the film time of scene/world.js (0 pour, 1 press, 2 pack, 3 load, 4 lift, 5 road, 6 port, 7 sea).
 * The flat part of `t` is the reading pause. `frames` times `dt`: seconds of clock a clip lasts (belts, dust, waves).
 */
const HOLD = [0.34, 0.76];
// Speed at both ends of a stage. The same on both sides of a change, which happens half in one stage and half in the
// next: with 0 the film would brake to a stop there and lurch on
const V = 1.4;
const w = (a, h0, h1, b) => [[0, a], [HOLD[0], h0], [HOLD[1], h1], [1, b]];
export const CLIPS = [
  { id: 'intro', scene: 'mascot', frames: 88, t: [[0, 0], [1, 1]], dt: 1 / 24, auto: true },
  { id: 'hero', scene: 'grove', frames: 60, t: [[0, 0], [0.55, 0.06], [1, 0.22]], ends: [0, 0.6], dt: 0.03 },
  { id: 'origin', scene: 'grove', frames: 60, t: [[0, 0.22], [0.3, 0.5], [0.8, 0.86], [1, 1]], ends: [0.6, 0.5], dt: 0.05 },
  { id: 'pour', scene: 'world', frames: 60, t: w(0, 0.3, 0.6, 1), ends: [0.6, V], dt: 0.029 },
  { id: 'press', scene: 'world', frames: 64, t: [[0, 1], [0.34, 1.52], [0.5, 1.845], [0.8, 1.9], [1, 2]], ends: [V, V], dt: 0.035 },
  { id: 'pack', scene: 'world', frames: 60, t: w(2, 2.425, 2.5, 3), ends: [V, V], dt: 0.028 },
  { id: 'load', scene: 'world', frames: 60, t: w(3, 3.4, 3.56, 4), ends: [V, V], dt: 0.029 },
  { id: 'lift', scene: 'world', frames: 60, t: w(4, 4.68, 4.84, 5), ends: [V, V], dt: 0.027 },
  { id: 'road', scene: 'world', frames: 60, t: w(5, 5.44, 5.56, 6), ends: [V, V], dt: 0.014 },
  { id: 'port', scene: 'world', frames: 60, t: w(6, 6.5, 6.66, 7), ends: [V, V], dt: 0.027 },
  { id: 'sea', scene: 'world', frames: 60, t: [[0, 7], [0.4, 7.45], [0.75, 7.6], [1, 7.95]], ends: [V, 0.8], dt: 0.035 },
  { id: 'product', scene: 'product', frames: 60, t: [[0, 0], [1, 1]], dt: 0.033 },
];
/**
 * from: size it is rendered at. w, h: size of the frames on the site. n: frames of every `world` stage.
 * quality: the full pictures, streamed stage by stage while the film runs. budget: bytes of the light copy of the
 * whole film, which is loaded before it starts, so that no stage is ever empty.
 */
export const SETS = {
  wide: { w: 1600, h: 900, from: { w: 1920, h: 1080 }, n: 80, quality: 84, budget: 20e6 },
  tall: { w: 900, h: 1700, from: { w: 1080, h: 2040 }, n: 64, quality: 80, budget: 8e6 },
};
/** Every stage has 60 to 90 frames, evenly spaced on purpose: left-out frames show as a stutter. */
export const count = (clip, set) => (clip.scene === 'world' ? set.n : clip.id === 'intro' && set === SETS.tall ? 66 : clip.frames);
