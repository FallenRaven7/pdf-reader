const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('dailyPdfDesktop', {
  openPdf: () => ipcRenderer.invoke('dialog:openPdf'),
  openPdfs: () => ipcRenderer.invoke('dialog:openPdfs'),
  readPdf: (filePath) => ipcRenderer.invoke('fs:readPdf', filePath),
  saveFile: (options) => ipcRenderer.invoke('dialog:saveFile', options),
  writeFile: (filePath, data) => ipcRenderer.invoke('fs:writeFile', { filePath, data }),
  revealInFolder: (filePath) => ipcRenderer.invoke('shell:showItemInFolder', filePath),
  getPendingPdfPath: () => ipcRenderer.invoke('app:getPendingPdfPath'),
  getInfo: () => ipcRenderer.invoke('app:getInfo'),
  onOpenExternalPdf: (callback) => {
    if (typeof callback !== 'function') return () => {};
    const listener = (_event, filePath) => callback(filePath);
    ipcRenderer.on('app:open-external-pdf', listener);
    return () => ipcRenderer.removeListener('app:open-external-pdf', listener);
  },
  onMenuCommand: (callback) => {
    if (typeof callback !== 'function') return () => {};
    const listener = (_event, command) => callback(command);
    ipcRenderer.on('menu:command', listener);
    return () => ipcRenderer.removeListener('menu:command', listener);
  },
});
