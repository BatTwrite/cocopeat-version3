import * as THREE from 'three';
import { FullScreenQuad } from 'three/examples/jsm/postprocessing/Pass.js';
import { TUNE } from '../scene/tune.js';

/*
 * Offline picture maker for the studio scenes. Every frame is the average of `samples` pictures, each
 * with its own point on the lens, on the sun and on the sky dome. That gives soft shadows, occlusion,
 * lens blur and clean edges. The same points are used for every frame, so nothing shimmers in motion.
 */
const halton = (i, b) => { let f = 1, r = 0; for (; i > 0; i = Math.floor(i / b)) { f /= b; r += f * (i % b); } return r; };

export function createAccumulator(renderer, W, H, samples) {
  const one = new THREE.WebGLRenderTarget(W, H, { type: THREE.HalfFloatType });
  const sum = new THREE.WebGLRenderTarget(W, H, { type: THREE.FloatType, depthBuffer: false });
  const vs = 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = vec4(position.xy, 1., 1.); }';
  const add = new FullScreenQuad(new THREE.ShaderMaterial({
    vertexShader: vs, fragmentShader: 'varying vec2 vUv; uniform sampler2D t; uniform float k; void main(){ vec4 c = texture2D(t, vUv); gl_FragColor = vec4(min(c.rgb, vec3(12.)), c.a) * k; }',
    uniforms: { t: { value: one.texture }, k: { value: 1 / samples } }, depthTest: false, depthWrite: false, transparent: true,
    blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneFactor, blendSrcAlpha: THREE.OneFactor, blendDstAlpha: THREE.OneFactor,
  }));
  const P = TUNE.post;
  const final = new FullScreenQuad(new THREE.ShaderMaterial({
    vertexShader: vs, depthTest: false, depthWrite: false,
    uniforms: { t: { value: sum.texture }, bg: { value: new THREE.Vector3(241 / 255, 243 / 255, 224 / 255) } },
    fragmentShader: `varying vec2 vUv; uniform sampler2D t; uniform vec3 bg;
      vec3 film(vec3 x){
        mat3 A = mat3(.59719,.076,.0284, .35458,.90834,.13383, .04823,.01566,.83777), B = mat3(1.60475,-.10208,-.00327, -.53108,1.10813,-.07276, -.07367,-.00605,1.07602);
        vec3 v = A * (x / .6); v = (v * (v + .0245786) - .000090537) / (v * (.983729 * v + .432951) + .238081);
        vec3 c = clamp(B * v, 0., 1.); c = mix(c, c * c * (3. - 2. * c), ${P.contrast.toFixed(3)});
        return clamp(mix(vec3(dot(c, vec3(.2126,.7152,.0722))), c, ${P.saturation.toFixed(3)}), 0., 1.);
      }
      vec3 srgb(vec3 c){ return mix(c * 12.92, 1.055 * pow(c, vec3(1. / 2.4)) - .055, step(.0031308, c)); }
      void main(){ vec4 s = texture2D(t, vUv); float a = clamp(s.a, 0., 1.);
        vec3 c = srgb(film(s.rgb / max(a, 1e-4)));
        gl_FragColor = vec4(c * a + bg * (1. - a), 1.); }`,
  }));
  const pts = Array.from({ length: samples }, (_, i) => [2, 3, 5, 7, 11, 13, 17, 19].map((b) => halton(i + 1, b)));
  const X = new THREE.Vector3(), Y = new THREE.Vector3(), Z = new THREE.Vector3(), eye = new THREE.Vector3(), d = new THREE.Vector3();
  /** o: { camera, look, shift:[x,y] in px, aperture, focus, sun, sunD, sunSize, dome, centre } */
  return function render(scene, o) {
    const { camera, sun, dome } = o;
    const px = H / (2 * Math.tan((camera.fov / 2) * (Math.PI / 180)));
    eye.copy(camera.position);
    camera.lookAt(o.look);
    camera.updateMatrixWorld();
    camera.matrixWorld.extractBasis(X, Y, Z);
    renderer.setRenderTarget(sum);
    renderer.setClearColor(0, 0);
    renderer.clear();
    pts.forEach((p) => {
      const r = Math.sqrt(p[0]) * (o.aperture || 0), a = p[1] * Math.PI * 2;
      const lx = Math.cos(a) * r, ly = Math.sin(a) * r;
      camera.position.copy(eye).addScaledVector(X, lx).addScaledVector(Y, ly);
      const k = px / o.focus;
      camera.setViewOffset(W, H, (o.shift?.[0] || 0) + p[2] - 0.5 - lx * k, (o.shift?.[1] || 0) + p[3] - 0.5 + ly * k, W, H);
      camera.updateMatrixWorld();
      // A point on the sun
      d.set(p[4] - 0.5, p[5] - 0.5, p[6] - 0.5).multiplyScalar(o.sunSize * 2).add(o.sunD).normalize();
      sun.position.copy(o.centre).addScaledVector(d, 40);
      sun.target.position.copy(o.centre);
      // A point on the sky, straight up counted as often as low down
      const y = 0.12 + 0.88 * p[7], b = p[3] * Math.PI * 2 + p[0] * 2, h = Math.sqrt(1 - y * y);
      d.set(Math.cos(b) * h, y, Math.sin(b) * h);
      dome.position.copy(o.centre).addScaledVector(d, 40);
      dome.target.position.copy(o.centre);
      renderer.setRenderTarget(one);
      renderer.setClearColor(0, 0);
      renderer.clear();
      renderer.render(scene, camera);
      renderer.setRenderTarget(sum);
      const auto = renderer.autoClear;
      renderer.autoClear = false;
      add.render(renderer);
      renderer.autoClear = auto;
    });
    camera.position.copy(eye);
    renderer.setRenderTarget(null);
    final.render(renderer);
  };
}
