import { valuesOf } from './nominal';
import type { DbProduct } from './types';

/** Search of the insert window. Empty fields do not limit. DN and PN are exact. */
export interface Filter { text: string; article: string; dn: string; pn: string }
export const NO_FILTER: Filter = { text: '', article: '', dn: '', pn: '' };
type Item = Pick<DbProduct, 'articleNo' | 'props' | 'more' | 'haystack'>;

/** Article numbers are written with and without blanks, dots and dashes. */
const bare = (s: string) => s.toLowerCase().replace(/[^\p{L}\p{N}]/gu, '');

export function matches<T extends Item>(all: T[], f: Filter): T[] {
  const words = f.text.toLowerCase().split(/\s+/).filter(Boolean);
  const no = bare(f.article);
  const list = all.filter((p) => (!f.dn || valuesOf(p, 'dn').includes(Number(f.dn))) && (!f.pn || valuesOf(p, 'pn').includes(Number(f.pn))) && (!no || bare(p.articleNo).includes(no)) && words.every((w) => p.haystack.includes(w)));
  if (!no) return list;
  // The number itself comes first, then numbers that begin with the text.
  const rank = (p: T) => { const a = bare(p.articleNo); return a === no ? 0 : a.startsWith(no) ? 1 : 2; };
  return list.map((p) => ({ p, r: rank(p) })).sort((a, b) => a.r - b.r).map((x) => x.p);
}

/** Sizes that still lead to products with the other fields as they are. The chosen size stays in the list. */
export function sizes(all: Item[], f: Filter, key: 'dn' | 'pn'): { values: [number, number][]; without: number } {
  const count = new Map<number, number>(f[key] ? [[Number(f[key]), 0]] : []);
  let without = 0;
  for (const p of matches(all, { ...f, [key]: '' })) { const l = valuesOf(p, key); if (!l.length) without++; for (const v of l) count.set(v, (count.get(v) ?? 0) + 1); }
  return { values: [...count].sort((a, b) => a[0] - b[0]), without };
}
