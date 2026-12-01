// The render helper: this app started by its local service (`--eigen-render-helper`) as the
// service's server Chrome – its Chromium draws the slide pictures, PDFs and previews
// (apps/api/src/render/electron.ts). One hidden window, which the service drives over a pipe
// (`--remote-debugging-pipe`, no port another program could reach); no Dock icon, no menu, no
// other window, its own profile. Electron's CDP has no `Page.printToPDF`: the window asks for
// `printToPDF` through its preload.
import { app, BrowserWindow, ipcMain, Menu } from 'electron';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));

// The service's temporary profile, never the app's own data: no cookie, cache or setting of the
// person's windows reaches the render window.
const profile = app.commandLine.getSwitchValue('user-data-dir');
if (!profile) throw new Error('The render helper needs --user-data-dir');
app.setPath('userData', profile);
app.setPath('sessionData', profile);
Menu.setApplicationMenu(null);
// No Dock icon, not in the app switcher – from the start: set earlier, Electron makes it a regular
// app as it finishes launching; set once ready, the Dock shows it for a moment.
if (process.platform === 'darwin') {
  app.on('will-finish-launching', () => app.setActivationPolicy('accessory'));
}

let window = null;

// Chrome ends with the pipe that drives it, Electron does not: a service that died (killed,
// crashed) would leave its helper running for ever. It goes once its parent – the service – has.
const service = process.ppid;
setInterval(() => {
  if (process.ppid !== service) app.exit(0);
}, 2000).unref();

ipcMain.handle('render-helper:print', async (event, options) => {
  if (event.sender !== window?.webContents) throw new Error('Not the render window');
  return Buffer.from(await event.sender.printToPDF(options)).toString('base64');
});

app.whenReady().then(() => {
  window = new BrowserWindow({
    show: false,
    width: 1280,
    height: 720,
    // Drawn and captured without ever showing.
    paintWhenInitiallyHidden: true,
    webPreferences: {
      preload: path.join(here, 'render-helper-preload.cjs'),
      sandbox: true,
      contextIsolation: true,
      nodeIntegration: false,
      backgroundThrottling: false,
      spellcheck: false,
    },
  });
  window.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
  window.webContents.session.setPermissionRequestHandler((_contents, _permission, done) =>
    done(false),
  );
  // The service closes the browser by closing its window.
  window.on('closed', () => app.quit());
  void window.loadURL('about:blank');
});
