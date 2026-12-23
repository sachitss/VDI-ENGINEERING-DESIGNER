import { describe, expect, it } from 'vitest';
import { makeGroup, setClear } from '../src/core/arrange';
import { solve } from '../src/core/engine';
import { NO_CLEAR, spaces } from '../src/core/space';
import type { ClashRules, Design, FreeProduct, ProductSnapshot } from '../src/core/model';
import { newProject } from '../src/core/template';
import { issueText } from '../src/i18n';
import { roomOf, sum } from '../src/products/bodies';

const product = (rooms?: NonNullable<ProductSnapshot['shape']>['rooms']) => ({ name: 'P', series: '', manufacturer: 'M', articleNo: '', part: 23, props: {}, source: { file: '', edition: '', dataDate: '', database: '', productId: 1, variant: '', status: '', qa: '' }, ...(rooms && { shape: { geometry: '1', ports: [], rooms } }) }) as unknown as ProductSnapshot;
/** 1.0 × 0.2 × 0.5 m, front at −y in its own coordinates. */
const item = (id: string, x: number, y: number, z = 0, turns: FreeProduct['turns'] = 0, rooms?: Parameters<typeof product>[0]): FreeProduct => ({ id, product: product(rooms), x, y, z, turns, box: { min: [-500, -200, 0], max: [500, 0, 500] }, basis: 'catalogue' });
const base = newProject('T', 'de').design;
const make = (free: FreeProduct[], clash: Partial<ClashRules> = {}, more: Partial<Design> = {}): Design => ({ ...base, free, rules: { ...base.rules, clash }, ...more });
const found = (d: Design) => solve(d).clashes.filter((c) => [c.a, c.b].some((x) => x === 'a')).map((c) => [c.kind, Math.round(c.distance * 1000)]);

describe('clash test settings', () => {
  const overlap = [item('a', 2, 3), item('b', 2.99, 3)];
  const close = [item('a', 2, 3), item('b', 3.03, 3)];
  it('tells hard from soft and can switch each off', () => {
    expect(found(make(overlap))).toEqual([['hard', -10]]);
    expect(found(make(close))).toEqual([['clearance', 30]]);
    expect(found(make(overlap, { hard: false, soft: false }))).toEqual([]);
    expect(found(make(close, { soft: false }))).toEqual([]);
  });
  it('accepts contact within the tolerance, but still reports the missing distance', () => {
    expect(found(make(overlap, { toleranceMm: 15 }))).toEqual([['clearance', -10]]);
    expect(found(make(overlap, { toleranceMm: 15, soft: false }))).toEqual([]);
  });
  it('tests with its own distance without moving the plant', () => {
    expect(found(make(close, { distanceMm: 20 }))).toEqual([]);
    expect(solve(make(close, { distanceMm: 300 })).geo.extent).toEqual(solve(make(close)).geo.extent);
  });
  it('uses the settings of a pair', () => {
    expect(found(make(close, { pairs: { 'free-free': { mm: 20 } } }))).toEqual([]);
    expect(found(make(close, { pairs: { 'free-free': { mm: 100 } } }))).toEqual([['clearance', 30]]);
    expect(found(make(overlap, { pairs: { 'free-free': { off: true } } }))).toEqual([]);
  });
  it('leaves out bundles only when asked to', () => {
    const d = makeGroup(make(overlap), ['a', 'b'], 'bundle', 'B')!;
    expect(found(d)).toHaveLength(1);
    expect(found({ ...d, rules: { ...d.rules, clash: { skipBundles: true } } })).toEqual([]);
  });
});

describe('clear space', () => {
  it('reads boxes and sums from the raw record, never formulas', () => {
    expect([sum('1140+430-200'), sum('-5.5'), sum('BL/2'), sum('')]).toEqual([1370, -5.5, null, null]);
    expect(roomOf('970.12;1;G;QUAD;-280;-724;0;1;0;0;0;1;0;560;724;1052;;;;;;;;1;')).toEqual({ min: [-280, -724, 0], max: [280, 0, 1052] });
    expect(roomOf('970.11;1;G;QUAD;283;-605;0;0;1;0;-1;0;0;605;566;1140+430-200;;;;;;;;5;')).toEqual({ min: [-283, -605, 0], max: [283, 0, 1370] });
    expect(roomOf('970.12;1;G;QUAD;-BL/2;0;0;1;0;0;0;1;0;BL;700;1000;')).toBeNull();
    expect(roomOf('970.12;1;G;ZYLI;0;0;0;1;0;0;0;1;0;100;50;')).toBeNull();
  });
  const service = [{ kind: 'service' as const, min: [-500, -900, 0] as [number, number, number], max: [500, -200, 500] as [number, number, number] }];
  it('lies in front of the product, also when it is turned', () => {
    const at = (d: Design) => { const s = solve(d); return spaces(d, s.net, s.geo).map((x) => [...x.min, ...x.max].map((v) => Math.round(v * 100) / 100)); };
    expect(at(make([item('a', 3, 2, 0, 0, service)]))).toEqual([[2.5, 2.1, 0, 3.5, 2.8, 0.5]]);
    expect(at(make([item('a', 3, 2, 0, 2, service)]))).toEqual([[2.5, 1.2, 0, 3.5, 1.9, 0.5]]);
    // Turned once the back points to +x, so the front points to −x.
    expect(at(make([item('a', 3, 2, 0, 1, service)]))).toEqual([[2.2, 1.5, 0, 2.9, 2.5, 0.5]]);
    expect(at(setClear(make([item('a', 3, 2, 0, 1)]), ['a'], { ...NO_CLEAR, front: 700 }))).toEqual([[2.2, 1.5, 0, 3.1, 2.5, 0.5]]);
  });
  it('reports what stands inside and where the room is too small', () => {
    const d = make([item('a', 3, 2, 0, 0, service), item('b', 3, 2.7)]);
    const s = solve(d);
    expect(s.clashes.filter((c) => c.kind === 'space').map((c) => [c.a, c.b, Math.round(c.distance * 1000)])).toEqual([['b', 'a', -200]]);
    expect(s.issues.filter((i) => i.code === 'space').map((i) => issueText(s, i, 'de').title)).toEqual(['P ragt 200 mm in den Bedienraum von P']);
    expect(found(make([item('a', 3, 3.5, 0, 0, service)]))).toEqual([['space', -300]]);
    expect(found(make([item('a', 3, 3.5, 0, 0, service)], { space: false }))).toEqual([]);
  });
});
