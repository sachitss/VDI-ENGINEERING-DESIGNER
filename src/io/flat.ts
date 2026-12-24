import { frameOf } from '../core/building';
import type { Solution } from '../core/engine';
import type { Vec3 } from '../core/geometry';
import { boxOf } from './model3';
import type { P2 } from './plan';
import type { Part3 } from './u3d';

/** Elevations and sections. The picture behind them is drawn by the graphics card, cut faces and levels are exact lines. */
export type Side = 'front' | 'back' | 'left' | 'right';
export const SIDES: Side[] = ['front', 'right', 'back', 'left'];

/** Direction of sight and the direction that points to the right on the sheet. Coordinates of the model: x, y (backwards), z up. */
export const AXES: Record<Side, { see: Vec3; right: Vec3 }> = {
  front: { see: [0, 1, 0], right: [1, 0, 0] }, back: { see: [0, -1, 0], right: [-1, 0, 0] },
  left: { see: [1, 0, 0], right: [0, -1, 0] }, right: { see: [-1, 0, 0], right: [0, 1, 0] },
};
const dot = (a: readonly number[], b: readonly number[]) => a[0]! * b[0]! + a[1]! * b[1]! + a[2]! * b[2]!;

export interface Cut { pts: P2[]; layer: string; rgb: Vec3 }
export interface Flat {
  side: Side;
  /** Depth of the cutting plane along the direction of sight, mm. Null = elevation. */
  at: number | null;
  /** Extent on the sheet, mm of the building: to the right, and height. */
  min: P2; max: P2;
  cuts: Cut[];
  levels: { name: string; z: number; /** Above the finished ground floor, m. */ value: number }[];
  /** Height of the terrain, mm. Null without a building. */
  ground: number | null;
}

/** The face that a plane cuts out of a convex body, as a closed line. */
export function cutBody(points: Vec3[], faces: number[][], see: Vec3, right: Vec3, at: number): P2[] | null {
  const d = points.map((p) => dot(p, see) - at);
  if (!d.some((v) => v > 1e-6) || !d.some((v) => v < -1e-6)) return null;
  const found: P2[] = [];
  for (const f of faces) for (let i = 0; i < f.length; i++) {
    const [a, b] = [f[i]!, f[(i + 1) % f.length]!];
    if (d[a]! >= 0 === d[b]! >= 0) continue;
    const t = d[a]! / (d[a]! - d[b]!);
    const p = points[a]!.map((v, k) => v + (points[b]![k]! - v) * t) as Vec3;
    const q: P2 = [dot(p, right), p[2]];
    if (!found.some((x) => Math.hypot(x[0] - q[0], x[1] - q[1]) < 1e-3)) found.push(q);
  }
  if (found.length < 3) return null;
  // The body is convex, so its cut is too: the corners follow each other around the middle.
  const c = [0, 1].map((k) => found.reduce((s, p) => s + p[k]!, 0) / found.length);
  return found.sort((p, q) => Math.atan2(p[1] - c[1]!, p[0] - c[0]!) - Math.atan2(q[1] - c[1]!, q[0] - c[0]!));
}

/** Range in which a section can lie, in metres from the inner face of the outer wall (left wall or back wall in the plan). */
export const cutRange = (s: Solution, side: Side): number => { const b = s.design.building; const r = s.design.room; const long = side === 'front' || side === 'back'; return b ? (long ? b.width : b.length) : long ? r.width : r.length; };

/** `cut` in metres from the back wall for a section seen from the front or back, from the left wall otherwise. */
export function flatOf(s: Solution, parts: (Part3 & { layer: string })[], side: Side, cut: number | null): Flat {
  const { see, right } = AXES[side];
  const b = s.design.building;
  const f = b && frameOf(b);
  const long = side === 'front' || side === 'back';
  const place = cut === null ? null : long ? [0, -(cut - (f?.oy ?? 0)) * 1000, 0] : [(cut - (f?.ox ?? 0)) * 1000, 0, 0];
  const at = place && dot(place, see);
  const [lo, hi] = boxOf(parts);
  const across = [dot(lo, right), dot(hi, right)].sort((x, y) => x - y) as P2;
  const cuts: Cut[] = [];
  if (at !== null) for (const p of parts) for (const q of p.solids) { const pts = cutBody(q.points, q.faces, see, right, at); if (pts) cuts.push({ pts, layer: p.layer, rgb: p.rgb }); }
  // Slabs and walls first, so that pipes stay visible in them.
  const order = (l: string) => (l === 'SLAB' ? 0 : l === 'WALL' ? 1 : l === 'INSULATION' ? 2 : 3);
  cuts.sort((x, y) => order(x.layer) - order(y.layer));
  const zero = f ? f.ground + 0.15 : 0;
  const levels = b && f ? b.storeys.flatMap((st, i) => (st.rooms.length ? [{ name: st.name, z: f.levels[i]! * 1000, value: Math.round((f.levels[i]! - zero) * 100) / 100 }] : [])) : [];
  if (b) levels.push({ name: '', z: hi[2], value: Math.round((hi[2] / 1000 - zero) * 100) / 100 });
  return { side, at, min: [across[0], lo[2]], max: [across[1], hi[2]], cuts, levels, ground: f ? f.ground * 1000 : null };
}
