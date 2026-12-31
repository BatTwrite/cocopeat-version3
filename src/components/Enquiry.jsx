import { useRef, useState } from 'react';
import { BRAND, enquiry } from '../data/content.js';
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
 * There is no backend: the form checks the entries and turns them into text the visitor can copy.
 * To send enquiries somewhere, do it in `prepare` once an address or service has been chosen.
 */
export default function Enquiry() {
  const form = useRef(null);
  const [errors, setErrors] = useState({});
  const [summary, setSummary] = useState(null);
  const [copied, setCopied] = useState('');
  const [notes, setNotes] = useState('');

  const ask = (q) => {
    // Each question goes on a line of its own; a second click takes it out again
    setNotes((n) => {
      const lines = n.split('\n').filter((l) => l.trim());
      return (lines.includes(q) ? lines.filter((l) => l !== q) : [...lines, q]).join('\n');
    });
  };
  const prepare = (e) => {
    e.preventDefault();
    const v = Object.fromEntries([...new FormData(form.current)].map(([k, x]) => [k, x.trim()]));
    const bad = Object.fromEntries(Object.entries(check(v)).filter(([, m]) => m));
    setErrors(bad);
    const first = Object.keys(bad)[0];
    if (first) {
      setSummary(null);
      form.current.elements[first].focus();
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
      setCopied('Copied. Paste it into your message to us.');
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
      {errors[name] && <p id={`e-${name}`} className="field__error">{errors[name]}</p>}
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
            {enquiry.asks.map((q) => (
              <button type="button" key={q} aria-pressed={notes.split('\n').includes(q)} onClick={() => ask(q)}>{q}</button>
            ))}
          </fieldset>
        </div>
        <form ref={form} className="form" onSubmit={prepare} noValidate>
          {field('company', 'Company', { autoComplete: 'organization' }, true)}
          {field('country', 'Country', { autoComplete: 'country-name' }, true)}
          {field('name', 'Your name', { autoComplete: 'name' })}
          {field('email', 'Email', { type: 'email', autoComplete: 'email', inputMode: 'email' }, true)}
          <div className="field">
            <label htmlFor="f-step">First step</label>
            <select id="f-step" name="step" defaultValue={enquiry.steps[0]}>{enquiry.steps.map((s) => <option key={s}>{s}</option>)}</select>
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
            <p>* Needed. Nothing is sent: you get a summary to copy.</p>
          </div>
          {summary && (
            <div className="field--wide summary" id="summary" tabIndex={-1} role="region" aria-label="Your enquiry">
              <h3>Your enquiry</h3>
              <pre id="summary-text">{text}</pre>
              <div className="summary__go">
                <button type="button" className="btn btn--solid" onClick={copy}>Copy enquiry</button>
                <p role="status">{copied}</p>
              </div>
            </div>
          )}
        </form>
      </div>
    </section>
  );
}
