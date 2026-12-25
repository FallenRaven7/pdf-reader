const { app, BrowserWindow, Menu, dialog, ipcMain, shell } = require('electron');
const fs = require('node:fs');
const fsp = require('node:fs/promises');
const path = require('node:path');

let mainWindow = null;
let rendererReady = false;
let pendingPdfPath = null;

function isValidPdfPath(filePath) {
  if (typeof filePath !== 'string' || !filePath.trim()) return false;
  if (!filePath.toLowerCase().endsWith('.pdf')) return false;
  try {
    return fs.existsSync(filePath) && fs.statSync(filePath).isFile();
  } catch {
    return false;
  }
}

function extractPdfArg(argv) {
  if (!Array.isArray(argv)) return null;
  for (let i = 1; i < argv.length; i++) {
    const candidate = argv[i];
    if (!candidate || candidate.startsWith('-')) continue;
    if (isValidPdfPath(candidate)) {
      return path.resolve(candidate);
    }
  }
  return null;
}

const initialPdf = extractPdfArg(process.argv);
if (initialPdf) {
  pendingPdfPath = initialPdf;
}

const gotLock = app.requestSingleInstanceLock();
if (!gotLock) {
  app.quit();
} else {
  app.on('second-instance', (_event, commandLine) => {
    const incomingPdf = extractPdfArg(commandLine);
    if (mainWindow) {
      if (mainWindow.isMinimized()) mainWindow.restore();
      mainWindow.focus();
      if (incomingPdf) {
        if (rendererReady) {
          mainWindow.webContents.send('app:open-external-pdf', incomingPdf);
        } else {
          pendingPdfPath = incomingPdf;
        }
      }
    }
  });
}

function buildAppMenu() {
  const sendMenuCmd = (cmd) => {
    if (mainWindow && !mainWindow.isDestroyed()) {
      mainWindow.webContents.send('menu:command', cmd);
    }
  };

  const viewSubmenu = [
    { role: 'reload' },
    { role: 'forceReload' },
    ...(!app.isPackaged ? [{ role: 'toggleDevTools' }] : []),
    { type: 'separator' },
    { role: 'resetZoom' },
    { role: 'zoomIn' },
    { role: 'zoomOut' },
    { type: 'separator' },
    { role: 'togglefullscreen' },
  ];

  const template = [
    {
      label: 'File',
      submenu: [
        {
          label: 'Open PDF...',
          accelerator: 'CmdOrCtrl+O',
          click: () => sendMenuCmd('open'),
        },
        {
          label: 'Save',
          accelerator: 'CmdOrCtrl+S',
          click: () => sendMenuCmd('save'),
        },
        {
          label: 'Save As...',
          accelerator: 'CmdOrCtrl+Shift+S',
          click: () => sendMenuCmd('save-as'),
        },
        { type: 'separator' },
        { role: 'quit' },
      ],
    },
    {
      label: 'Edit',
      submenu: [
        { role: 'undo' },
        { role: 'redo' },
        { type: 'separator' },
        { role: 'cut' },
        { role: 'copy' },
        { role: 'paste' },
        { role: 'selectAll' },
      ],
    },
    {
      label: 'View',
      submenu: viewSubmenu,
    },
  ];

  Menu.setApplicationMenu(Menu.buildFromTemplate(template));
}

function createWindow() {
  const iconPath = path.join(__dirname, '../build/icon.png');
  mainWindow = new BrowserWindow({
    width: 1280,
    height: 820,
    minWidth: 900,
    minHeight: 600,
    backgroundColor: '#1e1e1e',
    title: 'DailyPDF — Desktop PDF Reader & Toolkit',
    icon: fs.existsSync(iconPath) ? iconPath : undefined,
    webPreferences: {
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      preload: path.join(__dirname, 'preload.cjs'),
    },
  });

  rendererReady = false;
  mainWindow.webContents.on('did-finish-load', () => {
    rendererReady = true;
    if (pendingPdfPath) {
      const target = pendingPdfPath;
      pendingPdfPath = null;
      mainWindow.webContents.send('app:open-external-pdf', target);
    }
  });

  mainWindow.webContents.setWindowOpenHandler(({ url }) => {
    if (/^https?:\/\//i.test(url)) {
      shell.openExternal(url);
    }
    return { action: 'deny' };
  });

  const devUrl = process.env.VITE_DEV_SERVER_URL;
  if (devUrl && !app.isPackaged) {
    mainWindow.loadURL(devUrl);
  } else {
    mainWindow.loadFile(path.join(__dirname, '../dist/index.html'));
  }

  mainWindow.on('closed', () => {
    mainWindow = null;
    rendererReady = false;
  });
}

function toNodeBuffer(data) {
  if (Buffer.isBuffer(data)) return data;
  if (data instanceof Uint8Array) return Buffer.from(data.buffer, data.byteOffset, data.byteLength);
  if (data instanceof ArrayBuffer) return Buffer.from(data);
  if (ArrayBuffer.isView(data)) {
    return Buffer.from(data.buffer, data.byteOffset, data.byteLength);
  }
  throw new Error('Invalid binary payload provided for file save.');
}

function registerIpcHandlers() {
  ipcMain.handle('dialog:openPdf', async () => {
    const result = await dialog.showOpenDialog(mainWindow, {
      title: 'Open PDF Document',
      properties: ['openFile'],
      filters: [{ name: 'PDF Documents', extensions: ['pdf'] }],
    });
    if (result.canceled || result.filePaths.length === 0) {
      return { canceled: true };
    }
    const filePath = result.filePaths[0];
    const buf = await fsp.readFile(filePath);
    return {
      canceled: false,
      path: filePath,
      name: path.basename(filePath),
      data: new Uint8Array(buf),
    };
  });

  ipcMain.handle('dialog:openPdfs', async () => {
    const result = await dialog.showOpenDialog(mainWindow, {
      title: 'Select PDF Documents',
      properties: ['openFile', 'multiSelections'],
      filters: [{ name: 'PDF Documents', extensions: ['pdf'] }],
    });
    if (result.canceled || result.filePaths.length === 0) {
      return { canceled: true, files: [] };
    }
    const files = await Promise.all(
      result.filePaths.map(async (filePath) => {
        const buf = await fsp.readFile(filePath);
        return {
          path: filePath,
          name: path.basename(filePath),
          data: new Uint8Array(buf),
        };
      })
    );
    return { canceled: false, files };
  });

  ipcMain.handle('fs:readPdf', async (_event, filePath) => {
    if (!isValidPdfPath(filePath)) {
      throw new Error('The requested PDF file does not exist or is not a valid .pdf path.');
    }
    const resolved = path.resolve(filePath);
    const buf = await fsp.readFile(resolved);
    return {
      path: resolved,
      name: path.basename(resolved),
      data: new Uint8Array(buf),
    };
  });

  ipcMain.handle('dialog:saveFile', async (_event, payload) => {
    const { defaultName = 'document.pdf', filters, data } = payload || {};
    const defaultFilters =
      Array.isArray(filters) && filters.length > 0
        ? filters
        : [{ name: 'All Files', extensions: ['*'] }];

    const result = await dialog.showSaveDialog(mainWindow, {
      title: 'Save File',
      defaultPath: defaultName,
      filters: defaultFilters,
    });
    if (result.canceled || !result.filePath) {
      return { saved: false, canceled: true };
    }
    await fsp.writeFile(result.filePath, toNodeBuffer(data));
    return { saved: true, path: result.filePath };
  });

  ipcMain.handle('fs:writeFile', async (_event, payload) => {
    const { filePath, data } = payload || {};
    if (typeof filePath !== 'string' || !filePath.toLowerCase().endsWith('.pdf')) {
      throw new Error('Direct save only supports valid .pdf file paths.');
    }
    const resolved = path.resolve(filePath);
    if (!fs.existsSync(resolved) || !fs.statSync(resolved).isFile()) {
      throw new Error('Target PDF file no longer exists on disk.');
    }
    await fsp.writeFile(resolved, toNodeBuffer(data));
    return { saved: true, path: resolved };
  });

  ipcMain.handle('shell:showItemInFolder', async (_event, filePath) => {
    if (typeof filePath === 'string' && fs.existsSync(filePath)) {
      shell.showItemInFolder(path.resolve(filePath));
      return true;
    }
    return false;
  });

  ipcMain.handle('app:getPendingPdfPath', () => {
    const next = pendingPdfPath;
    pendingPdfPath = null;
    return next;
  });

  ipcMain.handle('app:getInfo', () => ({
    name: app.getName(),
    version: app.getVersion(),
    platform: process.platform,
    isPackaged: app.isPackaged,
  }));
}

app.whenReady().then(() => {
  buildAppMenu();
  registerIpcHandlers();
  createWindow();

  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) {
      createWindow();
    }
  });
});

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') {
    app.quit();
  }
});
