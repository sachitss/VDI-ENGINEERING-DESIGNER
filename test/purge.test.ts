import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { solve } from '../src/core/engine';
import { findings, purge } from '../src/core/purge';
import type { Design, Project } from '../src/core/model';
import { newProject } from '../src/core/template';

const make = (edit?: (d: Design, p: Project) => void): Project => { const p = structuredClone(newProject('T', 'de')); edit?.(p.design, p); return p; };
const kinds = (p: Project) => findings(p, solve(p.design)).map((x) => x.kind);
const file = () => JSON.parse(readFileSync(new URL('../desktop/test/house.ved.json', import.meta.url), 'utf8')) as Project;

describe('clean up', () => {
  it('finds nothing in a new project', () => expect(kinds(make())).toEqual([]));
  it('removes data of lost objects without changing the result', () => {
    const p = make((d) => {
      d.overrides['c9.gone'] = { kvs: 4 };
      d.places = { 'c9.gone': { at: [1, 1, 1] } };
      d.groups = [{ id: 'g1', name: 'G', kind: 'group', parts: ['c9.gone'] }];
      d.dimensions = [{ id: 'dim:1', a: 'gen', b: 'free:none', mode: 'clear' }, { id: 'dim:2', points: [[0, 0, 0], [1, 0, 0]], mode: 'centre' }];
      d.library = { systems: { HZV: { colour: '#E02B20' }, HZR: { colour: '#123456' } } };
    });
    const s = solve(p.design);
    const list = findings(p, s);
    expect(new Set(list.map((x) => x.kind))).toEqual(new Set(['override', 'place', 'group', 'dimension', 'colour']));
    const r = purge(p, s, new Set(list.map((x) => x.key)));
    expect(kinds(r.project)).toEqual([]);
    expect(r.project.design.dimensions).toHaveLength(1);
    expect(r.project.design.library).toEqual({ systems: { HZR: { colour: '#123456' } } });
    expect(r.project.design.groups).toBeUndefined();
    const after = solve(r.project.design);
    expect([...after.hyd.pumps]).toEqual([...s.hyd.pumps]);
    expect([...after.geo.routes]).toEqual([...s.geo.routes]);
    // The given project stays as it was.
    expect(p.design.overrides['c9.gone']).toBeDefined();
  });
  it('removes only what is chosen', () => {
    const p = make((d) => { d.overrides.x = { kvs: 1 }; d.overrides.y = { kvs: 2 }; });
    expect(Object.keys(purge(p, solve(p.design), new Set(['override|x'])).project.design.overrides)).toEqual(['y']);
  });
  it('never offers approved revisions or the latest one', () => {
    const p = make((d, q) => { q.revisions = [1, 2, 3, 4].map((no) => ({ no, at: '2026-01-01T00:00:00Z', note: '', approved: no === 2, design: structuredClone(d) })); });
    const s = solve(p.design);
    expect(findings(p, s).map((x) => x.id)).toEqual(['1', '3']);
    const all = purge(p, s, new Set([1, 2, 3, 4].map((n) => `revision|${n}`)));
    expect(all.project.revisions.map((r) => r.no)).toEqual([2, 4]);
  });
  it('leaves a complete house alone, and finds what is lost in it', () => {
    const p = file();
    expect(kinds(p)).toEqual([]);
    const b = p.design.building!;
    b.items.push({ ...b.items[0]!, id: 'copy' }, { ...b.items[0]!, id: 'out', x: -5 });
    b.storeys[0]!.openings.push({ id: 'lost', kind: 'door', x: 1.23, y: 1.23, dir: 0, width: 0.9 });
    b.storeys.push({ id: 'empty', name: 'E', height: 2.5, buildUp: 0.2, slab: 0.2, rooms: [], openings: [] });
    const c = p.design.circuits.find((x) => x.type === 'radiator')!;
    c.consumers[0]!.place!.room = 'none';
    p.design.overrides[`${c.id}.${c.consumers[0]!.id}`] = { label: 'x' };
    const s = solve(p.design);
    const list = findings(p, s);
    expect(new Set(list.map((x) => x.kind))).toEqual(new Set(['item', 'opening', 'storey', 'consumer']));
    expect(list.every((x) => !x.sure)).toBe(true);
    const r = purge(p, s, new Set(list.map((x) => x.key)), true);
    // The label belongs to the removed radiator and goes with it.
    expect(r.removed.map((x) => x.kind)).toContain('override');
    expect(kinds(r.project)).toEqual([]);
  });
});
