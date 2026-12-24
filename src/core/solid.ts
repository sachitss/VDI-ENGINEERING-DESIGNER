import type { Shape, Vec3 } from './geometry';

/** Convex body with flat faces. Its faces are point numbers, seen from outside in counter-clockwise order in design coordinates. */
export interface Convex { type: 'convex'; points: Vec3[]; faces: number[][] }
export type AnyShape = Shape | Convex;
export type P2 = [number, number];

export const sub = (a: Vec3, b: Vec3): Vec3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
export const dot = (a: Vec3, b: Vec3): number => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
export const cross = (a: Vec3, b: Vec3): Vec3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
export const lerp = (a: Vec3, b: Vec3, t: number): Vec3 => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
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

/** Signed area of a polygon, positive when it runs counter-clockwise in x and y. */
export const area2 = (p: P2[]): number => p.reduce((a, q, i) => { const n = p[(i + 1) % p.length]!; return a + q[0] * n[1] - n[0] * q[1]; }, 0) / 2;
/** Part of a convex polygon where a·x + b·y + c ≥ 0. */
export function clip(poly: P2[], a: number, b: number, c: number): P2[] {
  const out: P2[] = [];
  poly.forEach((p, i) => {
    const q = poly[(i + 1) % poly.length]!;
    const [u, v] = [a * p[0] + b * p[1] + c, a * q[0] + b * q[1] + c];
    if (u >= -1e-9) out.push(p);
    if ((u > 1e-9 && v < -1e-9) || (u < -1e-9 && v > 1e-9)) { const t = u / (u - v); out.push([p[0] + (q[0] - p[0]) * t, p[1] + (q[1] - p[1]) * t]); }
  });
  // Points that fall together would make faces without area.
  const clean = out.filter((p, i) => { const n = out[(i + 1) % out.length]!; return Math.hypot(p[0] - n[0], p[1] - n[1]) > 1e-6; });
  return clean.length > 2 && Math.abs(area2(clean)) > 1e-7 ? clean : [];
}
export const rect = (x0: number, y0: number, x1: number, y1: number): P2[] => [[x0, y0], [x1, y0], [x1, y1], [x0, y1]];

type Height = number | ((x: number, y: number) => number);
const at = (h: Height, p: P2) => (typeof h === 'number' ? h : h(p[0], p[1]));
/** Upright body over a convex polygon between two flat surfaces. Where they meet it runs out to an edge. Null = nothing left. */
export function prism(poly: P2[], low: Height, high: Height): Convex | null {
  const base = area2(poly) < 0 ? [...poly].reverse() : poly;
  const n = base.length;
  if (n < 3) return null;
  const points: Vec3[] = base.map((p) => [p[0], p[1], at(low, p)]);
  const top = base.map((p, i) => { const z = at(high, p); if (z - points[i]![2] < 1e-5) return i; points.push([p[0], p[1], z]); return points.length - 1; });
  if (points.length === n) return null;
  const tidy = (f: number[]) => f.filter((v, i) => v !== f[(i + 1) % f.length]);
  const faces = [top, base.map((_, i) => n - 1 - i), ...base.map((_, i) => { const j = (i + 1) % n; return tidy([i, j, top[j]!, top[i]!]); })].filter((f) => f.length > 2);
  return { type: 'convex', points, faces };
}
/** Part of a body below the plane n·p = d. Null = nothing left. */
export function cut(s: Convex | null, n: Vec3, d: number): Convex | null {
  if (!s) return null;
  const h = s.points.map((p) => dot(p, n) - d);
  if (h.every((v) => v < 1e-7)) return s;
  if (h.every((v) => v > -1e-7)) return null;
  const points: Vec3[] = [];
  const old = new Map<number, number>();
  const cuts = new Map<string, number>();
  const keep = (i: number) => { let k = old.get(i); if (k === undefined) { k = points.push(s.points[i]!) - 1; old.set(i, k); } return k; };
  const between = (i: number, j: number) => { const [a, b] = i < j ? [i, j] : [j, i]; let k = cuts.get(`${a}|${b}`); if (k === undefined) { k = points.push(lerp(s.points[a]!, s.points[b]!, h[a]! / (h[a]! - h[b]!))) - 1; cuts.set(`${a}|${b}`, k); } return k; };
  const faces: number[][] = [];
  for (const f of s.faces) {
    const out: number[] = [];
    f.forEach((i, k) => { const j = f[(k + 1) % f.length]!; if (h[i]! < 1e-7) out.push(keep(i)); if ((h[i]! < -1e-7 && h[j]! > 1e-7) || (h[i]! > 1e-7 && h[j]! < -1e-7)) out.push(between(i, j)); });
    if (out.length > 2) faces.push(out);
  }
  // The new face runs along the edges that only one of the remaining faces uses.
  const next = new Map<number, number>();
  const edges = new Set(faces.flatMap((f) => f.map((v, i) => `${v}|${f[(i + 1) % f.length]!}`)));
  for (const e of edges) { const [a, b] = e.split('|').map(Number) as [number, number]; if (!edges.has(`${b}|${a}`)) next.set(b, a); }
  const lid: number[] = [];
  for (let v: number | undefined = [...next.keys()][0]; v !== undefined && !lid.includes(v); v = next.get(v)) lid.push(v);
  if (lid.length > 2) faces.push(lid);
  return { type: 'convex', points, faces };
}
/** Box along three perpendicular directions. */
export function turnedBox(c: Vec3, u: Vec3, v: Vec3, w: Vec3, min: Vec3, max: Vec3): Convex {
  const p = (a: number, b: number, d: number): Vec3 => [0, 1, 2].map((k) => c[k]! + u[k]! * a + v[k]! * b + w[k]! * d) as Vec3;
  const points = [p(min[0], min[1], min[2]), p(max[0], min[1], min[2]), p(max[0], max[1], min[2]), p(min[0], max[1], min[2]), p(min[0], min[1], max[2]), p(max[0], min[1], max[2]), p(max[0], max[1], max[2]), p(min[0], max[1], max[2])];
  const faces = [[3, 2, 1, 0], [4, 5, 6, 7], [0, 1, 5, 4], [1, 2, 6, 5], [2, 3, 7, 6], [3, 0, 4, 7]];
  return { type: 'convex', points, faces: dot(cross(u, v), w) < 0 ? faces.map((f) => [...f].reverse()) : faces };
}

export const normalOf = (s: Convex, f: number[]): Vec3 => {
  // Sum over all corners, so that a very short edge does no harm.
  const n: Vec3 = [0, 0, 0];
  f.forEach((v, i) => { const [a, b] = [s.points[v]!, s.points[f[(i + 1) % f.length]!]!]; const c = cross(a, b); n[0] += c[0]; n[1] += c[1]; n[2] += c[2]; });
  const l = Math.hypot(...n) || 1;
  return [n[0] / l, n[1] / l, n[2] / l];
};
export const volumeOf = (s: Convex): number => s.faces.reduce((a, f) => a + f.slice(2).reduce((q, _, i) => q + dot(s.points[f[0]!]!, cross(s.points[f[i + 1]!]!, s.points[f[i + 2]!]!)) / 6, 0), 0);

export function hullOf(s: AnyShape): [Vec3, Vec3] {
  if (s.type === 'box') return [s.min, s.max];
  if (s.type === 'cyl') {
    // A disc reaches out only across its axis.
    const ax = sub(s.b, s.a);
    const l2 = dot(ax, ax);
    const out = ax.map((v) => s.r * Math.sqrt(Math.max(0, l2 > 1e-12 ? 1 - (v * v) / l2 : 1)));
    return [[0, 1, 2].map((k) => Math.min(s.a[k]!, s.b[k]!) - out[k]!) as Vec3, [0, 1, 2].map((k) => Math.max(s.a[k]!, s.b[k]!) + out[k]!) as Vec3];
  }
  return [[0, 1, 2].map((k) => Math.min(...s.points.map((p) => p[k]!))) as Vec3, [0, 1, 2].map((k) => Math.max(...s.points.map((p) => p[k]!))) as Vec3];
}

/** Body for the distance test: points, faces and edges, plus a radius around it. A pipe is one edge with its radius. */
interface Core { points: Vec3[]; faces: { f: number[]; n: Vec3 }[]; edges: [number, number][]; r: number; mid: Vec3 }
const cores = new WeakMap<object, Core>();
function coreOf(s: AnyShape): Core {
  let c = cores.get(s);
  if (c) return c;
  if (s.type === 'cyl') {
    // The axis is shortened by the radius, so that the rounded ends stay inside the real cylinder.
    const len = Math.sqrt(dot(sub(s.b, s.a), sub(s.b, s.a)));
    const t = len ? Math.min(s.r / len, 0.5) : 0;
    c = { points: [lerp(s.a, s.b, t), lerp(s.a, s.b, 1 - t)], faces: [], edges: [[0, 1]], r: s.r, mid: lerp(s.a, s.b, 0.5) };
  } else {
    const b = s.type === 'convex' ? s : turnedBox([0, 0, 0], [1, 0, 0], [0, 1, 0], [0, 0, 1], s.min, s.max);
    const seen = new Set<string>();
    const edges: [number, number][] = [];
    for (const f of b.faces) f.forEach((v, i) => { const w = f[(i + 1) % f.length]!; const k = v < w ? `${v}|${w}` : `${w}|${v}`; if (!seen.has(k)) { seen.add(k); edges.push([v, w]); } });
    const n = b.points.length;
    c = { points: b.points, faces: b.faces.map((f) => ({ f, n: normalOf(b, f) })), edges, r: 0, mid: b.points.reduce((a, p) => [a[0] + p[0] / n, a[1] + p[1] / n, a[2] + p[2] / n] as Vec3, [0, 0, 0] as Vec3) };
  }
  cores.set(s, c);
  return c;
}

/** Distance of the surfaces of two convex bodies; negative = the shortest way that separates them. */
export function convexDistance(a: AnyShape, b: AnyShape): { d: number; at: Vec3 } {
  const [p, q] = [coreOf(a), coreOf(b)];
  // Two convex bodies overlap when no face direction and no pair of edges separates them.
  let deep = -Infinity;
  const test = (n: Vec3) => {
    const l = Math.hypot(...n);
    if (l < 1e-9) return;
    let [a0, a1, b0, b1] = [Infinity, -Infinity, Infinity, -Infinity];
    for (const v of p.points) { const x = dot(v, n) / l; if (x < a0) a0 = x; if (x > a1) a1 = x; }
    for (const v of q.points) { const x = dot(v, n) / l; if (x < b0) b0 = x; if (x > b1) b1 = x; }
    deep = Math.max(deep, b0 - a1, a0 - b1);
  };
  for (const f of p.faces) test(f.n);
  for (const f of q.faces) test(f.n);
  if (deep <= 0) {
    const dirs = (c: Core) => c.edges.map(([i, j]) => sub(c.points[j]!, c.points[i]!));
    for (const u of dirs(p)) for (const v of dirs(q)) { const n = cross(u, v); if (dot(n, n) > 1e-9 * dot(u, u) * dot(v, v)) test(n); }
  }
  if (deep <= 0) return { d: deep - p.r - q.r, at: inside(p, q) };
  let best = { d: Infinity, at: p.mid };
  for (const [i, j] of p.edges) for (const [k, l] of q.edges) { const r = segmentDistance(p.points[i]!, p.points[j]!, q.points[k]!, q.points[l]!); if (r.d < best.d) best = r; }
  const face = (c: Core, o: Core) => {
    for (const { f, n } of c.faces) for (const v of o.points) {
      const h = dot(sub(v, c.points[f[0]!]!), n);
      if (h < 0 || h >= best.d) continue;
      const foot: Vec3 = [v[0] - n[0] * h, v[1] - n[1] * h, v[2] - n[2] * h];
      if (f.every((x, i) => { const e = c.points[x]!; return dot(cross(sub(c.points[f[(i + 1) % f.length]!]!, e), sub(foot, e)), n) >= -1e-9; })) best = { d: h, at: lerp(v, foot, 0.5) };
    }
  };
  face(p, q); face(q, p);
  return { d: best.d - p.r - q.r, at: best.at };
}

/** Middle of the part in which two bodies overlap: the edges of each are cut at the faces of the other. */
function inside(p: Core, q: Core): Vec3 {
  const sum: Vec3 = [0, 0, 0];
  let n = 0;
  const cut = (c: Core, o: Core) => {
    if (!o.faces.length) return;
    for (const [i, j] of c.edges) {
      const [a, b] = [c.points[i]!, c.points[j]!];
      let [lo, hi] = [0, 1];
      for (const { f, n: m } of o.faces) {
        const [u, v] = [dot(sub(a, o.points[f[0]!]!), m), dot(sub(b, o.points[f[0]!]!), m)];
        if (u > 0 && v > 0) { hi = -1; break; }
        if (u > 0) lo = Math.max(lo, u / (u - v)); else if (v > 0) hi = Math.min(hi, u / (u - v));
      }
      if (hi < lo) continue;
      for (const t of [lo, hi]) { const x = lerp(a, b, t); sum[0] += x[0]; sum[1] += x[1]; sum[2] += x[2]; n++; }
    }
  };
  cut(p, q); cut(q, p);
  return n ? [sum[0] / n, sum[1] / n, sum[2] / n] : lerp(p.mid, q.mid, 0.5);
}
