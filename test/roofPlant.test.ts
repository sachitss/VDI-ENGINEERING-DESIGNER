import { beforeAll, describe, expect, it } from 'vitest';
import { frameOf, outdoorOnRoof, ROOF_ID, roofLevel } from '../src/core/building';
import { solve, type Solution } from '../src/core/engine';
import { editFixtures, moveFixture } from '../src/core/fixtures';
import { officeBuilding } from '../src/core/office';
import { editSolar, roofOf, setRoof } from '../src/core/roof';
import { roofPlant } from '../src/core/roofPlant';
import { solarLoopOf } from '../src/core/solarLoop';
import { exportIfc } from '../src/io/ifc';
import { planOf } from '../src/io/plan';

let s: Solution;
beforeAll(() => { s = solve(officeBuilding('en', { floors: 2 }).design); }, 60000);
const hard = (x: Solution) => x.clashes.filter((c) => c.kind === 'hard' || c.kind === 'space');

describe('equipment on the flat roof', () => {
  it('puts heat pumps, air handling unit, PV and collectors on the roof without a hard clash', () => {
    const b = s.design.building!;
    const deck = roofLevel(b)!;
    const gen = s.geo.bodies.find((x) => x.comp === 'gen')!.shape;
    expect(gen.type === 'box' && gen.min[2]).toBeCloseTo(deck + 0.4, 3);
    const units = s.extras.filter((x) => x.tag === 'unit');
    expect(units).toHaveLength(4);
    expect(units.every((x) => x.storey === b.storeys.length)).toBe(true);
    expect(b.fixtures!.filter((x) => x.kind === 'airUnit' && x.storey === ROOF_ID)).toHaveLength(1);
    expect(roofOf(s.design)!.solar.map((x) => x.field.kind).sort()).toEqual(['pv', 'pv', 'pv', 'thermal']);
    expect(hard(s)).toEqual([]);
  });
  it('sets the deck above the highest point of the covering', () => {
    const roof = roofOf(s.design)!;
    const cover = roof.parts.find((x) => x.kind === 'cover')!.shape;
    const top = cover.type === 'convex' ? Math.max(...cover.points.map((p) => p[2])) : 0;
    expect(roofLevel(s.design.building!)!).toBeGreaterThanOrEqual(top - 0.002);
    expect(roofLevel(s.design.building!)!).toBeLessThan(top + 0.02);
  });
  it('takes both pipes of the heat pumps through the shaft into the plant room and counts them in the hydraulics', () => {
    const deck = roofLevel(s.design.building!)!;
    const ways = [...s.geo.routes].filter(([, p]) => p.some((q) => q[2] > deck));
    expect(ways).toHaveLength(2);
    for (const [id, p] of ways) {
      expect(Math.min(...p.map((q) => q[2]))).toBeLessThan(4);
      const long = p.slice(1).reduce((m, q, i) => m + Math.hypot(...q.map((v, k) => v - p[i]![k]!)), 0);
      expect(long).toBeGreaterThan(40);
      expect(s.hyd.sections.get(id)?.length).toBeCloseTo(long, 0);
    }
  });
  it('splits the air between both units and leads the risers into the roof unit', () => {
    const b = s.design.building!;
    const { levels } = frameOf(b);
    const up = b.services!.runs.filter((x) => x.shape === 'duct' && x.pts.some((p) => p[2] + levels[b.storeys.findIndex((q) => q.id === x.storey)]! > roofLevel(b)!));
    expect(up.map((x) => x.sys).sort()).toEqual(['ABL', 'ZUL']);
    const unit = b.fixtures!.find((x) => x.kind === 'airUnit' && x.storey === ROOF_ID)!;
    for (const x of up) { expect(x.pts.at(-1)![1]).toBeCloseTo(unit.y - 1.05, 2); expect(s.services.near.get(x.id)?.has(unit.id)).toBe(true); }
    const seals = s.services.seals.filter((x) => x.storey === b.storeys.length);
    expect(seals.filter((x) => up.some((r) => r.id === x.run))).toHaveLength(2);
  });
  it('connects the collectors to the tank and brings hot water to the basins', () => {
    const loop = solarLoopOf(s.design, s.geo, s.sizes)!;
    expect(loop.gap).toBeNull();
    expect(s.design.building!.fixtures!.some((x) => x.kind === 'waterHeater')).toBe(false);
    const hot = s.design.building!.services!.runs.filter((x) => x.sys === 'PWH');
    expect(hot.filter((x) => x.pts.some((p, i) => i && Math.abs(p[2] - x.pts[i - 1]![2]) > 5))).toHaveLength(1);
    expect(s.design.building!.services!.runs.some((x) => x.sys === 'PWHC')).toBe(true);
  });
  it('keeps the walkways free and reports what stands on them', () => {
    expect(s.issues.some((x) => x.code === 'walkBlocked')).toBe(false);
    const f = roofOf(s.design)!.solar.find((x) => x.field.name === 'PV north-west')!.field;
    const bad = solve(editSolar(s.design, f.id, { y: f.y + 1.5 })!);
    expect(bad.issues.some((x) => x.code === 'walkBlocked' && x.target === f.id)).toBe(true);
  }, 30000);
  it('finds a unit that is moved onto the panels', () => {
    const unit = s.design.building!.fixtures!.find((x) => x.kind === 'airUnit' && x.storey === ROOF_ID)!;
    const bad = solve(moveFixture(s.design, ROOF_ID, unit.id, 51, 3.5)!);
    expect(hard(bad).some((c) => [c.a, c.b].includes(unit.id))).toBe(true);
  }, 30000);
  it('takes the units back to the garden and works without a roof part', () => {
    const back = outdoorOnRoof(s.design, false)!;
    expect(back.building!.outdoor!.roof).toBeUndefined();
    expect(outdoorOnRoof(setRoof(back, 'gable')!, true)).toBeNull();
    expect(roofPlant(setRoof(back, 'gable')!, 'en', { units: true, air: true, pv: true, thermal: true }).left).toEqual(['roofSmall']);
  });
  it('lays out the roof of an office building that was made without it', () => {
    const plain = officeBuilding('en', { floors: 2, roof: false }).design;
    expect(plain.building!.fixtures!.some((x) => x.storey === ROOF_ID && x.kind !== 'acOutdoor')).toBe(false);
    const r = roofPlant(plain, 'en', { units: true, air: true, pv: true, thermal: true });
    expect(r.left).toEqual(['roofNoTank']);
    const t = solve(r.design);
    expect(t.geo.bodies.find((x) => x.comp === 'gen')!.shape).toMatchObject({ type: 'box' });
    expect(hard(t)).toEqual([]);
  }, 60000);
  it('shows the equipment in the roof plan and in the IFC model', () => {
    const p = planOf(s, s.design.building!.storeys.length, 'en');
    expect(p.shapes.some((x) => x.id === 'gen')).toBe(true);
    expect(p.shapes.filter((x) => x.layer === 'SUPPLY').length).toBeGreaterThan(0);
    const ifc = exportIfc(s, { id: 'x', name: 'x', author: '' }, 'en');
    expect(ifc).toContain('Steel frame on the roof');
    expect(ifc).toContain('Shaft head');
  });
  it('counts a cable to the roof', () => {
    const b = s.design.building!;
    expect(editFixtures(s.design, [b.fixtures!.find((x) => x.storey === ROOF_ID)!.id], { name: 'x' })).not.toBeNull();
    expect(s.extras.some((x) => x.tag === 'cable-power' && x.storey === b.storeys.length)).toBe(true);
  });
});
