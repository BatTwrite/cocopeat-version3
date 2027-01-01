import { useEffect } from 'react';
import { cards, hero, product } from '../data/content.js';
import { stillUrl } from '../film/load.js';
import { Chips } from './Card.jsx';
import Passport from './Passport.jsx';

const Still = ({ clip, id, alt, eager }) => (
  <picture>
    <source media="(max-aspect-ratio: 95/100)" srcSet={stillUrl('tall', clip, id)} width="900" height="1700" />
    <img src={stillUrl('wide', clip, id)} alt={alt} width="1600" height="900" loading={eager ? 'eager' : 'lazy'} decoding="async" />
  </picture>
);

/** The same story without the film: one picture and one card per stage, plain scrolling. */
export default function Story({ goTo }) {
  useEffect(() => {
    // Every further section fades in once, when it comes on to the screen
    const io = new IntersectionObserver((l) => l.forEach((e) => { if (e.isIntersecting) { e.target.classList.add('is-seen'); io.unobserve(e.target); } }), { threshold: 0.12 });
    document.querySelectorAll('.still').forEach((el) => io.observe(el));
    // The first picture and the fonts, or three seconds: whichever comes first
    const img = document.querySelector('.still--hero img');
    Promise.race([Promise.all([img.decode().catch(() => {}), document.fonts.ready]), new Promise((ok) => setTimeout(ok, 3000))]).then(() => {
      window.gaiaLoader.progress(1, 'Ready');
      window.gaiaLoader.finish();
    });
    return () => io.disconnect();
  }, []);
  return (
    <div className="story" id="top">
      <section className="still still--hero" id="story-hero">
        <Still clip="hero" id="hero" alt="Coconut palms in morning mist, husks on the ground" eager />
        <h1 className="giant hero__title">{hero.title.join(' ')}</h1>
        <p className="hero__note glass hero__note--left">{hero.left.map((l) => <span key={l}>{l} </span>)}</p>
        <p className="hero__note glass hero__note--right">{hero.right.map((l) => <span key={l}>{l} </span>)}</p>
      </section>
      {cards.map((c) => (
        <section className="still" id={`story-${c.id}`} key={c.id}>
          <Still clip={c.clip} id={c.id} alt={c.alt} />
          <div className={`still__card glass still__card--${c.side}`}>
            <h2 className="card__title">{c.title.join(' ')}</h2>
            <p>{c.text}</p>
            <ol className="still__steps">{c.rail.map((s) => <li key={s}>{s}</li>)}</ol>
            <Chips chips={c.chips} />
          </div>
        </section>
      ))}
      <section className="still still--product" id="story-product">
        <Still clip="product" id="product" alt={product.alt} />
        <div className="still__card glass still__card--left">
          <h2 className="giant">{product.title.join(' ')}</h2>
          <p>{product.text}</p>
          <Passport short id="pass-short" />
          <button type="button" className="btn btn--solid btn--big" onClick={() => goTo('enquiry')}>{product.cta}</button>
        </div>
      </section>
    </div>
  );
}
