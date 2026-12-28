import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { App } from './app/App';
import { installChunkReload } from './app/chunk-reload';
import { installAppUpdates } from './lib/app-version';
import { watchEscapeFocus, watchPointer } from './lib/dom';
import { watchInstall } from './lib/install';
import { language } from './lib/i18n';
import { installOffline } from './lib/offline';
import { installTileSize } from './lib/preferences/tile-size';
import { installTheme } from './lib/theme';
import './styles/index.css';

// What a screen reader speaks, a browser offers to translate and handwriting is read in.
document.documentElement.lang = language;
installChunkReload();
installOffline();
watchInstall();
// A new release while the app stays open: taken over quietly (app-version.ts).
installAppUpdates();
installTheme();
installTileSize();
// From the start: a click before a lazy page is loaded already counts (`tabStep` in lib/dom.ts).
watchPointer();
watchEscapeFocus();

const root = document.getElementById('root');
if (!root) throw new Error('Root element #root not found');

createRoot(root).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
