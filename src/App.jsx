import { useCallback, useEffect, useRef, useState } from 'react';
import Header from './components/Header.jsx';
import Film from './components/Film.jsx';
import Story from './components/Story.jsx';
import Enquiry from './components/Enquiry.jsx';
import Footer from './components/Footer.jsx';
import { clips } from './data/content.js';

const calm = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches;
const asked = () => new URLSearchParams(window.location.search).has('lite');

export default function App() {
  // film: the scroll film. still: the same story as normal sections with one picture each,
  // for reduced motion and for "Reduced quality" in the loader
  const [mode, setMode] = useState(() => (calm() || asked() ? 'still' : 'film'));
  const [phase, setPhase] = useState('load');
  const [atForm, setAtForm] = useState(false);
  const film = useRef(null);

  useEffect(() => {
    window.gaiaLoader.on(null, () => setMode('still'));
  }, []);

  // The header makes way as soon as headings, passport or form rows would slide under it
  useEffect(() => {
    const under = new Set();
    let io;
    const watch = () => {
      io?.disconnect();
      under.clear();
      io = new IntersectionObserver((l) => {
        l.forEach((e) => (e.isIntersecting ? under.add(e.target) : under.delete(e.target)));
        setAtForm(under.size > 0);
      }, { rootMargin: `0px 0px -${Math.max(0, window.innerHeight - 84)}px 0px` });
      document.querySelectorAll('.enq__top, .enq__grid, .foot').forEach((el) => io.observe(el));
    };
    watch();
    window.addEventListener('resize', watch);
    return () => { io.disconnect(); window.removeEventListener('resize', watch); };
  }, []);

  const goTo = useCallback((id) => {
    const i = id === 'enquiry' ? clips.length : clips.findIndex((c) => c.id === id);
    const arrived = () => id === 'enquiry' && document.getElementById('enquiry')?.focus({ preventScroll: true });
    if (film.current) return film.current.goTo(i, arrived);
    document.getElementById(id === 'enquiry' ? id : `story-${id}`)?.scrollIntoView({ behavior: calm() ? 'auto' : 'smooth' });
    arrived();
    return undefined;
  }, []);

  return (
    <>
      <a className="skip" href="#enquiry" onClick={(e) => { e.preventDefault(); goTo('enquiry'); }}>Skip to enquiry</a>
      <Header goTo={goTo} hidden={(mode === 'film' && phase !== 'play') || atForm} />
      <main>
        {mode === 'film' ? <Film api={film} phase={phase} setPhase={setPhase} goTo={goTo} /> : <Story goTo={goTo} />}
        <Enquiry />
      </main>
      <Footer goTo={goTo} />
    </>
  );
}
