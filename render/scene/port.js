import * as THREE from 'three';
import { Kit, rng, ss, lerp, setInstance } from './utils.js';
import { TUNE } from './tune.js';
import { onScreen } from './post.js';
import { MIR } from './mirror.js';
import { bakeContact, flag } from './props.js';
import { BOX, CRANE_X, CARGO, createSpreader, boxesMesh } from './logistics.js';

export const SEA_Y = -2.2;
export const QUAY_Z = -12;
const SHIP = { x: CRANE_X - 1.4, z: QUAY_Z - 1.4 - 9, half: 56, beam: 9 };
const DECK = 5.4;
const NAME_X = 6.8; // the ship's name: between the legs of the crane, and amidships at sea
const BAY = (b) => 1.4 + (b - 3) * 12.7; // middle of a stack of containers on deck
const HERO = new THREE.Vector3(1.4, DECK + 0.4 + 2 * (BOX.H + 0.04), 7.5); // slot in ship space

/* Lofted hull: half-beam as a function of length and height. */
function halfBeam(x, y) {
  const k = (y + 3) / (DECK + 3);
  const tip = lerp(48, 58, Math.pow(k, 1.4));
  const start = lerp(14, 30, k);
  let w = SHIP.beam;
  if (x > start) w *= Math.pow(Math.max(0, 1 - Math.pow((x - start) / (tip - start), 2.1)), 0.8);
  if (x < -42) w *= lerp(1, lerp(0.55, 0.9, k), Math.pow((-42 - x) / 14, 1.5));
  return w;
}
function hull(y0, y1, levels) {
  const nx = 90;
  const pos = [];
  const idx = [];
  for (const s of [-1, 1]) {
    const base = pos.length / 3;
    for (let j = 0; j <= levels; j++)
      for (let i = 0; i <= nx; i++) {
        const y = lerp(y0, y1, j / levels);
        const x = lerp(-SHIP.half, 58, 1 - Math.pow(1 - i / nx, 1.35));
        const w = halfBeam(x, y);
        const k = (y + 3) / (DECK + 3);
        const xx = Math.min(x, lerp(48, 58, Math.pow(k, 1.4)));
        pos.push(xx, y, s * w);
        if (i < nx && j < levels) {
          const a = base + j * (nx + 1) + i;
          const c = a + nx + 1;
          if (s > 0) idx.push(a, a + 1, c + 1, a, c + 1, c);
          else idx.push(a, c + 1, a + 1, a, c, c + 1);
        }
      }
  }
  // Transom
  const b = pos.length / 3;
  const w0 = halfBeam(-SHIP.half, y0);
  const w1 = halfBeam(-SHIP.half, y1);
  pos.push(-SHIP.half, y0, -w0, -SHIP.half, y0, w0, -SHIP.half, y1, w1, -SHIP.half, y1, -w1);
  idx.push(b, b + 1, b + 2, b, b + 2, b + 3);
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(new Float32Array((pos.length / 3) * 2), 2));
  g.setIndex(idx);
  g.computeVertexNormals();
  return g;
}

function createShip(M) {
  const g = new THREE.Group();
  const k = new Kit();
  k.add(hull(-3, 0.75, 4), M.hullLow);
  k.add(hull(0.75, 0.95, 1), M.white);
  k.add(hull(0.95, DECK + 0.9, 6), M.hull);
  const s = new THREE.Shape();
  const pts = [];
  for (let i = 0; i <= 60; i++) {
    const x = lerp(-SHIP.half, 57.6, i / 60);
    pts.push([x, halfBeam(x, DECK) - 0.04]);
  }
  s.moveTo(pts[0][0], -pts[0][1]);
  pts.forEach(([x, w]) => s.lineTo(x, -w));
  [...pts].reverse().forEach(([x, w]) => s.lineTo(x, w));
  k.add(new THREE.ShapeGeometry(s), M.deck, [0, DECK, 0], [-Math.PI / 2, 0, 0]);
  // Accommodation block: decks, cabin windows, stairs, railings, bridge wings
  k.box(M.white, 6.5, 13, 15, [-46.5, DECK + 6.5, 0]);
  k.box(M.white, 5.6, 2.6, 17.6, [-46, DECK + 14.3, 0]);
  k.box(M.white, 6.2, 0.25, 18.4, [-46, DECK + 15.7, 0]);
  for (let z = -8; z <= 8.01; z += 1.14) for (const x of [-43.17, -48.83]) k.box(M.cabin, 0.05, 1.05, 0.98, [x, DECK + 14.6, z]);
  for (const z of [-8.83, 8.83]) for (let x = -48; x < -43.6; x += 1.12) k.box(M.cabin, 0.96, 1.05, 0.05, [x + 0.3, DECK + 14.6, z]);
  const rail = (a, b, n) => {
    const at = (q) => a.map((v, i) => lerp(v, b[i], q));
    for (const y of [0.55, 1.05]) k.bar(M.white, [a[0], a[1] + y, a[2]], [b[0], b[1] + y, b[2]], 0.03, 5);
    for (let i = 0; i <= n; i++) {
      const p = at(i / n);
      k.bar(M.white, p, [p[0], p[1] + 1.05, p[2]], 0.03, 5);
    }
  };
  for (let f = 0; f < 6; f++) {
    const y = DECK + 0.2 + f * 2.3;
    if (f) {
      k.box(M.white, 7.8, 0.12, 16.2, [-46.5, y - 0.35, 0]);
      rail([-42.7, y - 0.3, -8], [-42.7, y - 0.3, 8], 10);
      for (const z of [-8, 8]) rail([-50.3, y - 0.3, z], [-42.7, y - 0.3, z], 5);
    }
    if (f === 5) continue;
    for (let z = -6.3; z <= 6.31; z += 1.4) for (const x of [-43.23, -49.77]) k.box(M.cabin, 0.05, 0.72, 0.62, [x, y + 1.25, z]);
    for (const z of [-7.52, 7.52]) {
      for (let x = -48.9; x < -44; x += 1.5) k.box(M.cabin, 0.55, 0.72, 0.05, [x, y + 1.25, z]);
      k.box(M.dark, 0.8, 1.75, 0.04, [-43.95, y + 0.85, z]);
      if (f) k.beam(M.white, [-49.5 + (f % 2) * 4, y - 2.6, Math.sign(z) * 7.95], [-45.5 - (f % 2) * 4, y - 0.35, Math.sign(z) * 7.95], 0.5, 0.08);
    }
  }
  // Funnel, masts, radar, lifeboats
  k.box(M.stripe, 4, 6.5, 4.6, [-52, DECK + 6, 0]);
  k.box(M.white, 4.05, 1.1, 4.65, [-52, DECK + 7.4, 0]);
  k.box(M.dark, 4.1, 0.5, 4.7, [-52, DECK + 9.1, 0]);
  for (const z of [-0.9, 0.9]) k.cyl(M.dark, 0.38, 1.4, [-52, DECK + 9.9, z], undefined, 14);
  k.bar(M.white, [-46, DECK + 15.7, 0], [-46, DECK + 21, 0], 0.16);
  k.box(M.white, 0.2, 0.2, 5, [-46, DECK + 18.6, 0]);
  k.box(M.white, 0.18, 0.28, 3.4, [-45.8, DECK + 19.8, 0]);
  k.add(new THREE.SphereGeometry(0.7, 16, 12), M.white, [-47.5, DECK + 17, 5.5]);
  k.box(M.lampRed, 0.3, 0.3, 0.3, [-46, DECK + 21, 0]);
  for (const s of [-1, 1]) {
    k.add(new THREE.CapsuleGeometry(0.95, 3.2, 6, 14).rotateZ(Math.PI / 2), M.boat, [-52.4, DECK + 3.7, s * 6.6]);
    for (const x of [-53.6, -51.2]) k.beam(M.white, [x, DECK, s * 5.6], [x, DECK + 5.1, s * 6.9], 0.16);
    for (const x of [-46.4]) k.box(M.lampWhite, 0.3, 0.2, 0.4, [x + 3.4, DECK + 13.2, s * 6]);
    // Bow: anchor, fairleads; bulwark rail on the main deck
    k.box(M.dark, 0.5, 1.5, 0.35, [47.2, DECK - 1.4, s * (halfBeam(47.2, DECK - 1.4) + 0.08)]);
    k.box(M.dark, 1.5, 0.35, 0.35, [47.2, DECK - 2.1, s * (halfBeam(47.2, DECK - 2.1) + 0.08)]);
    // Draught marks
    for (const x of [-52, -22, 40]) for (let i = 0; i < 6; i++) k.box(M.white, 0.28, 0.16, 0.03, [x, 1.2 + i * 0.42, s * (halfBeam(x, 1.2 + i * 0.42) + 0.02)]);
  }
  k.bar(M.white, [50, DECK, 0], [50, DECK + 7, 0], 0.14);
  k.add(new THREE.SphereGeometry(1, 24, 16).scale(6, 1.7, 1.6), M.hullLow, [46.5, -1.1, 0]); // bulbous bow
  for (const s of [-1, 1]) {
    // Rail right round the deck, scuppers, portholes, vents and bollards
    for (let i = 0; i < 46; i++) {
      const x0 = -55 + i * 2.35;
      const x1 = x0 + 2.35;
      const z0 = s * (halfBeam(x0, DECK) - 0.15);
      const z1 = s * (halfBeam(x1, DECK) - 0.15);
      for (const y of [1.25, 1.62, 1.98]) k.bar(M.white, [x0, DECK + y, z0], [x1, DECK + y, z1], 0.025, 5);
      k.bar(M.white, [x0, DECK + 0.9, z0], [x0, DECK + 1.98, z0], 0.03, 5);
      if (i % 4 === 1) k.box(M.dark, 0.7, 0.16, 0.05, [x0, DECK - 0.05, s * (halfBeam(x0, DECK - 0.05) + 0.01)]);
    }
    for (let i = 0; i < 9; i++) k.cyl(M.cabin, 0.2, 0.06, [-53 + i * 1.5, DECK - 1.1, s * (halfBeam(-53 + i * 1.5, DECK - 1.1) + 0.02)], [Math.PI / 2, 0, 0], 16);
    for (const x of [44, 48, -54]) for (const q of [0, 0.7]) k.cyl(M.dark, 0.16, 0.7, [x + q, DECK + 0.35, s * (halfBeam(x + q, DECK) - 0.9)], undefined, 14);
    for (let b = 0; b < 7; b++) k.cyl(M.white, 0.28, 1.1, [BAY(b) - 6.35, DECK + 0.55, s * (Math.min(8.4, halfBeam(BAY(b), DECK)) - 0.35)], undefined, 14);
  }
  k.cyl(M.dark, 0.8, 1.4, [47, DECK + 0.7, 2], [Math.PI / 2, 0, 0]);
  k.cyl(M.dark, 0.8, 1.4, [47, DECK + 0.7, -2], [Math.PI / 2, 0, 0]);
  for (const s of [-1, 1]) {
    const name = new THREE.Mesh(new THREE.PlaneGeometry(20, 2.5), M.shipName);
    name.position.set(NAME_X, DECK - 0.65, s * (halfBeam(NAME_X, DECK - 0.65) + 0.05));
    name.rotation.y = s > 0 ? 0 : Math.PI;
    g.add(name);
  }
  // Hatch covers + lashing bridges
  for (let b = 0; b < 7; b++) {
    const x = BAY(b);
    const w = Math.min(17, 2 * halfBeam(x + 5.5, DECK) - 0.7);
    k.box(M.paintDark, 12.1, 0.36, w, [x, DECK + 0.18, 0]);
    for (const y of [1.6, 3, 4.4]) k.box(M.paintDark, 0.4, 0.12, w, [x - 6.35, DECK + y, 0]);
    for (let z = -w / 2 + 0.1; z <= w / 2; z += 2.45) k.box(M.paintDark, 0.22, 4.4, 0.16, [x - 6.35, DECK + 2.2, z]);
  }
  g.add(k.build());

  const ensign = flag(M, '#c0392b', 5.5, 3.4);
  ensign.position.set(-55, DECK, 0);
  ensign.rotation.y = Math.PI; // streams aft
  g.add(ensign);

  const boxes = boxesMesh(M, 220);
  boxes.frustumCulled = false;
  const r = rng(93);
  const col = new THREE.Color();
  let i = 0;
  for (let b = 0; b < 7; b++) {
    const x = BAY(b);
    const rows = Math.min(7, Math.floor((2 * halfBeam(x + 5.5, DECK)) / 2.5));
    for (let q = rows - 1; q >= 0; q--) { // quay side first: nearest the camera, so it hides the rest early
      const z = (q - (rows - 1) / 2) * 2.5;
      const isHero = b === 3 && q === rows - 1;
      const tiers = isHero ? 2 : 2 + ((r() * 2.3) | 0) + (b < 2 ? 1 : 0);
      for (let h = 0; h < tiers && i < 220; h++) {
        setInstance(boxes, i, x, DECK + 0.4 + BOX.H / 2 + h * (BOX.H + 0.04), z);
        boxes.setColorAt(i, col.set(CARGO[(r() * CARGO.length) | 0]));
        i++;
      }
    }
  }
  boxes.count = i;
  g.add(boxes);
  return g;
}

/* ------------------------------------------------------------------ Ocean */
function createOcean(low) {
  const uniforms = {
    uTime: { value: 0 },
    uShip: { value: new THREE.Vector3() }, // x, z, sailing 0..1
    uSun: { value: new THREE.Vector3(-0.45, 0.62, 0.42).normalize() },
    uFog: { value: new THREE.Color() },
    uSky: { value: new THREE.Color() },
    uZen: { value: new THREE.Color() },
    uDensity: { value: 0.003 },
    uDeep: { value: onScreen(TUNE.water.deep) },
    uShallow: { value: onScreen(TUNE.water.shallow) },
    uLit: { value: new THREE.Color(1, 1, 1) },
    uGlow: { value: new THREE.Color(0, 0, 0) },
    uGlint: { value: new THREE.Color(1, 0.86, 0.62) },
    ...MIR,
    uSeaK: { value: 0 },
  };
  const mat = new THREE.ShaderMaterial({
    uniforms,
    defines: { OCT: low ? 3 : 4 },
    vertexShader: `varying vec3 vW; void main(){ vec4 w = modelMatrix*vec4(position,1.); vW = w.xyz; gl_Position = projectionMatrix*viewMatrix*w; }`,
    fragmentShader: `
      varying vec3 vW;
      uniform float uTime, uDensity; uniform vec3 uShip, uSun, uFog, uSky, uZen, uDeep, uShallow, uLit, uGlint, uGlow;
      uniform sampler2D uMir; uniform mat4 uMirM; uniform float uMirK, uSeaK;
      float hash(vec2 p){ p = fract(p*vec2(123.34,456.21)); p += dot(p,p+45.32); return fract(p.x*p.y); }
      float noise(vec2 p){ vec2 i=floor(p), f=fract(p); f=f*f*f*(f*(f*6.-15.)+10.);
        return mix(mix(hash(i),hash(i+vec2(1,0)),f.x), mix(hash(i+vec2(0,1)),hash(i+vec2(1,1)),f.x), f.y); }
      const mat2 R = mat2(.8,.6,-.6,.8);
      float fp; // size of a pixel on the water, metres. Waves finer than that are left out, or they would glitter
      float seen(float f){ return 1. - smoothstep(.22, .6, fp*f); }
      float waves(vec2 p, float detail){
        float h=0., a=.55, fr=.085; vec2 q=p*.085 + vec2(uTime*.05,uTime*.03);
        for(int i=0;i<OCT;i++){
          float n = mix(.5, noise(q), seen(fr)); fr *= 2.35; h += a*(i<2 ? n : 1.-abs(n*2.-1.)) * (i>1?detail:1.);
          q = R*q*2.35 + vec2(uTime*.09,-uTime*.07); a*=.46;
        }
        return h;
      }
      void main(){
        vec3 toCam = cameraPosition - vW; float dist = length(toCam); vec3 V = toCam/dist;
        float drift = uTime*5.*uShip.z;
        vec2 p = vW.xz + vec2(drift,0.);
        fp = max(length(dFdx(vW.xz)), length(dFdy(vW.xz)));
        float s1 = seen(1.9), s2 = seen(3.7);
        float detail = 1./(1.+dist*.008);
        float e = .35 + dist*.004;
        float h = waves(p,detail), hx = waves(p+vec2(e,0.),detail), hz = waves(p+vec2(0.,e),detail);
        float amp = 1.15/(1.+dist*.006);
        vec3 N = normalize(vec3((h-hx)/e*amp, 1., (h-hz)/e*amp));
        float fres = pow(1.-max(dot(N,V),0.),4.);
        vec3 col = mix(uDeep, uShallow, smoothstep(.35,1.05,h)*.55) * uLit;
        col *= 1. + clamp((h-hx)/e*amp*.9 + (h-hz)/e*amp*.5, -.22, .22); // swell faces towards and away from the sun
        // Fine ripples on top of the swell, scrolling two ways, only near enough to resolve
        float fine = 1./(1.+dist*.03);
        vec2 rp = p*1.9 + vec2(uTime*.7,uTime*.4), rq = p*3.7 - vec2(uTime*.6,-uTime*.8);
        N = normalize(N + vec3((noise(rp)-noise(rp+vec2(.35,0.)))*s1 + (noise(rq)-noise(rq+vec2(.4,0.)))*.6*s2, 0., (noise(rp)-noise(rp+vec2(0.,.35)))*s1 + (noise(rq)-noise(rq+vec2(0.,.4)))*.6*s2)*fine*.55);
        fres = .03 + .97*pow(1.-max(dot(N,V),0.),4.5);
        vec3 refl = mix(uSky, uZen, clamp(reflect(-V,N).y*1.6,0.,1.));
        float mk = uMirK*uSeaK*${TUNE.water.reflect.toFixed(2)};
        if (mk > .001) {
          vec4 mc = uMirM*vec4(vW,1.); vec2 mu = mc.xy/mc.w + N.xz*vec2(.09,.14)/(1.+dist*.004);
          refl = mix(refl, min(textureLod(uMir, mu, 1.).rgb, vec3(3.)), mk);
        }
        col *= 1. + clamp((N.x+N.z)*.22, -.12, .16);
        col = mix(col, refl, clamp(fres*1.15+.05,0.,1.));
        vec3 H = normalize(uSun+V);
        float gl = pow(max(dot(N,H),0.),260.);
        col += uGlint*(gl*${TUNE.water.glint.toFixed(2)} + pow(max(dot(N,H),0.),28.)*.09 + smoothstep(.74,.95,noise(p*2.3+uTime*.9)*noise(p*1.1-uTime*.5)*1.25)*pow(max(dot(N,H),0.),14.)*.5*fine*s2);

        // Wake, in ship space (bow towards +x)
        vec2 q = vW.xz - uShip.xy; float az = abs(q.y);
        float along = 50. - q.x;                       // metres behind the bow
        float n1 = noise(p*.55), n2 = noise(p*1.7+7.), n3 = noise(p*.16);
        float tex = n1*.6+n2*.45;
        float foam = 0.;
        float hullW = 9.*smoothstep(0.,30.,along);
        float arm = hullW + along*.085 + (n3-.5)*3.*smoothstep(0.,40.,along);
        float spread = 1.1+along*.035;
        foam += exp(-pow((az-arm)/spread,2.))*smoothstep(-4.,6.,along)*exp(-along/120.)*1.15;
        foam += smoothstep(5.,0.,az-hullW)*step(0.,along)*step(along,107.)*.55;
        float aft = along-104.;
        float w = 7.5+max(aft,0.)*.06;
        foam += smoothstep(w,w*.35,az)*smoothstep(-3.,4.,aft)*exp(-max(aft,0.)/95.)*1.25;
        foam *= uShip.z;
        foam += smoothstep(1.6,.2,az-hullW)*step(0.,along)*step(along,107.)*.22*(1.-uShip.z);
        // Shadow of the hull on the water, then foam broken into lace
        col *= 1. - .45*smoothstep(3.5,0.,az-hullW)*step(-1.,along)*step(along,108.)*step(hullW-.5,az);
        float lace = mix(.5,noise(p*3.1+uTime*.2),seen(3.1))*.35 + mix(.5,noise(p*6.7),seen(6.7))*.2;
        float f = smoothstep(.42,.95, foam*(.3+tex+lace*.55));
        col = mix(col, vec3(1.2,1.26,1.28)*uLit*(.85+.3*n2), f*${TUNE.water.foam.toFixed(2)});
        col = mix(col, uShallow*uLit*1.15, smoothstep(.12,.6,foam)*.3);

        float fog = 1.-exp(-uDensity*uDensity*dist*dist);
        float sd = max(dot(-V,uSun),0.); // same haze as the sky, so the horizon has no seam
        gl_FragColor = vec4(mix(col,uFog + uGlow*(pow(sd,60.)*.4 + .06 + .3*sd*sd),fog),1.);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
  });
  const mesh = new THREE.Mesh(new THREE.PlaneGeometry(4200, 4200).rotateX(-Math.PI / 2), mat);
  mesh.position.y = SEA_Y;
  mesh.renderOrder = 0.6;
  mesh.frustumCulled = false;
  return { mesh, uniforms };
}

export function createPort(M, { low }) {
  /* Land: a slab to the west, then the quay strip beside the ship */
  const land = new Kit();
  land.box(M.ground, 420, 6, 500, [-10, -3, 0]);
  land.box(M.ground, 170, 6, 262, [285, -3, QUAY_Z + 131]);
  // The quay is one set; the ship and the water outlive it
  const port = new THREE.Group();
  port.add(land.build({ cast: false }));
  const lane = new THREE.Mesh(new THREE.PlaneGeometry(170, 15).rotateX(-Math.PI / 2), M.quay);
  lane.position.set(285, 0.042, 0);
  lane.receiveShadow = true;
  port.add(lane);
  const q = new Kit();
  q.box(M.paintDark, 170, 0.3, 0.8, [285, 0.1, QUAY_Z + 0.4]);
  for (let x = 204; x < 368; x += 9) {
    q.cyl(M.rubber, 0.7, 1.8, [x, -1, QUAY_Z - 0.35], undefined, 14);
    q.cyl(M.dark, 0.22, 0.6, [x + 4, 0.4, QUAY_Z + 1.1], undefined, 12, 0.3);
  }
  for (const z of [-9.4, 9.4]) q.box(M.steel, 170, 0.08, 0.16, [285, 0.05, z]);
  port.add(q.build());

  /* Ship-to-shore cranes. The nearest one does the work. */
  const buildCrane = () => {
    const c = new Kit();
    port.userData.crane = c;
    const C = M.crane;
    const TOP = 25;
    for (const x of [-8.6, 8.6]) {
      for (const z of [-9.4, 9.4]) {
        c.box(C, 1, TOP - 1, 1, [x, 1 + (TOP - 1) / 2, z]);
        c.box(M.dark, 3.2, 0.5, 0.7, [x, 1.05, z]); // bogie
        for (let i = 0; i < 4; i++) c.cyl(M.steel, 0.36, 0.3, [x - 1.2 + i * 0.8, 0.44, z], [Math.PI / 2, 0, 0], 18);
        for (const q of [-1, 1]) {
          c.cyl(M.dark, 0.13, 0.5, [x + q * 1.85, 0.8, z], [0, 0, Math.PI / 2], 12);
          c.box(M.hazard, 0.06, 0.5, 0.72, [x + q * 1.63, 1.05, z]);
        }
        c.box(M.hazard, 1.03, 1.1, 1.03, [x, 1.85, z]);
      }
      c.box(C, 0.8, 1, 19, [x, 13, 0]);
      for (const s of [-1, 1]) { // knee braces, clear of the lifting path
        c.beam(C, [x, 20.4, s * 9.2], [x, 24.6, s * 5], 0.42);
        c.beam(C, [x, 9.6, s * 9.2], [x, 12.8, s * 6], 0.42);
      }
      c.box(C, 0.9, 1.2, 20, [x, TOP, 0]);
    }
    c.box(C, 17, 1, 0.8, [0, 21.6, -9.4]);
    c.box(C, 17, 1, 0.8, [0, 24, 9.4]);
    for (const x of [-1.7, 1.7]) {
      c.box(C, 0.55, 1.3, 62, [x, TOP + 1.1, -13]);
      c.beam(C, [x, 38, -8], [x, TOP + 1.7, -38], 0.22);
      c.beam(C, [x, 38, -8], [x, TOP + 1.7, -24], 0.18);
      c.beam(C, [x, 38, -8], [x, TOP + 1.7, 16], 0.22);
      c.beam(C, [x * 3, TOP, -9.4], [x, 38, -8], 0.5);
    }
    for (let z = -42; z < 17; z += 5) {
      c.box(C, 3.6, 0.25, 0.25, [0, TOP + 1.6, z]);
      if (z < 12) c.beam(C, [-1.7, TOP + 1.6, z], [1.7, TOP + 1.6, z + 5], 0.12);
      for (const x of [-1.7, 1.7]) if (z < 12) { // lattice on top of both booms
        c.beam(C, [x, TOP + 1.7, z], [x, TOP + 3.5, z + 2.5], 0.14);
        c.beam(C, [x, TOP + 3.5, z + 2.5], [x, TOP + 1.7, z + 5], 0.14);
        c.beam(C, [x, TOP + 3.5, z - 2.5], [x, TOP + 3.5, z + 2.5], 0.2);
        c.beam(C, [-1.7, TOP + 3.5, z + 2.5], [1.7, TOP + 3.5, z + 2.5], 0.12);
      }
    }
    // Walkway with handrail along the boom
    c.box(M.dark, 0.8, 0.05, 58, [2.45, TOP + 1, -13]);
    for (const y of [1.5, 2.05]) c.bar(M.safety, [2.85, TOP + y, -42], [2.85, TOP + y, 16], 0.028, 6);
    for (let z = -42; z <= 16; z += 2.9) c.bar(M.safety, [2.85, TOP + 1, z], [2.85, TOP + 2.05, z], 0.028, 6);
    // Stair tower up one landside leg
    for (let i = 0; i < 8; i++) {
      const y = 1.6 + i * 2.9;
      const [a, b] = i % 2 ? [1.6, -1.6] : [-1.6, 1.6];
      c.beam(M.dark, [9.7, y, 9.4 + a], [9.7, y + 2.9, 9.4 + b], 0.7, 0.07);
      for (const q of [9.35, 10.05]) c.bar(M.safety, [q, y + 1, 9.4 + a], [q, y + 3.9, 9.4 + b], 0.026, 6);
      c.box(M.dark, 0.9, 0.05, 0.9, [9.7, y + 2.9, 9.4 + b * 1.15]);
    }
    // Bolted flanges, cable reel, floodlights
    for (const x of [-8.6, 8.6]) for (const z of [-9.4, 9.4]) for (const y of [7, 13.8, 20]) c.box(C, 1.24, 0.12, 1.24, [x, y, z]);
    c.cyl(M.steel2, 0.95, 0.35, [-8.6, 3.6, 10.2], [Math.PI / 2, 0, 0], 28);
    c.cyl(M.dark, 0.8, 0.42, [-8.6, 3.6, 10.2], [Math.PI / 2, 0, 0], 24);
    for (const x of [-8.6, 8.6]) for (const s of [-1, 1]) { // ladders, cable trays and plate seams on the legs
      for (const q of [-0.22, 0.22]) c.bar(M.steel, [x + q, 2.6, s * 9.4 + 0.56], [x + q, 24, s * 9.4 + 0.56], 0.02, 6);
      for (let y = 2.7; y < 24; y += 0.32) c.bar(M.steel, [x - 0.22, y, s * 9.4 + 0.56], [x + 0.22, y, s * 9.4 + 0.56], 0.013, 5);
      for (const y of [4.6, 9.4, 11.4, 16.6, 18.4]) c.box(C, 1.02, 0.05, 1.02, [x, y, s * 9.4]);
      c.box(M.dark, 0.05, 20, 0.2, [x + 0.53, 12.5, s * 9.4 - 0.2]);
    }
    for (const x of [-5, 0, 5]) c.box(M.lampWhite, 0.6, 0.18, 0.4, [x, 20.95, -9.4]);
    c.box(M.paint, 5, 3, 6, [0, TOP + 3.2, 12]);
    c.box(M.lampRed, 0.5, 0.5, 0.5, [0, 38.3, -8]);
    for (const x of [-8, 8]) c.box(M.lampWhite, 0.8, 0.2, 0.4, [x, TOP - 0.8, -10]);
    return c.build();
  };
  const main = buildCrane();
  main.position.x = CRANE_X;
  const second = main.clone();
  second.position.x = CRANE_X - 62;
  port.add(main, second);

  /* Painted markings, high-mast lights */
  const mk = new Kit();
  const flat = (mat, x, z, w, d, ry = 0) => mk.add(new THREE.PlaneGeometry(w, d).rotateX(-Math.PI / 2), mat, [x, 0.052, z], [0, ry, 0]);
  for (const z of [-10.9, 11.2, 12]) flat(M.lineY, 285, z, 168, 0.16);
  for (let x = 206; x < 366; x += 12.2) {
    flat(M.line, x, 14.6, 0.14, 4.2);
    for (const z of [60, 80]) flat(M.line, x + 6.1, z, 11, 0.14);
  }
  for (const cx of [CRANE_X, CRANE_X - 62]) for (let i = 0; i < 9; i++) flat(M.lineY, cx - 6.4 + i * 1.6, 8.0, 0.26, 2.1, 0.7);
  for (const x of [CRANE_X - 28, CRANE_X + 26]) {
    const st = new THREE.Mesh(new THREE.PlaneGeometry(9, 1.12).rotateX(-Math.PI / 2), M.stencil);
    st.position.set(x, 0.055, 13.2);
    st.receiveShadow = true;
    port.add(st);
  }
  for (const x of [236, 312, 352]) {
    mk.cyl(M.steel, 0.16, 22, [x, 11, 20], undefined, 12, 0.3);
    mk.cyl(M.dark, 0.6, 0.5, [x, 0.25, 20], undefined, 14);
    mk.cyl(M.dark, 1.1, 0.12, [x, 21.9, 20], undefined, 18);
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * Math.PI * 2;
      mk.box(M.lampWhite, 0.42, 0.14, 0.3, [x + Math.cos(a) * 1.15, 21.7, 20 + Math.sin(a) * 1.15], [0, -a, 0]);
    }
  }
  port.add(mk.build());
  {
    const shift = (dx) => port.userData.crane.prints.map(([a, b2, c, d, lo, hi]) => [a + dx, b2, c + dx, d, lo, hi]);
    port.add(bakeContact([...q.prints, ...shift(CRANE_X), ...shift(CRANE_X - 62), ...mk.prints], [200, QUAY_Z, 368, 26], { res: low ? 1024 : 2048, blurs: [0.2, 0.9], y: 0.045 }));
  }

  const tk = new Kit().box(M.paintDark, 3.8, 0.8, 3).box(M.glass, 1.4, 1.5, 1.5, [2.5, -1.1, 0]).box(M.white, 1.5, 0.12, 1.6, [2.5, -0.33, 0]).box(M.white, 1.5, 0.3, 1.6, [2.5, -1.9, 0]);
  for (const x of [-1, 1]) for (const z of [-0.6, 0.6]) tk.cyl(M.steel, 0.3, 0.14, [x, -0.35, z], [Math.PI / 2, 0, 0], 18);
  const trolley = tk.build();
  const spreader = createSpreader(M, M.crane);
  const ropes = [];
  for (const x of [-1.05, -0.95, 0.95, 1.05])
    for (const z of [-0.6, 0.6]) {
      const m = new THREE.Mesh(new THREE.CylinderGeometry(0.02, 0.02, 1, 8), M.steel);
      m.userData = { x, z };
      ropes.push(m);
      port.add(m);
    }
  port.add(trolley, spreader);

  // Pools of flood light on the quay
  const uNight = { value: 0 };
  const pools = new THREE.InstancedMesh(new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2), new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, uniforms: { uNight },
    vertexShader: 'varying vec2 vUv; void main(){ vUv=uv; gl_Position=projectionMatrix*modelViewMatrix*instanceMatrix*vec4(position,1.); }',
    fragmentShader: 'varying vec2 vUv; uniform float uNight; void main(){ float d=length(vUv-.5)*2.; gl_FragColor=vec4(vec3(1.,.74,.42)*pow(max(0.,1.-d),2.)*.34*uNight,1.); }',
  }), 6);
  [[236, 14, 40], [312, 14, 40], [352, 14, 40], [CRANE_X, 1, 34], [CRANE_X - 62, 1, 34], [CRANE_X - 30, 16, 36]].forEach(([x, z, s], i) => setInstance(pools, i, x, 0.07 + i * 0.002, z, 0, s, 1, s));
  pools.layers.set(1);
  pools.frustumCulled = false;
  port.add(pools);
  const quayFlag = flag(M, '#1c5fa8', 13, 3.2);
  quayFlag.position.set(CRANE_X + 15, 0, 15.6);
  port.add(quayFlag);

  const yard = boxesMesh(M, 160);
  yard.frustumCulled = false;
  {
    const r = rng(29);
    const col = new THREE.Color();
    let i = 0;
    for (let x = 214; x < 360; x += 12.2)
      for (let row = 0; row < 4; row++) {
        const h = 1 + ((r() * 3.2) | 0);
        for (let y = 0; y < h && i < 160; y++) {
          setInstance(yard, i, x, BOX.H / 2 + y * BOX.H, 62 + row * 3 + (row > 1 ? 7 : 0));
          yard.setColorAt(i, col.set(CARGO[(r() * CARGO.length) | 0]));
          i++;
        }
      }
    yard.count = i;
  }
  port.add(yard);

  const ship = createShip(M);
  const ocean = createOcean(low);

  /* ---------- Per-frame ---------- */
  const from = new THREE.Vector3();
  const slot = new THREE.Vector3();
  const shipPos = new THREE.Vector3();
  function update(t, time, pose, containerRoot, look) {
    uNight.value = look.night;
    const k = Math.max(0, t - 7.02);
    const sailed = 170 * Math.pow(Math.min(k, 0.6), 2) + (k > 0.6 ? (k - 0.6) * 204 : 0);
    const sailing = ss(7.02, 7.35, t);
    const roll = (Math.sin(time * 0.5) + 0.4 * Math.sin(time * 0.83 + 1)) * 0.0035 * (0.1 + sailing);
    const pitch = Math.sin(time * 0.37 + 2) * 0.002 * sailing;
    shipPos.set(SHIP.x + sailed, SEA_Y + Math.sin(time * 0.6) * (0.02 + 0.08 * sailing), SHIP.z - 26 * ss(7.05, 7.8, t));
    ship.position.copy(shipPos);
    ship.rotation.set(roll, 0, pitch);
    ocean.uniforms.uTime.value = time;
    ocean.uniforms.uShip.value.set(shipPos.x, shipPos.z, sailing);
    ocean.mesh.position.x = shipPos.x;
    ocean.mesh.position.z = shipPos.z;

    // 7. Crane: hook, lift, travel out, set down in the slot
    from.copy(pose.pos);
    slot.copy(HERO).add(shipPos);
    const lift = ss(6.34, 6.52, t);
    const across = ss(6.48, 6.74, t);
    const down = ss(6.72, 6.9, t);
    const HIGH = 16.8;
    if (t > 6.3) {
      pose.pos.y = lerp(lerp(from.y, HIGH, lift), slot.y, down);
      pose.pos.z = lerp(from.z, slot.z, across);
      pose.pos.x = lerp(from.x, slot.x, across);
      pose.yaw = 0;
    }
    if (t >= 6.9) {
      // Parent transform, so the container rolls with the ship
      ship.updateMatrixWorld();
      containerRoot.position.copy(HERO).applyMatrix4(ship.matrixWorld);
      containerRoot.quaternion.copy(ship.quaternion);
      pose.pos.copy(containerRoot.position);
    } else {
      containerRoot.position.copy(pose.pos);
      containerRoot.rotation.set(0, pose.yaw, 0);
    }

    const drop = ss(6.14, 6.32, t);
    const away = ss(6.92, 7.06, t);
    const held = t > 6.3 && t < 6.9;
    const sy = held ? pose.pos.y + BOX.H : t <= 6.3 ? lerp(20, 1.18 + BOX.H, drop) : lerp(slot.y + BOX.H, 20.5, away);
    const sz = held ? pose.pos.z : t <= 6.3 ? 0 : SHIP.z + HERO.z;
    spreader.position.set(CRANE_X, sy, sz);
    trolley.position.set(CRANE_X, 25.2, sz);
    ropes.forEach((m) => {
      const top = 25;
      const bot = sy + 0.7;
      m.scale.y = top - bot;
      m.position.set(CRANE_X + m.userData.x, (top + bot) / 2, sz + m.userData.z);
    });
  }
  return { port, update, ocean, ship };
}
