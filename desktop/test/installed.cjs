// Opens the installed program, loads a project, restarts it and looks whether the project is still there.
const { _electron } = require('playwright-core');
const fs = require('node:fs');
const path = require('node:path');
// The fourth argument is only for a run from source, where the program is Electron plus a folder.
const [exe, project, shot, folder] = process.argv.slice(2);
/** Printers, a sheet as PDF, a short film and the presentation with that film. */
async function present(app, page) {
  const out = path.resolve(`${shot}-files`);
  fs.mkdirSync(out, { recursive: true });
  await app.evaluate(({ session }, dir) => session.defaultSession.on('will-download', (_, item) => item.setSavePath(`${dir}/${item.getFilename()}`)), out);
  const file = async (end) => {
    for (let i = 0; i < 480; i++) {
      const f = fs.readdirSync(out).find((x) => x.endsWith(end));
      // The file may be renamed while it is written.
      const size = f && fs.existsSync(path.join(out, f)) ? fs.statSync(path.join(out, f)).size : 0;
      if (size) { await page.waitForTimeout(500); if (fs.statSync(path.join(out, f)).size === size) return fs.readFileSync(path.join(out, f)); }
      await page.waitForTimeout(250);
    }
    throw new Error(`No ${end} file was saved`);
  };
  const press = (name) => page.locator('.dialog').getByRole('button', { name }).first().click();
  const open = async (name) => { await page.locator('.rtabs [data-tab=io]').click(); await page.locator('.rbody').getByRole('button', { name, exact: true }).first().click(); };
  const { printers, pdf } = await page.evaluate(async () => ({ printers: (await window.designerDesktop.printers()).map((p) => p.name), pdf: Array.from((await window.designerDesktop.pdf('<!doctype html><style>@page{size:A4}</style><p>Test')).slice(0, 5)) }));
  console.log('printers', printers.join(', ') || 'none');
  if (String.fromCharCode(...pdf) !== '%PDF-') throw new Error('The built-in PDF printer gives no PDF');
  await open(/^(Walk-through film|Rundgang, Film)$/);
  const walk = page.locator('.dialog.film');
  await walk.locator('canvas').waitFor();
  await page.waitForTimeout(4000);
  await press(/^(Walk yourself|Selbst gehen)$/);
  await press(/^(Record the walk|Weg aufzeichnen)$/);
  await page.keyboard.down('w'); await page.waitForTimeout(3000); await page.keyboard.up('w');
  await press(/^(Finish recording the walk|Weg fertig)$/);
  // Only the own walk, small: these machines have no graphics card.
  const scenes = walk.locator('.check').filter({ hasText: / min$/ });
  for (let i = 0; i < (await scenes.count()) - 1; i++) await scenes.nth(i).locator('input').uncheck();
  await walk.locator('select').filter({ has: page.locator('option[value="720"]') }).selectOption('720');
  await walk.locator('select').filter({ has: page.locator('option[value="25"]') }).selectOption('25');
  await page.screenshot({ path: `${shot}-film.png` });
  await press(/^(Record film|Film aufnehmen)$/);
  let video;
  try { video = await Promise.any([file('.mp4'), file('.webm')]); } catch (e) { throw new Error(`No film: ${(e.errors ?? [e]).map((x) => x.message)} ${await walk.locator('.note').allInnerTexts()}`); }
  const mp4 = video.subarray(4, 8).toString() === 'ftyp';
  console.log('film', mp4 ? 'mp4' : 'webm', video.length);
  await press(/^(Close|Schließen)$/);
  await open('PowerPoint');
  await press(/^(Save PowerPoint|PowerPoint speichern)$/);
  const deck = await file('.pptx');
  console.log('presentation', deck.length);
  if (deck.subarray(0, 2).toString() !== 'PK') throw new Error('The presentation is no PowerPoint file');
  if (mp4 && !deck.includes('.mp4')) throw new Error('The film is missing in the presentation');
  await page.screenshot({ path: `${shot}-deck.png` });
  await press(/^(Close|Schließen)$/);
}
(async () => {
  const start = async () => { const app = await _electron.launch({ executablePath: exe, args: folder ? ['--no-sandbox', '--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', folder] : [] }); const page = await app.firstWindow(); page.on('pageerror', (e) => { throw e; }); await page.waitForSelector('.rtabs'); return { app, page }; };
  let { app, page } = await start();
  await page.locator('input[type=file][accept*=json]').first().setInputFiles(project);
  await page.waitForFunction(() => /✓/.test(document.querySelector('.top')?.textContent ?? ''));
  await page.waitForTimeout(3000);
  const name = await page.title();
  console.log('loaded', await page.locator('.pname').inputValue(), '|', (await page.locator('.saved').innerText()).trim());
  await page.screenshot({ path: `${shot}-schematic.png` });
  await page.locator('.view-tabs, .tabs').getByRole('button', { name: '3D', exact: true }).first().click().catch(() => page.getByText('3D', { exact: true }).first().click());
  await page.waitForTimeout(4000);
  await page.screenshot({ path: `${shot}-3d.png` });
  await present(app, page);
  await app.close();
  ({ app, page } = await start());
  // The name of the project stands in an input field, which is not part of the text of the page.
  const field = page.locator('.pname');
  for (let i = 0; i < 40 && (await field.inputValue()) !== 'Setup test house'; i++) await page.waitForTimeout(250);
  const kept = await field.inputValue();
  await page.screenshot({ path: `${shot}-restart.png` });
  await app.close();
  if (kept !== 'Setup test house') throw new Error(`The project was not kept after a restart, the program shows "${kept}"`);
  console.log('ok', name);
})().catch((e) => { console.error(e); process.exit(1); });
