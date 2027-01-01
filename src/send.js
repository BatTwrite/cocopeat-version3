import { EMAILJS } from './config.js';

/** Sends one enquiry through the EmailJS web address, so no extra package is needed. Throws when it was not accepted. */
export async function sendEnquiry(fields, text, title) {
  const stop = new AbortController();
  const timer = setTimeout(() => stop.abort(), 20000);
  try {
    const r = await fetch('https://api.emailjs.com/api/v1.0/email/send', {
      method: 'POST',
      signal: stop.signal,
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ service_id: EMAILJS.service, template_id: EMAILJS.template, user_id: EMAILJS.key, template_params: { ...fields, title, message: text, reply_to: fields.email } }),
    });
    if (!r.ok) throw new Error(`EmailJS: ${r.status}`);
  } finally { clearTimeout(timer); }
}
