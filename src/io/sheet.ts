import { FontNames } from '@pdf-lib/standard-fonts';
import { StandardFontEmbedder } from 'pdf-lib';
import { APP_NAME, POWERED_BY } from '../brand';
import type { TitleBlock } from '../core/model';
import type { Lang } from '../i18n';
import type { Flat } from './flat';
import { inkOf, type P2, type Plan } from './plan';
import type { Table } from './report';

/**
 * Drawing sheets with frame, title block and the user's own look.
 * A sheet is a list of simple items in millimetres (y downwards), so the preview, the printer and the PDF show the same.
 * Sheet sizes and frame follow EN ISO 5457, the fields of the title block EN ISO 7200, the fold marks DIN 824 form A.
 */
export type SheetSize = 'A4' | 'A3' | 'A2' | 'A1' | 'A0';
export const SIZES: Record<SheetSize, [number, number]> = { A4: [210, 297], A3: [420, 297], A2: [594, 420], A1: [841, 594], A0: [1189, 841] };

/** Look of the office. It belongs to the computer, not to the project. */
export interface Branding {
  company: string;
  /** Address, phone, mail: up to four lines. */
  address: string;
  /** PNG or JPEG as data URL. */
  logo: string | null;
  /** Second logo, for example of the client or a partner. */
  logo2: string | null;
  /** Line above the title block and heading of the legend. */
  colour: string;
  /** Text on the use and copying of the drawing. */
  notice: string;
  /** Small line with the name of the program in the margin. */
  program: boolean;
}
export const BRANDING: Branding = { company: '', address: '', logo: null, logo2: null, colour: '#1f6f8b', notice: '', program: true };
export const TITLE: TitleBlock = { client: '', site: '', title: '', subtitle: '', number: '', revision: '', kind: '', status: '', creator: '', checker: '', approver: '', date: '' };

export interface SheetSet { size: SheetSize; landscape: boolean; /** Marks for folding to A4. */ folds: boolean; /** Reference fields along the frame. */ fields: boolean; legend: boolean }
export const SHEET: SheetSet = { size: 'A3', landscape: true, folds: true, fields: true, legend: true };

export type Item =
  | { t: 'path'; pts: P2[]; close?: boolean; stroke?: string; w?: number; fill?: string; dash?: [number, number]; alpha?: number }
  | { t: 'circle'; c: P2; r: number; stroke?: string; w?: number; fill?: string }
  | { t: 'text'; at: P2; text: string; /** Height of the letters, mm. */ size: number; bold?: boolean; align?: 'c' | 'r'; colour?: string; halo?: boolean; alpha?: number; /** Degrees, anticlockwise. */ turn?: number }
  | { t: 'image'; at: P2; w: number; h: number; src: string };
export interface Sheet { name: string; w: number; h: number; items: Item[]; /** Place of the 3D model. */ model?: { x: number; y: number; w: number; h: number } }

// ---- Letters ----
const REGULAR = StandardFontEmbedder.for(FontNames.Helvetica);
const BOLD = StandardFontEmbedder.for(FontNames.HelveticaBold);
const letters = new Set(REGULAR.encoding.supportedCodePoints);
const LIKE: Record<string, string> = { '≤': '<=', '≥': '>=', '≈': '~', 'Δ': 'd', '₂': '2', '→': '>', '\u202f': ' ', '\u00a0': ' ', '\u2009': ' ', '\u2212': '-', 'ϑ': 't' };
/** The standard letters of a PDF know Western European text; others are replaced instead of failing. */
export const plain = (s: string): string => [...s.normalize('NFC')].map((c) => (letters.has(c.codePointAt(0)!) ? c : LIKE[c] ?? (letters.has(c.normalize('NFD').codePointAt(0)!) ? c.normalize('NFD')[0]! : '?'))).join('');
/** Letter height to font size: capitals of Helvetica are 0.718 of the size. */
export const FONT = 1 / 0.718;
export const widthOf = (s: string, size: number, bold = false): number => (bold ? BOLD : REGULAR).widthOfTextAtSize(plain(s), size * FONT);
/** Text made small enough for its place, down to 60 %, then cut. */
function fit(text: string, size: number, room: number, bold = false): { text: string; size: number } {
  let s = plain(text.trim());
  const w = widthOf(s, size, bold);
  if (w <= room) return { text: s, size };
  const small = Math.max(size * 0.6, size * (room / w));
  while (s.length > 1 && widthOf(`${s}...`, small, bold) > room && widthOf(s, small, bold) > room) s = s.slice(0, -1);
  return { text: s.length < plain(text.trim()).length ? `${s.trimEnd()}...` : s, size: small };
}

const INKED = '#1b2529';
const QUIET = '#5d6c73';
const line = (pts: P2[], w = 0.35, stroke = INKED): Item => ({ t: 'path', pts, w, stroke });
const rect = (x: number, y: number, w: number, h: number, o: Partial<Extract<Item, { t: 'path' }>> = { stroke: INKED, w: 0.35 }): Item => ({ t: 'path', close: true, pts: [[x, y], [x + w, y], [x + w, y + h], [x, y + h]], ...o });

/** Width and height of a picture from its first bytes. */
export function pictureSize(src: string): [number, number] | null {
  const m = /^data:image\/(png|jpeg);base64,(.+)$/.exec(src);
  if (!m) return null;
  const b = Uint8Array.from(atob(m[2]!), (c) => c.charCodeAt(0));
  const v = new DataView(b.buffer);
  if (m[1] === 'png') return b.length > 24 ? [v.getUint32(16), v.getUint32(20)] : null;
  for (let i = 2; i + 9 < b.length;) {
    if (b[i] !== 0xff) return null;
    const kind = b[i + 1]!;
    if (kind >= 0xc0 && kind <= 0xcf && kind !== 0xc4 && kind !== 0xc8 && kind !== 0xcc) return [v.getUint16(i + 7), v.getUint16(i + 5)];
    i += 2 + v.getUint16(i + 2);
  }
  return null;
}
/** Picture as large as its place allows, in its own proportions. */
function picture(src: string | null, x: number, y: number, w: number, h: number, side: 0 | 0.5 | 1 = 0): Item[] {
  const s = src && pictureSize(src);
  if (!s || !s[0] || !s[1]) return [];
  const k = Math.min(w / s[0], h / s[1]);
  return [{ t: 'image', src: src!, at: [x + (w - s[0] * k) * side, y + (h - s[1] * k) / 2], w: s[0] * k, h: s[1] * k }];
}

/** Width and height of the title block, mm. */
export const BLOCK: [number, number] = [180, 64];

export const paper = (s: SheetSet): [number, number] => { const [w, h] = SIZES[s.size]; return s.size === 'A4' && s.landscape ? [h, w] : [w, h]; };
/** Inside of the frame: 20 mm for filing on the left, 10 mm elsewhere. */
const frameOf = (s: SheetSet) => { const [w, h] = paper(s); return { x: 20, y: 10, w: w - 30, h: h - 20 }; };

/** Free places on the sheet: the drawing above, the legend beside or above the title block. */
export function places(s: SheetSet): { drawing: { x: number; y: number; w: number; h: number }; legend: { x: number; y: number; w: number; h: number } | null } {
  const f = frameOf(s);
  const beside = f.w - BLOCK[0] >= 60;
  const foot = BLOCK[1] + (s.legend && !beside ? 26 : 0);
  const top = f.y + f.h - foot;
  return {
    drawing: { x: f.x, y: f.y, w: f.w, h: f.h - foot },
    legend: !s.legend ? null : beside ? { x: f.x, y: top, w: f.w - BLOCK[0], h: BLOCK[1] } : { x: f.x, y: top, w: f.w, h: 26 },
  };
}

function frame(s: SheetSet): Item[] {
  const [W, H] = paper(s);
  const f = frameOf(s);
  const out: Item[] = [rect(f.x, f.y, f.w, f.h, { stroke: INKED, w: 0.7 })];
  // Centring marks on all four sides help when the sheet is copied or filmed.
  const [cx, cy] = [W / 2, H / 2];
  out.push(line([[cx, 0], [cx, f.y + 5]], 0.7), line([[cx, H], [cx, f.y + f.h - 5]], 0.7), line([[0, cy], [f.x + 5, cy]], 0.7), line([[W, cy], [f.x + f.w - 5, cy]], 0.7));
  // Corner marks for cutting.
  for (const [x, y, a, b] of [[0, 0, 1, 1], [W, 0, -1, 1], [0, H, 1, -1], [W, H, -1, -1]] as const) out.push({ t: 'path', close: true, fill: INKED, pts: [[x, y], [x + a * 10, y], [x + a * 10, y + b * 2], [x + a * 2, y + b * 2], [x + a * 2, y + b * 10], [x, y + b * 10]] });
  if (s.fields) {
    const m = 5;
    const small = s.size === 'A4';
    out.push(rect(f.x - m, f.y - m, f.w + 2 * m, f.h + 2 * m, { stroke: INKED, w: 0.35 }));
    /** Lines every 50 mm from the middle; the outer fields take the rest. */
    const cuts = (mid: number, from: number, to: number) => { const c: number[] = []; for (let v = mid - 50 * Math.floor((mid - from - 10) / 50); v < to - 10; v += 50) c.push(v); return [from, ...c.filter((v) => v > from + 10), to]; };
    const across = cuts(cx, f.x, f.x + f.w);
    const down = cuts(cy, f.y, f.y + f.h);
    const LETTERS = 'ABCDEFGHJKLMNPQRSTUVWXYZ';
    across.slice(1).forEach((v, i) => {
      const mid = (across[i]! + v) / 2;
      for (const [y, a, b] of [[f.y - 1.1, f.y - m, f.y], ...(small ? [] : [[f.y + f.h + 3.9, f.y + f.h, f.y + f.h + m]])] as [number, number, number][]) {
        out.push({ t: 'text', at: [mid, y], text: String(i + 1), size: 2.8, align: 'c' });
        if (v < f.x + f.w && Math.abs(v - cx) > 0.1) out.push(line([[v, a], [v, b]]));
      }
    });
    down.slice(1).forEach((v, i) => {
      const mid = (down[i]! + v) / 2;
      for (const [x, a, b] of [[f.x + f.w + m / 2, f.x + f.w, f.x + f.w + m], ...(small ? [] : [[f.x - m / 2, f.x - m, f.x]])] as [number, number, number][]) {
        out.push({ t: 'text', at: [x, mid + 1.4], text: LETTERS[i]!, size: 2.8, align: 'c' });
        if (v < f.y + f.h && Math.abs(v - cy) > 0.1) out.push(line([[a, v], [b, v]]));
      }
    });
  }
  if (s.folds) {
    // Widths from the left: 210 with the filing edge, a pair that takes up the rest, then 190 up to the title block.
    const across: Partial<Record<SheetSize, number[]>> = { A3: [125, 230], A2: [210, 307, 404], A1: [210, 335.5, 461, 651], A0: [210, 400, 590, 780, 889.5, 999] };
    const mark = (a: P2, b: P2) => out.push(line([a, b], 0.25, QUIET));
    for (const x of across[s.size] ?? []) { mark([x, 0], [x, 4]); mark([x, H], [x, H - 4]); }
    for (let y = H - 297; y > 1 && s.size !== 'A4'; y -= 297) { mark([0, y], [4, y]); mark([W, y], [W - 4, y]); }
  }
  return out;
}

export interface Legend { systems: { name: string; colour: string }[]; notes: string[] }
export interface About { lang: Lang; project: string; brand: Branding; title: TitleBlock; set: SheetSet; legend: Legend }

function block(a: About, subtitle: string, scale: string, no: number, of: number): Item[] {
  const { brand: B, title: T, set } = a;
  const t = (de: string, en: string) => (a.lang === 'de' ? de : en);
  const f = frameOf(set);
  const [W, H] = BLOCK;
  const [X, Y] = [f.x + f.w - W, f.y + f.h - H];
  const out: Item[] = [rect(X, Y, W, H, { stroke: INKED, w: 0.7, fill: '#ffffff' }), rect(X, Y, W, 1.6, { fill: B.colour })];
  const cell = (x: number, y: number, w: number, h: number, label: string, value: string, o: { size?: number; bold?: boolean } = {}) => {
    out.push(rect(X + x, Y + y, w, h));
    out.push({ t: 'text', at: [X + x + 1.4, Y + y + 2.7], text: plain(label), size: 1.4, colour: QUIET });
    const v = fit(value, o.size ?? 2.5, w - 2.8, o.bold);
    if (v.text) out.push({ t: 'text', at: [X + x + 1.4, Y + y + h - 1.9], ...v, bold: o.bold });
  };
  // Office
  const has = !!(B.logo && pictureSize(B.logo));
  const has2 = !!(B.logo2 && pictureSize(B.logo2));
  out.push(...picture(B.logo, X + 2, Y + 3, 56, 13.5), ...picture(B.logo2, X + W - 40, Y + 3, 38, 13.5, 1));
  const [x0, room] = [has ? 62 : 2.5, W - (has ? 62 : 2.5) - (has2 ? 43 : 2.5)];
  const name = fit(B.company, 3.2, room, true);
  if (name.text) out.push({ t: 'text', at: [X + x0, Y + 6.4], ...name, bold: true });
  B.address.split('\n').map((x) => x.trim()).filter(Boolean).slice(0, 4).forEach((x, i) => out.push({ t: 'text', at: [X + x0, Y + 9.6 + i * 2.6], ...fit(x, 1.6, room), colour: QUIET }));
  let y = 18;
  cell(0, y, 100, 9.5, t('Bauvorhaben', 'Project'), [a.project, T.site].filter(Boolean).join(', '), { bold: true });
  cell(100, y, 80, 9.5, t('Auftraggeber', 'Client'), T.client);
  y += 9.5;
  // Title
  out.push(rect(X, Y + y, 125, 16));
  out.push({ t: 'text', at: [X + 1.4, Y + y + 2.7], text: t('Titel', 'Title'), size: 1.4, colour: QUIET });
  const main = fit(T.title || a.project, 3.8, 122, true);
  out.push({ t: 'text', at: [X + 1.4, Y + y + 8.4], ...main, bold: true });
  const second = fit([subtitle, T.subtitle].filter(Boolean).join(', '), 2.5, 122);
  if (second.text) out.push({ t: 'text', at: [X + 1.4, Y + y + 13.6], ...second });
  cell(125, y, 55, 8, t('Zeichnungsnummer', 'Drawing number'), T.number, { bold: true });
  cell(125, y + 8, 37, 8, t('Datum', 'Date'), T.date);
  cell(162, y + 8, 18, 8, t('Änderung', 'Revision'), T.revision);
  y += 16;
  cell(0, y, 60, 9.5, t('Dokumentart', 'Document type'), T.kind);
  cell(60, y, 65, 9.5, t('Dokumentstatus', 'Document status'), T.status);
  cell(125, y, 37, 9.5, t('Maßstab', 'Scale'), scale);
  cell(162, y, 18, 9.5, t('Format', 'Size'), set.size);
  y += 9.5;
  const h = H - y;
  cell(0, y, 45, h, t('Erstellt', 'Created'), T.creator);
  cell(45, y, 40, h, t('Geprüft', 'Checked'), T.checker);
  cell(85, y, 40, h, t('Freigegeben', 'Approved'), T.approver);
  cell(125, y, 18.5, h, t('Sprache', 'Language'), a.lang);
  cell(143.5, y, 36.5, h, t('Blatt', 'Sheet'), `${no} / ${of}`);
  out.push(rect(X, Y, W, H, { stroke: INKED, w: 0.7 }));
  return out;
}

function legend(a: About): Item[] {
  const p = places(a.set).legend;
  if (!p) return [];
  const t = (de: string, en: string) => (a.lang === 'de' ? de : en);
  const out: Item[] = [rect(p.x, p.y, p.w, p.h, { stroke: INKED, w: 0.35, fill: '#ffffff' })];
  out.push({ t: 'text', at: [p.x + 3, p.y + 5], text: t('Legende', 'Legend'), size: 2.2, bold: true, colour: a.brand.colour });
  // Notes at the bottom, the systems in as many columns as fit above.
  const notes = [...a.legend.notes, ...a.brand.notice.split('\n')].map((x) => x.trim()).filter(Boolean).flatMap((x) => wrapped(x, 1.5, p.w - 6));
  const deep = Math.min(notes.length, Math.floor((p.h - 9) / 2.6));
  notes.slice(0, deep).forEach((x, i) => out.push({ t: 'text', at: [p.x + 3, p.y + p.h - 2 - (deep - 1 - i) * 2.6], text: x, size: 1.5, colour: QUIET }));
  const rows = Math.max(1, Math.floor((p.h - 8 - deep * 2.6) / 4));
  const wide = 52;
  const columns = Math.max(1, Math.floor((p.w - 4) / wide));
  const fits = rows * columns;
  const list = a.legend.systems;
  list.slice(0, list.length > fits ? fits - 1 : fits).forEach((s, i) => {
    const [x, y] = [p.x + 3 + Math.floor(i / rows) * wide, p.y + 9 + (i % rows) * 4];
    out.push(line([[x, y - 0.8], [x + 8, y - 0.8]], 1, s.colour), { t: 'text', at: [x + 10, y], ...fit(s.name, 1.8, wide - 12) });
  });
  if (list.length > fits) { const i = fits - 1; out.push({ t: 'text', at: [p.x + 3 + Math.floor(i / rows) * wide, p.y + 9 + (i % rows) * 4], text: t(`und ${list.length - fits + 1} weitere`, `and ${list.length - fits + 1} more`), size: 1.8, colour: QUIET }); }
  return out;
}
function wrapped(text: string, size: number, room: number, bold = false): string[] {
  const out: string[] = [];
  let now = '';
  // Article numbers and other long words are broken where they reach the edge.
  const parts = plain(text).split(/\s+/).flatMap((w) => { const p: string[] = []; let q = w; while (q.length > 1 && widthOf(q, size, bold) > room) { let n = q.length - 1; while (n > 1 && widthOf(q.slice(0, n), size, bold) > room) n--; p.push(q.slice(0, n)); q = q.slice(n); } return [...p, q]; });
  for (const w of parts) { const next = now ? `${now} ${w}` : w; if (now && widthOf(next, size, bold) > room) { out.push(now); now = w; } else now = next; }
  return now ? [...out, now] : out;
}

const margin = (a: About): Item[] => {
  if (!a.brand.program) return [];
  const f = frameOf(a.set);
  return [{ t: 'text', at: [6, f.y + f.h], text: plain(`${APP_NAME}, powered by ${POWERED_BY}`), size: 1.4, colour: QUIET, turn: 90 }];
};

/** Scales for buildings, most detailed first. */
export const SCALES = [10, 20, 25, 50, 100, 200, 250, 500] as const;
export function scaleFor(p: Plan, set: SheetSet, lines: CutLine[] = []): number {
  return SCALES.find((s) => planFits(p, set, s, lines)) ?? SCALES.at(-1)!;
}
/** Does the plan with its dimensions and section marks stay inside its place at this scale? */
export function planFits(p: Plan, set: SheetSet, scale: number, lines: CutLine[] = []): boolean {
  const { w, h } = places(set).drawing;
  const { min, max } = extent(p, lines);
  // The arrows and letters of the marks reach a little past the ends of the line, whatever the scale.
  const more = lines.length ? 10 : 8;
  return ((max[0] - min[0]) * 1000) / scale <= w - more && ((max[1] - min[1]) * 1000) / scale <= h - more;
}
/** Smallest paper on which the plans fit at this scale. */
export const sizeFor = (plans: { plan: Plan; lines: CutLine[] }[], set: SheetSet, scale: number): SheetSize | null =>
  (Object.keys(SIZES) as SheetSize[]).find((size) => plans.every((x) => planFits(x.plan, { ...set, size }, scale, x.lines))) ?? null;
/** Plan and section lines together, m. */
function extent(p: Plan, lines: CutLine[]): { min: P2; max: P2 } {
  const [min, max]: [P2, P2] = [[p.min[0], p.min[1]], [p.max[0], p.max[1]]];
  for (const c of lines) { min[c.dir] = Math.min(min[c.dir], c.from); max[c.dir] = Math.max(max[c.dir], c.to); }
  return { min, max };
}

export interface Backdrop { colour: string; alpha: number; lines: P2[][] }
/** Line of a section in the plan, m. */
export interface CutLine { name: string; dir: 0 | 1; at: number; from: number; to: number; /** Side to which it looks, along the other axis. */ see: 1 | -1 }
/** Floor plan in true scale, in the middle of its place. Lines keep a width that still prints. */
export function planSheet(a: About, p: Plan, name: string, scale: number | null, no: number, of: number, below: Backdrop[] = [], lines: CutLine[] = []): Sheet {
  const [w, h] = paper(a.set);
  const s = scale ?? scaleFor(p, a.set, lines);
  const box = extent(p, lines);
  const k = 1000 / s;
  const d = places(a.set).drawing;
  const [ox, oy] = [d.x + d.w / 2 - ((box.min[0] + box.max[0]) / 2) * k, d.y + d.h / 2 - ((box.min[1] + box.max[1]) / 2) * k];
  const at = (q: P2): P2 => [ox + q[0] * k, oy + q[1] * k];
  const items: Item[] = [];
  // Letters lie above everything else, so that a section line through a dimension leaves it readable.
  const words: Item[] = [];
  // Drawings from other sources may reach far beyond the house.
  for (const b of below) for (const l of b.lines) for (const pts of inside(l.map(at), d.x, d.y, d.x + d.w, d.y + d.h)) items.push({ t: 'path', pts, stroke: b.colour, w: 0.13, alpha: b.alpha });
  for (const x of p.shapes) {
    const ink = inkOf(x);
    const lw = Math.max(ink.width * k, 0.13);
    if (x.t === 'text') { words.push({ t: 'text', at: [at(x.at)[0], at(x.at)[1] + x.size * k * 0.36], text: plain(x.text), size: Math.max(x.size * k * 0.718, 0.9), bold: x.bold, align: 'c', colour: ink.text, halo: ink.halo }); continue; }
    if (x.t === 'circle') { items.push({ t: 'circle', c: at(x.c), r: x.r * k, ...(ink.width && { stroke: ink.stroke, w: lw }), ...(x.fill && ink.fill !== 'none' && { fill: ink.fill }) }); continue; }
    if (x.t === 'arc') {
      const from = Math.atan2(x.from[1] - x.c[1], x.from[0] - x.c[0]);
      let by = Math.atan2(x.to[1] - x.c[1], x.to[0] - x.c[0]) - from;
      by = ((by + 3 * Math.PI) % (2 * Math.PI)) - Math.PI;
      items.push({ t: 'path', stroke: ink.stroke, w: lw, dash: [0.06 * k, 0.05 * k], pts: Array.from({ length: 13 }, (_, i) => at([x.c[0] + x.r * Math.cos(from + (by * i) / 12), x.c[1] + x.r * Math.sin(from + (by * i) / 12)])) });
      continue;
    }
    items.push({ t: 'path', pts: x.pts.map(at), close: x.close, ...(ink.width > 0 && ink.stroke !== 'none' && { stroke: ink.stroke, w: lw }), ...(x.close && x.fill !== false && ink.fill !== 'none' && { fill: ink.fill }), ...(x.dash && { dash: [0.12 * k, 0.07 * k] as [number, number] }) });
  }
  for (const c of lines) {
    const P = (along: number, over = 0): P2 => { const q = at(c.dir ? [c.at, along] : [along, c.at]); return c.dir ? [q[0] + over, q[1]] : [q[0], q[1] + over]; };
    items.push({ t: 'path', pts: [P(c.from), P(c.to)], stroke: INKED, w: 0.25, dash: [6, 1.5] });
    for (const [end, dir] of [[c.from, 1], [c.to, -1]] as const) {
      const p = P(end);
      const q = P(end + (dir * 5) / k);
      const tip = P(end, c.see * 4);
      items.push({ t: 'path', pts: [p, q], stroke: INKED, w: 0.7 }, { t: 'path', close: true, fill: INKED, pts: c.dir ? [[p[0], p[1] - 1.2], [p[0], p[1] + 1.2], tip] : [[p[0] - 1.2, p[1]], [p[0] + 1.2, p[1]], tip] });
      items.push({ t: 'text', at: c.dir ? [p[0] - c.see * 2.6, p[1] + 1.3] : [p[0], p[1] - c.see * 2.6 + 1.3], text: c.name, size: 3.5, bold: true, align: 'c', halo: true });
    }
  }
  return { name, w, h, items: [...items, ...words, ...frame(a.set), ...legend(a), ...block(a, name, `1:${s}`, no, of), ...margin(a)] };
}
/** The pieces of a line inside a rectangle. */
export function inside(pts: P2[], x0: number, y0: number, x1: number, y1: number): P2[][] {
  const out: P2[][] = [];
  let run: P2[] = [];
  for (let i = 1; i < pts.length; i++) {
    const [a, b] = [pts[i - 1]!, pts[i]!];
    const [dx, dy] = [b[0] - a[0], b[1] - a[1]];
    let [t0, t1] = [0, 1];
    let ok = true;
    for (const [p, q] of [[-dx, a[0] - x0], [dx, x1 - a[0]], [-dy, a[1] - y0], [dy, y1 - a[1]]] as const) {
      if (p === 0) { if (q < 0) ok = false; continue; }
      const r = q / p;
      if (p < 0) t0 = Math.max(t0, r); else t1 = Math.min(t1, r);
    }
    if (!ok || t0 > t1) { if (run.length) out.push(run); run = []; continue; }
    const c: P2 = [a[0] + dx * t0, a[1] + dy * t0];
    if (!run.length || t0 > 0) { if (run.length) out.push(run); run = [c]; }
    run.push([a[0] + dx * t1, a[1] + dy * t1]);
    if (t1 < 1) { out.push(run); run = []; }
  }
  if (run.length > 1) out.push(run);
  return out;
}

/** Sheet with the 3D model. The picture is what paper and simple PDF programs show. */
export function modelSheet(a: About, name: string, poster: string | null, no: number, of: number): Sheet {
  const [w, h] = paper(a.set);
  const { x, y, w: dw, h: dh } = places(a.set).drawing;
  const model = { x: x + 1, y: y + 1, w: dw - 2, h: dh - 2 };
  const t = a.lang === 'de' ? 'ohne' : 'none';
  return { name, w, h, model, items: [...(poster ? [{ t: 'image' as const, src: poster, at: [model.x, model.y] as P2, w: model.w, h: model.h }] : []), ...frame(a.set), ...legend(a), ...block(a, name, t, no, of), ...margin(a)] };
}

/** Room for the levels beside an elevation, mm on paper. */
const BESIDE = 34;
export function flatScale(f: Flat, set: SheetSet): number {
  const { w, h } = places(set).drawing;
  return SCALES.find((s) => (f.max[0] - f.min[0]) / s <= w - 14 - BESIDE && (f.max[1] - f.min[1]) / s <= h - 16) ?? SCALES.at(-1)!;
}
const BUILT = ['WALL', 'SLAB', 'ROOF', 'ROOF_FRAME', 'STAIR', 'GARAGE'];
/** Elevation or section in true scale. `picture` shows exactly the extent of `f`. */
export function flatSheet(a: About, f: Flat, name: string, picture: string | null, scale: number | null, no: number, of: number): Sheet {
  const [w, h] = paper(a.set);
  const s = scale ?? flatScale(f, a.set);
  const d = places(a.set).drawing;
  const [fw, fh] = [(f.max[0] - f.min[0]) / s, (f.max[1] - f.min[1]) / s];
  const [ox, oy] = [d.x + (d.w - BESIDE - fw) / 2, d.y + d.h / 2 + fh / 2];
  const at = (q: P2): P2 => [ox + (q[0] - f.min[0]) / s, oy - (q[1] - f.min[1]) / s];
  const items: Item[] = [];
  if (picture) items.push({ t: 'image', src: picture, at: [ox, oy - fh], w: fw, h: fh });
  const hex = (c: readonly number[]) => `#${c.map((v) => Math.round(Math.min(1, Math.max(0, v)) * 255).toString(16).padStart(2, '0')).join('')}`;
  for (const c of f.cuts) {
    const built = BUILT.includes(c.layer);
    items.push({ t: 'path', close: true, pts: c.pts.map(at), fill: c.layer === 'INSULATION' ? '#eceff1' : built ? (c.layer === 'SLAB' ? '#8d9aa0' : '#4f5d64') : hex(c.rgb), stroke: INKED, w: built ? 0.35 : 0.13 });
  }
  if (f.ground !== null) {
    const [x0, x1] = [Math.max(d.x + 3, ox - 12), Math.min(d.x + d.w - 3, ox + fw + 12)];
    const y = at([0, f.ground])[1];
    // What lies in the ground stays recognisable in an elevation, but steps back.
    if (f.at === null && f.min[1] < f.ground) items.push({ t: 'path', close: true, fill: '#ffffff', alpha: 0.78, pts: [[ox, y], [ox + fw, y], [ox + fw, oy + 0.2], [ox, oy + 0.2]] });
    items.push(line([[x0, y], [f.at === null ? x1 : ox, y]], 0.7));
    if (f.at !== null) items.push(line([[ox + fw, y], [x1, y]], 0.7));
    for (let x = x0; x < x1 - 2; x += 4) if (f.at === null || x < ox - 2 || x > ox + fw) items.push(line([[x + 2, y], [x, y + 2]], 0.18, QUIET));
  }
  // Levels: a triangle on a line, the height above the finished ground floor beside it.
  const X = ox + fw + 14;
  let last = Infinity;
  for (const l of [...f.levels].sort((p, q) => p.z - q.z)) {
    const y = at([0, l.z])[1];
    if (last - y < 5) continue;
    last = y;
    const value = `${l.value === 0 ? '±' : l.value > 0 ? '+' : '-'}${Math.abs(l.value).toFixed(2)}`;
    items.push(line([[ox + fw + 1.5, y], [X + 17, y]], 0.18), { t: 'path', close: true, pts: [[X, y], [X - 1.5, y - 2.6], [X + 1.5, y - 2.6]], stroke: INKED, w: 0.25, fill: '#ffffff' });
    items.push({ t: 'text', at: [X + 2.4, y - 0.8], text: a.lang === 'de' ? value.replace('.', ',') : value, size: 2.2 });
    if (l.name) items.push({ t: 'text', at: [X + 2.4, y + 2.4], ...fit(l.name, 1.6, 17), colour: QUIET });
  }
  return { name, w, h, items: [...items, ...frame(a.set), ...legend(a), ...block(a, name, `1:${s}`, no, of), ...margin(a)] };
}

/** A list as a table over as many sheets as it needs. Columns are as wide as their longest text, long texts are broken. */
export function tableSheets(a0: About, t: Table, no: number, of: (pages: number) => number): Sheet[] {
  const a: About = { ...a0, set: { ...a0.set, legend: false } };
  const [w, h] = paper(a.set);
  const d = places(a.set).drawing;
  const [size, pad, deep] = [2, 1.4, 3.1];
  const room = d.w - 12;
  const need = t.head.map((x, i) => Math.max(widthOf(x, size, true), ...t.rows.map((r) => widthOf(r[i] ?? '', size))) + 2 * pad);
  // Too wide: only the wide columns give way.
  let limit = Math.max(...need);
  while (need.reduce((q, v) => q + Math.min(v, limit), 0) > room && limit > 10) limit -= 1;
  const wide = need.map((v) => Math.min(v, limit));
  const rest = room - wide.reduce((q, v) => q + v, 0);
  if (rest > 0) { const i = wide.indexOf(Math.max(...wide)); wide[i]! += Math.min(rest, 60); }
  const total = wide.reduce((q, v) => q + v, 0);
  const cells = (r: string[], bold = false) => r.map((x, i) => wrapped(x, size, wide[i]! - 2 * pad, bold));
  const tall = (c: string[][]) => Math.max(1, ...c.map((x) => x.length)) * deep + 1.6;
  const head = cells(t.head, true);
  const [X, Y] = [d.x + 6, d.y + 14];
  const bottom = d.y + d.h - 5;
  const pages: string[][][][] = [[]];
  let y = Y + tall(head);
  for (const r of t.rows.map((x) => cells(x))) { if (y + tall(r) > bottom && pages.at(-1)!.length) { pages.push([]); y = Y + tall(head); } pages.at(-1)!.push(r); y += tall(r); }
  return pages.map((rows, n) => {
    const items: Item[] = [{ t: 'text', at: [X, d.y + 9.5], text: plain(t.title), size: 3.8, bold: true, colour: a.brand.colour }];
    const row = (c: string[][], top: number, bold: boolean) => {
      let x = X;
      c.forEach((lines, i) => {
        const right = !bold && t.numeric.includes(i);
        lines.forEach((text, k) => items.push({ t: 'text', at: [right ? x + wide[i]! - pad : x + pad, top + 0.6 + deep * (k + 0.8)], text, size, bold, ...(right && { align: 'r' as const }) }));
        x += wide[i]!;
      });
    };
    let at = Y;
    items.push(rect(X, at, total, tall(head), { fill: '#e8edef' }));
    row(head, at, true);
    at += tall(head);
    items.push(line([[X, at], [X + total, at]], 0.35));
    for (const r of rows) { row(r, at, false); at += tall(r); items.push(line([[X, at], [X + total, at]], 0.13, '#b5c0c5')); }
    const name = pages.length > 1 ? `${t.title} ${n + 1}/${pages.length}` : t.title;
    return { name, w, h, items: [...items, ...frame(a.set), ...block(a, name, a.lang === 'de' ? 'ohne' : 'none', no + n, of(pages.length)), ...margin(a)] };
  });
}

const esc = (t: string) => t.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]!);
/** The sheet for the preview and the printer. */
export function sheetSvg(s: Sheet): string {
  const n = (v: number) => String(Math.round(v * 1000) / 1000);
  const body = s.items.map((x) => {
    if (x.t === 'image') return `<image href="${esc(x.src)}" x="${n(x.at[0])}" y="${n(x.at[1])}" width="${n(x.w)}" height="${n(x.h)}" preserveAspectRatio="none"/>`;
    if (x.t === 'text') return `<text x="${n(x.at[0])}" y="${n(x.at[1])}" font-size="${n(x.size * FONT)}"${x.bold ? ' font-weight="700"' : ''}${x.align ? ` text-anchor="${x.align === 'c' ? 'middle' : 'end'}"` : ''} fill="${esc(x.colour ?? INKED)}"${x.halo ? ` paint-order="stroke" stroke="#fff" stroke-width="${n(x.size * 0.3)}" stroke-linejoin="round"` : ''}${x.alpha !== undefined ? ` opacity="${n(x.alpha)}"` : ''}${x.turn ? ` transform="rotate(${n(-x.turn)} ${n(x.at[0])} ${n(x.at[1])})"` : ''}>${esc(x.text)}</text>`;
    const style = `fill="${esc(x.fill ?? 'none')}"${x.stroke ? ` stroke="${esc(x.stroke)}" stroke-width="${n(x.w ?? 0.25)}"` : ''}`;
    if (x.t === 'circle') return `<circle cx="${n(x.c[0])}" cy="${n(x.c[1])}" r="${n(x.r)}" ${style}/>`;
    return `<path d="M${x.pts.map((p) => `${n(p[0])} ${n(p[1])}`).join('L')}${x.close ? 'Z' : ''}" ${style}${x.dash ? ` stroke-dasharray="${x.dash.map(n).join(' ')}"` : ''}${x.alpha !== undefined ? ` opacity="${n(x.alpha)}"` : ''} stroke-linejoin="round"/>`;
  }).join('');
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${s.w} ${s.h}" width="${s.w}mm" height="${s.h}mm" font-family="Helvetica,Arial,sans-serif"><title>${esc(s.name)}</title><rect width="${s.w}" height="${s.h}" fill="#fff"/>${body}</svg>`;
}
/** A page per sheet in its true size, without margins of the browser. */
export const sheetsHtml = (list: Sheet[], title: string, lang: Lang): string => `<!doctype html><html lang="${lang}"><meta charset="utf-8"><title>${esc(title)}</title><style>${list.map((s, i) => `@page s${i}{size:${s.w}mm ${s.h}mm;margin:0}`).join('')}html,body{margin:0}svg{display:block}div{break-after:page;overflow:hidden}div:last-child{break-after:auto}</style>${list.map((s, i) => `<div style="page:s${i};width:${s.w}mm;height:${s.h - 0.1}mm">${sheetSvg(s)}</div>`).join('')}</html>`;
/** Sheets of one paper size together: a printer takes one size per job. */
export function bySize(list: Sheet[]): { size: string; list: Sheet[] }[] {
  const out = new Map<string, Sheet[]>();
  for (const s of list) { const k = (Object.keys(SIZES) as SheetSize[]).find((x) => SIZES[x][0] * SIZES[x][1] === s.w * s.h)!; out.set(k, [...(out.get(k) ?? []), s]); }
  return [...out].map(([size, x]) => ({ size, list: x }));
}
