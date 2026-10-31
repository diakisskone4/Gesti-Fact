/**
 * Gesti-Fact — application de bureau (Electron).
 * Démarre le serveur local (Django + SQLite) puis affiche l'interface dans une fenêtre.
 * Tout fonctionne sur 127.0.0.1 : aucune connexion Internet n'est nécessaire.
 */
const { app, BrowserWindow, dialog, Menu, shell } = require('electron');
const { spawn, execFile } = require('child_process');
const fs = require('fs');
const http = require('http');
const path = require('path');

// Port fixe : la session (jetons de connexion) est mémorisée par origine
const PORT = Number(process.env.GESTIFACT_PORT || 8765);
const ORIGIN = `http://127.0.0.1:${PORT}`;
const DATA_DIR = path.join(process.env.LOCALAPPDATA || app.getPath('appData'), 'Gesti-Fact');

let server = null;
let mainWindow = null;
let splash = null;
let quitting = false;

if (!app.requestSingleInstanceLock()) {
  app.quit();
} else {
  app.on('second-instance', () => {
    const win = mainWindow || splash;
    if (win) {
      if (win.isMinimized()) win.restore();
      win.focus();
    }
  });
  app.whenReady().then(start);
}

/** Commande du serveur : exécutable compilé (installé) ou Python du projet (développement). */
function serverCommand() {
  if (app.isPackaged) {
    return {
      cmd: path.join(process.resourcesPath, 'backend', 'gestifact-server.exe'),
      args: ['--frontend', path.join(process.resourcesPath, 'web')],
      cwd: path.join(process.resourcesPath, 'backend'),
    };
  }
  const backend = path.resolve(__dirname, '..', 'backend');
  const python = path.join(backend, '.venv', 'Scripts', 'python.exe');
  return {
    cmd: fs.existsSync(python) ? python : 'python',
    args: ['desktop_server.py', '--frontend', path.resolve(__dirname, '..', 'frontend', 'dist')],
    cwd: backend,
  };
}

/** Le port répond-il déjà avec un serveur Gesti-Fact ? */
function probe() {
  return new Promise((resolve) => {
    const req = http.get(`${ORIGIN}/`, { timeout: 1500 }, (res) => {
      res.resume();
      resolve(String(res.headers.server || '').includes('Gesti-Fact') ? 'ours' : 'other');
    });
    req.on('timeout', () => req.destroy());
    req.on('error', () => resolve('free'));
  });
}

async function waitForServer(timeoutMs = 90000) {
  const started = Date.now();
  while (Date.now() - started < timeoutMs) {
    if (server && server.exitCode !== null) throw new Error(`Le serveur local s'est arrêté (code ${server.exitCode}).`);
    if ((await probe()) === 'ours') return;
    await new Promise((r) => setTimeout(r, 400));
  }
  throw new Error('Le serveur local ne répond pas.');
}

function startServer() {
  const { cmd, args, cwd } = serverCommand();
  fs.mkdirSync(DATA_DIR, { recursive: true });
  const log = fs.openSync(path.join(DATA_DIR, 'server.log'), 'a');
  server = spawn(cmd, [...args, '--port', String(PORT), '--data-dir', DATA_DIR], {
    cwd,
    windowsHide: true,
    stdio: ['ignore', log, log],
    env: { ...process.env, PYTHONUNBUFFERED: '1', PYTHONIOENCODING: 'utf-8' },
  });
  server.on('error', (err) => showFatal(`Impossible de lancer le serveur local : ${err.message}`));
}

function stopServer() {
  if (!server || server.exitCode !== null) return;
  // Arrête aussi les processus enfants du serveur
  execFile('taskkill', ['/pid', String(server.pid), '/t', '/f'], () => {});
  server = null;
}

function createSplash() {
  splash = new BrowserWindow({
    width: 420, height: 300, frame: false, resizable: false, show: true,
    backgroundColor: '#1F3A5F', icon: path.join(__dirname, 'build', 'icon.png'),
  });
  splash.loadFile(path.join(__dirname, 'splash.html'));
  splash.on('closed', () => { splash = null; });
}

function showFatal(message) {
  dialog.showErrorBox('Gesti-Fact', `${message}\n\nJournal : ${path.join(DATA_DIR, 'server.log')}`);
  quitting = true;
  stopServer();
  app.quit();
}

function createMainWindow() {
  mainWindow = new BrowserWindow({
    width: 1280,
    height: 820,
    minWidth: 900,
    minHeight: 600,
    show: false,
    title: 'Gesti-Fact',
    backgroundColor: '#F4F6F9',
    autoHideMenuBar: true,
    icon: path.join(__dirname, 'build', 'icon.png'),
    webPreferences: { contextIsolation: true, sandbox: true, spellcheck: false },
  });

  // Aperçu PDF (blob:) et pages internes : nouvelle fenêtre ; liens externes : navigateur
  mainWindow.webContents.setWindowOpenHandler(({ url }) => {
    if (url === '' || url === 'about:blank' || url.startsWith('blob:') || url.startsWith(ORIGIN)) {
      return {
        action: 'allow',
        overrideBrowserWindowOptions: {
          width: 1000, height: 800, autoHideMenuBar: true, title: 'Gesti-Fact — Facture',
          icon: path.join(__dirname, 'build', 'icon.png'),
        },
      };
    }
    if (/^https?:|^mailto:|^tel:/.test(url)) shell.openExternal(url);
    return { action: 'deny' };
  });
  mainWindow.webContents.on('will-navigate', (event, url) => {
    if (!url.startsWith(ORIGIN)) {
      event.preventDefault();
      if (/^https?:/.test(url)) shell.openExternal(url);
    }
  });

  mainWindow.once('ready-to-show', () => {
    splash?.close();
    mainWindow.maximize();
    mainWindow.show();
  });
  mainWindow.on('closed', () => { mainWindow = null; });
  mainWindow.loadURL(`${ORIGIN}/`);
}

async function start() {
  Menu.setApplicationMenu(null);
  createSplash();
  try {
    const state = await probe();
    if (state === 'other') {
      return showFatal(`Le port ${PORT} est déjà utilisé par un autre programme.`);
    }
    if (state === 'free') startServer();
    await waitForServer();
    createMainWindow();
  } catch (err) {
    showFatal(err.message);
  }
}

app.on('window-all-closed', () => {
  if (!quitting) {
    quitting = true;
    stopServer();
    app.quit();
  }
});
app.on('before-quit', stopServer);
