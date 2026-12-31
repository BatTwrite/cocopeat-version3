import { BRAND, socials } from '../data/content.js';

const ICONS = {
  Instagram: 'M7 2h10a5 5 0 0 1 5 5v10a5 5 0 0 1-5 5H7a5 5 0 0 1-5-5V7a5 5 0 0 1 5-5Zm5 5.5a4.5 4.5 0 1 0 0 9 4.5 4.5 0 0 0 0-9ZM17.5 6.2v.1',
  LinkedIn: 'M4 9v11M4 4.2v.1M9.5 20V9M9.5 13.5c0-6 10-6.5 10 0V20',
  YouTube: 'M5 5.5h14a3 3 0 0 1 3 3v7a3 3 0 0 1-3 3H5a3 3 0 0 1-3-3v-7a3 3 0 0 1 3-3Zm5 3.7v5.6l5-2.8-5-2.8Z',
  Facebook: 'M14 22v-9h3.2l.6-4H14V7c0-1.4.6-2 2-2h2V2h-3c-3.300 0-5 1.900-5 5v2H7v4h3v9',
};
export default function Footer() {
  return (
    <footer className="foot">
      <svg className="foot__wave" viewBox="0 0 1440 160" preserveAspectRatio="none" aria-hidden="true"><path d="M0 160V92C170 10 330 6 540 66s420 78 610 22c110-32 200-44 290-30v102Z" /></svg>
      <div className="foot__in">
        <p className="giant foot__name">{BRAND}</p>
        <div className="foot__row">
          <p>Save nature.<br />Nilakottai, Tamil Nadu, India</p>
          <ul>
            {socials.map(({ name, url }) => {
              const icon = <svg viewBox="0 0 24 24" aria-hidden="true"><path d={ICONS[name]} /></svg>;
              return <li key={name}>{url ? <a href={url} aria-label={name} rel="noopener">{icon}</a> : <span role="img" aria-label={`${name}, coming soon`} title={`${name}, coming soon`}>{icon}</span>}</li>;
            })}
          </ul>
          <p>© {new Date().getFullYear()} {BRAND}</p>
        </div>
      </div>
    </footer>
  );
}
