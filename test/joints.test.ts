import { describe, expect, it } from 'vitest';
import { assignProduct } from '../src/core/edit';
import { solve } from '../src/core/engine';
import { heatingJoints } from '../src/core/joints';
import type { ProductShape, ProductSnapshot, ShapePort } from '../src/core/model';
import { heatingDistributor } from '../src/core/template';

const port = (o: [number, number, number], d: [number, number, number], flow: ShapePort['flow']): ShapePort => ({ o, d, flow });
const product = (key: string, props: Record<string, number>, shape: Partial<ProductShape>): ProductSnapshot => ({
  key, manufacturer: 'Test', part: 2, series: '', name: key, articleNo: key, props: Object.fromEntries(Object.entries(props).map(([k, value]) => [k, { value, field: '' }])),
  source: { file: 'test', dataDate: '', productId: 0, variant: 0, status: '', qa: '' }, shape: { geometry: '1', ports: [], ...shape },
}) as unknown as ProductSnapshot;
const valve = (l: number) => product(`v${l}`, { length: l, dn: 25 }, { ports: [port([0, 0, 0], [-1, 0, 0], 'in'), port([l, 0, 0], [1, 0, 0], 'out')], axis: { a: [0, 0, 0], b: [l, 0, 0], side: [0, 1, 0] } });
const far = (a: readonly number[], b: readonly number[]) => Math.hypot(...a.map((v, k) => v - b[k]!));

describe('pipes meet the connections of assigned products', () => {
  const base = heatingDistributor('en');
  const plain = solve(base);
  it('at every in-line component, the last one of a row included', () => {
    for (const c of plain.net.components.values()) {
      if (!c.chainItem || !plain.geo.ports.has(`${c.id}|in`)) continue;
      const s = solve(assignProduct(base, c.id, valve(95)));
      const [a, b] = [s.geo.ports.get(`${c.id}|in`)!, s.geo.ports.get(`${c.id}|out`)!];
      expect(far(a, b), c.id).toBeCloseTo(0.095, 6);
      for (const p of s.net.pipes.values()) {
        const r = s.geo.routes.get(p.id);
        if (r && p.from.c === c.id && p.from.p === 'out') expect(far(r[0]!, b)).toBeLessThan(0.002);
        if (r && p.to.c === c.id && p.to.p === 'in') expect(far(r[r.length - 1]!, a)).toBeLessThan(0.002);
      }
    }
  });
  it('at the third connection of a mixing valve', () => {
    const id = [...plain.net.components.values()].find((c) => c.kind === 'mix3')!.id;
    const s = solve(assignProduct(base, id, product('m', { length: 100, dn: 32 }, {
      ports: [port([0, 0, 0], [-1, 0, 0], 'in'), port([100, 0, 0], [1, 0, 0], 'out'), port([40, 0, -60], [0, 0, -1], 'in')], axis: { a: [0, 0, 0], b: [100, 0, 0], side: [0, 1, 0], branch: [0, 0, -1] },
    })));
    const [a, b] = [s.geo.ports.get(`${id}|a`)!, s.geo.ports.get(`${id}|b`)!];
    expect(b[0] - a[0]).toBeCloseTo(0.06, 6);
    expect(b[2] - a[2]).toBeCloseTo(0.04, 6);
    const pipe = [...s.net.pipes.values()].find((p) => p.to.c === id && p.to.p === 'b')!;
    expect(far(s.geo.routes.get(pipe.id)!.at(-1)!, b)).toBeLessThan(0.002);
  });
  const boiler = product('g', { length: 600, width: 500, height: 1200 }, {
    box: { min: [-300, -500, 0], max: [300, 0, 1200] },
    ports: [port([0, -200, 1200], [0, 0, 1], 'out'), port([0, -200, 1190], [0, 0, 1], 'in'), port([-100, 0, 900], [0, 1, 0], 'out'), port([100, 0, 900], [0, 1, 0], 'out'), port([-100, 0, 300], [0, 1, 0], 'in')],
  });
  it('at the generator, without its flue, and says when it had to guess', () => {
    const d = assignProduct(base, 'gen', boiler);
    expect(heatingJoints(d.overrides.gen)).toEqual({ out: 2, in: 4, sure: false });
    const s = solve(d);
    expect(s.issues.some((x) => x.code === 'generatorJoints')).toBe(true);
    // Seen from above the back of the generator is at the smaller y.
    const g = s.geo.bodies.find((b) => b.comp === 'gen')!.shape as { min: number[] };
    expect(s.geo.ports.get('gen|out')!.map((v, k) => Math.round((v - g.min[k]!) * 1000))).toEqual([200, 0, 900]);
    for (const [port, pick] of [['out', 0], ['in', -1]] as const) {
      const p = [...s.net.pipes.values()].find((x) => (port === 'out' ? x.from : x.to).c === 'gen')!;
      expect(far(s.geo.routes.get(p.id)!.at(pick)!, s.geo.ports.get(`gen|${port}`)!)).toBeLessThan(0.002);
    }
    const chosen = solve({ ...d, overrides: { ...d.overrides, gen: { ...d.overrides.gen, joints: { out: 3, in: 4 } } } });
    expect(chosen.issues.some((x) => x.code === 'generatorJoints')).toBe(false);
    expect(chosen.geo.ports.get('gen|out')![0] - s.geo.ports.get('gen|out')![0]).toBeCloseTo(0.2, 6);
    expect(assignProduct(chosen.design, 'gen', { ...boiler, key: 'other' }).overrides.gen!.joints).toBeUndefined();
  });
  it('and connected pipes stay when a free product is changed', () => {
    const box = { min: [-200, -200, 0] as [number, number, number], max: [200, 0, 800] as [number, number, number] };
    const tank = (key: string, ports: ShapePort[]) => product(key, {}, { box, ports });
    const [x, y] = [tank('x', [port([0, 0, 100], [0, 1, 0], 'in'), port([0, 0, 200], [0, 1, 0], ''), port([0, 0, 700], [0, 1, 0], 'out')]), tank('y', [port([0, 0, 650], [0, 1, 0], 'out')])];
    const free = (id: string, at: number) => ({ id, product: x, x: at, y: 3, z: 0, turns: 0 as const, box, basis: 'catalogue' as const });
    const d = { ...base, free: [free('free:1', 1), free('free:2', 3)], links: [{ id: 'l1', name: 'L', sys: 'WEV', dn: null, a: { id: 'free:1', port: 'p2' }, b: { id: 'free:2', port: 'p2' } }, { id: 'l2', name: 'L', sys: 'WER', dn: null, a: { id: 'free:1', port: 'p0' }, b: { id: 'free:2', port: 'p0' } }] };
    const next = assignProduct(d, 'free:1', y);
    expect(next.links![0]!.a.port).toBe('p0');
    const count = (q: typeof d) => solve(q).extras.filter((e) => e.trade === 'link' && e.line).length;
    expect(count(next as typeof d)).toBe(count(d));
  });
});

describe('tanks', () => {
  const side = [716, 556, 236].flatMap((z) => [port([320, -311, z], [1, 0, 0], ''), port([-320, -311, z], [-1, 0, 0], '')]);
  const buffer = product('buffer', { length: 640, width: 391 }, { ports: side, box: { min: [-330, -725, -15], max: [330, 0, 912] } });
  it('take size and side connections from the drawing', () => {
    const base = heatingDistributor('en');
    base.plant.decoupling = 'buffer';
    const s = solve(assignProduct(base, 'sep', buffer));
    const body = s.geo.bodies.find((b) => b.comp === 'sep')!;
    expect(body.basis).toBe('catalogue');
    if (body.shape.type !== 'cyl') throw new Error('not a cylinder');
    expect(body.shape.b[2] - body.shape.a[2]).toBeCloseTo(0.927, 6);
    expect(body.shape.r).toBeCloseTo(0.33, 6);
    const [a, b, c] = ['pIn', 'pOut', 'sOut'].map((p) => s.geo.ports.get(`sep|${p}`)!);
    expect(a![2] - body.shape.a[2]).toBeCloseTo(0.731, 6);
    expect(b![2] - body.shape.a[2]).toBeCloseTo(0.251, 6);
    expect(c![0] - a![0]).toBeCloseTo(0.64, 6);
  });
  it('stay a marked placeholder without a drawing', () => {
    const base = heatingDistributor('en');
    base.plant.decoupling = 'buffer';
    expect(solve(assignProduct(base, 'sep', product('bare', {}, {}))).geo.bodies.find((b) => b.comp === 'sep')!.basis).toBe('placeholder');
  });
});
