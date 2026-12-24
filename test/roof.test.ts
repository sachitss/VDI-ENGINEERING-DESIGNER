import { describe, expect, it } from 'vitest';
import { frameOf } from '../src/core/building';
import { solve } from '../src/core/engine';
import { shellOf } from '../src/core/house';
import type { Design, ProductSnapshot, Roof, RoofType } from '../src/core/model';
import { addFitting, addSolar, collectorSize, editFitting, editRoof, editSolar, heightsOf, moveOnRoof, noShade, removeOnRoof, ROOF_TYPES, roofOf, setRoof } from '../src/core/roof';
import { convexDistance, prism, rect, turnedBox, volumeOf, type Convex } from '../src/core/solid';
import { billOfMaterials } from '../src/core/bom';
import { nameOf } from '../src/i18n';
import { planDxf } from '../src/io/dxf';
import { exportIfc } from '../src/io/ifc';
import { meshes } from '../src/io/mesh';
import { overview } from '../src/io/overview';
import { planOf } from '../src/io/plan';
import { sampleHouse } from './house';

const base = sampleHouse();
const roofed = (type: RoofType, patch: Partial<Roof> = {}): Design => editRoof(setRoof(base, type)!, patch)!;
/** Every edge of a closed body belongs to two faces. */
const closed = (s: Convex) => { const n = new Map<string, number>(); for (const f of s.faces) f.forEach((v, i) => { const w = f[(i + 1) % f.length]!; const k = v < w ? `${v}|${w}` : `${w}|${v}`; n.set(k, (n.get(k) ?? 0) + 1); }); return [...n.values()].every((v) => v === 2); };

describe('convex bodies', () => {
  const box = turnedBox([0, 0, 0], [1, 0, 0], [0, 1, 0], [0, 0, 1], [0, 0, 0], [1, 1, 1]);
  it('measures boxes, turned boxes and pipes', () => {
    expect(volumeOf(box)).toBeCloseTo(1);
    expect(convexDistance(box, { type: 'box', min: [1.5, 0, 0], max: [2, 1, 1] }).d).toBeCloseTo(0.5);
    expect(convexDistance(box, { type: 'box', min: [0.8, 0, 0], max: [2, 1, 1] }).d).toBeCloseTo(-0.2);
    expect(convexDistance(box, { type: 'box', min: [2, 2, 2], max: [3, 3, 3] }).d).toBeCloseTo(Math.sqrt(3));
    expect(convexDistance(box, { type: 'cyl', a: [0.5, -2, 1.3], b: [0.5, 3, 1.3], r: 0.1 }).d).toBeCloseTo(0.2);
    expect(convexDistance(box, { type: 'cyl', a: [0.5, -2, 1.05], b: [0.5, 3, 1.05], r: 0.1 }).d).toBeCloseTo(-0.05);
    const s = Math.SQRT1_2;
    // A cube turned by 45° whose edge points at the first one.
    const turned = turnedBox([2, 0.5, 0.5], [s, s, 0], [-s, s, 0], [0, 0, 1], [-0.5, -0.5, -0.5], [0.5, 0.5, 0.5]);
    expect(volumeOf(turned)).toBeCloseTo(1);
    expect(convexDistance(box, turned).d).toBeCloseTo(1 - s);
  });
  it('lets a wedge run out to an edge', () => {
    const w = prism(rect(0, 0, 2, 1), 0, (_, y) => y)!;
    expect(volumeOf(w)).toBeCloseTo(1); expect(closed(w)).toBe(true); expect(w.points).toHaveLength(6);
  });
});

describe('roofs', () => {
  it.each(ROOF_TYPES)('%s: closed bodies, covering over the whole footprint, finite sizes', (type) => {
    for (const ridge of ['x', 'y'] as const) for (const flip of [false, true]) for (const open of [false, true]) {
      const r = roofOf(roofed(type, { ridge, flip, open }))!;
      const plan = r.slopes.reduce((a, s) => a + s.area * s.cos, 0);
      const [p, q] = [r.footprint[0]!, r.footprint[2]!];
      expect(plan).toBeCloseTo((q[0] - p[0]) * (q[1] - p[1]), 4);
      const bodies = [...r.parts.map((x) => x.shape), ...r.walls.map((x) => x.shape)];
      for (const s of bodies) {
        if (s.type === 'convex') { expect(closed(s)).toBe(true); expect(volumeOf(s)).toBeGreaterThan(1e-6); expect(s.points.flat().every(Number.isFinite)).toBe(true); }
        else if (s.type === 'box') expect(s.max.every((v, k) => v > s.min[k]!)).toBe(true);
      }
      expect(r.parts.filter((x) => x.kind === 'rafter').length).toBeGreaterThan(8);
      expect(r.top).toBeGreaterThan(r.eaves);
      expect(new Set(r.parts.filter((x) => x.kind !== 'hip').map((x) => x.id)).size).toBe(r.parts.filter((x) => x.kind !== 'hip').length);
    }
  });
  it('gable: ridge height, compass directions and area follow from the pitch', () => {
    const r = roofOf(roofed('gable', { pitch: 45, eaves: 0, verge: 0 }))!;
    const span = 9 + 2 * 0.36;
    expect(r.slopes.map((s) => Math.round(s.azimuth))).toEqual([180, 0]);
    expect(r.slopes[0]!.area).toBeCloseTo((span / 2) * Math.SQRT2 * 10.72, 3);
    expect(r.top).toBeCloseTo(r.eaves + 0.12 + span / 2 - 0.06 + 0.3 * Math.SQRT2, 3);
    expect(Math.round(roofOf(roofed('gable', { ridge: 'y', north: 30 }))!.slopes[0]!.azimuth)).toBe(120);
  });
  it('rafters keep the spacing and hips have four corner rafters', () => {
    const r = roofOf(roofed('gable'))!;
    const x = r.parts.filter((p) => p.kind === 'rafter' && p.slope === 0).map((p) => (p.shape as Convex).points[0]![0]).sort((a, b) => a - b);
    for (let i = 1; i < x.length; i++) expect(x[i]! - x[i - 1]!).toBeLessThanOrEqual(0.7501);
    expect(new Set(roofOf(roofed('hip'))!.parts.filter((p) => p.kind === 'hip').map((p) => p.id)).size).toBe(4);
    expect(roofOf(roofed('tent'))!.parts.some((p) => p.kind === 'ridge')).toBe(false);
    expect(roofOf(roofed('gable'))!.parts.filter((p) => p.kind === 'ridge')).toHaveLength(1);
  });
  it.each(ROOF_TYPES)('%s: no rafter reaches through the covering', (type) => {
    const r = roofOf(roofed(type))!;
    const top = (x: number, y: number) => Math.min(...r.slopes.map((s) => s.a * x + s.b * y + s.c + 0.2 / s.cos));
    for (const p of r.parts) if (p.kind === 'rafter' && p.shape.type === 'convex') for (const [x, y, z] of p.shape.points) expect(z).toBeLessThan(top(x, y) + 1e-6);
  });
  it('walls of an open storey end under the slopes', () => {
    const d = roofed('gable', { open: true, knee: 1 });
    const r = roofOf(d)!;
    for (const w of shellOf(d)) if (w.storey === r.storey && w.shape.type === 'convex') for (const [x, y, z] of w.shape.points) expect(z).toBeLessThanOrEqual(r.under(x, y)! + 0.03 / r.slopes[0]!.cos + 1e-6);
    const room = d.building!.storeys[3]!.rooms[0]!;
    const h = heightsOf(d, room)!;
    expect(h.high + h.middle + h.low).toBeCloseTo(h.floor); expect(h.middle).toBeGreaterThan(1); expect(h.low).toBe(0);
    expect(heightsOf(d, d.building!.storeys[2]!.rooms[0]!)).toBeNull();
    expect(solve(d).issues.some((i) => i.code === 'openingRoof')).toBe(false);
  });
});

describe('solar and clash test', () => {
  const south = roofed('gable');
  const pv = addSolar(south, 'pv', 'PV', 5, 7, { rows: 2, cols: 4, upright: true })!;
  const mine = (d: Design, id: string) => solve(d).clashes.filter((c) => c.a === id || c.b === id);
  it('a field that fits is clean and has its power', () => {
    expect(mine(pv.design, pv.id)).toEqual([]);
    const s = roofOf(pv.design)!.solar[0]!;
    expect(s.count).toBe(8); expect(s.tilt).toBeCloseTo(38); expect(Math.round(s.azimuth)).toBe(180);
    for (const m of s.modules) expect(volumeOf(m)).toBeCloseTo(1.762 * 1.134 * 0.03);
  });
  it('finds fields beyond the edge, near the edge, and on each other', () => {
    expect(mine(moveOnRoof(pv.design, pv.id, 9.5, 7)!, pv.id)[0]).toMatchObject({ kind: 'hard', b: 'roof:edge:1', space: 'edge' });
    const s = roofOf(pv.design)!.solar[0]!;
    expect(s.edge).toBeGreaterThan(0.3);
    expect(mine(editSolar(pv.design, pv.id, {})!, pv.id)).toEqual([]);
    expect(mine(editRoof(pv.design, { margin: s.edge + 0.1 })!, pv.id)[0]).toMatchObject({ kind: 'space', space: 'edge' });
    const near = mine(moveOnRoof(pv.design, pv.id, 5 + s.edge - 0.1, 7)!, pv.id);
    void near;
    const two = addSolar(pv.design, 'thermal', 'ST', 6, 7, { rows: 1, cols: 2, upright: true })!;
    expect(mine(two.design, two.id).some((c) => c.kind === 'hard' && [c.a, c.b].includes(pv.id))).toBe(true);
    const win = addFitting(pv.design, 'window', 'Window', 5, 7)!;
    expect(mine(win.design, win.id).some((c) => c.kind === 'hard' && [c.a, c.b].includes(pv.id))).toBe(true);
  });
  it('a roof window cuts rafters until trimmers are set', () => {
    const w = addFitting(south, 'window', 'Window', 5, 8)!;
    const r = roofOf(w.design)!.parts.find((p) => p.kind === 'rafter' && p.slope === 0 && Math.abs((p.shape as Convex).points[0]![0] + frameOf(w.design.building!).ox - 5) < 0.4)!;
    expect(mine(w.design, w.id).some((c) => c.kind === 'hard' && [c.a, c.b].includes(r.id))).toBe(true);
    const t = editFitting(w.design, w.id, { trim: true })!;
    expect(roofOf(t)!.parts.filter((p) => p.kind === 'trimmer')).toHaveLength(2);
    expect(mine(t, w.id).filter((c) => c.kind === 'hard')).toEqual([]);
  });
  it('the roof structure is tested against heaters and pipes, and can be left out', () => {
    // Without a knee wall the radiators under the eaves stand in the rafters.
    const d = roofed('gable', { open: true, knee: 0.2 });
    const hit = solve(d).clashes.filter((c) => c.kind === 'hard' && (c.a.startsWith('roof:') || c.b.startsWith('roof:')));
    expect(hit.length).toBeGreaterThan(3);
    expect(solve({ ...d, rules: { ...d.rules, clash: { roof: false } } }).clashes.some((c) => c.a.startsWith('roof:') || c.b.startsWith('roof:'))).toBe(false);
    expect(solve({ ...d, rules: { ...d.rules, clash: { pairs: { 'comp-roof': { off: true } } } } }).clashes.filter((c) => c.kind === 'hard' && c.b.startsWith('roof:')).length).toBeLessThan(hit.length);
    // With an attic nothing of the plant reaches the roof.
    expect(solve(south).clashes).toEqual(solve(base).clashes);
  });
  it('racks on a flat roof stand in rows that do not shade each other', () => {
    const f = addSolar(roofed('flat'), 'pv', 'PV', 5, 4.5, { rows: 3, cols: 4, upright: false })!;
    const s = roofOf(f.design)!.solar[0]!;
    expect(s.bodies).toHaveLength(3); expect(s.tilt).toBe(15); expect(Math.round(s.azimuth)).toBe(180);
    expect(noShade(s.field, roofOf(f.design)!.roof)).toBeCloseTo(1.134 * Math.sin((15 * Math.PI) / 180) / Math.tan((15.56 * Math.PI) / 180), 1);
    expect(mine(f.design, f.id)).toEqual([]);
    expect(Math.round(roofOf(editSolar(f.design, f.id, { face: 1 })!)!.solar[0]!.azimuth)).toBe(270);
  });
  it('removes fields and the roof', () => {
    expect(removeOnRoof(pv.design, pv.id)!.building!.roof!.solar).toHaveLength(0);
    expect(removeOnRoof(pv.design, 'roof')!.building!.roof).toBeUndefined();
    expect(addSolar(south, 'pv', 'PV', 50, 7, { rows: 1, cols: 1, upright: true })).toBeNull();
  });
});

describe('exports', () => {
  const full = (type: RoofType) => { let d = roofed(type, { pitch: 38 }); d = addSolar(d, 'pv', 'PV 1', 4, 7, { rows: 2, cols: 3, upright: true })!.design; d = addSolar(d, 'thermal', 'ST 1', 8, 7, { rows: 1, cols: 2, upright: true })!.design; return addFitting(d, 'chimney', 'Chimney', 5, 2)!.design; };
  const s = solve(full('gable'));
  it('IFC has the roof, its members and the solar devices', () => {
    const t = exportIfc(s, { id: 'p', name: 'P', author: 'a' }, 'en');
    const n = (k: string) => t.split(k).length - 1;
    expect(n('=IFCROOF(')).toBe(1); expect(t).toContain('.GABLE_ROOF.'); expect(n('.SOLARPANEL.')).toBe(6); expect(n('.SOLARCOLLECTOR.')).toBe(2);
    expect(n('.RAFTER.')).toBe(roofOf(s.design)!.parts.filter((p) => p.kind === 'rafter').length); expect(n('=IFCCHIMNEY(')).toBe(1);
  });
  it('bill of materials, roof plan, meshes and summary list the roof', () => {
    const b = billOfMaterials(s);
    expect(b.find((r) => r.roof === 'pv')).toMatchObject({ qty: 6, unit: 'pcs' });
    expect(b.find((r) => r.roof === 'cover')!.qty).toBeCloseTo(roofOf(s.design)!.slopes.reduce((a, x) => a + x.area, 0));
    const p = planOf(s, 4, 'en');
    expect(p.shapes.filter((x) => x.layer === 'SOLAR' && x.t === 'poly')).toHaveLength(8);
    expect(p.shapes.flatMap((x) => (x.t === 'poly' ? x.pts.flat() : [])).every(Number.isFinite)).toBe(true);
    expect(planDxf(s, 'en', [1, 4])).toContain('RAFTER');
    const m = meshes(s, (id) => nameOf(s, id, 'en'));
    expect(m.filter((x) => x.layer === 'SOLAR')).toHaveLength(8);
    // Seen from outside every body has a positive volume.
    for (const x of m.filter((y) => /ROOF|SOLAR|WALL/.test(y.layer))) expect(volumeOf({ type: 'convex', points: x.points, faces: x.faces })).toBeGreaterThan(0);
    for (const lang of ['de', 'en'] as const) expect(overview(s, { revisions: [] }, lang).facts.some(([, v]) => /2[.,]64 kWp/.test(v))).toBe(true);
  });
  it('takes the size of a collector only from a shape that can be one', () => {
    const of = (max: number[] | null) => collectorSize({ shape: max && { box: { min: [0, 0, 0], max } } } as unknown as ProductSnapshot);
    expect(of([1200, 80, 2100])).toEqual([2100, 1200, 80]);
    expect(of(null)).toBeNull(); // no shape
    expect(of([400, 350, 420])).toBeNull(); // pump station
    expect(of([600, 600, 1500])).toBeNull(); // tank
  });
});
