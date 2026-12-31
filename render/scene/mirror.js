import * as THREE from 'three';
import { FullScreenQuad } from 'three/examples/jsm/postprocessing/Pass.js';

/*
 * One planar mirror, shared by the polished floor, the puddles and the sea. Only one
 * height is live at a time, so a frame never pays for more than one extra pass.
 * Surfaces read MIR through their shader. Layer 1 (particles, decals) is not mirrored.
 */
const black = new THREE.DataTexture(new Uint8Array([0, 0, 0, 255]), 1, 1);
black.needsUpdate = true;
export const MIR = { uMir: { value: black }, uMirM: { value: new THREE.Matrix4() }, uMirK: { value: 0 }, uMirG: { value: 1 } }; // G: 1 mirror lies on the ground, 0 on the sea

/** Phones have no mirror: floor and sea show the sky and the painted surroundings instead. */
export function createMirror(renderer, scale) {
  const rt = new THREE.WebGLRenderTarget(4, 4, {
    type: THREE.HalfFloatType, generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter, magFilter: THREE.LinearFilter,
  });
  // Drawn first into `raw`. A single invalid pixel would spread through every mip level, so they are taken out on the way
  const raw = new THREE.WebGLRenderTarget(4, 4, { type: THREE.HalfFloatType });
  const wash = new FullScreenQuad(new THREE.ShaderMaterial({
    uniforms: { t: { value: raw.texture } }, depthTest: false, depthWrite: false,
    vertexShader: 'void main(){ gl_Position = vec4(position.xy, 1., 1.); }',
    fragmentShader: `uniform sampler2D t; bool ok(vec3 c){ return !any(isnan(c)) && !any(isinf(c)) && all(lessThan(c, vec3(60.))); }
      void main(){ ivec2 p = ivec2(gl_FragCoord.xy); vec3 c = texelFetch(t, p, 0).rgb;
      for (int i = 1; i < 6 && !ok(c); i++) c = texelFetch(t, p + ivec2(i, 0), 0).rgb;
      gl_FragColor = vec4(ok(c) ? max(c, vec3(0.)) : vec3(.5), 1.); }`,
  }));
  const cam = new THREE.PerspectiveCamera();
  const plane = new THREE.Plane();
  const n = new THREE.Vector3(0, 1, 0);
  const fwd = new THREE.Vector3();
  const at = new THREE.Vector3();
  const clip = new THREE.Vector4();
  const q = new THREE.Vector4();
  const bias = new THREE.Matrix4().set(0.5, 0, 0, 0.5, 0, 0.5, 0, 0.5, 0, 0, 0.5, 0.5, 0, 0, 0, 1);
  return {
    resize(w, h) {
      for (const r of [rt, raw]) r.setSize(Math.max(64, Math.round(w * scale)), Math.max(64, Math.round(h * scale)));
    },
    render(scene, camera, y, hide) {
      camera.updateMatrixWorld();
      cam.position.copy(camera.position);
      cam.position.y = 2 * y - cam.position.y;
      camera.getWorldDirection(fwd);
      fwd.y *= -1;
      cam.up.set(0, 1, 0);
      cam.lookAt(at.copy(cam.position).add(fwd));
      cam.updateMatrixWorld();
      cam.projectionMatrix.copy(camera.projectionMatrix);
      // lookAt keeps the picture upright, so undo the vertical flip a real mirror has
      cam.projectionMatrix.elements[9] *= -1;
      MIR.uMirM.value.copy(bias).multiply(cam.projectionMatrix).multiply(cam.matrixWorldInverse);
      // Oblique near plane: nothing below the surface leaks into the reflection
      plane.setFromNormalAndCoplanarPoint(n, at.set(0, y, 0)).applyMatrix4(cam.matrixWorldInverse);
      clip.set(plane.normal.x, plane.normal.y, plane.normal.z, plane.constant);
      const e = cam.projectionMatrix.elements;
      q.set((Math.sign(clip.x) + e[8]) / e[0], (Math.sign(clip.y) + e[9]) / e[5], -1, (1 + e[10]) / e[14]);
      clip.multiplyScalar(2 / clip.dot(q));
      e[2] = clip.x;
      e[6] = clip.y;
      e[10] = clip.z + 1 - 0.001;
      e[14] = clip.w;
      cam.projectionMatrixInverse.copy(cam.projectionMatrix).invert();

      const was = hide.map((o) => o.visible);
      hide.forEach((o) => (o.visible = false));
      MIR.uMir.value = black;
      renderer.setRenderTarget(raw);
      renderer.render(scene, cam);
      renderer.setRenderTarget(rt);
      wash.render(renderer);
      renderer.setRenderTarget(null);
      MIR.uMir.value = rt.texture;
      hide.forEach((o, i) => (o.visible = was[i]));
    },
    dispose: () => rt.dispose(),
  };
}
