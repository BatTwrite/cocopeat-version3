import { BRAND } from '../data/content.js';
import { CONTACT_EMAIL, PRIVACY, SOCIALS, SOON, WHATSAPP_NUMBER } from '../config.js';

const ICONS = {
  Instagram: 'M7 2h10a5 5 0 0 1 5 5v10a5 5 0 0 1-5 5H7a5 5 0 0 1-5-5V7a5 5 0 0 1 5-5Zm5 5.5a4.5 4.5 0 1 0 0 9 4.5 4.5 0 0 0 0-9ZM17.5 6.2v.1',
  LinkedIn: 'M4 9v11M4 4.2v.1M9.5 20V9M9.5 13.5c0-6 10-6.5 10 0V20',
  YouTube: 'M5 5.5h14a3 3 0 0 1 3 3v7a3 3 0 0 1-3 3H5a3 3 0 0 1-3-3v-7a3 3 0 0 1 3-3Zm5 3.7v5.6l5-2.8-5-2.8Z',
  Facebook: 'M14 22v-9h3.2l.6-4H14V7c0-1.4.6-2 2-2h2V2h-3c-3.3 0-5 1.9-5 5v2H7v4h3v9',
};
export default function Footer({ goTo }) {
  const socials = Object.entries(SOCIALS).filter(([, url]) => url);
  return (
    <footer className="foot">
      <svg className="foot__wave" viewBox="0 0 1440 160" preserveAspectRatio="none" aria-hidden="true"><path d="M0 160V92C170 10 330 6 540 66s420 78 610 22c110-32 200-44 290-30v102Z" /></svg>
      <div className="foot__in">
        <p className="giant foot__name">{BRAND}</p>
        <div className="foot__row">
          <p>Save nature.<br />Nilakottai, Tamil Nadu, India</p>
          <p>
            {CONTACT_EMAIL && <a href={`mailto:${CONTACT_EMAIL}`}>{CONTACT_EMAIL}</a>}
            {CONTACT_EMAIL && WHATSAPP_NUMBER && <br />}
            {WHATSAPP_NUMBER && <a href={`https://wa.me/${WHATSAPP_NUMBER}`} target="_blank" rel="noopener noreferrer">{`WhatsApp +${WHATSAPP_NUMBER}`}</a>}
            {!CONTACT_EMAIL && !WHATSAPP_NUMBER && SOON}
          </p>
          <nav aria-label="Footer">
            <button type="button" onClick={() => goTo('hero')}>Back to start</button>
            <button type="button" onClick={() => goTo('origin')}>Our process</button>
            <button type="button" onClick={() => goTo('product')}>Product</button>
          </nav>
        </div>
        {socials.length > 0 && (
          <ul>
            {socials.map(([name, url]) => <li key={name}><a href={url} aria-label={name} rel="noopener noreferrer"><svg viewBox="0 0 24 24" aria-hidden="true"><path d={ICONS[name]} /></svg></a></li>)}
          </ul>
        )}
        <div className="foot__end">
          <p>{PRIVACY}</p>
          <p className="foot__copy">{`\u00a9 ${new Date().getFullYear()} ${BRAND}`}</p>
        </div>
      </div>
    </footer>
  );
}
