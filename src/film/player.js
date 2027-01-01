/*
 * Draws the film on one canvas, one whole frame at a time, and only when the frame changes.
 *
 * All frames decoded at full size would take over 2 GB of memory, more than a phone has. So the loader
 * decodes every frame once and keeps a small copy of each (`small`), and full-size frames are decoded off
 * the main thread around the current place. If scrolling outruns that, the small copy is shown for a
 * moment: the picture is always the right one and never waits.
 */
const SMALL = 0.25; // size of the small copies, as a share of the frame

/*
 * `over` lies on `canvas` and holds the next frame. Between two frames that differ little only its opacity
 * changes, which costs no drawing. Frames that differ a lot are switched, because blending would show double edges.
 */
export function createPlayer(canvas, over, hold, { phone }) {
  const g = canvas.getContext('2d', { alpha: false });
  const g2 = over.getContext('2d', { alpha: false });
  const AHEAD = phone ? 9 : 16;
  const BEHIND = phone ? 4 : 8;
  const JOBS = Math.max(2, Math.min(phone ? 4 : 6, (navigator.hardwareConcurrency || 4) - 1));
  const MAX_DPR = 2;
  const MAX_WIDE = 1440; // pixels of the canvas
  let set = null;
  let blobs = []; // compressed frames
  let still = []; // 0, or place in the clip (0..1] of a clip that is one still picture
  let big = []; // decoded frames near the current one
  let small = [];
  let state = new Uint8Array(0); // 0 nothing, 1 being decoded, 2 ready, 3 broken
  let starts = {};
  let total = 0;
  let stale = new Uint8Array(0);
  let jobs = 0;
  let era = 0;
  let at = 0;
  let dir = 1;
  let rush = false; // scrolling so fast that no single frame can be seen: small copies do, decoding waits
  let lo = 0; // range that holds decoded frames
  let hi = -1;
  let soft = new Uint8Array(0); // 1: may be blended with the frame after it
  let cut = new Uint8Array(0); // 1: last frame of a clip. It always fades into the next one, however different
  let top = -1; // frame on `over`
  let topBig = false;
  let topMix = 0;
  let drawn = -1;
  let drawnBig = false;
  let sx = 0, sy = 0, sw = 1, sh = 1; // part of the frame that covers the screen
  let scale = 1;
  const waits = [];
  const stats = { drawn: 0, late: 0, decodeMs: 0, decoded: 0, smallShown: 0 };

  function drop() {
    for (const b of big) b?.close();
    for (const b of small) b?.close();
  }
  function use(next) {
    era++;
    drop();
    set = next;
    blobs = [];
    still = [];
    starts = {};
    for (const c of set.clips) {
      starts[c.id] = { at: blobs.length, n: c.count };
      for (let k = 0; k < c.count; k++) {
        blobs.push(c.frames ? c.frames[k] : c.still); // a clip that did not load is one still, moved slowly
        still.push(c.frames ? 0 : (k + 1) / c.count);
      }
    }
    total = blobs.length;
    soft = new Uint8Array(total);
    for (const c of set.clips) if (c.frames && c.soft) for (let k = 0; k < c.soft.length; k++) soft[starts[c.id].at + k] = +c.soft[k];
    cut = new Uint8Array(total);
    for (const c of set.clips.slice(0, -1)) cut[starts[c.id].at + c.count - 1] = 1;
    top = -1;
    big = new Array(total).fill(null);
    small = new Array(total).fill(null);
    state = new Uint8Array(total);
    stale = new Uint8Array(total);
    jobs = 0;
    lo = 0;
    hi = -1;
    at = 0;
    drawn = -1;
    fit();
  }

  async function decode(i) {
    const mine = era;
    state[i] = 1;
    jobs++;
    const t0 = performance.now();
    let b = null;
    try { b = await createImageBitmap(blobs[i]); } catch { /* counted as broken below */ }
    if (mine !== era) { b?.close(); return; }
    jobs--;
    if (stale[i]) { stale[i] = 0; state[i] = 0; b?.close(); pump(); return; }
    if (b) {
      stats.decodeMs += performance.now() - t0;
      stats.decoded++;
      big[i] = b;
      state[i] = 2;
      if (i < lo || hi < lo) lo = i;
      if (i > hi) hi = i;
      if (i === at && drawn >= 0) paint(); // the sharp picture replaces the small one
    } else state[i] = 3;
    for (let n = waits.length - 1; n >= 0; n--) if (waits[n]()) waits.splice(n, 1);
    pump();
  }
  const want = (i) => { if (i >= 0 && i < total && state[i] === 0 && jobs < JOBS) decode(i); };
  /** Decodes what comes next, nearest first, and lets go of what is far away. */
  function pump() {
    if (!set) return;
    const fwd = dir > 0 ? AHEAD : BEHIND;
    const back = dir > 0 ? BEHIND : AHEAD;
    const from = at - back - 3;
    const to = at + fwd + 3;
    for (; lo < from && lo <= hi; lo++) free(lo);
    for (; hi > to && hi >= lo; hi--) free(hi);
    if (rush && small[at]) return;
    want(at);
    const most = Math.max(fwd, back);
    for (let d = 1; d <= most && jobs < JOBS; d++) {
      if (d <= AHEAD) want(at + dir * d);
      if (d <= BEHIND) want(at - dir * d);
    }
  }
  function free(i) {
    if (state[i] !== 2) return;
    big[i].close();
    big[i] = null;
    state[i] = 0;
  }

  function fit() {
    if (!set) return;
    const W = canvas.clientWidth || window.innerWidth;
    const H = canvas.clientHeight || window.innerHeight;
    sw = Math.min(set.w, (set.h * W) / H);
    sh = Math.min(set.h, (set.w * H) / W);
    sx = (set.w - sw) / 2;
    sy = (set.h - sh) / 2;
    // Never more pixels than the frame has: the graphics chip does the rest of the enlarging
    const cw = Math.max(2, Math.round(Math.min(W * Math.min(window.devicePixelRatio || 1, MAX_DPR), sw, MAX_WIDE) * scale));
    const ch = Math.max(2, Math.round((cw * sh) / sw));
    if (canvas.width === cw && canvas.height === ch) return;
    canvas.width = over.width = cw;
    canvas.height = over.height = ch;
    top = -1;
    fade(0);
    if (drawn >= 0) { drawn = -1; paint(); }
  }
  function fade(m) {
    m = m < 0.02 ? 0 : m > 0.98 ? 1 : m;
    if (Math.abs(m - topMix) < 0.012 && m !== 0 && m !== 1) return;
    if (m !== topMix) { topMix = m; over.style.opacity = m; }
  }
  function paint() {
    const full = state[at] === 2;
    const b = full ? big[at] : small[at];
    if (!b) { stats.late++; return; } // the last picture stays
    if (!full) stats.smallShown++;
    const f = b.width / set.w; // light copy, small copy and full picture differ in size
    let x = sx, y = sy, w = sw, h = sh;
    if (still[at]) {
      const z = 1 + 0.08 * still[at];
      x += (w - w / z) / 2; y += (h - h / z) / 2; w /= z; h /= z;
    }
    g.drawImage(b, x * f, y * f, w * f, h * f, 0, 0, canvas.width, canvas.height);
    drawn = at;
    drawnBig = full;
    stats.drawn++;
  }

  return {
    use, fit, stats,
    get set() { return set; },
    start: (id) => starts[id],
    /** Shows place p, a frame number with a fraction. speed: frames per second at which the film is moving. */
    seek(p, speed = 0) {
      let i = Math.floor(p);
      const part = p - i;
      const sharp = state[i + 1] === 2 && state[i] === 2;
      const blend = cut[i] === 1 ? !!((big[i] || small[i]) && (big[i + 1] || small[i + 1])) : speed < 45 && soft[i] === 1 && sharp;
      if (!blend && part >= 0.5) i++;
      this.base(i, speed);
      if (!blend) { fade(0); return; }
      if (top !== i + 1 || (!topBig && big[i + 1])) {
        const b = big[i + 1] || small[i + 1];
        const f = b.width / set.w;
        topBig = b === big[i + 1];
        g2.drawImage(b, sx * f, sy * f, sw * f, sh * f, 0, 0, over.width, over.height);
        top = i + 1;
      }
      fade(part);
    },
    base(i, speed) {
      i = i < 0 ? 0 : i >= total ? total - 1 : i;
      if (i === at && drawn === at && (drawnBig || (rush && speed > 55))) return;
      if (i === at && drawn === at) { rush = false; pump(); return; } // slowed down: fetch the sharp picture
      if (i !== at) dir = i > at ? 1 : -1;
      at = i;
      rush = rush ? speed > 55 : speed > 80; // two limits, so it does not switch to and fro
      paint();
      pump();
    },
    /** Exchanges the frames of a whole clip, so that no two qualities are ever mixed inside one. null: back to the light copy. */
    improve(id, frames) {
      const s = starts[id];
      if (still[s.at]) return; // this clip runs on a single still picture
      const list = frames || set.clips.find((c) => c.id === id).frames;
      list.forEach((b, k) => {
        const i = s.at + k;
        blobs[i] = b;
        if (state[i] === 2) free(i);
        else if (state[i] === 1) stale[i] = 1; // the old version is being decoded right now
        if (i === top) top = -1;
      });
      if (at >= s.at && at < s.at + s.n) drawnBig = false;
      pump();
    },
    /** Keeps the picture on the screen while the film goes somewhere else; thaw() fades it out. */
    freeze() {
      if (drawn < 0) return;
      hold.width = canvas.width;
      hold.height = canvas.height;
      const h = hold.getContext('2d', { alpha: false });
      h.drawImage(canvas, 0, 0);
      if (topMix > 0) { h.globalAlpha = topMix; h.drawImage(over, 0, 0); }
      hold.style.transition = 'none';
      hold.style.opacity = 1;
    },
    thaw(ms) {
      hold.style.transition = `opacity ${ms}ms ease-out`;
      hold.style.opacity = 0;
    },
    /** Decodes every frame once and keeps the small copies. Phones keep every second one. */
    async warm(onStep) {
      const mine = era;
      const step = phone ? 2 : 1;
      const opt = { resizeWidth: Math.round(set.w * SMALL), resizeHeight: Math.round(set.h * SMALL), resizeQuality: 'medium' };
      let next = 0;
      let done = 0;
      const n = Math.ceil(total / step);
      await Promise.all(Array.from({ length: JOBS }, async () => {
        while (next < total && mine === era) {
          const i = next;
          next += step;
          let b = null;
          try { b = await createImageBitmap(blobs[i], opt); } catch { /* this frame does without */ }
          if (mine !== era) { b?.close(); return; }
          if (b) for (let k = 0; k < step && i + k < total; k++) small[i + k] = b;
          onStep(++done / n, set.clips.find((c) => i < starts[c.id].at + c.count).id);
        }
      }));
    },
    /** Resolves when the frames from..to are decoded (or known to be broken). */
    ready(from, to, onStep = () => {}, stay = false) {
      if (!stay) at = from;
      if (!stay) dir = 1;
      rush = false;
      pump();
      return new Promise((ok) => {
        const check = () => {
          let n = 0;
          for (let i = from; i <= to; i++) if (state[i] > 1) n++;
          onStep(n / (to - from + 1));
          if (n < to - from + 1) return false;
          ok();
          return true;
        };
        if (!check()) waits.push(check);
      });
    },
    has: (i) => i >= total || state[i] > 1,
    quality(s) { if (s !== scale) { scale = s; fit(); } },
    get mix() { return topMix; },
    get scale() { return scale; },
    size: () => total,
  };
}
