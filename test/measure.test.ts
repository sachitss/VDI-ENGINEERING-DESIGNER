import { describe, expect, it } from 'vitest';
import { boxes, removeAll } from '../src/core/arrange';
import { solve } from '../src/core/engine';
import { addDimension, between, dimensionOf, layAt, removeDimensions, withRoom } from '../src/core/measure';
import type { Design, FreeProduct } from '../src/core/model';
import { newProject } from '../src/core/template';

const item = (id: string, x: number, y: number, z = 0): FreeProduct => ({ id, product: { name: id, props: {}, source: { status: '', qa: '' } } as unknown as FreeProduct['product'], x, y, z, turns: 0, box: { min: [-200, -100, 0], max: [200, 100, 300] }, basis: 'catalogue' });
const base = newProject('T', 'de').design;
const d: Design = { ...base, free: [item('a', 1, 1), item('b', 2, 1), item('c', 4, 2)] };
const geo = solve(d).geo;
const box = (e: Design, id: string) => withRoom(e, boxes(e, geo)).get(id)!;

describe('distances', () => {
  it('measures clear and between centres', () => {
    const m = between(box(d, 'a'), box(d, 'b'), 'clear');
    expect(m.lines.map((l) => [l.axis, +l.value.toFixed(4)])).toEqual([[0, 0.6]]);
    expect(between(box(d, 'a'), box(d, 'b'), 'centre').direct.value).toBeCloseTo(1);
    const n = between(box(d, 'a'), box(d, 'c'), 'clear');
    expect(n.lines.map((l) => [l.axis, +l.value.toFixed(4)])).toEqual([[0, 2.6], [1, 0.8]]);
    expect(n.direct.value).toBeCloseTo(Math.hypot(2.6, 0.8));
    expect(between(box(d, 'a'), box(d, 'a'), 'clear').direct.value).toBe(0);
  });
  it('measures to walls and the floor', () => {
    expect(between(box(d, 'a'), box(d, 'room:left'), 'clear').direct.value).toBeCloseTo(0.8);
    expect(between(box(d, 'a'), box(d, 'room:floor'), 'clear').direct.value).toBe(0);
  });
  it('keeps dimensions that follow their objects and go with them', () => {
    const e = addDimension(d, { a: 'a', b: 'b', mode: 'clear' });
    const moved = { ...e, free: e.free!.map((x) => (x.id === 'b' ? { ...x, x: 3 } : x)) };
    expect(dimensionOf(moved.dimensions![0]!, boxes(moved, geo))!.direct.value).toBeCloseTo(1.6);
    expect(removeAll(e, ['b']).dimensions).toEqual([]);
    expect(removeDimensions(e).dimensions).toBeUndefined();
  });
});
describe('placing at a fixed distance', () => {
  const xs = (e: Design) => e.free!.map((x) => x.x);
  it('builds a row from the first object', () => {
    expect(xs(layAt(d, geo, [['a'], ['b'], ['c']], 0, 1, 0.15, 'clear'))).toEqual([1, 1.55, 2.1]);
    expect(xs(layAt(d, geo, [['a'], ['b'], ['c']], 0, 1, 0.8, 'centre'))).toEqual([1, 1.8, 2.6]);
    expect(xs(layAt(d, geo, [['c'], ['a'], ['b']], 0, -1, 0.1, 'clear'))).toEqual([3.5, 3, 4]);
  });
  it('starts at a wall', () => {
    expect(xs(layAt(d, geo, [['room:left'], ['a']], 0, 1, 0.5, 'clear'))[0]).toBe(0.7);
    expect(layAt(d, geo, [['room:ceiling'], ['a']], 2, -1, 0.1, 'clear').free![0]!.z).toBeCloseTo(base.room.height - 0.4);
  });
});
