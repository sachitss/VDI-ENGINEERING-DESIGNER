import { moveStair, removeStair } from './stairs';
import { OPENINGS, overlap as sameHole, rangeOf, typeOf } from './openings';
import { cloneDesign } from './edit';
import { moveFixture, removeFixtures } from './fixtures';
import type { Building, CircuitInput, ConsumerInput, Design, HouseRoom, Item, ItemKind, Opening, OpeningType, Placement, RoomUse, Storey } from './model';
import { moveOnRoof, onRoofId, removeOnRoof } from './roof';
import { circuitTemplate, uid } from './template';

/** Rooms, storeys and what stands in them. Building coordinates: x to the right, y downwards in the plan, both from the inner corner of the outer walls. */

const snap = (v: number) => Math.round(v * 10) / 10 || 0;
const round = (v: number) => Math.round(v * 1000) / 1000 || 0;
export const area = (r: HouseRoom): number => r.l * r.w;

/** Usual heat demand in W/m² for a first estimate, to be replaced by a heat load calculation. */
export const DEMAND: Record<RoomUse, number> = { living: 45, dining: 45, kitchen: 45, study: 45, bedroom: 40, bath: 70, hall: 30, laundry: 30, plant: 0, storage: 0, garage: 0, other: 40, office: 45, meeting: 45, conference: 45, reception: 45, server: 0, wc: 40, hvac: 0, fire: 0, electric: 0, packing: 0, stairwell: 0, lift: 0 };
export const ITEM_SIZE: Record<ItemKind, [number, number, number]> = { washer: [600, 600, 850], dryer: [600, 600, 850], sink: [600, 500, 900], freezer: [600, 650, 1800], shelf: [1200, 400, 2000] };
/** Direction into the room and along the back of something with the given turns. */
export const FACE: [number, number][] = [[0, 1], [-1, 0], [0, -1], [1, 0]];
export const ALONG: [number, number][] = [[1, 0], [0, 1], [-1, 0], [0, -1]];

/** Part of the room that a floor heating zone covers. */
export function zoneBox(r: HouseRoom, p: Pick<Placement, 'strip'>): { x: number; y: number; l: number; w: number } {
  const [k, n] = p.strip ?? [0, 1];
  return r.l >= r.w ? { x: r.x + (r.l * k) / n, y: r.y, l: r.l / n, w: r.w } : { x: r.x, y: r.y + (r.w * k) / n, l: r.l, w: r.w / n };
}
const middle = (z: { x: number; y: number; l: number; w: number }) => ({ x: round(z.x + z.l / 2), y: round(z.y + z.w / 2) });

export const plantRoom = (b: Building): { storey: number; room: HouseRoom } | null => {
  for (let i = 0; i < b.storeys.length; i++) { const room = b.storeys[i]!.rooms.find((r) => r.use === 'plant'); if (room) return { storey: i, room }; }
  return null;
};

/** Stands for the flat roof where a part or a run names its storey. */
export const ROOF_ID = 'roof';
/** Highest point of the covering of a flat roof, plant heights. Equipment stands on level frames above it. Null without a flat roof. */
export function roofLevel(b: Building): number | null {
  const r = b.roof;
  if (r?.type !== 'flat') return null;
  let top = b.storeys.length - 1;
  while (top > 0 && !b.storeys[top]!.rooms.length) top--;
  const slope = (r.pitch * Math.PI) / 180;
  const span = (r.ridge === 'x' ? b.width : b.length) + 2 * b.outerWall;
  return round(frameOf(b).levels[top]! + b.storeys[top]!.height + r.ceiling + r.knee + Math.tan(slope) * span + (r.rafter.h + r.cover) / Math.cos(slope));
}
/** Number of a storey; the flat roof counts as one more. -1 = not there. */
export const storeyNo = (b: Building, id: string): number => (id === ROOF_ID ? (b.roof?.type === 'flat' ? b.storeys.length : -1) : b.storeys.findIndex((s) => s.id === id));
/** Finished floors of all storeys and, with a flat roof, its covering. */
export const levelsOf = (b: Building): number[] => { const top = roofLevel(b); return top === null ? frameOf(b).levels : [...frameOf(b).levels, top]; };

/** Origin of the plant room in the building and the floor level of each storey above the floor of the plant room. */
export function frameOf(b: Building): { ox: number; oy: number; plant: number; levels: number[]; ground: number } {
  const p = plantRoom(b);
  const plant = p?.storey ?? 0;
  const raw: number[] = [];
  b.storeys.forEach((s, i) => raw.push(i ? raw[i - 1]! + b.storeys[i - 1]!.height + s.slab + s.buildUp : 0));
  const levels = raw.map((v) => round(v - (raw[plant] ?? 0)));
  return { ox: p?.room.x ?? 0, oy: p?.room.y ?? 0, plant, levels, ground: round((levels[plant + 1] ?? 0.15) - 0.15) };
}

export function emptyHouse(lang: 'de' | 'en'): Design {
  const t = (de: string, en: string) => (lang === 'de' ? de : en);
  const storey = (name: string, height: number, buildUp = 0.22): Storey => ({ id: uid('st'), name, height, buildUp, slab: 0.2, rooms: [], openings: [] });
  const items = (...kinds: ConsumerKind[]) => kinds.map((kind, i) => ({ id: `${kind}${i}`, kind }));
  return {
    plant: {
      generatorName: t('Wärmepumpe', 'Heat pump'), generatorType: 'heatpump', generatorKw: 12, generatorSupplyT: 50, generatorSpread: 7, generatorDpKpa: null,
      decoupling: 'buffer', bufferLitres: 120, dhwPriority: true, supply: items('shutoff', 'safety', 'sensor'), ret: items('strainer', 'pump', 'check', 'expansion', 'shutoff'),
    },
    circuits: [],
    rules: { material: 'copper', maxGradient: 100, maxVelocity: 0.8, headerMaxVelocity: 0.5, separatorMaxVelocity: 0.1, minAuthority: 0.3, insulationMm: 20, clearanceMm: 15, joints: 'threaded' },
    room: { length: 5.5, width: 3.5, height: 2.4, beams: [] },
    overrides: {},
    building: {
      length: 10, width: 9, outerWall: 0.36, innerWall: 0.12, drop: 0.12, items: [],
      storeys: [storey(t('Keller', 'Cellar'), 2.4), storey(t('Erdgeschoss', 'Ground floor'), 2.6), storey(t('1. Obergeschoss', '1st floor'), 2.6), storey(t('2. Obergeschoss', '2nd floor'), 2.5)],
    },
  };
}
type ConsumerKind = CircuitInput['supply'][number]['kind'];

/** A building that has no heating plant at all. */
export const heatless = (d: Design): boolean => !!d.building?.unheated && !d.circuits.length && !plantRoom(d.building);

/** Keeps the plant room of the calculation equal to the room drawn in the plan. */
function sync(d: Design): Design {
  const b = d.building!;
  const p = plantRoom(b);
  if (p) d.room = { ...d.room, length: p.room.l, width: p.room.w, height: b.storeys[p.storey]!.height };
  // The demand of a room is shared equally by everything that heats it.
  const all = d.circuits.flatMap((c) => c.consumers.filter((u) => u.place && c.type !== 'dhw'));
  for (const s of b.storeys) for (const r of s.rooms) {
    const own = all.filter((u) => u.place!.room === r.id);
    for (const u of own) u.loadKw = Math.round((area(r) * r.demand) / own.length) / 1000;
  }
  return d;
}

/** Changes a copy of the design. Null = nothing to do. */
function edit(d: Design, run: (b: Building, d: Design) => boolean | void): Design | null {
  if (!d.building) return null;
  const next = cloneDesign(d);
  return run(next.building!, next) === false ? null : sync(next);
}
const storeyOf = (b: Building, id: string) => b.storeys.find((s) => s.id === id)!;

const overlap = (a: HouseRoom, b: HouseRoom) => Math.min(a.x + a.l, b.x + b.l) - Math.max(a.x, b.x) > 0.01 && Math.min(a.y + a.w, b.y + b.w) - Math.max(a.y, b.y) > 0.01;
/** Rooms of a storey that overlap or leave the building. */
export function badRooms(b: Building, s: Storey): string[] {
  return s.rooms.filter((r) => r.x < -0.01 || r.y < -0.01 || r.x + r.l > b.length + 0.01 || r.y + r.w > b.width + 0.01 || s.rooms.some((o) => o !== r && overlap(o, r))).map((r) => r.id);
}

/** Null if the rectangle is too small, leaves the building or covers another room. */
export function addRoom(d: Design, storey: string, box: { x: number; y: number; l: number; w: number }, use: RoomUse, name: string): { design: Design; id: string } | null {
  const id = uid('rm');
  const design = edit(d, (b) => {
    const s = storeyOf(b, storey);
    const r: HouseRoom = { id, name, use, x: snap(box.x), y: snap(box.y), l: snap(box.l), w: snap(box.w), demand: use === 'hall' && s.id === b.storeys[0]!.id && b.storeys.length > 1 ? 0 : DEMAND[use] };
    s.rooms.push(r);
    return r.l >= 0.8 && r.w >= 0.8 && !badRooms(b, s).includes(id);
  });
  return design && { design, id };
}
export function editRoom(d: Design, id: string, patch: Partial<Omit<HouseRoom, 'id'>>): Design | null {
  return edit(d, (b, next) => {
    for (const s of b.storeys) {
      const r = s.rooms.find((x) => x.id === id);
      if (!r) continue;
      const old = { ...r };
      Object.assign(r, patch);
      for (const k of ['x', 'y', 'l', 'w'] as const) r[k] = snap(r[k]);
      if (badRooms(b, s).includes(id) || r.l < 0.8 || r.w < 0.8) return false;
      if (old.x === r.x && old.y === r.y && old.l === r.l && old.w === r.w) continue;
      // What stands at a wall moves with it, what stands free stays inside.
      const along = (v: number, from: number, len: number, to: number, size: number) => to + ((v - from) / len) * size;
      const at = (p: { x: number; y: number }) => [along(p.x, old.x, old.l, r.x, r.l), along(p.y, old.y, old.w, r.y, r.w)] as const;
      for (const c of next.circuits) for (const u of c.consumers) {
        const p = u.place;
        if (p?.room !== id) continue;
        const [x, y] = at(p);
        Object.assign(p, c.type === 'floor' ? middle(zoneBox(r, p)) : c.type === 'dhw' ? inRoom(b, r, x, y, p.size) : onRoomWall(b, r, x, y, p.size, GAP));
      }
      for (const i of b.items) if (i.storey === s.id && roomAt({ ...s, rooms: [old] }, i.x, i.y)) Object.assign(i, onRoomWall(b, r, ...at(i), i.size, 0.02));
    }
    return true;
  });
}
export const editStorey = (d: Design, id: string, patch: Partial<Pick<Storey, 'name' | 'height' | 'buildUp' | 'slab' | 'ceiling'>>) => edit(d, (b) => { const s = storeyOf(b, id); Object.assign(s, patch); if (!s.ceiling) delete s.ceiling; });
export const editBuilding = (d: Design, patch: Partial<Building>) => edit(d, (b) => { Object.assign(b, patch); });
export const addStorey = (d: Design, name: string) => edit(d, (b) => { b.storeys.push({ id: uid('st'), name, height: 2.6, buildUp: 0.22, slab: 0.2, rooms: [], openings: [] }); });
/** Copies the rooms of the storey below, as a start. */
export const copyRooms = (d: Design, from: string, to: string) => edit(d, (b) => {
  const s = storeyOf(b, to);
  if (s.rooms.length) return false;
  s.rooms = storeyOf(b, from).rooms.filter((r) => r.use !== 'plant').map((r) => ({ ...r, id: uid('rm') }));
  return s.rooms.length > 0;
});

export function roomAt(s: Storey, x: number, y: number): HouseRoom | null {
  return s.rooms.find((r) => x >= r.x && x <= r.x + r.l && y >= r.y && y <= r.y + r.w) ?? null;
}

/** Distance from the axis of a wall to its surface inside the room. */
export function surface(b: Building, r: HouseRoom, turns: 0 | 1 | 2 | 3): number {
  const outer = [Math.abs(r.y) < 0.01, Math.abs(r.x + r.l - b.length) < 0.01, Math.abs(r.y + r.w - b.width) < 0.01, Math.abs(r.x) < 0.01][turns];
  return outer ? 0 : b.innerWall / 2;
}

/** Puts something of the given size (mm) with its back on the wall of the room next to the point, `gap` in front of the surface. */
export function onRoomWall(b: Building, r: HouseRoom, x: number, y: number, size: readonly number[], gap = 0): Pick<Placement, 'x' | 'y' | 'turns'> {
  const [half, d] = [size[0]! / 2000, size[1]! / 2000];
  const to = [y - r.y, r.x + r.l - x, r.y + r.w - y, x - r.x];
  const turns = to.indexOf(Math.min(...to)) as 0 | 1 | 2 | 3;
  const off = surface(b, r, turns) + gap + d;
  const along = (v: number, from: number, len: number) => { const e = half + b.innerWall / 2; return round(len < 2 * e ? from + len / 2 : Math.max(from + e, Math.min(from + len - e, v))); };
  return turns % 2
    ? { x: round(turns === 1 ? r.x + r.l - off : r.x + off), y: along(y, r.y, r.w), turns }
    : { x: along(x, r.x, r.l), y: round(turns === 0 ? r.y + off : r.y + r.w - off), turns };
}
/** Free place in the room, kept inside its walls. */
export function inRoom(b: Building, r: HouseRoom, x: number, y: number, size: readonly number[]): Pick<Placement, 'x' | 'y' | 'turns'> {
  const e = [size[0]! / 2000 + b.innerWall / 2, size[1]! / 2000 + b.innerWall / 2];
  return { x: snap(Math.max(r.x + e[0]!, Math.min(r.x + r.l - e[0]!, x))) + 0, y: snap(Math.max(r.y + e[1]!, Math.min(r.y + r.w - e[1]!, y))), turns: 0 };
}

const GAP = 0.03;
export type PlaceKind = 'radiator' | 'floor' | 'dhw';
export const RADIATOR: [number, number, number] = [1000, 100, 600];
export const TANK: [number, number, number] = [650, 650, 1600];

const letter = (d: Design, name: string) => { let n = 2; let at = name; while (d.circuits.some((c) => c.name === at)) at = `${name} ${n++}`; return at; };

/** Circuit that takes a new consumer: the chosen one, or the one that already heats this storey the same way. Makes one if there is none. */
function circuitFor(d: Design, storey: string, kind: PlaceKind, lang: 'de' | 'en', wanted?: string): CircuitInput {
  const type = kind;
  const own = d.circuits.find((c) => c.id === wanted && c.type === type) ?? d.circuits.find((c) => c.type === type && c.consumers.some((u) => u.place?.storey === storey) && (kind !== 'dhw'))
    // One radiator in the cellar needs no pump of its own.
    ?? (kind === 'radiator' && plantRoom(d.building!) && d.building!.storeys[plantRoom(d.building!)!.storey]!.id === storey ? d.circuits.find((c) => c.type === type) : undefined);
  if (own) return own;
  const s = storeyOf(d.building!, storey);
  const base = { radiator: lang === 'de' ? 'Heizkörper' : 'Radiators', floor: lang === 'de' ? 'Fußbodenheizung' : 'Floor heating', dhw: lang === 'de' ? 'Trinkwarmwasser' : 'Hot water' }[kind];
  const c = circuitTemplate(type, letter(d, kind === 'dhw' ? base : `${base} ${s.name}`), []);
  if (kind === 'radiator') [c.supplyT, c.returnT] = [45, 38];
  if (kind === 'dhw') [c.supplyT, c.returnT] = [50, 43];
  d.circuits.push(c);
  return c;
}

/** Shortest way from one consumer to the next, storey by storey, so that the main does not run back and forth. */
function sortConsumers(d: Design, c: CircuitInput) {
  const b = d.building!;
  const rank = (u: ConsumerInput) => b.storeys.findIndex((s) => s.id === u.place?.storey);
  const [from, rest] = [b.shaft ?? { x: b.length / 2, y: b.width / 2 }, c.consumers.filter((u) => u.place)];
  const left = c.consumers.filter((u) => !u.place);
  const out: ConsumerInput[] = [];
  let at = from;
  for (let level = 0; level < b.storeys.length; level++) {
    const here = rest.filter((u) => rank(u) === level);
    if (c.type === 'floor') { out.push(...here); continue; }
    if (out.length) at = from;
    while (here.length) {
      const next = here.reduce((p, q) => (Math.abs(q.place!.x - at.x) + Math.abs(q.place!.y - at.y) < Math.abs(p.place!.x - at.x) + Math.abs(p.place!.y - at.y) ? q : p));
      here.splice(here.indexOf(next), 1);
      out.push(next);
      at = next.place!;
    }
  }
  c.consumers = [...out, ...left];
}

/** A radiator on the wall next to the point, a floor heating zone in the whole room, or a hot water tank. */
export function addHeater(d: Design, storey: string, kind: PlaceKind, x: number, y: number, lang: 'de' | 'en', o: { circuit?: string; size?: [number, number, number]; spacing?: number; /** The k-th of n zones in a large room. */ strip?: [k: number, n: number] } = {}): { design: Design; id: string } | null {
  let id = '';
  const design = edit(d, (b, next) => {
    const r = roomAt(storeyOf(b, storey), x, y);
    if (!r) return false;
    if (kind === 'floor' && next.circuits.some((c) => c.type === 'floor' && c.consumers.some((u) => u.place?.room === r.id && (!o.strip || !u.place.strip || u.place.strip[1] !== o.strip[1] || u.place.strip[0] === o.strip[0])))) return false;
    const c = circuitFor(next, storey, kind, lang, o.circuit);
    const size = o.size ?? (kind === 'dhw' ? TANK : RADIATOR);
    const spot = kind === 'radiator' ? onRoomWall(b, r, x, y, size, GAP) : kind === 'dhw' ? inRoom(b, r, x, y, size) : { ...middle(zoneBox(r, o)), turns: 0 as const };
    const n = next.circuits.reduce((m, q) => m + (q.type === c.type ? q.consumers.filter((u) => u.place?.room === r.id).length : 0), 0);
    const u: ConsumerInput = {
      id: uid('u'), name: kind === 'dhw' ? (lang === 'de' ? 'Speicher' : 'Hot water tank') : `${r.name}${n ? ` (${n + 1})` : ''}`, loadKw: kind === 'dhw' ? 9 : 0.5, dpKpa: null, mainLength: 0, branchLength: 0, balancing: kind !== 'dhw',
      place: { storey, room: r.id, ...spot, size, ...(kind === 'floor' && { spacing: o.spacing ?? (r.use === 'bath' ? 100 : 150), ...(o.strip && { strip: o.strip }) }) },
    };
    c.consumers.push(u);
    sortConsumers(next, c);
    id = `${c.id}.${u.id}`;
    return true;
  });
  return design && { design, id };
}

const consumerOf = (d: Design, id: string) => { for (const c of d.circuits) for (const u of c.consumers) if (`${c.id}.${u.id}` === id) return { c, u }; return null; };

export function editHeater(d: Design, id: string, patch: Partial<Placement>): Design | null {
  return edit(d, (b, next) => {
    const x = consumerOf(next, id);
    if (!x?.u.place) return false;
    Object.assign(x.u.place, patch);
    const r = storeyOf(b, x.u.place.storey).rooms.find((q) => q.id === x.u.place!.room);
    if (r && x.c.type === 'radiator') Object.assign(x.u.place, onRoomWall(b, r, x.u.place.x, x.u.place.y, x.u.place.size, GAP));
    return true;
  });
}

/** Moves a door, a window, a heater, an appliance, the manifold, the shaft or the outdoor unit to a point of the plan. */
export function moveTo(d: Design, storey: string, id: string, x: number, y: number): Design | null {
  if (onRoofId(d.building, id)) return moveOnRoof(d, id, x, y);
  if (d.building?.stairs?.some((s) => s.id === id)) return moveStair(d, id, x, y);
  if (d.building?.fixtures?.some((s) => s.id === id)) return moveFixture(d, storey, id, x, y);
  if ((id === 'gen' || id === 'outdoor') && d.building?.outdoor?.roof) return edit(d, (b) => { b.outdoor = { ...b.outdoor!, x: within(x, 0.8, b.length - 0.8), y: within(y, 0.8, b.width - 0.8) }; return true; });
  return edit(d, (b, next) => {
    const s = storeyOf(b, storey);
    const r = roomAt(s, x, y);
    if (id === 'shaft') { b.shaft = { x: snap(x), y: snap(y) }; next.circuits.forEach((c) => sortConsumers(next, c)); return true; }
    if (id === 'outdoor' || id === 'gen') { if (!b.outdoor) return false; b.outdoor = outside(b, x, y); return true; }
    if (id.startsWith('manifold:')) {
      const c = next.circuits.find((q) => q.id === id.slice(9));
      if (!c || !r) return false;
      c.manifold = { storey, ...onRoomWall(b, r, x, y, [manifoldLength(c), 0, 0]) };
      return true;
    }
    const opening = s.openings.find((q) => q.id === id);
    if (opening) { const at = besideWall(b, s, opening.kind, x, y, opening.width, OPENINGS[typeOf(opening)].outer); if (!at) return false; Object.assign(opening, at); return true; }
    if (!r) return false;
    const item = b.items.find((q) => q.id === id);
    if (item) { Object.assign(item, { storey }, onRoomWall(b, r, x, y, item.size, 0.02)); return true; }
    const h = consumerOf(next, id);
    if (!h?.u.place || h.c.type === 'floor') return false;
    Object.assign(h.u.place, { storey, room: r.id }, h.c.type === 'dhw' ? inRoom(b, r, x, y, h.u.place.size) : onRoomWall(b, r, x, y, h.u.place.size, GAP));
    sortConsumers(next, h.c);
    return true;
  });
}

/** Two connections per zone at 0.1 m, and the pipes that feed the manifold. Length in mm. */
export const manifoldLength = (c: CircuitInput): number => (2 * Math.max(1, c.consumers.length) + 3) * 100;

/** Outdoor unit beside the house: its back faces the nearest outer wall. */
function outside(b: Building, x: number, y: number): NonNullable<Building['outdoor']> {
  const to = [-y, x - b.length, y - b.width, -x];
  const side = to.indexOf(Math.max(...to));
  const off = b.outerWall + 0.3 + 0.35;
  const along = (v: number, len: number) => snap(Math.max(0.8, Math.min(len - 0.8, v)));
  return side === 0 ? { x: along(x, b.length), y: round(-off), turns: 2 } : side === 1 ? { x: round(b.length + off), y: along(y, b.width), turns: 3 }
    : side === 2 ? { x: along(x, b.length), y: round(b.width + off), turns: 0 } : { x: round(-off), y: along(y, b.width), turns: 1 };
}

const within = (v: number, a: number, z: number) => round(Math.max(a, Math.min(z, v)));
/** Heat pumps from the garden to the flat roof and back. On the roof they keep their place in the plan as far as it lies on the roof. */
export const outdoorOnRoof = (d: Design, on: boolean, at?: { x: number; y: number; turns: 0 | 1 | 2 | 3 }) => edit(d, (b) => {
  if (!b.outdoor || !!b.outdoor.roof === on || (on && b.roof?.type !== 'flat')) return false;
  const o = at ?? b.outdoor;
  b.outdoor = on ? { x: within(o.x, 1.2, b.length - 1.2), y: within(o.y, 1.2, b.width - 1.2), turns: o.turns, roof: true } : outside(b, o.x, b.width + 1);
  return true;
});

/** The heat pump becomes a split unit: the generator stands outside, its indoor unit stays in the plant room. */
export const addOutdoor = (d: Design, x: number, y: number) => edit(d, (b, next) => {
  b.outdoor = outside(b, x, y);
  if (!next.plant.supply.some((i) => i.kind === 'indoor')) next.plant.supply.unshift({ id: uid('indoor'), kind: 'indoor' });
});

export const addManifold = (d: Design, storey: string, x: number, y: number) => {
  const c = d.circuits.find((q) => q.type === 'floor' && q.consumers.some((u) => u.place?.storey === storey)) ?? d.circuits.find((q) => q.type === 'floor');
  return c ? moveTo(d, storey, `manifold:${c.id}`, x, y) : null;
};

export function addItem(d: Design, storey: string, kind: ItemKind, name: string, x: number, y: number): { design: Design; id: string } | null {
  const id = uid('it');
  const design = edit(d, (b) => {
    const r = roomAt(storeyOf(b, storey), x, y);
    if (!r) return false;
    const item: Item = { id, kind, name, storey, size: [...ITEM_SIZE[kind]], ...onRoomWall(b, r, x, y, ITEM_SIZE[kind], 0.02) };
    b.items.push(item);
    return true;
  });
  return design && { design, id };
}
export const editItem = (d: Design, id: string, patch: Partial<Item>) => edit(d, (b) => { const i = b.items.find((x) => x.id === id); if (!i) return false; Object.assign(i, patch); return true; });

/** Place of an opening in the nearest wall that is long enough. Windows go into outer walls only. */
function besideWall(b: Building, s: Storey, kind: Opening['kind'], x: number, y: number, width: number, outer = kind === 'window'): Pick<Opening, 'dir' | 'x' | 'y'> | null {
  let best: { d: number; o: Pick<Opening, 'dir' | 'x' | 'y'> } | null = null;
  for (const w of wallsOf(b, s)) {
    if ((outer || kind === 'window') && !w.outer) continue;
    const [u, v] = w.dir ? [y, x] : [x, y];
    if (w.to - w.from < width || u < w.from - 0.3 || u > w.to + 0.3) continue;
    const mid = snap(Math.max(w.from + width / 2 + 0.05, Math.min(w.to - width / 2 - 0.05, u)));
    const dist = Math.abs(v - w.at);
    if (dist < 0.8 && (!best || dist < best.d)) best = { d: dist, o: { dir: w.dir, x: w.dir ? w.at : mid, y: w.dir ? mid : w.at } };
  }
  return best && best.o;
}

/** Door or window in the wall next to the point. */
export function addOpening(d: Design, storey: string, kind: Opening['kind'], x: number, y: number, width = kind === 'door' ? 0.9 : 1.2, type?: OpeningType): { design: Design; id: string } | null {
  const id = uid('op');
  const design = edit(d, (b) => {
    const s = storeyOf(b, storey);
    const best = besideWall(b, s, kind, x, y, width, !!type && !!OPENINGS[type].outer);
    if (!best) return false;
    const made: Opening = { id, kind, width, ...(type && { type }), ...best };
    if (s.openings.some((o) => sameHole(o, made))) return false;
    s.openings.push(made);
    return true;
  });
  return design && { design, id };
}

/** Removes rooms with everything in them, the roof or what lies on it, heaters, appliances, openings, the manifold, the shaft or the outdoor unit. */
export function removeHouse(d: Design, id: string): Design | null {
  const without = removeOnRoof(d, id);
  if (without) return without;
  if (d.building?.stairs?.some((s) => s.id === id)) return removeStair(d, id);
  if (d.building?.fixtures?.some((s) => s.id === id)) return removeFixtures(d, [id]);
  if (d.building?.services?.runs.some((s) => s.id === id)) return edit(d, (b) => { b.services!.runs = b.services!.runs.filter((x) => x.id !== id); if (!b.services!.runs.length && !b.services!.rules) delete b.services; });
  return edit(d, (b, next) => {
    const heaters = (keep: (u: ConsumerInput, cid: string) => boolean) => {
      for (const c of next.circuits) c.consumers = c.consumers.filter((u) => keep(u, c.id));
      next.circuits = next.circuits.filter((c) => c.consumers.length);
      for (const k of Object.keys(next.overrides)) if (/^c/.test(k) && !next.circuits.some((c) => k.startsWith(`${c.id}.`))) delete next.overrides[k];
    };
    if (id === 'shaft') { delete b.shaft; return true; }
    if (id === 'solar:loop') { const had = !!b.solarLoop; delete b.solarLoop; return had; }
    if (id === 'outdoor' || id === 'gen') { if (!b.outdoor) return false; delete b.outdoor; next.plant.supply = next.plant.supply.filter((i) => i.kind !== 'indoor'); return true; }
    if (id.startsWith('manifold:')) { const c = next.circuits.find((q) => q.id === id.slice(9)); if (c) delete c.manifold; return !!c; }
    if (id.startsWith('device:')) { b.controls = { off: [...(b.controls?.off ?? []), id] }; return true; }
    if (b.items.some((i) => i.id === id)) { b.items = b.items.filter((i) => i.id !== id); return true; }
    for (const s of b.storeys) {
      if (s.openings.some((o) => o.id === id)) { s.openings = s.openings.filter((o) => o.id !== id); return true; }
      const r = s.rooms.find((x) => x.id === id);
      if (r) {
        s.rooms = s.rooms.filter((x) => x !== r);
        b.items = b.items.filter((i) => i.storey !== s.id || roomAt({ ...s, rooms: [r] }, i.x, i.y) === null);
        const stairs = b.stairs?.filter((q) => q.storey !== s.id || roomAt({ ...s, rooms: [r] }, q.x, q.y) === null);
        if (stairs?.length) b.stairs = stairs; else delete b.stairs;
        heaters((u) => u.place?.room !== id);
        return true;
      }
    }
    if (consumerOf(next, id)?.u.place) { heaters((u, cid) => `${cid}.${u.id}` !== id); return true; }
    return false;
  });
}

export interface Wall { dir: 0 | 1; /** y of a wall in x direction, x of a wall in y direction. */ at: number; from: number; to: number; outer: boolean; min: [number, number]; max: [number, number] }
/** Walls between and around the rooms of a storey. Shared walls appear once. */
export function wallsOf(b: Building, s: Storey): Wall[] {
  const lines = new Map<string, [number, number][]>();
  const add = (dir: 0 | 1, at: number, from: number, to: number) => { const k = `${dir}|${snap(at)}`; const l = lines.get(k); if (l) l.push([from, to]); else lines.set(k, [[from, to]]); };
  if (s.rooms.length) { add(0, 0, 0, b.length); add(0, b.width, 0, b.length); add(1, 0, 0, b.width); add(1, b.length, 0, b.width); }
  for (const r of s.rooms) { add(0, r.y, r.x, r.x + r.l); add(0, r.y + r.w, r.x, r.x + r.l); add(1, r.x, r.y, r.y + r.w); add(1, r.x + r.l, r.y, r.y + r.w); }
  const out: Wall[] = [];
  for (const [k, list] of lines) {
    const [dir, at] = k.split('|').map(Number) as [0 | 1, number];
    const far = dir ? b.length : b.width;
    const outer = Math.abs(at) < 0.01 || Math.abs(at - far) < 0.01;
    const merged: [number, number][] = [];
    for (const x of list.sort((p, q) => p[0] - q[0])) { const last = merged[merged.length - 1]; if (last && x[0] <= last[1] + 0.01) last[1] = Math.max(last[1], x[1]); else merged.push([...x]); }
    for (const [from, to] of merged) {
      const [lo, hi] = outer ? (at < 0.01 ? [-b.outerWall, 0] : [at, at + b.outerWall]) : [at - b.innerWall / 2, at + b.innerWall / 2];
      // The outer walls in x direction close the corners.
      const [f, t] = outer && !dir ? [from - b.outerWall, to + b.outerWall] : [from, to];
      out.push({ dir, at, from, to, outer, min: dir ? [lo, f] : [f, lo], max: dir ? [hi, t] : [t, hi] });
    }
  }
  return out;
}
/** Wall pieces with their height range above the floor: openings are cut out. */
export function wallPieces(b: Building, s: Storey): { min: [number, number, number]; max: [number, number, number]; outer: boolean; glass?: boolean }[] {
  const out: ReturnType<typeof wallPieces> = [];
  for (const w of wallsOf(b, s)) {
    const k = w.dir;
    const put = (f: number, t: number, z0: number, z1: number, glass = false) => {
      if (t - f < 0.005 || z1 - z0 < 0.005) return;
      const min: [number, number, number] = [...w.min, z0]; const max: [number, number, number] = [...w.max, z1];
      min[k] = f; max[k] = t;
      if (glass) { const o = k ? 0 : 1; const mid = (min[o] + max[o]) / 2; min[o] = mid - 0.02; max[o] = mid + 0.02; }
      out.push({ min, max, outer: w.outer, ...(glass && { glass }) });
    };
    let at = w.min[k];
    const own = s.openings.filter((o) => o.dir === w.dir && Math.abs((o.dir ? o.x : o.y) - w.at) < 0.06 && (o.dir ? o.y : o.x) > w.from && (o.dir ? o.y : o.x) < w.to).sort((p, q) => (k ? p.y - q.y : p.x - q.x));
    for (const o of own) {
      const m = o.dir ? o.y : o.x;
      const [f, t] = [m - o.width / 2, m + o.width / 2];
      const [sill, head] = rangeOf(o);
      put(at, f, 0, s.height);
      put(f, t, 0, sill); put(f, t, Math.min(head, s.height), s.height);
      if (o.kind === 'window') put(f, t, sill, Math.min(head, s.height), true);
      at = t;
    }
    put(at, w.max[k], 0, s.height);
  }
  return out;
}
