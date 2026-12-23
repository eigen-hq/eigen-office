import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { App } from './app/App';
import { installChunkReload } from './app/chunk-reload';
import { installAppUpdates } from './lib/app-version';
import { watchEscapeFocus, watchPointer } from './lib/dom';
import { watchInstall } from './lib/install';
import { installOffline } from './lib/offline';
import { installTheme } from './lib/theme';
import './styles/index.css';

installChunkReload();
installOffline();
watchInstall();
// A new release while the app stays open: taken over quietly (app-version.ts).
installAppUpdates();
installTheme();
// From the start: a click in the Projekte already counts in the (lazy) viewer – see useViewerShortcuts.
watchPointer();
watchEscapeFocus();

const root = document.getElementById('root');
if (!root) throw new Error('Root element #root not found');

createRoot(root).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
