import React from 'react';
import ReactDOM from 'react-dom/client';
import '@astryxdesign/core/reset.css';
import '@astryxdesign/core/astryx.css';
import { App } from './App.js';
import { AuthGate } from './AuthGate.js';

ReactDOM.createRoot(document.getElementById('root')!).render(
  <React.StrictMode>
    <AuthGate>{(ctx) => <App {...ctx} />}</AuthGate>
  </React.StrictMode>,
);
