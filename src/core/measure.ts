import { boxes, membersOf, moveBy, union, type Axis, type Box } from './arrange';
import { cloneDesign } from './edit';
import type { Geometry, Vec3 } from './geometry';
import type { Design, Dimension } from './model';
import { uid } from './template';

/** Clear distance: between the envelopes. Centre: between their centres. */
export type DimMode = 'clear' | 'centre';
export interface Measured {
  /** Ends of the line for each axis with a distance, in m. */
  lines: { axis: Axis; from: Vec3; to: Vec3; value: number }[];
  /** Shortest straight distance between the envelopes, or between the centres. 0 = the envelopes touch or overlap. */
  direct: { from: Vec3; to: Vec3; value: number };
}
const mid = (b: Box, k: number) => (b.min[k]! + b.max[k]!) / 2;

/** Distances between two envelopes, along each axis and straight. */
export function between(a: Box, b: Box, mode: DimMode): Measured {
  const p: Vec3 = [0, 0, 0];
  const q: Vec3 = [0, 0, 0];
  for (const k of [0, 1, 2]) {
    if (mode === 'centre') { p[k] = mid(a, k); q[k] = mid(b, k); } else if (a.max[k]! <= b.min[k]!) { p[k] = a.max[k]!; q[k] = b.min[k]!; } else if (b.max[k]! <= a.min[k]!) { p[k] = a.min[k]!; q[k] = b.max[k]!; } else p[k] = q[k] = (Math.max(a.min[k]!, b.min[k]!) + Math.min(a.max[k]!, b.max[k]!)) / 2; // side by side: measured in the middle of the common part
  }
  const lines: Measured['lines'] = [];
  // The lines follow one another from the first object to the second.
  let at = p;
  for (const axis of [0, 1, 2] as Axis[]) {
    const value = Math.abs(q[axis] - p[axis]);
    if (value < 5e-5) continue;
    const to = at.map((v, k) => (k === axis ? q[k]! : v)) as Vec3;
    lines.push({ axis, from: at, to, value });
    at = to;
  }
  return { lines, direct: { from: p, to: q, value: Math.hypot(...p.map((v, k) => v - q[k]!)) } };
}

/** Adds walls, floor, ceiling and groups, so that distances to them work like distances to objects. */
export function withRoom(d: Design, all: Map<string, Box>): Map<string, Box> {
  const s: Vec3 = [d.room.length, d.room.width, d.room.height];
  (['left', 'right', 'back', 'front', 'floor', 'ceiling'] as const).forEach((name, i) => {
    const k = i >> 1;
    const at = i % 2 ? s[k]! : 0;
    all.set(`room:${name}`, { min: [0, 1, 2].map((j) => (j === k ? at : 0)) as Vec3, max: s.map((v, j) => (j === k ? at : v)) as Vec3 });
  });
  for (const g of d.groups ?? []) { const list = membersOf(d, g.id).map((id) => all.get(id)).filter((b): b is Box => !!b); if (list.length) all.set(g.id, union(list)); }
  return all;
}

/** The dimension, or null if one of its objects no longer exists. */
export function dimensionOf(d: Dimension, all: Map<string, Box>): Measured | null {
  if (d.points) { const [p, q] = d.points; return between({ min: p, max: p }, { min: q, max: q }, 'centre'); }
  const [a, b] = [all.get(d.a!), all.get(d.b!)];
  const wall = d.a!.startsWith('room:') || d.b!.startsWith('room:');
  return a && b ? between(a, b, wall ? 'clear' : d.mode) : null;
}

export function addDimension(design: Design, d: Omit<Dimension, 'id'>): Design {
  const next = cloneDesign(design);
  (next.dimensions ??= []).push({ ...d, id: uid('dim:') });
  return next;
}
export function removeDimensions(design: Design, ids?: string[]): Design {
  const next = cloneDesign(design);
  next.dimensions = ids ? next.dimensions?.filter((x) => !ids.includes(x.id)) : undefined;
  if (!next.dimensions?.length) delete next.dimensions;
  return next;
}

/**
 * Places each unit at a fixed distance from the one before it. The first one is the reference and stays.
 * `dir` = side on which the row grows. Units that cannot move (plant components) are the reference only.
 */
export function layAt(design: Design, geo: Geometry, units: string[][], axis: Axis, dir: 1 | -1, distance: number, mode: DimMode): Design {
  let next = design;
  const span = (ids: string[]): [number, number] => {
    const all = withRoom(next, boxes(next, geo));
    const list = ids.map((id) => all.get(id)).filter((b): b is Box => !!b);
    return [Math.min(...list.map((b) => b.min[axis])), Math.max(...list.map((b) => b.max[axis]))];
  };
  let last = span(units[0]!);
  for (const ids of units.slice(1)) {
    const [min, max] = span(ids);
    const at = mode === 'centre' ? (last[0] + last[1]) / 2 + dir * distance - (max - min) / 2 : dir > 0 ? last[1] + distance : last[0] - distance - (max - min);
    const by: Vec3 = [0, 0, 0];
    by[axis] = at - min;
    next = moveBy(next, ids, by);
    last = span(ids);
  }
  return next;
}
