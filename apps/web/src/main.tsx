import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { App } from './app/App';
import { installChunkReload } from './app/chunk-reload';
import { installAppUpdates } from './lib/app-version';
import {
  installClickThrough,
  installViewSwitch,
} from './features/workspaces/components/viewSwitch';
import { watchPointer } from './lib/dom';
import { installOffline } from './lib/offline';
import { installTheme } from './lib/theme';
import './styles/index.css';

installChunkReload();
installOffline();
// A new release while the app stays open: taken over quietly (app-version.ts).
installAppUpdates();
installTheme();
// A click during a view transition goes through to what stands there (viewSwitch.ts).
installClickThrough();
// A switch of views keeps its transition's look until it is done; the other view comes in piece by piece.
installViewSwitch();
// From the start: a click in the Projekte already counts in the (lazy) viewer – see useViewerShortcuts.
watchPointer();

const root = document.getElementById('root');
if (!root) throw new Error('Root element #root not found');

createRoot(root).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
