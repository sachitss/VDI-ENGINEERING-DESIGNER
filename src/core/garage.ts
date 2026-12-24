import { emptyHouse } from './building';
import { equip, FIXTURES, seatOf } from './fixtures';
import type { Clear, Design, FixtureKind, HouseRoom, Opening, OpeningType } from './model';
import { setRoof } from './roof';
import { uid } from './template';

/** Garage as a building of its own. Inner sizes in m are starting values, not a product of a manufacturer. */
export type GarageSize = 'single' | 'large' | 'double' | 'triple';
export const GARAGES: Record<GarageSize, { name: readonly [string, string]; length: number; width: number; cars: number }> = {
  single: { name: ['Einzelgarage', 'Single garage'], length: 3, width: 6, cars: 1 },
  large: { name: ['Einzelgarage mit Werkstatt', 'Single garage with workshop'], length: 4, width: 8, cars: 1 },
  double: { name: ['Doppelgarage', 'Double garage'], length: 6, width: 6, cars: 2 },
  triple: { name: ['Dreifachgarage', 'Triple garage'], length: 9, width: 6.5, cars: 3 },
};
/** Least parking space in m for walls on both sides, on one side and on none; after the German model garage regulation, § 4. The rules of the state count. */
export const PARKING = { length: 5, both: 2.5, one: 2.4, none: 2.3 } as const;

export function garageDesign(size: GarageSize, gate: OpeningType, lang: 'de' | 'en'): Design {
  const g = GARAGES[size];
  const t = (de: string, en: string) => (lang === 'de' ? de : en);
  const base = emptyHouse(lang);
  const b = base.building!;
  const st = { ...b.storeys[1]!, id: uid('st'), name: t('Garage', 'Garage'), height: 2.6, buildUp: 0.05, slab: 0.2, openings: [] as Opening[], rooms: [] as HouseRoom[] };
  st.rooms = [{ id: uid('rm'), name: t('Garage', 'Garage'), use: 'garage', x: 0, y: 0, l: g.length, w: g.width, demand: 0 }];
  Object.assign(b, { length: g.length, width: g.width, outerWall: 0.2, storeys: [st], unheated: true });
  // One gate per car up to the usual width; a double garage gets one wide gate.
  const wide = g.cars === 2;
  const n = wide ? 1 : g.cars;
  const each = g.length / n;
  st.openings = [
    ...Array.from({ length: n }, (_, i) => ({ id: uid('op'), kind: 'door' as const, type: gate, x: Math.round(each * (i + 0.5) * 100) / 100, y: g.width, dir: 0 as const, width: wide ? 5 : 2.5 })),
    { id: uid('op'), kind: 'door' as const, type: 'swing' as const, x: g.length, y: 0.9, dir: 1 as const, width: 0.9, flip: true },
    { id: uid('op'), kind: 'window' as const, type: 'cellar' as const, x: g.length / 2, y: 0, dir: 0 as const, width: 0.8 },
  ];
  const list = (b.fixtures = []) as NonNullable<typeof b.fixtures>;
  const add = (kind: FixtureKind, x: number, y: number) => { const seat = seatOf(b, st, kind, x, y); if (seat) list.push({ id: uid('fx'), kind, name: FIXTURES[kind].name[lang === 'de' ? 0 : 1], storey: st.id, ...seat }); };
  const lane = g.length / g.cars;
  for (let i = 0; i < g.cars; i++) add('car', lane * (i + 0.5), g.width - 0.65 - 2.35);
  // A little away from the side door.
  for (const x of list) if (x.kind === 'car') x.x = Math.round((x.x - 0.05) * 1000) / 1000;
  for (let i = 0; i < n; i++) add('gateDrive', each * (i + 0.5), g.width - 3.5);
  add('subBoard', g.length - 0.1, 2.8);
  if (size === 'large') { add('workbench', 1.2, 0.2); add('cabinet', 2.9, 0.3); add('tyreRack', 0.2, 1.8); }
  add('drain', g.length / 2, g.width - 0.6);
  if (!list.length) delete b.fixtures;
  const withRoof = setRoof(base, 'flat') ?? base;
  return equip(withRoof, [st.rooms[0]!.id], ['power'], (k) => FIXTURES[k].name[lang === 'de' ? 0 : 1]).design;
}

/** Free width beside a car, and how wide and long its place is between the walls of the room. */
export function parkingOf(d: Design): { id: string; name: string; width: number; length: number; need: number; walls: 0 | 1 | 2 }[] {
  const b = d.building;
  if (!b?.fixtures) return [];
  return b.fixtures.filter((x) => x.kind === 'car').flatMap((x) => {
    const s = b.storeys.find((q) => q.id === x.storey);
    const r = s?.rooms.find((q) => x.x >= q.x && x.x <= q.x + q.l && x.y >= q.y && x.y <= q.y + q.w);
    if (!r) return [];
    const across = x.turns % 2 ? 1 : 0;
    const [from, to] = across ? [r.y, r.y + r.w] : [r.x, r.x + r.l];
    const at = across ? x.y : x.x;
    // The place ends at the wall or half way to the next car.
    const others = b.fixtures!.filter((q) => q !== x && q.kind === 'car' && q.storey === x.storey && q.turns % 2 === x.turns % 2 && Math.abs(across ? q.x - x.x : q.y - x.y) < 3).map((q) => (across ? q.y : q.x));
    const low = Math.max(from, ...others.filter((v) => v < at).map((v) => (v + at) / 2));
    const high = Math.min(to, ...others.filter((v) => v > at).map((v) => (v + at) / 2));
    const walls = ((low === from ? 1 : 0) + (high === to ? 1 : 0)) as 0 | 1 | 2;
    return [{ id: x.id, name: x.name, width: high - low, length: across ? r.l : r.w, need: walls === 2 ? PARKING.both : walls === 1 ? PARKING.one : PARKING.none, walls }];
  });
}
/** Room to open the doors of the car, mm. Own planning value. */
export const CAR_CLEAR: Clear = { left: 450, right: 450, back: 0, front: 0, bottom: 0, top: 0 };
