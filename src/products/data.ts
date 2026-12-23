import type { DataField } from '../core/model';
import type { KitField, PackedGroup } from './types';

/** Longest table that is copied; long ones are performance tables with hundreds of rows. */
export const MAX_ROWS = 40;
/** Record types that hold a manufacturer's choice, and the field of record 720 that points to the one of a variant. */
const CHOICES: Record<string, number> = { 200: 5, 250: 6, 260: 7, 300: 8, 350: 9, 360: 10, 400: 11, 450: 12, 460: 13, 500: 14, 550: 15, 560: 16 };
/** Pointers, sort numbers and step widths serve the software that reads the file, not the engineer. */
const INTERNAL = /^(Index\b|Indexzeiger|Zeiger auf|Sortiernummer|Schrittweite|Einheit [A-Z] der|Kennung für Leistungsdaten|Feld 2\b|Mediendaten|Produktname$|Produktbeschreibung$)|über Funktion berechnen/;

/** The parts of a record this module reads. */
export interface DataRecord { type: string; index: string; fields: KitField[]; no: Map<number, KitField> }

/** Collects each different field once for all products. */
export class FieldList {
  readonly list: DataField[] = [];
  private readonly at = new Map<string, number>();
  /** English name and yes/no meaning by part and code, from the kit's field definitions. */
  constructor(private readonly known: Map<string, { en: string; yesNo: boolean }>) {}
  indexOf(part: number, type: string, no: number, f: KitField): number {
    const key = `${part}|${f.code}|${f.name}|${f.unit}`;
    let i = this.at.get(key);
    if (i === undefined) {
      const k = this.known.get(`${part}|${type}|${no}|${f.name}`) ?? this.known.get(`*|${type}|${no}|${f.name}`);
      i = this.list.push({ code: f.code, de: f.name, ...(k?.en && { en: k.en }), ...(f.unit && { unit: f.unit }), ...(k?.yesNo && { yesNo: true as const }) }) - 1;
      this.at.set(key, i);
    }
    return i;
  }
}

/** The index of each choice in a TGA number: three digits per record type, from the second group on. "???" leaves it open. */
export function tgaChoices(tga: string): Record<string, string> {
  const out: Record<string, string> = {};
  ['110', '160', '200', '250', '260', '300', '350', '360', '400', '450', '460', '500', '550', '560'].forEach((type, i) => {
    const digits = tga.slice(3 + i * 3, 6 + i * 3);
    if (/^\d{3}$/.test(digits)) out[type] = String(Number(digits));
  });
  return out;
}

/**
 * The record 720 whose pointers agree with the TGA number. Some catalogues leave a group of the
 * number at 000 although record 720 names it; that counts only if a single record remains.
 */
export function pointersFor(variant: DataRecord[], tga: Record<string, string>): DataRecord | undefined {
  const fits = (loose: boolean) => variant.filter((r) => r.type === '720' && Object.entries(CHOICES).every(([type, field]) => { const v = r.no.get(field)?.value; return !v || v === '0' || !tga[type] || tga[type] === v || (loose && tga[type] === '0'); }));
  const loose = fits(true);
  return fits(false)[0] ?? (new Set(loose.map((r) => r.no.get(3)?.value)).size === 1 ? loose[0] : undefined);
}

/**
 * Choices of a variant as [record type, text]. The TGA number decides. Without one, a choice is
 * listed only if all records 720 of the variant agree on it or the product offers no other.
 */
export function choicesOf(product: DataRecord[], variant: DataRecord[], tga: Record<string, string>): [string, string][] {
  const out: [string, string][] = [];
  const pointers = variant.filter((r) => r.type === '720');
  let parent: DataRecord | undefined;
  for (const [type, field] of Object.entries(CHOICES)) {
    const main = /00$/.test(type);
    const named = new Set(pointers.map((r) => r.no.get(field)?.value ?? ''));
    if (tga[type] === '0' || (!tga[type] && named.size > 1)) { if (main) parent = undefined; continue; }
    const wanted = tga[type] ?? [...named][0];
    // Records 250 and 260 belong to the record 200 above them, and so on.
    let above: DataRecord | undefined;
    const all: DataRecord[] = [];
    for (const r of product) {
      if (/^[2-5]00$/.test(r.type)) above = r;
      if (r.type === type && (main || !parent || above === parent)) all.push(r);
    }
    const hits = wanted ? all.filter((r) => r.index === wanted) : all;
    const texts = new Set(hits.map((r) => r.no.get(3)?.value ?? ''));
    const text = texts.size === 1 ? [...texts][0]!.replace(/\s*¶\s*/g, ' ') : '';
    if (main) parent = hits.length === 1 ? hits[0] : undefined;
    if (text) out.push([type, text]);
  }
  return out;
}

export function packData(part: number, variant: DataRecord[], fields: FieldList): string {
  const groups = new Map<string, DataRecord[]>();
  for (const r of variant) if (/^(700|710\b.*|740)$/.test(r.type)) { const l = groups.get(r.type); if (l) l.push(r); else groups.set(r.type, [r]); }
  const g: PackedGroup[] = [];
  for (const [type, all] of groups) {
    const shown = all.slice(0, MAX_ROWS);
    const columns = new Map<number, number>();
    for (const r of shown) for (const [no, f] of r.no) if (f.value && f.name && !INTERNAL.test(f.name) && !columns.has(no)) columns.set(no, fields.indexOf(part, type, no, f));
    if (!columns.size) continue;
    const nos = [...columns.keys()].sort((a, b) => a - b);
    g.push([type, nos.map((n) => columns.get(n)!), shown.map((r) => nos.map((n) => r.no.get(n)?.value ?? '')), all.length - shown.length]);
  }
  return JSON.stringify(g);
}
