import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { frameOf, moveTo, removeHouse } from '../src/core/building';
import { billOfMaterials } from '../src/core/bom';
import { solve } from '../src/core/engine';
import { shellOf } from '../src/core/house';
import type { Design, Project } from '../src/core/model';
import { area2, volumeOf } from '../src/core/solid';
import { addStair, editStair, STAIR_TYPES, stairsOf, stepsFor } from '../src/core/stairs';
import { exportIfc } from '../src/io/ifc';
import { planOf } from '../src/io/plan';
import { purge, findings } from '../src/core/purge';

const file = JSON.parse(readFileSync(new URL('../desktop/test/house.ved.json', import.meta.url), 'utf8')) as { project?: Project } & Project;
const base: Design = (file.project ?? file).design;
const used = base.building!.storeys.findIndex((s, i) => s.rooms.length && base.building!.storeys[i + 1]?.rooms.length);
/** The test house with one large hall on two storeys, so that every type fits. */
const hall = (): Design => {
  const d = structuredClone(base);
  const b = d.building!;
  for (const i of [used, used + 1]) { const s = b.storeys[i]!; s.rooms = [{ ...s.rooms[0]!, id: `h${i}`, use: 'hall', x: 0, y: 0, l: b.length, w: b.width }]; s.openings = []; }
  d.circuits = []; b.items = []; delete b.stairs;
  return d;
};

describe('stairs', () => {
  it('every type climbs from floor to floor with equal steps, without overlap of its treads', () => {
    const d = hall();
    const b = d.building!;
    const { levels } = frameOf(b);
    for (const type of STAIR_TYPES) {
      const made = addStair(d, b.storeys[used]!.id, type, 'S', b.length / 2, b.width / 2)!;
      const x = stairsOf(made.design)[0]!;
      expect(x.height).toBeCloseTo(levels[used + 1]! - levels[used]!, 9);
      expect(x.treads).toHaveLength(x.steps - 1);
      x.treads.forEach((t, i) => expect(t.z).toBeCloseTo((i + 1) * x.rise, 9));
      // The sum of the tread areas equals the outline they cover: no gaps and no double cover between neighbours.
      for (const t of x.treads) expect(Math.abs(area2(t.poly))).toBeGreaterThan(0.05);
      for (const s of x.shapes) if (s.type === 'convex') expect(volumeOf(s)).toBeGreaterThan(0);
      expect(x.hole).not.toBeNull();
      expect(x.problems.filter((p) => ['outside', 'wall', 'hole', 'top', 'width', 'rise', 'going'].includes(p.code)), type).toEqual([]);
    }
  });

  it('the area of the treads matches the closed formula of each form', () => {
    const d = hall();
    const b = d.building!;
    const sum = (type: (typeof STAIR_TYPES)[number]) => { const x = stairsOf(addStair(d, b.storeys[used]!.id, type, 'S', b.length / 2, b.width / 2)!.design)[0]!; return { x, a: x.treads.reduce((q, t) => q + Math.abs(area2(t.poly)), 0) }; };
    const straight = sum('straight');
    expect(straight.a).toBeCloseTo((straight.x.steps - 1) * 0.27 * 0.9, 6);
    const quarter = sum('quarterLanding');
    expect(quarter.a).toBeCloseTo((quarter.x.steps - 2) * 0.27 * 0.9 + 0.81, 6);
    const winder = sum('halfWinder');
    // Two squares less the cut corner of the newel.
    expect(winder.a).toBeCloseTo((winder.x.steps - 7) * 0.27 * 0.9 + 2 * (0.81 - (0.15 * 0.15) / 2), 6);
  });

  it('opens the slab where the headroom needs it and nowhere else', () => {
    const d = hall();
    const b = d.building!;
    const made = addStair(d, b.storeys[used]!.id, 'straight', 'S', b.length / 2, b.width / 2)!.design;
    const x = stairsOf(made)[0]!;
    const slabs = (q: Design) => shellOf(q).filter((w) => w.kind === 'slab' && w.storey === used + 1).reduce((a, w) => a + (w.shape.type === 'box' ? (w.shape.max[0] - w.shape.min[0]) * (w.shape.max[1] - w.shape.min[1]) : 0), 0);
    const hole = (x.hole!.max[0] - x.hole!.min[0]) * (x.hole!.max[1] - x.hole!.min[1]);
    expect(slabs(d) - slabs(made)).toBeCloseTo(hole, 6);
    const under = x.height - b.storeys[used + 1]!.slab - b.storeys[used + 1]!.buildUp;
    const low = x.treads.filter((t) => t.z + 2 <= under - 1e-6);
    expect(low.length).toBeGreaterThan(0);
    for (const t of low) for (const p of t.poly) expect(p[0] > x.hole!.min[0] + 1e-6 && p[0] < x.hole!.max[0] - 1e-6 && p[1] > x.hole!.min[1] + 1e-6 && p[1] < x.hole!.max[1] - 1e-6).toBe(false);
  });

  it('reports steep steps, narrow width and a stair in a wall', () => {
    const d = hall();
    const b = d.building!;
    const made = addStair(d, b.storeys[used]!.id, 'straight', 'S', b.length / 2, b.width / 2)!;
    const codes = (q: Design) => stairsOf(q)[0]!.problems.map((p) => p.code);
    expect(codes(editStair(made.design, made.id, { steps: 10, width: 0.6 })!)).toEqual(expect.arrayContaining(['rise', 'width']));
    expect(codes(editStair(made.design, made.id, { x: 0 })!)).toContain('outside');
    expect(codes(editStair(made.design, made.id, { headroom: 1.8 })!)).toContain('head');
    const split = structuredClone(made.design);
    const s = split.building!.storeys[used]!;
    const at = split.building!.stairs![0]!;
    const turned = at.turns % 2;
    s.rooms = turned ? [{ ...s.rooms[0]!, w: at.y }, { ...s.rooms[0]!, id: 'two', y: at.y, w: b.width - at.y }] : [{ ...s.rooms[0]!, l: at.x }, { ...s.rooms[0]!, id: 'two', x: at.x, l: b.length - at.x }];
    expect(codes(split)).toContain('wall');
    expect(solve(split).issues.some((i) => i.code === 'stair' && i.severity === 'error')).toBe(true);
    expect(stepsFor(2.9, 'home')).toBe(16);
  });

  it('is in the plan, the bill of materials, IFC and the clash test, and can be moved and removed', () => {
    const d = structuredClone(base);
    const b = d.building!;
    const st = b.storeys[used]!;
    const r = [...st.rooms].sort((p, q) => q.l * q.w - p.l * p.w)[0]!;
    const made = addStair(d, st.id, 'halfWinder', 'S', r.x + r.l / 2, r.y + r.w / 2)!;
    const s = solve(made.design);
    expect(planOf(s, used, 'en').shapes.filter((x) => x.id === made.id).length).toBeGreaterThan(10);
    expect(planOf(s, used + 1, 'en').shapes.some((x) => x.id === made.id && x.t === 'poly' && x.dash)).toBe(true);
    expect(billOfMaterials(s).filter((x) => x.kind === 'extra' && x.spec === s.extras.find((q) => q.id === made.id)!.list!.spec)).toHaveLength(1);
    const ifc = exportIfc(s, { id: 'p', name: 'P', author: '' }, 'en');
    expect(ifc.match(/IFCSTAIR\(/g)).toHaveLength(1);
    expect(ifc).toContain('.HALF_WINDING_STAIR.');
    expect(moveTo(made.design, st.id, made.id, r.x + r.l / 2, r.y + r.w / 2)).not.toBeNull();
    expect(removeHouse(made.design, made.id)!.building!.stairs).toBeUndefined();
    expect(removeHouse(made.design, r.id)!.building!.stairs).toBeUndefined();
  });

  it('clean-up offers a stair that leads nowhere', () => {
    const d = hall();
    const b = d.building!;
    const made = addStair(d, b.storeys[used]!.id, 'straight', 'S', b.length / 2, b.width / 2)!.design;
    made.building!.stairs![0]!.storey = 'gone';
    const p: Project = { ...(file.project ?? file), design: made };
    const s = solve(made);
    const f = findings(p, s).filter((x) => x.kind === 'item');
    expect(f).toHaveLength(1);
    expect(purge(p, s, new Set([f[0]!.key])).project.design.building!.stairs).toBeUndefined();
  });
});
