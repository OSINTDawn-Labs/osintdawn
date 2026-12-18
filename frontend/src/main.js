import React from 'react';
import { createRoot } from 'react-dom/client';
import { App } from './app/App.js';
import { html } from './ui/html.js';
import { store } from './state.js';

const savedTheme = localStorage.getItem('dawn.theme');
if (savedTheme === 'light' || savedTheme === 'dark') store.set({ theme: savedTheme });

createRoot(document.getElementById('root')).render(html`<${App} />`);
