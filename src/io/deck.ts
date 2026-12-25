import type PptxGenJS from 'pptxgenjs';
import { APP_NAME, POWERED_BY } from '../brand';
import { area } from '../core/building';
import { billOfMaterials } from '../core/bom';
import type { Solution } from '../core/engine';
import type { HouseRoom, Project, Storey } from '../core/model';
import { fmt, issueText, type Lang } from '../i18n';
import { kindOf, likeBelow } from '../core/walk';
import { overview } from './overview';
import { tables } from './report';
import { pictureSize, type Branding } from './sheet';

/** Presentation of a project for the client. Texts and tables stay editable in PowerPoint; every number comes from the design. */
export type SlideId = 'title' | 'facts' | 'outside' | 'storeys' | 'plant' | 'schematic' | 'section' | 'film' | 'checks' | 'bom' | 'remember' | 'risks' | 'next';
/** Pictures as data URLs. Missing ones leave their place out. */
export interface Pictures { outside?: string; back?: string; services?: string; plant?: string; schematic?: Picture; section?: Picture; plans: (Picture | undefined)[]; film?: { data: string; cover: string } }
export interface Picture { src: string; w: number; h: number }
export interface DeckOptions { slides: SlideId[]; notes: boolean; lang: Lang; brand: Branding; date: string }

const [W, H] = [13.333, 7.5];
const INK = '1B2529';
const QUIET = '5D6C73';

/** Heating of a room in words: radiators and floor zones with their output. */
export function heatingOf(s: Solution, st: Storey, r: HouseRoom, lang: Lang): string {
  const t = (de: string, en: string) => (lang === 'de' ? de : en);
  const own = s.design.circuits.flatMap((c) => c.consumers.filter((u) => u.place && u.place.storey === st.id && u.place.x >= r.x && u.place.x <= r.x + r.l && u.place.y >= r.y && u.place.y <= r.y + r.w).map((u) => ({ c, u })));
  const sum = (type: string) => { const l = own.filter((x) => x.c.type === type); return { n: l.length, w: l.reduce((a, x) => a + x.u.loadKw, 0) * 1000 }; };
  const [rad, floor] = [sum('radiator'), sum('floor')];
  return [rad.n && `${rad.n} ${t('Heizkörper', rad.n === 1 ? 'radiator' : 'radiators')}, ${fmt(lang, rad.w, 0)} W`, floor.n && `${t('Fußbodenheizung', 'Floor heating')}, ${fmt(lang, floor.w, 0)} W`].filter(Boolean).join('; ');
}

/** Slides that make sense for this project, in their order. */
export function slidesFor(s: Solution, film: boolean): SlideId[] {
  const b = s.design.building;
  return ['title', 'facts', 'outside', ...(b?.storeys.some((x) => x.rooms.length) ? ['storeys' as const] : []), 'plant', 'schematic', ...(b ? ['section' as const] : []), ...(film ? ['film' as const] : []), 'checks', 'bom', 'remember', 'risks', 'next'];
}
/** Longest texts that fit on one slide together, so that the letters stay readable. */
export function split(list: string[], most = 1250, lines = 8): string[][] {
  const out: string[][] = [[]];
  let n = 0;
  for (const x of list) { if (out.at(-1)!.length && (n + x.length > most || out.at(-1)!.length >= lines)) { out.push([]); n = 0; } out.at(-1)!.push(x); n += x.length + 40; }
  return out;
}

export async function deck(s: Solution, project: Project, p: Pictures, o: DeckOptions): Promise<ArrayBuffer> {
  const { default: Pptx } = await import('pptxgenjs');
  const { lang, brand } = o;
  const t = (de: string, en: string) => (lang === 'de' ? de : en);
  const f = (x: number, d = 1) => fmt(lang, x, d);
  const accent = /^#[0-9a-f]{6}$/i.test(brand.colour) ? brand.colour.slice(1).toUpperCase() : '1F6F8B';
  const sheet = project.sheet;
  const name = sheet?.title || project.name;
  const x = new Pptx();
  x.defineLayout({ name: 'WIDE', width: W, height: H });
  x.layout = 'WIDE';
  x.title = name;
  x.author = sheet?.creator || brand.company || project.author;
  x.company = brand.company;
  x.theme = { headFontFace: 'Segoe UI Semibold', bodyFontFace: 'Segoe UI' };
  const size = brand.logo ? pictureSize(brand.logo) : null;
  /** Logo in its own proportions; `right` lines it up with the right edge of its place. */
  const logoAt = (bx: number, by: number, bw: number, bh: number, right: boolean) => { const k = Math.min(bw / size![0], bh / size![1]); const [w, h] = [size![0] * k, size![1] * k]; return { data: brand.logo!, x: right ? bx + bw - w : bx, y: by + (bh - h) / 2, w, h }; };
  x.defineSlideMaster({
    title: 'CONTENT', background: { color: 'FFFFFF' },
    objects: [
      { rect: { x: 0, y: 0, w: 0.18, h: H, fill: { color: accent } } },
      ...(size ? [{ image: logoAt(W - 2.4, 0.35, 1.9, 0.55, true) }] : []),
      { line: { x: 0.6, y: 7.02, w: W - 1.1, h: 0, line: { color: 'D5DDE0', width: 0.75 } } },
      { text: { text: [name, sheet?.number, o.date].filter(Boolean).join('  ·  '), options: { x: 0.6, y: 7.06, w: 5.7, h: 0.3, fontSize: 10, color: QUIET, margin: 0 } } },
      { text: { text: `${APP_NAME}, powered by ${POWERED_BY}`, options: { x: 6.4, y: 7.06, w: 5.9, h: 0.3, fontSize: 8, color: QUIET, align: 'right', margin: 0 } } },
    ],
    slideNumber: { x: W - 0.85, y: 7.06, w: 0.5, h: 0.3, fontSize: 10, color: QUIET, align: 'right' },
  });
  const page = (head: string, note: string) => {
    const q = x.addSlide({ masterName: 'CONTENT' });
    q.addText(head, { x: 0.6, y: 0.3, w: W - 3.3, h: 0.65, fontSize: 28, bold: true, color: INK, margin: 0, valign: 'middle', fit: 'shrink' });
    if (o.notes) q.addNotes(note);
    return q;
  };
  /** Picture as large as its place allows, in the middle of it. */
  const place = (q: PptxGenJS.Slide, i: Picture, bx: number, by: number, bw: number, bh: number) => { const k = Math.min(bw / i.w, bh / i.h); q.addImage({ data: i.src, x: bx + (bw - i.w * k) / 2, y: by + (bh - i.h * k) / 2, w: i.w * k, h: i.h * k }); };
  const list = (q: PptxGenJS.Slide, items: string[], size = 17) => q.addText(items.map((text) => ({ text, options: { bullet: { indent: 18 }, breakLine: true, paraSpaceAfter: 9 } })), { x: 0.6, y: 1.25, w: W - 1.3, h: 5.5, fontSize: size, color: INK, valign: 'top', margin: 0, fit: 'shrink' });
  const head = (a: string[], right: number[] = []) => a.map((text, i) => ({ text, options: { bold: true, color: 'FFFFFF', fill: { color: accent }, align: right.includes(i) ? 'right' as const : 'left' as const } }));
  const rows = (a: string[][], right: number[] = []) => a.map((r, n) => r.map((text, i) => ({ text, options: { align: right.includes(i) ? 'right' as const : 'left' as const, ...(n % 2 && { fill: { color: 'F2F6F7' } }) } })));
  const grid = { fontSize: 12, color: INK, border: { type: 'solid' as const, pt: 0.5, color: 'D5DDE0' }, margin: [0.03, 0.08, 0.03, 0.08] as [number, number, number, number], valign: 'middle' as const };

  const v = overview(s, project, lang);
  const b = s.design.building;
  const rooms = b?.storeys.flatMap((q) => q.rooms) ?? [];
  const on = (id: SlideId) => o.slides.includes(id);

  if (on('title')) {
    const q = x.addSlide();
    q.background = { color: 'FFFFFF' };
    if (p.outside) q.addImage({ data: p.outside, x: 5.1, y: 0, w: W, h: H, sizing: { type: 'crop', x: 2.55, y: 0, w: W - 5.1, h: H } });
    q.addShape('rect', { x: 0, y: 0, w: 5.1, h: H, fill: { color: 'FFFFFF' } });
    q.addShape('rect', { x: 5.1, y: 0, w: 0.09, h: H, fill: { color: accent } });
    if (size) q.addImage(logoAt(0.6, 0.55, 3.2, 0.95, false));
    q.addText(name, { x: 0.6, y: 2.1, w: 4.2, h: 1.7, fontSize: 34, bold: true, color: INK, margin: 0, valign: 'bottom', fit: 'shrink' });
    q.addText(sheet?.subtitle || t('Heizung und Gebäudetechnik', 'Heating and building services'), { x: 0.6, y: 3.95, w: 4.2, h: 0.7, fontSize: 18, color: accent, margin: 0, valign: 'top', fit: 'shrink' });
    q.addText([sheet?.client && `${t('Auftraggeber', 'Client')}: ${sheet.client}`, sheet?.site, brand.company, o.date].filter(Boolean).join('\n'), { x: 0.6, y: 4.9, w: 4.2, h: 1.5, fontSize: 14, color: QUIET, margin: 0, valign: 'top' });
    q.addText(t('Vorläufige Auslegung', 'Preliminary design'), { x: 0.6, y: 6.75, w: 4.2, h: 0.3, fontSize: 11, color: QUIET, margin: 0 });
    if (o.notes) q.addNotes(t('Begrüßung. Ziel des Gesprächs: den Entwurf zeigen und offene Punkte entscheiden.', 'Welcome. Goal of the meeting: show the design and decide the open points.'));
  }
  if (on('facts')) {
    const q = page(t('Das Projekt auf einen Blick', 'The project at a glance'), t('Der Wärmebedarf ist Fläche mal eingegebenem Wert, keine Heizlastberechnung.', 'The heat demand is area times an entered value, not a heat load calculation.'));
    const heaters = s.design.circuits.flatMap((c) => c.consumers.map(() => c.type));
    const big: [string, string][] = [
      ...(rooms.length ? [[`${f(rooms.reduce((a, r) => a + area(r), 0), 0)} m²`, t('Fläche in ', 'area in ') + `${rooms.length} ${t('Räumen', 'rooms')}`] as [string, string]] : []),
      [`${f(s.flows.totalKw)} kW`, t('Wärmebedarf', 'heat demand')],
      [String(heaters.filter((k) => k === 'radiator').length), t('Heizkörper', 'radiators')],
      [String(heaters.filter((k) => k === 'floor').length), t('Zonen der Fußbodenheizung', 'floor heating zones')],
    ];
    big.forEach(([n, l], i) => {
      const w = (W - 1.2 - 0.25 * (big.length - 1)) / big.length;
      const X = 0.6 + i * (w + 0.25);
      q.addShape('rect', { x: X, y: 1.25, w, h: 1.3, fill: { color: 'F2F6F7' } });
      q.addText(n, { x: X + 0.2, y: 1.3, w: w - 0.4, h: 0.75, fontSize: 30, bold: true, color: accent, margin: 0, valign: 'middle' });
      q.addText(l, { x: X + 0.2, y: 2.0, w: w - 0.4, h: 0.4, fontSize: 13, color: QUIET, margin: 0, valign: 'middle' });
    });
    const facts = v.facts.filter(([k]) => k !== t('Stand', 'Status')).slice(0, 14);
    const half = Math.ceil(facts.length / 2);
    [facts.slice(0, half), facts.slice(half)].forEach((part, i) => { if (part.length) q.addTable(part.map(([k, w]) => [{ text: k, options: { color: QUIET } }, { text: w, options: { bold: true } }]), { ...grid, x: 0.6 + i * 6.15, y: 2.85, w: 5.95, colW: [1.75, 4.2], border: { type: 'none' as const }, fontSize: 12 }); });
  }
  if (on('outside') && (p.outside || p.back || p.services)) {
    const q = page(t('Haus und Technik', 'House and services'), t('Links das Haus von außen, rechts die Technik im durchsichtigen Haus.', 'On the left the house from outside, on the right the services in the see-through house.'));
    const two = [[p.outside ?? p.back, t('Außenansicht', 'Outside view')], [p.services ?? p.back, t('Technik im durchsichtigen Haus', 'Services in the see-through house')]] as const;
    two.forEach(([src, l], i) => { if (!src) return; q.addImage({ data: src, x: 0.6 + i * 6.15, y: 1.4, w: 5.95, h: 5.95 * 9 / 16 }); q.addText(l, { x: 0.6 + i * 6.15, y: 4.85, w: 5.95, h: 0.35, fontSize: 13, color: QUIET, margin: 0 }); });
    const gen = v.facts.find(([k]) => k === t('Wärmeerzeuger', 'Heat generator'))?.[1];
    if (gen) q.addText([{ text: `${t('Wärmeerzeuger', 'Heat generator')}: `, options: { color: QUIET } }, { text: gen, options: { bold: true } }], { x: 0.6, y: 5.5, w: W - 1.3, h: 0.5, fontSize: 18, color: INK, margin: 0 });
  }
  const alike = b ? likeBelow(b) : new Map<number, number>();
  if (on('storeys')) b!.storeys.forEach((st, i) => {
    if (!st.rooms.length || alike.has(i)) return;
    const same = [...alike].filter(([, k]) => k === i).map(([n]) => b!.storeys[n]!.name);
    const q = page(`${st.name}, ${f(st.rooms.reduce((a, r) => a + area(r), 0), 0)} m²`, t(`Räume und Heizflächen im Geschoss „${st.name}“.`, `Rooms and heaters of the storey “${st.name}”.`));
    const plan = p.plans[i];
    if (plan) place(q, plan, 0.6, 1.2, 6.6, same.length ? 5 : 5.6);
    if (same.length) q.addText(`${t('Gleiche Räume', 'Same rooms')}: ${same.join(', ')}`, { x: 0.6, y: 6.25, w: 6.6, h: 0.5, fontSize: 12, color: QUIET, margin: 0 });
    // A long list names equal rooms once.
    const lines = new Map<string, HouseRoom[]>();
    for (const r of st.rooms) { const k = st.rooms.length > 14 ? `${kindOf(r)}|${heatingOf(s, st, r, lang)}` : r.id; lines.set(k, [...(lines.get(k) ?? []), r]); }
    const list = [...lines.values()].map((l) => { const a = l[0]!; const z = l[l.length - 1]!; return l.length === 1 ? [a.name, f(area(a)), heatingOf(s, st, a, lang)] : [`${a.name} … ${z.name.replace(/^\D+/, '')}`, `${l.length} × ${f(area(a))}`, heatingOf(s, st, a, lang)]; });
    q.addTable([head([t('Raum', 'Room'), 'm²', t('Heizung', 'Heating')], [1]), ...rows(list, [1])], { ...grid, x: 7.5, y: 1.3, w: 5.3, colW: list.length < st.rooms.length ? [2.1, 0.95, 2.25] : [1.75, 0.75, 2.8], fontSize: list.length > 11 ? 10 : 12 });
  });
  if (on('plant')) {
    const q = page(t('Technikraum und Hauptkomponenten', 'Technical room and main components'), t('Genannt sind nur Teile mit einem Produkt aus den Katalogen nach VDI 3805. Alle anderen sind noch herstellerneutral.', 'Only parts with a product from the VDI 3805 catalogues are named. All others are still neutral.'));
    if (p.plant) q.addImage({ data: p.plant, x: 0.6, y: 1.3, w: 6.6, h: 6.6 * 9 / 16 });
    const made = new Map<string, number>();
    const bom = tables(s, lang).bom;
    billOfMaterials(s).forEach((r, i) => { if (r.manufacturer && r.qty) { const k = [bom.rows[i]![0]!, `${r.manufacturer} ${r.spec}`].join('|'); made.set(k, (made.get(k) ?? 0) + r.qty); } });
    // Heaters come last: what stands in the technical room matters here.
    const l = [...made].sort((a, c) => a[1] - c[1]).slice(0, 12).map(([k, n]) => [...k.split('|'), f(n, 0)]);
    if (l.length) q.addTable([head([t('Teil', 'Part'), t('Produkt', 'Product'), t('Anzahl', 'Number')], [2]), ...rows(l, [2])], { ...grid, x: 7.5, y: 1.3, w: 5.3, colW: [1.5, 3.0, 0.8], fontSize: 11 });
    else q.addText(t('Noch sind keine Herstellerprodukte zugeordnet.', 'No manufacturer products are assigned yet.'), { x: 7.5, y: 1.3, w: 5.3, h: 0.6, fontSize: 14, color: QUIET, margin: 0 });
  }
  if (on('schematic') && p.schematic) place(page(t('Anlagenschema', 'System schematic'), t('Rot ist der Vorlauf, blau der Rücklauf.', 'Red is supply, blue is return.')), p.schematic, 0.6, 1.15, W - 1.2, 5.7);
  if (on('section') && p.section) place(page(t('Schnitt durch das Haus', 'Section through the house'), t('Der Schnitt zeigt die Höhen der Geschosse und die Lage der Leitungen.', 'The section shows the heights of the storeys and where the pipes run.')), p.section, 0.6, 1.15, W - 1.2, 5.7);
  if (on('film') && p.film) {
    const q = page(t('Rundgang durch das Haus', 'Walk through the house'), t('Film anklicken, um ihn zu starten.', 'Click the film to start it.'));
    q.addMedia({ type: 'video', data: p.film.data, extn: 'mp4', cover: p.film.cover, x: 1.9, y: 1.2, w: 9.9, h: 9.9 * 9 / 16 } as never);
  }
  if (on('checks')) {
    const count = (k: string) => s.issues.filter((i) => i.severity === k).length;
    const q = page(t('Kollisionsprüfung und Prüfliste', 'Clash test and checks'), t('Eine Prüfung ohne Treffer gilt nur für die gezeigten Maße.', 'A test without findings holds only for the sizes shown.'));
    ([[s.clashes.length, t('Kollisionen', 'clashes')], [count('error'), t('Fehler', 'errors')], [count('warning'), t('Warnungen', 'warnings')], [count('info'), t('Hinweise', 'notes')]] as const).forEach(([n, l], i) => {
      const X = 0.6 + i * 3.08;
      q.addShape('rect', { x: X, y: 1.25, w: 2.85, h: 1.1, fill: { color: 'F2F6F7' } });
      q.addText([{ text: `${n} `, options: { fontSize: 28, bold: true, color: i < 2 && n ? 'B3261E' : accent } }, { text: l, options: { fontSize: 14, color: QUIET } }], { x: X + 0.2, y: 1.25, w: 2.5, h: 1.1, margin: 0, valign: 'middle' });
    });
    // The same finding on many parts is one line with its number.
    const kinds = new Map<string, { text: { title: string; fix: string }; n: number; sev: string }>();
    for (const i of [...s.issues].sort((a, c) => ['error', 'warning', 'info'].indexOf(a.severity) - ['error', 'warning', 'info'].indexOf(c.severity))) { const e = kinds.get(i.code); if (e) e.n++; else kinds.set(i.code, { text: issueText(s, i, lang), n: 1, sev: i.severity }); }
    const top = [...kinds.values()].slice(0, 7);
    if (top.length) q.addTable([head([t('Stufe', 'Level'), t('Befund', 'Finding'), t('Anzahl', 'Number'), t('Vorschlag', 'Suggestion')], [2]), ...rows(top.map((e) => [e.sev === 'error' ? t('Fehler', 'Error') : e.sev === 'warning' ? t('Warnung', 'Warning') : t('Hinweis', 'Note'), e.n > 1 ? `${e.text.title} ${t('(Beispiel)', '(example)')}` : e.text.title, String(e.n), e.text.fix]), [2])], { ...grid, x: 0.6, y: 2.65, w: W - 1.2, colW: [1.1, 5.0, 0.9, 5.133], fontSize: 11 });
  }
  if (on('bom')) {
    const all = billOfMaterials(s);
    const names = tables(s, lang).bom.rows.map((r) => r[0]!);
    // The full list stays in the drawing set. Here every kind of part is one line with its total and its sizes.
    const sums = new Map<string, { name: string; unit: string; qty: number; dn: Set<number>; made: Set<string>; items: number }>();
    const order = ['equipment', 'control', 'pipe', 'fitting', 'insulation', 'solar', 'extra', 'roof'];
    all.map((r, i) => ({ r, i })).sort((a, c) => order.indexOf(a.r.group) - order.indexOf(c.r.group)).forEach(({ r, i }) => {
      const k = `${names[i]}|${r.unit}`;
      const e = sums.get(k) ?? { name: names[i]!, unit: r.unit, qty: 0, dn: new Set<number>(), made: new Set<string>(), items: 0 };
      e.qty += r.qty; e.items++;
      if (r.dn) e.dn.add(r.dn);
      if (r.manufacturer) e.made.add(r.manufacturer);
      sums.set(k, e);
    });
    const unit = (u: string) => (u === 'pcs' ? t('Stk', 'pcs') : u);
    const lines = [...sums.values()].map((e) => { const d = [...e.dn].sort((a, c) => a - c); return [e.name, d.length > 1 ? `DN ${d[0]} ${t('bis', 'to')} ${d.at(-1)}` : d.length ? `DN ${d[0]}` : '', `${f(e.qty, e.unit === 'pcs' ? 0 : 1)} ${unit(e.unit)}`, [...e.made].join(', ')]; });
    // Two tables side by side on every slide.
    const PER = 17;
    const pages = Math.ceil(lines.length / (2 * PER));
    for (let i = 0; i < pages; i++) {
      const q = page(`${t('Stückliste, Summen je Bauteilart', 'Bill of materials, totals per kind of part')}${pages > 1 ? ` ${i + 1}/${pages}` : ''}`, t(`Zusammengefasst aus ${all.length} Positionen. Die ganze Liste liegt als CSV und auf den Zeichnungsblättern vor.`, `Summed up from ${all.length} items. The whole list is available as CSV and on the drawing sheets.`));
      const part = lines.slice(i * 2 * PER, (i + 1) * 2 * PER);
      const half = part.length > PER ? Math.ceil(part.length / 2) : part.length;
      [part.slice(0, half), part.slice(half)].forEach((l, k) => { if (l.length) q.addTable([head([t('Teil', 'Part'), t('Größe', 'Size'), t('Menge', 'Quantity'), t('Hersteller', 'Manufacturer')], [2]), ...rows(l.map((r) => r.map((c) => (c.length > 34 ? `${c.slice(0, 32)} …` : c))), [2])], { ...grid, x: 0.6 + k * 6.15, y: 1.2, w: 5.95, colW: [2.35, 1.3, 0.95, 1.35], fontSize: 10 }); });
    }
  }
  const texts = (id: SlideId, h: string, items: string[], note: string) => { if (on(id) && items.length) split(items).forEach((part, i, a) => list(page(a.length > 1 ? `${h} ${i + 1}/${a.length}` : h, note), part)); };
  texts('remember', t('Wichtige Punkte', 'Points to remember'), v.remember, t('Diese Annahmen gehören zum Entwurf. Ist eine falsch, ist auch das Ergebnis falsch.', 'These assumptions belong to the design. If one is wrong, the result is wrong as well.'));
  texts('risks', t('Mögliche Fehlerquellen', 'Potential error sources'), v.risks, t('Offen ansprechen und festhalten, wer den Punkt klärt.', 'Name them openly and note who will clear each point.'));
  texts('next', t('Nächste Schritte', 'Next steps'), v.next, t('Termine und Zuständige eintragen.', 'Enter dates and persons in charge.'));
  return (await x.write({ outputType: 'arraybuffer', compression: true })) as ArrayBuffer;
}
