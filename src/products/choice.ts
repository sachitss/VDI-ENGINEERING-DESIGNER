import type { DbProduct } from './types';

/** What the user narrowed the database to: manufacturer, catalogue file, VDI 3805 part. '' and 0 mean all. */
export interface Choice { maker: string; file: string; part: number }
export const ALL: Choice = { maker: '', file: '', part: 0 };

type Item = Pick<DbProduct, 'manufacturer' | 'part' | 'source'>;
const fits = (p: Item, c: Choice) => (!c.maker || p.manufacturer === c.maker) && (!c.file || p.source.file === c.file) && (!c.part || p.part === c.part);
export const chosen = <T extends Item>(all: T[], c: Choice): T[] => all.filter((p) => fits(p, c));

export interface Options { makers: [string, number][]; files: [string, number][]; parts: [number, number][]; count: number }

/** Values that still lead to products, each with its number of variants. A field is narrowed by the other
 *  fields, except that a chosen catalogue does not hide other manufacturers. */
export function optionsFor(all: Item[], c: Choice): Options {
  const makers = new Map<string, number>(), files = new Map<string, number>(), parts = new Map<number, number>();
  const add = <K>(m: Map<K, number>, k: K) => m.set(k, (m.get(k) ?? 0) + 1);
  let count = 0;
  for (const p of all) {
    if (fits(p, { ...c, maker: '', file: '' })) add(makers, p.manufacturer);
    if (fits(p, { ...c, file: '' })) add(files, p.source.file);
    if (fits(p, { ...c, part: 0 })) add(parts, p.part);
    if (fits(p, c)) count++;
  }
  const byName = (a: [string, number], b: [string, number]) => a[0].localeCompare(b[0]);
  return { makers: [...makers].sort(byName), files: [...files].sort(byName), parts: [...parts].sort((a, b) => a[0] - b[0]), count };
}

/** Changes one or more fields. Fields that no longer lead to a product fall back to all, the catalogue first;
 *  a catalogue of one manufacturer also sets that manufacturer. */
export function choose(all: Item[], old: Choice, change: Partial<Choice>): Choice {
  const c = { ...old, ...change };
  const some = () => all.some((p) => fits(p, c));
  for (const k of ['file', 'part', 'maker'] as const) if (!(k in change) && !some()) Object.assign(c, { [k]: ALL[k] });
  if (change.file) {
    const own = new Set(all.filter((p) => p.source.file === change.file).map((p) => p.manufacturer));
    if (own.size === 1) c.maker = [...own][0]!;
  }
  return c;
}
