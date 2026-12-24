// Packs the program for Windows and makes the setup file. Needs makensis (package "nsis"); works on Linux, macOS and Windows.
import { execFileSync } from 'node:child_process';
import { readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join, relative, resolve, sep } from 'node:path';
const { version } = JSON.parse(readFileSync('package.json', 'utf8'));
const win = process.platform === 'win32';
execFileSync(process.execPath, ['node_modules/electron-builder/cli.js', '--win', 'dir', '--x64', '--publish', 'never'], { stdio: 'inherit' });
const source = resolve('out/win-unpacked');
const [files, dirs] = [[], []];
const walk = (d) => { for (const e of readdirSync(d, { withFileTypes: true })) { const p = join(d, e.name); if (e.isDirectory()) { walk(p); dirs.push(p); } else files.push(p); } };
walk(source);
const inside = (p) => relative(source, p).replaceAll('/', '\\');
// Uninstalling removes exactly what was installed, never a whole folder the user may have chosen.
writeFileSync('out/remove.nsh', `\ufeff${[...files.map((f) => `Delete "$INSTDIR\\${inside(f)}"`), ...dirs.map((d) => `RMDir "$INSTDIR\\${inside(d)}"`)].join('\r\n')}\r\n`);
const out = resolve(`out/VDI-3805-BIM-Engineering-Designer-Setup-${version}.exe`);
execFileSync(process.env.MAKENSIS ?? 'makensis', ['-V2', '-INPUTCHARSET', 'UTF8', `-DVERSION=${version}`, `-DSOURCE=${source}`, `-DSEP=${sep}`, `-DOUT=${out}`, `-DLIST=${resolve('out/remove.nsh')}`, 'build/setup.nsi'], { stdio: 'inherit', shell: false });
console.log(out, win ? '' : '(made without Windows, not signed)');
