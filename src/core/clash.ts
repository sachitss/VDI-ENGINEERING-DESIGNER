import type { Body, Geometry, Shape, Vec3 } from './geometry';
import { groupsOf } from './arrange';
import { gaps } from './openings';
import { frameOf } from './building';
import { clashRules, type ClashGroup, type ClashPair, type Design, type Network } from './model';
import { spaces, type Space } from './space';
import type { Sizes } from './sizing';

/** space: `a` stands in the clear space of `b`, or the clear space of `a` is cut by the room (`b` = 'room'). */
export interface Clash { a: string; b: string; kind: 'hard' | 'clearance' | 'space'; /** Negative = overlap, m. */ distance: number; at: Vec3; /** Which clear space. */ space?: Space['kind'] }

interface Solid { owner: string; group: ClashGroup; near: Set<string>; shape: Shape; insulated: number; structure?: boolean }

const sub = (a: Vec3, b: Vec3): Vec3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const dot = (a: Vec3, b: Vec3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const lerp = (a: Vec3, b: Vec3, t: number): Vec3 => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
const clamp = (x: number) => Math.min(1, Math.max(0, x));

/** Shortest distance between two segments, with the midpoint of the connecting line. */
export function segmentDistance(p1: Vec3, q1: Vec3, p2: Vec3, q2: Vec3): { d: number; at: Vec3 } {
  const [d1, d2, r] = [sub(q1, p1), sub(q2, p2), sub(p1, p2)];
  const [a, e, f] = [dot(d1, d1), dot(d2, d2), dot(d2, r)];
  let s = 0; let t = 0;
  if (a < 1e-12 && e < 1e-12) { /* two points */ }
  else if (a < 1e-12) t = clamp(f / e);
  else {
    const c = dot(d1, r);
    if (e < 1e-12) s = clamp(-c / a);
    else {
      const b = dot(d1, d2);
      const den = a * e - b * b;
      s = den > 1e-12 ? clamp((b * f - c * e) / den) : 0;
      t = (b * s + f) / e;
      if (t < 0) { t = 0; s = clamp(-c / a); } else if (t > 1) { t = 1; s = clamp((b - c) / a); }
    }
  }
  const [x, y] = [lerp(p1, q1, s), lerp(p2, q2, t)];
  return { d: Math.sqrt(dot(sub(x, y), sub(x, y))), at: lerp(x, y, 0.5) };
}

function pointBox(p: Vec3, min: Vec3, max: Vec3): number {
  const d = p.map((v, i) => Math.max(min[i]! - v, 0, v - max[i]!)) as Vec3;
  return Math.sqrt(dot(d, d));
}

/** Distance from a point moving along a segment to a box is convex, so ternary search is exact enough. */
function segmentBox(a: Vec3, b: Vec3, min: Vec3, max: Vec3): { d: number; at: Vec3 } {
  let [lo, hi] = [0, 1];
  for (let i = 0; i < 50; i++) {
    const [m1, m2] = [lo + (hi - lo) / 3, hi - (hi - lo) / 3];
    if (pointBox(lerp(a, b, m1), min, max) <= pointBox(lerp(a, b, m2), min, max)) hi = m2; else lo = m1;
  }
  const at = lerp(a, b, (lo + hi) / 2);
  return { d: pointBox(at, min, max), at };
}

/** Axis shortened by the radius, so that the capsule stays inside the real cylinder. */
function axis(s: Extract<Shape, { type: 'cyl' }>): [Vec3, Vec3] {
  const len = Math.sqrt(dot(sub(s.b, s.a), sub(s.b, s.a)));
  const t = len ? Math.min(s.r / len, 0.5) : 0;
  return [lerp(s.a, s.b, t), lerp(s.a, s.b, 1 - t)];
}

/** Surface distance; negative means overlap. */
function distance(a: Shape, b: Shape): { d: number; at: Vec3 } {
  if (a.type === 'cyl' && b.type === 'cyl') {
    const r = segmentDistance(...axis(a), ...axis(b));
    return { d: r.d - a.r - b.r, at: r.at };
  }
  if (a.type === 'box' && b.type === 'box') {
    const g = [0, 1, 2].map((i) => Math.max(a.min[i]! - b.max[i]!, b.min[i]! - a.max[i]!));
    const at = [0, 1, 2].map((i) => (Math.max(a.min[i]!, b.min[i]!) + Math.min(a.max[i]!, b.max[i]!)) / 2) as Vec3;
    return { d: g.every((x) => x < 0) ? Math.max(...g) : Math.hypot(...g.map((x) => Math.max(0, x))), at };
  }
  const [c, x] = a.type === 'cyl' ? [a, b as Extract<Shape, { type: 'box' }>] : [b as Extract<Shape, { type: 'cyl' }>, a as Extract<Shape, { type: 'box' }>];
  const r = segmentBox(...axis(c), x.min, x.max);
  return { d: r.d - c.r, at: r.at };
}

/** Geometric check of the plant room. Directly connected parts are excluded because they touch by design. */
export function findClashes(design: Design, net: Network, geo: Geometry, sizes: Sizes): Clash[] {
  const rules = clashRules(design.rules);
  const ins = rules.insulation === 'none' ? 0 : design.rules.insulationMm / 1000;
  const tolerance = rules.toleranceMm / 1000;
  const solids: Solid[] = [];
  const touching = new Map<string, Set<string>>();
  for (const p of net.pipes.values()) {
    for (const c of [p.from.c, p.to.c]) {
      if (!touching.has(c)) touching.set(c, new Set([c]));
      touching.get(c)!.add(p.id);
      touching.get(c)!.add(c === p.from.c ? p.to.c : p.from.c);
    }
  }
  for (const [id, pts] of geo.routes) {
    const p = net.pipes.get(id);
    if (!p) continue;
    const near = new Set([id, ...touching.get(p.from.c)!, ...touching.get(p.to.c)!]);
    const r = sizes.pipes.get(id)!.size.od / 2000;
    for (let i = 1; i < pts.length; i++) solids.push({ owner: id, group: 'pipe', near, insulated: ins, shape: { type: 'cyl', a: pts[i - 1]!, b: pts[i]!, r } });
  }
  for (const b of geo.bodies) {
    if (b.detail) continue;
    solids.push({ owner: b.comp, group: 'comp', near: touching.get(b.comp) ?? new Set([b.comp]), insulated: 0, shape: b.shape });
  }
  for (const b of geo.free) solids.push({ owner: b.comp, group: 'free', near: new Set(), insulated: 0, shape: b.shape });
  // Appliances of a building are bodies as well; their size is entered.
  if (design.building) {
    const f = frameOf(design.building);
    for (const i of design.building.items) {
      const st = design.building.storeys.findIndex((s) => s.id === i.storey);
      if (st < 0) continue;
      const [a, c] = i.turns % 2 ? [i.size[1] / 2000, i.size[0] / 2000] : [i.size[0] / 2000, i.size[1] / 2000];
      const [x, y, z] = [i.x - f.ox, i.y - f.oy, f.levels[st]!];
      solids.push({ owner: i.id, group: 'free', near: new Set(), insulated: 0, shape: { type: 'box', min: [x - a, y - c, z], max: [x + a, y + c, z + i.size[2] / 1000] } });
    }
  }
  for (const b of beams(design)) solids.push({ owner: b.comp, group: 'beam', near: new Set(), insulated: 0, shape: b.shape, structure: true });

  const bundle = new Map<string, string>();
  if (rules.skipBundles) for (const x of design.free ?? []) { const g = groupsOf(design, x.id).find((q) => q.kind === 'bundle'); if (g) bundle.set(x.id, g.id); }
  const together = (a: string, b: string) => bundle.has(a) && bundle.get(a) === bundle.get(b);

  const best = new Map<string, Clash>();
  // Most pairs are far apart: comparing their boxes first keeps large buildings fast.
  const reach = Math.max(design.rules.clearanceMm, rules.distanceMm ?? 0, ...Object.values(rules.pairs).map((p) => p?.mm ?? 0)) / 1000 + 2 * ins + 0.001;
  const hull = solids.map(({ shape: s }) => { const k = new Float64Array(6); for (let i = 0; i < 3; i++) { k[i] = s.type === 'box' ? s.min[i]! : Math.min(s.a[i]!, s.b[i]!) - s.r; k[i + 3] = (s.type === 'box' ? s.max[i]! : Math.max(s.a[i]!, s.b[i]!) + s.r) + reach; } return k; });
  const far = (a: Float64Array, b: Float64Array) => { for (let i = 0; i < 3; i++) if (a[i]! > b[i + 3]! || b[i]! > a[i + 3]!) return true; return false; };
  for (let i = 0; i < solids.length; i++) {
    for (let j = i + 1; j < solids.length; j++) {
      if (far(hull[i]!, hull[j]!)) continue;
      const [a, b] = [solids[i]!, solids[j]!];
      if (a.owner === b.owner || a.near.has(b.owner) || b.near.has(a.owner) || together(a.owner, b.owner)) continue;
      const pair = rules.pairs[pairOf(a.group, b.group)];
      if (pair?.off) continue;
      const clear = (pair?.mm ?? rules.distanceMm ?? design.rules.clearanceMm) / 1000;
      const { d, at } = distance(a.shape, b.shape);
      const free = d - a.insulated - b.insulated;
      const hard = rules.hard && (rules.insulation === 'both' ? free : d) < -tolerance;
      if (!hard && !(rules.soft && free < clear - 1e-6)) continue;
      const kind = hard ? 'hard' : 'clearance';
      const key = [a.owner, b.owner].sort().join('||');
      const prev = best.get(key);
      // An overlap of one part counts more than a small distance of another.
      if (!prev || (kind === prev.kind ? free < prev.distance : hard)) best.set(key, { a: a.owner, b: b.owner, kind, distance: free, at });
    }
  }
  // A pipe or a component inside a door or window opening is a hard clash.
  if (rules.openings) for (const g of gaps(design)) for (const b of solids) {
    const { d, at } = distance(b.shape, { type: 'box', ...g.hole });
    if (d >= -Math.max(tolerance, 0.001)) continue;
    const key = `${b.owner}>>${g.id}>>hole`;
    const prev = best.get(key);
    if (!prev || d < prev.distance) best.set(key, { a: b.owner, b: g.id, kind: 'hard', distance: d, at });
  }
  if (rules.space || rules.openings) for (const s of spaces(design, net, geo)) {
    // The product space is the body itself, which the test above covers.
    if (s.kind === 'product') continue;
    const gap = s.kind === 'door' || s.kind === 'window';
    if (!(gap ? rules.openings : rules.space)) continue;
    const box: Shape = { type: 'box', min: s.min, max: s.max };
    for (const b of solids) {
      if (b.owner === s.owner || b.near.has(s.owner) || together(b.owner, s.owner)) continue;
      const { d, at } = distance(b.shape, box);
      if (d >= -Math.max(tolerance, 0.001)) continue;
      const key = `${b.owner}>>${s.owner}>>${s.kind}`;
      const prev = best.get(key);
      if (!prev || d < prev.distance) best.set(key, { a: b.owner, b: s.owner, kind: 'space', distance: d, at, space: s.kind });
    }
    if (gap) continue;
    // Walls, floor and ceiling limit a clear space as well.
    const { room } = design;
    const size: Vec3 = [room.length, room.width, room.height];
    const over = Math.max(...[0, 1, 2].flatMap((k) => [-s.min[k]!, s.max[k]! - size[k]!]));
    if (over > Math.max(tolerance, 0.001)) best.set(`${s.owner}>>room>>${s.kind}`, { a: s.owner, b: 'room', kind: 'space', distance: -over, at: s.min.map((v, k) => (Math.max(0, v) + Math.min(size[k]!, s.max[k]!)) / 2) as Vec3, space: s.kind });
  }
  const order = ['hard', 'space', 'clearance'];
  return [...best.values()].sort((x, y) => order.indexOf(x.kind) - order.indexOf(y.kind) || x.distance - y.distance);
}

const GROUPS: ClashGroup[] = ['pipe', 'comp', 'free', 'beam'];
/** All pairs that can be tested. Beams are not tested against each other. */
export const PAIRS: ClashPair[] = GROUPS.flatMap((a, i) => GROUPS.slice(i).map((b): ClashPair => `${a}-${b}`)).filter((p) => p !== 'beam-beam');
const pairOf = (a: ClashGroup, b: ClashGroup): ClashPair => (GROUPS.indexOf(a) <= GROUPS.indexOf(b) ? `${a}-${b}` : `${b}-${a}`);

export function beams(design: Design): Body[] {
  const { room } = design;
  return room.beams.map((b) => ({
    comp: `beam:${b.id}`, basis: 'standard',
    shape: { type: 'box', min: [b.x - b.width / 2, 0, room.height - b.drop], max: [b.x + b.width / 2, room.width, room.height] },
  }));
}
