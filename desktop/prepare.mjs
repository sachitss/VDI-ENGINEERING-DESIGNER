// Takes the built single-file program into the desktop package and keeps the version numbers equal.
import { copyFileSync, existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
const page = new URL('../dist/index.html', import.meta.url);
if (!existsSync(page)) throw new Error('Run "npm run build" in the main folder first.');
mkdirSync(new URL('app/', import.meta.url), { recursive: true });
copyFileSync(page, new URL('app/index.html', import.meta.url));
const { version } = JSON.parse(readFileSync(new URL('../package.json', import.meta.url), 'utf8'));
const own = new URL('package.json', import.meta.url);
const text = readFileSync(own, 'utf8');
const next = text.replace(/"version": "[^"]+"/, `"version": "${version}"`);
if (next !== text) writeFileSync(own, next);
