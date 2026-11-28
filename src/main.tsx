import React from 'react';
import ReactDOM from 'react-dom/client';
import App from './App';
import { act } from './store';
import { defaultsForView } from './lib/view';
import type { Layout, ViewId } from './types';
import './index.css';

// Deep links, e.g. /?view=upcoming&layout=calendar or /?add=1 (used by the PWA shortcuts).
const params = new URLSearchParams(location.search);
const view = params.get('view');
const layout = params.get('layout');
if (view && /^(inbox|today|upcoming|completed|stats|list:.+|label:.+)$/.test(view)) act().setView(view as ViewId);
if (layout === 'list' || layout === 'board' || layout === 'calendar') act().setLayout(layout as Layout);
if (params.has('add')) act().openQuickAdd(defaultsForView(act().view));
if (location.search) history.replaceState(null, '', location.pathname);

ReactDOM.createRoot(document.getElementById('root')!).render(
  <React.StrictMode>
    <App />
  </React.StrictMode>
);

// Offline support + installability (only in production builds, so dev reloads stay fresh).
if (import.meta.env.PROD && 'serviceWorker' in navigator) {
  window.addEventListener('load', () => {
    navigator.serviceWorker.register('/sw.js').catch(() => { /* offline mode unavailable */ });
  });
}
