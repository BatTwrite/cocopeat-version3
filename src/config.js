/*
 * Contact details, in one place. The enquiry form and the footer read them from here.
 * While a value is empty the site says "Contact details coming soon" and hides what needs it.
 */

// TODO(client): the address enquiries should go to
export const CONTACT_EMAIL = '';

// TODO(client): WhatsApp number with country code, digits only, no + and no spaces
export const WHATSAPP_NUMBER = '';

/*
 * EmailJS (emailjs.com) sends the enquiry form without a server of our own. TODO(client): put the three values of the
 * account into .env.local, or into the environment variables of the web host, see .env.example. All three are public by design.
 */
const env = import.meta.env;
export const EMAILJS = { service: env.VITE_EMAILJS_SERVICE_ID || '', template: env.VITE_EMAILJS_TEMPLATE_ID || '', key: env.VITE_EMAILJS_PUBLIC_KEY || '' };
export const CAN_SEND = Boolean(EMAILJS.service && EMAILJS.template && EMAILJS.key);

// TODO(client): full addresses of the profiles. One without an address is not shown
export const SOCIALS = { Instagram: '', LinkedIn: '', YouTube: '', Facebook: '' };

export const SOON = 'Contact details coming soon';
export const PRIVACY = 'Privacy: this site does not store what you type. Your enquiry leaves your device only when you send it.' + (CAN_SEND ? ' It is then delivered by the email service EmailJS.' : '');
