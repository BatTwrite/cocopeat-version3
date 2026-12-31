import { useRef, useState } from 'react';
import { BRAND, enquiry } from '../data/content.js';
import { CONTACT_EMAIL, PRIVACY, SOON, WHATSAPP_NUMBER } from '../config.js';
import Passport from './Passport.jsx';

const FIELDS = [
  ['company', 'Company'], ['country', 'Country'], ['name', 'Your name'], ['email', 'Email'], ['step', 'First step'],
  ['containers', 'Containers (40 ft HC)'], ['need', 'Growing need'], ['port', 'Port of discharge'], ['notes', 'Notes and questions'],
];
const check = (v) => ({
  company: v.company ? '' : 'Enter your company name.',
  country: v.country ? '' : 'Enter your country.',
  email: !v.email ? 'Enter your email address.' : /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(v.email) ? '' : 'Enter an email address like name@company.com.',
  containers: !v.containers || (/^\d+$/.test(v.containers) && +v.containers > 0) ? '' : 'Enter a whole number, 1 or more.',
});

/*
 * There is no backend: the form checks the entries and turns them into text. The visitor sends it by email or
 * WhatsApp, prefilled, to the contacts in src/config.js, or copies it.
 */
export default function Enquiry() {
  const form = useRef(null);
  const [errors, setErrors] = useState({});
  const [summary, setSummary] = useState(null);
  const [copied, setCopied] = useState('');
  const [notes, setNotes] = useState('');

  const [step, setStep] = useState(enquiry.steps[0]);
  const picked = enquiry.asks.filter(({ q }) => notes.split('\n').includes(q));

  const ask = ({ q, step: to }) => {
    // Each question goes on a line of its own; a second click takes it out again
    const lines = notes.split('\n').filter((l) => l.trim());
    const on = !lines.includes(q);
    setNotes((on ? [...lines, q] : lines.filter((l) => l !== q)).join('\n'));
    if (on) setStep(to);
  };
  const prepare = (e) => {
    e.preventDefault();
    const v = Object.fromEntries([...new FormData(form.current)].map(([k, x]) => [k, x.trim()]));
    const bad = Object.fromEntries(Object.entries(check(v)).filter(([, m]) => m));
    setErrors(bad);
    const first = Object.keys(bad)[0];
    if (first) {
      setSummary(null);
      const el = form.current.elements[first];
      el.focus({ preventScroll: true });
      el.scrollIntoView({ block: 'center', behavior: window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' });
      return;
    }
    setCopied('');
    setSummary(FIELDS.filter(([k]) => v[k]).map(([k, label]) => [label, v[k]]));
    requestAnimationFrame(() => document.getElementById('summary')?.focus());
  };
  const text = summary && [`Enquiry to ${BRAND}: 5 kg cocopeat compressed block`, '', ...summary.map(([k, v]) => (v.includes('\n') ? `${k}:\n${v}` : `${k}: ${v}`))].join('\n');
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(text);
      setCopied('Copied.');
    } catch {
      const r = document.createRange();
      r.selectNodeContents(document.getElementById('summary-text'));
      window.getSelection().removeAllRanges();
      window.getSelection().addRange(r);
      setCopied('Your browser did not allow copying. The text is selected: press Ctrl+C.');
    }
  };
  const field = (name, label, props = {}, need) => (
    <div className={`field${errors[name] ? ' is-bad' : ''}`}>
      <label htmlFor={`f-${name}`}>{label}{need && <span aria-hidden="true">*</span>}</label>
      <input id={`f-${name}`} name={name} aria-required={need || undefined} aria-invalid={errors[name] ? true : undefined} aria-describedby={errors[name] ? `e-${name}` : undefined}
        onInput={() => errors[name] && setErrors({ ...errors, [name]: '' })} {...props} />
      {errors[name] && <p id={`e-${name}`} className="field__error"><svg viewBox="0 0 20 20" aria-hidden="true"><circle cx="10" cy="10" r="9" /><path d="M10 5.2v6M10 14.3v.1" /></svg>{errors[name]}</p>}
    </div>
  );

  return (
    <section className="enq" id="enquiry" tabIndex={-1} aria-labelledby="t-enquiry">
      <div className="enq__top">
        <h2 id="t-enquiry" className="giant">{enquiry.title}</h2>
        <p>{enquiry.text}</p>
      </div>
      <div className="enq__grid">
        <div className="enq__side">
          <Passport id="pass-full" />
          <fieldset className="asks">
            <legend>Ask us</legend>
            {enquiry.asks.map((a) => (
              <button type="button" key={a.q} aria-pressed={picked.includes(a)} onClick={() => ask(a)}>{a.q}</button>
            ))}
          </fieldset>
          <div className="answers" aria-live="polite">
            {picked.length > 0 && <dl>{picked.map(({ q, a }) => <div key={q}><dt>{q}</dt><dd>{a}</dd></div>)}</dl>}
            {picked.length > 0 && <p>Added to your notes.</p>}
          </div>
        </div>
        <form ref={form} className="form" onSubmit={prepare} noValidate>
          {field('company', 'Company', { autoComplete: 'organization' }, true)}
          {field('country', 'Country', { autoComplete: 'country-name' }, true)}
          {field('name', 'Your name', { autoComplete: 'name' })}
          {field('email', 'Email', { type: 'email', autoComplete: 'email', inputMode: 'email' }, true)}
          <div className="field">
            <label htmlFor="f-step">First step</label>
            <select id="f-step" name="step" value={step} onChange={(e) => setStep(e.target.value)}>{enquiry.steps.map((s) => <option key={s}>{s}</option>)}</select>
          </div>
          {field('containers', 'Containers (40 ft HC)', { inputMode: 'numeric', defaultValue: '1' })}
          {field('need', 'Growing need')}
          {field('port', 'Port of discharge')}
          <div className="field field--wide">
            <label htmlFor="f-notes">Notes and questions</label>
            <textarea id="f-notes" name="notes" rows="5" value={notes} onChange={(e) => setNotes(e.target.value)} />
          </div>
          <div className="field--wide form__go">
            <button className="btn btn--solid btn--big">Prepare enquiry</button>
            <p>* Needed. You see a summary first and choose how to send it.</p>
          </div>
          <p className="field--wide form__privacy">{PRIVACY}</p>
          {summary && (
            <div className="field--wide summary" id="summary" tabIndex={-1} role="region" aria-label="Your enquiry">
              <h3>Your enquiry</h3>
              <pre id="summary-text">{text}</pre>
              <div className="summary__go">
                {CONTACT_EMAIL
                  ? <a className="btn btn--solid" href={`mailto:${CONTACT_EMAIL}?subject=${encodeURIComponent(`Enquiry to ${BRAND}: cocopeat blocks`)}&body=${encodeURIComponent(text.replace(/\n/g, '\r\n'))}`}>Send by email</a>
                  : <button type="button" className="btn btn--solid" disabled aria-describedby="soon">Send by email</button>}
                {WHATSAPP_NUMBER
                  ? <a className="btn btn--solid" href={`https://wa.me/${WHATSAPP_NUMBER}?text=${encodeURIComponent(text)}`} target="_blank" rel="noopener noreferrer">Send on WhatsApp</a>
                  : <button type="button" className="btn btn--solid" disabled aria-describedby="soon">Send on WhatsApp</button>}
                <button type="button" className="btn btn--line" onClick={copy}>Copy enquiry</button>
              </div>
              {(!CONTACT_EMAIL || !WHATSAPP_NUMBER) && <p id="soon" className="summary__soon">{CONTACT_EMAIL || WHATSAPP_NUMBER ? 'The other way to send is coming soon.' : `${SOON}. Until then you can copy your enquiry.`}</p>}
              <p role="status">{copied}</p>
            </div>
          )}
        </form>
      </div>
    </section>
  );
}
