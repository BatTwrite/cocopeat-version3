/*
 * The painted surfaces: block, wrapped pack, cartons, containers, belt, film. Plain 2D canvas and
 * no three.js, so all of it can run in a worker (paint.worker.js) while the page builds the rest.
 */
import { rng } from './curve.js';
import { TUNE } from './tune.js';
import { alpha } from '../palette.js';

export const HEAD = '"Plus Jakarta Sans Variable", "Plus Jakarta Sans", system-ui, sans-serif';
export function canvas(w, h) {
  const c = typeof document === 'undefined' ? new OffscreenCanvas(w, h) : document.createElement('canvas');
  c.width = w;
  c.height = h;
  return [c, c.getContext('2d', { willReadFrequently: true })];
}
/** The logo as a one-colour stencil. */
export function tinted(logo, color) {
  const [c, g] = canvas(logo.width, logo.height);
  g.drawImage(logo, 0, 0);
  g.globalCompositeOperation = 'source-in';
  g.fillStyle = color;
  g.fillRect(0, 0, c.width, c.height);
  return c;
}

/** Height (red channel of a canvas) -> tangent-space normal map. */
export function normalFrom(c, strength, wrap = false) {
  const { width: w, height: h } = c;
  const src = c.getContext('2d').getImageData(0, 0, w, h).data;
  const [o, g] = canvas(w, h);
  const out = g.createImageData(w, h);
  const d = out.data;
  const at = (x, y) => {
    if (wrap) {
      x = (x + w) % w;
      y = (y + h) % h;
    } else {
      x = x < 0 ? 0 : x >= w ? w - 1 : x;
      y = y < 0 ? 0 : y >= h ? h - 1 : y;
    }
    return src[(y * w + x) * 4];
  };
  const s = strength / 255;
  for (let y = 0, i = 0; y < h; y++)
    for (let x = 0; x < w; x++, i += 4) {
      const nx = (at(x - 1, y) - at(x + 1, y)) * s;
      const ny = (at(x, y + 1) - at(x, y - 1)) * s;
      const l = 127.5 / Math.sqrt(nx * nx + ny * ny + 1);
      d[i] = 127.5 + nx * l;
      d[i + 1] = 127.5 + ny * l;
      d[i + 2] = 127.5 + l;
      d[i + 3] = 255;
    }
  g.putImageData(out, 0, 0);
  return o;
}

const pick = (a, r) => a[(r() * a.length) | 0];
const grey = (v, a = 1) => `rgba(${v},${v},${v},${a})`;

/*
 * The cocopeat block, painted fibre by fibre into three layers at once:
 * colour, height (bump) and wetness. Upper half of the sheet = the four sides,
 * lower half = top and bottom. See `blockGeometry` for the matching UVs.
 */
export function blockSheets(S) {
  const B = TUNE.block;
  const r = rng(77);
  const [cA, A] = canvas(S, S);
  const [cH, H] = canvas(S, S);
  const [cW, W] = canvas(S / 4, S / 4);
  A.fillStyle = B.base;
  A.fillRect(0, 0, S, S);
  H.fillStyle = grey(118);
  H.fillRect(0, 0, S, S);
  W.fillStyle = '#000';
  W.fillRect(0, 0, S / 4, S / 4);
  const u = S / 2048; // stroke sizes are given for a 2048 sheet
  const blob = (g, x, y, rad, c0, c1) => {
    const q = g.createRadialGradient(x, y, 0, x, y, rad);
    q.addColorStop(0, c0);
    q.addColorStop(1, c1);
    g.fillStyle = q;
    g.fillRect(x - rad, y - rad, rad * 2, rad * 2);
  };

  for (const side of [true, false]) {
    for (const g of [A, H]) {
      g.save();
      g.beginPath();
      g.rect(0, side ? 0 : S / 2, S, S / 2);
      g.clip();
      g.translate(0, side ? 0 : S / 2);
      if (!side) g.scale(1, 0.5); // the top is square but only gets half the sheet
      g.lineCap = 'round';
    }
    const HH = side ? S / 2 : S;
    // Uneven colour from different husks: dark chocolate, tan, red-brown
    for (let i = 0; i < 90; i++) {
      const c = pick(['60,36,20', '94,62,38', '88,44,26', '24,14,9', '20,12,8', '112,80,50'], r);
      blob(A, r() * S, r() * HH, (60 + r() * 260) * u, `rgba(${c},.34)`, `rgba(${c},0)`);
    }
    for (let i = 0; i < 60; i++) {
      const v = r() > 0.5 ? 170 : 60;
      blob(H, r() * S, r() * HH, (50 + r() * 200) * u, grey(v, 0.3), grey(v, 0));
    }
    // Horizontal compression layers on the sides
    if (side)
      for (let y = 14 * u; y < HH; y += (22 + r() * 44) * u) {
        const ph = r() * 9;
        const amp = (3 + r() * 6) * u;
        const deep = r();
        for (const [g, c, w, dy] of [
          [A, `rgba(14,8,5,${0.25 + deep * 0.4})`, 2 + deep * 5, 0],
          [H, grey(24, 0.35 + deep * 0.5), 2 + deep * 6, 0],
          [A, 'rgba(150,112,72,.16)', 6, 7],
          [H, grey(210, 0.22), 8, 8],
        ]) {
          g.strokeStyle = c;
          g.lineWidth = w * u;
          g.beginPath();
          for (let x = -20; x <= S + 20; x += 24 * u) {
            const yy = y + dy * u + Math.sin(x / (170 * u) + ph) * amp + Math.sin(x / (47 * u) + ph * 3) * amp * 0.45;
            // Layers fade in and out rather than running edge to edge
            if (Math.sin(x / (260 * u) + ph * 5) > -0.55) g.lineTo(x, yy);
            else g.moveTo(x, yy);
          }
          g.stroke();
        }
      }
    // Pith grains
    for (let i = 0; i < 30000; i++) {
      const x = r() * S;
      const y = r() * HH;
      const s = (1.5 + r() * r() * 9) * u;
      const sh = s * (0.5 + r() * 0.7);
      A.globalAlpha = 0.35 + r() * 0.55;
      A.fillStyle = pick(B.grains, r);
      A.fillRect(x, y, s, sh);
      H.fillStyle = grey((60 + r() * 150) | 0, 0.6);
      H.fillRect(x, y, s, sh);
    }
    A.globalAlpha = 1;
    // Compressed fibre strands: a dark gap under each, then the strand itself
    const strands = side ? 5200 : 6400;
    for (let i = 0; i < strands; i++) {
      const long = i % 9 === 0;
      const L = (long ? 90 + r() * 190 : 16 + r() * 70) * u;
      const a = side ? (r() - 0.5) * (r() > 0.75 ? 2.6 : 0.55) : r() * 6.283;
      const x = r() * S;
      const y = r() * HH;
      const bend = (r() - 0.5) * L * 0.5;
      const w = (0.7 + r() * (long ? 1.9 : 1.5)) * u;
      const x2 = x + Math.cos(a) * L;
      const y2 = y + Math.sin(a) * L;
      const mx = (x + x2) / 2 - Math.sin(a) * bend;
      const my = (y + y2) / 2 + Math.cos(a) * bend;
      const line = (g, c, lw, o) => {
        g.strokeStyle = c;
        g.lineWidth = lw;
        g.beginPath();
        g.moveTo(x, y + o);
        g.quadraticCurveTo(mx, my + o, x2, y2 + o);
        g.stroke();
      };
      line(A, 'rgba(12,7,4,.5)', w * 1.7, 1.6 * u);
      line(H, grey(20, 0.45), w * 1.7, 1.6 * u);
      A.globalAlpha = 0.55 + r() * 0.45;
      line(A, pick(B.fibres, r), w, 0);
      A.globalAlpha = 1;
      line(H, grey((170 + r() * 80) | 0, 0.9), w, 0);
    }
    // Cracks
    for (let i = 0; i < (side ? 9 : 6); i++) {
      let x = r() * S;
      let y = r() * HH;
      let a = side ? (r() - 0.5) * 0.7 : r() * 6.283;
      for (let s = 0; s < 14 + r() * 16; s++) {
        const nx = x + Math.cos(a) * 15 * u;
        const ny = y + Math.sin(a) * 15 * u;
        const w = (1 + 4 * Math.sin((s / 28) * Math.PI)) * u;
        for (const [g, c] of [[A, 'rgba(9,5,3,.85)'], [H, grey(0, 0.9)]]) {
          g.strokeStyle = c;
          g.lineWidth = w;
          g.beginPath();
          g.moveTo(x, y);
          g.lineTo(nx, ny);
          g.stroke();
        }
        x = nx;
        y = ny;
        a += (r() - 0.5) * 1.1;
      }
    }
    // Loose dry dust, thickest along the top edge
    for (let i = 0; i < (side ? 2600 : 3000); i++) {
      const x = r() * S;
      const y = side ? Math.pow(r(), 5) * HH * 0.5 : r() * HH;
      const s = (1 + r() * 3) * u;
      A.fillStyle = `rgba(${pick(['168,132,92', '140,104,68', '120,72,46'], r)},${0.35 + r() * 0.45})`;
      A.fillRect(x, y, s, s);
      H.fillStyle = grey(215, 0.6);
      H.fillRect(x, y, s, s);
    }
    A.restore();
    H.restore();
    // Damp patches: darker, a touch smoother
    for (let i = 0; i < 7; i++) {
      const x = r() * S;
      const y = (side ? 0 : S / 2) + r() * (S / 2);
      const rad = (90 + r() * 170) * u;
      A.save();
      A.beginPath();
      A.rect(0, side ? 0 : S / 2, S, S / 2);
      A.clip();
      blob(A, x, y, rad, 'rgba(10,6,3,.5)', 'rgba(10,6,3,0)');
      A.restore();
      blob(W, x / 4, y / 4, rad / 4, 'rgba(255,255,255,.8)', 'rgba(255,255,255,0)');
    }
  }
  return { cA, cH, cW };
}

/** Occlusion (R) + roughness (G) from height and wetness. */
function ormFrom(cH, cW, S) {
  const [c, g] = canvas(S, S);
  g.imageSmoothingEnabled = true;
  g.drawImage(cH, 0, 0, S, S);
  const im = g.getImageData(0, 0, S, S);
  const [w, wg] = canvas(S, S);
  wg.drawImage(cW, 0, 0, S, S);
  const wet = wg.getImageData(0, 0, S, S).data;
  const d = im.data;
  for (let i = 0; i < d.length; i += 4) {
    const h = d[i] / 255;
    d[i] = 255 * Math.min(1, 0.45 + h * 0.95);
    d[i + 1] = 255 * (1 - 0.1 * (wet[i] / 255) - 0.03 * h);
    d[i + 2] = 0;
    d[i + 3] = 255;
  }
  g.putImageData(im, 0, 0);
  w.width = 0;
  return c;
}

/** Film creases: long soft ridges pulled from the corners and edges. */
function creases(g, S, n, r) {
  g.lineCap = 'round';
  for (let i = 0; i < n; i++) {
    const top = i % 2 === 0;
    const y0 = top ? 0 : S / 2;
    const corner = r() > 0.45;
    const x = corner ? (r() > 0.5 ? r() * S * 0.1 : S - r() * S * 0.1) : r() * S;
    const y = y0 + (corner ? (r() > 0.5 ? 0 : S / 2) : r() * (S / 2));
    const tx = S / 2 + (r() - 0.5) * S * 0.9;
    const ty = y0 + S / 4 + (r() - 0.5) * S * 0.42;
    const k = 0.2 + r() * 0.5;
    const w = (1.5 + r() * 7) * (S / 2048);
    for (const [c, lw, o] of [[grey(0, 0.18), w * 2.6, w], [grey(255, 0.16), w * 1.8, 0], [grey(255, 0.3), w * 0.7, 0]]) {
      g.strokeStyle = c;
      g.lineWidth = lw;
      g.beginPath();
      g.moveTo(x, y + o);
      g.quadraticCurveTo(x + (tx - x) * k * 0.5 + (r() - 0.5) * 60, y + (ty - y) * k * 0.5, x + (tx - x) * k, y + (ty - y) * k + o);
      g.stroke();
    }
  }
}

export function drawBarcode(g, x, y, w, h, seed = 9) {
  const r = rng(seed);
  const end = x + w;
  while (x < end) {
    const b = (1 + r() * 4) * (w / 260);
    g.fillRect(x, y, b, h);
    x += b + (1.5 + r() * 3) * (w / 260);
  }
}

/** Shrink-wrapped block: the same cocopeat under clear film, with a printed paper band. */
function wrapSheets(base, logo, S) {
  const { brand, product, wrap, label } = TUNE;
  const r = rng(31);
  const [cA, A] = canvas(S, S);
  const [cH, H] = canvas(S, S);
  const [cR, R] = canvas(S / 2, S / 2); // G roughness, B unused, R clearcoat
  A.drawImage(base.cA, 0, 0, S, S);
  A.fillStyle = 'rgba(190,196,186,.03)'; // film haze
  A.fillRect(0, 0, S, S);
  H.fillStyle = grey(128);
  H.fillRect(0, 0, S, S);
  H.globalAlpha = 0.16;
  H.drawImage(base.cH, 0, 0, S, S); // the block's own relief, softened by the film
  H.globalAlpha = 1;
  const ch = (v) => Math.round(v * 255);
  R.fillStyle = `rgb(255,${ch(wrap.filmRoughness)},0)`;
  R.fillRect(0, 0, S / 2, S / 2);

  // Paper band round the four sides
  const y0 = S * 0.09;
  const h = S * 0.31;
  const y1 = y0 + h;
  A.fillStyle = 'rgba(8,5,3,.45)';
  A.fillRect(0, y0 - S * 0.004, S, h + S * 0.012);
  A.fillStyle = label.paper;
  A.fillRect(0, y0, S, h);
  H.fillStyle = grey(176);
  H.fillRect(0, y0, S, h);
  R.fillStyle = `rgb(${ch(0.18)},${ch(wrap.paperRoughness)},0)`;
  R.fillRect(0, y0 / 2, S / 2, h / 2);
  for (let i = 0; i < 5000; i++) {
    A.fillStyle = r() > 0.5 ? 'rgba(120,96,60,.10)' : 'rgba(255,252,240,.16)';
    A.fillRect(r() * S, y0 + r() * h, 1 + r() * 9 * (S / 2048), 1 + r() * 2);
  }
  A.fillStyle = label.band;
  A.fillRect(0, y0, S, h * 0.07);
  A.fillRect(0, y1 - h * 0.07, S, h * 0.07);
  A.fillStyle = label.print;
  A.fillRect(0, y0 + h * 0.07, S, h * 0.014);
  A.fillRect(0, y1 - h * 0.084, S, h * 0.014);
  const ls = h * 0.66;
  const lx = S * 0.06;
  A.fillStyle = label.tile;
  A.fillRect(lx, y0 + h * 0.17, ls, ls);
  A.drawImage(logo, lx + ls * 0.13, y0 + h * 0.17 + ls * 0.13, ls * 0.74, ls * 0.74);
  const tx = lx + ls + S * 0.035;
  A.textBaseline = 'alphabetic';
  const fit = (s, weight, px, max) => {
    A.font = `${weight} ${px}px ${HEAD}`;
    const w = A.measureText(s).width;
    if (w > max) A.font = `${weight} ${(px * max) / w}px ${HEAD}`;
  };
  A.fillStyle = label.print;
  fit(brand, 800, h * 0.33, S * 0.66);
  A.fillText(brand, tx, y0 + h * 0.45);
  fit(product, 700, h * 0.165, S * 0.6);
  A.fillStyle = label.small;
  A.fillText(product, tx, y0 + h * 0.65);
  A.fillStyle = label.small;
  A.font = `600 ${h * 0.07}px ${HEAD}`;
  A.fillText('100% natural coir pith  ·  Product of India', tx, y0 + h * 0.82);
  A.fillStyle = label.small;
  drawBarcode(A, S * 0.8, y0 + h * 0.72, S * 0.13, h * 0.15);
  // Ink rub and folds on the paper
  for (let i = 0; i < 700; i++) {
    A.fillStyle = alpha(label.paper, 0.35);
    A.fillRect(r() * S, y0 + r() * h, 1 + r() * 14 * (S / 2048), 1 + r());
  }
  creases(H, S, 150, r);
  // White glints sit in the film, not on the paper, so tint creases lightly in colour too
  A.save();
  A.globalAlpha = 0.08;
  A.globalCompositeOperation = 'screen';
  creases(A, S, 60, rng(31));
  A.restore();
  // Film seam across the top
  H.fillStyle = grey(210, 0.8);
  H.fillRect(S * 0.49, S / 2, S * 0.02, S / 2);
  A.fillStyle = 'rgba(214,220,208,.18)';
  A.fillRect(S * 0.49, S / 2, S * 0.02, S / 2);
  return { cA, cH, cR };
}

/** Kraft carton: print, tape seam, flutes, scuffs. */
function cartonSheets(logo) {
  const { label } = TUNE;
  const S = 512;
  const r = rng(12);
  const [c, g] = canvas(S, S);
  const [hC, h] = canvas(S, S);
  g.fillStyle = '#a8825a'; // natural kraft
  g.fillRect(0, 0, S, S);
  h.fillStyle = grey(128);
  h.fillRect(0, 0, S, S);
  for (let x = 0; x < S; x += 4) {
    g.fillStyle = `rgba(70,46,26,${0.04 + r() * 0.05})`;
    g.fillRect(x, 0, 2, S);
    h.fillStyle = grey(110 + ((r() * 14) | 0), 0.5);
    h.fillRect(x, 0, 2, S);
  }
  for (let i = 0; i < 1600; i++) {
    g.fillStyle = r() > 0.5 ? 'rgba(60,38,20,.13)' : 'rgba(220,186,140,.13)';
    g.fillRect(r() * S, r() * S, 1 + r() * 12, 1);
  }
  g.fillStyle = label.print;
  g.textAlign = 'center';
  g.font = `800 70px ${HEAD}`;
  g.fillText(TUNE.brand, S / 2, 330);
  g.font = `700 30px ${HEAD}`;
  g.fillText(TUNE.product, S / 2, 376);
  g.fillStyle = label.paper;
  g.beginPath();
  g.arc(S / 2, 170, 82, 0, 7);
  g.fill();
  g.drawImage(logo, S / 2 - 62, 108, 124, 124);
  g.fillStyle = label.print;
  drawBarcode(g, 330, 420, 140, 46);
  // Tape
  g.fillStyle = 'rgba(196,160,108,.75)';
  g.fillRect(0, 34, S, 44);
  g.fillStyle = 'rgba(52,32,16,.55)';
  g.fillRect(0, 55, S, 2);
  h.fillStyle = grey(180);
  h.fillRect(0, 34, S, 44);
  // Dents
  for (let i = 0; i < 26; i++) {
    const x = r() * S;
    const y = r() * S;
    h.strokeStyle = grey(r() > 0.5 ? 60 : 200, 0.4);
    h.lineWidth = 2 + r() * 7;
    h.beginPath();
    h.moveTo(x, y);
    h.lineTo(x + (r() - 0.5) * 150, y + (r() - 0.5) * 90);
    h.stroke();
  }
  g.strokeStyle = 'rgba(48,30,16,.55)';
  g.lineWidth = 7;
  g.strokeRect(0, 0, S, S);
  return { c, hC };
}

/** Shipping container sides and door end, for the stacks. */
function containerSheets() {
  const mk = (door) => {
    const W = door ? 256 : 1024;
    const H = 256;
    const [c, g] = canvas(W, H);
    const [hC, h] = canvas(W, H);
    const r = rng(door ? 5 : 6);
    g.fillStyle = '#f2f2f2';
    g.fillRect(0, 0, W, H);
    h.fillStyle = grey(200);
    h.fillRect(0, 0, W, H);
    if (!door) {
      const n = 38;
      for (let i = 0; i < n; i++) {
        const p = W / n;
        const x = i * p;
        const q = h.createLinearGradient(x, 0, x + p, 0);
        [[0, 210], [0.28, 210], [0.48, 40], [0.78, 40], [1, 210]].forEach(([k, v]) => q.addColorStop(k, grey(v)));
        h.fillStyle = q;
        h.fillRect(x, 14, p + 1, H - 28);
        g.fillStyle = 'rgba(0,0,0,.2)'; // occlusion in the troughs
        g.fillRect(x + p * 0.42, 14, p * 0.42, H - 28);
      }
    } else {
      g.strokeStyle = 'rgba(0,0,0,.6)';
      g.lineWidth = 4;
      g.strokeRect(10, 10, W / 2 - 11, H - 20);
      g.strokeRect(W / 2 + 1, 10, W / 2 - 11, H - 20);
      for (const x of [44, 92, 164, 212]) {
        g.fillStyle = 'rgba(0,0,0,.45)';
        g.fillRect(x + 5, 10, 4, H - 20);
        g.fillStyle = '#c9ccca';
        g.fillRect(x, 10, 6, H - 20);
        h.fillStyle = grey(255);
        h.fillRect(x, 10, 7, H - 20);
        for (const y of [20, 120, 226]) {
          g.fillStyle = '#6d6f70';
          g.fillRect(x - 7, y, 20, 9);
        }
      }
    }
    // Rails, posts, corner castings
    g.fillStyle = 'rgba(20,20,20,.3)';
    for (const q of [[0, 0, W, 12], [0, H - 13, W, 13], [0, 0, 9, H], [W - 9, 0, 9, H]]) g.fillRect(...q);
    g.fillStyle = 'rgba(16,16,16,.7)';
    for (const x of [0, W - 18]) for (const y of [0, H - 16]) g.fillRect(x, y, 18, 16);
    // Rust runs, heavier low down
    for (let i = 0; i < (door ? 16 : 60); i++) {
      const x = r() * W;
      const y = r() > 0.35 ? H - 13 - r() * 60 : r() * H;
      const L = 8 + r() * 55;
      const q = g.createLinearGradient(0, y, 0, y + L);
      q.addColorStop(0, `rgba(84,38,18,${0.2 + r() * 0.4})`);
      q.addColorStop(1, 'rgba(84,38,18,0)');
      g.fillStyle = q;
      g.fillRect(x, y, 1 + r() * 4, L);
    }
    g.fillStyle = 'rgba(245,247,248,.92)';
    g.font = `700 ${door ? 13 : 20}px ${HEAD}`;
    g.fillText('GHWU 418' + (door ? '' : ' 206 4'), W * (door ? 0.55 : 0.82), 40);
    g.font = `600 ${door ? 9 : 13}px ${HEAD}`;
    g.fillText('45G1', W * (door ? 0.55 : 0.93), 58);
    return { map: c, normalMap: normalFrom(hC, door ? 3 : 4) };
  };
  return { side: mk(false), door: mk(true) };
}

function beltSheet() {
  const S = 512;
  const r = rng(3);
  const [c, g] = canvas(S, S);
  const [hC, h] = canvas(S, S);
  g.fillStyle = TUNE.surface.belt;
  g.fillRect(0, 0, S, S);
  h.fillStyle = grey(110);
  h.fillRect(0, 0, S, S);
  for (let y = 0; y < S; y += 8)
    for (let x = (y / 8) % 2 ? 0 : 4; x < S; x += 8) {
      h.fillStyle = grey(165);
      h.fillRect(x, y, 4, 4);
      g.fillStyle = 'rgba(90,94,96,.2)';
      g.fillRect(x, y, 4, 4);
    }
  for (let i = 0; i < 1500; i++) {
    g.fillStyle = `rgba(${pick(['112,78,50', '84,52,32', '140,130,116', '10,10,10'], r)},${0.1 + r() * 0.25})`;
    g.fillRect(r() * S, r() * S, 1 + r() * (r() > 0.93 ? 60 : 5), 1 + r() * 2.5);
  }
  // Vulcanised splice, so the travel is easy to see
  g.fillStyle = 'rgba(6,6,6,.7)';
  g.fillRect(40, 0, 5, S);
  g.fillStyle = 'rgba(130,132,130,.35)';
  g.fillRect(46, 0, 3, S);
  h.fillStyle = grey(40);
  h.fillRect(40, 0, 5, S);
  return { map: c, normalMap: normalFrom(hC, 2.5, true) };
}

/** Crinkled stretch film for pallets. */
function stretchSheet() {
  const S = 512;
  const r = rng(8);
  const [c, g] = canvas(S, S);
  g.fillStyle = grey(128);
  g.fillRect(0, 0, S, S);
  for (let i = 0; i < 150; i++) {
    const y = r() * S;
    g.strokeStyle = grey(r() > 0.5 ? 235 : 30, 0.3);
    g.lineWidth = 1 + r() * 8;
    g.beginPath();
    g.moveTo(-10, y);
    g.bezierCurveTo(S * 0.3, y + (r() - 0.5) * 90, S * 0.6, y + (r() - 0.5) * 90, S + 10, y);
    g.stroke();
  }
  return normalFrom(c, 5, true);
}

/** Every sheet, one at a time: `give(name, canvas)` is called as each is finished. S: size of the block and pack sheets. */
export function paintSheets(logo, S, give) {
  const base = blockSheets(S);
  give('blockMap', base.cA);
  give('blockNormal', normalFrom(base.cH, 3.2));
  give('blockOrm', ormFrom(base.cH, base.cW, S / 2));
  const wrap = wrapSheets(base, logo, S);
  give('wrapMap', wrap.cA);
  give('wrapNormal', normalFrom(wrap.cH, 3.4));
  give('wrapRough', wrap.cR);
  const carton = cartonSheets(logo);
  give('cartonMap', carton.c);
  give('cartonNormal', normalFrom(carton.hC, 2));
  const box = containerSheets();
  give('sideMap', box.side.map);
  give('sideNormal', box.side.normalMap);
  give('doorMap', box.door.map);
  give('doorNormal', box.door.normalMap);
  const belt = beltSheet();
  give('beltMap', belt.map);
  give('beltNormal', belt.normalMap);
  give('stretch', stretchSheet());
}
