// Slider's pages in the app get a small bridge to this computer (BER-201): which server and
// account it is signed in to, signing it out, one more account. The same web app runs in the
// browser, where `window.sliderDesktop` does not exist – it asks for the bridge, not for the
// platform. The main process answers only Slider's own pages: this computer's and, signed in,
// the server's (online the tabs show those, live).
const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('sliderDesktop', {
  /** What this computer adds: platform, the server signed in to, its account, live or not. */
  state: () => ipcRenderer.invoke('desktop:state'),
  /** „Abmelden“: this computer signs out of the server. */
  signOut: () => ipcRenderer.invoke('desktop:signOut'),
  /** „Weiteres Konto hinzufügen“ on the server's pages: the browser signs in, the pages get it. */
  addAccount: () => ipcRenderer.invoke('desktop:addAccount'),
});
