// Prints pages that the designer hands over, in a hidden window without scripts and without access to anything else.
const { BrowserWindow, session } = require('electron');
const { randomUUID } = require('node:crypto');
const { rm, writeFile } = require('node:fs/promises');
const os = require('node:os');
const path = require('node:path');

const LIMIT = 200e6;
/** Millimetres to thousandths, inside what printers know. */
const micron = (mm) => Math.round(Math.min(Math.max(Number(mm) || 0, 50), 5000) * 1000);

async function withPage(html, use) {
  if (typeof html !== 'string' || html.length > LIMIT) throw new Error('No page');
  // Through a file, because an address may not be longer than 2 MB.
  const file = path.join(os.tmpdir(), `ved-${randomUUID()}.html`);
  // Nothing is loaded from the internet, dictionaries included.
  session.fromPartition('printing').setSpellCheckerEnabled(false);
  const win = new BrowserWindow({ show: false, webPreferences: { spellcheck: false, sandbox: true, contextIsolation: true, nodeIntegration: false, javascript: false, partition: 'printing' } });
  try {
    await writeFile(file, html, 'utf8');
    await win.loadFile(file);
    return await use(win.webContents);
  } finally {
    if (!win.isDestroyed()) win.destroy();
    await rm(file, { force: true }).catch(() => undefined);
  }
}

/** Options for Electron from the job of the page; everything that comes from there is checked. */
function options(job, known) {
  const [w, h] = Array.isArray(job.paper) ? job.paper : [210, 297];
  const wide = Number(w) > Number(h);
  if (job.printer && !known.includes(job.printer)) throw new Error(`Printer not found: ${String(job.printer).slice(0, 80)}`);
  return {
    silent: !job.ask, printBackground: true, color: job.colour !== false, copies: Math.min(Math.max(Math.round(Number(job.copies) || 1), 1), 99),
    duplexMode: job.duplex ? (wide ? 'shortEdge' : 'longEdge') : 'simplex', landscape: wide,
    // Paper is always given upright; landscape turns it.
    pageSize: { width: micron(Math.min(w, h)), height: micron(Math.max(w, h)) }, ...(job.printer && { deviceName: job.printer }),
  };
}

const list = async (contents) => (await contents.getPrintersAsync()).map((p) => ({ name: p.name, label: p.displayName || p.name, standard: !!p.isDefault }));

/** `system` = name of the standard printer, asked from Windows where Electron no longer tells it. */
function setUp(ipcMain, ours, system) {
  const guard = (f) => async (event, x) => { if (!ours(event.sender) || !event.senderFrame?.url.startsWith('designer://app/')) throw new Error('Not allowed'); return f(event.sender, x); };
  const printers = async (contents) => {
    const all = await list(contents);
    if (!all.some((p) => p.standard)) { const name = await system(); for (const p of all) p.standard = p.name === name; }
    return all;
  };
  ipcMain.handle('printers', guard((contents) => printers(contents)));
  ipcMain.handle('pdf', guard((_, html) => withPage(html, (page) => page.printToPDF({ preferCSSPageSize: true, printBackground: true }))));
  ipcMain.handle('print', guard(async (contents, job) => {
    const all = await printers(contents);
    const o = options(job ?? {}, all.map((p) => p.name));
    return withPage(job.html, (page) => new Promise((done) => page.print(o, (ok, why) => done(ok ? { ok } : { ok, error: /cancel/i.test(why) ? 'cancelled' : why }))));
  }));
}

module.exports = { setUp, options, micron };
