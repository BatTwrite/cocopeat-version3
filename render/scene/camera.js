import * as THREE from 'three';
import { clamp01, lerp } from './utils.js';

/*
 * Camera script. One shot per stage and one move per shot; stages 1 and 2 share a shot because
 * they share a set. Shots change behind whatever passes the lens (wipes.js), so no move has to
 * end where the next one starts. A stage usually has four keys: start, two equal ones for the
 * reading pause (the camera stands dead still between them), and where it is when it leaves.
 *   on    what the shot travels with: the world, the truck or the ship
 *   near  near plane, metres. As far out as the shot allows: that is what keeps thin layers apart in the distance
 *   sh    half-size of the shadow area. One value per shot, or the shadow edges would crawl
 * Keys:
 *   t     film time: whole numbers are stage starts (0 pour … 7 sea, 8+ quote form)
 *   at    point looked at;  from: camera position relative to it
 *   p     portrait changes to any of these values
 *   s     subject side: +1 right (card left), -1 left (card right), 0 centred
 *   z     dolly zoom: degrees added to the lens angle. Distance follows, so the subject keeps its size
 *   fp, a point in focus and how soft the rest is (0 = everything sharp). Computers only
 *   d     fog density
 */
const same = (key, t, more) => ({ ...key, t, ...more });
const pour = { t: 0.3, at: [-2.15, 3.15, 0], from: [2.6, -0.55, 7.6], s: 1, d: 0.006 };
const press = { t: 1.74, at: [4.2, 1.4, 0], from: [1.35, 0.45, 3.7], s: -1, d: 0.006, fp: [4.2, 1.35, 0.35], a: 1 };
const pack = { t: 2.46, at: [11.75, 1.2, 0], from: [0.9, 0.85, -3.7], s: 1, d: 0.006, fp: [12, 1.2, -0.35], a: 0.7 };
const load = { t: 3.44, at: [18.4, 1.75, 0], from: [-14, 0.25, 12.4], s: -1, d: 0.004 };
const lift = { t: 4.74, at: [24.3, 2.3, -4], from: [-10, 10, 22], s: 1, d: 0.0032 };
const road = { at: [2.3, 2.1, 0], from: [13.5, 0.7, 20.5], s: -1, d: 0.0045 };
const port = { t: 6.56, at: [276.4, 10, -8], from: [-33, 9, 51], s: 1, d: 0.002 };
const sea = { t: 7.5, at: [-5, 9, 0], from: [-114, 29, 147], s: -1, d: 0.0013 };

export const SHOTS = [
  { on: 'world', near: 0.3, sh: 11, keys: [
    // 1 Pour: PUSH IN from the wide hall to the hopper, from slightly below
    { t: 0, at: [-2.3, 2.95, 0], from: [5.2, -0.9, 13], s: 1, d: 0.006 },
    pour,
    same(pour, 0.74), // waits for the card to go before it leaves the hopper
    // 2 Press: TRUCK along the shut machine, control panel to outlet. RACK FOCUS to the block
    { t: 1.1, at: [2.2, 1.75, 0], from: [0.7, 0.3, 4.6], s: -1, d: 0.006, fp: [3, 2, 0.6], a: 0 },
    { t: 1.45, at: [3.1, 1.6, 0], from: [1.1, 0.4, 4.45], s: -1, d: 0.006, fp: [3, 2, 0.6], a: 0.6 },
    press,
    same(press, 1.93),
    same(press, 2.1, { at: [4.9, 1.38, 0] }),
  ] },
  { on: 'world', near: 0.3, sh: 7, keys: [
    // 3 Pack: RACK FOCUS from the film roll in front to the labelled block, with a gentle push in
    same(pack, 1.9, { from: [1.3, 1.1, -5.1], fp: [11.9, 1.45, -2.45] }),
    same(pack, 2.16, { from: [1.2, 1.04, -4.75], fp: [11.9, 1.45, -2.45] }),
    pack,
    same(pack, 2.49),
    same(pack, 3.1, { from: [0.75, 0.75, -3.2] }),
  ] },
  { on: 'world', near: 0.3, sh: 16, keys: [
    // 4 Load: PULL OUT from forklift and pallet to the whole yard, at eye level
    { t: 2.96, at: [14.6, 1.3, 0], from: [-4.6, 0.5, 5.2], s: -1, d: 0.005 },
    load,
    same(load, 3.52),
    same(load, 4.1, { from: [-16, 0.25, 14.2] }),
  ] },
  { on: 'world', near: 0.3, sh: 20, keys: [
    // 5 Lift: CRANE UP from the trailer wheels to a view over the yard
    { t: 4, at: [23.6, 4.2, -3], from: [-9.5, -3.6, 21.5], s: 1, d: 0.0032 },
    lift,
    same(lift, 4.84),
    same(lift, 5.1, { from: [-10, 12, 22.5] }),
  ] },
  { on: 'truck', near: 0.5, sh: 26, keys: [
    // 6 Road: TRUCK. The camera drives beside the lorry, so only the scenery moves
    same(road, 4.9),
    same(road, 6.1),
  ] },
  { on: 'world', near: 0.5, sh: 56, keys: [
    // 7 Port: DOLLY ZOOM, the only one. Back and in, 8 degrees: the ship grows behind the crane
    same(port, 6.08, { z: 8 }),
    port,
    same(port, 7.1),
  ] },
  { on: 'ship', near: 1, sh: 90, keys: [
    // 8 Sea: CRANE UP + PULL OUT from the containers to the air, then still for the quote form
    { t: 6.98, at: [28, 9, 0], from: [-26, 3, 36], s: -1, d: 0.0013 },
    sea,
    same(sea, 7.6),
    same(sea, 8.5, { from: [-122, 37, 157], s: -0.4 }),
  ] },
];
/** Which shot films which set (see SETS in world.js). */
export const SHOT_OF = [0, 0, 1, 2, 3, 4, 5, 6];

const rad = Math.PI / 180;
const N = 12; // numbers per key: t, target 3, offset 3, side, zoom, fog, focus distance, softness
const v = new THREE.Vector3();
const f = new THREE.Vector3();

export const createPose = () => ({ pos: new THREE.Vector3(), look: new THREE.Vector3(), fov: 35, near: 0.1, s: 0, sh: 10, d: 0, fd: 5, a: 0, shot: -1 });

export function createCamera() {
  let fov = 35;
  let table = [];

  /** Works the keys out for a screen size. Nothing is calculated from the script while playing. */
  function fit(aspect) {
    const portrait = aspect < 0.95;
    fov = portrait ? 48 : aspect < 1.35 ? 41 : 35;
    // The script is framed for 16:9, where the subject has half the width and all the height.
    // Elsewhere, stand back until the part left free by the card shows as much
    const tan = Math.tan((fov / 2) * rad);
    const back = Math.max(1, 0.28 / (tan * aspect * (portrait ? 1 : 0.5)), portrait ? 0.29 / (tan * 0.5) : 0);
    table = SHOTS.map(({ keys }) => {
      const out = new Float32Array(keys.length * N);
      keys.forEach((key, i) => {
        const q = portrait ? { ...key, ...key.p } : key;
        v.set(...q.from).multiplyScalar(back);
        let fd = v.length();
        if (q.fp) {
          f.copy(v).negate().normalize(); // the way the camera looks
          fd = (q.fp[0] - q.at[0] - v.x) * f.x + (q.fp[1] - q.at[1] - v.y) * f.y + (q.fp[2] - q.at[2] - v.z) * f.z;
        }
        out.set([q.t, ...q.at, v.x, v.y, v.z, portrait ? 0 : q.s, q.z ?? 0, q.d / (portrait ? 1.2 : 1), fd, q.a ?? 0], i * N);
      });
      return out;
    });
  }

  /** Writes the camera for a shot at film time t into `out`. No memory is allocated here. */
  function sample(shot, t, base, out) {
    const T = table[shot];
    const last = T.length / N - 1;
    let i = 0;
    while (i < last - 1 && t > T[(i + 1) * N]) i++;
    const a = i * N;
    const b = a + N;
    const k = clamp01((t - T[a]) / (T[b] - T[a]));
    const e = k * k * (3 - 2 * k);
    const zoom = lerp(T[a + 8], T[b + 8], e);
    // Dolly zoom: the picture is as wide at the subject whatever the lens
    const far = zoom ? Math.tan((fov / 2) * rad) / Math.tan(((fov + zoom) / 2) * rad) : 1;
    out.look.set(lerp(T[a + 1], T[b + 1], e), lerp(T[a + 2], T[b + 2], e), lerp(T[a + 3], T[b + 3], e)).add(base);
    out.pos.set(lerp(T[a + 4], T[b + 4], e), lerp(T[a + 5], T[b + 5], e), lerp(T[a + 6], T[b + 6], e)).multiplyScalar(far).add(out.look);
    out.pos.y = Math.max(out.pos.y, 0.45);
    out.fov = fov + zoom;
    out.near = SHOTS[shot].near;
    out.s = lerp(T[a + 7], T[b + 7], e);
    out.sh = SHOTS[shot].sh;
    out.d = lerp(T[a + 9], T[b + 9], e);
    out.fd = lerp(T[a + 10], T[b + 10], e);
    out.a = lerp(T[a + 11], T[b + 11], e);
    out.shot = shot;
    return out;
  }
  return { fit, sample };
}
