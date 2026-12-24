/**
 * Builds the user manual as PDF and as a Windows help project from src/help/manual.md, or manual.de.md for German.
 *
 *   npx vite-node tools/manual.ts -- <en|de> <pictures> <tips.json> <out>
 *
 * The pictures (<name>.jpg or .png, names as in the manual) and the list of all buttons come from outside,
 * because screenshots can show manufacturer data, which does not belong in this repository.
 * Needs Playwright (PLAYWRIGHT = path of its index.mjs) and pdftotext. Compile the help file with `chmcmd <out>/chm/manual.hhp` and copy it to desktop/help.
 */
import { execFileSync } from 'node:child_process';
import { copyFileSync, existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { APP_NAME as PRODUCT, POWERED_BY, VERSION } from '../src/brand';
import { chapters, inline, NOTES, type Block } from '../src/help/parse';

const [language, ...paths] = process.argv.slice(-4) as [string, string, string, string];
if (language !== 'de' && language !== 'en') throw new Error('The first argument is the language, de or en');
const lang = language, de = lang === 'de';
const t = (german: string, english: string) => (de ? german : english);
const [pictures, tipsFile, out] = paths.map((x) => resolve(x)) as [string, string, string];
const all = chapters(readFileSync(new URL(de ? '../src/help/manual.de.md' : '../src/help/manual.md', import.meta.url), 'utf8'));
/** One button: name, key, what it does, why it is off, icon. */
type Tip = [string, string, string, string, string];
const tabs = JSON.parse(readFileSync(tipsFile, 'utf8')) as { id: string; label: string; groups: { name: string; items: Tip[]; fields: [string, string][] }[] }[];

const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const rich = (s: string) => inline(s).map(([x, bold]) => (bold ? `<b>${esc(x)}</b>` : esc(x))).join('');
const file = (name: string) => ['jpg', 'png'].map((e) => `${name}.${e}`).find((f) => existsSync(join(pictures, f)));
const missing: string[] = [];
let figure = 0;

function block(b: Block, at: string): string {
  switch (b.kind) {
    case 'head': return `<h2 id="${at}">${esc(b.text)}</h2>`;
    case 'text': return `<p>${rich(b.text)}</p>`;
    case 'list': { const t = b.ordered ? 'ol' : 'ul'; return `<${t}>${b.items.map((x) => `<li>${rich(x)}</li>`).join('')}</${t}>`; }
    case 'table': return `<table><thead><tr>${b.head.map((x) => `<th>${rich(x)}</th>`).join('')}</tr></thead><tbody>${b.rows.map((r) => `<tr>${r.map((x) => `<td>${rich(x)}</td>`).join('')}</tr>`).join('')}</tbody></table>`;
    case 'note': return `<div class="note ${NOTES[b.label]}"><b>${b.label}:</b> ${rich(b.text)}</div>`;
    case 'picture': {
      const f = file(b.name);
      if (!f) { missing.push(b.name); return ''; }
      return `<div class="figure${b.name === 'system' ? ' tall' : ''}"><img src="img/${f}" alt="${esc(b.text)}"><p class="caption">${t('Bild', 'Figure')} ${++figure}: ${esc(b.text)}</p></div>`;
    }
  }
}

const ANNEX = t('Anhang', 'Appendix'), CONTENTS = t('Inhalt', 'Contents'), TAB = t('Register', 'Tab'), BUTTONS = t('Schaltflächen', 'Buttons');
const APPENDIX = t('Alle Schaltflächen mit Kurzhilfe', 'All buttons and tool tips');
function buttons(icons: boolean): { label: string; html: string }[] {
  return tabs.map((tab) => ({ label: tab.label, html: tab.groups.map((g) => {
    const rows = g.items.map(([name, key, text, off, svg]) => `<tr>${icons ? `<td class="icon">${svg}</td>` : ''}<td><b>${esc(name)}</b></td><td>${esc(text)}${off ? `<br><i>${t('Wenn grau', 'When grey')}: ${esc(off)}.</i>` : ''}</td><td class="key">${esc(key)}</td></tr>`);
    const fields = g.fields.filter(([n]) => n).map(([n, hint]) => `<tr>${icons ? '<td></td>' : ''}<td><b>${esc(n)}</b></td><td>${hint ? esc(hint) : t('Feld für einen Wert oder eine Auswahl.', 'Field for a value or a choice.')}</td><td></td></tr>`);
    return rows.length + fields.length ? `<h3>${esc(g.name)}</h3><table class="buttons"><thead><tr>${icons ? '<th></th>' : ''}<th>${t('Schaltfläche', 'Button')}</th><th>${t('Was sie tut', 'What it does')}</th><th>${t('Taste', 'Key')}</th></tr></thead><tbody>${[...rows, ...fields].join('')}</tbody></table>` : '';
  }).join('') }));
}

const body = all.map((c) => ({ id: c.id, title: c.title, heads: c.blocks.flatMap((b, i) => (b.kind === 'head' ? [{ at: `${c.id}-${i}`, text: b.text }] : [])), html: c.blocks.map((b, i) => block(b, `${c.id}-${i}`)).join('\n') }));
const used = all.flatMap((c) => c.blocks.flatMap((b) => (b.kind === 'picture' ? [file(b.name)] : []))).filter((x): x is string => !!x);
if (missing.length) throw new Error(`Pictures missing: ${missing.join(', ')}`);

function picturesTo(dir: string) { mkdirSync(join(dir, 'img'), { recursive: true }); for (const f of new Set([...used, ...['bimdas.png'].filter((x) => existsSync(join(pictures, x)))])) copyFileSync(join(pictures, f), join(dir, 'img', f)); }

// ---- PDF ----
const CSS = `
@page { size: A4; margin: 20mm 18mm 20mm 20mm; }
* { box-sizing: border-box; } body { font: 10.2pt/1.5 Inter, 'Segoe UI', Arial, sans-serif; color: #17262b; margin: 0; }
h1 { font-size: 22pt; line-height: 1.2; margin: 0 0 5mm; padding-bottom: 3mm; border-bottom: 1.2mm solid #0c7a6b; break-before: page; }
h2 { font-size: 13pt; margin: 7mm 0 2mm; break-after: avoid; color: #0a5d52; } h3 { font-size: 10.5pt; margin: 5mm 0 1.5mm; break-after: avoid; }
p { margin: 0 0 2.6mm; orphans: 3; widows: 3; } ul, ol { margin: 0 0 3mm; padding-left: 6mm; } li { margin-bottom: 1mm; }
table { border-collapse: collapse; width: 100%; margin: 2mm 0 4mm; font-size: 9.2pt; line-height: 1.4; } th { text-align: left; background: #e3eeec; } th, td { padding: 1.5mm 2mm; border-bottom: .2mm solid #c9d5d7; vertical-align: top; } tr { break-inside: avoid; } thead { display: table-header-group; }
.figure { break-inside: avoid; margin: 3mm 0 5mm; } .figure img { display: block; max-width: 100%; max-height: 118mm; border: .2mm solid #b9c7ca; border-radius: 1mm; } .figure.tall img { max-height: 135mm; }
.caption { font-size: 8.6pt; color: #4c5f65; margin: 1.5mm 0 0; }
.note { break-inside: avoid; margin: 2.5mm 0 4mm; padding: 2.4mm 3.5mm; border-left: 1.2mm solid #0c7a6b; background: #eef6f4; } .note.careful, .note.dont { border-color: #b4530a; background: #fdf3e7; }
.buttons td:nth-child(2) { width: 42mm; } .buttons i { color: #5b6d72; } .icon { width: 9mm; } .icon svg { width: 5mm; height: 5mm; fill: none; stroke: #17262b; stroke-width: 1.5; stroke-linejoin: round; stroke-linecap: round; } .icon .a { stroke: #0c7a6b; } .key { white-space: nowrap; }
.cover { height: 250mm; display: flex; flex-direction: column; } .cover img.shot { width: 100%; margin: 12mm 0 0; border: .2mm solid #b9c7ca; border-radius: 1.5mm; } .cover .big { font-size: 34pt; line-height: 1.12; font-weight: 700; margin: 26mm 0 4mm; } .cover .sub { font-size: 15pt; color: #0a5d52; margin: 0; } .cover .foot { margin-top: auto; color: #4c5f65; } .cover .logo { width: 48mm; }
.toc h1 { break-before: page; } .toc .cols { columns: 2; column-gap: 9mm; } .toc .chap, .toc .sec { display: flex; break-inside: avoid; gap: 3mm; padding: .75mm 0; } .toc a { color: inherit; text-decoration: none; flex: 1; } .toc .sec { padding-left: 5mm; font-size: 8.8pt; color: #3d5056; } .toc .chap { break-after: avoid; font-weight: 600; margin-top: 1.6mm; } .toc .no { font-variant-numeric: tabular-nums; }`;

async function pdf() {
  const dir = join(out, 'pdf');
  rmSync(dir, { recursive: true, force: true });
  picturesTo(dir);
  const { chromium } = (await import(/* @vite-ignore */ process.env.PLAYWRIGHT ? pathToFileURL(process.env.PLAYWRIGHT).href : 'playwright')).default as { chromium: any };
  const browser = await chromium.launch();
  const page = await browser.newPage();
  const extra = buttons(true);
  const logo = existsSync(join(pictures, 'bimdas.png')) ? '<img class="logo" src="img/bimdas.png" alt="BIMDAS">' : '';
  const target = join(out, `${t('Handbuch', 'User-manual')}-${VERSION}.pdf`);
  const write = async (pages: Map<string, number>) => {
    const line = (cls: string, id: string, text: string) => `<div class="${cls}"><a href="#${id}">${esc(text)}</a><span class="no">${pages.get(id) ?? ''}</span></div>`;
    const toc = [...body.flatMap((c, i) => [line('chap', c.id, `${i + 1}  ${c.title}`), ...c.heads.map((h) => line('sec', h.at, h.text))]), line('chap', 'buttons', `${ANNEX}  ${APPENDIX}`), ...extra.map((x, i) => line('sec', `buttons-${i}`, x.label))].join('');
    const html = `<!doctype html><html lang="${lang}"><head><meta charset="utf-8"><title>${esc(PRODUCT)} ${VERSION}: ${t('Handbuch', 'user manual')}</title><style>${CSS}</style></head><body>
<section class="cover"><p class="big">${esc(PRODUCT)}</p><p class="sub">${t('Handbuch zur Version', 'User manual for version')} ${VERSION}</p><img class="shot" src="img/${file('screen')}" alt=""><p class="foot">${logo}<br>Powered by ${esc(POWERED_BY)}</p></section>
<section class="toc"><h1>${CONTENTS}</h1><div class="cols">${toc}</div></section>
${body.map((c, i) => `<section><h1 id="${c.id}">${i + 1}  ${esc(c.title)}</h1>${c.html}</section>`).join('\n')}
<section><h1 id="buttons">${ANNEX}  ${APPENDIX}</h1><p>${t('Diese Texte erscheinen, wenn die Maus auf einer Schaltfläche ruht. Manche Schaltflächen sind grau, bis eine Bedingung erfüllt ist. Der Grund steht unter dem Text.', 'These are the texts that appear when the mouse rests on a button. Some buttons are grey until a condition is met. The reason stands below the text.')}</p>${extra.map((x, i) => `<h2 id="buttons-${i}">${TAB} ${esc(x.label)}</h2>${x.html}`).join('')}</section></body></html>`;
    writeFileSync(join(dir, 'manual.html'), html);
    await page.goto(pathToFileURL(join(dir, 'manual.html')).href);
    await page.pdf({ path: target, preferCSSPageSize: true, printBackground: true, outline: true, tagged: true, displayHeaderFooter: true, headerTemplate: '<span></span>', footerTemplate: `<div style="font:7.5pt Arial;color:#5b6d72;width:100%;padding:0 18mm 0 20mm;display:flex;justify-content:space-between"><span>${esc(PRODUCT)} ${VERSION}</span><span class="pageNumber"></span></div>` });
  };
  await write(new Map());
  // The page numbers follow from the first run. Headings appear in order, so each search starts at the page of the one before.
  const text = execFileSync('pdftotext', ['-layout', target, '-'], { maxBuffer: 1 << 28 }).toString().split('\f').map((p) => p.replace(/\s+/g, ' '));
  const pages = new Map<string, number>();
  let at = text.findIndex((p, i) => i > 1 && p.includes(`1 ${body[0]!.title}`) && !p.includes(CONTENTS) && p.includes('powered by BIMDAS'));
  const find = (id: string, s: string) => { const want = s.replace(/\s+/g, ' '); const i = text.findIndex((p, k) => k >= at && p.includes(want)); if (i < 0) throw new Error(`Heading not found in the PDF: ${s}`); at = i; pages.set(id, i + 1); };
  body.forEach((c, i) => { find(c.id, `${i + 1} ${c.title}`); for (const h of c.heads) find(h.at, h.text); });
  find('buttons', `${ANNEX} ${APPENDIX}`);
  extra.forEach((x, i) => find(`buttons-${i}`, `${TAB} ${x.label}`));
  await write(pages);
  await browser.close();
  console.log(target, text.length - 1, 'pages,', figure, 'figures');
}

// ---- Windows help project. Internet Explorer draws it, so the pages stay simple. ----
const HELP_CSS = `body { font: 10pt/1.5 'Segoe UI', Arial, sans-serif; color: #17262b; background: #fff; margin: 16px 22px 40px; max-width: 900px; } h1 { font-size: 18pt; margin: 0 0 12px; padding-bottom: 6px; border-bottom: 3px solid #0c7a6b; font-weight: 600; } h2 { font-size: 12.5pt; margin: 24px 0 6px; color: #0a5d52; } h3 { font-size: 10.5pt; margin: 18px 0 4px; }
p { margin: 0 0 9px; } li { margin-bottom: 4px; } table { border-collapse: collapse; width: 100%; margin: 6px 0 14px; } th { text-align: left; background: #e3eeec; } th, td { padding: 5px 7px; border-bottom: 1px solid #c9d5d7; vertical-align: top; font-size: 9.5pt; } .figure { margin: 10px 0 16px; } .figure img { max-width: 100%; border: 1px solid #b9c7ca; } .figure.tall img { max-width: 290px; } .caption { font-size: 9pt; color: #4c5f65; margin-top: 4px; }
.note { margin: 8px 0 14px; padding: 8px 12px; border-left: 4px solid #0c7a6b; background: #eef6f4; } .careful, .dont { border-left-color: #b4530a; background: #fdf3e7; } .key { white-space: nowrap; } .nav { font-size: 9pt; margin-top: 26px; padding-top: 8px; border-top: 1px solid #c9d5d7; } a { color: #0a5d52; } i { color: #5b6d72; }`;

function chm() {
  const dir = join(out, 'chm');
  rmSync(dir, { recursive: true, force: true });
  picturesTo(dir);
  writeFileSync(join(dir, 'help.css'), HELP_CSS);
  const extra = buttons(false);
  const pages = [...body.map((c, i) => ({ file: `${c.id}.htm`, title: `${i + 1} ${c.title}`, html: c.html, heads: c.heads })),
    ...extra.map((x, i) => ({ file: `buttons-${i}.htm`, title: `${BUTTONS}: ${x.label}`, html: `<p>${t('Diese Texte erscheinen, wenn die Maus auf einer Schaltfläche ruht.', 'These are the texts that appear when the mouse rests on a button.')}</p>${x.html}`, heads: [] as { at: string; text: string }[] }))];
  // The Windows help viewer reads these files in the code page 1252.
  const ansi = (s: string) => Buffer.from([...s].map((ch) => { const n = ch.codePointAt(0)!; return n < 256 ? n : W1252[ch] ?? 63; }));
  const html = (s: string) => ansi([...s].map((ch) => (ch.codePointAt(0)! > 126 ? `&#${ch.codePointAt(0)};` : ch)).join(''));
  pages.forEach((p, i) => {
    const link = (q: typeof p | undefined, s: string) => (q ? `<a href="${q.file}">${s}: ${esc(q.title)}</a>` : '');
    writeFileSync(join(dir, p.file), html(`<!DOCTYPE html><html><head><meta http-equiv="Content-Type" content="text/html; charset=windows-1252"><meta http-equiv="X-UA-Compatible" content="IE=edge"><title>${esc(p.title)}</title><link rel="stylesheet" href="help.css"></head><body><h1>${esc(p.title)}</h1>${p.html}<p class="nav">${[link(pages[i - 1], t('Zurück', 'Previous')), link(pages[i + 1], t('Weiter', 'Next'))].filter(Boolean).join(' &nbsp;|&nbsp; ')}</p></body></html>`));
  });
  const item = (name: string, local: string) => `<LI><OBJECT type="text/sitemap"><param name="Name" value="${esc(name)}"><param name="Local" value="${local}"></OBJECT>`;
  const site = (list: string) => `<!DOCTYPE HTML PUBLIC "-//IETF//DTD HTML//EN"><HTML><HEAD></HEAD><BODY>${list}</BODY></HTML>`;
  const first = body.length;
  writeFileSync(join(dir, 'manual.hhc'), ansi(site(`<UL>${pages.slice(0, first).map((p) => item(p.title, p.file) + (p.heads.length ? `<UL>${p.heads.map((h) => item(h.text, `${p.file}#${h.at}`)).join('')}</UL>` : '')).join('\n')}${item(APPENDIX, pages[first]!.file)}<UL>${pages.slice(first).map((p) => item(p.title.replace(`${BUTTONS}: `, ''), p.file)).join('\n')}</UL></UL>`)));
  const words = new Map<string, string>();
  for (const p of pages) { words.set(p.title.replace(/^\d+ /, '').replace(`${BUTTONS}: `, ''), p.file); for (const h of p.heads) if (!words.has(h.text)) words.set(h.text, `${p.file}#${h.at}`); }
  tabs.forEach((tab, i) => { for (const g of tab.groups) for (const [name] of g.items) if (!words.has(name)) words.set(name, `buttons-${i}.htm`); });
  writeFileSync(join(dir, 'manual.hhk'), ansi(site(`<UL>${[...words].sort(([a], [b]) => a.localeCompare(b, lang)).map(([w, l]) => item(w, l)).join('\n')}</UL>`)));
  writeFileSync(join(dir, 'manual.hhp'), ansi(`[OPTIONS]\r\nCompatibility=1.1 or later\r\nCompiled file=VDI-3805-BIM-Engineering-Designer-${lang}.chm\r\nContents file=manual.hhc\r\nIndex file=manual.hhk\r\nDefault topic=${pages[0]!.file}\r\nDefault Window=main\r\nFull-text search=Yes\r\nLanguage=${t('0x407 German (Germany)', '0x409 English (United States)')}\r\nTitle=${PRODUCT} ${VERSION}\r\n\r\n[WINDOWS]\r\nmain="${PRODUCT} ${VERSION}","manual.hhc","manual.hhk","${pages[0]!.file}","${pages[0]!.file}",,,,,0x63520,280,0x304e,[80,60,1240,860],,,,,,,0\r\n\r\n[FILES]\r\n${[...pages.map((p) => p.file), 'help.css', ...new Set(used.map((f) => `img\\${f}`))].join('\r\n')}\r\n`));
  console.log(join(dir, 'manual.hhp'), pages.length, 'pages,', words.size, 'index words');
}
const W1252: Record<string, number> = { '€': 128, '…': 133, '‘': 145, '’': 146, '“': 147, '”': 148, '•': 149, '–': 150, '—': 151, '™': 153 };

chm();
await pdf();
