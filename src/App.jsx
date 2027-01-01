import { useCallback, useEffect, useRef, useState } from 'react';
import Header from './components/Header.jsx';
import Film from './components/Film.jsx';
import Story from './components/Story.jsx';
import Enquiry from './components/Enquiry.jsx';
import Footer from './components/Footer.jsx';
import { clips, spots } from './data/content.js';

const calm = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches;
const asked = () => new URLSearchParams(window.location.search).has('lite');

export default function App() {
  // film: the scroll film. still: the same story as normal sections with one picture each,
  // for reduced motion and for "Reduced quality" in the loader
  const [mode, setMode] = useState(() => (calm() || asked() ? 'still' : 'film'));
  const [phase, setPhase] = useState('load');
  const [atForm, setAtForm] = useState(false);
  const [clip, setClip] = useState('hero'); // stage of the film on the screen
  const [part, setPart] = useState('film'); // what crosses the middle of the screen: film, process, product or nothing with a link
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
      const head = document.querySelector('.head');
      io = new IntersectionObserver((l) => {
        l.forEach((e) => (e.isIntersecting ? under.add(e.target) : under.delete(e.target)));
        setAtForm(under.size > 0);
      }, { rootMargin: `0px 0px -${Math.max(0, window.innerHeight - head.offsetTop - head.offsetHeight - 6)}px 0px` });
      document.querySelectorAll('.enq__top, .enq__grid, .foot').forEach((el) => io.observe(el));
    };
    watch();
    window.addEventListener('resize', watch);
    return () => { io.disconnect(); window.removeEventListener('resize', watch); };
  }, []);

  // Which link of the header is lit
  useEffect(() => {
    const io = new IntersectionObserver((l) => l.forEach(({ isIntersecting, target: { id, classList } }) => {
      if (isIntersecting) setPart(classList.contains('track') ? 'film' : id === 'story-product' ? 'product' : id.startsWith('story-') && id !== 'story-hero' ? 'process' : '');
    }), { rootMargin: '-50% 0px -50% 0px' });
    document.querySelectorAll('.track, .still, #enquiry, .foot').forEach((el) => io.observe(el));
    return () => io.disconnect();
  }, [mode]);
  const now = part !== 'film' ? part : clip === 'hero' ? '' : clip === 'product' ? 'product' : 'process';

  const goTo = useCallback((id) => {
    const spot = spots.find((s) => s.id === id);
    const arrived = () => id === 'enquiry' && document.getElementById('enquiry')?.focus({ preventScroll: true });
    if (film.current) return film.current.goTo(spot ? clips.findIndex((c) => c.id === spot.clip) : clips.length, spot?.rest, arrived);
    document.getElementById(id === 'enquiry' ? id : `story-${id}`)?.scrollIntoView({ behavior: calm() ? 'auto' : 'smooth' });
    arrived();
    return undefined;
  }, []);

  return (
    <>
      <a className="skip" href="#enquiry" onClick={(e) => { e.preventDefault(); goTo('enquiry'); }}>Skip to enquiry</a>
      <Header goTo={goTo} hidden={(mode === 'film' && phase !== 'play') || atForm} now={now} />
      <main>
        {mode === 'film' ? <Film api={film} setPhase={setPhase} setClip={setClip} goTo={goTo} /> : <Story goTo={goTo} />}
        <Enquiry />
      </main>
      <Footer goTo={goTo} />
    </>
  );
}
