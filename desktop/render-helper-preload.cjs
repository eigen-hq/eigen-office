// The render helper's window (render-helper.mjs): its print, for the local service's PDFs.
const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('eigenHelper', {
  printToPdf: (options) => ipcRenderer.invoke('render-helper:print', options),
});
