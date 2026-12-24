import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { emptyHouse } from '../src/core/building';
import { floorIn, adjust, clearOf, fitted, gridOf, guessUnit, houseFrom, levelled, matrixOf, measured, moved, nearEdge, nearPoint, outline, placeAll, roomsFrom, sizeFrom, storeyFor, toDrawing, toPlan, turned, underlayFor, useFrom, withoutUnused, type P2 } from '../src/core/drawing';
import type { Design, Drawing, Project, Underlay } from '../src/core/model';
import { readCad } from '../src/io/import/cad';
import { toDwg } from '../src/io/import/toDwg';
import { planDxf } from '../src/io/dxf';
import { solve } from '../src/core/engine';
import { sampleHouse } from './house';
import { readIfc } from '../src/io/import/ifc';
import { isRevit, revitVersion } from '../src/io/import/rvt';
import { chain, slantOf } from '../src/io/import/tidy';

const load = (name: string) => { const b = readFileSync(new URL(`./fixtures/${name}`, import.meta.url)); return b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength) as ArrayBuffer; };
const near = (a: readonly number[], b: readonly number[], digits = 3) => { expect(a).toHaveLength(b.length); a.forEach((v, i) => expect(v).toBeCloseTo(b[i]!, digits)); };

describe('DWG and DXF', () => {
  for (const [file, kind] of [['plan_m.dxf', 'dxf'], ['plan_m.dwg', 'dwg']] as const) it(`reads walls, blocks, texts and layers of a ${kind.toUpperCase()} file`, () => {
    const [d] = readCad(load(file), file);
    expect(d!.kind).toBe(kind);
    // The file says millimetres and is drawn in metres, far away from the zero point.
    expect([d!.unit, d!.sure]).toEqual([1, false]);
    expect(d!.origin[0]).toBeGreaterThan(3e6);
    const layer = (n: string) => d!.layers.find((l) => l.name === n)!;
    const outer = layer('A-WAND-AUSSEN').lines[0]!;
    expect(outer[2]! - outer[0]!).toBeCloseTo(12.72, 3);
    expect(outer[5]! - outer[3]!).toBeCloseTo(9.72, 3);
    // The DWG was written by the reading library itself, which drops the switch of the layer.
    if (kind === 'dxf') expect(layer('HILFSLINIEN').off).toBe(true);
    expect(layer('A-TEXT').texts!.map((t) => t.text)).toEqual(expect.arrayContaining(['Wohnen', 'Bad 12,5 m²']));
    // A line inside a block without own layer takes the layer of the block.
    expect(layer('A-TUER').lines).toHaveLength(4);
  });
  it('writes the floor plans as DWG with the same lines, layers and letters as the DXF', () => {
    const dxf = planDxf(solve(sampleHouse()), 'de', [0, 1]);
    const [a] = readCad(new TextEncoder().encode(dxf).buffer as ArrayBuffer, 'a.dxf');
    const dwg = toDwg(dxf);
    expect(new TextDecoder().decode(dwg.slice(0, 6))).toBe('AC1015');
    const [b] = readCad(dwg.buffer, 'a.dwg');
    const sum = (d: Drawing) => Object.fromEntries(d.layers.map((l) => [l.name, [l.colour, l.lines.length, (l.texts ?? []).map((t) => t.text).sort()]]));
    expect(sum(b!)).toEqual(sum(a!));
    expect(a!.layers.length).toBeGreaterThan(5);
    near([b!.unit, ...b!.origin], [a!.unit, ...a!.origin], 3);
  });
  it('refuses what is no drawing', () => { expect(() => { const r = readCad(new TextEncoder().encode('hello').buffer as ArrayBuffer, 'x.dxf'); if (!r.length) throw new Error('empty'); }).toThrow(); });
});

describe('IFC and Revit', () => {
  it('cuts every storey of an IFC file and lays both on each other', async () => {
    const list = await readIfc(load('haus.ifc'), 'haus.ifc');
    expect(list.map((d) => d.name)).toEqual(['Erdgeschoss', 'Obergeschoss']);
    expect(list.map((d) => d.slant)).toEqual([30, 30]);
    expect(list[0]!.level).toEqual({ z: 34.5, height: 2.9 });
    const house = houseFrom(list, 'de');
    const b = house.building!;
    expect(b.storeys.map((s) => s.name)).toEqual(['Erdgeschoss', 'Obergeschoss']);
    const all = placeAll(list.map((drawing, i) => ({ drawing, storey: b.storeys[i]!.id })), b);
    expect(all[0]!.at).toEqual(all[1]!.at);
    const o = outline(list[0]!, all[0]!);
    near([...o.min, ...o.max], [-b.outerWall, -b.outerWall, b.length + b.outerWall, b.width + b.outerWall], 2);
    const r = roomsFrom(house, list[0]!, all[0]!);
    // The corridor is no rectangle: it is named and not bent.
    expect([r.added, r.left]).toEqual([1, [{ name: 'Flur', why: 'shape' }]]);
    expect(r.design.building!.storeys[0]!.rooms[0]).toMatchObject({ name: 'Wohnen', use: 'living' });
  });
  it('knows a Revit file and its version', async () => {
    expect([isRevit('a.RVT'), isRevit('a.rfa'), isRevit('a.ifc')]).toEqual([true, true, false]);
    const text = (s: string) => new Uint8Array(new Uint16Array([...s].map((c) => c.charCodeAt(0))).buffer);
    expect(await revitVersion(new Blob([new Uint8Array(5001), text('Format: 2021 Build: 1')]))).toBe(2021);
    expect(await revitVersion(new Blob([new Uint8Array(100)]))).toBeNull();
  });
});

const drawing = (o: Partial<Drawing> = {}): Drawing => ({
  id: 'd', file: 'a.dxf', name: 'a', kind: 'dxf', unit: 0.001, sure: true, origin: [0, 0], box: [0, 0, 10000, 8000], slant: 0, notes: [],
  layers: [{ name: 'Wand', colour: '#fff', lines: [[0, 0, 10000, 0, 10000, 8000, 0, 8000, 0, 0]] }, { name: 'aus', colour: '#fff', off: true, lines: [[0, 0, 9, 9]] }] as Drawing['layers'], ...o,
});
const lay = (o: Partial<Underlay> = {}): Underlay => ({ id: 'u', drawing: 'd', storey: 's', unit: 0.001, scale: 1, base: [0, 8000], at: [0, 0], turn: 0, hidden: [], opacity: 0.6, ...o });

describe('drawings under the plan', () => {
  it('mirrors the height, because plans count downwards, and finds the way back', () => {
    near(toPlan(matrixOf(lay()), 0, 0), [0, 8]);
    near(toPlan(matrixOf(lay()), 10000, 8000), [10, 0]);
    const m = matrixOf(lay({ turn: 33, scale: 1.7, at: [3, 4] }));
    near(toDrawing(m, ...toPlan(m, 1234, 567)), [1234, 567]);
  });
  it('believes the unit of the file only if a house of that size makes sense', () => {
    expect(guessUnit(12720, 0.001)).toEqual({ unit: 0.001, sure: true });
    expect(guessUnit(12.72, 0.001)).toEqual({ unit: 1, sure: false });
    expect(guessUnit(1272, null)).toEqual({ unit: 0.01, sure: false });
  });
  it('lays the walls on the house and hides layers that are off', () => {
    const b = emptyHouse('de').building!;
    const u = underlayFor(drawing(), b, 's');
    near(outline(drawing(), u).min, [-b.outerWall, -b.outerWall]);
    expect(u.hidden).toEqual(['aus']);
  });
  it('moves, turns, levels and measures around the picked point', () => {
    const [a, b]: P2[] = [[2, 3], [6, 3.4]];
    const u = lay({ turn: 5 });
    const at = (x: Partial<Underlay>, p: P2) => toPlan(matrixOf({ ...u, ...x }), ...toDrawing(matrixOf(u), ...p));
    near(at(moved(u, a, b), a), b);
    near(at(turned(u, 90, a), a), a);
    const l = levelled(u, a, b)!;
    near(at(l, a), a);
    expect(at(l, b)[1]).toBeCloseTo(3, 3);
    const k = measured(u, a, b, 8)!;
    near(at(k, a), a);
    expect(Math.hypot(at(k, b)[0] - 2, at(k, b)[1] - 3)).toBeCloseTo(8, 3);
    expect(levelled(u, a, a)).toBeNull();
    expect(measured(u, a, a, 5)).toBeNull();
    expect(measured(u, a, b, 0)).toBeNull();
    near(outline(drawing(), { ...u, ...fitted(drawing(), u, [1, 1]) }).min, [1, 1]);
  });
  it('keeps the storeys of one IFC file together, and only them', () => {
    const drawings = [drawing({ id: 'a', kind: 'ifc', file: 'h.ifc' }), drawing({ id: 'b', kind: 'ifc', file: 'h.ifc' }), drawing({ id: 'c' })];
    const design = { ...emptyHouse('de'), underlays: drawings.map((d) => lay({ id: d.id, drawing: d.id })) } as Design;
    const next = adjust({ drawings }, design, 'a', { at: [5, 5], hidden: ['Wand'] }).underlays!;
    expect(next.map((u) => u.at[0])).toEqual([5, 5, 0]);
    expect(next.map((u) => u.hidden.length)).toEqual([1, 0, 0]);
  });
  it('holds the pointer at corners first, then at wall lines', () => {
    const g = gridOf([{ drawing: drawing(), underlay: lay() }]);
    near(nearPoint(g, [9.95, 0.04], 0.1)!, [10, 0]);
    near(nearPoint(g, [9.95, 4], 0.1)!, [10, 4]);
    expect(nearPoint(g, [5, 4], 0.1)).toBeNull();
    expect(nearEdge(g, [0.05, 4], 0, 0.1)).toBeCloseTo(0, 6);
  });
  it('takes the size of the house from two corners and moves the drawings along', () => {
    const d = { ...emptyHouse('de'), underlays: [lay()] } as Design;
    const next = sizeFrom(d, [11, 9], [1, 1])!;
    expect([next.building!.length, next.building!.width, ...next.underlays![0]!.at]).toEqual([10, 8, -1, -1]);
    expect(sizeFrom(d, [0, 0], [1, 1])).toBeNull();
  });
  it('finds the storey by name, else by its place above the ground floor', () => {
    const b = emptyHouse('de').building!;
    const list = [['KG', -2.8], ['EG', 0], ['1. OG', 2.8]].map(([name, z], i) => drawing({ id: `${i}`, name: name as string, kind: 'ifc', level: { z: z as number, height: 2.8 } }));
    const ground = b.storeys.findIndex((s) => /erdgesch/i.test(s.name));
    expect(list.map((d) => b.storeys.findIndex((s) => s.id === storeyFor(d, list, b)))).toEqual([ground - 1, ground, ground + 1]);
    expect(clearOf(list[0]!)).toBe(2.38);
  });
  it('knows rooms by their German and English names', () => {
    expect(['Wohnzimmer', 'Bath 2', 'HWR', 'Flur EG', 'Heizraum', 'Xyz'].map(useFrom)).toEqual(['living', 'bath', 'laundry', 'hall', 'plant', 'other']);
  });
  it('leaves out drawings that nothing uses, but keeps those of a revision', () => {
    const d = emptyHouse('de');
    const p = { design: { ...d, underlays: [lay({ drawing: 'a' })] }, revisions: [{ design: { ...d, underlays: [lay({ drawing: 'b' })] } }], drawings: ['a', 'b', 'c'].map((id) => drawing({ id })) } as unknown as Project;
    expect(withoutUnused(p).drawings!.map((x) => x.id)).toEqual(['a', 'b']);
    expect('drawings' in withoutUnused({ ...p, design: d, revisions: [] })).toBe(false);
  });
  it('joins single lines and finds the main direction', () => {
    expect(chain([[0, 0, 1, 0], [1, 1, 1, 0], [5, 5, 6, 6]], 0.001).map((l) => l.length).sort()).toEqual([4, 6]);
    const c = Math.cos(Math.PI / 9), s = Math.sin(Math.PI / 9);
    expect(slantOf([[0, 0, 10 * c, 10 * s], [0, 0, -8 * s, 8 * c]])).toBeCloseTo(20, 1);
  });

  it('reads the storey out of a file name', () => {
    for (const [n, k] of [['Architect_ground_floor', 0], ['Grundriss-EG', 0], ['Plan KG 01', -1], ['Haus_2.OG', 2], ['1st floor', 1], ['second floor', 2], ['Begehung', null], ['Projekt 4711', null], ['Lageplan', null]] as const) expect(floorIn(n), n).toBe(k);
  });
});
