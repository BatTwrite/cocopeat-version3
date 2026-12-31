import { clips, lengths, PACE } from '../data/content.js';
import { createPlayer } from './player.js';
import { loadManifest, loadSet, setFor } from './load.js';

/*
 * Scroll → film. One loop, one smoothing: `pos` follows the scroll position with a damped step, and the
 * picture, the cards and the big type all read `pos`. Nothing here sets React state while scrolling.
 *
 * Elements with data-clip, data-in and data-out are switched on (.is-on) between those two points of a
 * clip; CSS then plays their transition. They need a little more to switch on than to stay on, so
 * scrolling to and fro over a boundary cannot make them flicker.
 */
const LERP = 0.12; // the one smoothing: share of the way done per 1/60 s
const DAMP = -Math.log(1 - LERP) * 60;
// Speed limit in % of the screen height per second. A flick glides through the stages instead of jumping over them;
// the further the page is ahead the more is allowed, so nobody waits for the film
const LIMIT = 330;
const HASTE = 1.4;
const EDGE = 2.5; // % of the screen height
const clamp = (x, a, b) => Math.min(b, Math.max(a, x));
const inOut = (k) => (k < 0.5 ? 4 * k * k * k : 1 - Math.pow(-2 * k + 2, 3) / 2);
const next = () => new Promise((ok) => requestAnimationFrame(ok));

export function createFilm({ canvas, over, lens, track, stage, wipe, onPhase, onClip }) {
  const html = document.documentElement;
  const touch = window.matchMedia('(pointer: coarse)').matches;
  const phone = Math.min(window.innerWidth, window.innerHeight) < 700;
  const player = createPlayer(canvas, over, { phone });
  const dots = [...stage.querySelectorAll('[data-dot]')];
  const marks = []; // where each stage starts, in % of the screen height
  let vh = [];
  let LENGTH = 1;
  const beats = [...stage.querySelectorAll('[data-clip]')].map((el) => ({
    el, clip: clips.findIndex((c) => c.id === el.dataset.clip), a: +el.dataset.in, b: +el.dataset.out, on: false,
    from: 0, to: 0, rail: [...el.querySelectorAll('[data-step]')], step: -1,
  }));
  let tallNow = null;
  /** Stage lengths differ between upright and wide screens. */
  function pace(tall) {
    if (tall === tallNow) return;
    tallNow = tall;
    vh = lengths(tall);
    marks.length = 0;
    marks.push(0);
    vh.forEach((n) => marks.push(marks[marks.length - 1] + n));
    LENGTH = marks[clips.length];
    beats.forEach((b) => { b.from = marks[b.clip] + b.a * vh[b.clip]; b.to = b.b >= 1 ? 1e9 : marks[b.clip] + b.b * vh[b.clip]; });
  }
  /** Place in the scroll of a stage -> place in its clip. */
  function scene(i, u) {
    if (i === 0 || i === clips.length - 1) return u;
    const s = PACE.scene;
    let k = 1;
    while (u > s[k][0] && k < s.length - 1) k++;
    return s[k - 1][1] + ((u - s[k - 1][0]) / (s[k][0] - s[k - 1][0])) * (s[k][1] - s[k - 1][1]);
  }
  const bar = stage.querySelector('[data-bar]');
  const cue = stage.querySelector('[data-cue]');

  let phase = 'load'; // load | intro | play | dead
  let raf = 0;
  let last = 0;
  let unit = 1; // pixels per 1 % of screen height
  let top = 0;
  let pos = 0; // in % of screen height, like `vh` in content.js
  let clip = -1;
  let calm = 9;
  let settle = 1;
  let tween = null;
  let introAt = 0;
  let introDone = null;
  let manifest = null;
  let swapping = false;
  let seen = true;
  const slow = { n: 0, ms: 0, good: 0 };
  let ticks = 0; // measured while scrolling
  let tickMs = 0;
  let worst = 0;

  /* ---------- Size. The address bar of a phone sliding away is not a new size ---------- */
  let wide = 0;
  let high = 0;
  function measure(force) {
    const w = window.innerWidth;
    const h = window.innerHeight;
    if (!force && touch && w === wide && Math.abs(h - high) < 160) return;
    wide = w;
    high = h;
    html.style.setProperty('--sh', `${h}px`);
    const r = track.getBoundingClientRect();
    top = r.top + window.scrollY;
    const inside = phase === 'play' && seen && pos > 0 && pos < LENGTH;
    find(pos);
    const i = wi;
    const u = wu;
    pace(w / h <= 0.95);
    if (inside) pos = marks[i] + u * vh[i];
    unit = (track.offsetHeight - stage.offsetHeight) / LENGTH;
    if (inside) window.scrollTo(0, top + pos * unit); // same place in the film on the new screen
    player.fit();
    const want = setFor(w, h);
    if (manifest && player.set && player.set.name !== want && !swapping) {
      swapping = true; // turned the other way: keep playing, change over when the other frames are here
      loadSet(manifest, want).then((s) => { if (phase === 'dead') return; use(s); const p = Math.floor(frameAt(pos)); player.ready(p, p + 1).then(() => { player.seek(frameAt(pos)); player.warm(() => {}); }); })
        .catch(() => {}).finally(() => { swapping = false; });
    }
  }

  pace(window.innerWidth / window.innerHeight <= 0.95);

  // Finds the clip at a place of the film. Answers in two variables, so that nothing is allocated per frame
  let wi = 0;
  let wu = 0;
  function find(v) {
    wi = 0;
    while (wi < clips.length - 1 && v >= marks[wi + 1]) wi++;
    wu = clamp((v - marks[wi]) / vh[wi], 0, 1);
  }
  const first = []; // first frame and number of frames of each clip, filled in when a set is used
  const many = [];
  function use(set) {
    player.use(set);
    clips.forEach((c, i) => { const q = player.start(c.id); first[i] = q.at; many[i] = q.n; });
  }
  function frameAt(v) {
    find(v);
    return first[wi] + Math.min(scene(wi, wu) * many[wi], wi === clips.length - 1 ? many[wi] - 1 : many[wi] - 0.001);
  }

  let barAt = -1;
  let cueOn = false;
  function paintHtml(v) {
    find(v);
    const i = wi;
    for (let n = 0; n < beats.length; n++) {
      const b = beats[n];
      const m = b.on ? -EDGE : EDGE;
      const on = v >= b.from + m && v <= b.to - m;
      if (on !== b.on) {
        b.on = on;
        b.el.classList.toggle('is-on', on);
        // Leaves the way it was going: up when scrolling on, down when scrolling back
        if (!on) b.el.classList.toggle('is-past', v > (b.from + b.to) / 2);
      }
      if (on && b.rail.length) {
        const k = clamp((v - b.from) / (b.to - b.from) / 0.86, 0, 0.999) * b.rail.length;
        const s = Math.abs(k - Math.round(k)) < 0.06 && b.step >= 0 ? b.step : Math.floor(k);
        if (s !== b.step) {
          b.step = s;
          b.rail.forEach((el, q) => { el.classList.toggle('is-done', q < s); el.classList.toggle('is-now', q === s); });
        }
      }
    }
    if (Math.abs(v - barAt) > LENGTH / 2000) { barAt = v; bar.style.transform = `scaleX(${clamp(v / LENGTH, 0, 1)})`; }
    const c = phase === 'play' && v < 8;
    if (c !== cueOn) { cueOn = c; cue.classList.toggle('is-on', c); }
    if (i !== clip) {
      dots[clip]?.removeAttribute('aria-current');
      dots[i]?.setAttribute('aria-current', 'step');
      clip = i;
      onClip(i);
    }
  }

  /* ---------- Picture quality follows the time a frame takes. Changed only while nobody scrolls ---------- */
  const STEPS = [1, 0.8, 0.62];
  function govern(dt) {
    if (dt > 0.25) return;
    slow.n++;
    slow.ms += dt * 1000;
    if (slow.n < 50) return;
    const ms = slow.ms / slow.n;
    slow.n = slow.ms = 0;
    if (ms > 33) { slow.want = Math.min(STEPS.length - 1, (slow.at || 0) + 1); slow.good = 0; }
    else if (ms < 20 && ++slow.good > 14 && slow.at > 0) { slow.want = slow.at - 1; slow.good = 0; }
  }

  /* The loop sleeps while the film is off the screen or the tab is hidden */
  function wake() {
    if (raf || phase === 'load' || phase === 'dead') return;
    last = performance.now();
    lens.classList.remove('is-asleep');
    raf = requestAnimationFrame(step);
  }
  function step(now) {
    raf = 0;
    if (document.hidden || (phase === 'play' && !seen && !tween)) { lens.classList.add('is-asleep'); return; }
    raf = requestAnimationFrame(step);
    // The first tick can be stamped earlier than `last`: time never runs backwards
    const dt = clamp((now - last) / 1000, 0.001, 0.05);
    const real = now - last;
    last = now;
    if (phase === 'intro') {
      const s = player.start('intro');
      // Time only runs on while the next picture is ready: the intro waits rather than skips
      if (player.has(s.at + Math.floor(introAt) + 1)) introAt += dt * 24;
      player.seek(s.at + Math.min(s.n - 1, Math.floor(introAt)));
      if (introAt >= s.n - 1) introDone?.();
      return;
    }
    if (phase !== 'play') return;
    if (tween) {
      const k = clamp((now - tween.t0) / tween.ms, 0, 1);
      window.scrollTo(0, tween.from + (tween.to - tween.from) * inOut(k));
      if (k >= 1) { const t = tween; tween = null; t.done?.(); }
    }
    const page = (window.scrollY - top) / unit;
    const gap = clamp(page, 0, LENGTH) - pos;
    const most = (LIMIT + Math.abs(gap) * HASTE) * (page > LENGTH + 5 ? 4 : 1) * dt; // the page has left the film: catch up
    const move = Math.abs(gap) < 0.02 ? gap : clamp(gap * (1 - Math.exp(-dt * DAMP)), -most, most);
    pos += move;
    calm = Math.abs(move) / dt > 1.5 ? 0 : calm + dt;
    // At rest the blend runs out to the nearer frame, so a picture that is looked at is a sharp one
    settle = clamp(settle + (calm > 0.12 ? 3.5 : -9) * dt, 0, 1);
    let f = frameAt(pos);
    f += (Math.round(f) - f) * settle;
    player.seek(f, (Math.abs(move) / dt / vh[wi]) * many[wi]);
    paintHtml(pos);
    if (calm === 0) { govern(dt); ticks++; tickMs += real; if (real > worst) worst = real; }
    else if (slow.want !== undefined && slow.want !== slow.at && calm > 0.4) { slow.at = slow.want; player.quality(STEPS[slow.at]); lens.classList.toggle('is-plain', slow.at > 0); }
  }

  /* ---------- Cocoa wipe: ends the intro, and covers long jumps ---------- */
  const wipeTo = async (cls, ms) => { wipe.className = `wipe ${cls}`; await new Promise((ok) => setTimeout(ok, ms)); };
  let jumping = false;
  async function jump(v, y = top + v * unit) {
    if (jumping) return;
    jumping = true;
    tween = null;
    await wipeTo('is-in', 520);
    window.scrollTo(0, y);
    pos = clamp(v, 0, LENGTH);
    const f = Math.floor(frameAt(pos));
    await Promise.race([player.ready(f, Math.min(player.size() - 1, f + 3)), new Promise((ok) => setTimeout(ok, 2500))]);
    await next();
    await next();
    await wipeTo('is-out', 720);
    wipe.className = 'wipe';
    jumping = false;
  }
  function glide(y, done) {
    const far = Math.abs(y - window.scrollY) / window.innerHeight;
    tween = { from: window.scrollY, to: y, t0: performance.now(), ms: clamp(650 + far * 700, 650, 3000), done };
    wake();
  }

  const cancel = () => { tween = null; };
  const onResize = () => measure(false);
  let resizeTimer = 0;
  const onResizeSoon = () => { clearTimeout(resizeTimer); resizeTimer = setTimeout(onResize, 120); };
  const io = new IntersectionObserver(([e]) => { seen = e.isIntersecting; if (seen) wake(); });
  const onShow = () => { if (!document.hidden) wake(); };

  return {
    /** Loads and decodes everything the start needs. progress(share, words) is called with finished work only. */
    async load(progress) {
      const done = { film: 0, fonts: 0, warm: 0, first: 0 };
      let words = 'Loading the film';
      const tell = () => progress(done.film * 0.7 + done.fonts * 0.02 + done.warm * 0.23 + done.first * 0.05, words);
      manifest = await loadManifest();
      const fonts = Promise.all(['400 40px Anton', '500 16px "Figtree Variable"', '700 16px "Figtree Variable"'].map((f) => document.fonts.load(f))).then(() => { done.fonts = 1; tell(); }, () => { done.fonts = 1; });
      const set = await loadSet(manifest, setFor(window.innerWidth, window.innerHeight), (k) => { done.film = k; tell(); });
      await fonts;
      if (phase === 'dead') return;
      words = 'Preparing the pictures';
      use(set);
      measure(true);
      await player.warm((k) => { done.warm = k; tell(); });
      await player.ready(0, phone ? 9 : 14, (k) => { done.first = Math.max(done.first, k); tell(); });
      player.seek(0);
      last = performance.now();
      raf = requestAnimationFrame(step); // already running behind the loader: nothing starts at the first scroll
      window.addEventListener('resize', onResizeSoon, { passive: true });
      document.addEventListener('visibilitychange', onShow);
      for (const e of ['wheel', 'touchstart', 'pointerdown', 'keydown']) window.addEventListener(e, cancel, { passive: true });
      io.observe(stage);
    },
    /** Plays the intro once and opens the wipe on the hero. */
    async intro() {
      phase = 'intro';
      wake();
      onPhase('intro');
      await new Promise((ok) => { introDone = ok; });
      introDone = null;
      wipe.className = 'wipe is-full'; // same colour as the last picture of the intro
      await next();
      await this.open();
    },
    skip() { introDone?.('skip'); },
    async open(instant) {
      phase = 'open';
      wake();
      pos = 0;
      window.scrollTo(0, 0);
      const f = player.start('hero').at;
      await player.ready(f, f + (phone ? 8 : 12));
      player.seek(f);
      measure(true);
      await next();
      phase = 'play';
      onPhase('play');
      paintHtml(0);
      if (!instant) await wipeTo('is-out', 720);
      wipe.className = 'wipe';
    },
    /** i: clip number; clips.length is the enquiry form. */
    goTo(i, after) {
      if (phase !== 'play' || jumping) return;
      tween = null;
      if (i >= clips.length) {
        const el = document.getElementById('enquiry');
        const y = el.getBoundingClientRect().top + window.scrollY;
        if (y - window.scrollY < window.innerHeight * 3.2) glide(y, after);
        else jump(LENGTH, y).then(after);
        return;
      }
      const v = marks[i] + vh[i] * clips[i].rest;
      const goal = top + v * unit;
      if (Math.abs(goal - window.scrollY) / window.innerHeight < 4.2) glide(goal, after);
      else jump(v).then(after);
    },
    /** For the checks in scripts/. */
    info() {
      const shown = player.set ? frameAt(pos) : 0;
      const frame = Math.round(shown);
      return { phase, pos, clip: clips[clip]?.id, u: wu, frame, mix: player.mix, vh, intro: introAt, scale: player.scale, set: player.set?.name, ...player.stats, fps: ticks ? (1000 * ticks) / tickMs : 0, worst, asleep: !raf, marks, unit, top };
    },
    resetStats() { ticks = tickMs = worst = 0; player.stats.late = player.stats.drawn = player.stats.smallShown = 0; },
    destroy() {
      phase = 'dead';
      cancelAnimationFrame(raf);
      io.disconnect();
      clearTimeout(resizeTimer);
      window.removeEventListener('resize', onResizeSoon);
      document.removeEventListener('visibilitychange', onShow);
      for (const e of ['wheel', 'touchstart', 'pointerdown', 'keydown']) window.removeEventListener(e, cancel);
    },
  };
}
