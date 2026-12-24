// Desktop window for the designer. The page is the same single file as in the browser and has no access to Node.
const { app, BrowserWindow, dialog, ipcMain, Menu, net, protocol, screen, session, shell } = require('electron');
const { execFile } = require('node:child_process');
const { existsSync } = require('node:fs');
const path = require('node:path');
const { pathToFileURL } = require('node:url');
const printing = require('./printing.cjs');

// An own address keeps saved projects and backups in one place, wherever the program is installed.
protocol.registerSchemesAsPrivileged([{ scheme: 'designer', privileges: { standard: true, secure: true, supportFetchAPI: true } }]);
const HOME = 'designer://app/index.html';
/** The help files with pictures, one per language, put in by the setup when desktop/help held them. Windows opens them with its own help viewer. */
const helpFile = (url) => {
  const lang = /^designer:\/\/app\/help\.(de|en)\.chm$/.exec(url)?.[1];
  return lang ? path.join(app.isPackaged ? process.resourcesPath : __dirname, 'help', `VDI-3805-BIM-Engineering-Designer-${lang}.chm`) : null;
};
const ALLOWED = new Set(['fileSystem', 'fullscreen', 'clipboard-sanitized-write', 'persistent-storage']);

/** Standard printer of the user as Windows keeps it: "name,winspool,port". */
const standardPrinter = () => new Promise((done) => {
  if (process.platform !== 'win32') { done(null); return; }
  const reg = path.join(process.env.SystemRoot || 'C:\\Windows', 'System32', 'reg.exe');
  execFile(reg, ['query', 'HKCU\\Software\\Microsoft\\Windows NT\\CurrentVersion\\Windows', '/v', 'Device'], { windowsHide: true, timeout: 4000 }, (e, out) => done(e ? null : /REG_SZ\s+(.+?),winspool/i.exec(out)?.[1] ?? null));
});

if (!app.requestSingleInstanceLock()) app.quit();
else {
  let win = null;
  const open = () => {
    win = new BrowserWindow({
      width: 1500, height: 950, minWidth: 900, minHeight: 600, backgroundColor: '#17252b', show: false,
      webPreferences: { contextIsolation: true, nodeIntegration: false, sandbox: true, spellcheck: false, preload: path.join(__dirname, 'preload.cjs') },
    });
    win.once('ready-to-show', () => { win.maximize(); win.show(); });
    win.on('closed', () => { win = null; });
    win.webContents.setWindowOpenHandler(({ url, frameName }) => {
      const help = helpFile(url);
      if (help) { shell.openPath(help).then((e) => { if (e) dialog.showErrorBox('CHM', e); }); return { action: 'deny' }; }
      if (/^https:\/\//.test(url)) shell.openExternal(url);
      // Windows of the program that the user puts beside it or on the next monitor. They stay in front of the main window and close with it.
      if (url === 'about:blank' && frameName.startsWith('ved-')) return { action: 'allow', overrideBrowserWindowOptions: { parent: win, minWidth: 560, minHeight: 360, backgroundColor: '#17252b', autoHideMenuBar: true } };
      // The report opens as a page of the program itself.
      return { action: url.startsWith('blob:designer://') || url === 'about:blank' ? 'allow' : 'deny' };
    });
    // A monitor may be gone since the last time.
    win.webContents.on('did-create-window', (child) => {
      const b = child.getBounds();
      const seen = screen.getAllDisplays().some(({ workArea: a }) => b.x + b.width > a.x + 100 && b.x < a.x + a.width - 100 && b.y >= a.y - 10 && b.y < a.y + a.height - 60);
      if (!seen) child.center();
    });
    // The page asks to stay while something is not saved; without this question the window could not be closed.
    win.webContents.on('will-prevent-unload', (e) => {
      const de = app.getLocale().startsWith('de');
      const leave = dialog.showMessageBoxSync(win, { type: 'question', buttons: de ? ['Schließen', 'Abbrechen'] : ['Close', 'Cancel'], defaultId: 1, cancelId: 1, message: de ? 'Die letzte Änderung ist noch nicht gespeichert. Trotzdem schließen?' : 'The last change is not saved yet. Close anyway?' });
      if (leave === 0) e.preventDefault();
    });
    win.webContents.on('will-navigate', (e, url) => { if (url !== HOME) e.preventDefault(); });
    win.loadURL(HOME);
  };
  app.on('second-instance', () => { if (win) { if (win.isMinimized()) win.restore(); win.focus(); } });
  app.on('window-all-closed', () => app.quit());
  app.whenReady().then(() => {
    printing.setUp(ipcMain, (sender) => !!win && sender === win.webContents, standardPrinter);
    protocol.handle('designer', (request) => {
      const { pathname } = new URL(request.url);
      if (pathname === '/index.html') return net.fetch(pathToFileURL(path.join(__dirname, 'app', 'index.html')).href);
      // Only the answer whether the help file is there; the window handler above opens it.
      const help = helpFile(request.url);
      return new Response(null, { status: help && existsSync(help) ? 200 : 404 });
    });
    // Nothing is loaded from the internet, dictionaries included.
    session.defaultSession.setSpellCheckerEnabled(false);
    session.defaultSession.setPermissionRequestHandler((_, permission, done) => done(ALLOWED.has(permission)));
    session.defaultSession.setPermissionCheckHandler((_, permission) => ALLOWED.has(permission));
    Menu.setApplicationMenu(process.platform === 'darwin' ? Menu.buildFromTemplate([{ role: 'appMenu' }, { role: 'editMenu' }, { role: 'windowMenu' }]) : null);
    open();
  });
}
