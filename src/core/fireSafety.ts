import { frameOf, roomAt } from './building';
import { cloneDesign } from './edit';
import type { Extra, Mark } from './extra';
import { FIXTURES, heightOf, onEdge, seatOf, sizeOf, wallPlaces } from './fixtures';
import type { Building, Design, FireRules, Fixture, FixtureKind, HouseRoom, Opening, RoomUse, Storey } from './model';
import { OPENINGS, rangeOf, typeOf } from './openings';
import type { P2 } from './solid';
import { stairsOf } from './stairs';
import { uid } from './template';

/**
 * Fire safety layout: rooms that form their own compartment, escape routes with their real length through the doors, signs,
 * emergency lights, alarm and extinguishers. A preliminary design; the fire protection concept of the project decides.
 */
/** 35 m and 20 m are the lengths usual in Germany (model building code § 33, workplace rule ASR A2.2); the others are own starting values. */
export const FIRE_RULES: FireRules = { route: 35, extinguisher: 20, detector: 60, lights: 8, minutes: 90 };
export const fireRules = (b: Building | undefined): FireRules => ({ ...FIRE_RULES, ...b?.fire?.rules });
const APART: ReadonlySet<RoomUse> = new Set(['stairwell', 'lift', 'electric', 'hvac', 'fire', 'server', 'plant', 'storage', 'packing', 'garage']);
/** Forms its own fire compartment or is closed off with fire-resisting walls. Proposal after the use, or as entered. */
export const isApart = (r: HouseRoom): boolean => r.cell ?? APART.has(r.use);
/** Both sides of a wall belong to different compartments. */
export const fireWall = (a: HouseRoom | null, c: HouseRoom | null): boolean => !!a && !!c && a !== c && (isApart(a) || isApart(c));
const E = 0.12;
/** Rooms on both sides of a door. */
export const sidesOf = (s: Storey, o: Opening): [HouseRoom | null, HouseRoom | null] => (o.dir ? [roomAt(s, o.x - E, o.y), roomAt(s, o.x + E, o.y)] : [roomAt(s, o.x, o.y - E), roomAt(s, o.x, o.y + E)]);
/** Doors in walls between two compartments. */
export const fireDoors = (b: Building): { storey: Storey; o: Opening }[] => b.storeys.flatMap((storey) => storey.openings.filter((o) => o.kind === 'door' && fireWall(...sidesOf(storey, o))).map((o) => ({ storey, o })));

// ---- Ways ----
const STEP = 0.2;
export interface Exit { at: P2; id: string; kind: 'stair' | 'outside'; name: string }
export interface EscapeWay { storey: number; room: HouseRoom; exit: Exit | null; length: number; pts: P2[] }
interface Net { w: number; h: number; room: Int16Array; gate: Uint8Array }
interface Level { net: Net; exits: Exit[]; dist: Float32Array; back: Int32Array; from: Int16Array }

const cellAt = (n: Net, p: P2) => { const [i, j] = [Math.floor(p[0] / STEP), Math.floor(p[1] / STEP)]; return i < 0 || j < 0 || i >= n.w || j >= n.h ? -1 : j * n.w + i; };
const mid = (n: Net, c: number): P2 => [((c % n.w) + 0.5) * STEP, (Math.floor(c / n.w) + 0.5) * STEP];

/** Rooms and door gaps of a storey as squares of 20 cm. Furniture and devices do not count. */
function netOf(b: Building, s: Storey): Net {
  const [w, h] = [Math.ceil(b.length / STEP), Math.ceil(b.width / STEP)];
  const n: Net = { w, h, room: new Int16Array(w * h).fill(-1), gate: new Uint8Array(w * h) };
  s.rooms.forEach((r, k) => {
    for (let j = Math.max(0, Math.round(r.y / STEP)); j < Math.min(h, Math.round((r.y + r.w) / STEP)); j++) for (let i = Math.max(0, Math.round(r.x / STEP)); i < Math.min(w, Math.round((r.x + r.l) / STEP)); i++) n.room[j * w + i] = k;
  });
  for (const o of s.openings) if (o.kind === 'door') {
    const half = Math.max(STEP / 2, o.width / 2 - 0.15);
    for (let u = -half; u <= half + 1e-6; u += STEP / 2) for (const v of [-0.15, 0.15]) { const c = cellAt(n, o.dir ? [o.x + v, o.y + u] : [o.x + u, o.y + v]); if (c >= 0) n.gate[c] = 1; }
  }
  return n;
}
/** Two neighbouring squares are connected: same room, or both in the gap of a door. */
const open = (n: Net, a: number, c: number) => n.room[c]! >= 0 && (n.room[a] === n.room[c] || (!!n.gate[a] && !!n.gate[c]));

function spread(n: Net, start: { cell: number; no: number }[], shut?: (room: number) => boolean): Pick<Level, 'dist' | 'back' | 'from'> {
  const size = n.w * n.h;
  const dist = new Float32Array(size).fill(Infinity);
  const back = new Int32Array(size).fill(-1);
  const from = new Int16Array(size).fill(-1);
  // Buckets of 5 cm: every step is 20 or 28 cm long.
  const buckets: number[][] = [];
  const put = (c: number, v: number) => { const k = Math.floor(v * 20); (buckets[k] ??= []).push(c); };
  for (const { cell, no } of start) if (cell >= 0) { dist[cell] = 0; from[cell] = no; put(cell, 0); }
  for (let k = 0; k < buckets.length; k++) for (const c of buckets[k] ?? []) {
    if (Math.floor(dist[c]! * 20) !== k) continue;
    const [i, j] = [c % n.w, Math.floor(c / n.w)];
    for (let dj = -1; dj <= 1; dj++) for (let di = -1; di <= 1; di++) {
      if (!di && !dj) continue;
      const [x, y] = [i + di, j + dj];
      if (x < 0 || y < 0 || x >= n.w || y >= n.h) continue;
      const q = y * n.w + x;
      if (!open(n, c, q) || shut?.(n.room[q]!)) continue;
      if (di && dj && (!open(n, c, j * n.w + x) || !open(n, c, y * n.w + i))) continue;
      const v = dist[c]! + (di && dj ? STEP * Math.SQRT2 : STEP);
      if (v < dist[q]! - 1e-5) { dist[q] = v; back[q] = c; from[q] = from[c]!; put(q, v); }
    }
  }
  return { dist, back, from };
}
/** Straight sight between two squares. */
function sees(n: Net, a: number, c: number): boolean {
  const [p, q] = [mid(n, a), mid(n, c)];
  const k = Math.max(1, Math.ceil(Math.hypot(q[0] - p[0], q[1] - p[1]) / (STEP / 2)));
  let last = a;
  for (let i = 1; i <= k; i++) { const m = cellAt(n, [p[0] + ((q[0] - p[0]) * i) / k, p[1] + ((q[1] - p[1]) * i) / k]); if (m !== last && !open(n, last, m)) return false; last = m; }
  return true;
}
/** The way along the squares, pulled straight. */
function pulled(n: Net, back: Int32Array, start: number): P2[] {
  const chain = [start];
  while (back[chain[chain.length - 1]!]! >= 0) chain.push(back[chain[chain.length - 1]!]!);
  const out = [start];
  for (let i = 0; i < chain.length - 1;) { let j = i + 1; let hop = 1; while (j + hop < chain.length && sees(n, chain[i]!, chain[j + hop]!)) { j += hop; hop = Math.min(hop * 2, 16); } while (j + 1 < chain.length && sees(n, chain[i]!, chain[j + 1]!)) j++; out.push(chain[j]!); i = j; }
  return out.map((c) => mid(n, c));
}
export const lengthOfWay = (p: readonly P2[]): number => p.slice(1).reduce((s, q, i) => s + Math.hypot(q[0] - p[i]![0], q[1] - p[i]![1]), 0);

/** Doors to stairwells, doors to the outside at ground level, and stairs that stand in a normal room. */
export function exitsOf(d: Design, storey: number): Exit[] {
  const b = d.building!;
  const s = b.storeys[storey]!;
  const f = frameOf(b);
  const out: Exit[] = [];
  const ground = Math.abs(f.levels[storey]! - f.ground) < 0.8;
  for (const o of s.openings) {
    if (o.kind !== 'door') continue;
    const [p, q] = sidesOf(s, o);
    const step = (k: number): P2 => (o.dir ? [o.x + k * E, o.y] : [o.x, o.y + k * E]);
    if (p && q) {
      if ((p.use === 'stairwell') === (q.use === 'stairwell')) continue;
      out.push({ at: step(p.use === 'stairwell' ? 1 : -1), id: o.id, kind: 'stair', name: (p.use === 'stairwell' ? p : q).name });
    } else if ((p || q) && ground && !['sectional', 'roller'].includes(typeOf(o))) out.push({ at: step(p ? -1 : 1), id: o.id, kind: 'outside', name: (p ?? q)!.name });
  }
  if (!s.rooms.some((r) => r.use === 'stairwell') && !ground) for (const x of stairsOf(d)) {
    const no = x.from;
    // Down from the storey above, up from a cellar.
    const down = no === storey - 1;
    if (!down && !(no === storey && f.levels[storey]! < f.ground)) continue;
    const p = down ? x.walk[x.walk.length - 1] : x.walk[0];
    if (p) out.push({ at: [p[0] + f.ox, p[1] + f.oy], id: x.stair.id, kind: 'stair', name: x.stair.name });
  }
  return out;
}

const cache = new WeakMap<Building, Map<number, Level>>();
function levelOf(d: Design, storey: number): Level {
  const b = d.building!;
  let all = cache.get(b);
  if (!all) cache.set(b, (all = new Map()));
  let l = all.get(storey);
  if (!l) {
    const s = b.storeys[storey]!;
    const net = netOf(b, s);
    const exits = exitsOf(d, storey);
    l = { net, exits, ...spread(net, exits.map((e, no) => ({ cell: cellAt(net, e.at), no })), (r) => s.rooms[r]!.use === 'lift') };
    all.set(storey, l);
  }
  return l;
}
const NO_WAY: ReadonlySet<RoomUse> = new Set(['stairwell', 'lift']);
/** The longest escape route out of every room of a storey. */
export function escapeWays(d: Design, storey: number): EscapeWay[] {
  const s = d.building!.storeys[storey]!;
  const { net, exits, dist, back, from } = levelOf(d, storey);
  const far = s.rooms.map((): [number, number] => [-1, -1]);
  for (let c = 0; c < dist.length; c++) { const r = net.room[c]!; if (r >= 0 && dist[c]! > far[r]![1]) far[r] = [c, dist[c]!]; }
  return s.rooms.flatMap((room, k): EscapeWay[] => {
    if (NO_WAY.has(room.use)) return [];
    const [c, v] = far[k]!;
    if (c < 0 || !Number.isFinite(v)) return [{ storey, room, exit: null, length: Infinity, pts: [] }];
    const pts = pulled(net, back, c);
    return [{ storey, room, exit: exits[from[c]!] ?? null, length: lengthOfWay(pts), pts }];
  });
}
/** Different stairs or doors to the outside that the rooms of a storey can use. */
export const waysOut = (d: Design, storey: number): number => new Set(levelOf(d, storey).exits.map((e) => `${e.kind}:${e.name}:${e.kind === 'outside' ? e.id : ''}`)).size;
/** Longest way on a storey to the next part of a kind, m. */
export function farFrom(d: Design, storey: number, kind: FixtureKind): { far: number; room: HouseRoom | null; at: P2 } {
  const b = d.building!;
  const s = b.storeys[storey]!;
  const { net } = levelOf(d, storey);
  return farthest(net, s, (b.fixtures ?? []).filter((x) => x.kind === kind && x.storey === s.id).map((x): P2 => [x.x, x.y]));
}
function farthest(net: Net, s: Storey, from: P2[]): { far: number; room: HouseRoom | null; at: P2; dist: Float32Array } {
  const { dist } = spread(net, from.map((p, no) => ({ cell: cellAt(net, p), no })), (r) => s.rooms[r]!.use === 'lift');
  let [c, v] = [-1, -1];
  for (let i = 0; i < dist.length; i++) { const r = net.room[i]!; if (r >= 0 && !NO_WAY.has(s.rooms[r]!.use) && dist[i]! > v) [c, v] = [i, dist[i]!]; }
  return { far: v, room: c < 0 ? null : s.rooms[net.room[c]!]!, at: c < 0 ? [0, 0] : mid(net, c), dist };
}

// ---- Layout ----
export type FirePart = 'signs' | 'lights' | 'alarm' | 'extinguishers' | 'doors';
export const FIRE_PARTS: readonly FirePart[] = ['signs', 'lights', 'alarm', 'extinguishers', 'doors'];
export const FIRE_KINDS: Record<Exclude<FirePart, 'doors'>, FixtureKind[]> = { signs: ['exitSign', 'exitSignHang', 'escapePlan'], lights: ['escapeLight'], alarm: ['fireDetector', 'callPoint', 'siren'], extinguishers: ['extinguisher'] };
/** Rooms without a detector for their area. */
export const bareRooms = (b: Building, s: Storey): HouseRoom[] => s.rooms.filter((r) => !['lift', 'wc', 'bath'].includes(r.use) && !(b.fixtures ?? []).some((x) => x.storey === s.id && ['fireDetector', 'smoke', 'heatDetector'].includes(x.kind) && roomAt(s, x.x, x.y)?.id === r.id));
/** Adds what a storey lacks. Parts that are there stay as they are. */
export function planFire(design: Design, storey: string, parts: readonly FirePart[], lang: 'de' | 'en'): { design: Design; added: number; doors: number; left: string[] } | null {
  const d = cloneDesign(design);
  const b = d.building;
  const no = b?.storeys.findIndex((x) => x.id === storey) ?? -1;
  if (!b || no < 0) return null;
  const s = b.storeys[no]!;
  const rules = fireRules(b);
  b.fire ??= {};
  const all = (b.fixtures ??= []);
  const left: string[] = [];
  let added = 0;
  const level = levelOf(design, no);
  const here = (kind: FixtureKind) => all.filter((x) => x.kind === kind && x.storey === s.id);
  const near = (kinds: FixtureKind[], p: P2, r: number) => all.some((x) => x.storey === s.id && kinds.includes(x.kind) && Math.hypot(x.x - p[0], x.y - p[1]) < r);
  const push = (kind: FixtureKind, x: Pick<Fixture, 'x' | 'y' | 'turns'>, z?: number) => { all.push({ id: uid('fx'), kind, name: FIXTURES[kind].name[lang === 'de' ? 0 : 1], storey: s.id, ...x, ...(z !== undefined && { z }) }); added++; };
  /** At the wall of a room, as near as possible to a place. */
  const onWall = (kind: FixtureKind, r: HouseRoom, p: P2, reach = 6, z = FIXTURES[kind].z!): boolean => {
    const [w, , h] = FIXTURES[kind].size;
    const places = wallPlaces(d, s, r, z - h / 2000, z + h / 2000).map((q) => ({ q, far: Math.hypot(q[0] - p[0], q[1] - p[1]) })).sort((x, y) => x.far - y.far);
    for (const { q, far } of places) {
      if (far > reach) return false;
      const seat = seatOf(b, s, kind, ...q);
      if (!seat) continue;
      const [a, c] = seat.turns % 2 ? [0.08, w / 2000 + 0.03] : [w / 2000 + 0.03, 0.08];
      const lo = z - h / 2000 - 0.03; const hi = z + h / 2000 + 0.03;
      if (all.some((x) => { if (x.storey !== s.id) return false; const [l, m] = heightOf(x, s); const [e, g] = x.turns % 2 ? [sizeOf(x)[1], sizeOf(x)[0]] : sizeOf(x); return l < hi && m > lo && Math.abs(x.x - seat.x) < a + e / 2000 && Math.abs(x.y - seat.y) < c + g / 2000; })) continue;
      if (s.openings.some((o) => { const [l, m] = rangeOf(o); return l < hi && m > lo && Math.abs(o.x - seat.x) < (o.dir ? 0.3 : o.width / 2 + a) && Math.abs(o.y - seat.y) < (o.dir ? o.width / 2 + c : 0.3); })) continue;
      push(kind, seat, z === FIXTURES[kind].z ? undefined : z);
      return true;
    }
    return false;
  };
  /** Under the ceiling, as near as possible to a place. */
  const onCeiling = (kind: FixtureKind, r: HouseRoom, p: P2): boolean => {
    const [w, q] = FIXTURES[kind].size.map((v) => v / 2000) as [number, number, number];
    for (let ring = 0; ring < 12; ring++) for (let k = 0; k < (ring ? 8 : 1); k++) {
      const at: P2 = [p[0] + Math.cos((k * Math.PI) / 4) * ring * 0.15, p[1] + Math.sin((k * Math.PI) / 4) * ring * 0.15];
      if (at[0] < r.x + w + 0.15 || at[1] < r.y + q + 0.15 || at[0] > r.x + r.l - w - 0.15 || at[1] > r.y + r.w - q - 0.15) continue;
      if (all.some((x) => { if (x.storey !== s.id || FIXTURES[x.kind].mount !== 'ceiling') return false; const [e, g] = x.turns % 2 ? [sizeOf(x)[1], sizeOf(x)[0]] : sizeOf(x); return Math.abs(x.x - at[0]) < w + e / 2000 + 0.08 && Math.abs(x.y - at[1]) < q + g / 2000 + 0.08; })) continue;
      const seat = seatOf(b, s, kind, ...at);
      if (!seat) continue;
      // Below ducts and trays where the storey has no ceiling.
      const light = all.find((x) => x.storey === s.id && x.kind === 'light' && x.z !== undefined);
      push(kind, seat, light?.z);
      return true;
    }
    return false;
  };
  const roomOf = (p: P2) => roomAt(s, p[0], p[1]);
  const doors = s.openings.filter((o) => o.kind === 'door');
  /** Stairs take the place under the ceiling of a stairwell: parts go behind the door. */
  const landing = (r: HouseRoom): P2 | null => { const o = r.use === 'stairwell' ? doors.find((q) => onEdge(r, q)) : undefined; return o ? (o.dir ? [o.x + (r.x + r.l / 2 > o.x ? 0.5 : -0.5), o.y] : [o.x, o.y + (r.y + r.w / 2 > o.y ? 0.5 : -0.5)]) : null; };
  const halls = s.rooms.filter((r) => r.use === 'hall');

  if (parts.includes('signs')) {
    // One sign above each exit, and above the doors of large rooms.
    const big = doors.filter((o) => { if (OPENINGS[typeOf(o)].above) return false; const [p, q] = sidesOf(s, o); return [p, q].some((r) => r && r.l * r.w > 100 && r.use !== 'hall') && !level.exits.some((e) => e.id === o.id); });
    for (const [o, side] of [...level.exits.map((e) => [e.id, roomOf(e.at)] as const), ...big.map((o) => [o.id, sidesOf(s, o).find((r) => r && r.l * r.w > 100) ?? null] as const)]) {
      const door = doors.find((q) => q.id === o);
      if (!door || !side) continue;
      const p: P2 = door.dir ? [side.x + side.l / 2 > door.x ? door.x + 0.06 : door.x - 0.06, door.y] : [door.x, side.y + side.w / 2 > door.y ? door.y + 0.06 : door.y - 0.06];
      if (near(['exitSign'], p, 1)) continue;
      const seat = seatOf(b, s, 'exitSign', p[0], p[1]);
      const z = Math.min(rangeOf(door)[1] + 0.14, (s.ceiling ?? s.height) - 0.1);
      const taken = seat && all.some((x) => x.storey === s.id && Math.abs(x.x - seat.x) < 0.16 + sizeOf(x)[0] / 2000 && Math.abs(x.y - seat.y) < 0.16 + sizeOf(x)[0] / 2000 && heightOf(x, s)[1] > z - 0.1 && heightOf(x, s)[0] < z + 0.1);
      if (seat && !taken) push('exitSign', seat, z); else left.push(side.name);
    }
    for (const r of halls) {
      const long = r.l >= r.w;
      const n = Math.floor(Math.max(r.l, r.w) / 20);
      for (let i = 0; i < n; i++) { const p: P2 = long ? [r.x + (r.l * (i + 0.5)) / n, r.y + r.w / 2] : [r.x + r.l / 2, r.y + (r.w * (i + 0.5)) / n]; if (!near(['exitSignHang'], p, 6)) onCeiling('exitSignHang', r, p); }
    }
    for (const e of level.exits) { const r = roomOf(e.at); if (r && !near(['escapePlan'], e.at, 6) && !onWall('escapePlan', r, e.at)) left.push(r.name); }
  }
  if (parts.includes('lights')) for (const r of s.rooms) {
    const a = r.l * r.w;
    if (r.use === 'lift' || (r.use !== 'hall' && r.use !== 'stairwell' && a < 60)) continue;
    const step = r.use === 'hall' ? rules.lights : 9;
    const [n, m] = [Math.max(1, Math.round(r.l / step)), Math.max(1, Math.round(r.w / step))];
    if (all.some((x) => x.storey === s.id && x.kind === 'escapeLight' && roomOf([x.x, x.y])?.id === r.id)) continue;
    const door = landing(r);
    if (door) { onCeiling('escapeLight', r, door); continue; }
    for (let i = 0; i < n; i++) for (let j = 0; j < m; j++) if (!onCeiling('escapeLight', r, [r.x + (r.l * (i + 0.5)) / n + 0.4, r.y + (r.w * (j + 0.5)) / m])) left.push(r.name);
  }
  if (parts.includes('alarm')) {
    for (const r of bareRooms(b, s)) {
      const door = landing(r);
      if (door) { if (!onCeiling('fireDetector', r, door)) left.push(r.name); continue; }
      const n = Math.max(1, Math.ceil((r.l * r.w) / rules.detector));
      const long = r.l >= r.w;
      for (let i = 0; i < n; i++) if (!onCeiling('fireDetector', r, long ? [r.x + (r.l * (i + 0.5)) / n + 0.3, r.y + r.w / 2 + 0.4] : [r.x + r.l / 2 + 0.3, r.y + (r.w * (i + 0.5)) / n + 0.4])) left.push(r.name);
    }
    for (const e of level.exits) { const r = roomOf(e.at); if (r && !near(['callPoint'], e.at, 6)) onWall('callPoint', r, e.at); }
    for (const r of halls) if (!here('siren').some((x) => roomOf([x.x, x.y])?.id === r.id)) onWall('siren', r, [r.x + r.l / 2, r.y + r.w / 2], 40);
  }
  if (parts.includes('extinguishers')) for (let guard = 0; guard < 30; guard++) {
    const { net } = level;
    const now = farthest(net, s, here('extinguisher').map((x): P2 => [x.x, x.y]));
    if (now.far >= 0 && now.far <= rules.extinguisher) break;
    // A place in the corridor from which the farthest corner is within reach, and as far as possible from the others.
    const { dist } = spread(net, [{ cell: cellAt(net, now.at), no: 0 }], (r) => s.rooms[r]!.use === 'lift');
    const spots = [...(halls.length ? halls : s.rooms.filter((r) => !NO_WAY.has(r.use)))].flatMap((r) => { const out: { r: HouseRoom; p: P2; v: number }[] = []; for (let x = r.x + 0.5; x < r.x + r.l; x += 1) for (let y = r.y + 0.3; y < r.y + r.w; y += Math.max(1, r.w - 0.6)) { const c = cellAt(net, [x, y]); if (c >= 0 && dist[c]! < rules.extinguisher - 2.5) out.push({ r, p: [x, y], v: dist[c]! }); } return out; }).sort((p, q) => q.v - p.v);
    const own = now.room;
    if (!(spots.length && onWall('extinguisher', spots[0]!.r, spots[0]!.p, 2.4)) && !(own && onWall('extinguisher', own, now.at, 12))) { left.push(own?.name ?? s.name); break; }
  }
  let changed = 0;
  if (parts.includes('doors')) for (const o of doors) if (!o.fire && fireWall(...sidesOf(s, o)) && !sidesOf(s, o).some((r) => r?.use === 'lift')) { o.fire = sidesOf(s, o).some((r) => r?.use === 'stairwell') ? 'T30-RS' : 'T30'; changed++; }
  if (!all.length) delete b.fixtures;
  return { design: d, added, doors: changed, left: [...new Set(left)] };
}
const edit = (d: Design, run: (b: Building) => void): Design | null => { if (!d.building) return null; const next = cloneDesign(d); run(next.building!); return next; };
export const editFire = (d: Design, rules: Partial<FireRules>): Design | null => edit(d, (b) => { b.fire = { rules: { ...b.fire?.rules, ...rules } }; });
/** Shows or removes compartments, routes and dampers. Signs and other parts stay. */
export const showFire = (d: Design, on: boolean): Design | null => edit(d, (b) => { if (on) b.fire ??= {}; else delete b.fire; });
export const setCell = (d: Design, room: string, cell: boolean): Design | null => edit(d, (b) => { for (const s of b.storeys) for (const r of s.rooms) if (r.id === room) { if (cell === APART.has(r.use)) delete r.cell; else r.cell = cell; } });

/** Compartments and the longest routes as lines in the floor plan. */
export function fireExtras(d: Design): Extra[] {
  const b = d.building;
  if (!b?.fire) return [];
  const rules = fireRules(b);
  const flat = { trade: 'escape' as const, shapes: [], clash: 'none' as const, ifc: ['', ''] as const };
  return b.storeys.flatMap((s, storey): Extra[] => {
    const e = 0.07;
    const cells = s.rooms.filter(isApart).map((r): Extra => ({ ...flat, id: `cell:${r.id}`, key: `cell:${r.id}`, tag: 'fire-cell', storey, name: [`Brandabschnitt ${r.name}`, `Fire compartment ${r.name}`], marks: [{ t: 'poly', close: true, width: 0.09, sys: 'SPR', dash: true, pts: [[r.x + e, r.y + e], [r.x + r.l - e, r.y + e], [r.x + r.l - e, r.y + r.w - e], [r.x + e, r.y + r.w - e]] }] }));
    const ways = escapeWays(d, storey).filter((w) => w.pts.length > 1);
    // Routes of neighbouring rooms share the corridor. The longest one of the storey and those above the limit carry their length.
    const longest = Math.max(...ways.map((w) => w.length), 0);
    return [...cells, ...ways.map((w): Extra => {
      const marks: Mark[] = [{ t: 'poly', pts: w.pts, dash: true }];
      const [p, q] = [w.pts[w.pts.length - 2]!, w.pts[w.pts.length - 1]!];
      const l = Math.hypot(q[0] - p[0], q[1] - p[1]) || 1;
      const u: P2 = [(q[0] - p[0]) / l, (q[1] - p[1]) / l];
      const at = (a: number, c: number): P2 => [q[0] - u[0] * a - u[1] * c, q[1] - u[1] * a + u[0] * c];
      marks.push({ t: 'poly', close: true, fill: true, pts: [q, at(0.3, 0.13), at(0.3, -0.13)] });
      if (w.length > rules.route || w.length === longest) marks.push({ t: 'text', at: [w.pts[0]![0], w.pts[0]![1] + 0.35], text: `${w.length.toFixed(1)} m`, size: 0.26 });
      return { ...flat, id: `escape:${w.room.id}`, key: `escape:${w.room.id}`, tag: 'escape', storey, name: [`Rettungsweg ${w.room.name}, ${w.length.toFixed(1)} m`, `Escape route ${w.room.name}, ${w.length.toFixed(1)} m`], marks };
    })];
  });
}
