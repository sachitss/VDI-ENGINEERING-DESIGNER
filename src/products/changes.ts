import type { ProductSnapshot, Project, PropKey } from '../core/model';
import type { DbProduct, ProductDb } from './types';

export interface Change { prop: PropKey | 'name' | 'status'; from: string; to: string }
export interface AffectedComponent { comp: string; product: ProductSnapshot; state: 'changed' | 'missing'; changes: Change[]; replacement?: DbProduct; dataDate: string }

/** The kit writes a maker as its first catalogue does, so capitals differ between databases. */
export const sameMaker = (a: string, b: string): boolean => a.toLowerCase() === b.toLowerCase();

function compare(a: ProductSnapshot, b: DbProduct): Change[] {
  const out: Change[] = [];
  if (a.name !== b.name) out.push({ prop: 'name', from: a.name, to: b.name });
  if (a.source.status !== b.source.status) out.push({ prop: 'status', from: a.source.status, to: b.source.status });
  for (const k of new Set([...Object.keys(a.props), ...Object.keys(b.props)]) as Set<PropKey>) {
    const [x, y] = [a.props[k]?.value, b.props[k]?.value];
    if (k === 'length' && x !== undefined && b.lengths.includes(x)) continue; // chosen by the engineer and still on offer
    // The same data can now yield a size that an earlier program version did not read.
    if (x === undefined && a.source.dataDate === b.source.dataDate && a.source.version === b.source.version) continue;
    if (x !== y) out.push({ prop: k, from: String(x ?? '–'), to: String(y ?? '–') });
  }
  return out;
}

/** Several settings of one product can share an article number; narrow by range, then by variant. */
function narrow(l: DbProduct[], p: ProductSnapshot): DbProduct[] {
  const series = l.filter((x) => x.series === p.series);
  const variant = series.filter((x) => x.source.variant === p.source.variant);
  return variant.length ? variant : series.length ? series : l;
}
const newest = (l: DbProduct[]) => l.reduce((a, b) => (b.source.version > a.source.version || (b.source.version === a.source.version && b.source.changedAt > a.source.changedAt) ? b : a));

/** Components whose stored product data differs from the opened database. The project is not changed. */
export function affectedComponents(project: Project, db: ProductDb | null): AffectedComponent[] {
  if (!db) return [];
  const out: AffectedComponent[] = [];
  const used: [string, ProductSnapshot | undefined][] = [...Object.entries(project.design.overrides).map(([id, o]) => [id, o.product] as [string, typeof o.product]), ...(project.design.free ?? []).map((x) => [x.id, x.product] as [string, ProductSnapshot])];
  for (const [comp, p] of used) {
    if (!p) continue;
    const range = db.products.filter((x) => sameMaker(x.manufacturer, p.manufacturer) && x.part === p.part);
    if (!range.length) continue; // another manufacturer's database says nothing about this product
    const same = range.filter((x) => x.key === p.key);
    if (!same.length) {
      const dataDate = range.map((x) => x.source.dataDate).sort().at(-1)!;
      if (dataDate > p.source.dataDate || db.sources.some((s) => s.file === p.source.database)) out.push({ comp, product: p, state: 'missing', changes: [], dataDate });
      continue;
    }
    // A joined catalogue can hold the product in other languages or editions; its own database comes first.
    const own = same.filter((x) => x.source.database === p.source.database);
    const q = newest(narrow(own.length ? own : same, p));
    if (q.source.dataDate < p.source.dataDate) continue; // an older database is not an update
    const changes = compare(p, q);
    if (changes.length) out.push({ comp, product: p, state: 'changed', changes, replacement: q, dataDate: q.source.dataDate });
  }
  return out;
}
