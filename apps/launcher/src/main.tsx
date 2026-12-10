import './styles/fonts.css';
import './styles/tokens.css';
import './styles/themes.css';
import './styles/global.css';
import './styles/ui.css';
import React from 'react';
import ReactDOM from 'react-dom/client';
import App from './App';
import { hydrate } from './data/storage';
import { bootAppearance } from './data/appearance';
import { seedStores } from './data/dataSource';

// The boot order (config layering): the personal stores live in the service's
// file now — the cache fills FIRST (a few ms over the seam), then the saved
// theme goes on <html>, the stores' snapshots re-read what the file holds, and
// only then does React render. Nothing may touch the stores before this: a read
// at import finds an empty cache, and a write there would land in the file.
// A failed hydrate still renders — the UI shows its empty states, writes queue.
const root = ReactDOM.createRoot(document.getElementById('root')!);
hydrate()
  .catch((e) => console.error('the personal stores did not load — rendering empty', e))
  .finally(() => {
    bootAppearance();
    seedStores();
    root.render(
      <React.StrictMode>
        <App />
      </React.StrictMode>,
    );
  });
