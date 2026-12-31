/*
 * What covers the picture between two scenes, drawn over finished frames so both sides share it:
 * 'pith'  crumbs of cocopeat pour down until nothing else is visible, then run off the bottom
 * 'iris'  a round opening through which the first picture of the next clip appears: intro -> hero
 * 'wave'  a wave behind which the clip itself comes up over the last picture of the clip before: sea -> product
 * k: 0 nothing .. 1 covered .. 2 gone again. Below: clip -> (progress) => [kind, k, picture on the other side]
 * No picture is ever one flat colour: what a curtain uncovers is always a scene
 */
import { ss } from './scene/utils.js';
export const CURTAIN = {
  intro: (u) => ['iris', ss(0.76, 0.97, u), 'hero/first'],
  origin: (u) => ['pith', 0.88 * ss(0.87, 1, u)],
  pour: (u) => ['pith', u < 0.17 ? 1.2 + 0.8 * Math.pow(u / 0.17, 1.2) : 0],
  product: (u) => ['wave', ss(-0.02, 0.17, u), 'sea/last'],
};
const KIND = { pith: 0, iris: 1, wave: 2 };
export function createCurtain(w, h) {
  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  const gl = c.getContext('webgl2', { alpha: true, premultipliedAlpha: true, preserveDrawingBuffer: true });
  const sh = (t, s) => { const o = gl.createShader(t); gl.shaderSource(o, s); gl.compileShader(o); if (!gl.getShaderParameter(o, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(o)); return o; };
  const p = gl.createProgram();
  gl.attachShader(p, sh(gl.VERTEX_SHADER, '#version 300 es\nvoid main(){ vec2 q = vec2(gl_VertexID & 1, gl_VertexID >> 1) * 4. - 1.; gl_Position = vec4(q, 0., 1.); }'));
  gl.attachShader(p, sh(gl.FRAGMENT_SHADER, `#version 300 es
  precision highp float; uniform vec2 R; uniform float k; uniform int kind; out vec4 o;
  vec3 h3(vec2 p){ vec3 q = fract(vec3(p.xyx) * vec3(.1031,.1030,.0973)); q += dot(q, q.yxz + 33.33); return fract((q.xxy + q.yzz) * q.zyx); }
  float n(vec2 p){ vec2 i = floor(p), f = fract(p); f = f*f*(3.-2.*f); return mix(mix(h3(i).x, h3(i+vec2(1,0)).x, f.x), mix(h3(i+vec2(0,1)).x, h3(i+vec2(1,1)).x, f.x), f.y); }
  void main(){
    vec2 u = gl_FragCoord.xy / R.y; float y = u.y;
    if (kind == 1) { // round, from the middle
      vec2 q = gl_FragCoord.xy / R - .5; float d = length(q * vec2(R.x / R.y, 1.)); float rad = k * 1.25 * length(vec2(R.x / R.y, 1.)) * .5;
      float e = rad + .09 * rad * sin(atan(q.y, q.x) * 7.) * (1. - k); float a = k <= 0. ? 0. : smoothstep(e, e - .004, d); o = vec4(vec3(122., 74., 41.) / 255. * a, a); return; }
    if (kind == 2) {
      float w = .035 * sin(u.x * 5.5 + k * 3.) + .02 * sin(u.x * 12. - k * 5.); float a = smoothstep(.003, -.003, y - (k * 1.16 - .08 + w));
      if (k <= 0.) a = 0.; if (k >= 1.) a = 1.; vec3 c = vec3(241., 243., 224.) / 255.;
      float a2 = k <= 0. || k >= 1. ? 0. : smoothstep(.003, -.003, y - (k * 1.16 - .035 + w * 1.3)) * .55; float A = a + a2 * (1. - a); o = vec4(c * A, A); return; }
    // pith: covers from the top, leaves at the bottom. Crumbs of three sizes, each with its own light side
    float run = k * 2.1; vec4 acc = vec4(0.);
    float body = 1. - smoothstep(-.12, .12, abs(k - 1.) * 1.9 - .75 + (k < 1. ? (1. - y) : y) * .8 - .32 + .3 * (n(u * 5. + vec2(0., run * 3.)) - .5));
    for (int L = 0; L < 5; L++) {
      float S = float[5](150., 95., 60., 36., 20.)[L]; vec2 q = vec2(u.x, u.y + run * (.8 + .22 * float(L))) * S; q.x += float(L) * 7.3;
      vec2 id = floor(q); vec4 best = vec4(0.);
      for (int j = -1; j <= 1; j++) for (int i = -1; i <= 1; i++) {
        vec2 g = id + vec2(i, j); vec3 r = h3(g + float(L) * 57.); float here = step(r.z, clamp(body * (L < 3 ? 1.5 : .8) + (body > .02 ? .06 : 0.), 0., 1.));
        vec2 d = q - g - .5 - (r.xy - .5) * .8; float an = r.x * 6.28; d = mat2(cos(an), -sin(an), sin(an), cos(an)) * d; d.y *= 1.35 + r.y;
        float rr = (.34 + .34 * r.y) * (1. + .22 * sin(atan(d.y, d.x) * 4. + r.z * 9.)); float a = here * smoothstep(rr, rr - (L > 2 ? .3 : .16), length(d));
        vec3 tone = mix(vec3(.2,.12,.066), vec3(.47,.3,.17), fract(r.x * 7. + r.y * 3.)); float lit = .72 + .55 * clamp((d.y - d.x) / rr * .5 + .35, 0., 1.);
        if (a > best.a) best = vec4(tone * lit, a); }
      acc = vec4(mix(acc.rgb, best.rgb, best.a), max(acc.a, best.a)); }
    float a0 = smoothstep(.55, .95, body); vec3 bg = vec3(.17,.1,.055) * (.8 + .5 * n(u * 60. + vec2(0., run * 60.)));
    vec3 c = mix(bg, acc.rgb, acc.a); float A = max(a0, acc.a); if (k <= 0. || k >= 2.) A = 0.; o = vec4(c * A, A); }`));
  gl.linkProgram(p);
  if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(p));
  gl.useProgram(p);
  const U = (x) => gl.getUniformLocation(p, x);
  gl.uniform2f(U('R'), w, h);
  return (kind, k) => { gl.uniform1i(U('kind'), KIND[kind]); gl.uniform1f(U('k'), k); gl.drawArrays(gl.TRIANGLES, 0, 3); return c; };
}
