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
  const film = useRef(null);

  useEffect(() => {
    window.gaiaLoader.on(null, () => setMode('still'));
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
      <Header goTo={goTo} hidden={mode === 'film' && phase !== 'play'} />
      <main>
        {mode === 'film' ? <Film api={film} phase={phase} setPhase={setPhase} goTo={goTo} /> : <Story goTo={goTo} />}
        <Enquiry />
      </main>
      <Footer />
    </>
  );
}
