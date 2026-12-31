import { useState } from 'react';
import { BRAND } from '../data/content.js';
import logo from '../assets/logo-light.png';

export const Logo = () => <i className="logo" style={{ '--logo': `url(${logo})` }} aria-hidden="true" />;

export default function Header({ goTo, hidden }) {
  const [open, setOpen] = useState(false);
  const go = (id) => (e) => {
    e.preventDefault();
    setOpen(false);
    goTo(id);
  };
  return (
    <header className={`head${hidden ? ' is-hidden' : ''}${open ? ' is-open' : ''}`} onKeyDown={(e) => e.key === 'Escape' && setOpen(false)}>
      <a className="brand" href="#top" onClick={go('hero')} aria-label={`${BRAND}, back to the start`}>
        <Logo />
        <span>{BRAND}</span>
      </a>
      <button type="button" className="head__menu" aria-expanded={open} aria-controls="menu" onClick={() => setOpen(!open)}>
        {open ? 'Close' : 'Menu'}
      </button>
      <nav id="menu" aria-label="Main">
        <a href="#process" onClick={go('pour')}>Our process</a>
        <a href="#products" onClick={go('product')}>Products</a>
      </nav>
      <a className="btn btn--solid" href="#enquiry" onClick={go('enquiry')}>Get a quote</a>
    </header>
  );
}
