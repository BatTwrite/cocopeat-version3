import * as THREE from 'three';
import { FullScreenQuad } from 'three/examples/jsm/postprocessing/Pass.js';
import { TUNE } from './tune.js';

const vs = 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = vec4(position.xy, 1., 1.); }';
const pass = (fragmentShader, uniforms, extra) =>
  new FullScreenQuad(new THREE.ShaderMaterial({ vertexShader: vs, fragmentShader, uniforms, depthTest: false, depthWrite: false, ...extra }));
const col = (c) => new THREE.Color(c);

/*
 * scene (HDR, MSAA) -> contact AO -> bloom -> lens blur (rack focus) -> motion blur + ACES + grade + vignette.
 * Computers only. Slower ones switch parts off (see `level` in world.js); phones draw straight to the screen.
 */
/**
 * Scene-linear colour that ends up on screen as exactly `hex` after exposure, ACES and the
 * grade. Used for sky, fog and water.
 */
export function onScreen(hex) {
  const T = TUNE.post;
  const want = col(hex).toArray();
  const A = [[0.59719, 0.35458, 0.04823], [0.076, 0.90834, 0.01566], [0.0284, 0.13383, 0.83777]];
  const B = [[1.60475, -0.53108, -0.07367], [-0.10208, 1.10813, -0.00605], [-0.00327, -0.07276, 1.07602]];
  const mul = (m, v) => m.map((r) => r[0] * v[0] + r[1] * v[1] + r[2] * v[2]);
  const film = (x) => {
    const v = mul(A, x.map((q) => (q * T.exposure) / 0.6)).map((q) => (q * (q + 0.0245786) - 0.000090537) / (q * (0.983729 * q + 0.432951) + 0.238081));
    let c = mul(B, v).map((q) => Math.min(1, Math.max(0, q)));
    c = c.map((q) => q + (q * q * (3 - 2 * q) - q) * T.contrast);
    const L = 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2];
    return c.map((q) => Math.max(0, L + (q - L) * T.saturation));
  };
  let x = [...want];
  for (let n = 0; n < 60; n++) {
    const y = film(x);
    x = x.map((q, i) => Math.min(4, q * Math.pow(want[i] / Math.max(1e-4, y[i]), 0.8)));
  }
  return new THREE.Color(...x);
}

export function createPost(renderer) {
  const P = TUNE.post;
  const half = { type: THREE.HalfFloatType, depthBuffer: false };
  const main = new THREE.WebGLRenderTarget(4, 4, { type: THREE.HalfFloatType, samples: 4 });
  main.depthTexture = new THREE.DepthTexture(4, 4, THREE.UnsignedIntType);
  // Second picture for the change-over between two sets
  const alt = main.clone();
  alt.depthTexture = new THREE.DepthTexture(4, 4, THREE.UnsignedIntType);
  const aoRT = new THREE.WebGLRenderTarget(4, 4, half);
  const b1 = new THREE.WebGLRenderTarget(4, 4, half);
  const b1t = b1.clone();
  const b2 = b1.clone();
  const b2t = b1.clone();

  const df = new THREE.WebGLRenderTarget(4, 4, half);

  const inv = { value: new THREE.Matrix4() };
  const ao = pass(
    `varying vec2 vUv; uniform sampler2D tD; uniform mat4 uInv, uProj; uniform float uR, uFar;
    vec3 vp(vec2 u){ vec4 p = uInv * vec4(vec3(u, texture2D(tD, u).x) * 2. - 1., 1.); return p.xyz / p.w; }
    void main(){
      vec3 p = vp(vUv);
      if (-p.z > uFar) { gl_FragColor = vec4(1., p.z, 0., 1.); return; }
      vec3 n = normalize(cross(dFdx(p), dFdy(p)));
      float R = uR * -p.z;
      vec2 c = mod(floor(gl_FragCoord.xy), 4.);
      float a0 = (c.x + c.y * 4.) * .3927, s = 0.;
      vec2 k = vec2(uProj[0][0], uProj[1][1]) * R / -p.z * .5;
      for (int i = 0; i < 9; i++) {
        float r = (float(i) + .5 + mod(c.x * 3. + c.y, 4.) * .2) / 9.4, a = a0 + float(i) * 2.4;
        vec3 d = vp(vUv + vec2(cos(a), sin(a)) * k * r) - p;
        float l = length(d);
        s += max(0., dot(n, d) / (l + .0001) - .12) * smoothstep(R * 1.6, R * .3, l);
      }
      gl_FragColor = vec4(clamp(1. - s * .26, 0., 1.), p.z, 0., 1.);
    }`,
    { tD: { value: main.depthTexture }, uInv: { value: new THREE.Matrix4() }, uProj: { value: new THREE.Matrix4() }, uR: { value: P.aoRadius }, uFar: { value: 200 } }
  );
  const bright = pass(
    `varying vec2 vUv; uniform sampler2D t, t2; uniform vec2 px, uWipe; uniform float th, uMix;
    vec3 g(vec2 o){ vec3 c = texture2D(t, vUv + o * px).rgb; if (uMix > 0.) c = mix(c, texture2D(t2, vUv + o * px).rgb, smoothstep(-.04, .04, uWipe.y * (uWipe.x - vUv.x))); c = clamp(c, 0., 12.); float l = max(c.r, max(c.g, c.b)); return c * smoothstep(th, th * 1.6, l); }
    void main(){ gl_FragColor = vec4((g(vec2(-1.,-1.)) + g(vec2(1.,-1.)) + g(vec2(-1.,1.)) + g(vec2(1.,1.))) * .25, 1.); }`,
    { t: { value: main.texture }, t2: { value: alt.texture }, uMix: { value: 0 }, uWipe: { value: new THREE.Vector2() }, px: { value: new THREE.Vector2() }, th: { value: P.bloomThreshold } }
  );
  const blur = pass(
    `varying vec2 vUv; uniform sampler2D t; uniform vec2 d;
    void main(){ gl_FragColor = texture2D(t, vUv) * .227 + (texture2D(t, vUv + d * 1.385) + texture2D(t, vUv - d * 1.385)) * .316 + (texture2D(t, vUv + d * 3.231) + texture2D(t, vUv - d * 3.231)) * .0703; }`,
    { t: { value: null }, d: { value: new THREE.Vector2() } }
  );
  // Lens blur, half size. Each sample only spreads as far as it is out of focus itself, and nothing
  // behind the subject may bleed over it. Alpha is how blurred the pixel ends up
  const lensPass = pass(
    `varying vec2 vUv; uniform sampler2D t, tD; uniform vec2 uPx; uniform float uNear, uFar, uFocus, uSoft, uMax;
    float dep(vec2 p){ float z = texture2D(tD, p).x; return uNear * uFar / (uFar - z * (uFar - uNear)); }
    float size(float d){ return min(1., abs(d - uFocus) / d * uSoft) * uMax; }
    void main(){
      float d0 = dep(vUv), s0 = size(d0), n = 1., soft = s0;
      vec3 c = min(texture2D(t, vUv).rgb, 8.);
      float a = fract(sin(dot(gl_FragCoord.xy, vec2(12.9898, 78.233))) * 43758.5453) * 6.283;
      for (int i = 1; i < 25; i++) {
        float r = sqrt(float(i) / 24.) * uMax; a += 2.39996;
        vec2 p = vUv + vec2(cos(a), sin(a)) * r * uPx;
        float d = dep(p), s = size(d);
        if (d > d0) s = min(s, s0 * 2.);
        float m = smoothstep(r - 1., r + 1., s);
        c += mix(c / n, min(texture2D(t, p).rgb, 8.), m); soft += mix(soft / n, s, m); n += 1.;
      }
      gl_FragColor = vec4(c / n, soft / n);
    }`,
    { t: { value: main.texture }, tD: { value: main.depthTexture }, uPx: { value: new THREE.Vector2() }, uNear: { value: 0.1 }, uFar: { value: 1000 }, uFocus: { value: 5 }, uSoft: { value: 0 }, uMax: { value: 8 } }
  );
  const u = {
    uDof: { value: 0 }, tF: { value: df.texture },
    t: { value: main.texture }, t2: { value: alt.texture }, uMix: { value: 0 }, uWipe: { value: new THREE.Vector2() }, uLead: { value: 0 }, uRoad: { value: 0 }, tD: { value: main.depthTexture }, tA: { value: aoRT.texture }, tB1: { value: b1.texture }, tB2: { value: b2.texture },
    uInvVP: inv, uPrev: { value: new THREE.Matrix4() }, uSub: { value: new THREE.Vector4() }, uSubD: { value: new THREE.Vector3() }, uFloor: { value: 0 },
    uBlur: { value: 0 }, uFrom: { value: P.blurFrom }, uAO: { value: P.ao }, uInvP: { value: new THREE.Matrix4() }, uAoPx: { value: new THREE.Vector2() },
    uBloom: { value: P.bloomStrength }, uVig: { value: P.vignette }, uGrain: { value: P.grain }, uSat: { value: P.saturation }, uSeed: { value: 7.13 }, uFx: { value: 0 }, uPx: { value: new THREE.Vector2() }, uAspect: { value: 1 },
    uCon: { value: P.contrast },
  };
  const final = pass(
    `varying vec2 vUv;
    uniform sampler2D t, t2, tD, tA, tB1, tB2; uniform mat4 uInvVP, uPrev, uInvP; uniform vec4 uSub; uniform vec3 uSubD; uniform float uCon; uniform vec2 uAoPx, uPx, uWipe; uniform float uFx, uMix, uLead, uRoad, uDof; uniform sampler2D tF;
    // Two sets at once: the new one is uncovered behind whatever is passing the lens (wipes.js)
    float cover(float x){ return smoothstep(-.04, .04, uWipe.y * (uWipe.x - x)); }
    vec4 pic(vec2 p){ vec4 a = texture2D(t, p); if (uMix > 0.) a = mix(a, texture2D(t2, p), cover(p.x)); return a; }
    float lu(vec2 o){ vec3 q = pic(vUv + o * uPx).rgb; float l = dot(q, vec3(.3, .59, .11)); return l / (1. + l); }
    uniform float uFloor, uBlur, uFrom, uAO, uBloom, uVig, uGrain, uSat, uSeed, uAspect;
    void main(){
      vec3 c = pic(vUv).rgb;
      if (uFx > 0.) { // edge smoothing for the levels that drop MSAA
        float a = lu(vec2(-1.,-1.)), b = lu(vec2(1.,-1.)), d = lu(vec2(-1.,1.)), e = lu(vec2(1.,1.)), m = lu(vec2(0.));
        float lo = min(m, min(min(a, b), min(d, e))), hi = max(m, max(max(a, b), max(d, e)));
        if (hi - lo > max(.012, hi * .1)) {
          vec2 g = vec2(-((a + b) - (d + e)), (a + d) - (b + e));
          g = clamp(g / (min(abs(g.x), abs(g.y)) + max((a + b + d + e) * .03, .008)), -6., 6.) * uPx;
          vec3 q1 = .5 * (pic(vUv - g / 6.).rgb + pic(vUv + g / 6.).rgb);
          vec3 q2 = q1 * .5 + .25 * (pic(vUv - g * .5).rgb + pic(vUv + g * .5).rgb);
          float l2 = dot(q2, vec3(.3, .59, .11)); l2 /= 1. + l2;
          c = l2 < lo || l2 > hi ? q1 : q2;
        }
      }
      float z = texture2D(tD, vUv).x;
      float own = uMix > 0. ? mix(1. - cover(vUv.x), cover(vUv.x), uLead) : 1.; // depth belongs to one of the two pictures
      if (uBlur > 0.) {
        vec4 w = uInvVP * vec4(vec3(vUv, z) * 2. - 1., 1.); w /= w.w;
        // The followed subject carries its own motion, so it stays sharp while the world streaks past
        if (w.y > uFloor && distance(w.xz, uSub.xz) < uSub.w) w.xyz -= uSubD;
        else w.x += uRoad; // scenery runs past the truck
        vec4 q = uPrev * vec4(w.xyz, 1.);
        vec2 v = (vUv - (q.xy / q.w * .5 + .5)) * uBlur * own;
        float l = length(v);
        v *= smoothstep(uFrom, uFrom * 3., l) * min(1., .035 / max(l, .0001));
        if (l > uFrom) {
          float j = fract(sin(dot(gl_FragCoord.xy, vec2(12.9898, 78.233))) * 43758.5453) - .5;
          for (int i = 1; i < 7; i++) c += pic(vUv + v * ((float(i) + j) / 6. - .5)).rgb;
          c /= 7.;
        }
      }
      if (uDof > 0.) { vec4 q = texture2D(tF, vUv); c = mix(c, q.rgb, smoothstep(.6, 2., q.a) * own); }
      if (uAO > 0. && z < 1.) {
        vec4 p = uInvP * vec4(vec3(vUv, z) * 2. - 1., 1.); float pz = p.z / p.w, s = 0., n = 0.;
        for (int x = -1; x < 2; x++) for (int y = -1; y < 2; y++) {
          vec2 a = texture2D(tA, vUv + vec2(float(x), float(y)) * uAoPx * 1.35).xy;
          float k = exp(-abs(a.y - pz) / (.02 * -pz)) + .0001; s += a.x * k; n += k;
        }
        c *= mix(1., s / n, uAO * own);
      }
      c += (texture2D(tB1, vUv).rgb + texture2D(tB2, vUv).rgb * 1.3) * uBloom;
      gl_FragColor = vec4(c, 1.);
      #include <tonemapping_fragment>
      c = gl_FragColor.rgb;
      float L = dot(c, vec3(.2126, .7152, .0722));
      c = mix(c, c * c * (3. - 2. * c), uCon);
      c = max(vec3(0.), mix(vec3(L), c, uSat));
      vec2 d = (vUv - .5) * vec2(mix(1., uAspect, .35), 1.);
      c *= 1. - uVig * smoothstep(.25, .95, length(d) * 1.25);
      gl_FragColor.rgb = c;
      #include <colorspace_fragment>
      gl_FragColor.rgb += (fract(sin(dot(gl_FragCoord.xy + uSeed, vec2(12.9898, 78.233))) * 43758.5453) - .5) * uGrain;
    }`,
    u
  );
  // Offline exposure: many pictures of one frame, each added to `sum` (see expose() in world.js)
  const sum = new THREE.WebGLRenderTarget(4, 4, { type: THREE.FloatType, depthBuffer: false });
  const add = pass(
    `varying vec2 vUv; uniform sampler2D t, t2; uniform float k, uMix; uniform vec2 uWipe;
    vec3 ok(vec3 c){ return any(isnan(c)) || any(isinf(c)) ? vec3(0.) : clamp(c, 0., 14.); }
    void main(){ vec3 c = ok(texture2D(t, vUv).rgb); if (uMix > 0.) c = mix(c, ok(texture2D(t2, vUv).rgb), smoothstep(-.04, .04, uWipe.y * (uWipe.x - vUv.x))); gl_FragColor = vec4(c * k, 1.); }`,
    { t: { value: main.texture }, t2: { value: alt.texture }, k: { value: 1 }, uMix: { value: 0 }, uWipe: { value: new THREE.Vector2() } },
    { transparent: true, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneFactor }
  );
  const VP = new THREE.Matrix4();
  const prevVP = new THREE.Matrix4();
  const prevSub = new THREE.Vector3();
  let first = true;
  let filmed = -1; // shot of the last picture: motion blur never spans two shots
  const eye = { proj: new THREE.Matrix4(), inv: new THREE.Matrix4(), near: 0.1, far: 1000 };
  const look = (camera) => {
    eye.proj.copy(camera.projectionMatrix);
    eye.inv.copy(camera.projectionMatrixInverse);
    eye.near = camera.near;
    eye.far = camera.far;
    VP.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse);
  };
  const b = blur.material.uniforms;
  const soften = (src, a, z) => {
    b.t.value = src.texture;
    b.d.value.set(1 / a.width, 0);
    to(a, blur);
    b.t.value = a.texture;
    b.d.value.set(0, 1 / a.height);
    to(z, blur);
  };
  const to = (rt, q) => {
    renderer.setRenderTarget(rt);
    q.render(renderer);
  };

  return {
    /** One of the n pictures a frame is made of. */
    expose(scene, camera, { mix, wipe, swap }, first, n) {
      renderer.setRenderTarget(main);
      renderer.render(scene, camera);
      const a = add.material.uniforms;
      a.uMix.value = mix;
      a.k.value = 1 / n;
      if (wipe) a.uWipe.value.set(wipe.at, wipe.dir);
      if (mix > 0) {
        swap();
        renderer.setRenderTarget(alt);
        renderer.render(scene, camera);
      }
      renderer.setRenderTarget(sum);
      if (first) { renderer.setClearColor(0, 0); renderer.clear(); }
      const auto = renderer.autoClear;
      renderer.autoClear = false;
      add.render(renderer);
      renderer.autoClear = auto;
    },
    /** Lamp bloom, ACES and grade over the finished exposure. */
    develop() {
      const b = bright.material.uniforms;
      b.t.value = u.t.value = sum.texture;
      b.uMix.value = u.uMix.value = u.uDof.value = u.uAO.value = u.uBlur.value = u.uFx.value = 0;
      to(b1t, bright);
      soften(b1t, b2, b1);
      soften(b1, b2t, b2);
      u.uBloom.value = P.bloomStrength;
      to(null, final);
    },
    resize(w, h) {
      sum.setSize(w, h);
      main.setSize(w, h);
      alt.setSize(w, h);
      const r = (x, d) => Math.max(2, Math.round(x / d));
      aoRT.setSize(r(w, 2), r(h, 2));
      df.setSize(r(w, 2), r(h, 2));
      lensPass.material.uniforms.uPx.value.set(1 / w, 1 / h);
      lensPass.material.uniforms.uMax.value = h * P.lens;
      [b1, b1t].forEach((b) => b.setSize(r(w, 4), r(h, 4)));
      [b2, b2t].forEach((b) => b.setSize(r(w, 10), r(h, 10)));
      bright.material.uniforms.px.value.set(1 / w, 1 / h);
      u.uAoPx.value.set(2 / w, 2 / h);
      u.uAspect.value = w / h;
      u.uPx.value.set(1 / w, 1 / h);
      first = true;
    },
    main,
    /** Gets the shaders of the passes ready with all the others. */
    compile(camera) {
      const quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2));
      for (const q of [ao, bright, blur, lensPass, final]) {
        quad.material = q.material;
        renderer.setRenderTarget(q === final ? null : aoRT);
        renderer.compile(quad, camera);
      }
      renderer.setRenderTarget(null);
      quad.geometry.dispose();
    },
    /** Edge smoothing follows the quality level. */
    samples(level) {
      const n = [4, 2, 0, 0][level];
      u.uFx.value = n === 0 ? 1 : 0;
      if (main.samples === n) return;
      for (const r of [main, alt]) {
        r.samples = n;
        r.dispose();
      }
    },
    /** subject {x,y,z,r,floor}: what the camera follows. Not motion-blurred. */
    /**
     * mix 0..1 changes to a second set, uncovered at `wipe`; `swap` is called between the two pictures
     * to change what is visible and move the camera to the other shot. dof: strength of the lens blur.
     */
    render(scene, camera, subject, { useAO, useBlur, useBloom, mix, wipe, road, swap, dof, focus, shotA, shotB }) {
      renderer.setRenderTarget(main);
      renderer.render(scene, camera);
      look(camera);
      if (mix > 0) {
        swap();
        renderer.setRenderTarget(alt);
        renderer.render(scene, camera);
        if (mix > 0.5) look(camera);
      }
      // Depth effects follow whichever set is stronger, and ease off where the two are equal
      const lead = mix > 0.5 ? alt : main;
      const sure = Math.abs(2 * mix - 1);
      const shot = mix > 0.5 ? shotB : shotA;
      if (shot !== filmed) first = true;
      filmed = shot;
      u.uMix.value = bright.material.uniforms.uMix.value = mix;
      u.uLead.value = mix > 0.5 ? 1 : 0;
      u.uRoad.value = road;
      if (wipe) {
        u.uWipe.value.set(wipe.at, wipe.dir);
        bright.material.uniforms.uWipe.value.copy(u.uWipe.value);
      }
      u.tD.value = ao.material.uniforms.tD.value = lead.depthTexture;
      if (useAO) {
        const a = ao.material.uniforms;
        a.uInv.value.copy(eye.inv);
        a.uProj.value.copy(eye.proj);
        to(aoRT, ao);
      }
      if (useBloom) {
        to(b1t, bright);
        soften(b1t, b2, b1); // b2 is only a scratch buffer here
        soften(b1, b2t, b2);
      }
      u.uBloom.value = useBloom ? P.bloomStrength : 0;

      u.uDof.value = dof;
      if (dof > 0.01) {
        const q = lensPass.material.uniforms;
        q.t.value = lead.texture;
        q.tD.value = lead.depthTexture;
        q.uNear.value = eye.near;
        q.uFar.value = eye.far;
        q.uFocus.value = focus;
        q.uSoft.value = dof * P.lensSoft;
        to(df, lensPass);
      } else u.uDof.value = 0;
      inv.value.copy(VP).invert();
      u.uPrev.value.copy(first ? VP : prevVP);
      u.uSub.value.set(subject.x, subject.y, subject.z, subject.r);
      u.uSubD.value.set(subject.x, subject.y, subject.z).sub(prevSub);
      if (first || u.uSubD.value.length() > 12) u.uSubD.value.set(0, 0, 0);
      u.uFloor.value = subject.floor;
      u.uBlur.value = useBlur ? P.blur : 0;
      u.uAO.value = useAO ? P.ao * sure : 0;
      u.uInvP.value.copy(eye.inv);
      to(null, final);
      prevVP.copy(VP);
      prevSub.set(subject.x, subject.y, subject.z);
      first = false;
    },
    dispose() {
      [main, alt, aoRT, df, b1, b1t, b2, b2t].forEach((r) => r.dispose());
      main.depthTexture.dispose();
      alt.depthTexture.dispose();
      [ao, bright, blur, lensPass, final].forEach((q) => (q.material.dispose(), q.dispose()));
    },
  };
}
