import { FIRE_PARTS, planFire } from './fireSafety';
import { addHeater, addOutdoor, DEMAND, emptyHouse, onRoomWall, roomAt } from './building';
import { cloneDesign } from './edit';
import { equip, FIXTURES, seatOf } from './fixtures';
import type { Design, Fixture, FixtureKind, HouseRoom, Opening, OpeningType, P3, RoomUse, ServiceRun, Storey } from './model';
import { setRoof } from './roof';
import { roofPlant } from './roofPlant';
import { LANE, onSpine, pipe, planHall, planRisers, planStorey, RISER, spineOf, widthFor, type ServicePart } from './servicesPlan';
import { serviceRules, tidy } from './services';
import { acOnRoof, planAc } from './roomAc';
import { newStair } from './stairs';
import { uid } from './template';

/**
 * Office building as a starting point: basement with parking, storage and plant rooms, ground floor with conference hall and
 * reception, and any number of equal office storeys on one grid. Everything is ordinary project data afterwards and can be changed.
 */
export interface OfficeOptions {
  /** Office storeys above the ground floor. */
  floors: number;
  /** Width of one office, m. */
  module: number;
  /** Heat pumps in the cascade. */
  units: number;
  heating: boolean; furniture: boolean; services: boolean;
  /** Heat pumps, a second air handling unit, PV and collectors on the flat roof. */
  roof: boolean;
  /** Room AC units with controllers, sized by area and use of the room. */
  cooling: boolean;
  /** Fire compartments, escape routes, dampers, signs and emergency lights. */
  fire: boolean;
}
export const OFFICE: OfficeOptions = { floors: 8, module: 3.6, units: 5, heating: true, furniture: true, services: true, roof: true, cooling: true, fire: true };
export const OFFICE_LIMITS = { floors: [1, 12], module: [3.6, 4.5], units: [1, 10] } as const;

const r1 = (v: number) => Math.round(v * 10) / 10;
const MODULES = 16;
const DEEP = 7;
const HALL = 2.4;

/** Rooms with everything in them on another, still empty storey. Runs that pass several storeys stay where they are. */
export function copyStorey(design: Design, from: string, to: string): Design | null {
  const d = cloneDesign(design);
  const b = d.building;
  const [s, g] = [b?.storeys.find((x) => x.id === from), b?.storeys.find((x) => x.id === to)];
  if (!b || !s || !g || s === g || g.rooms.length || !s.rooms.length) return null;
  const [a, c] = [b.storeys.indexOf(s), b.storeys.indexOf(g)];
  const level = b.storeys.findIndex((x) => x.name === s.name);
  // Room numbers such as 1.07 follow the storey.
  const shift = c - a;
  const name = (n: string) => n.replace(/\b(\d{1,2})\.(\d{2})\b/, (_, p: string, q: string) => `${Number(p) + shift}.${q}`);
  void level;
  const rooms = new Map<string, string>();
  g.height = s.height; g.buildUp = s.buildUp; g.slab = s.slab;
  if (s.ceiling) g.ceiling = s.ceiling; else delete g.ceiling;
  g.rooms = s.rooms.filter((r) => r.use !== 'plant').map((r) => { const id = uid('rm'); rooms.set(r.id, id); return { ...r, id, name: name(r.name) }; });
  g.openings = s.openings.map((o) => ({ ...o, id: uid('op') }));
  b.items.push(...b.items.filter((i) => i.storey === from).map((i) => ({ ...i, id: uid('it'), storey: to })));
  const parts = b.fixtures?.filter((x) => x.storey === from).map((x) => ({ ...x, id: uid('fx'), storey: to, name: name(x.name) }));
  if (parts?.length) b.fixtures!.push(...parts);
  const top = s.height + 0.1;
  const runs = b.services?.runs.filter((x) => x.storey === from && x.pts.every((p) => p[2] > -0.5 && p[2] < top)).map((x) => ({ ...x, id: uid('sv'), storey: to, name: x.name.includes(s.name) ? x.name.replace(s.name, g.name) : name(x.name), pts: x.pts.map((p): P3 => [...p]) }));
  if (runs?.length) b.services!.runs.push(...runs);
  // A stair only if there is a storey above to lead to.
  if (c < b.storeys.length - 1) { const st = b.stairs?.filter((x) => x.storey === from).map((x) => ({ ...x, id: uid('sa'), storey: to })); if (st?.length) b.stairs!.push(...st); }
  for (const x of d.circuits) if (x.type === 'radiator') x.consumers.push(...x.consumers.filter((u) => u.place?.storey === from && rooms.has(u.place.room)).map((u) => ({ ...u, id: uid('u'), place: { ...u.place!, storey: to, room: rooms.get(u.place!.room)! } })));
  return d;
}

export interface OfficeResult { design: Design; left: { why: string; room: string }[] }

export function officeBuilding(lang: 'de' | 'en', options: Partial<OfficeOptions> = {}): OfficeResult {
  const o = { ...OFFICE, ...options };
  const t = (de: string, en: string) => (lang === 'de' ? de : en);
  const m = r1(o.module);
  const [L, W] = [r1(m * MODULES), 2 * DEEP + HALL];
  const [y1, y2] = [DEEP, DEEP + HALL];
  /** Collectors need a tank that takes their heat. */
  const solar = o.roof && o.heating;
  let d = emptyHouse(lang);
  const b = d.building!;
  const storey = (name: string, height: number, buildUp: number, ceiling?: number): Storey => ({ id: uid('st'), name, height, buildUp, slab: 0.25, rooms: [], openings: [], ...(ceiling && { ceiling }) });
  const upper = (n: number) => t(`${n}. Obergeschoss`, `Level ${n}`);
  Object.assign(b, {
    length: L, width: W, outerWall: 0.4, innerWall: 0.12, drop: 0.12, shaft: { x: r1(10 * m + 0.3), y: 2.6 },
    storeys: [storey(t('Untergeschoss', 'Basement'), 4, 0.15), storey(t('Erdgeschoss', 'Ground floor'), 4, 0.2, 3), ...Array.from({ length: o.floors }, (_, i) => storey(upper(i + 1), 3.2, 0.15, 2.5))],
  });
  const x = (k: number) => r1(k * m);
  const room = (s: Storey, use: RoomUse, name: string, k: number, n: number, y: number, w: number) => { const r: HouseRoom = { id: uid('rm'), name, use, x: x(k), y, l: r1(x(k + n) - x(k)), w, demand: DEMAND[use] }; s.rooms.push(r); return r; };
  const up = (s: Storey, use: RoomUse, name: string, k: number, n = 1) => room(s, use, name, k, n, 0, DEEP);
  const low = (s: Storey, use: RoomUse, name: string, k: number, n = 1) => room(s, use, name, k, n, y2, DEEP);
  const open = (s: Storey, kind: Opening['kind'], type: OpeningType, ox: number, oy: number, dir: 0 | 1, width: number, more: Partial<Opening> = {}) => s.openings.push({ id: uid('op'), kind, type, x: Math.round(ox * 100) / 100, y: Math.round(oy * 100) / 100, dir, width, ...more });
  const mid = (r: HouseRoom) => r.x + r.l / 2;
  /** Door to the corridor; it opens into the room. */
  const door = (s: Storey, r: HouseRoom, at = mid(r), type: OpeningType = 'swing', width = 0.9, more: Partial<Opening> = {}) => open(s, 'door', type, at, r.y ? y2 : y1, 0, width, { ...(r.y ? {} : { flip: true }), ...more });
  const window = (s: Storey, r: HouseRoom, width = 2.4) => { const n = Math.max(1, Math.round(r.l / m)); for (let i = 0; i < n; i++) open(s, 'window', width > 1.8 ? 'fixed' : 'turnTilt', r.x + ((i + 0.5) * r.l) / n, r.y ? W : 0, 0, width, { height: 1.4 }); };
  const [KG, EG] = [b.storeys[0]!, b.storeys[1]!];
  const FIRE = { fire: 'T30' };

  // ---- Basement ----
  const garage = room(KG, 'garage', t('Tiefgarage', 'Underground parking'), 4, 6, 0, W);
  const kgWest = room(KG, 'hall', t('Flur UG West', 'Corridor B west'), 0, 4, y1, HALL);
  const kgHall = room(KG, 'hall', t('Flur UG Ost', 'Corridor B east'), 10, 6, y1, HALL);
  const kgStair2 = up(KG, 'stairwell', t('Treppe 2, UG', 'Stair 2, basement'), 0);
  const store = up(KG, 'storage', t('Lager', 'Storage'), 1, 3);
  const pack = low(KG, 'packing', t('Verpackung', 'Packing area'), 0, 4);
  const kgShaft = up(KG, 'electric', t('Elektro und Steigezone', 'Electrical and risers'), 10);
  const kgStair = up(KG, 'stairwell', t('Treppe 1, UG', 'Stair 1, basement'), 11);
  up(KG, 'lift', t('Aufzug UG', 'Lift, basement'), 12);
  const fireRoom = up(KG, 'fire', t('Löschanlage', 'Fire safety room'), 13, 3);
  const hvac = low(KG, 'hvac', t('Lüftungszentrale', 'HVAC room'), 10, 4);
  const plant = low(KG, 'plant', t('Technikraum Heizung', 'Heating plant room'), 14, 2);
  door(KG, kgStair2, undefined, 'swing', 1, FIRE); door(KG, store, undefined, 'double', 1.6, FIRE); door(KG, pack, undefined, 'double', 1.6, FIRE); door(KG, kgShaft, undefined, 'swing', 1, FIRE); door(KG, kgStair, undefined, 'swing', 1, FIRE);
  open(KG, 'door', 'pocket', x(12) + m / 2, y1, 0, 0.9); door(KG, fireRoom, undefined, 'swing', 1, FIRE); door(KG, hvac, x(10) + 1.2, 'double', 1.6, FIRE);
  // The distributor stands along the corridor wall, so the plant room opens to the HVAC room.
  open(KG, 'door', 'swing', plant.x, plant.y + 4.6, 1, 1, FIRE);
  open(KG, 'door', 'swing', x(4), y1 + HALL / 2, 1, 1, { ...FIRE, flip: true }); open(KG, 'door', 'swing', x(10), y1 + HALL / 2, 1, 1, FIRE);
  open(KG, 'door', 'roller', x(4) + 2.8, W, 0, 5, { height: 2.3 });

  // ---- Ground floor ----
  room(EG, 'hall', t('Flur EG', 'Corridor G'), 0, MODULES, y1, HALL);
  const no = (s: number, n: number) => `${s}.${String(n).padStart(2, '0')}`;
  const egStair2 = up(EG, 'stairwell', t('Treppe 2, EG', 'Stair 2, ground floor'), 0);
  const hall = up(EG, 'conference', t('Konferenzsaal', 'Conference hall'), 1, 6);
  const clean = up(EG, 'other', t('Putzraum mit Verteiler', 'Cleaning room, manifold'), 7);
  clean.demand = 0;
  const egOffices = [up(EG, 'office', t('Büro 0.01', 'Office 0.01'), 8), up(EG, 'office', t('Büro 0.02', 'Office 0.02'), 9)];
  const egTech = up(EG, 'electric', t('Technikraum EG', 'Technical room G'), 10);
  const egStair = up(EG, 'stairwell', t('Treppe 1, EG', 'Stair 1, ground floor'), 11);
  const egLift = up(EG, 'lift', t('Aufzug EG', 'Lift, ground floor'), 12);
  const egWc = [up(EG, 'wc', t('WC Damen EG', 'Ladies G'), 13), up(EG, 'wc', t('WC Herren EG', 'Gents G'), 14)];
  const server = up(EG, 'server', t('Serverraum', 'Server room'), 15);
  const lobby = low(EG, 'reception', t('Empfang', 'Reception'), 0, 5);
  for (let i = 5; i < MODULES; i++) egOffices.push(low(EG, 'office', t(`Büro ${no(0, i - 2)}`, `Office ${no(0, i - 2)}`), i));
  door(EG, egStair2, undefined, 'swing', 1, FIRE); door(EG, hall, x(1) + 3, 'double', 1.8); door(EG, hall, x(7) - 3, 'double', 1.8); door(EG, clean); egOffices.forEach((r) => door(EG, r)); door(EG, egTech, undefined, 'swing', 1, FIRE); door(EG, egStair, undefined, 'swing', 1, FIRE);
  open(EG, 'door', 'pocket', mid(egLift), y1, 0, 0.9); egWc.forEach((r) => door(EG, r)); door(EG, server, undefined, 'swing', 1, FIRE); door(EG, lobby, x(2.5), 'double', 1.8);
  open(EG, 'door', 'terrace', x(2.5), W, 0, 3, { height: 2.4 });
  window(EG, hall); [egOffices[0]!, egOffices[1]!, ...egOffices.slice(2)].forEach((r) => window(EG, r)); for (const k of [0.5, 1.5, 3.5, 4.5]) open(EG, 'window', 'floorLength', x(k), W, 0, 2.4, { height: 2.6 });
  egWc.forEach((r) => window(EG, r, 0.8));

  // ---- Office storeys: one is planned, the others are copies ----
  const og = b.storeys[2]!;
  room(og, 'hall', t('Flur 1.00', 'Corridor 1.00'), 0, MODULES, y1, HALL);
  const ogStair2 = up(og, 'stairwell', t('Treppe 2, 1.90', 'Stair 2, 1.90'), 0);
  const offices: HouseRoom[] = [];
  let count = 0;
  for (let i = 1; i < 10; i++) offices.push(up(og, 'office', t(`Büro ${no(1, ++count)}`, `Office ${no(1, count)}`), i));
  const tech = up(og, 'electric', t('Technikraum 1.91', 'Technical room 1.91'), 10);
  const ogStair = up(og, 'stairwell', t('Treppe 1, 1.92', 'Stair 1, 1.92'), 11);
  const ogLift = up(og, 'lift', t('Aufzug 1.93', 'Lift 1.93'), 12);
  const wc = [up(og, 'wc', t('WC Damen 1.94', 'Ladies 1.94'), 13), up(og, 'wc', t('WC Herren 1.95', 'Gents 1.95'), 14)];
  const copy = up(og, 'other', t('Kopierraum 1.96', 'Copy room 1.96'), 15);
  copy.demand = 0;
  const meet = low(og, 'meeting', t('Besprechung 1.97', 'Meeting room 1.97'), 10);
  for (let i = 0; i < MODULES; i++) if (i !== 10) offices.push(low(og, 'office', t(`Büro ${no(1, ++count)}`, `Office ${no(1, count)}`), i));
  door(og, ogStair2, undefined, 'swing', 1, FIRE); offices.forEach((r) => door(og, r)); door(og, tech, undefined, 'swing', 1, FIRE); door(og, ogStair, undefined, 'swing', 1, FIRE); open(og, 'door', 'pocket', mid(ogLift), y1, 0, 0.9); wc.forEach((r) => door(og, r)); door(og, copy); door(og, meet);
  offices.forEach((r) => window(og, r)); wc.forEach((r) => window(og, r, 0.8)); window(og, copy); window(og, meet);

  // ---- Stairs ----
  const stair = (s: Storey, r: HouseRoom, n: number) => { const st = newStair('halfLanding', s.id, t(`Treppe ${n}`, `Stair ${n}`), mid(r), 3.1); Object.assign(st, { width: 1.25, going: 0.28, gap: 0.2, build: 'concrete', use: 'other', turns: 3 }); (b.stairs ??= []).push(st); };
  stair(KG, kgStair, 1); stair(KG, kgStair2, 2); stair(EG, egStair, 1); stair(EG, egStair2, 2);
  // The top storey has no stair upwards; the parts of all storeys leave the place free.
  stair(og, ogStair, 1); stair(og, ogStair2, 2);

  // ---- Furniture and fixed parts ----
  const list = (b.fixtures = []) as Fixture[];
  const add = (s: Storey, kind: FixtureKind, px: number, py: number, more: Partial<Fixture> = {}) => { const size = more.size ?? FIXTURES[kind].size; const seat = seatOf(b, s, kind, px, py, size, more.turns); if (!seat) throw new Error(`${kind} ${px} ${py}`); const q: Fixture = { id: uid('fx'), kind, name: FIXTURES[kind].name[lang === 'de' ? 0 : 1], storey: s.id, ...seat, ...more }; list.push(q); return q; };
  const free = (s: Storey, kind: FixtureKind, px: number, py: number, turns: 0 | 1 | 2 | 3 = 0, more: Partial<Fixture> = {}) => { const q = add(s, kind, px, py, more); Object.assign(q, { x: Math.round(px * 1000) / 1000, y: Math.round(py * 1000) / 1000, turns }); return q; };
  const out = (r: HouseRoom, depth: number) => (r.y ? W - depth : depth);
  const desk = (s: Storey, r: HouseRoom) => { add(s, 'desk', r.x + 0.3, out(r, 1.5)); add(s, 'desk', r.x + r.l - 0.3, out(r, 3.4)); };
  const sanitary = (s: Storey, ladies: HouseRoom, gents: HouseRoom) => {
    const w = gents.x;
    for (const c of [1.5, 2.6, 3.7]) add(s, 'toilet', w - 0.2, c);
    for (const c of [1.5, 2.6]) add(s, 'toilet', w + 0.2, c);
    for (const c of [3.5, 4.3]) add(s, 'urinal', w + 0.1, c);
    for (const n of [-1, 1]) for (const c of [5.1, 5.9]) add(s, 'basin', w + n * 0.1, c);
    // With collectors the tank in the basement supplies the basins.
    if (!solar) for (const n of [-1, 1]) { const q = add(s, 'waterHeater', w + n * 0.1, 5.5); q.z = 0.45; }
    void ladies;
  };
  if (o.furniture) {
    for (const r of [...egOffices]) desk(EG, r);
    for (const r of offices) desk(og, r);
    for (let i = 0; i < 6; i++) for (const y of [1.5, 2.6, 3.7]) free(EG, 'chairs', hall.x + 1.9 + i * 3.55, y, 2);
    add(EG, 'packTable', hall.x + 0.2, 5.4, { size: [1400, 700, 1050], name: t('Rednerpult', 'Lectern') });
    free(EG, 'counter', lobby.x + 4, y2 + 3.4, 0);
    for (const k of [12, 15]) free(EG, 'chairs', lobby.x + k, y2 + 4.2, 0, { size: [1650, 550, 850], name: t('Wartebereich', 'Waiting area') });
    free(og, 'meetingTable', mid(meet), W - 3.2, 1);
    for (const k of [0.8, 2.2]) add(EG, 'serverRack', server.x + k, 0.3);
    for (const k of [0.2, 1]) add(KG, 'palletRack', store.x + (k < 0.5 ? 0.4 : store.l - 0.4), 3.4);
    for (const k of [1.7, 4.7, 7.7]) add(KG, 'palletRack', store.x + k + 0.5, 0.4);
    for (const k of [2.4, 6, 9.6, 12.4]) add(KG, 'packTable', pack.x + k, W - 0.3);
  }
  const lifts: [Storey, HouseRoom][] = [[KG, KG.rooms.find((r) => r.use === 'lift')!]];
  for (const [s, r] of lifts) free(s, 'liftCar', mid(r), y1 - 1.05, 0);
  sanitary(EG, egWc[0]!, egWc[1]!); sanitary(og, wc[0]!, wc[1]!);
  // Parking: both sides of the lane, the gate takes two places.
  const slots = Math.floor((garage.l - 0.4) / 2.65);
  for (let i = 0; i < slots; i++) { const px = garage.x + 0.2 + (garage.l - 0.4) * ((i + 0.5) / slots); free(KG, 'car', px, 2.75, 0); if (px > garage.x + 5.6) free(KG, 'car', px, W - 2.75, 0); }

  // ---- Technical parts ----
  free(KG, 'fireTank', fireRoom.x + fireRoom.l - 2.3, 1.4, 0); free(KG, 'firePumps', fireRoom.x + 5.2, 1.2, 0); free(KG, 'alarmValve', fireRoom.x + 2.4, 5.2, 0);
  add(EG, 'firePanel', lobby.x + 0.1, W - 2); add(KG, 'waterEntry', x(14) + 1.8, 0.1);
  free(KG, 'airUnit', hvac.x + 8.2, W - 1.9, 0, { size: [6400, 2100, 2300] });
  add(KG, 'board', kgShaft.x + kgShaft.l - 0.1, 3.4, { size: [1200, 400, 2000], z: 1.05 });
  add(KG, 'station', hvac.x + hvac.l - 0.1, y2 + 2.4);
  add(EG, 'rack', server.x + server.l - 0.1, 3.6, { size: [800, 800, 2000], z: 1.0 }); add(EG, 'recorder', server.x + server.l - 0.1, 5, { z: 1.4 }); add(EG, 'alarmPanel', lobby.x + 0.1, W - 3);
  for (const [s, r] of [[EG, egTech], [og, tech]] as const) add(s, 'subBoard', r.x + r.l - 0.1, 5.7, { size: [800, 250, 1200], z: 1.4, mm2: 25 });
  add(og, 'rack', tech.x + tech.l - 0.1, 1.2, { size: [600, 450, 900], z: 1.4 }); add(EG, 'station', egTech.x + egTech.l - 0.1, 4.3); add(og, 'station', tech.x + tech.l - 0.1, 4.3);
  // Stairs get their light at the wall, the flights take the place below the ceiling.
  for (const [s, r] of [[KG, kgStair], [KG, kgStair2], [EG, egStair], [EG, egStair2], [og, ogStair], [og, ogStair2]] as const) add(s, 'wallLight', r.x + r.l - 0.1, y1 - 0.6, { z: 2.1 });
  // Security and detection.
  for (const [s, y0] of [[EG, 0], [og, 0]] as const) { void y0; for (const k of [0.15, 15.85]) add(s, 'camera', x(k), y1 + 1.2, { z: 2.35 }); for (const k of [0.8, 11.15]) add(s, 'callPoint', x(k), y1 + 0.1); for (const k of [3.95, 13.95]) { add(s, 'hoseCabinet', x(k), y1 + 0.1); add(s, 'extinguisher', x(k) - 0.9, y1 + 0.1); } add(s, 'siren', x(9), y1 + 0.1, { z: 2.25 }); }
  add(EG, 'camera', lobby.x + lobby.l - 0.2, W - 0.6, { z: 2.6 }); add(EG, 'camera', x(2.5) - 2.6, W + 0.6, { z: 3 }); add(EG, 'reader', x(2.5) + 2.1, W + 0.6); add(EG, 'intercom', x(2.5) + 2.5, W + 0.6);
  add(KG, 'camera', garage.x + 0.2, y1 + 0.4, { z: 2.5 }); add(KG, 'camera', garage.x + garage.l - 0.2, y1 + 0.4, { z: 2.5 }); add(KG, 'callPoint', garage.x + garage.l - 0.1, y1 + 2.1); add(KG, 'extinguisher', garage.x + garage.l - 0.1, y1 + 0.2);
  for (const k of [6, 9]) add(KG, 'co2', x(k), 0.1, { name: t('CO-Fühler Garage', 'CO sensor, garage') });
  add(KG, 'wallbox', garage.x + 1.4, 0.1); add(KG, 'wallbox', garage.x + 4.1, 0.1);
  for (const [s, rooms] of [[EG, [...egOffices, lobby]], [og, [...offices, meet]]] as const) for (const r of rooms) { const z = 1.5; add(s, 'roomController', r.x + 0.1, r.y ? y2 + 0.7 : y1 - 0.7, { z }); }

  // ---- Services of the storeys with a corridor ----
  const left: OfficeResult['left'] = [];
  const PARTS: ServicePart[] = ['fire', 'air', 'tray', 'water'];
  if (solar) d = addHeater(d, KG.id, 'dhw', plant.x + 6.65, W - 0.9, lang, { size: [800, 800, 1900] })?.design ?? d;
  if (o.services) {
    for (const s of [EG, og]) { const r = planStorey(d, s.id, PARTS, lang); if (r) { d = r.design; left.push(...r.left); } }
    d = basement(d, lang, { garage: garage.id, west: kgWest.id, hall: kgHall.id, fire: fireRoom.id, hvac: hvac.id }, o.roof);
  }
  // Ceiling parts between lights, air outlets and sprinklers.
  const target = d.building!;
  for (const s of [target.storeys[1]!, target.storeys[2]!]) for (const r of s.rooms) {
    const put = (kind: FixtureKind, px: number, py: number) => target.fixtures!.push({ id: uid('fx'), kind, name: FIXTURES[kind].name[lang === 'de' ? 0 : 1], storey: s.id, x: Math.round(px * 1000) / 1000, y: Math.round(py * 1000) / 1000, turns: 0 });
    if (r.use === 'hall') { for (let i = 0; i < 5; i++) put('fireDetector', r.x + (r.l * (i + 0.5)) / 5 + 0.75, r.y + 1.6); for (const k of [0.27, 0.77]) put('accessPoint', r.x + r.l * k, r.y + 1.75); continue; }
    if (['lift', 'stairwell'].includes(r.use)) continue;
    const n = Math.max(1, Math.round(r.l / 7.2));
    for (let i = 0; i < n; i++) { put('fireDetector', r.x + (r.l * (i + 0.5)) / n + (n > 1 ? 0.6 : 0.7), r.y + 3.9); if (['office', 'meeting', 'conference', 'reception'].includes(r.use)) put('presence', r.x + (r.l * (i + 0.5)) / n + (n > 1 ? 0.6 : 0.7), r.y + 3.1); }
  }
  let units = 0;
  if (o.cooling) for (const s of [d.building!.storeys[1]!, d.building!.storeys[2]!]) { const r = planAc(d, s.id, lang); if (r) { d = r.design; units += r.units; left.push(...r.left); } }
  // Heating before the copies, so that the copies bring their radiators along.
  if (o.heating) d = heating(d, lang, o, { hall: hall.id, lobby: lobby.id, clean: clean.id, tech: egTech.id, offices: egOffices.map((r) => r.id), wc: egWc.map((r) => r.id), upper: wc.map((r) => r.id), plant: plant.id, x: x(15) + 1 });
  const three = [d.building!.storeys[0]!, d.building!.storeys[1]!, d.building!.storeys[2]!];
  const eq = equip(d, three.flatMap((s) => s.rooms.filter((r) => r.use !== 'lift').map((r) => r.id)), ['power', 'data'], (k) => FIXTURES[k].name[lang === 'de' ? 0 : 1]);
  d = eq.design;
  // Assumed power of a ceiling light; without it every light circuit counts with its fuse.
  for (const f of d.building!.fixtures!) if (['light', 'wallLight'].includes(f.kind)) f.watts ??= 36;
  // In the basement the lights hang below ducts and trays.
  for (const f of d.building!.fixtures!) if (f.storey === d.building!.storeys[0]!.id && FIXTURES[f.kind].mount === 'ceiling' && f.kind !== 'sprinkler') f.z = 2.36;
  if (o.fire) for (const s of d.building!.storeys.slice(0, 3)) { const r = planFire(d, s.id, FIRE_PARTS, lang); if (r) { d = r.design; left.push(...r.left.map((room) => ({ why: 'fireNoPlace', room }))); } }
  if (o.floors < 2) d.building!.stairs = d.building!.stairs!.filter((q) => q.storey !== d.building!.storeys[2]!.id);
  for (let i = 3; i < d.building!.storeys.length; i++) d = copyStorey(d, d.building!.storeys[2]!.id, d.building!.storeys[i]!.id) ?? d;
  d = setRoof(d, 'flat') ?? d;
  if (o.services) { d = planRisers(d, lang)?.design ?? d; d = wetRisers(d, lang, x(14)); }
  if (!o.roof && units) { const r = acOnRoof(d, lang, x(9), 9); d = r.design; }
  if (o.roof) { const r = roofPlant(d, lang, { units: o.heating, air: o.services, ac: units > 0, pv: true, thermal: solar }); d = r.design; left.push(...r.left.map((why) => ({ why, room: '' }))); }
  d.rules = { ...d.rules, material: 'steel', maxVelocity: 1 };
  return { design: d, left };
}

/** Floor heating in 24 zones on the ground floor with two manifolds, two radiators in the restrooms of each office storey, heat pumps outside. */
function heating(d0: Design, lang: 'de' | 'en', o: OfficeOptions, r: { hall: string; lobby: string; clean: string; tech: string; offices: string[]; wc: string[]; upper: string[]; plant: string; x: number }): Design {
  let d = d0;
  const t = (de: string, en: string) => (lang === 'de' ? de : en);
  const b = d.building!;
  const EG = b.storeys[1]!;
  const of = (id: string) => b.storeys.flatMap((s) => s.rooms).find((q) => q.id === id)!;
  const floor = EG.rooms.find((q) => q.use === 'hall')!;
  const zone = (q: HouseRoom, circuit: string | undefined, strip?: [number, number]) => { const made = addHeater(d, EG.id, 'floor', q.x + q.l / 2, q.y + q.w / 2, lang, { ...(circuit && { circuit }), ...(strip && { strip }) }); if (!made) throw new Error(q.name); d = made.design; return made.id; };
  // Three manifolds keep the pipes short: hall and lobby, offices in the middle, offices and restrooms in the east.
  const first = zone(of(r.hall), undefined, [0, 4]).split('.')[0]!;
  const a = d.circuits.find((c) => c.id === first)!;
  a.name = t('Fußbodenheizung EG Saal und Empfang', 'Floor heating G hall and lobby');
  const more = (name: string, id: string): string => {
    const q = of(id);
    const from = d.circuits.find((c) => c.id === first)!;
    const one = structuredClone(from.consumers[0]!);
    const c = { ...structuredClone(from), id: uid('c'), name, consumers: [{ ...one, id: uid('u'), name: q.name, place: { ...one.place!, room: q.id, x: q.x + q.l / 2, y: q.y + q.w / 2 } }] };
    for (const list of [c.supply, c.ret]) list.forEach((i) => { i.id = uid(i.kind); });
    delete c.consumers[0]!.place!.strip;
    d.circuits.push(c);
    return c.id;
  };
  const [up2, below] = [r.offices.slice(0, 2), r.offices.slice(2)];
  const second = more(t('Fußbodenheizung EG Mitte', 'Floor heating G centre'), up2[0]!);
  const third = more(t('Fußbodenheizung EG Ost', 'Floor heating G east'), r.wc[0]!);
  for (let k = 1; k < 4; k++) zone(of(r.hall), first, [k, 4]);
  for (let k = 0; k < 3; k++) zone(of(r.lobby), first, [k, 3]);
  zone(floor, first, [0, 2]);
  for (const id of [up2[1]!, ...below.slice(0, 5)]) zone(of(id), second);
  for (const id of [r.wc[1]!, ...below.slice(5)]) zone(of(id), third);
  zone(floor, third, [1, 2]);
  const seat = (c: string, id: string, side: -1 | 1) => { const [q, w] = [d.circuits.find((k) => k.id === c)!, of(id)]; q.manifold = { storey: EG.id, ...onRoomWall(d.building!, w, side < 0 ? w.x + 0.05 : w.x + w.l - 0.05, w.w / 2 - (id === r.tech ? 1.9 : 0), [(2 * q.consumers.length + 3) * 100, 0, 0]) }; };
  seat(first, r.clean, -1); seat(second, r.clean, 1); seat(third, r.tech, 1);
  for (const id of r.upper) { const q = of(id); const n = d.circuits.find((c) => c.type === 'radiator')?.id; const made = addHeater(d, b.storeys[2]!.id, 'radiator', q.x + q.l / 2, 0.05, lang, { ...(n && { circuit: n }) }); if (made) d = made.design; }
  const rad = d.circuits.find((c) => c.type === 'radiator');
  if (rad) rad.name = t('Heizkörper WC, alle Geschosse', 'Radiators, restrooms');
  Object.assign(d.plant, { units: o.units, bufferLitres: 500, dhwPriority: false });
  return addOutdoor(d, r.x, d.building!.width + 1) ?? d;
}

/** Mains and rooms of the basement: from pumps and air handling unit to the shaft, to the garage and to the storage rooms. */
function basement(d0: Design, lang: 'de' | 'en', id: { garage: string; west: string; hall: string; fire: string; hvac: string }, roof: boolean): Design {
  const t = (de: string, en: string) => (lang === 'de' ? de : en);
  let d = d0;
  const s = d.building!.storeys[0]!;
  const of = (k: string) => d.building!.storeys[0]!.rooms.find((r) => r.id === k)!;
  const rules = serviceRules(d.building);
  const sp = spineOf(d.building!, s)!;
  // Layers from the top: heating pipes, sprinklers, trays, ducts.
  const main = s.height - 0.4;
  const base = { storey: s.id };
  const add = (x: Omit<ServiceRun, 'id' | 'storey'>) => { const b = d.building!; (b.services ??= { runs: [] }).runs.push({ ...x, ...base, id: uid('sv'), pts: tidy(x.pts) }); };
  const u0 = sp.shaft!.x;
  const flows = (sys: string) => { const all = d.building!.services!.runs.filter((x) => x.sys === sys && x.shape === 'duct'); const per = d.building!.storeys.slice(1).map((q) => all.filter((x) => x.storey === q.id).reduce((m, x) => Math.max(m, x.flow ?? 0), 0)); return per[0]! + (roof ? 0 : (per[1] ?? 0) * (d.building!.storeys.length - 2)); };
  // Sprinkler: pumps, alarm valve, main in the corridor, garage and western rooms.
  const c = LANE.fire;
  const z = main;
  const f = of(id.fire);
  const name = t('Sprinklerhauptleitung UG', 'Sprinkler main basement');
  const [vx, vy] = [f.x + 2.4, 5.2];
  add({ ...pipe('SPR', 100), name: t('Pumpen bis Alarmventil', 'Pumps to alarm valve'), pts: [[f.x + 5.2, 1.65, 0.9], [f.x + 5.2, 3.6, 0.9], [vx, 3.6, 0.9], [vx, vy - 0.2, 0.9]], hang: false });
  add({ ...pipe('SPR', 100), name: t('Saugleitung vom Behälter', 'Suction from the tank'), pts: [[f.x + f.l - 4.3, 1.4, 0.5], [f.x + 6.1, 1.4, 0.5]], hang: false });
  add({ ...pipe('SPR', 100), name, pts: [[vx, vy, 1.5], [vx, vy, z], onSpine(sp, vx, c, z), onSpine(sp, u0 + RISER.fire[0], c, z)] });
  add({ ...pipe('SPR', 100), name, pts: [onSpine(sp, u0 + RISER.fire[0], c, z), onSpine(sp, u0 + RISER.fire[0], RISER.fire[1], z)] });
  const g = planHall(d, s.id, id.garage, lang, z);
  if (g) { d = g.design; add({ ...pipe('SPR', 80), name, pts: [onSpine(sp, u0 + RISER.fire[0], c, z), [g.end[0], sp.zero + c, z], g.end] }); }
  // Heads in the corridor and the rooms beside it, from branches at the height of the main.
  const heads = (r: HouseRoom, from: P3, n: number, m: number) => {
    const at = (i: number, k: number): [number, number] => [r.x + (r.l * (i + 0.5)) / n, r.y + (r.w * (k + 0.5)) / m];
    for (let i = 0; i < n; i++) {
      const [x] = at(i, 0);
      const far = Math.abs(at(i, 0)[1] - from[1]) > Math.abs(at(i, m - 1)[1] - from[1]) ? at(i, 0)[1] : at(i, m - 1)[1];
      add({ ...pipe('SPR', m > 2 ? 32 : 25), name: `Sprinkler ${r.name}`, pts: [[x, from[1], z], [x, from[1], z - 0.14], [x, far, z - 0.14]] });
      for (let k = 0; k < m; k++) { const [, y] = at(i, k); add({ ...pipe('SPR', 15), name: t('Anschluss Sprinkler', 'Sprinkler drop'), pts: [[x, y, z - 0.14], [x, y, z - 0.26]], hang: false }); d.building!.fixtures!.push({ id: uid('fx'), kind: 'sprinkler', name: FIXTURES.sprinkler.name[lang === 'de' ? 0 : 1], storey: s.id, x: Math.round(x * 1000) / 1000, y: Math.round(y * 1000) / 1000, turns: 0, z: Math.round((z - 0.26) * 1000) / 1000 }); }
    }
  };
  const west = of(id.west);
  const wy = west.y + c;
  const all = d.building!.storeys[0]!.rooms;
  const by = (use: RoomUse) => all.find((r) => r.use === use)!;
  if (g) add({ ...pipe('SPR', 80), name: t('Sprinklerhauptleitung UG West', 'Sprinkler main basement west'), pts: [g.start, [west.x + west.l + 0.3, wy, z], [west.x + 1, wy, z]].map((p, i, l): P3 => (i === 0 ? l[0] as P3 : p as P3)) });
  heads(by('storage'), [0, wy, z], 3, 2); heads(by('packing'), [0, wy, z], 4, 2);
  const hv = of(id.hvac);
  heads(hv, [0, sp.zero + c, z], 4, 2);
  // Air handling unit: ducts to the shaft and to the outer wall.
  const [sup, ext] = [flows('ZUL'), flows('ABL')];
  const unit = d.building!.fixtures!.find((x) => x.kind === 'airUnit')!;
  const h = 700;
  const [wS, wE] = [widthFor(sup, rules.mainSpeed * 1.3, h), widthFor(ext, rules.mainSpeed * 1.3, h)];
  const top = s.height - 0.45;
  const [sx, ex] = [u0 + RISER.supply[0], u0 + RISER.extract[0]];
  const yS = unit.y - 1.9; const yE = unit.y - 2.9;
  const L = 6.4;
  const duct = (sys: string, w: number, flow: number, n: string, pts: P3[]) => add({ sys, shape: 'duct', size: [w, h], name: n, flow, unit: 'm³/h', pts });
  void yE; void top;
  const zd = s.height - 1.17;
  duct('ZUL', wS, sup, t('Zuluft RLT-Gerät', 'Supply air from the unit'), [[unit.x - L / 2 + 0.8, unit.y, 2.2], [unit.x - L / 2 + 0.8, unit.y, zd], [unit.x - L / 2 + 0.8, yS, zd], [sx, yS, zd], [sx, sp.zero + RISER.supply[1] * sp.way, zd]]);
  void ex;
  duct('ABL', wE, ext, t('Abluft zum RLT-Gerät', 'Extract air to the unit'), [[ex, sp.zero + RISER.extract[1] * sp.way, zd], [ex, sp.zero + HALL + 1.2, zd], [unit.x - 0.2, sp.zero + HALL + 1.2, zd], [unit.x - 0.2, unit.y, zd], [unit.x - 0.2, unit.y, 2.2]]);
  const wall = d.building!.width;
  for (const [sys, k, de, en] of [['AUL', 1.3, 'Außenluft', 'Outdoor air'], ['FOL', 2.8, 'Fortluft', 'Exhaust air']] as const) {
    const px = unit.x + k;
    duct(sys, sys === 'AUL' ? wS : wE, sys === 'AUL' ? sup : ext, t(de, en), sys === 'AUL' ? [[px, wall + 0.35, zd], [px, unit.y, zd], [px, unit.y, 2.2]] : [[px, unit.y, 2.2], [px, unit.y, zd], [px, wall + 0.35, zd]]);
    d.building!.fixtures!.push({ id: uid('fx'), kind: 'airGrille', name: t(`Wetterschutzgitter ${de}`, `Louvre ${en.toLowerCase()}`), storey: s.id, x: px, y: Math.round((wall + d.building!.outerWall + 0.04) * 1000) / 1000, turns: 0, z: zd, size: [1400, 80, 700] });
  }
  // Trays from the electrical room.
  for (const [k, sys, w, de, en] of [['power', 'ELT', 300, 'Trasse Starkstrom UG', 'Power tray basement'], ['data', 'IT', 200, 'Trasse Daten UG', 'Data tray basement']] as const) {
    const cc = k === 'power' ? LANE.power : LANE.power + 0.45;
    const zt = main - 0.27;
    add({ sys, shape: 'tray', size: [w, 60], name: t(de, en), pts: [onSpine(sp, sp.from + 0.3, cc, zt), onSpine(sp, sp.to - 0.4, cc, zt)] });
    const u = u0 + RISER[k][0];
    add({ sys, shape: 'tray', size: [w, 60], name: t(de, en), pts: k === 'power' ? [onSpine(sp, u, RISER[k][1], zt), onSpine(sp, u, cc, zt)] : [onSpine(sp, u, RISER[k][1], zt + 0.1), onSpine(sp, u, cc, zt + 0.1), onSpine(sp, u, cc, zt)] });
  }
  void roomAt;
  return d;
}

/** Cold water and waste through all storeys in the wall between the restrooms. */
function wetRisers(d0: Design, lang: 'de' | 'en', wall: number): Design {
  const d = cloneDesign(d0);
  const b = d.building!;
  const t = (de: string, en: string) => (lang === 'de' ? de : en);
  const own = (sys: string, least = sys.startsWith('PWH') ? 15 : 32) => b.storeys.flatMap((s, i) => { const q = b.services!.runs.find((x) => x.storey === s.id && x.sys === sys && x.dn !== undefined && x.dn >= least && x.pts.every((p) => Math.abs(p[0] - wall) < (least < 32 ? 0.15 : 0.02))); return q ? [{ i, q }] : []; });
  const height = (i: number, z: number) => { let h = z; for (let k = 0; k < i; k++) h += b.storeys[k]!.height + b.storeys[k + 1]!.slab + b.storeys[k + 1]!.buildUp; return h; };
  const KG = b.storeys[0]!;
  const add = (x: Omit<ServiceRun, 'id' | 'storey'>) => b.services!.runs.push({ ...x, id: uid('sv'), storey: KG.id, pts: tidy(x.pts), hang: x.hang ?? false });
  const cold = own('PWC');
  const waste = own('SW');
  const z = KG.height - 0.35;
  if (cold.length) {
    const last = cold[cold.length - 1]!;
    const p = last.q.pts[0]!;
    const entry = b.fixtures!.find((x) => x.kind === 'waterEntry')!;
    add({ ...pipe('PWC', 50), insulation: 13, name: t('Steigleitung Kaltwasser', 'Cold water riser'), pts: [[p[0], p[1], z], [p[0], p[1], height(last.i, p[2])]] });
    add({ ...pipe('PWC', 50), insulation: 13, name: t('Kaltwasser UG', 'Cold water basement'), pts: [[entry.x, entry.y, 1.45], [entry.x, entry.y, z], [entry.x, 1.2, z], [p[0], 1.2, z], [p[0], p[1], z]] });
  }
  // Hot water and circulation from the tank in the plant room.
  const hot = own('PWH');
  const tank = d.circuits.find((c) => c.type === 'dhw')?.consumers.find((u) => u.place)?.place;
  if (hot.length && tank) {
    const last = hot[hot.length - 1]!;
    const p = last.q.pts[0]!;
    const back = own('PWHC').find((x) => x.i === last.i)?.q.pts.at(-1) ?? p;
    const top = tank.size[2] / 1000 + 0.05;
    const zh = KG.height - 0.95;
    add({ ...pipe('PWH', 40), insulation: 30, name: t('Steigleitung Warmwasser', 'Hot water riser'), pts: [[p[0], p[1], zh], [p[0], p[1], height(last.i, p[2])]] });
    add({ ...pipe('PWH', 40), insulation: 30, name: t('Warmwasser UG vom Speicher', 'Hot water basement from the tank'), pts: [[tank.x + 0.15, tank.y, top], [tank.x + 0.15, tank.y, zh], [tank.x + 0.15, p[1], zh], [p[0], p[1], zh]] });
    add({ ...pipe('PWHC', 20), insulation: 20, name: t('Steigleitung Zirkulation', 'Circulation riser'), pts: [[back[0], back[1], height(last.i, back[2])], [back[0], back[1], zh - 0.13]] });
    add({ ...pipe('PWHC', 20), insulation: 20, name: t('Zirkulation UG zum Speicher', 'Circulation basement to the tank'), pts: [[back[0], back[1], zh - 0.13], [tank.x - 0.15, back[1], zh - 0.13], [tank.x - 0.15, tank.y, zh - 0.13], [tank.x - 0.15, tank.y, top]] });
  }
  if (waste.length) {
    const last = waste[waste.length - 1]!;
    const p = last.q.pts[last.q.pts.length - 1]!;
    add({ sys: 'SW', shape: 'pipe', size: [110, 110], dn: 100, name: t('Fallleitung Schmutzwasser', 'Waste water stack'), pts: [[p[0], p[1], height(last.i, 0.6)], [p[0], p[1], z + 0.1]] });
    add({ sys: 'SW', shape: 'pipe', size: [160, 160], dn: 150, name: t('Grundleitung zum Kanal', 'Drain to the sewer'), pts: [[p[0], p[1], z + 0.1], [p[0], -b.outerWall - 0.6, z + 0.07]] });
  }
  return d;
}
