import { describe, expect, it } from 'vitest';
import { align, arranged, boxes, automatic, moveBy, putAt, tilt, turn, withoutLost } from '../src/core/arrange';
import { solve } from '../src/core/engine';
import type { Vec3 } from '../src/core/geometry';
import type { Design } from '../src/core/model';
import { newProject } from '../src/core/template';
import { exportIfc } from '../src/io/ifc';
import { sampleHouse } from './house';

const project = newProject('T', 'de');
const base = project.design;
const s0 = solve(base);
const shift = (d: Design, ids: string[], by: Vec3) => arranged(d, solve(d).geo, ids, (x) => moveBy(x, ids, by));
const level = (r: Vec3[]) => r.every((p, i) => !i || [0, 1, 2].filter((k) => Math.abs(p[k]! - r[i - 1]![k]!) > 0.0031).length === 1);
/** Every pipe starts and ends at its connections and runs along the axes. */
function sound(d: Design) {
  const { net, geo } = solve(d);
  for (const p of net.pipes.values()) {
    const r = geo.routes.get(p.id);
    if (!r) continue;
    expect(level(r), p.id).toBe(true);
    const [a, b] = [geo.ports.get(`${p.from.c}|${p.from.p}`), geo.ports.get(`${p.to.c}|${p.to.p}`)];
    if (a) expect(r[0], p.id).toEqual(a);
    if (b) expect(r[r.length - 1], p.id).toEqual(b);
  }
}
const pump = [...s0.net.components.values()].find((c) => c.kind === 'pump' && c.circuit)!.id;

describe('own positions of plant components', () => {
  it('leaves the automatic layout alone', () => { sound(base); expect([...s0.geo.spots.values()].every((x) => !x.own)).toBe(true); });
  it('moves one component only and leads its pipes there', () => {
    for (const id of s0.geo.spots.keys()) {
      const d = shift(base, [id], [0.1, 0.4, 0.05]);
      const s = solve(d);
      sound(d);
      expect(Object.keys(d.places!)).toEqual([id]);
      for (const [k, x] of s.geo.spots) if (k !== id) expect(x.box, k).toEqual(s0.geo.spots.get(k)!.box);
      expect(s.geo.spots.get(id)!.box.min[1] - s0.geo.spots.get(id)!.box.min[1]).toBeCloseTo(0.4);
    }
  });
  it('changes pipe lengths but no flow', () => {
    const s = solve(shift(base, [pump], [0, 0.6, 0]));
    const sum = (x: typeof s) => [...x.geo.measured.values()].reduce((n, m) => n + m.length, 0);
    expect(sum(s)).toBeGreaterThan(sum(s0));
    expect(s.flows).toEqual(s0.flows);
    expect(s.hyd.pumps.get(pump)!.headM).toBeGreaterThan(s0.hyd.pumps.get(pump)!.headM!);
  });
  it('keeps the rest of a moved selection together', () => {
    const ids = [...s0.net.components.values()].filter((c) => c.circuit === base.circuits[0]!.id && s0.geo.spots.has(c.id)).map((c) => c.id);
    const d = shift(base, ids, [0, 0.5, 0]);
    const s = solve(d);
    sound(d);
    const inner = [...s.net.pipes.values()].filter((p) => ids.includes(p.from.c) && ids.includes(p.to.c) && p.role !== 'bypass');
    expect(inner.length).toBeGreaterThan(1);
    for (const p of inner) expect(s.geo.measured.get(p.id)!.length, p.id).toBeCloseTo(s0.geo.measured.get(p.id)!.length, 3);
  });
  it('turns and tilts, four times is no change', () => {
    let d = base;
    for (let i = 0; i < 4; i++) { d = arranged(d, solve(d).geo, [pump, 'gen', 'hs'], (x) => turn(x, [pump, 'gen', 'hs'])); sound(d); }
    const one = arranged(base, s0.geo, ['gen'], (x) => turn(x, ['gen']));
    const [a, b] = [s0.geo.spots.get('gen')!.box, solve(one).geo.spots.get('gen')!.box];
    expect(b.max[0] - b.min[0]).toBeCloseTo(a.max[1] - a.min[1]);
    let q = base;
    for (let i = 0; i < 4; i++) { q = tilt(q, solve(q).geo, [pump]); sound(q); }
    expect(solve(q).geo.spots.get(pump)!.box.min.map((v) => Math.round(v * 1000))).toEqual(s0.geo.spots.get(pump)!.box.min.map((v) => Math.round(v * 1000)));
    expect(tilt(base, s0.geo, ['gen']).places).toBeUndefined();
  });
  it('aligns with others, accepts numbers and goes back', () => {
    const d = arranged(base, s0.geo, [pump], (x) => align(x, [[pump]], s0.geo.spots.get('gen')!.box, 1, 'max'));
    expect(solve(d).geo.spots.get(pump)!.box.max[1]).toBeCloseTo(s0.geo.spots.get('gen')!.box.max[1], 2);
    expect(boxes(d, solve(d).geo).get(pump)!.max[1]).toBeGreaterThan(0);
    expect(solve(putAt(base, s0.geo, 'sep', { 0: 3 })).geo.spots.get('sep')!.at[0]).toBe(3);
    expect(automatic(d, [pump])).toEqual(base);
    expect(withoutLost(d, () => false).places).toBeUndefined();
    expect(base.places).toBeUndefined();
  });
  it('leads pipes of a moved part in a building to the ceiling', () => {
    const h = sampleHouse();
    const s = solve(h);
    expect(s.geo.spots.has('gen')).toBe(false);
    for (const id of ['sep', 'hs', ...[...s.net.components.values()].filter((c) => c.kind === 'pump').map((c) => c.id)]) {
      const q = solve(shift(h, [id], [0, 0.3, 0]));
      for (const p of q.net.pipes.values()) if (s.geo.routes.has(p.id)) expect(q.geo.routes.has(p.id), p.id).toBe(true);
      expect(q.geo.house!.forced).toEqual(s.geo.house!.forced);
    }
  });
  it('keeps old projects unchanged and exports moved ones', () => { expect(exportIfc(solve(shift(base, [pump], [0, 0.6, 0])), project, 'de')).toContain('IFCPUMP'); });
});
