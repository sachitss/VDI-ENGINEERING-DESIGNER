import { describe, expect, it } from 'vitest';
import { billOfMaterials } from '../src/core/bom';
import { solve } from '../src/core/engine';
import { envelope, connect, jointsOf, linksOf, removeLinks } from '../src/core/links';
import type { Design, FreeProduct, ProductShape, ProductSnapshot, ShapePort } from '../src/core/model';
import { removeAll } from '../src/core/arrange';
import { heatingDistributor } from '../src/core/template';
import { exportIfc } from '../src/io/ifc';
import { segmentDistance } from '../src/core/solid';

const box: NonNullable<ProductShape['box']> = { min: [-300, -300, 0], max: [300, 300, 1500] };
const product = (ports: ShapePort[], part = 20, dn: number | null = 32): ProductSnapshot => ({
  key: `k${part}`, manufacturer: 'Test', part, series: '', name: 'T', articleNo: '1', props: dn ? { dn: { value: dn, quality: 'catalogue' } as never } : {}, shape: { geometry: 'g', ports, box },
  source: { database: '', productId: 1, variant: '', file: '', edition: '', dataDate: '', version: 1, changedAt: '', status: '', qa: '' },
});
const free = (id: string, x: number, y: number, ports: ShapePort[], o: Partial<FreeProduct> = {}): FreeProduct => ({ id, product: product(ports), x, y, z: 0, turns: 0, box, basis: 'catalogue', ...o });
const IN: ShapePort = { o: [300, 0, 300], d: [1, 0, 0], flow: 'in' };
const OUT: ShapePort = { o: [300, 0, 1200], d: [1, 0, 0], flow: 'out' };
const with2 = (a: ShapePort[], b: ShapePort[], o: Partial<FreeProduct> = {}): Design => { const d = structuredClone(heatingDistributor('en')); d.room = { ...d.room, length: 8, width: 6 }; d.free = [free('A', 1.5, 4, a), free('B', 5, 4.5, b, o)]; return d; };
const go = (d: Design, ids: string[]) => { const s = solve(d); return connect(d, s.net, s.geo, s.sizes, ids, (n) => `P${n}`); };
const routed = (d: Design) => { const s = solve(d); return linksOf(d, s.net, s.geo, s.sizes); };

describe('connecting components', () => {
  it('joins outlet to inlet in both directions with axis-parallel pipes that keep clear of both products', () => {
    const d = with2([IN, OUT], [IN, OUT], { turns: 2 });
    const r = go(d, ['A', 'B']);
    if ('why' in r) throw new Error(r.why);
    expect(r.ids).toHaveLength(2);
    const [s1, s2] = routed(r.design) as [ReturnType<typeof routed>[0], ReturnType<typeof routed>[0]];
    expect(s1.joints.map((j) => j.flow)).toEqual(['out', 'in']);
    expect([s1.link.a.id, s2.link.a.id]).toEqual(['A', 'B']);
    expect([s1.link.sys, s2.link.sys]).toEqual(['TLV', 'TLR']);
    expect(s1.dn).toBe(32);
    for (const x of [s1, s2]) {
      for (let i = 1; i < x.pts.length; i++) expect(x.pts[i]!.filter((v, k) => Math.abs(v - x.pts[i - 1]![k]!) > 1e-6)).toHaveLength(1);
      expect(x.pts[0]).toEqual(x.joints[0].at); expect(x.pts.at(-1)).toEqual(x.joints[1].at);
    }
    // The two pipes do not touch each other.
    let near = Infinity;
    for (let i = 1; i < s1.pts.length; i++) for (let j = 1; j < s2.pts.length; j++) near = Math.min(near, segmentDistance(s1.pts[i - 1]!, s1.pts[i]!, s2.pts[j - 1]!, s2.pts[j]!).d);
    expect(near).toBeGreaterThan(s1.od / 1000);
    expect(solve(r.design).clashes.filter((c) => r.ids.includes(c.a) || r.ids.includes(c.b)).filter((c) => c.kind === 'hard')).toEqual([]);
    // A second press finds nothing left to do.
    expect(go(r.design, ['A', 'B'])).toEqual({ why: 'none' });
  });

  it('puts a connection of a turned product where its envelope is', () => {
    for (const turns of [0, 1, 2, 3] as const) {
      const d = with2([IN], [IN], { turns });
      const s = solve(d);
      const j = jointsOf(d, s.net, s.geo, 'B')[0]!;
      const b = envelope(s.geo, 'B')!;
      const k = turns % 2;
      expect(j.at[k]).toBeCloseTo(j.dir[k]! > 0 ? b[1][k]! : b[0][k]!, 6);
      expect(j.dir).toEqual([[1, 0, 0], [0, 1, 0], [-1, 0, 0], [0, -1, 0]][turns]);
      expect(j.at[2]).toBeCloseTo(0.3, 6);
    }
  });

  it('follows a moved product and is removed with it', () => {
    const r = go(with2([IN, OUT], [IN, OUT]), ['A', 'B']);
    if ('why' in r) throw new Error(r.why);
    const moved = { ...r.design, free: r.design.free!.map((x) => (x.id === 'B' ? { ...x, x: 6 } : x)) };
    expect(routed(moved)[0]!.joints[1].at[0]).toBeCloseTo(6.3, 6);
    expect(removeAll(r.design, ['B']).links).toBeUndefined();
    expect(removeLinks(r.design, r.ids)!.links).toBeUndefined();
  });

  it('assumes a point only where the product states none, and says so', () => {
    const d = with2([], [OUT, IN]);
    d.free![0]!.product = product([], 20, null); d.free![1]!.product = product([OUT, IN], 20, null);
    const r = go(d, ['A', 'B']);
    if ('why' in r) throw new Error(r.why);
    expect(r.assumed).toBe(true);
    expect(solve(r.design).issues.filter((i) => i.code === 'linkAssumed')).toHaveLength(2);
    expect(routed(r.design)[0]!.dn).toBe(25);
  });

  it('connects a tank to the generator, supply first, and leaves circuits alone', () => {
    const d = with2([IN, OUT], [IN]);
    const s = solve(d);
    const r = go(d, ['A', 'gen']);
    if ('why' in r) throw new Error(r.why);
    expect(r.design.links!.map((l) => [l.a.id, l.b.id])).toEqual([[expect.any(String), 'A'], ['A', expect.any(String)]]);
    // Both branch off the pipes of the generator, supply and return, before the separator.
    const [supply, back] = [r.design.links![0]!.a.id, r.design.links![1]!.b.id].map((id) => s.net.pipes.get(id)!);
    expect([supply!.side, back!.side, supply!.circuit, back!.circuit]).toEqual(['s', 'r', null, null]);
    expect([supply!.from.c, back!.to.c].some((c) => c.startsWith('sep') || c.startsWith('h'))).toBe(false);
    expect(solve(r.design).clashes.filter((c) => c.kind === 'hard' && (r.ids.includes(c.a) || r.ids.includes(c.b)))).toEqual([]);
    expect(go(r.design, ['A', 'gen'])).toEqual({ why: 'none' });
    const two = [...s.net.components.values()].filter((c) => c.chainItem).slice(0, 2).map((c) => c.id);
    expect(go(d, two)).toEqual({ why: 'circuit' });
    expect(go(d, ['A'])).toEqual({ why: 'few' });
    const after = solve(r.design);
    expect(after.hyd.pumps).toEqual(s.hyd.pumps);
    const list = billOfMaterials(after).filter((x) => x.kind === 'extra');
    expect(list.find((x) => x.unit === 'm')!.qty).toBeCloseTo(routed(r.design).filter((x) => x.dn === list.find((y) => y.unit === 'm')!.dn).reduce((a, x) => a + x.length, 0), 6);
    expect(exportIfc(after, { id: 'p', name: 'P', author: '' }, 'en')).toContain("'P1'");
  });

  it('branches from a pipe at the point next to the product', () => {
    const d = with2([IN], []);
    const s = solve(d);
    const pipe = [...s.geo.routes].find(([id, r]) => s.net.pipes.get(id)!.side === 's' && r.length > 1)![0];
    const r = go(d, [pipe, 'A']);
    if ('why' in r) throw new Error(r.why);
    expect(r.design.links).toHaveLength(1);
    expect(r.design.links![0]!.a.port).toMatch(/^t:/);
  });
});
