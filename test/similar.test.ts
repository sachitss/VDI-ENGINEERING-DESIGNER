import { describe, expect, it } from 'vitest';
import { solve } from '../src/core/engine';
import { similar, traitsOf, whole } from '../src/core/similar';
import { heatingDistributor } from '../src/core/template';
import { sampleHouse } from './house';

describe('select similar', () => {
  it('finds the same type, and the same size in it', () => {
    const s = solve(heatingDistributor('en'));
    const all = traitsOf(s);
    const pumps = [...s.net.components.values()].filter((c) => c.kind === 'pump').map((c) => c.id);
    expect(similar(all, [pumps[1]!], 'type').sort()).toEqual([...pumps].sort());
    const size = similar(all, [pumps[1]!], 'size');
    expect(size.length).toBeLessThan(pumps.length);
    expect(new Set(size.map((id) => s.sizes.comps.get(id))).size).toBe(1);
    // No product assigned: nothing is alike by product.
    expect(similar(all, [pumps[1]!], 'product')).toEqual([pumps[1]]);
    expect(whole(all).some((id) => s.net.pipes.has(id))).toBe(false);
  });
  it('covers the building and mixed selections', () => {
    const d = sampleHouse();
    const s = solve(d);
    const all = traitsOf(s);
    const doors = d.building!.storeys.flatMap((x) => x.openings).filter((o) => o.kind === 'door').map((o) => o.id);
    const both = similar(all, [doors[0]!, [...s.net.components.values()].find((c) => c.kind === 'pump')!.id], 'type');
    expect(doors.every((x) => both.includes(x))).toBe(true);
    expect(both.some((id) => all.get(id)!.type === 'opening window')).toBe(false);
    expect(both.some((id) => all.get(id)!.type === 'pump')).toBe(true);
  });
});
