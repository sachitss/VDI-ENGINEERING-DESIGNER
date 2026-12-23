import { describe, expect, it } from 'vitest';
import { matches, NO_FILTER, sizes } from '../src/products/filter';
import type { DbProduct } from '../src/products/types';

const p = (articleNo: string, dn?: number, pn?: number) => ({ articleNo, haystack: `ventil ${articleNo}`.toLowerCase(), props: { ...(dn && { dn: { value: dn } }), ...(pn && { pn: { value: pn } }) } }) as unknown as DbProduct;
const all = [p('XV2075-15', 15, 16), p('V2075-150', 15, 10), p('V2075.15', 15, 16), p('S55 200', 20), p('', 20, 16)];
const nos = (l: DbProduct[]) => l.map((x) => x.articleNo);
describe('search of the insert window', () => {
  it('finds article numbers in any spelling, the exact one first', () => {
    expect(nos(matches(all, { ...NO_FILTER, article: 'v2075 15' }))).toEqual(['V2075.15', 'V2075-150', 'XV2075-15']);
    expect(nos(matches(all, { ...NO_FILTER, article: 's55-200' }))).toEqual(['S55 200']);
  });
  it('combines DN, PN and text', () => {
    expect(nos(matches(all, { ...NO_FILTER, dn: '15', pn: '16' }))).toEqual(['XV2075-15', 'V2075.15']);
    expect(matches(all, { ...NO_FILTER, dn: '20', text: 'ventil s55' })).toHaveLength(1);
  });
  it('offers only sizes that lead somewhere and counts products without the value', () => {
    expect(sizes(all, { ...NO_FILTER, dn: '20' }, 'pn')).toEqual({ values: [[16, 1]], without: 1 });
    expect(sizes(all, { ...NO_FILTER, dn: '20', pn: '10' }, 'pn').values).toEqual([[10, 0], [16, 1]]);
  });
});
