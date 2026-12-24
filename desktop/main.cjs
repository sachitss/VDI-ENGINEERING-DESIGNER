// Desktop window for the designer. The page is the same single file as in the browser and has no access to Node.
const { app, BrowserWindow, dialog, Menu, net, protocol, session, shell } = require('electron');
const path = require('node:path');
const { pathToFileURL } = require('node:url');

// An own address keeps saved projects and backups in one place, wherever the program is installed.
protocol.registerSchemesAsPrivileged([{ scheme: 'designer', privileges: { standard: true, secure: true, supportFetchAPI: true } }]);
const HOME = 'designer://app/index.html';
const ALLOWED = new Set(['fileSystem', 'fullscreen', 'clipboard-sanitized-write', 'persistent-storage']);

if (!app.requestSingleInstanceLock()) app.quit();
else {
  let win = null;
  const open = () => {
    win = new BrowserWindow({
      width: 1500, height: 950, minWidth: 900, minHeight: 600, backgroundColor: '#17252b', show: false,
      webPreferences: { contextIsolation: true, nodeIntegration: false, sandbox: true, spellcheck: false },
    });
    win.once('ready-to-show', () => { win.maximize(); win.show(); });
    win.on('closed', () => { win = null; });
    win.webContents.setWindowOpenHandler(({ url }) => {
      if (/^https:\/\//.test(url)) shell.openExternal(url);
      // The report opens as a page of the program itself.
      return { action: url.startsWith('blob:designer://') || url === 'about:blank' ? 'allow' : 'deny' };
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
    protocol.handle('designer', (request) => (new URL(request.url).pathname === '/index.html' ? net.fetch(pathToFileURL(path.join(__dirname, 'app', 'index.html')).href) : new Response(null, { status: 404 })));
    // Nothing is loaded from the internet, dictionaries included.
    session.defaultSession.setSpellCheckerEnabled(false);
    session.defaultSession.setPermissionRequestHandler((_, permission, done) => done(ALLOWED.has(permission)));
    session.defaultSession.setPermissionCheckHandler((_, permission) => ALLOWED.has(permission));
    Menu.setApplicationMenu(process.platform === 'darwin' ? Menu.buildFromTemplate([{ role: 'appMenu' }, { role: 'editMenu' }, { role: 'windowMenu' }]) : null);
    open();
  });
}
