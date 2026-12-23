import type { Body, Geometry, Shape, Vec3 } from './geometry';
import type { Design, Network } from './model';
import type { Sizes } from './sizing';

export interface Clash { a: string; b: string; kind: 'hard' | 'clearance'; distance: number; at: Vec3 }

interface Solid { owner: string; near: Set<string>; shape: Shape; insulated: number; structure?: boolean }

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
  const ins = design.rules.insulationMm / 1000;
  const clear = design.rules.clearanceMm / 1000;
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
    for (let i = 1; i < pts.length; i++) solids.push({ owner: id, near, insulated: ins, shape: { type: 'cyl', a: pts[i - 1]!, b: pts[i]!, r } });
  }
  for (const b of geo.bodies) {
    if (b.detail) continue;
    solids.push({ owner: b.comp, near: touching.get(b.comp) ?? new Set([b.comp]), insulated: 0, shape: b.shape });
  }
  for (const b of geo.free) solids.push({ owner: b.comp, near: new Set(), insulated: 0, shape: b.shape });
  for (const b of beams(design)) solids.push({ owner: b.comp, near: new Set(), insulated: 0, shape: b.shape, structure: true });

  const best = new Map<string, Clash>();
  for (let i = 0; i < solids.length; i++) {
    for (let j = i + 1; j < solids.length; j++) {
      const [a, b] = [solids[i]!, solids[j]!];
      if (a.owner === b.owner || a.near.has(b.owner) || b.near.has(a.owner)) continue;
      const { d, at } = distance(a.shape, b.shape);
      const free = d - a.insulated - b.insulated;
      if (free >= clear - 1e-6) continue;
      const kind = d < 0 ? 'hard' : 'clearance';
      const key = [a.owner, b.owner].sort().join('||');
      const prev = best.get(key);
      if (!prev || free < prev.distance) best.set(key, { a: a.owner, b: b.owner, kind, distance: free, at });
    }
  }
  return [...best.values()].sort((x, y) => x.distance - y.distance);
}

export function beams(design: Design): Body[] {
  const { room } = design;
  return room.beams.map((b) => ({
    comp: `beam:${b.id}`, basis: 'standard',
    shape: { type: 'box', min: [b.x - b.width / 2, 0, room.height - b.drop], max: [b.x + b.width / 2, room.width, room.height] },
  }));
}
