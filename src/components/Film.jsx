import { Fragment, useEffect, useRef } from 'react';
import { clips, hero, lengths, origin, PACE, product } from '../data/content.js';
import { createFilm } from '../film/engine.js';
import Card from './Card.jsx';
import Passport from './Passport.jsx';

const sum = (l) => l.reduce((a, b) => a + b, 0);
const words = (list) => list.map((w, i) => <Fragment key={w}><span className="mask" style={{ '--i': i }}><span>{w}</span></span>{' '}</Fragment>);

export default function Film({ api, phase, setPhase, goTo }) {
  const canvas = useRef(null);
  const over = useRef(null);
  const lens = useRef(null);
  const track = useRef(null);
  const stage = useRef(null);
  const hold = useRef(null);
  const skip = useRef(null);

  useEffect(() => {
    const L = window.gaiaLoader;
    let dead = false;
    const film = createFilm({
      canvas: canvas.current, over: over.current, lens: lens.current, track: track.current, stage: stage.current, hold: hold.current,
      onPhase: (p) => {
        if (dead) return;
        if (p === 'play') document.documentElement.classList.remove('is-intro');
        setPhase(p);
      },
      onClip: (i) => { stage.current?.setAttribute('data-now', clips[i].id); },
    });
    window.gaiaFilm = film; // read by scripts/verify.mjs
    const html = document.documentElement;
    film.load((k, w) => L.progress(k, w)).then(async () => {
      if (dead) return;
      api.current = film;
      html.classList.add('is-intro'); // scrolling stays off until the intro is over
      const playing = film.intro();
      L.progress(1, 'Ready');
      L.finish();
      setTimeout(() => skip.current?.focus({ preventScroll: true }), 80);
      await playing;
    }).catch((e) => {
      if (dead) return;
      console.info('Film not loaded:', e.message);
      L.fail();
    });
    const onKey = (e) => e.key === 'Escape' && film.skip();
    window.addEventListener('keydown', onKey);
    return () => {
      dead = true;
      api.current = null;
      html.classList.remove('is-intro');
      window.removeEventListener('keydown', onKey);
      film.destroy();
    };
  }, [api, setPhase]);

  return (
    <div className="track" id="top" ref={track} style={{ '--wide': sum(lengths(false)), '--tall': sum(lengths(true)) }}>
      <div className="stage" ref={stage}>
        <div className="lens" ref={lens} role="img" aria-label="Film: one cocopeat block on its way from the coconut grove to a ship at sea">
          <canvas ref={canvas} />
          <canvas ref={over} style={{ opacity: 0 }} />
          <canvas ref={hold} width="1" height="1" style={{ opacity: 0 }} />
        </div>

        <div className="ui">
          <section className="hero" data-clip="hero" data-in="-1" data-out="0.8">
            <h1 className="giant hero__title" aria-label={hero.title.join(' ')}>{words(hero.title)}</h1>
            <p className="hero__note hero__note--left">{hero.left.map((l) => <span key={l}>{l} </span>)}</p>
            <p className="hero__note hero__note--right">{hero.right.map((l) => <span key={l}>{l} </span>)}</p>
          </section>

          <section className="origin" data-clip="origin" data-in={PACE.card[0]} data-out={PACE.card[1]}>
            <div className="origin__card">
              <h2 className="giant origin__title" aria-label={origin.lines.join(' ')}>{words(origin.lines)}</h2>
              <p className="origin__text">{origin.text}</p>
              <p className="place">{origin.chip}</p>
              <div className="card__go">
                <button type="button" className="btn btn--line" onClick={() => goTo('hero')} aria-label="Previous: Start">Previous</button>
                <button type="button" className="btn btn--solid" onClick={() => goTo('pour')} aria-label="Next: Pour">Next</button>
              </div>
            </div>
          </section>

          {clips.map((c, i) => c.word && (
            <div key={c.id}>
              <p className="giant word" data-clip={c.id} data-in={PACE.word[0]} data-out={PACE.word[1]} style={{ '--n': c.word.length }} aria-hidden="true"><span>{c.word}</span></p>
              <Card clip={c} index={i} goTo={goTo} />
            </div>
          ))}

          <section className="show" data-clip="product" data-in="0.12" data-out="1" aria-labelledby="t-product">
            <h2 id="t-product" className="giant show__title" aria-label={product.title.join(' ')}>{words(product.title)}</h2>
            <p className="show__text">{product.text}</p>
            <div className="show__side">
              <Passport short id="pass-short" />
              <button type="button" className="btn btn--solid btn--big" onClick={() => goTo('enquiry')}>{product.cta}</button>
            </div>
          </section>

          <nav className="dots" aria-label="Stages of the story">
            {clips.map((c, n) => <button type="button" key={c.id} data-dot aria-label={n ? `${String(n).padStart(2, '0')} ${c.nav}` : c.nav} title={c.nav} onClick={() => goTo(c.id)} />)}
          </nav>
          <p className="cue" data-cue aria-hidden="true">Scroll</p>
          <div className="bar" aria-hidden="true"><i data-bar /></div>
        </div>

        {phase === 'intro' && <button type="button" className="skipintro" ref={skip} onClick={() => api.current?.skip()}>Skip intro</button>}
      </div>
    </div>
  );
}
