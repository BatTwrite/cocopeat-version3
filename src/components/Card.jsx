import { TBC, spots } from '../data/content.js';

export const Chips = ({ chips }) => (
  <dl className="chips">
    {chips.map((c) => (
      <div key={c.k} className={c.todo ? 'is-todo' : undefined}>
        <dt>{c.k}</dt>
        <dd>{c.todo ? TBC : c.v}</dd>
      </div>
    ))}
  </dl>
);
export const Rail = ({ steps, label }) => (
  <ol className="rail" aria-label={`Steps: ${label}`}>
    {steps.map((s) => <li key={s} data-step><i aria-hidden="true" /><span>{s}</span></li>)}
  </ol>
);

/** A wide glass card opposite the subject. `clip` is one entry of `cards` in content.js. */
export default function Card({ clip, goTo }) {
  const at = spots.findIndex((s) => s.id === clip.id);
  const before = spots[at - 1];
  const after = spots[at + 1];
  return (
    <article className={`card glass card--${clip.side}`} data-clip={clip.clip} data-card={clip.id} data-in={clip.in} data-out={clip.out} aria-labelledby={`t-${clip.id}`}>
      <Rail steps={clip.rail} label={clip.nav} />
      <div className="card__body">
        <h2 id={`t-${clip.id}`} className="card__title" style={{ '--n': Math.max(...clip.title.map((l) => l.length)) }}>{clip.title.map((l) => <span key={l}>{l} </span>)}</h2>
        <p className="card__text">{clip.text}</p>
        <Chips chips={clip.chips} />
        <div className="card__go">
          <button type="button" className="btn btn--line" onClick={() => goTo(before.id)} aria-label={`Previous: ${before.nav}`}>Previous</button>
          <button type="button" className="btn btn--solid" onClick={() => goTo(after.id)} aria-label={`Next: ${after.nav}`}>Next</button>
        </div>
      </div>
    </article>
  );
}
