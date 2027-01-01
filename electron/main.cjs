/**
 * Standalone Windows / Desktop Launcher (Electron) for:
 * "The Light in the Darkness — Double Blood (v1.0.0)"
 *
 * Run locally after `npm run build` via:
 *   npm run desktop:run
 * Or package a portable Windows .exe directory in `release/` via:
 *   npm run desktop:pack:win
 */
const { app, BrowserWindow, shell } = require('electron');
const path = require('node:path');
const fs = require('node:fs');

// Allow seamless WebAudio soundtrack & SFX playback on launch without browser gesture throttling
app.commandLine.appendSwitch('autoplay-policy', 'no-user-gesture-required');
app.commandLine.appendSwitch('force-high-performance-gpu');

function createMainWindow() {
  const startIn3D = process.argv.includes('--3d');
  const distIndex = path.join(__dirname, '..', 'dist', 'index.html');

  const win = new BrowserWindow({
    width: 1280,
    height: 720,
    minWidth: 960,
    minHeight: 540,
    useContentSize: true,
    backgroundColor: '#0b0714',
    title: 'The Light in the Darkness — Double Blood (v1.0.0)',
    autoHideMenuBar: true,
    show: false,
    webPreferences: {
      contextIsolation: true,
      nodeIntegration: false,
      spellcheck: false,
      backgroundThrottling: false
    }
  });

  win.setMenuBarVisibility(false);

  // Toggle Fullscreen cleanly with F11 or Alt+Enter
  win.webContents.on('before-input-event', (event, input) => {
    const isF11 = input.type === 'keyDown' && input.key === 'F11';
    const isAltEnter = input.type === 'keyDown' && input.alt && input.key === 'Enter';
    if (isF11 || isAltEnter) {
      event.preventDefault();
      win.setFullScreen(!win.isFullScreen());
    }
  });

  // Security: block arbitrary external navigation inside the game window
  win.webContents.setWindowOpenHandler(({ url }) => {
    if (url.startsWith('https://')) {
      shell.openExternal(url);
    }
    return { action: 'deny' };
  });

  win.webContents.on('will-navigate', (event, url) => {
    if (!url.startsWith('file://')) {
      event.preventDefault();
    }
  });

  win.once('ready-to-show', () => {
    win.show();
    win.focus();
  });

  if (!fs.existsSync(distIndex)) {
    win.loadURL(
      'data:text/html;charset=utf-8,' +
        encodeURIComponent(
          '<body style="background:#0b0714;color:#f3e5ab;font-family:Georgia,serif;display:flex;align-items:center;justify-content:center;height:100vh;margin:0;text-align:center;">' +
            '<div><h2>Falta compilar dist/</h2><p>Ejecuta <code>npm run build</code> o <code>npm run desktop:run</code> primero.</p></div></body>'
        )
    );
    return;
  }

  win.loadFile(distIndex, startIn3D ? { hash: '3d' } : undefined);
}

app.whenReady().then(() => {
  createMainWindow();

  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) {
      createMainWindow();
    }
  });
});

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') {
    app.quit();
  }
});
