import { describe, expect, it } from 'vitest';
import { align, boxes, circleArray, clickSelects, copies, dissolve, distribute, gridArray, groupsOf, intoRoom, makeGroup, membersOf, mirror, moveBy, removeAll, snapBox, toggle, turn, unitsOf, withBundles, withoutLost, type Box } from '../src/core/arrange';
import { solve } from '../src/core/engine';
import { hullOf } from '../src/core/solid';
import { degrees, freeBox, heading } from '../src/core/geometry';
import type { Design, FreeProduct, ProductSnapshot } from '../src/core/model';
import { newProject } from '../src/core/template';
import { exportIfc } from '../src/io/ifc';

const product = { name: 'P', series: '', manufacturer: 'M', articleNo: '', part: 6, props: {}, source: { file: 'f', edition: '', dataDate: '', database: '', productId: 1, variant: '1', status: '', qa: '' } } as unknown as ProductSnapshot;
/** 1.0 × 0.2 × 0.5 m */
const item = (id: string, x: number, y = 2, z = 0, turns: FreeProduct['turns'] = 0): FreeProduct => ({ id, product, x, y, z, turns, box: { min: [0, 0, 0], max: [1000, 200, 500] }, basis: 'catalogue' });
const project = newProject('T', 'de');
const base: Design = { ...project.design, free: [item('a', 1), item('b', 3, 1, 1), item('c', 6, 3)] };
const at = (d: Design, id: string) => { const x = d.free!.find((f) => f.id === id)!; return [x.x, x.y, x.z, x.turns]; };
const room = { ...base.room, length: 8, width: 5, height: 3 };

describe('position', () => {
  it('moves and turns a selection as a whole without changing the original', () => {
    expect(at(moveBy(base, ['a', 'b'], [0.1, -0.2, 0.3]), 'b')).toEqual([3.1, 0.8, 1.3, 0]);
    expect(at(base, 'b')).toEqual([3, 1, 1, 0]);
    let d = base;
    for (let i = 0; i < 4; i++) d = turn(d, ['a', 'b']);
    // Footprints of odd size may shift the centre by less than the rounding of 1 mm per turn.
    expect(at(d, 'a').map((v) => Math.round(v * 100) / 100)).toEqual([1, 2, 0, 0]);
  });
  it('aligns edges and centres with the reference', () => {
    const ref = freeBox(base.free![0]!);
    const d = align(base, [['b'], ['c']], ref, 1, 'min');
    expect([at(d, 'b')[1], at(d, 'c')[1]]).toEqual([2, 2]);
    expect(at(align(base, [['b']], ref, 2, 'max'), 'b')[2]).toBe(0);
  });
  it('spreads with equal gaps and keeps the outer ones', () => {
    const d = distribute(base, [['c'], ['a'], ['b']], 0);
    expect(['a', 'b', 'c'].map((x) => at(d, x)[0])).toEqual([1, 3.5, 6]);
    expect(distribute(base, [['a'], ['b']], 0)).toBe(base);
  });
});

describe('copies', () => {
  it('makes rows, columns and layers', () => {
    const { design, added } = copies(base, ['a'], gridArray([3, 1, 2], [1.5, 0, 0.6]));
    expect(added).toHaveLength(5);
    expect(new Set(design.free!.map((x) => x.id)).size).toBe(8);
    expect(at(design, added[4]!)).toEqual([4, 2, 0.6, 0]);
  });
  it('arranges in a circle and turns along only at right angles', () => {
    const q = copies(base, ['a'], circleArray(base, ['a'], 4, [2, 2], 90));
    expect(q.added.map((x) => at(q.design, x))).toEqual([[2, 1, 0, 1], [3, 2, 0, 2], [2, 3, 0, 3]]);
    const s = copies(base, ['a'], circleArray(base, ['a'], 3, [2, 2], 60));
    expect(at(s.design, s.added[0]!)).toEqual([1.5, 1.134, 0, 0]);
  });
  it('mirrors place and direction', () => {
    expect(at(mirror(base, ['a'], 0, 4), 'a')).toEqual([7, 2, 0, 0]);
    expect(at(mirror(base, ['a'], 1, 2.5), 'a')).toEqual([1, 3, 0, 2]);
    expect(at(mirror({ ...base, free: [item('a', 1, 2, 0, 1)] }, ['a'], 0, 4), 'a')).toEqual([7, 2, 0, 3]);
  });
});

describe('groups', () => {
  const d1 = makeGroup(base, ['a', 'b'], 'group', 'G')!;
  const d2 = makeGroup(d1, ['a', 'b', 'c'], 'group', 'H')!;
  it('nests groups and opens them level by level', () => {
    expect(groupsOf(d2, 'a').map((g) => g.name)).toEqual(['H', 'G']);
    expect(clickSelects(d2, 'a', [])).toEqual(['a', 'b', 'c']);
    expect(clickSelects(d2, 'a', ['a', 'b', 'c'])).toEqual(['a', 'b']);
    expect(clickSelects(d2, 'a', ['b', 'a'])).toEqual(['a']);
    expect(toggle(d2, 'b', ['a'])).toEqual(['a', 'b']);
    expect(toggle(d1, 'b', ['c'])).toEqual(['c', 'a', 'b']);
    expect(unitsOf(d1, ['a', 'c', 'b']).map((u) => u.ids)).toEqual([['a', 'b'], ['c']]);
  });
  it('makes a subgroup inside a group and dissolves one level', () => {
    const d = makeGroup(makeGroup(base, ['a', 'b', 'c'], 'group', 'H')!, ['a', 'b'], 'group', 'S')!;
    expect(groupsOf(d, 'a').map((g) => g.name)).toEqual(['H', 'S']);
    const h = d.groups!.find((g) => g.name === 'H')!;
    expect(groupsOf(dissolve(d, h.id), 'a').map((g) => g.name)).toEqual(['S']);
    expect(groupsOf(dissolve(d, h.id), 'c')).toEqual([]);
    expect(makeGroup(base, ['a'], 'group', 'X')).toBeNull();
  });
  it('keeps a bundle together', () => {
    const b = makeGroup(base, ['a', 'b'], 'bundle', 'B')!;
    expect(clickSelects(b, 'a', ['a', 'b'])).toEqual(['a', 'b']);
    expect(withBundles(b, ['a']).sort()).toEqual(['a', 'b']);
    expect(makeGroup(b, ['a'], 'group', 'X')).toBeNull();
  });
  it('copies the structure and drops empty groups', () => {
    const c = copies(d2, ['a', 'b', 'c'], gridArray([2, 1, 1], [0, 0, 0]));
    expect(c.design.groups).toHaveLength(4);
    expect(groupsOf(c.design, c.added[0]!)).toHaveLength(2);
    expect(groupsOf(c.design, c.added[0]!)[0]!.id).not.toBe(groupsOf(d2, 'a')[0]!.id);
    expect(removeAll(d2, ['a', 'b']).groups!.map((g) => g.name)).toEqual(['H']);
    expect(removeAll(d2, ['a', 'b', 'c']).groups).toBeUndefined();
  });
  it('groups plant components for selection, but not as a bundle', () => {
    const g = makeGroup(base, ['gen', 'a'], 'group', 'P')!;
    expect(clickSelects(g, 'gen', []).sort()).toEqual(['a', 'gen']);
    expect(makeGroup(base, ['gen', 'a'], 'bundle', 'P')).toBeNull();
    expect(at(moveBy(g, ['a', 'gen'], [1, 0, 0]), 'a')[0]).toBe(2);
    const outer = makeGroup(g, ['gen', 'a', 'b'], 'group', 'O')!;
    expect(groupsOf(dissolve(outer, outer.groups!.find((x) => x.name === 'P')!.id), 'gen').map((x) => x.name)).toEqual(['O']);
    expect(membersOf(withoutLost(g, (id) => id !== 'gen'), g.groups![0]!.id)).toEqual(['a']);
    expect(exportIfc(solve(g), project, 'de')).toContain("'P'");
  });
  it('exports groups and assemblies, each element with one container', () => {
    const design = makeGroup(makeGroup(base, ['a', 'b'], 'bundle', 'B')!, ['a', 'b', 'c'], 'group', 'H')!;
    const ifc = exportIfc(solve(design), project, 'de');
    expect(ifc.match(/=IFCGROUP\(/g)).toHaveLength(1);
    expect(ifc.match(/=IFCELEMENTASSEMBLY\(/g)).toHaveLength(1);
    const id = (tag: string) => new RegExp(`(#\\d+)=[^\\n]*'${tag}'`).exec(ifc)![1]!;
    const contained = /=IFCRELCONTAINEDINSPATIALSTRUCTURE\([^\n]*/.exec(ifc)![0].match(/#\d+/g)!;
    expect(contained).toContain(id('c'));
    expect(contained).not.toContain(id('a'));
    expect(contained.length).toBe(new Set(contained).size);
  });
});

describe('snapping', () => {
  const on = { objects: true, walls: true, grid: 0 };
  const box = (x: number, y: number): Box => ({ min: [x, y, 0], max: [x + 1, y + 0.2, 0.5] });
  it('takes the nearest edge or centre, then walls, then the grid', () => {
    const s = snapBox(box(2.03, 0.04), [0, 1], [box(1, 1)], room, on, 0.05);
    expect(s.by.map((v) => Math.round(v * 1000))).toEqual([-30, -40, 0]);
    expect(s.guides).toHaveLength(2);
    expect(snapBox(box(4.03, 2), [0], [box(1, 1)], room, { ...on, grid: 0.1 }, 0.05).by[0]).toBeCloseTo(-0.03);
    expect(snapBox(box(2.03, 0.04), [0, 1], [box(1, 1)], room, { objects: false, walls: false, grid: 0 }, 0.05).by).toEqual([0, 0, 0]);
  });
  it('keeps boxes in the room and knows the plant components', () => {
    expect(intoRoom(box(7.5, -0.1), room).map((v) => Math.round(v * 1000))).toEqual([-500, 100, 0]);
    expect(boxes(base, solve(base).geo).has('gen')).toBe(true);
  });
});

describe('free angles', () => {
  const make = (free: FreeProduct[]): Design => ({ ...project.design, free });
  const near = (a: number[], b: number[]) => a.forEach((v, i) => expect(v).toBeCloseTo(b[i]!, 2));
  it('turns by any angle to both sides and back again', () => {
    const d = make([item('a', 3), item('b', 5)]);
    const cw = turn(d, ['a'], 30);
    expect([cw.free![0]!.x, cw.free![0]!.y, cw.free![0]!.turns, cw.free![0]!.angle]).toEqual([3, 2, 0, 30]);
    expect(degrees(turn(d, ['a'], -30).free![0]!)).toBe(330);
    expect(degrees(turn(cw, ['a'], 75).free![0]!)).toBe(105);
    const back = turn(cw, ['a'], -30).free![0]!;
    expect([back.turns, back.angle]).toEqual([0, undefined]);
    // Two products turn around the middle between them.
    const both = turn(d, ['a', 'b'], 45).free!;
    near([both[0]!.x, both[0]!.y, both[1]!.x, both[1]!.y], [4 - Math.SQRT1_2, 2 - Math.SQRT1_2, 4 + Math.SQRT1_2, 2 + Math.SQRT1_2]);
    for (const v of [0, 45, 46, 90, 134.5, 135, 180, 225, 315, 316, 359.9]) expect(degrees(heading(v))).toBeCloseTo(v, 6);
    for (const v of [-720, -400, 10, 45, 100]) expect(Math.abs(heading(v).angle ?? 0)).toBeLessThanOrEqual(45);
  });
  it('mirrors the direction', () => {
    const d = turn(make([item('a', 3)]), ['a'], 30);
    expect(degrees(mirror(d, ['a'], 0, 4).free![0]!)).toBe(330);
    expect(degrees(mirror(d, ['a'], 1, 4).free![0]!)).toBe(150);
  });
  it('tests the real body, not the box around it', () => {
    // 1.0 × 0.2 m at 45°: the corner of its box is empty.
    const a = turn(make([item('a', 3, 3)]), ['a'], 45).free![0]!;
    const small = (x: number, y: number): FreeProduct => ({ ...item('c', x, y), box: { min: [0, 0, 0], max: [100, 100, 500] } });
    const hard = (x: number, y: number) => solve(make([a, small(x, y)])).clashes.some((c) => c.kind === 'hard' && [c.a, c.b].includes('c') && [c.a, c.b].includes('a'));
    expect([hard(3.3, 2.7), hard(3.3, 3.3), hard(2.7, 2.7), hard(2.7, 3.3)]).toEqual([false, true, true, false]);
    const s = solve(make([a]));
    expect(hullOf(s.geo.free[0]!.shape)[1][0]).toBeCloseTo(3 + 0.6 * Math.SQRT1_2, 3);
  });
  it('writes the real direction to IFC', () => {
    const p = newProject('T', 'de');
    p.design = turn({ ...p.design, free: [item('a', 3, 3)] }, ['a'], 30);
    const ifc = exportIfc(solve(p.design), p, 'de');
    expect(ifc).not.toMatch(/[(,]-?NaN/);
    expect(ifc.match(/'Tessellation'/g)).toHaveLength(1);
  });
});
