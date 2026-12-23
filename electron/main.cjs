const { app, BrowserWindow, Menu, dialog, shell } = require('electron');
const { spawn } = require('child_process');
const http = require('http');
const path = require('path');
const fs = require('fs');
const net = require('net');

const APP_TITLE = 'Folio RAG';
let mainWindow = null;
let serverProcess = null;
let activePort = 3000;

function findFreePort(preferredPort = 3000) {
  return new Promise((resolve) => {
    const tester = net.createServer();
    tester.once('error', () => {
      const fallback = net.createServer();
      fallback.listen(0, '127.0.0.1', () => {
        const addr = fallback.address();
        const port = typeof addr === 'object' && addr ? addr.port : 3000;
        fallback.close(() => resolve(port));
      });
    });
    tester.once('listening', () => {
      tester.close(() => resolve(preferredPort));
    });
    tester.listen(preferredPort, '127.0.0.1');
  });
}

function waitForServer(port, timeoutMs = 20000) {
  const start = Date.now();
  return new Promise((resolve, reject) => {
    const attempt = () => {
      const req = http.get(
        { host: '127.0.0.1', port, path: '/api/health', timeout: 1500 },
        (res) => {
          res.resume();
          if (res.statusCode && res.statusCode >= 200 && res.statusCode < 400) {
            resolve();
            return;
          }
          retry();
        }
      );
      req.on('error', retry);
      req.on('timeout', () => {
        req.destroy();
        retry();
      });
    };

    const retry = () => {
      if (Date.now() - start > timeoutMs) {
        reject(new Error('Local backend server did not start in time.'));
        return;
      }
      setTimeout(attempt, 250);
    };

    attempt();
  });
}

function startBackendServer(port) {
  const isDev = !app.isPackaged;
  const appRoot = isDev ? path.resolve(__dirname, '..') : process.resourcesPath;
  const serverEntry = path.join(appRoot, 'server.ts');
  const userDataDir = path.join(app.getPath('userData'), 'data');
  fs.mkdirSync(userDataDir, { recursive: true });

  const env = {
    ...process.env,
    PORT: String(port),
    NODE_ENV: 'production',
    FOLIO_DATA_DIR: userDataDir,
  };

  // Prefer Node + tsx CLI when running from source or packaged resources
  const tsxBin = path.join(
    isDev ? appRoot : path.resolve(__dirname, '..'),
    'node_modules',
    '.bin',
    process.platform === 'win32' ? 'tsx.cmd' : 'tsx'
  );

  const command = fs.existsSync(tsxBin) ? tsxBin : process.execPath;
  const args = fs.existsSync(tsxBin)
    ? [serverEntry]
    : ['--experimental-strip-types', serverEntry];

  serverProcess = spawn(command, args, {
    cwd: appRoot,
    env,
    stdio: ['ignore', 'pipe', 'pipe'],
    shell: process.platform === 'win32' && command.endsWith('.cmd'),
    windowsHide: true,
  });

  serverProcess.stdout.on('data', (chunk) => {
    console.log(`[server] ${chunk.toString().trim()}`);
  });
  serverProcess.stderr.on('data', (chunk) => {
    console.error(`[server] ${chunk.toString().trim()}`);
  });
}

function stopBackendServer() {
  if (!serverProcess) return;
  try {
    serverProcess.kill('SIGTERM');
  } catch {
    // Process may have already exited
  }
  serverProcess = null;
}

function buildMenu() {
  const template = [
    {
      label: 'File',
      submenu: [
        {
          label: 'Open Data Folder',
          click: () => {
            const dataPath = path.join(app.getPath('userData'), 'data');
            fs.mkdirSync(dataPath, { recursive: true });
            void shell.openPath(dataPath);
          },
        },
        { type: 'separator' },
        { role: 'quit' },
      ],
    },
    { role: 'editMenu' },
    { role: 'viewMenu' },
    { role: 'windowMenu' },
  ];
  Menu.setApplicationMenu(Menu.buildFromTemplate(template));
}

function createWindow(port) {
  mainWindow = new BrowserWindow({
    width: 1320,
    height: 860,
    minWidth: 900,
    minHeight: 620,
    title: APP_TITLE,
    backgroundColor: '#F8F9FB',
    autoHideMenuBar: true,
    webPreferences: {
      preload: path.join(__dirname, 'preload.cjs'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
    },
  });

  mainWindow.webContents.setWindowOpenHandler(({ url }) => {
    if (/^https?:\/\//i.test(url)) {
      void shell.openExternal(url);
    }
    return { action: 'deny' };
  });

  mainWindow.on('closed', () => {
    mainWindow = null;
  });

  void mainWindow.loadURL(`http://127.0.0.1:${port}`);
}

const gotSingleInstanceLock = app.requestSingleInstanceLock();
if (!gotSingleInstanceLock) {
  app.quit();
} else {
  app.on('second-instance', () => {
    if (mainWindow) {
      if (mainWindow.isMinimized()) mainWindow.restore();
      mainWindow.focus();
    }
  });

  app.whenReady().then(async () => {
    buildMenu();
    try {
      activePort = await findFreePort(3000);
      startBackendServer(activePort);
      await waitForServer(activePort);
      createWindow(activePort);
    } catch (err) {
      dialog.showErrorBox(
        `${APP_TITLE} — Startup Error`,
        err instanceof Error ? err.message : 'Unable to start the local Folio RAG server.'
      );
      stopBackendServer();
      app.quit();
    }
  });

  app.on('before-quit', () => {
    stopBackendServer();
  });

  app.on('window-all-closed', () => {
    stopBackendServer();
    if (process.platform !== 'darwin') {
      app.quit();
    }
  });
}
