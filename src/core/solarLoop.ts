import { frameOf, onRoomWall, roomAt, storeyNo } from './building';
import { bodyOf } from './fixtures';
import { cloneDesign } from './edit';
import type { Extra, Mark } from './extra';
import { fluidAt, G } from './fluid';
import type { Geometry, Vec3 } from './geometry';
import { ELBOW_ZETA } from './hydraulics';
import { envelope, hurdles, way, type Joint } from './links';
import type { Design, SolarLoop } from './model';
import { gaps } from './openings';
import { PIPE_SIZES, PIPE_STANDARD, ROUGHNESS, sizeByDn, type PipeSize } from './pipes';
import { roofOf, type Roofed, type Solar } from './roof';
import { flowState, type Sizes } from './sizing';
import { hullOf, type P2 } from './solid';
import { stairsOf } from './stairs';
import type { Pair } from './systems';

/**
 * Solar circuit: collectors on the roof, two pipes down the shaft, a station on the wall and the solar coil of a tank.
 * It is a closed circuit with its own fluid and pump, so it stands beside the heating network and not in it.
 */
export const LOOP_ID = 'solar:loop';
/** Width, depth and height of the station in mm: an own starting size, not a product. */
export const STATION: readonly [number, number, number] = [400, 200, 600];
const STATION_Z = 1.1;
/** Usual planning values for flow: high flow 30 to 80, low flow below 25 l/(h·m²). */
export const newLoop = (tank: string): SolarLoop => ({ tank, glycol: 40, flow: 40, mean: 50, dn: null, coilKpa: null, fieldKpa: null, stationKpa: null });

export type LoopGap = 'tank' | 'field' | 'shaft' | 'wall';
export interface LoopPipe { key: string; side: 's' | 'r'; storey: number; pts: Vec3[]; size: PipeSize; /** kg/h */ mass: number }
export interface LoopResult {
  loop: SolarLoop;
  /** What is missing for a route; the pipes are empty then. */
  gap: LoopGap | null;
  fields: Solar[];
  /** m². `known` is false when a field has no aperture area and its gross area stands in. */
  area: number; known: boolean;
  mass: number; volume: number; size: PipeSize; v: number; gradient: number; tooFast: boolean;
  pipes: LoopPipe[]; station: { min: Vec3; max: Vec3; x: number; y: number; storey: number } | null;
  length: number; elbows: number; content: number;
  /** Pressure loss of the pipes and bends, of the whole circuit as far as it is known, and what is not entered. */
  pipesKpa: number; sumKpa: number; missing: ('coilKpa' | 'fieldKpa' | 'stationKpa')[]; headM: number;
}

/** Placed hot water tanks. */
export const tanksOf = (d: Design): { id: string; name: string }[] => d.circuits.filter((c) => c.type === 'dhw').flatMap((c) => c.consumers.filter((u) => u.place).map((u) => ({ id: `${c.id}.${u.id}`, name: u.name })));
export const thermalFields = (d: Design): Solar[] => roofOf(d)?.solar.filter((x) => x.field.kind === 'thermal' && x.count > 0) ?? [];

const lengthOf = (p: Vec3[]) => p.slice(1).reduce((s, q, i) => s + Math.hypot(...q.map((v, k) => v - p[i]![k]!)), 0);
const cache = new WeakMap<Geometry, { b: Design['building']; out: LoopResult }>();
export function solarLoopOf(d: Design, geo: Geometry, sizes: Sizes): LoopResult | null {
  if (!d.building?.solarLoop) return null;
  let hit = cache.get(geo);
  if (hit?.b !== d.building) cache.set(geo, (hit = { b: d.building, out: build(d, d.building.solarLoop, geo, sizes) }));
  return hit!.out;
}

/** Smallest pipe that keeps the rules for speed and friction. */
function pipeFor(d: Design, loop: SolarLoop, mass: number): { size: PipeSize; ok: boolean } {
  const fluid = fluidAt(loop.glycol, loop.mean);
  const m = d.rules.material;
  const fits = (s: PipeSize) => { const f = flowState(mass, loop.mean, s.id, ROUGHNESS[m], fluid); return f.v <= d.rules.maxVelocity && f.gradient <= d.rules.maxGradient * 1.5; };
  if (loop.dn !== null) { const size = sizeByDn(m, loop.dn); return { size, ok: fits(size) }; }
  const size = PIPE_SIZES[m].find((s) => s.dn >= 15 && fits(s));
  return size ? { size, ok: true } : { size: PIPE_SIZES[m][PIPE_SIZES[m].length - 1]!, ok: false };
}

/** Under a corner of a field, a little inside so that the covering hides the hole. */
function under(f: Solar, m: number, corner: 0 | 1 | 2 | 3, inset = 0.12): Vec3 {
  const p = f.modules[m]!.points;
  const [c, a, b] = [p[corner]!, p[corner ^ 1]!, p[3 - corner]!];
  const step = (to: Vec3) => { const l = Math.hypot(...to.map((v, k) => v - c[k]!)); return to.map((v, k) => ((v - c[k]!) / l) * Math.min(inset, l / 3)); };
  const [u, w] = [step(a), step(b)];
  return c.map((v, k) => v + u[k]! + w[k]!) as Vec3;
}
/** Hot at an upper corner, cold at the lower corner that lies opposite. */
function ends(f: Solar, to: P2): { hot: { m: number; c: 0 | 1 }; cold: { m: number; c: 2 | 3 } } {
  const at = (m: number, c: number) => f.modules[m]!.points[c]!;
  const all = f.modules.map((_, m) => m);
  const flat = (p: Vec3, q: readonly number[]) => Math.hypot(p[0] - q[0]!, p[1] - q[1]!);
  const pick = <T extends number>(cs: readonly T[], score: (p: Vec3) => number) => all.flatMap((m) => cs.map((c) => ({ m, c, s: score(at(m, c)) }))).reduce((x, y) => (y.s < x.s ? y : x));
  const hot = pick([0, 1] as const, (p) => -p[2] * 100 + flat(p, to));
  const h = at(hot.m, hot.c);
  return { hot, cold: pick([2, 3] as const, (p) => p[2] * 100 - flat(p, h)) };
}

type Box = [Vec3, Vec3];
const joint = (at: Vec3, dir: Vec3): Joint => ({ port: '', at, dir, flow: '', basis: 'plant' });
const around = (pts: Vec3[], r: number): Box[] => pts.slice(1).map((q, i) => [q.map((v, k) => Math.min(v, pts[i]![k]!) - r) as Vec3, q.map((v, k) => Math.max(v, pts[i]![k]!) + r) as Vec3]);
const toward = (from: readonly number[], to: readonly number[]): Vec3 => { const [x, y] = [to[0]! - from[0]!, to[1]! - from[1]!]; return Math.abs(x) >= Math.abs(y) ? [Math.sign(x) || 1, 0, 0] : [0, Math.sign(y), 0]; };

function build(d: Design, loop: SolarLoop, geo: Geometry, sizes: Sizes): LoopResult {
  const b = d.building!;
  const f = frameOf(b);
  const fields = thermalFields(d);
  const shares = fields.map((x) => (x.field.rated === null ? x.area : x.count * x.field.rated));
  const area = shares.reduce((s, x) => s + x, 0);
  const fluid = fluidAt(loop.glycol, loop.mean);
  const massOf = (m2: number) => (m2 * loop.flow * fluid.rho) / 1000;
  const mass = massOf(area);
  const { size, ok } = pipeFor(d, loop, mass);
  const state = flowState(mass, loop.mean, size.id, ROUGHNESS[d.rules.material], fluid);
  const out: LoopResult = {
    loop, gap: null, fields, area, known: fields.every((x) => x.field.rated !== null), mass, volume: state.volume, size, v: state.v, gradient: state.gradient, tooFast: !ok,
    pipes: [], station: null, length: 0, elbows: 0, content: 0, pipesKpa: 0, sumKpa: 0, missing: (['coilKpa', 'fieldKpa', 'stationKpa'] as const).filter((k) => loop[k] === null), headM: 0,
  };
  const tank = envelope(geo, loop.tank);
  const roof = roofOf(d);
  const place = d.circuits.flatMap((c) => c.consumers.map((u) => ({ id: `${c.id}.${u.id}`, p: u.place }))).find((x) => x.id === loop.tank)?.p;
  const home = b.storeys.findIndex((s) => s.id === place?.storey);
  if (!tank || home < 0) return { ...out, gap: 'tank' };
  if (!fields.length || !roof) return { ...out, gap: 'field' };
  if (!b.shaft) return { ...out, gap: 'shaft' };
  const { boxes } = hurdles(d, geo, sizes);
  const solid = [...boxes].filter(([id]) => id !== loop.tank).flatMap(([, l]) => l);
  for (const i of b.items) { const st = b.storeys.findIndex((s) => s.id === i.storey); if (st < 0) continue; const [p, q] = i.turns % 2 ? [i.size[1] / 2000, i.size[0] / 2000] : [i.size[0] / 2000, i.size[1] / 2000]; solid.push([[i.x - f.ox - p, i.y - f.oy - q, f.levels[st]!], [i.x - f.ox + p, i.y - f.oy + q, f.levels[st]! + i.size[2] / 1000]]); }
  const beside = (x: number, y: number) => Math.abs(x - b.shaft!.x) < 4 && Math.abs(y - b.shaft!.y) < 4;
  // Devices on the storey of the tank and beside the shaft, runs of the building services on that storey and the risers in the shaft.
  for (const x of b.fixtures ?? []) { const q = ['drain', 'liftCar'].includes(x.kind) ? null : bodyOf(d, x); if (q && q.storey < b.storeys.length && (q.storey === home || beside(x.x, x.y))) solid.push([[q.min[0] - f.ox, q.min[1] - f.oy, q.min[2]], [q.max[0] - f.ox, q.max[1] - f.oy, q.max[2]]]); }
  for (const x of b.services?.runs ?? []) {
    const st = storeyNo(b, x.storey);
    if (st < 0 || st >= b.storeys.length) continue;
    const e = (x.insulation ?? 0) / 1000;
    for (let i = 1; i < x.pts.length; i++) {
      const [p, q] = [x.pts[i - 1]!, x.pts[i]!];
      const up = Math.abs(p[2] - q[2]) > 1.5;
      if (st !== home && !(up && beside(p[0], p[1]))) continue;
      const [w, h] = [x.size[0] / 2000 + e, x.size[1] / 2000 + e];
      const half = up ? [w, h, 0] : [w, w, h];
      const off = [f.ox, f.oy, -f.levels[st]!];
      solid.push([[0, 1, 2].map((k) => Math.min(p[k]!, q[k]!) - half[k]! - off[k]!) as Vec3, [0, 1, 2].map((k) => Math.max(p[k]!, q[k]!) + half[k]! - off[k]!) as Vec3]);
    }
  }
  // A stair counts with the box around its flights and the clear height above them.
  if (b.stairs) for (const x of stairsOf(d)) { const pts = x.treads.flatMap((t) => t.poly); if (pts.length) solid.push([[Math.min(...pts.map((p) => p[0])), Math.min(...pts.map((p) => p[1])), f.levels[x.from]!], [Math.max(...pts.map((p) => p[0])), Math.max(...pts.map((p) => p[1])), f.levels[x.from]! + Math.max(...x.treads.map((t) => t.z)) + x.stair.headroom]]); }
  const holes: Box[] = gaps(d).flatMap((g) => [g.hole, ...g.zones].map((x): Box => [x.min, x.max]));
  const station = stationAt(d, loop, home, tank, [...solid, ...holes]);
  if (!station) return { ...out, gap: 'wall' };
  out.station = station;

  // Both the own pipe and the pipes it passes are insulated.
  const r = size.od / 2000 + (2 * d.rules.insulationMm) / 1000;
  const inside = (z0: number, z1: number): Box => [[-f.ox, -f.oy, z0], [b.length - f.ox, b.width - f.oy, z1]];
  const storeyBox = (st: number) => inside(f.levels[st]!, f.levels[st]! + b.storeys[st]!.height);
  const taken: Box[] = [...solid, ...holes];
  const lay = (side: LoopPipe['side'], key: string, storey: number, pts: Vec3[], s = size, m = mass) => { out.pipes.push({ key, side, storey, pts, size: s, mass: m }); taken.push(...around(pts, s.od / 2000)); };

  // ---- Shaft: two free places next to the risers of the heating ----
  const top = fields.map((x) => ends(x, [b.shaft!.x - f.ox, b.shaft!.y - f.oy]));
  const spots = fields.map((x, i) => ({ hot: free(roof, under(x, top[i]!.hot.m, top[i]!.hot.c), r, x, top[i]!.hot), cold: free(roof, under(x, top[i]!.cold.m, top[i]!.cold.c), r, x, top[i]!.cold) }));
  const attic = !roof.roof.open && roof.roof.type !== 'flat';
  const low = Math.min(...spots.flatMap((x) => [x.hot, x.cold]).map((p) => roof.under(p[0], p[1]) ?? roof.floor));
  const level = attic ? roof.floor + r + 0.02 : low - r - 0.15;
  const upper = attic ? b.storeys.length : roof.storey;
  const lanes = shaftLanes(b.shaft.x - f.ox, b.shaft.y - f.oy, r, solid, f.levels[home]!, level, b.storeys[home]!.rooms.filter((q) => b.shaft!.x >= q.x && b.shaft!.x <= q.x + q.l && b.shaft!.y >= q.y && b.shaft!.y <= q.y + q.w).map((q): [P2, P2] => [[q.x - f.ox + 0.06 + r, q.y - f.oy + 0.06 + r], [q.x + q.l - f.ox - 0.06 - r, q.y + q.w - f.oy - 0.06 - r]])[0]);
  // The hot pipe lies above the cold one, so that both can cross.
  const zTop = { s: level + 2 * r + 0.02, r: level };
  const zLow = f.levels[home]! + b.storeys[home]!.height - 0.3;
  const zHome = { s: zLow - 2 * r - 0.02, r: zLow };
  const [mid, face] = [[(station.min[0] + station.max[0]) / 2, (station.min[1] + station.max[1]) / 2], onto(station, tank)] as const;
  const port = (k: number, up: boolean): Vec3 => { const w = station.max[0] - station.min[0] >= station.max[1] - station.min[1] ? 0 : 1; const p: Vec3 = [mid[0]!, mid[1]!, up ? station.max[2] : station.min[2]]; p[w] = p[w]! + k * 0.1; return p; };
  const own: Box = [station.min, station.max];

  // ---- Tank to station ----
  const high = tank[1][2] - tank[0][2];
  const on = (share: number): Vec3 => { const p: Vec3 = [(tank[0][0] + tank[1][0]) / 2, (tank[0][1] + tank[1][1]) / 2, tank[0][2] + high * share]; const k = face[0] ? 0 : 1; p[k] = face[k]! > 0 ? tank[1][k]! : tank[0][k]!; return p; };
  lay('s', 'tank-s', home, way(joint(port(-1, false), [0, 0, -1]), joint(on(0.45), face), taken, [own, tank], r, storeyBox(home)).pts);
  lay('r', 'tank-r', home, way(joint(on(0.12), face), joint(port(1, false), [0, 0, -1]), taken, [tank, own], r, storeyBox(home)).pts);
  // ---- Station to shaft, shaft, roof ----
  for (const [side, k, lane] of [['r', 1, lanes[1]], ['s', -1, lanes[0]]] as const) {
    const a = port(k, true);
    const end: Vec3 = [lane[0], lane[1], zHome[side]];
    const leg = way(joint(a, [0, 0, 1]), joint(end, toward(lane, a)), taken, [own, null], r, storeyBox(home)).pts;
    lay(side, `home-${side}`, home, side === 's' ? [...leg].reverse() : leg);
    // One piece per storey, so that every storey shows its own part.
    let from = zHome[side];
    for (let st = home; st <= upper; st++) {
      const to = st === upper ? zTop[side] : Math.min(zTop[side], f.levels[st + 1] ?? roof.floor);
      if (to > from + 0.001) { const p: Vec3[] = [[lane[0], lane[1], from], [lane[0], lane[1], to]]; lay(side, `shaft-${side}-${st}`, st, side === 's' ? p.reverse() : p); from = to; }
    }
    const posts: Box[] = [...roof.parts.filter((x) => x.kind === 'post').map((x) => hullOf(x.shape)), ...roof.fittings.filter((x) => x.item.kind === 'chimney').map((x): Box => { const h = hullOf(x.shape); return [[h[0][0], h[0][1], roof.floor], h[1]]; })];
    fields.forEach((x, i) => {
      const goal = side === 's' ? spots[i]!.hot : spots[i]!.cold;
      const foot: Vec3 = [goal[0], goal[1], zTop[side]];
      const s = fields.length > 1 ? pipeFor(d, loop, massOf(shares[i]!)).size : size;
      const flat = way(joint([lane[0], lane[1], zTop[side]], toward(lane, foot)), joint(foot, toward(foot, lane)), [...taken, ...posts], [null, null], r, inside(level - r, zTop.s + r)).pts;
      const pts = [...flat, goal];
      lay(side, `roof-${side}-${x.field.id}`, upper, side === 's' ? pts.reverse() : pts, s, massOf(shares[i]!));
    });
  }

  // ---- Lengths and losses: the field with the longest way counts ----
  // Each pipe turns twice more: at the foot and at the head of the shaft.
  out.elbows = 4;
  const loss = (p: LoopPipe) => { const q = flowState(p.mass, loop.mean, p.size.id, ROUGHNESS[d.rules.material], fluid); return (q.gradient * lengthOf(p.pts) + Math.max(0, p.pts.length - 2) * ELBOW_ZETA * (fluid.rho / 2) * q.v * q.v) / 1000; };
  const trunk = out.pipes.filter((p) => !p.key.startsWith('roof-')).reduce((s, p) => s + loss(p), 0);
  const turns = (4 * ELBOW_ZETA * (fluid.rho / 2) * state.v ** 2) / 1000;
  out.pipesKpa = trunk + turns + Math.max(...fields.map((x) => out.pipes.filter((p) => p.key.endsWith(x.field.id)).reduce((s, p) => s + loss(p), 0)));
  out.sumKpa = out.pipesKpa + (loop.coilKpa ?? 0) + (loop.fieldKpa ?? 0) + (loop.stationKpa ?? 0);
  out.headM = (out.sumKpa * 1000) / (fluid.rho * G);
  for (const p of out.pipes) { const l = lengthOf(p.pts); out.length += l; out.elbows += Math.max(0, p.pts.length - 2); out.content += (l * Math.PI * p.size.id ** 2) / 4000; }
  return out;
}

/** Side of the tank that looks at the station. */
const onto = (s: { min: Vec3; max: Vec3 }, tank: Box): Vec3 => toward([(tank[0][0] + tank[1][0]) / 2, (tank[0][1] + tank[1][1]) / 2], [(s.min[0] + s.max[0]) / 2, (s.min[1] + s.max[1]) / 2]);

/** Wall place in the room of the tank that is free and near. */
function stationAt(d: Design, loop: SolarLoop, home: number, tank: Box, blocked: Box[]): LoopResult['station'] {
  const b = d.building!;
  const f = frameOf(b);
  const [tx, ty] = [(tank[0][0] + tank[1][0]) / 2 + f.ox, (tank[0][1] + tank[1][1]) / 2 + f.oy];
  const [w, dp, h] = STATION.map((v) => v / 1000) as [number, number, number];
  const z = f.levels[home]! + STATION_Z;
  const seat = (x: number, y: number) => {
    const room = roomAt(b.storeys[home]!, x, y);
    if (!room) return null;
    const s = onRoomWall(b, room, x, y, STATION);
    const [p, q] = s.turns % 2 ? [dp / 2, w / 2] : [w / 2, dp / 2];
    return { min: [s.x - f.ox - p, s.y - f.oy - q, z] as Vec3, max: [s.x - f.ox + p, s.y - f.oy + q, z + h] as Vec3, x: s.x, y: s.y, storey: home };
  };
  if (loop.at) return seat(loop.at.x, loop.at.y);
  const room = roomAt(b.storeys[home]!, tx, ty);
  if (!room) return null;
  let best: { s: NonNullable<LoopResult['station']>; cost: number } | null = null;
  const over = (s: { min: Vec3; max: Vec3 }, x: Box, more: number) => [0, 1, 2].every((k) => s.min[k]! - more < x[1][k]! && s.max[k]! + more > x[0][k]!);
  const n = 24;
  for (let i = 0; i < n; i++) for (const [x, y] of [[room.x + (room.l * (i + 0.5)) / n, room.y + 0.05], [room.x + (room.l * (i + 0.5)) / n, room.y + room.w - 0.05], [room.x + 0.05, room.y + (room.w * (i + 0.5)) / n], [room.x + room.l - 0.05, room.y + (room.w * (i + 0.5)) / n]] as const) {
    const s = seat(x, y);
    if (!s) continue;
    const cost = Math.hypot(s.x - tx, s.y - ty) + blocked.filter((q) => over(s, q, 0.05)).length * 100 + (over(s, [[tank[0][0], tank[0][1], s.min[2]], [tank[1][0], tank[1][1], s.max[2]]], 0.15) ? 50 : 0);
    if (!best || cost < best.cost - 1e-6) best = { s, cost };
  }
  return best?.s ?? null;
}

/** Two places for upright pipes at the shaft, clear of everything between the two heights. */
function shaftLanes(x: number, y: number, r: number, solid: Box[], z0: number, z1: number, room?: [P2, P2]): [P2, P2] {
  const near = solid.filter((s) => s[1][2] > z0 && s[0][2] < z1);
  const found: P2[] = [];
  const spots: P2[] = [];
  for (let i = -8; i <= 30; i++) for (let j = -20; j <= 20; j++) spots.push([x + i * 0.1, y + j * 0.1]);
  // Places in the room of the shaft come first.
  const out = (p: P2) => (room && (p[0] < room[0][0] || p[1] < room[0][1] || p[0] > room[1][0] || p[1] > room[1][1]) ? 1 : 0);
  spots.sort((p, q) => out(p) - out(q) || Math.hypot(p[0] - x, p[1] - y) - Math.hypot(q[0] - x, q[1] - y));
  for (const p of spots) {
    if (near.some((s) => p[0] + r > s[0][0] && p[0] - r < s[1][0] && p[1] + r > s[0][1] && p[1] - r < s[1][1]) || found.some((q) => Math.hypot(p[0] - q[0], p[1] - q[1]) < 2 * r + 0.02)) continue;
    found.push(p);
    if (found.length === 2) break;
  }
  return [found[0] ?? [x, y], found[1] ?? [x + 2 * r + 0.05, y]];
}

/** Moves a passage through the roof beside the rafters and purlins, still under its module. */
function free(roof: Roofed, at: Vec3, r: number, f: Solar, e: { m: number; c: 0 | 1 | 2 | 3 }): Vec3 {
  const timber = roof.parts.filter((p) => !['cover', 'lining', 'parapet', 'post'].includes(p.kind)).map((p) => hullOf(p.shape));
  const p = f.modules[e.m]!.points;
  const [c, a, b] = [p[e.c]!, p[e.c ^ 1]!, p[3 - e.c]!];
  const [l, w] = [Math.hypot(...a.map((v, k) => v - c[k]!)), Math.hypot(...b.map((v, k) => v - c[k]!))];
  const tries: { q: Vec3; n: number }[] = [];
  for (let i = 0; i <= 12; i++) for (let j = 0; j <= 12; j++) {
    const [s, t] = [(0.12 + i * 0.05) / l, (0.12 + j * 0.05) / w];
    if (s > 0.9 || t > 0.9) continue;
    tries.push({ q: c.map((v, k) => v + (a[k]! - v) * s + (b[k]! - v) * t) as Vec3, n: i + j });
  }
  tries.sort((x, y) => x.n - y.n);
  return tries.find(({ q }) => !timber.some(([lo, hi]) => q[0] + r > lo[0] && q[0] - r < hi[0] && q[1] + r > lo[1] && q[1] - r < hi[1]))?.q ?? at;
}

/** What belongs to a solar circuit. Names only: the engineer chooses the products. */
/** Already in the list of the hot water circuit when the building has controls. */
const MIXER: Pair = ['Verbrühschutz-Mischer', 'Anti-scald mixing valve'];
const PARTS: [Pair, number][] = [
  [['Solarpumpe', 'Solar pump'], 1], [['Durchflussmesser, Solarkreis', 'Flow meter, solar circuit'], 1], [['Absperrung, Solarkreis', 'Shut-off, solar circuit'], 2], [['Schwerkraftbremse, Solarkreis', 'Check valve, solar circuit'], 2],
  [['Luftabscheider, Solarkreis', 'Air separator, solar circuit'], 1], [['Sicherheitsventil, Solarkreis', 'Safety valve, solar circuit'], 1], [['Manometer, Solarkreis', 'Pressure gauge, solar circuit'], 1], [['Ausdehnungsgefäß, Solarkreis', 'Expansion vessel, solar circuit'], 1],
  [['Füll- und Entleerhahn, Solarkreis', 'Fill and drain valve, solar circuit'], 2], [['Solarregler', 'Solar controller'], 1], [['Fühler Kollektor', 'Collector sensor'], 1], [['Fühler Speicher unten', 'Tank sensor, lower'], 1], [MIXER, 1],
];

export function solarExtras(d: Design, geo: Geometry, sizes: Sizes): Extra[] {
  const x = solarLoopOf(d, geo, sizes);
  if (!x || x.gap || !x.station) return [];
  const f = frameOf(d.building!);
  const base = { id: LOOP_ID, trade: 'solar' as const };
  const flat = (p: Vec3): P2 => [p[0] + f.ox, p[1] + f.oy];
  const cover = roofOf(d)!.parts.filter((p) => p.kind === 'cover' || p.kind === 'lining').map((p) => p.id);
  const near = [LOOP_ID, x.loop.tank, ...x.fields.map((q) => q.field.id), ...cover];
  const s = x.station;
  const out: Extra[] = x.pipes.map((p): Extra => {
    const sys = p.side === 's' ? 'SOV' : 'SOR';
    const upright = p.key.startsWith('shaft-');
    const marks: Mark[] = upright ? [{ t: 'circle', c: flat(p.pts[0]!), r: Math.max(0.03, p.size.od / 2000), fill: true }] : [{ t: 'poly', pts: p.pts.map(flat), sys, width: p.size.od / 1000 }];
    const length = lengthOf(p.pts);
    return {
      ...base, key: `${LOOP_ID}|${p.key}`, name: p.side === 's' ? ['Solarkreis, Vorlauf', 'Solar circuit, supply'] : ['Solarkreis, Rücklauf', 'Solar circuit, return'], storey: p.storey, shapes: [], clash: 'pipe', near, marks,
      line: { pts: p.pts, r: p.size.od / 2000, insulated: d.rules.insulationMm / 1000, sys }, ifc: ['IFCPIPESEGMENT', '.RIGIDSEGMENT.'],
      list: { name: ['Rohr, Solarkreis', 'Pipe, solar circuit'], dn: p.size.dn, spec: PIPE_STANDARD[d.rules.material], qty: length, unit: 'm' },
      props: [['System', sys], ['DN', p.size.dn], ['MassFlow_kg_h', Math.round(p.mass)], ['Glycol_percent', x.loop.glycol], ['Length_m', Math.round(length * 1000) / 1000]],
    };
  });
  out.push({
    ...base, key: `${LOOP_ID}|station`, name: ['Solarstation', 'Solar station'], storey: s.storey, shapes: [{ type: 'box', min: s.min, max: s.max }], object: 'controller', ifc: ['IFCUNITARYEQUIPMENT', '.NOTDEFINED.'], clash: 'body', near,
    marks: [{ t: 'poly', pts: [flat(s.min), [s.max[0] + f.ox, s.min[1] + f.oy], flat(s.max), [s.min[0] + f.ox, s.max[1] + f.oy]], close: true, fill: true }, { t: 'text', at: [(s.min[0] + s.max[0]) / 2 + f.ox, (s.min[1] + s.max[1]) / 2 + f.oy], text: 'SOL', size: 0.12 }],
    list: { spec: '', qty: 1, unit: 'pcs' }, props: [['Size', 'starting size, no product'], ['VolumeFlow_m3_h', Math.round(x.volume * 1000) / 1000], ['KnownPressureLoss_kPa', Math.round(x.sumKpa * 10) / 10], ['MissingLosses', x.missing.length]],
  });
  const none = { storey: s.storey, shapes: [], clash: 'none' as const, ifc: ['', ''] as const };
  for (const [i, [name, qty]] of PARTS.entries()) if (!(d.building!.controls && name === MIXER)) out.push({ ...base, ...none, key: `${LOOP_ID}|part${i}`, name, list: { spec: '', qty, unit: 'pcs' } });
  if (x.elbows) out.push({ ...base, ...none, key: `${LOOP_ID}|elbows`, name: ['Bogen 90°, Solarkreis', 'Elbow 90°, solar circuit'], list: { dn: x.size.dn, spec: '', qty: x.elbows, unit: 'pcs' } });
  return out;
}

// ---- Editing ----
export function setLoop(d: Design, loop: SolarLoop | null): Design | null {
  if (!d.building) return null;
  const next = cloneDesign(d);
  if (loop) next.building!.solarLoop = loop; else delete next.building!.solarLoop;
  return next;
}
export const editLoop = (d: Design, patch: Partial<SolarLoop>): Design | null => (d.building?.solarLoop ? setLoop(d, { ...d.building.solarLoop, ...patch }) : null);
