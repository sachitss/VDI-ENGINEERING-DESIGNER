// Opens the installed program, loads a project, restarts it and looks whether the project is still there.
const { _electron } = require('playwright-core');
const [exe, project, shot] = process.argv.slice(2);
(async () => {
  const start = async () => { const app = await _electron.launch({ executablePath: exe }); const page = await app.firstWindow(); page.on('pageerror', (e) => { throw e; }); await page.waitForSelector('.rtabs'); return { app, page }; };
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
