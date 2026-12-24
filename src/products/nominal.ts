import { isRelief } from './map';
import type { ProductProp } from '../core/model';
import type { DbProduct, ProductDb, Source } from './types';
import { portSizes } from './bodies';

/**
 * Nominal sizes and pressures of products whose fields the kit does not name. Three places are read,
 * the most reliable first; nothing is converted, e.g. from inches or outside diameters.
 *
 * 1. Fields of record 700 at a known place. The kit has names for the newest edition of a part only.
 *    Each place below was checked against the manufacturers' own texts or the free area in the same record.
 * 2. "DN 50" or "PN 16" in the name of the product.
 * 3. The connections the manufacturer draws (record 970.01), for products with several connections.
 */
interface Place { dn: string; pn?: string; /** Further field that must be empty, e.g. the height of a rectangular damper. */ without?: string }
const PLACES: Record<string, Place> = {
  '4/200504': { dn: '08', pn: '19' },
  '5/200703': { dn: '08' },
  '14/200608': { dn: '10' },
  '16/200307': { dn: '03', without: '04' },
  '35/200801': { dn: '07' },
};

/** Parts whose drawn connections carry real sizes. Pipes and pumps are left out: there many makers draw one size for all. */
const DRAWN = new Set([3, 5, 6, 14, 19, 20, 21, 22, 23, 32]);
const SERIES = new Set([8, 10, 12, 15, 20, 25, 32, 40, 50, 60, 63, 65, 70, 75, 80, 90, 100, 110, 125, 140, 150, 160, 180, 200, 224, 250, 280, 300, 315, 350, 355, 400, 450, 500, 560, 600, 630, 700, 710, 800, 900, 1000, 1250]);
const PRESSURES = new Set([2.5, 6, 10, 16, 20, 25, 40, 63, 64, 100, 160, 250, 320, 400]);

const unique = (l: number[]) => [...new Set(l)].sort((a, b) => a - b);
const plain = (s: string | undefined) => (s && /^\s*\d+([.,]\d+)?\s*$/.test(s) ? Number(s.replace(',', '.')) : NaN);
const listed = (text: string, start: RegExp, ok: (x: number) => boolean) => unique([...text.matchAll(start)].flatMap((m) => m[1]!.split(/\s?[x×/]\s?|\s-\s/).map(Number)).filter(ok));

/** Sizes such as "DN 50", "DN=12", "DN: 15", "DN56/40", "DN 15 - 12 - 12". */
export const dnIn = (text: string): number[] => listed(text, /\bDN(?:\/OD)?\s?[:=]?\s?(\d+(?:(?:\s?[x×/]\s?|\s-\s)\d+)*)(?![.,]?\d)/gi, (x) => x >= 6 && x <= 2500);
export const pnIn = (text: string): number[] => listed(text, /\bPN\s?[:=]?\s?(\d+(?:\s?\/\s?\d+)*)(?![.,]?\d)/gi, (x) => PRESSURES.has(x));

/** Values of record 700 by field number, e.g. "08". */
function main(s: Source, packed: string): Map<string, string> {
  const g = (JSON.parse(packed) as [string, number[], string[][]][]).find(([record]) => record === '700');
  return new Map(g?.[1].map((f, i) => [s.dataFields[f]!.code.split('-F')[1] ?? '', g[2][0]?.[i] ?? '']));
}

/** Adds what is missing. `packedOf` gives the technical data of a product, which may be compressed. */
export function complete(db: ProductDb, packedOf: (s: Source, p: DbProduct) => string): ProductDb {
  const drawn = new Map<string, number[]>();
  for (const p of db.products) {
    const s = db.sources[p.src]!;
    if (p.part === 2 && !p.kinds.length && isRelief(p.name)) p.kinds = ['relief'];
    const place = PLACES[`${p.part}/${p.source.edition}`];
    const set = (key: 'dn' | 'pn', value: number, field: string) => { const x: ProductProp = { value, field }; p.props[key] ??= x; };
    if (place && !p.props.dn) {
      const v = main(s, packedOf(s, p));
      const [dn, pn] = [plain(v.get(place.dn)), plain(v.get(place.pn ?? ''))];
      if (dn >= 6 && dn <= 2500 && !(place.without && v.get(place.without))) set('dn', dn, `700-F${place.dn}`);
      if (PRESSURES.has(pn)) set('pn', pn, `700-F${place.pn}`);
    }
    const more: NonNullable<DbProduct['more']> = {};
    for (const [key, read] of [['dn', dnIn], ['pn', pnIn]] as const) {
      if (p.props[key]) continue;
      const l = read(p.name);
      if (l.length === 1) set(key, l[0]!, '');
      else if (l.length) more[key] = l;
    }
    if (!p.props.dn && !more.dn && DRAWN.has(p.part) && p.geometry) {
      const k = `${p.src} ${p.geometry}`;
      let l = drawn.get(k);
      if (!l) drawn.set(k, l = unique(portSizes(s.geometry, p.geometry).filter((x) => SERIES.has(x))));
      if (l.length) { more.dn = l; more.drawn = true; }
    }
    if (more.dn || more.pn) p.more = more; else delete p.more;
  }
  return db;
}

/** All sizes or pressures a product can be found by. */
export const valuesOf = (p: Pick<DbProduct, 'props' | 'more'>, key: 'dn' | 'pn'): number[] => (p.props[key] ? [p.props[key]!.value] : p.more?.[key] ?? []);
