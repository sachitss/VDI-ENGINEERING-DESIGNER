import { describe, expect, it } from 'vitest';
import { addOpening, moveTo } from '../src/core/building';
import { solve } from '../src/core/engine';
import type { Design, FreeProduct, RoomOpening } from '../src/core/model';
import { gaps } from '../src/core/openings';
import { newProject } from '../src/core/template';
import { nameOf } from '../src/i18n';
import { sampleHouse } from './house';

const base = newProject('T', 'de').design;
const door: RoomOpening = { id: 'd', kind: 'door', wall: 'right', at: 2, width: 0.9, height: 2.05, sill: 0 };
const window: RoomOpening = { id: 'w', kind: 'window', wall: 'back', at: 5, width: 1.2, height: 0.9, sill: 2.2 };
const box = (x: number, y: number, z = 0): FreeProduct => ({ id: 'p', product: { name: 'P', series: '', part: 6, props: {}, source: { status: '', qa: '' } } as unknown as FreeProduct['product'], x, y, z, turns: 0, box: { min: [0, 0, 0], max: [400, 400, 500] }, basis: 'catalogue' });
const hits = (d: Design, id: string) => solve(d).clashes.filter((c) => c.b === id);
const room = (openings: RoomOpening[], free?: FreeProduct): Design => ({ ...base, room: { ...base.room, openings }, ...(free && { free: [free] }) });

describe('doors and windows in the clash test', () => {
  it('finds what stands in front of a door of a plain room', () => {
    const L = base.room.length;
    expect(hits(room([door], box(L - 0.4, 2)), 'opening:d')).toMatchObject([{ a: 'p', kind: 'space', space: 'door' }]);
    expect(hits(room([door], box(L - 0.4, 3)), 'opening:d')).toEqual([]);
    // Opening outwards leaves only the entered depth.
    expect(hits(room([door], box(L - 1, 2)), 'opening:d')).toHaveLength(1);
    expect(hits(room([{ ...door, outward: true }], box(L - 0.85, 2)), 'opening:d')).toEqual([]);
  });
  it('calls a pipe through a window a hard clash', () => {
    const s = solve(room([window]));
    const c = s.clashes.filter((x) => x.b === 'opening:w');
    expect(c.some((x) => x.kind === 'hard' && s.net.pipes.has(x.a))).toBe(true);
    expect(nameOf(s, 'opening:w', 'en')).toBe('Window');
  });
  it('can be switched off and leaves furniture below the sill alone', () => {
    const d = room([window]);
    expect(hits({ ...d, rules: { ...d.rules, clash: { openings: false } } }, 'opening:w')).toEqual([]);
    expect(hits(room([{ ...window, at: 0.6, sill: 1.5 }], box(0.6, 0.2)), 'opening:w').some((c) => c.a === 'p')).toBe(false);
  });
  it('finds a floor heating manifold behind a door, and appliances in front of it', () => {
    const h = sampleHouse();
    const st = h.building!.storeys;
    // The manifold stands on the wall between living room and hall; the door is put right there.
    const { design, id } = addOpening(h, st[1]!.id, 'door', 5, 7.4)!;
    expect(hits(design, id).length).toBeGreaterThan(0);
    const wash = addOpening(h, st[0]!.id, 'door', 8.2, 8.95) ?? addOpening(h, st[0]!.id, 'door', 7, 8)!;
    const washer = h.building!.items.find((x) => x.kind === 'washer')!.id;
    const near = moveTo(wash.design, st[0]!.id, washer, 7.4, 8);
    expect(near && hits(near, wash.id).some((c) => c.a === washer) || hits(wash.design, wash.id).some((c) => c.a === washer)).toBe(true);
  });
  it('keeps the swing on the side to which the door opens', () => {
    const h = sampleHouse();
    const { design, id } = addOpening(h, h.building!.storeys[1]!.id, 'door', 7, 1)!;
    const sides = (d: Design) => gaps(d).find((x) => x.id === id)!.zones.map((z) => Math.round((z.max[0] - z.min[0]) * 10) / 10);
    expect(sides(design)).toEqual([0.6, 0.9]);
    const other = structuredClone(design);
    other.building!.storeys[1]!.openings.find((x) => x.id === id)!.flip = true;
    expect(sides(other)).toEqual([0.9, 0.6]);
  });
});

it('moves a door along or into another wall', () => {
  const h = sampleHouse();
  const st = h.building!.storeys[1]!;
  const o = st.openings.find((x) => x.kind === 'door')!;
  const d = moveTo(h, st.id, o.id, 5.05, 5.6)!;
  expect(d.building!.storeys[1]!.openings.find((x) => x.id === o.id)).toMatchObject({ dir: 1, x: 5, y: 5.6, width: o.width });
  expect(moveTo(h, st.id, st.openings.find((x) => x.kind === 'window')!.id, 5.05, 5.6)).toBeNull();
});
