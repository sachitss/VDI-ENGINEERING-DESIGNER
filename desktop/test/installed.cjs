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
  await page.screenshot({ path: `${shot}-schematic.png` });
  await page.locator('.view-tabs, .tabs').getByRole('button', { name: '3D', exact: true }).first().click().catch(() => page.getByText('3D', { exact: true }).first().click());
  await page.waitForTimeout(4000);
  await page.screenshot({ path: `${shot}-3d.png` });
  await app.close();
  ({ app, page } = await start());
  await page.waitForTimeout(2500);
  const text = await page.locator('body').innerText();
  await page.screenshot({ path: `${shot}-restart.png` });
  await app.close();
  if (!text.includes('Setup test house')) throw new Error('The project was not kept after a restart');
  console.log('ok', name);
})().catch((e) => { console.error(e); process.exit(1); });
