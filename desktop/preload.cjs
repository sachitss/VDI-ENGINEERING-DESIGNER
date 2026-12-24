// The only door between the page and the program: printers and printing. The page gets no access to files or to Node.
const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('designerDesktop', {
  printers: () => ipcRenderer.invoke('printers'),
  print: (job) => ipcRenderer.invoke('print', job),
  pdf: (html) => ipcRenderer.invoke('pdf', html),
});
