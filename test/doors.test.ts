import { describe, expect, it } from 'vitest';
import { billOfMaterials } from '../src/core/bom';
import { addOpening } from '../src/core/building';
import { darkRooms, scheduleOf, toModule } from '../src/core/doors';
import { solve } from '../src/core/engine';
import { GARAGES, garageDesign, parkingOf, type GarageSize } from '../src/core/garage';
import { gaps, OPENINGS } from '../src/core/openings';
import type { Design, OpeningType } from '../src/core/model';
import { sampleHouse } from './house';
import { exportIfc } from '../src/io/ifc';
import { planOf } from '../src/io/plan';
import { tables } from '../src/io/report';

const base = () => sampleHouse();
const retype = (d: Design, id: string, p: object): Design => ({ ...d, building: { ...d.building!, storeys: d.building!.storeys.map((s) => ({ ...s, openings: s.openings.map((o) => (o.id === id ? { ...o, ...p } : o)) })) } });

describe('doors and windows', () => {
  it('rounds to the brick module', () => { expect(toModule(0.9)).toBe(0.885); expect(toModule(1)).toBe(1.01); expect(toModule(1.25)).toBe(1.26); });

  it('lists every opening once, with its rooms, in the report and in IFC', () => {
    const d = base();
    const s = solve(d);
    const all = d.building!.storeys.flatMap((x) => x.openings);
    const rows = scheduleOf(d.building!);
    expect(rows).toHaveLength(all.length);
    expect(new Set(rows.map((x) => x.no)).size).toBe(all.length);
    expect(tables(s, 'en').openings.rows).toHaveLength(all.length);
    const ifc = exportIfc(s, { id: 'p', name: 'P', author: '' }, 'en');
    expect(ifc.match(/IFCDOOR\(/g)).toHaveLength(all.filter((x) => x.kind === 'door').length);
    expect(ifc.match(/IFCWINDOW\(/g)).toHaveLength(all.filter((x) => x.kind === 'window').length);
  });

  it('draws every type in plan and 3D without losing the opening', () => {
    const d = base();
    const st = d.building!.storeys.findIndex((x) => x.openings.some((o) => o.kind === 'door') && x.openings.some((o) => o.kind === 'window'));
    for (const type of Object.keys(OPENINGS) as OpeningType[]) {
      const o = scheduleOf(d.building!).find((x) => x.storey === d.building!.storeys[st] && x.o.kind === OPENINGS[type].kind)!.o;
      const s = solve(retype(d, o.id, { type }));
      const x = s.extras.find((q) => q.id === o.id)!;
      expect(x.tag, type).toBe(type);
      expect(x.shapes.length, type).toBeGreaterThan(2);
      expect(planOf(s, st, 'en').shapes.some((q) => q.id === o.id), type).toBe(true);
    }
  });

  it('frees another area for another type: a sliding door needs none in front', () => {
    const d = base();
    const o = scheduleOf(d.building!).find((x) => x.o.kind === 'door' && !x.outer)!.o;
    const size = (type: OpeningType) => gaps(retype(d, o.id, { type })).filter((x) => x.id === o.id).map((x) => JSON.stringify(x)).join();
    expect(size('swing')).not.toBe(size('slide'));
  });

  it('refuses an outer type in an inner wall and warns about a head above the room', () => {
    const d = base();
    const inner = scheduleOf(d.building!).find((x) => x.o.kind === 'door' && !x.outer)!;
    expect(addOpening({ ...d, building: { ...d.building!, storeys: d.building!.storeys.map((s) => ({ ...s, openings: [] })) } }, inner.storey.id, 'door', inner.o.x, inner.o.y, 2.5, 'sectional')).toBeNull();
    expect(solve(retype(d, inner.o.id, { height: 4 })).issues.some((x) => x.code === 'openingHigh')).toBe(true);
    expect(solve(retype(d, inner.o.id, { type: 'terrace' })).issues.some((x) => x.code === 'openingInner')).toBe(true);
  });

  it('finds rooms with too little window area', () => {
    const d = base();
    const none = { ...d.building!, storeys: d.building!.storeys.map((s) => ({ ...s, openings: [] })) };
    const big = { ...d.building!, storeys: d.building!.storeys.map((s) => ({ ...s, openings: s.openings.map((o) => (o.kind === 'window' ? { ...o, width: 3, height: 2, sill: 0.3 } : o)) })) };
    expect(darkRooms(none).length).toBeGreaterThan(darkRooms(big).length);
  });
});

describe('garage', () => {
  it('gets its heating plant back with a plant room, and warns about a place that is too narrow', () => {
    const d = garageDesign('single', 'sectional', 'en');
    const st = d.building!.storeys[0]!;
    const with2 = (use: 'plant' | 'garage', l: number): Design => ({ ...d, building: { ...d.building!, length: l, storeys: [{ ...st, rooms: [{ ...st.rooms[0]!, use, l }], openings: [] }] } });
    expect(solve(with2('plant', 3)).net.components.size).toBeGreaterThan(5);
    expect(solve(with2('garage', 2.3)).issues.some((x) => x.code === 'carTight')).toBe(true);
  });
  it('makes four garages whose cars, gates and circuits fit', () => {
    for (const size of Object.keys(GARAGES) as GarageSize[]) for (const gate of ['sectional', 'roller', 'swingGate'] as const) {
      const d = garageDesign(size, gate, 'en');
      const s = solve(d);
      const cars = d.building!.fixtures!.filter((x) => x.kind === 'car');
      expect(cars, size).toHaveLength(GARAGES[size].cars);
      expect(s.issues.filter((x) => x.severity === 'error').map((x) => `${size} ${gate} ${x.code} ${JSON.stringify(x.args)}`)).toEqual([]);
      expect(s.issues.filter((x) => x.code === 'carTight')).toEqual([]);
      expect(d.building!.fixtures!.some((x) => x.kind === 'gateDrive')).toBe(true);
      expect(s.clashes.map((c) => `${size} ${gate} ${c.a}/${c.b}`)).toEqual([]);
      expect(s.net.components.size + s.geo.bodies.length).toBe(0);
      expect(billOfMaterials(s).some((x) => x.group === 'pipe')).toBe(false);
    }
  });
  it('measures the place of a car between wall and next car', () => {
    const p = parkingOf(garageDesign('double', 'sectional', 'en'));
    expect(p.map((x) => x.walls)).toEqual([1, 1]);
    expect(p[0]!.width + p[1]!.width).toBeCloseTo(6);
    expect(p.every((x) => x.length === 6 && x.need === 2.4)).toBe(true);
  });
});

describe('openings in one wall', () => {
  it('are not set on top of each other, and an overlap is an error', () => {
    const d = garageDesign('single', 'sectional', 'en');
    const st = d.building!.storeys[0]!;
    expect(addOpening(d, st.id, 'door', 1.5, 5.9, 2.5, 'roller')).toBeNull();
    const twice = { ...d, building: { ...d.building!, storeys: [{ ...st, openings: [...st.openings, { ...st.openings[0]!, id: 'op2' }] }] } };
    expect(solve(twice).issues.some((x) => x.code === 'openingOverlap')).toBe(true);
    expect(solve(d).issues.some((x) => x.code === 'openingOverlap')).toBe(false);
  });
});
