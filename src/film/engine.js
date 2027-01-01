import { cards, clips, lengths, PACE } from '../data/content.js';
import { createPlayer } from './player.js';
import { loadManifest, loadSet, loadFull, setFor } from './load.js';

/*
 * Scroll → film. One loop, one smoothing: `pos` follows `goal` with a damped step, and the picture, the cards,
 * the big type and the page itself all read `pos`. Nothing here sets React state while scrolling.
 *
 * Over the film, wheel, finger and arrow keys move `goal` instead of the page. Two limits make a fast flick glide:
 * `goal` is never more than LEAD of a stage ahead, and `pos` needs at least FASTEST seconds for a stage. So no stage
 * can be flown past, and the film stops soon after the hand does. Whatever else moves the page (scroll bar, focus,
 * Home and End) is followed, with the same speed limit.
 *
 * Elements with data-clip, data-in and data-out are switched on (.is-on) between those two points of a
 * clip; CSS then plays their transition. They need a little more to switch on than to stay on, so
 * scrolling to and fro over a boundary cannot make them flicker.
 */
const LERP = 0.12; // the one smoothing: share of the way done per 1/60 s
const DAMP = -Math.log(1 - LERP) * 60;
const FASTEST = 2.15; // seconds a stage with one card takes at the very least. Longer stages take longer: the speed limit is the same
const LEAD = 0.34; // share of a stage
const COAST = 0.42; // seconds: how a swipe runs out
const GLIDE = 1150; // ms: longest move of a dot, Next or Previous
const EDGE = 2.5; // % of the screen height
const clamp = (x, a, b) => Math.min(b, Math.max(a, x));
const inOut = (k) => 0.5 - Math.cos(Math.PI * k) / 2;
const sleep = (ms) => new Promise((ok) => setTimeout(ok, ms));
const next = () => new Promise((ok) => requestAnimationFrame(ok));

export function createFilm({ canvas, over, hold, track, stage, onPhase, onClip, onPage }) {
  const html = document.documentElement;
  const touch = window.matchMedia('(pointer: coarse)').matches;
  const phone = Math.min(window.innerWidth, window.innerHeight) < 700;
  const player = createPlayer(canvas, over, hold, { phone });
  const dots = [...stage.querySelectorAll('[data-dot]')];
  const marks = []; // where each stage starts, in % of the screen height
  let vh = [];
  let LENGTH = 1;
  let one = 210; // length of a stage with one card: the measure for speed limits and jumps
  const beats = [...stage.querySelectorAll('[data-clip]')].map((el) => ({
    el, clip: clips.findIndex((c) => c.id === el.dataset.clip), a: +el.dataset.in, b: +el.dataset.out, on: false, abs: 'abs' in el.dataset,
    from: 0, to: 0, rail: [...el.querySelectorAll('[data-step]')], step: -1, steps: cards.find((c) => c.id === el.dataset.card)?.steps,
  }));
  let tallNow = null;
  /** Stage lengths differ between upright and wide screens. */
  function pace(tall) {
    if (tall === tallNow) return;
    tallNow = tall;
    vh = lengths(tall);
    one = PACE[tall ? 'tall' : 'wide'].single;
    marks.length = 0;
    marks.push(0);
    vh.forEach((n) => marks.push(marks[marks.length - 1] + n));
    LENGTH = marks[clips.length];
    beats.forEach((b) => { const k = b.abs ? 1 : vh[b.clip]; b.from = marks[b.clip] + b.a * k; b.to = !b.abs && b.b >= 1 ? 1e9 : marks[b.clip] + b.b * k; });
  }
  // A smooth curve through the points of `scene`: no lurch anywhere
  const slopes = clips.map(({ scene: S }) => {
    if (!S) return null;
    const rise = S.slice(1).map((p, k) => (p[1] - S[k][1]) / (p[0] - S[k][0]));
    return S.map((_, k) => (k === 0 || k === S.length - 1 ? 1 : (2 * rise[k - 1] * rise[k]) / (rise[k - 1] + rise[k])));
  });
  /** Place in the scroll of a stage -> place in its clip. */
  function scene(i, u) {
    const S = clips[i].scene;
    if (!S) return u;
    const slope = slopes[i];
    let k = 0;
    while (u > S[k + 1][0] && k < S.length - 2) k++;
    const h = S[k + 1][0] - S[k][0];
    const x = (u - S[k][0]) / h;
    const q = 1 - x;
    return (1 + 2 * x) * q * q * S[k][1] + x * q * q * h * slope[k] + x * x * (3 - 2 * x) * S[k + 1][1] - x * x * q * h * slope[k + 1];
  }
  const bar = stage.querySelector('[data-bar]');
  const cue = stage.querySelector('[data-cue]');

  let phase = 'load'; // load | play | dead
  let raf = 0;
  let last = 0;
  let unit = 1; // pixels per 1 % of screen height
  let top = 0;
  let pos = 0; // in % of screen height, like `vh` in content.js
  let clip = -1;
  let goal = 0; // where `pos` is going
  let mine = true; // false: something other than this file moved the page last
  let wrote = 0; // scroll position written last
  let coast = 0; // speed of a swipe after the finger has left, % per second
  let nativeAt = -1e9; // last wheel or touch that the browser handled itself
  let stillAt = 0; // last time the page was moved by someone else
  let calm = 9;
  let settle = 1;
  let tween = null;
  let manifest = null;
  let swapping = false;
  let jumping = false;
  let seen = true;
  const slow = { n: 0, ms: 0, good: 0, at: 0, want: 0, tried: 0 };
  let ticks = 0; // measured while scrolling
  let tickMs = 0;
  let worst = 0;
  // Blurring what is behind the glass costs time. Once scrolling has been below 30 fps twice in a row, cards and header are
  // plain and nearly solid, and stay so: going back to glass at every stop would look like flicker
  const glass = { n: 0, ms: 0, bad: 0, plain: false };
  function frost(real) {
    if (glass.plain || real > 250) return;
    glass.ms += real;
    if (++glass.n < 20) return;
    glass.bad = (1000 * glass.n) / glass.ms < 30 ? glass.bad + 1 : 0;
    glass.n = glass.ms = 0;
    if (glass.bad > 1) { glass.plain = true; html.classList.add('is-plain'); }
  }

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
    if (inside) goal = pos = marks[i] + u * vh[i];
    unit = (track.offsetHeight - stage.offsetHeight) / LENGTH;
    if (inside) write(pos); // same place in the film on the new screen
    player.fit();
    const want = setFor(w, h);
    if (manifest && player.set && player.set.name !== want && !swapping) {
      swapping = true; // turned the other way: keep playing, change over when the other frames are here
      loadSet(manifest, want).then((s) => { if (phase === 'dead') return; use(s); const p = Math.floor(frameAt(pos)); player.ready(p, p + 1).then(() => { player.seek(frameAt(pos)); player.warm(() => {}); sharpen(); }); })
        .catch(() => {}).finally(() => { swapping = false; });
    }
  }

  /** Puts the page where the film is. */
  function write(v) {
    const y = top + v * unit;
    if (Math.abs(window.scrollY - y) > 0.4) window.scrollTo(0, y);
    wrote = window.scrollY;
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
    clips.forEach((c, i) => {
      const q = player.start(c.id);
      first[i] = q.at;
      many[i] = q.n;
    });
  }
  /** The full pictures arrive stage by stage while the film is running. */
  function sharpen() {
    const set = player.set;
    if (set.sharpening) return;
    set.sharpening = true;
    arrived.length = 0;
    full.clear();
    loadFull(manifest, set.name, { speed: set.speed, where: () => Math.max(0, clip), ahead: phone ? 2 : 3, keep: phone ? 3 : 20, alive: () => phase !== 'dead' && player.set === set, onClip: (id, list) => { arrived.push([id, list]); if (phase === 'play') wake(); else exchange(true); } });
  }
  const arrived = [];
  const full = new Set(); // stages that show full pictures
  /** Takes over what has arrived: at once when the stage is off the screen, else when the film stands still. */
  function exchange(calmNow) {
    for (let n = 0; n < arrived.length; n++) {
      const [id, list] = arrived[n];
      const i = clips.findIndex((c) => c.id === id);
      const here = phase === 'play' && (i === clip || (i === clip + 1 && wu > 0.8) || (i === clip - 1 && wu < 0.2));
      if (here && (!calmNow || !list)) continue;
      arrived.splice(n--, 1);
      if (list) full.add(id); else full.delete(id);
      if (!here) { player.improve(id, list); continue; }
      player.freeze(); // the light picture fades into the full one
      player.improve(id, list);
      const f = Math.round(frameAt(pos));
      player.ready(f, f, undefined, true).then(() => player.thaw(350));
    }
  }
  /** Place in the clip (0..1) at x % after the start of stage i. */
  function place(i, x) {
    const a = i > 0 ? PACE.cut : 0;
    const b = vh[i] - (i < clips.length - 1 ? PACE.cut : 0);
    return clamp(scene(i, clamp((x - a) / (b - a), 0, 1)), 0, 1);
  }
  function frameAt(v) {
    find(v);
    const x = wu * vh[wi];
    const F = PACE.cut;
    // Around a change of stage: between the last picture of one clip and the first of the next, which player.js fades
    if (wi > 0 && x < F) return first[wi] - 0.5 + (0.5 * x) / F;
    if (wi < clips.length - 1 && x > vh[wi] - F) return first[wi] + many[wi] - 1 + (0.5 * (x - vh[wi] + F)) / F;
    return first[wi] + place(wi, x) * (many[wi] - 1);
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
        // The step the picture shows, not a share of the scrolling
        const p = i === b.clip ? place(i, wu * vh[i]) : 0;
        let s = 0;
        while (s < b.steps.length - 1 && p >= b.steps[s + 1] + (b.step > s ? -0.008 : 0.008)) s++;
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

  /* ---------- Picture size follows the frame rate: down below 30 fps, up again above 50. Changed only at rest ---------- */
  const STEPS = [1, 0.8, 0.64];
  function govern(real) {
    if (real > 250) return;
    slow.n++;
    slow.ms += real;
    if (slow.n < 45) return;
    const fps = (1000 * slow.n) / slow.ms;
    slow.n = slow.ms = 0;
    if (fps < 30) { slow.want = Math.min(STEPS.length - 1, slow.at + 1); slow.good = 0; }
    else if (fps > 50 && slow.at > 0) {
      // Each time a bigger picture turned out too slow, wait longer before the next try
      if (++slow.good >= 4 * (1 + slow.tried)) { slow.want = slow.at - 1; slow.good = 0; slow.tried++; }
    } else slow.good = 0;
  }

  /* The loop sleeps while the film is off the screen or the tab is hidden */
  function wake() {
    if (raf || phase === 'load' || phase === 'dead') return;
    last = performance.now();
    raf = requestAnimationFrame(step);
  }
  function step(now) {
    raf = 0;
    if (document.hidden || (phase === 'play' && !seen && !tween && !jumping && Math.abs(goal - pos) < 0.05 && !coast)) { return; }
    raf = requestAnimationFrame(step);
    // The first tick can be stamped earlier than `last`: time never runs backwards
    const dt = clamp((now - last) / 1000, 0.001, 0.05);
    const real = now - last;
    last = now;
    if (phase !== 'play') return;
    const before = pos;
    const y = window.scrollY;
    if (Math.abs(y - wrote) > 1.5 && !tween && !jumping) { mine = false; coast = 0; wrote = y; stillAt = now; }
    if (tween) {
      const k = clamp((now - tween.t0) / tween.ms, 0, 1);
      goal = pos = tween.from + (tween.to - tween.from) * inOut(k);
      write(pos);
      if (k >= 1) { const t = tween; tween = null; t.done?.(); }
    } else if (!jumping) {
      if (coast) {
        push(coast * dt);
        coast *= Math.exp(-dt / COAST);
        if (Math.abs(coast) < 4) coast = 0;
      }
      if (!mine) goal = Math.max(0, (y - top) / unit);
      const gap = goal - pos;
      if (!mine && (pos >= LENGTH ? goal >= LENGTH : goal > LENGTH + 100)) pos = goal; // the film is not on the screen
      else {
        find(pos);
        const most = (pos >= LENGTH && gap > 0 ? 700 : Math.min(vh[wi], one) / FASTEST) * dt;
        pos += Math.abs(gap) < 0.02 ? gap : clamp(gap * (1 - Math.exp(-dt * DAMP)), -most, most);
        if (mine) write(pos);
        else {
          const lead = LEAD * one;
          if (now - nativeAt < 1200) { // a fling that began below the film: brake it
            if (Math.abs(gap) > lead) write(pos + Math.sign(gap) * lead);
          } else if (Math.abs(gap) > 1.3 * one && now - stillAt > 140) dissolve(clamp(goal, 0, LENGTH)); // scroll bar: go there
        }
      }
    }
    const move = pos - before;
    calm = Math.abs(move) / dt > 1.5 ? 0 : calm + dt;
    // At rest the blend runs out to the nearer frame, so a picture that is looked at is a sharp one
    settle = clamp(settle + (calm > 0.12 ? 3.5 : -9) * dt, 0, 1);
    let f = frameAt(pos);
    f += (Math.round(f) - f) * settle;
    player.seek(f, jumping ? 0 : (Math.abs(move) / dt / vh[wi]) * many[wi]);
    paintHtml(pos);
    if (arrived.length && !jumping && !tween) exchange(calm > 0.45);
    if (calm === 0) { frost(real); govern(real); ticks++; tickMs += real; if (real > worst) worst = real; }
    else if (slow.want !== slow.at && calm > 0.4) { slow.at = slow.want; player.quality(STEPS[slow.at]); }
  }

  /* ---------- Input over the film ---------- */
  function push(d) {
    if (phase !== 'play' || jumping) return;
    if (tween) { tween = null; stage.classList.remove('is-gliding'); }
    if (!mine) { mine = true; goal = pos; }
    find(pos);
    const lead = pos >= LENGTH - 1 ? 160 : LEAD * one;
    const end = pos > LENGTH - 80 ? (html.scrollHeight - window.innerHeight - top) / unit : LENGTH + 80;
    goal = clamp(clamp(goal + d, pos - lead, pos + lead), 0, end);
    wake();
  }
  function onWheel(e) {
    if (e.ctrlKey || Math.abs(e.deltaX) > Math.abs(e.deltaY)) return;
    if (!e.cancelable) { nativeAt = performance.now(); return; }
    e.preventDefault();
    coast = 0;
    push((e.deltaY * (e.deltaMode === 1 ? 33 : e.deltaMode === 2 ? window.innerHeight : 1)) / unit);
  }
  let finger = null;
  function onTouchStart(e) {
    finger = null;
    coast = 0;
    if (e.touches.length !== 1 || phase !== 'play') return;
    finger = { y: e.touches[0].clientY, at: e.timeStamp, v: 0 };
    if (mine && !tween) goal = pos; // a finger on the film stops it
  }
  function onTouchMove(e) {
    if (!finger || e.touches.length !== 1) return;
    if (e.cancelable) e.preventDefault();
    const y = e.touches[0].clientY;
    const ms = Math.max(1, e.timeStamp - finger.at);
    finger.v += ((finger.y - y) / ms - finger.v) * Math.min(1, ms / 40);
    push((finger.y - y) / unit);
    finger.y = y;
    finger.at = e.timeStamp;
  }
  function onTouchEnd(e) {
    if (finger && e.timeStamp - finger.at < 90 && Math.abs(finger.v) > 0.08) { coast = clamp((finger.v * 1000) / unit, -600, 600); wake(); }
    finger = null;
  }
  // Wheel and touch outside the film are the browser's business; a fling from there may still run into the film
  const onNative = (e) => { if (!stage.contains(e.target)) nativeAt = performance.now(); };
  function onKey(e) {
    if (phase !== 'play' || e.defaultPrevented || e.ctrlKey || e.metaKey || e.altKey || pos >= LENGTH) return;
    if (e.target.closest?.('input, select, textarea') || (e.key === ' ' && e.target.closest?.('button, a'))) return;
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') { e.preventDefault(); push(e.key === 'ArrowDown' ? 9 : -9); return; }
    const way = e.key === 'PageDown' || (e.key === ' ' && !e.shiftKey) ? 1 : e.key === 'PageUp' || e.key === ' ' ? -1 : 0;
    if (!way) return;
    e.preventDefault();
    if (!e.repeat && !tween) onPage(way, pos);
  }

  /* ---------- Jumps. Next door the film glides; further away the old picture dissolves into the new one ---------- */
  async function dissolve(v) {
    if (jumping) return;
    jumping = true;
    tween = null;
    coast = 0;
    player.freeze();
    stage.classList.add('is-gliding');
    goal = pos = v;
    mine = true;
    write(v);
    const f = Math.floor(frameAt(pos));
    wake();
    await Promise.race([player.ready(f, Math.min(player.size() - 1, f + 2)), sleep(450)]);
    if (phase === 'dead') return;
    await next();
    player.thaw(480);
    await sleep(120);
    jumping = false;
    stage.classList.remove('is-gliding');
  }
  function glide(v, done) {
    coast = 0;
    mine = true;
    stage.classList.add('is-gliding'); // no giant word while passing
    tween = { from: pos, to: v, t0: performance.now(), ms: clamp(450 + (Math.abs(v - pos) / one) * 700, 450, GLIDE), done: () => { stage.classList.remove('is-gliding'); done?.(); } };
    wake();
  }

  const onResize = () => measure(false);
  let resizeTimer = 0;
  const onResizeSoon = () => { clearTimeout(resizeTimer); resizeTimer = setTimeout(onResize, 120); };
  const LISTEN = [[stage, 'wheel', onWheel], [stage, 'touchstart', onTouchStart], [stage, 'touchmove', onTouchMove], [stage, 'touchend', onTouchEnd], [stage, 'touchcancel', onTouchEnd],
    [window, 'wheel', onNative], [window, 'touchmove', onNative], [window, 'touchend', onNative], [window, 'keydown', onKey], [window, 'scroll', () => wake()]];
  const io = new IntersectionObserver(([e]) => { seen = e.isIntersecting; if (seen) wake(); });
  const onShow = () => { if (!document.hidden) wake(); };

  const api = {
    /** Loads and decodes everything the start needs. progress(share, words) is called with finished work only. */
    async load(progress) {
      const done = { film: 0, fonts: 0, warm: 0, first: 0 };
      let words = 'Start';
      const named = (id) => clips.find((c) => c.id === id)?.nav || 'Start';
      const tell = () => progress(done.film * 0.7 + done.fonts * 0.02 + done.warm * 0.23 + done.first * 0.05, words);
      manifest = await loadManifest();
      const fonts = Promise.all(['400 40px Anton', '500 16px "Figtree Variable"', '700 16px "Figtree Variable"'].map((f) => document.fonts.load(f))).then(() => { done.fonts = 1; tell(); }, () => { done.fonts = 1; });
      const set = await loadSet(manifest, setFor(window.innerWidth, window.innerHeight), (k, id) => { done.film = k; words = `Loading: ${named(id)}`; tell(); });
      await fonts;
      if (phase === 'dead') return;
      use(set);
      measure(true);
      await player.warm((k, id) => { done.warm = k; words = `Preparing: ${named(id)}`; tell(); });
      await player.ready(0, phone ? 9 : 14, (k) => { done.first = Math.max(done.first, k); tell(); });
      player.seek(0);
      last = performance.now();
      raf = requestAnimationFrame(step); // already running behind the loader: nothing starts at the first scroll
      window.addEventListener('resize', onResizeSoon, { passive: true });
      document.addEventListener('visibilitychange', onShow);
      for (const [el, e, fn] of LISTEN) el.addEventListener(e, fn, { passive: el === window && e !== 'keydown' });
      io.observe(stage);
    },
    /** Everything is loaded: the film answers to scrolling from here on. */
    open() {
      if (phase === 'dead') return;
      goal = pos = 0;
      window.scrollTo(0, 0);
      wrote = 0;
      measure(true);
      phase = 'play';
      onPhase('play');
      paintHtml(0);
      wake();
      sharpen();
    },
    /** Resolves once the page runs evenly, so that the work of starting up is over before the loader goes. */
    async settled() {
      const t0 = performance.now();
      let was = t0;
      for (let good = 0; good < 12 && was - t0 < 2000;) {
        await next();
        const now = performance.now();
        good = now - was < 34 ? good + 1 : 0;
        was = now;
      }
    },
    /** i: clip number, u: place in it (0..1); clips.length is the enquiry form. */
    goTo(i, u, after) {
      if (phase !== 'play' || jumping) return;
      const away = pos > LENGTH + 60; // reading the form
      if (i >= clips.length) {
        const el = document.getElementById('enquiry');
        const v = (el.getBoundingClientRect().top + window.scrollY - top) / unit;
        if (away || v - pos < 1.6 * one) { glide(v, after); return; }
        stage.classList.add('is-leaving'); // the scene stays while the form comes up over it
        dissolve(LENGTH).then(() => glide(v, () => { stage.classList.remove('is-leaving'); after?.(); }));
        return;
      }
      const v = marks[i] + vh[i] * u;
      if (away) {
        const cut = () => { goal = pos = v; mine = true; coast = 0; tween = null; write(v); seen = true; player.seek(Math.round(frameAt(v))); paintHtml(v); wake(); };
        player.ready(Math.round(frameAt(v)), Math.round(frameAt(v))).then(() => { // one cross-fade from the form to the film
          if (document.startViewTransition) document.startViewTransition(cut).finished.then(after, after);
          else { cut(); after?.(); }
        });
        return;
      }
      if (Math.abs(v - pos) < 1.35 * one) glide(v, after);
      else dissolve(v).then(after);
    },
    /** For the checks in scripts/. */
    info() {
      const shown = player.set ? frameAt(pos) : 0;
      const frame = Math.round(shown);
      find(pos);
      return { phase, pos, goal, busy: jumping || !!tween, clip: clips[clip]?.id, u: wu, frame, mix: player.mix, vh, plain: glass.plain, scale: player.scale, set: player.set?.name, ...player.stats, sharp: full.size, step: slow.at, canvas: `${canvas.width}x${canvas.height}`, fps: ticks ? (1000 * ticks) / tickMs : 0, worst, full: [...full], asleep: !raf, marks, unit, top };
    },
    resetStats() { ticks = tickMs = worst = 0; player.stats.late = player.stats.drawn = player.stats.smallShown = 0; },
    destroy() {
      phase = 'dead';
      cancelAnimationFrame(raf);
      io.disconnect();
      clearTimeout(resizeTimer);
      window.removeEventListener('resize', onResizeSoon);
      document.removeEventListener('visibilitychange', onShow);
      for (const [el, e, fn] of LISTEN) el.removeEventListener(e, fn);
    },
  };
  return api;
}
