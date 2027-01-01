import { BRAND, passport } from '../data/content.js';

export default function Passport({ short, id }) {
  const rows = short ? passport.filter(([k]) => ['Block', 'Pallet', 'Container', 'Minimum order'].includes(k)) : passport;
  return (
    <section className={`pass${short ? ' pass--short' : ' glass'}`} aria-labelledby={id}>
      <h3 id={id}><span>Product passport</span>{BRAND}</h3>
      <dl>{rows.map(([k, v]) => <div key={k}><dt>{k}</dt><dd>{v}</dd></div>)}</dl>
    </section>
  );
}
