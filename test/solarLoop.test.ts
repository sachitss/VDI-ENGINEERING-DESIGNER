import { describe, expect, it } from 'vitest';
import { billOfMaterials } from '../src/core/bom';
import { removeHouse } from '../src/core/building';
import { solve } from '../src/core/engine';
import { fluidAt, freezing } from '../src/core/fluid';
import type { Design, RoofType } from '../src/core/model';
import { findings, purge } from '../src/core/purge';
import { addSolar, editRoof, editSolar, roofOf, ROOF_TYPES, setRoof } from '../src/core/roof';
import { editLoop, LOOP_ID, newLoop, setLoop, solarLoopOf, tanksOf } from '../src/core/solarLoop';
import { exportIfc } from '../src/io/ifc';
import { sampleHouse } from './house';

const plain = sampleHouse();
const roofed = (type: RoofType, open = false): Design => { const d = editRoof(setRoof(plain, type)!, { pitch: type === 'flat' ? 2 : 38, open })!; return addSolar(d, 'thermal', 'ST', d.building!.length / 2, d.building!.width * 0.7, { rows: 1, cols: 2, upright: true })!.design; };
const looped = (d: Design) => setLoop(d, newLoop(tanksOf(d)[0]!.id))!;
const loopOf = (d: Design) => { const s = solve(d); return { s, x: solarLoopOf(s.design, s.geo, s.sizes)! }; };
const gable = looped(roofed('gable'));

describe('solar circuit', () => {
  it('reads the glycol table and gets thicker and heavier with more glycol', () => {
    expect(fluidAt(40, 40)).toMatchObject({ rho: 1020.06, cp: 3.7708 });
    expect(fluidAt(40, 40).mu).toBeCloseTo(0.002141, 8);
    for (const t of [0, 13, 55, 99, 100, 130]) for (const [a, b] of [[0, 30], [30, 40], [40, 50]] as const) { expect(fluidAt(b, t).mu).toBeGreaterThan(fluidAt(a, t).mu); expect(fluidAt(b, t).rho).toBeGreaterThan(fluidAt(a, t).rho); expect(freezing(b)).toBeLessThan(freezing(a)); }
  });
  it.each(ROOF_TYPES.flatMap((t) => [[t, false], [t, true]] as const))('joins collector, station and tank without a gap: %s, open %s', (type, open) => {
    const { s, x } = loopOf(looped(roofed(type, open)));
    expect(x.gap).toBeNull();
    const roof = roofOf(s.design)!;
    for (const side of ['s', 'r'] as const) {
      const list = x.pipes.filter((p) => p.side === side);
      // Down on the hot side, up on the cold side: every piece starts where another one ends.
      const run = side === 's' ? [`roof-s-`, 'shaft-s', 'home-s', 'tank-s'] : ['tank-r', 'home-r', 'shaft-r', `roof-r-`];
      const order = run.flatMap((k) => { const l = list.filter((p) => p.key.startsWith(k)); return k === 'shaft-s' ? l.sort((a, b) => b.storey - a.storey) : k === 'shaft-r' ? l.sort((a, b) => a.storey - b.storey) : l; });
      expect(order).toHaveLength(list.length);
      for (let i = 1; i < order.length; i++) { const [a, b] = [order[i - 1]!.pts.at(-1)!, order[i]!.pts[0]!]; if (!order[i]!.key.startsWith('home') && !order[i - 1]!.key.startsWith('home')) expect(Math.hypot(...a.map((v, k) => v - b[k]!)), `${order[i - 1]!.key} ${order[i]!.key}`).toBeLessThan(i === run.length ? 1 : 0.001); }
      for (const p of list) for (let i = 1; i < p.pts.length; i++) expect(p.pts[i]!.filter((v, k) => Math.abs(v - p.pts[i - 1]![k]!) > 1e-6).length).toBeLessThan(2);
      const head = side === 's' ? order[0]!.pts[0]! : order.at(-1)!.pts.at(-1)!;
      expect(head[2]).toBeGreaterThan(roof.under(head[0], head[1])!);
    }
    // The supply leaves above the point where the return enters.
    const [hot, cold] = [x.pipes.find((p) => p.key.startsWith('roof-s'))!.pts[0]!, x.pipes.find((p) => p.key.startsWith('roof-r'))!.pts.at(-1)!];
    expect(hot[2]).toBeGreaterThan(cold[2]);
  });
  it('sizes the pipe and calls the head a minimum while losses are missing', () => {
    const d = editSolar(gable, gable.building!.roof!.solar[0]!.id, { rated: 2.3 })!;
    const { s, x } = loopOf(d);
    expect(x).toMatchObject({ area: 4.6, known: true, size: { dn: 15 }, missing: ['coilKpa', 'fieldKpa', 'stationKpa'] });
    expect(x.volume * 1000).toBeCloseTo(4.6 * 40, 6);
    expect(s.issues.map((i) => i.code)).toEqual(expect.arrayContaining(['loopLoss', 'loopLimits']));
    expect(s.issues.some((i) => i.code === 'solarLoose')).toBe(false);
    const full = loopOf(editLoop(d, { coilKpa: 5, fieldKpa: 3, stationKpa: 12 })!);
    expect(full.x.sumKpa).toBeCloseTo(full.x.pipesKpa + 20, 9);
    expect(full.s.issues.some((i) => i.code === 'loopLoss')).toBe(false);
    // Both turbulent. At a low flow glycol stays laminar and can lose less than water.
    const fast = (glycol: 0 | 40) => loopOf(editLoop(d, { glycol, flow: 120 })!).x.pipesKpa;
    expect(fast(0)).toBeLessThan(fast(40));
  });
  it('leaves the heating as it is', () => {
    const [a, b] = [solve(roofed('gable')), solve(gable)];
    expect(b.hyd).toEqual(a.hyd); expect(b.flows).toEqual(a.flows);
    expect(b.clashes.filter((c) => c.kind === 'hard' && (c.a === LOOP_ID || c.b === LOOP_ID))).toEqual([]);
  });
  it('shares the flow between two fields by area', () => {
    const two = addSolar(gable, 'thermal', 'ST 2', 2, gable.building!.width * 0.7, { rows: 1, cols: 1, upright: true })!.design;
    const { s, x } = loopOf(two);
    const parts = x.pipes.filter((p) => p.key.startsWith('roof-s'));
    expect(parts).toHaveLength(2);
    expect(parts.reduce((m, p) => m + p.mass, 0)).toBeCloseTo(x.mass, 6);
    expect(s.issues.some((i) => i.code === 'loopFields')).toBe(true);
  });
  it('says what is missing instead of drawing a pipe', () => {
    const gap = (d: Design) => { const { s, x } = loopOf(d); expect(s.extras.some((e) => e.id === LOOP_ID)).toBe(false); return x.gap; };
    expect(gap(removeHouse(gable, 'shaft')!)).toBe('shaft');
    expect(gap(removeHouse(gable, gable.building!.roof!.solar[0]!.id)!)).toBe('field');
    const lost = editLoop(gable, { tank: 'x.y' })!;
    expect(gap(lost)).toBe('tank');
    const p = { design: lost, revisions: [] } as unknown as Parameters<typeof findings>[0];
    const f = findings(p, solve(lost)).filter((q) => q.kind === 'solarLoop');
    expect(f).toHaveLength(1);
    expect(purge(p, solve(lost), new Set([f[0]!.key])).project.design.building!.solarLoop).toBeUndefined();
    expect(removeHouse(gable, LOOP_ID)!.building!.solarLoop).toBeUndefined();
  });
  it('is in the bill of materials and in IFC', () => {
    const { s, x } = loopOf(gable);
    const b = billOfMaterials(s);
    const pipe = b.filter((r) => JSON.stringify(r).includes('Pipe, solar circuit'));
    expect(pipe.reduce((m, r) => m + r.qty, 0)).toBeCloseTo(x.length, 6);
    expect(b.some((r) => JSON.stringify(r).includes('Solar pump'))).toBe(true);
    expect(exportIfc(s, { id: 'p', name: 'P', author: 'a' }, 'en')).toContain('Solar station');
  });
});
