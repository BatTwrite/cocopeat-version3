import { Fragment, useEffect, useRef } from 'react';
import { cards, clips, hero, lengths, PACE, product, spots } from '../data/content.js';
import { createFilm } from '../film/engine.js';
import Card from './Card.jsx';
import Passport from './Passport.jsx';

const sum = (l) => l.reduce((a, b) => a + b, 0);
const words = (list) => list.map((w, i) => <Fragment key={w}><span className="mask" style={{ '--i': i }}><span>{w}</span></span>{' '}</Fragment>);

export default function Film({ api, setPhase, setClip, goTo }) {
  const canvas = useRef(null);
  const over = useRef(null);
  const track = useRef(null);
  const stage = useRef(null);
  const hold = useRef(null);

  useEffect(() => {
    const L = window.gaiaLoader;
    let dead = false;
    const film = createFilm({
      onPage: (way, pos) => { // Page Up and Page Down: one card on or back
        const { marks, vh } = film.info();
        const at = spots.map((s) => { const i = clips.findIndex((c) => c.id === s.clip); return marks[i] + vh[i] * s.rest; });
        const to = way > 0 ? at.findIndex((v) => v > pos + 5) : at.findLastIndex((v) => v < pos - 5);
        goTo(way > 0 && to < 0 ? 'enquiry' : spots[Math.max(0, to)].id);
      },
      canvas: canvas.current, over: over.current, track: track.current, stage: stage.current, hold: hold.current,
      onPhase: (p) => {
        if (dead) return;
        setPhase(p);
      },
      onClip: (i) => { stage.current?.setAttribute('data-now', clips[i].id); setClip(clips[i].id); },
    });
    window.gaiaFilm = film; // read by scripts/verify.mjs
    film.load((k, w) => L.progress(k, w)).then(async () => {
      if (dead) return;
      api.current = film;
      film.open();
      L.progress(1, 'Ready');
      await film.settled();
      if (dead) return;
      L.finish();
    }).catch((e) => {
      if (dead) return;
      console.info('Film not loaded:', e.message);
      L.fail();
    });
    return () => {
      dead = true;
      api.current = null;
      film.destroy();
    };
  }, [api, setPhase, goTo]);

  return (
    <div className="track" id="top" ref={track} style={{ '--wide': sum(lengths(false)), '--tall': sum(lengths(true)) }}>
      <div className="stage" ref={stage}>
        <div className="lens" role="img" aria-label="Film: one cocopeat block on its way from the palm grove to a ship at sea">
          <canvas ref={canvas} />
          <canvas ref={over} style={{ opacity: 0 }} />
          <canvas ref={hold} width="1" height="1" style={{ opacity: 0 }} />
        </div>

        <div className="ui">
          <section className="hero" data-clip="hero" data-in="-1" data-out="0.8">
            <h1 className="giant hero__title" aria-label={hero.title.join(' ')}>{words(hero.title)}</h1>
            <p className="hero__note glass hero__note--left">{hero.left.map((l) => <span key={l}>{l} </span>)}</p>
            <p className="hero__note glass hero__note--right">{hero.right.map((l) => <span key={l}>{l} </span>)}</p>
          </section>

          {clips.map((c, i) => c.word && (
            <p key={c.id} className="giant word" data-abs data-clip={clips[i + 1].id} data-in={PACE.word[0]} data-out={PACE.word[1]} style={{ '--n': c.word.length }} aria-hidden="true"><span>{c.word}</span></p>
          ))}
          {cards.map((c) => <Card key={c.id} clip={c} goTo={goTo} />)}

          <section className="show" data-clip="product" data-in="0.07" data-out="1" aria-labelledby="t-product">
            <div className="show__card glass">
              <h2 id="t-product" className="giant show__title" aria-label={product.title.join(' ')}>{words(product.title)}</h2>
              <p className="show__text">{product.text}</p>
            </div>
            <div className="show__side glass">
              <Passport short id="pass-short" />
              <button type="button" className="btn btn--solid btn--big" onClick={() => goTo('enquiry')}>{product.cta}</button>
            </div>
          </section>

          <nav className="dots" aria-label="Stages of the story">
            {clips.map((c, n) => <button type="button" key={c.id} data-dot aria-label={n ? `${String(n).padStart(2, '0')} ${c.nav}` : c.nav} title={c.nav} onClick={() => goTo(spots.find((s) => s.clip === c.id).id)} />)}
          </nav>
          <p className="cue" data-cue aria-hidden="true">Scroll</p>
          <div className="bar" aria-hidden="true"><i data-bar /></div>
        </div>

      </div>
    </div>
  );
}
