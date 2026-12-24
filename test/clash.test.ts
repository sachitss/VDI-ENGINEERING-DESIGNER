import { describe, expect, it } from 'vitest';
import { makeGroup, setClear } from '../src/core/arrange';
import { solve } from '../src/core/engine';
import { NO_CLEAR, shownSpaces, spaces, switchSpaces, type SpaceKind } from '../src/core/space';
import type { ClashRules, Design, FreeProduct, ProductSnapshot } from '../src/core/model';
import { newProject } from '../src/core/template';
import { issueText } from '../src/i18n';
import { fixOf } from '../src/core/fixes';
import { beyond, partBoxes } from '../src/core/parts';
import type { Solid } from '../src/core/model';
import { sampleHouse } from './house';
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
  it('keeps the purpose of an own space, and an own space stays apart from the one of the manufacturer', () => {
    const d = setClear(make([item('a', 3, 2, 0, 0, service), item('b', 3, 2.75)]), ['a'], { ...NO_CLEAR, front: 700, use: 'maintenance' });
    const s = solve(d);
    expect(spaces(d, s.net, s.geo).map((x) => [x.kind, !!x.own])).toEqual([['service', false], ['maintenance', true]]);
    expect(s.issues.filter((i) => i.code === 'space').map((i) => issueText(s, i, 'en').title).join()).toMatch(/maintenance space|service space/);
  });
  it('holds one own space for each purpose, on products and on plant components', () => {
    const at = (d: Design) => { const s = solve(d); return spaces(d, s.net, s.geo).filter((x) => x.own).map((x) => `${x.owner} ${x.kind}`); };
    let d = make([item('a', 3, 2)]);
    for (const use of ['service', 'assembly', 'maintenance'] as const) d = setClear(d, ['a', 'gen'], { ...NO_CLEAR, front: 700, use });
    expect(at(d)).toEqual(['a service', 'a assembly', 'a maintenance', 'gen service', 'gen assembly', 'gen maintenance']);
    d = setClear(d, ['a', 'gen'], { ...NO_CLEAR, front: 900, use: 'service' });
    expect(d.free![0]!.clears).toHaveLength(2);
    d = setClear(setClear(d, ['a', 'gen'], undefined, 'assembly'), ['a'], undefined, 'service');
    expect(at(d)).toEqual(['a maintenance', 'gen maintenance', 'gen service']);
    d = setClear(setClear(d, ['a', 'gen'], undefined, 'maintenance'), ['gen'], undefined, 'service');
    expect([at(d), d.overrides.gen?.clear, d.free![0]!.clears]).toEqual([[], undefined, undefined]);
  });
  it('takes the walls of the plant room only for what stands in it', () => {
    const house = sampleHouse();
    const room = (x: number, z: number) => { const s = solve({ ...house, free: [{ ...item('a', x, 1, z), clear: { ...NO_CLEAR, front: 9000 } }] }); return s.clashes.some((c) => c.a === 'a' && c.b === 'room'); };
    expect([room(1, 0), room(1, 5), room(-4, 0)]).toEqual([true, false, false]);
  });
  it('shows the kinds one by one', () => {
    const every: SpaceKind[] = ['service', 'assembly', 'maintenance', 'door', 'window'];
    const at = (kind: SpaceKind, owner: string, z = 0) => ({ owner, kind, min: [0, 0, z] as [number, number, number], max: [1, 1, z + 1] as [number, number, number] });
    const all = [at('service', 'a'), at('assembly', 'a'), at('service', 'b', 3), at('door', 'd')];
    const only = switchSpaces({ spaces: false, hideSpaces: [] }, ['service'], every);
    expect(shownSpaces(all, only).map((s) => s.owner)).toEqual(['a', 'b']);
    const two = switchSpaces(only, ['door', 'window'], every);
    expect(shownSpaces(all, two).map((s) => s.kind)).toEqual(['service', 'service', 'door']);
    expect(switchSpaces(switchSpaces(two, ['door', 'window'], every), ['service'], every)).toEqual({ spaces: false, hideSpaces: [] });
    expect(shownSpaces(all, { ...two, owners: ['b'] })).toHaveLength(1);
    expect(shownSpaces(all, { ...two, owners: [] })).toHaveLength(3);
    expect(shownSpaces(all, { ...two, level: [0, 2.5] }).map((s) => s.owner)).toEqual(['a', 'd']);
    expect(shownSpaces(all, { spaces: false, hideSpaces: [] })).toEqual([]);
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

describe('drawn parts of a product', () => {
  const quad = (o: [number, number, number], p: number[]): Solid => ({ t: 'QUAD', o, x: [1, 0, 0], y: [0, 1, 0], p }) as Solid;
  /** The envelope is 1.0 m long, the only drawn block fills its right end, or stands outside. */
  const drawn = (id: string, x: number, block: Solid, omitted: Record<string, number> = {}): FreeProduct => {
    const f = item(id, x, 3);
    f.product.shape = { geometry: 'g', ports: [], box: f.box, fine: { solids: [block], omitted, formulas: 0, untrimmed: 0 } };
    return { ...f, basis: 'catalogue' };
  };
  const right = quad([300, -200, 0], [200, 200, 500]);
  const other = { ...item('b', 1.2, 3), basis: 'dimensions' as const };
  it('knows an overlap of envelopes from a real clash', () => {
    const s = solve(make([drawn('a', 2, right), other]));
    expect(s.clashes.filter((c) => c.a === 'a' || c.b === 'a').map((c) => [c.kind, c.hull, Math.round(c.distance * 1000)])).toEqual([['clearance', true, 600]]);
    expect(s.issues.find((i) => i.code === 'envelopes')?.severity).toBe('warning');
    // Without a complete drawing the envelope counts.
    expect(found(make([drawn('a', 2, right, { RURR: 1 }), other]))[0]![0]).toBe('hard');
    expect(found(make([drawn('a', 2, quad([-500, -200, 0], [900, 200, 500])), other]))[0]![0]).toBe('hard');
  });
  it('finds what stands outside the stated envelope', () => {
    const d = make([drawn('a', 3, quad([-1100, -200, 0], [1000, 200, 500])), { ...item('b', 1.6, 3), basis: 'dimensions' as const }]);
    expect(found(d)[0]![0]).toBe('hard');
    expect(solve(d).issues.filter((i) => i.code === 'envelopeShort').map((i) => i.args.mm)).toEqual([600]);
    expect(beyond(partBoxes(d.free![0]!.product.shape)!, d.free![0]!.box)).toBe(600);
  });
  it('offers a remedy, and only the user starts it', () => {
    const d = make([item('a', 2, 3), item('b', 2.5, 3)], {}, { room: { ...base.room, length: 5 } });
    const s = solve(d);
    const long = s.issues.find((i) => i.code === 'tooLong')!;
    const wide = solve(fixOf(s, long)!.run()!);
    expect(wide.issues.some((i) => i.code === 'tooLong')).toBe(false);
    expect(d.room.length).toBe(5);
    const w = solve({ ...d, room: wide.design.room });
    const clash = w.issues.find((i) => i.code === 'clash')!;
    const next = solve(fixOf(w, clash)!.run()!);
    expect(next.issues.some((i) => i.code === 'clash')).toBe(false);
    expect(fixOf(s, s.issues.find((i) => i.code === 'missingConsumerDp')!)).toBeNull();
  });
});
