import { describe, expect, it } from 'vitest';
import { billOfMaterials } from '../src/core/bom';
import { segmentDistance } from '../src/core/clash';
import { solve } from '../src/core/engine';
import { density, viscosity } from '../src/core/fluid';
import { kvLoss, operatingPoint } from '../src/core/hydraulics';
import { flowState, frictionFactor } from '../src/core/sizing';
import { circuitTemplate, heatingDistributor } from '../src/core/template';

const base = () => heatingDistributor('en');
const known = () => { const d = base(); d.plant.generatorDpKpa = 20; d.circuits.forEach((c) => c.consumers.forEach((u) => { u.dpKpa = 10; })); return d; };

describe('physics', () => {
  it('matches tabulated water properties', () => {
    expect(density(20)).toBeCloseTo(998.2, 1);
    expect(density(60)).toBeCloseTo(983.2, 1);
    expect(viscosity(20) * 1e3).toBeCloseTo(1.0, 1);
    expect(viscosity(60) * 1e3).toBeCloseTo(0.466, 1);
  });
  it('friction factor: laminar, Moody chart point, continuous transition', () => {
    expect(frictionFactor(1000, 0)).toBeCloseTo(0.064, 6);
    expect(frictionFactor(1e5, 0.001)).toBeCloseTo(0.0222, 3); // Moody chart
    expect(frictionFactor(2320.01, 0.001)).toBeCloseTo(frictionFactor(2319.99, 0.001), 4);
    expect(frictionFactor(4000.01, 0.001)).toBeCloseTo(frictionFactor(3999.99, 0.001), 4);
  });
  it('gradient equals an independent hand calculation', () => {
    // DN 25 steel, 1000 kg/h, 60 °C: v = 0.485 m/s
    const s = flowState(1000, 60, 27.3, 0.045);
    expect(s.v).toBeCloseTo(1000 / 983.2 / 3600 / (Math.PI / 4 * 0.0273 ** 2), 3);
    expect(s.gradient).toBeCloseTo(s.lambda / 0.0273 * 983.2 / 2 * s.v ** 2, 0);
  });
  it('kv definition: kv m³/h of water gives 1 bar', () => expect(kvLoss(4, 4, 1000)).toBeCloseTo(100, 6));
  it('finds the pump operating point', () => {
    const op = operatingPoint([[0, 6], [2, 5], [4, 2]], 2, 4)!;
    expect(op.sufficient).toBe(true);
    expect(op.headM).toBeCloseTo((op.volume / 2) ** 2 * 4, 3);
    expect(operatingPoint([[0, 3], [4, 1]], 2, 4)!.sufficient).toBe(false);
  });
});

describe('plant', () => {
  it('conserves mass at every node', () => {
    const s = solve(base());
    const bal = new Map<string, number>();
    for (const p of s.net.pipes.values()) {
      const m = s.flows.pipes.get(p.id)!.mass;
      bal.set(p.from.c, (bal.get(p.from.c) ?? 0) - m);
      bal.set(p.to.c, (bal.get(p.to.c) ?? 0) + m);
    }
    for (const [id, b] of bal) expect(Math.abs(b), id).toBeLessThan(1e-6);
  });
  it('conserves energy across the decoupler, also with excess secondary flow', () => {
    for (const spread of [5, 8, 20]) {
      const d = base(); d.plant.generatorSpread = spread; d.plant.generatorSupplyT = 65;
      const { flows: f } = solve(d);
      const q = (m: number, dt: number) => m * 4.19 * dt / 3600;
      expect(q(f.generatorMass, 65 - f.generatorReturnT)).toBeCloseTo(f.totalKw, 3);
    }
  });
  it('mixing ratio gives the circuit supply temperature', () => {
    const s = solve(base());
    const c = s.design.circuits[1]!;
    const r = s.flows.circuits.get(c.id)!.ratio;
    expect(r * s.flows.headerSupplyT + (1 - r) * c.returnT).toBeCloseTo(c.supplyT, 6);
  });
  it('all balanced consumer loops of a circuit end at the same pressure', () => {
    const s = solve(known());
    const c = s.design.circuits[0]!;
    const sums = c.consumers.map((u) => { const r = s.hyd.consumers.get(`${c.id}.${u.id}`)!; return r.loop.value! + r.excess; });
    expect(Math.max(...sums) - Math.min(...sums)).toBeLessThan(1e-9);
    expect(s.hyd.consumers.get(`${c.id}.u0`)!.excess).toBeGreaterThan(s.hyd.consumers.get(`${c.id}.u1`)!.excess);
  });
  it('reverse return narrows the imbalance for equal consumers', () => {
    const spreadOf = (type: 'direct' | 'reverse') => {
      const d = known(); const c = circuitTemplate('radiator', 'R', [10, 10, 10, 10]);
      c.returnType = type; c.consumers.forEach((u) => { u.dpKpa = 5; }); d.circuits = [c];
      const s = solve(d); return Math.max(...c.consumers.map((u) => s.hyd.consumers.get(`${c.id}.${u.id}`)!.excess));
    };
    expect(spreadOf('reverse')).toBeLessThan(spreadOf('direct') / 2);
  });
  it('unknown losses are reported as missing, never silently zero', () => {
    const s = solve(base());
    for (const p of s.hyd.pumps.values()) expect(p.dp.quality).toBe('missing');
    expect(s.issues.some((i) => i.code === 'missingConsumerDp')).toBe(true);
    for (const p of solve(known()).hyd.pumps.values()) expect(p.dp.quality).toBe('estimate');
  });
  it('respects the sizing rules', () => {
    const s = solve(base());
    for (const x of s.hyd.sections.values()) { expect(x.v).toBeLessThanOrEqual(1); expect(x.gradient).toBeLessThanOrEqual(100); }
  });
});

describe('geometry and checks', () => {
  it('routes are orthogonal and join the placed ports', () => {
    const s = solve(base());
    for (const [id, r] of s.geo.routes) for (let i = 1; i < r.length; i++) {
      const moved = [0, 1, 2].filter((k) => Math.abs(r[i]![k]! - r[i - 1]![k]!) > 1e-6);
      expect(moved.length, id).toBe(1);
    }
    expect([...s.net.pipes.values()].filter((p) => p.length === null).every((p) => s.geo.routes.has(p.id))).toBe(true);
  });
  it.each([1, 2, 4, 8])('generated layout with %i circuits is free of clashes', (n) => {
    for (const load of [5, 60]) for (const decoupling of ['separator', 'buffer'] as const) {
      const d = base(); d.plant.decoupling = decoupling; d.plant.generatorKw = 1000;
      d.circuits = Array.from({ length: n }, (_, i) => circuitTemplate(i % 2 ? 'ahu' : 'radiator', `C${i}`, [load, load]));
      expect(solve(d).clashes).toEqual([]);
    }
  });
  it('finds a beam that crosses the pipes', () => {
    const d = base(); const x = solve(d).geo.routes.get(`hs.o0>${d.circuits[0]!.id}.s.shutoff0.in`)![0]![0];
    d.room.beams = [{ id: 'b1', x, width: 0.3, drop: d.room.height - 1.5 }];
    expect(solve(d).issues.some((i) => i.code === 'clash')).toBe(true);
  });
  it('segment distance', () => expect(segmentDistance([0, 0, 0], [1, 0, 0], [0.5, -1, 2], [0.5, 1, 2]).d).toBeCloseTo(2));
  it('detects assembly mistakes', () => {
    const d = base(); const c = d.circuits[0]!;
    c.ret = c.ret.filter((x) => x.kind !== 'bypassTee');
    d.plant.supply = d.plant.supply.filter((x) => x.kind !== 'safety');
    d.circuits[1]!.supply.sort((a, b) => (a.kind === 'pump' ? -1 : b.kind === 'pump' ? 1 : 0));
    const codes = solve(d).issues.map((i) => i.code);
    expect(codes).toEqual(expect.arrayContaining(['noBypass', 'noSafetyValve', 'pumpBeforeValve']));
  });
  it('bill of materials counts every component once', () => {
    const s = solve(base());
    const n = billOfMaterials(s).filter((r) => r.group === 'equipment').reduce((a, r) => a + r.qty, 0);
    expect(n).toBe([...s.net.components.values()].filter((c) => !['tee', 'bypassTee'].includes(c.kind)).length);
  });
  it('is deterministic', () => {
    const d = base();
    expect(solve(d).hyd).toEqual(solve(structuredClone(d)).hyd);
  });
});
