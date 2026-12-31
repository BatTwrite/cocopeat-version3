import React from 'react';
import ReactDOM from 'react-dom/client';
import '@fontsource/anton/latin-400.css';
import '@fontsource-variable/figtree';
import './styles/global.css';
import App from './App.jsx';

// A refresh always starts the story at the beginning, behind the loader
window.history.scrollRestoration = 'manual';
window.scrollTo(0, 0);
document.fonts.load('400 40px Anton').then(() => document.getElementById('loader')?.classList.add('has-type'), () => {});

ReactDOM.createRoot(document.getElementById('root')).render(<App />);
