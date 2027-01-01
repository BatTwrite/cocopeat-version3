import { useState } from 'react';
import { BRAND } from '../data/content.js';
import logo from '../assets/logo-light.png';

export const Logo = () => <i className="logo" style={{ '--logo': `url(${logo})` }} aria-hidden="true" />;

export default function Header({ goTo, hidden, now }) {
  const [open, setOpen] = useState(false);
  const go = (id) => (e) => {
    e.preventDefault();
    setOpen(false);
    goTo(id);
  };
  return (
    <header className={`head frosted${hidden ? ' is-hidden' : ''}${open ? ' is-open' : ''}`} onKeyDown={(e) => e.key === 'Escape' && setOpen(false)}>
      <a className="brand" href="#top" onClick={go('hero')} aria-label={`${BRAND}, back to the start`}>
        <Logo />
        <span>{BRAND}</span>
      </a>
      <button type="button" className="head__menu" aria-expanded={open} aria-controls="menu" onClick={() => setOpen(!open)}>
        {open ? 'Close' : 'Menu'}
      </button>
      <nav id="menu" aria-label="Main">
        <a href="#process" aria-current={now === 'process' ? 'true' : undefined} onClick={go('press')}>Our process</a>
        <a href="#product" aria-current={now === 'product' ? 'true' : undefined} onClick={go('product')}>Product</a>
      </nav>
      <a className="btn btn--solid" href="#enquiry" onClick={go('enquiry')}>Get a quote</a>
    </header>
  );
}
