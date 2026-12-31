import * as THREE from 'three';
import { Kit, softBox, lerp } from './utils.js';

/*
 * What passes close to the lens between two sets. The picture changes behind it (see uWipe in
 * post.js), so there is no visible cut or ghost of the old set. Keyed by stage boundary:
 *   dir  +1 crosses left to right, -1 right to left. It follows the card, which glides the same way
 * Shapes are drawn as if 6 m from the camera, where the frame is 3.8 m high. y = 0 is its middle.
 * They are then brought right up to the lens at the same size on screen, so nothing gets in front.
 */
const H = 5.4;

const SHAPES = {
  // Doorway between the press hall and the packing hall
  2: (k, M) => {
    k.add(softBox(1.5, H, 0.4, 0.03), M.wallHall, [0, 0, 0]);
    for (const s of [-1, 1]) {
      k.add(softBox(0.13, H, 0.5, 0.02), M.column, [s * 0.77, 0, 0]);
      k.box(M.safety, 0.03, H, 0.02, [s * 0.77, 0, 0.255]);
      for (let y = -2.4; y < 2.5; y += 0.4) k.cyl(M.steel, 0.017, 0.02, [s * 0.68, y, 0.21], [Math.PI / 2, 0, 0], 6);
    }
    for (let x = -0.45; x < 0.5; x += 0.3) k.box(M.column, 0.035, H, 0.03, [x, 0, 0.21]);
  },
  // Frame of the packing line's portal
  3: (k, M) => {
    k.add(softBox(1.1, H, 0.5, 0.05), M.paint, [0, 0, 0]);
    for (const s of [-1, 1]) {
      k.box(M.steel, 0.09, H, 0.09, [s * 0.4, 0, 0.29]);
      k.add(softBox(0.12, H, 0.62, 0.02), M.paintDark, [s * 0.6, 0, 0]);
      for (let y = -2.5; y < 2.6; y += 0.34) k.cyl(M.steel, 0.02, 0.025, [s * 0.24, y, 0.26], [Math.PI / 2, 0, 0], 6);
    }
    k.tube(M.rubber, [[0.05, -2.8, 0.3], [0.09, -1, 0.31], [0.02, 1, 0.31], [0.06, 2.8, 0.3]], 0.03);
    for (const y of [-1.4, 0.1, 1.5]) k.add(softBox(0.2, 0.05, 0.06, 0.01), M.dark, [0.05, y, 0.31]);
    k.box(M.hazard, 0.4, 0.16, 0.02, [0, -0.8, 0.262]);
  },
  // One leaf of the container doors
  4: (k, M) => {
    k.add(softBox(1.5, H, 0.08, 0.02), M.container, [0, 0, 0]);
    for (let y = -2.4; y < 2.6; y += 0.42) k.add(softBox(1.32, 0.2, 0.06, 0.025), M.containerDark, [0, y, 0.05]);
    for (const x of [-0.36, 0.34]) {
      k.bar(M.steel, [x, -2.7, 0.14], [x, 2.7, 0.14], 0.028, 14);
      for (const y of [-1.6, -0.2, 1.25]) k.add(softBox(0.13, 0.09, 0.09, 0.01), M.dark, [x, y, 0.12]);
      k.bar(M.steel, [x, -0.45, 0.19], [x + 0.42, -0.49, 0.19], 0.018);
    }
    for (const s of [-1, 1]) k.box(M.rubber, 0.05, H, 0.1, [s * 0.77, 0, 0]);
  },
  // Gate post of the yard
  5: (k, M) => {
    k.add(softBox(1.15, H, 0.7, 0.05), M.wall, [0, 0, 0]);
    k.box(M.hazard, 0.16, H, 0.02, [-0.4, 0, 0.36]);
    k.box(M.hazard, 0.16, H, 0.02, [0.4, 0, 0.36]);
    for (const y of [-1.3, 0.2, 1.7]) {
      k.add(softBox(0.36, 0.1, 0.12, 0.015), M.dark, [0, y, 0.38]);
      k.cyl(M.steel, 0.035, 0.3, [0, y, 0.44], undefined, 14);
    }
  },
  // Leg of a quay crane
  6: (k, M) => {
    k.add(softBox(1.25, H, 1, 0.03), M.crane, [0, 0, 0]);
    k.add(softBox(1.5, 0.1, 1.2, 0.015), M.crane, [0, 0.7, 0]);
    k.add(softBox(1.5, 0.1, 1.2, 0.015), M.crane, [0, 0.83, 0]);
    for (let i = 0; i < 8; i++) k.cyl(M.steel, 0.03, 0.32, [-0.65 + i * 0.186, 0.765, 0.56], undefined, 6);
    for (const x of [-0.2, 0.2]) k.bar(M.dark, [x, -2.7, 0.62], [x, 2.7, 0.62], 0.02);
    for (let y = -2.6; y < 2.7; y += 0.28) k.bar(M.dark, [-0.2, y, 0.62], [0.2, y, 0.62], 0.014);
  },
  // Stanchion and rails of the ship
  7: (k, M) => {
    k.add(softBox(0.95, H, 0.3, 0.06), M.white, [0, 0, 0]);
    k.add(softBox(0.06, H, 0.4, 0.015), M.white, [-0.5, 0, 0]);
    k.add(softBox(0.06, H, 0.4, 0.015), M.white, [0.5, 0, 0]);
    k.add(new THREE.TorusGeometry(0.2, 0.05, 12, 36), M.white, [0, 0.55, 0.16]);
    k.cyl(M.glass, 0.19, 0.03, [0, 0.55, 0.16], [Math.PI / 2, 0, 0], 32);
    for (let i = 0; i < 8; i++) k.cyl(M.steel, 0.018, 0.03, [Math.cos(i * 0.785) * 0.2, 0.55 + Math.sin(i * 0.785) * 0.2, 0.21], [Math.PI / 2, 0, 0], 6);
    for (const y of [-0.75, -1.1, -1.45]) k.bar(M.white, [-2.6, y, 0], [2.6, y, 0], y === -0.75 ? 0.05 : 0.028, 12);
    for (const x of [-2.6, -1.55, 1.55, 2.6]) k.bar(M.white, [x, -2.7, 0], [x, -0.75, 0], 0.04, 12);
  },
};
export const WIPE_DIR = { 2: -1, 3: 1, 4: -1, 5: 1, 6: -1, 7: 1 };

export function createWipes(M, camera) {
  const made = Object.fromEntries(Object.entries(SHAPES).map(([n, fn]) => {
    const k = new Kit();
    fn(k, M);
    const g = k.build({ cast: false, receive: false });
    g.traverse((o) => { o.layers.set(1); o.frustumCulled = false; });
    g.visible = false;
    camera.add(g);
    return [n, g];
  }));
  const all = Object.entries(made).map(([n, g]) => ({ n: +n, g }));
  const v = new THREE.Vector3();
  const out = { at: 0, dir: 1 };
  return {
    /** Moves the shape for this boundary. Returns the screen position (0..1) of its middle. */
    place(edge, mix, aspect) {
      for (let i = 0; i < all.length; i++) all[i].g.visible = mix > 0 && all[i].n === edge;
      if (!mix) return null;
      const g = made[edge];
      const dir = WIPE_DIR[edge];
      // Starts and ends fully outside the picture, the wide ship's rail on a phone too
      const wide = Math.max(0.45, (edge === 7 ? 2.66 : 0.9) / 3.78 / Math.max(aspect, 1.1) + 0.02);
      const at = lerp(-wide, 1 + wide, dir > 0 ? mix : 1 - mix);
      // Same place on screen whatever the lens or picture shift
      v.set(at * 2 - 1, 0, 0.5).applyMatrix4(camera.projectionMatrixInverse);
      const tall = 1 / camera.projectionMatrix.elements[5];
      const DEPTH = Math.max(0.45, camera.near * 1.5);
      const size = (tall * DEPTH * 2) / 3.78;
      g.position.set((v.x / -v.z) * DEPTH, (v.y / -v.z) * DEPTH, -DEPTH);
      g.scale.set(size * Math.min(1, aspect / 1.1), size, size);
      out.at = at;
      out.dir = dir;
      return out;
    },
  };
}
