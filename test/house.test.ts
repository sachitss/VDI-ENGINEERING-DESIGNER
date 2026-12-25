import { describe, expect, it } from 'vitest';
import { addHeater, addRoom, badRooms, copyRooms, editRoom, emptyHouse, moveTo, plantRoom, removeHouse, wallsOf } from '../src/core/building';
import { billOfMaterials } from '../src/core/bom';
import { completeDesign } from '../src/core/controls';
import { solve } from '../src/core/engine';
import type { ProductSnapshot, Project } from '../src/core/model';
import { lengthFor, radiatorOutput } from '../src/core/radiator';
import { planDxf } from '../src/io/dxf';
import { exportIfc } from '../src/io/ifc';
import { dxf3d, meshes, obj, stl } from '../src/io/mesh';
import { overview } from '../src/io/overview';
import { planOf, planSvg } from '../src/io/plan';
import { reportHtml, tables } from '../src/io/report';
import { sampleHouse } from './house';

const design = completeDesign(sampleHouse()).design;
const sol = solve(design);
const project = { schema: 1, id: 'p', name: 'House', author: '', design, revisions: [] } as unknown as Project;
const heaters = design.circuits.flatMap((c) => c.consumers.map((u) => ({ c, u })));
const pairs = (dxf: string) => { const l = dxf.trimEnd().split('\r\n'); return Array.from({ length: l.length / 2 }, (_, i) => [l[2 * i], l[2 * i + 1]] as const); };

describe('house', () => {
  it('has 16 radiators, six floor heating zones and a hot water tank', () => {
    const n = (type: string) => heaters.filter((x) => x.c.type === type).length;
    expect([n('radiator'), n('floor'), n('dhw')]).toEqual([16, 6, 1]);
  });
  it('routes every pipe along the axes, without clashes', () => {
    expect(sol.geo.house!.forced).toEqual([]);
    expect(sol.clashes).toEqual([]);
    for (const id of sol.net.pipes.keys()) {
      const r = sol.geo.routes.get(id)!;
      for (let i = 1; i < r.length; i++) expect([0, 1, 2].filter((k) => Math.abs(r[i]![k]! - r[i - 1]![k]!) > 1e-3).length, id).toBeLessThanOrEqual(1);
    }
  });
  it('has no error and names what is missing', () => {
    expect(sol.issues.filter((i) => i.severity === 'error')).toEqual([]);
    expect(sol.issues.map((i) => i.code)).toContain('missingGeneratorDp');
  });
  it('completes a design once and changes nothing that exists', () => {
    const before = sampleHouse();
    const copy = structuredClone(before);
    const { design: d } = completeDesign(before);
    expect(before).toEqual(copy);
    for (const [i, x] of before.plant.supply.entries()) expect(d.plant.supply.filter((y) => before.plant.supply.some((z) => z.id === y.id))[i]!.id).toBe(x.id);
    expect(completeDesign(d).added).toEqual({});
  });
  it('gives each zone a valve, an actuator and a room thermostat', () => {
    const zones = heaters.filter((x) => x.c.type === 'floor').length;
    expect(sol.devices.filter((v) => v.kind === 'roomThermostat').length).toBe(zones);
    expect(sol.devices.filter((v) => v.kind === 'actuator').length).toBe(zones);
    expect(sol.devices.filter((v) => v.kind === 'head').length).toBe(16);
    expect(new Set(sol.devices.map((v) => v.tag)).size).toBe(sol.devices.length);
    expect(sol.devices.filter((v) => v.kind === 'limiter').length).toBe(1);
  });
  it('lays floor heating pipes inside their room and without crossing itself', () => {
    for (const { c, u } of heaters.filter((x) => x.c.type === 'floor')) {
      const { line } = sol.geo.house!.loops.get(`${c.id}.${u.id}`)!;
      const room = design.building!.storeys[1]!.rooms.find((r) => r.id === u.place!.room)!;
      const p = plantRoom(design.building!)!.room;
      for (const v of line) { expect(v[0] + p.x).toBeGreaterThan(room.x); expect(v[0] + p.x).toBeLessThan(room.x + room.l); expect(v[1] + p.y).toBeGreaterThan(room.y); expect(v[1] + p.y).toBeLessThan(room.y + room.w); }
      const seg = line.slice(1).map((q, i) => [line[i]!, q] as const);
      let hits = 0;
      seg.forEach(([a, b], i) => seg.slice(i + 2).forEach(([m, n]) => {
        const lo = (s: readonly (readonly number[])[], k: number) => Math.min(s[0]![k]!, s[1]![k]!); const hi = (s: readonly (readonly number[])[], k: number) => Math.max(s[0]![k]!, s[1]![k]!);
        if ([0, 1].every((k) => lo([a, b], k) < hi([m, n], k) + 1e-3 && lo([m, n], k) < hi([a, b], k) + 1e-3)) hits++;
      }));
      expect(hits, room.name).toBe(0);
    }
  });
});

describe('floor plan editing', () => {
  const start = emptyHouse('en');
  const st = start.building!.storeys.map((x) => x.id);
  it('refuses rooms that overlap, are too small or leave the house', () => {
    const one = addRoom(start, st[0]!, { x: 0, y: 0, l: 4, w: 3 }, 'plant', 'A')!;
    expect(addRoom(one.design, st[0]!, { x: 3, y: 0, l: 4, w: 3 }, 'storage', 'B')).toBeNull();
    expect(addRoom(one.design, st[0]!, { x: 9, y: 0, l: 4, w: 3 }, 'storage', 'B')).toBeNull();
    expect(addRoom(one.design, st[0]!, { x: 5, y: 0, l: 0.4, w: 3 }, 'storage', 'B')).toBeNull();
    expect(editRoom(one.design, one.id, { l: 40 })).toBeNull();
    expect(badRooms(one.design.building!, one.design.building!.storeys[0]!)).toEqual([]);
  });
  it('keeps radiators on the wall when the room changes', () => {
    const r = addRoom(start, st[1]!, { x: 0, y: 0, l: 4, w: 4 }, 'living', 'L')!;
    const h = addHeater(r.design, st[1]!, 'radiator', 3.9, 2, 'en')!;
    const d = editRoom(h.design, r.id, { l: 5 })!;
    const u = d.circuits[0]!.consumers[0]!;
    expect(u.place!.x).toBeGreaterThan(4.8);
    expect(u.loadKw).toBeCloseTo(5 * 4 * 45 / 1000);
  });
  it('solves an empty house, and a house without anything around the plant room', () => {
    expect(solve(start).clashes).toEqual([]);
    const s = solve(addRoom(start, st[0]!, { x: 0, y: 0, l: 6, w: 4 }, 'plant', 'P')!.design);
    expect(planOf(s, 0, 'en').shapes.length).toBeGreaterThan(3);
  });
  it('moves and removes what stands in rooms', () => {
    const { c, u } = heaters.find((x) => x.c.type === 'radiator')!;
    const id = `${c.id}.${u.id}`;
    expect(moveTo(design, u.place!.storey, id, 2.4, 0.2)).not.toBeNull();
    expect(removeHouse(design, id)!.circuits.find((x) => x.id === c.id)!.consumers.length).toBe(c.consumers.length - 1);
    const room = design.building!.storeys[1]!.rooms[0]!.id;
    expect(removeHouse(design, room)!.circuits.find((x) => x.type === 'floor')!.consumers.length).toBe(5);
    expect(removeHouse(design, 'nothing')).toBeNull();
  });
  it('copies rooms to an empty storey only', () => {
    const r = addRoom(start, st[1]!, { x: 0, y: 0, l: 4, w: 4 }, 'living', 'L')!;
    const d = copyRooms(r.design, st[1]!, st[2]!)!;
    expect(wallsOf(d.building!, d.building!.storeys[2]!).length).toBeGreaterThan(4);
    expect(copyRooms(d, st[1]!, st[2]!)).toBeNull();
  });
});

describe('radiator output', () => {
  const product = (length: number, lengths: string[][]) => ({ part: 6, props: { length: { value: length, field: '' } }, data: [
    { record: '710.01', fields: [{ de: 'Gesamtbaulänge' }], rows: lengths }, { record: '710.02', fields: [{ de: 'Norm-Wärmeleistung für Heizfall' }, { de: 'Heizkörperexponent für Heizfall' }], rows: [['1000', '1.3']] }] }) as unknown as ProductSnapshot;
  it('equals the standard output at 75/65/20 °C and falls with the temperature', () => {
    expect(radiatorOutput(product(1600, [['400'], ['1600']]), 75, 65, 20)).toBeCloseTo(1600);
    expect(radiatorOutput(product(1600, [['1600']]), 75, 65, 20)).toBeCloseTo(1000);
    expect(radiatorOutput(product(1000, [['400'], ['1000']]), 45, 38, 20)).toBeCloseTo(1000 * (21.30 / 49.83) ** 1.3, -1);
    expect(radiatorOutput(undefined, 75, 65, 20)).toBeNull();
    // The shortest length that covers the demand, if there is one.
    const range = product(400, [['400'], ['600'], ['1000'], ['1600']]);
    expect(lengthFor(range, 800, 75, 65, 20)).toBe(1000);
    expect(lengthFor(range, 5000, 75, 65, 20)).toBeNull();
  });
});

describe('house exports', () => {
  it('writes closed solids to STL, OBJ and DXF', () => {
    const list = meshes(sol, (id) => id);
    for (const m of list.slice(0, 400)) {
      // Every edge belongs to two faces and runs once in each direction.
      const edges = new Map<string, number>();
      for (const f of m.faces) f.forEach((a, i) => { const b = f[(i + 1) % f.length]!; edges.set(`${a}>${b}`, (edges.get(`${a}>${b}`) ?? 0) + 1); });
      for (const [k, n] of edges) { expect(n).toBe(1); expect(edges.has(k.split('>').reverse().join('>'))).toBe(true); }
      // Outward normals give a positive volume.
      let vol = 0;
      for (const f of m.faces) for (let i = 2; i < f.length; i++) { const [a, b, c] = [m.points[f[0]!]!, m.points[f[i - 1]!]!, m.points[f[i]!]!]; vol += a[0] * (b[1] * c[2] - b[2] * c[1]) + a[1] * (b[2] * c[0] - b[0] * c[2]) + a[2] * (b[0] * c[1] - b[1] * c[0]); }
      expect(vol, m.name).toBeGreaterThan(0);
    }
    const s = stl(list);
    expect(s.byteLength).toBe(84 + 50 * new DataView(s).getUint32(80, true));
    expect(obj(list).match(/^o /gm)!.length).toBe(list.length);
    const d = pairs(dxf3d(sol, list));
    expect(d[d.length - 1]).toEqual(['0', 'EOF']);
    expect(d.filter(([c, v]) => c === '0' && v === '3DFACE').length).toBeGreaterThan(1000);
    expect(d.some(([, v]) => v === 'NaN' || v === undefined)).toBe(false);
  });
  it('writes the floor plans', () => {
    const d = pairs(planDxf(sol, 'en', [0, 1, 2, 3]));
    expect(d.filter(([, v]) => v === 'SECTION').length).toBe(d.filter(([, v]) => v === 'ENDSEC').length);
    expect(d.some(([c, v]) => c === '1' && v === 'Living room')).toBe(true);
    expect(planSvg(sol, 1, 'de', 'x')).not.toContain('NaN');
  });
  it('writes an IFC with storeys, rooms, walls and field devices', () => {
    const ifc = exportIfc(sol, project, 'en');
    const n = (x: string) => ifc.match(new RegExp(`=${x}\\(`, 'g'))?.length ?? 0;
    expect(n('IFCBUILDINGSTOREY')).toBe(4);
    expect(n('IFCSPACE')).toBe(design.building!.storeys.reduce((a, s) => a + s.rooms.length, 0));
    expect(n('IFCWALL')).toBeGreaterThan(20);
    expect(n('IFCSENSOR') + n('IFCACTUATOR')).toBeGreaterThan(20);
    const ids = new Set([...ifc.matchAll(/^#(\d+)=/gm)].map((m) => m[1]));
    for (const m of ifc.matchAll(/#(\d+)/g)) expect(ids.has(m[1])).toBe(true);
    // Each element stands in exactly one storey.
    const inside = [...ifc.matchAll(/IFCRELCONTAINEDINSPATIALSTRUCTURE\([^(]*\(([^)]*)\)/g)].flatMap((m) => m[1]!.split(','));
    expect(new Set(inside).size).toBe(inside.length);
    const guids = [...ifc.matchAll(/=IFC\w+\('([0-9A-Za-z_$]{22})'/g)].map((m) => m[1]);
    expect(new Set(guids).size).toBe(guids.length);
  });
  it('fills report, controls list and summary in both languages', () => {
    for (const lang of ['de', 'en'] as const) {
      const o = overview(sol, project, lang);
      expect(o.remember.length).toBeGreaterThan(3);
      expect(o.risks.length).toBeGreaterThan(3);
      const html = reportHtml(sol, project, lang, '<svg/>', []);
      expect(html).toContain(lang === 'de' ? 'Mögliche Fehlerquellen' : 'Potential error sources');
      expect(html).not.toMatch(/undefined|NaN/);
      expect(tables(sol, lang).controls.rows.length).toBe(sol.devices.length);
    }
    expect(billOfMaterials(sol).filter((r) => r.kind === 'loop').length).toBeGreaterThan(0);
  });

  it('names radiators and the tank in the bill of materials and keeps their lengths apart', () => {
    const d = sampleHouse();
    const c = d.circuits.find((x) => x.type === 'radiator')!;
    const [a, b] = c.consumers;
    const product = (length: number) => ({ key: 'x', part: 6, name: 'Panel', manufacturer: 'M', articleNo: '', gtin: '', props: { height: { value: 600 }, width: { value: 100 }, length: { value: length } }, source: { database: '', productId: 1, variant: '', file: 'f', dataDate: '' } }) as never;
    d.overrides[`${c.id}.${a!.id}`] = { product: product(1000) };
    d.overrides[`${c.id}.${b!.id}`] = { product: product(1600) };
    const rows = billOfMaterials(solve(d)).filter((r) => r.kind === 'consumer');
    expect(rows.filter((r) => r.use === 'radiator' && r.manufacturer === 'M').map((r) => r.spec).sort()).toEqual(['Panel, 600 × 100 × 1000 mm', 'Panel, 600 × 100 × 1600 mm']);
    expect(rows.filter((r) => r.use === 'dhw')).toHaveLength(1);
  });
});
