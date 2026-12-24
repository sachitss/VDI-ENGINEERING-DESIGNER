import { cloneDesign } from './edit';
import { degrees, freeBox, heading, type Geometry, type Vec3 } from './geometry';
import type { Clear, Design, FreeProduct, Group } from './model';
import { hullOf, rotate } from './place';
import { clearsOf } from './space';
import { uid } from './template';

/** Moving, aligning, repeating, mirroring and grouping of free-standing products; `arranged` does the same with plant components. */
export type Axis = 0 | 1 | 2;
export interface Box { min: Vec3; max: Vec3 }
const AXES: Axis[] = [0, 1, 2];
const round = (v: number) => Math.round(v * 1000) / 1000 || 0;
const mid = (b: Box, k: Axis) => (b.min[k] + b.max[k]) / 2;
/** Most copies made in one step. */
export const MAX_COPIES = 500;

export const union = (list: Box[]): Box => ({
  min: AXES.map((k) => Math.min(...list.map((b) => b.min[k]))) as Vec3,
  max: AXES.map((k) => Math.max(...list.map((b) => b.max[k]))) as Vec3,
});
const boxOf = (d: Design, ids: string[]): Box => union(d.free!.filter((x) => ids.includes(x.id)).map(freeBox));

/** Envelope of every component and free product, by id. */
export function boxes(d: Design, geo: Geometry): Map<string, Box> {
  const out = new Map<string, Box>();
  for (const b of geo.bodies) {
    const box: Box = hullOf(b.shape);
    const old = out.get(b.comp);
    out.set(b.comp, old ? union([old, box]) : box);
  }
  for (const x of d.free ?? []) out.set(x.id, freeBox(x));
  return out;
}

/** The same with the plain bodies of plant components, for snapping and lining up pipe axes. */
export function axisBoxes(d: Design, geo: Geometry): Map<string, Box> {
  const out = boxes(d, geo);
  for (const [id, s] of geo.spots) out.set(id, s.box);
  return out;
}

// ---- Groups ----

/** Groups around an item, outermost first. */
export function groupsOf(d: Design, id: string): Group[] {
  const out: Group[] = [];
  let at = d.free?.find((x) => x.id === id)?.group ?? d.groups?.find((g) => g.parts?.includes(id))?.id;
  while (at && !out.some((g) => g.id === at)) {
    const g = d.groups?.find((x) => x.id === at);
    if (!g) break;
    out.unshift(g);
    at = g.parent;
  }
  return out;
}

export const membersOf = (d: Design, group: string): string[] => [...(d.free ?? []).map((x) => x.id), ...(d.groups ?? []).flatMap((g) => g.parts ?? [])].filter((id) => groupsOf(d, id).some((g) => g.id === group));

/**
 * What a click on an item selects: first its outermost group, and with every further click on the
 * same selection one level further in. A bundle is never opened this way; its parts stay together.
 */
export function clickSelects(d: Design, id: string, now: string[]): string[] {
  const levels: string[][] = [];
  let bundle = false;
  for (const g of groupsOf(d, id)) { levels.push(membersOf(d, g.id)); if (g.kind === 'bundle') { bundle = true; break; } }
  if (!bundle) levels.push([id]);
  const same = (a: string[]) => a.length === now.length && a.every((x) => now.includes(x));
  const at = levels.findIndex(same);
  return levels[Math.min(at + 1, levels.length - 1)]!;
}

/** Adds the clicked item to the selection or takes it out again: whole groups, or the parts of a group while the selection is inside it. */
export function toggle(d: Design, id: string, now: string[]): string[] {
  const inside = now.length ? commonParent(d, unitsOf(d, now)) : undefined;
  const around = groupsOf(d, id);
  const level = around[around.findIndex((g) => g.id === inside) + 1];
  const unit = level ? membersOf(d, level.id) : [id];
  return unit.every((x) => now.includes(x)) ? now.filter((x) => !unit.includes(x)) : [...now, ...unit.filter((x) => !now.includes(x))];
}

/** Adds everything that a bundle keeps together. */
export function withBundles(d: Design, ids: string[]): string[] {
  const out = new Set(ids);
  for (const id of ids) { const b = groupsOf(d, id).find((g) => g.kind === 'bundle'); if (b) for (const x of membersOf(d, b.id)) out.add(x); }
  return [...out];
}

/** Splits a selection into parts that move as one: the largest groups that are selected completely, and single items. */
export function unitsOf(d: Design, ids: string[]): { ids: string[]; group?: Group }[] {
  const out: { ids: string[]; group?: Group }[] = [];
  const done = new Set<string>();
  for (const id of ids) {
    if (done.has(id)) continue;
    const group = groupsOf(d, id).find((g) => membersOf(d, g.id).every((x) => ids.includes(x)));
    const own = group ? membersOf(d, group.id) : [id];
    own.forEach((x) => done.add(x));
    out.push({ ids: own, ...(group && { group }) });
  }
  return out;
}

/** Removes groups that hold nothing any more. */
function prune(d: Design) {
  if (!d.groups) return;
  d.groups = d.groups.filter((g) => membersOf(d, g.id).length);
  if (!d.groups.length) delete d.groups;
}

/** Innermost group around all units, so that a new group inside it becomes a subgroup. */
export function commonParent(d: Design, units: { ids: string[]; group?: Group }[]): string | undefined {
  const around = units.map((u) => { const g = groupsOf(d, u.ids[0]!); return u.group ? g.slice(0, g.findIndex((x) => x.id === u.group!.id)) : g; });
  return around[0]?.filter((g) => around.every((l) => l.some((x) => x.id === g.id))).at(-1)?.id;
}

/** Takes components out of their groups and own positions that the plant no longer has. */
export function withoutLost(d: Design, exists: (id: string) => boolean): Design {
  const gone = Object.keys(d.places ?? {}).filter((x) => !exists(x));
  if (gone.length) d = automatic(d, gone);
  if (!d.groups?.some((g) => g.parts?.some((x) => !exists(x)))) return d;
  const next = { ...d, groups: d.groups.map((g) => (g.parts ? { ...g, parts: g.parts.filter(exists) } : g)) };
  prune(next);
  return next;
}

/** Joins the selection. Selected groups become its subgroups. Null if there is nothing to join, or if a bundle would hold plant components. */
export function makeGroup(d: Design, ids: string[], kind: Group['kind'], name: string): Design | null {
  const units = unitsOf(d, withBundles(d, ids));
  const isFree = (id: string) => !!d.free?.some((x) => x.id === id);
  if (units.length < 2 || (kind === 'bundle' && !units.every((u) => u.ids.every(isFree)))) return null;
  const next = cloneDesign(d);
  const parent = commonParent(d, units);
  const g: Group = { id: uid('grp:'), name, kind, ...(parent && { parent }) };
  (next.groups ??= []).push(g);
  for (const u of units) {
    if (u.group) next.groups.find((x) => x.id === u.group!.id)!.parent = g.id;
    else if (isFree(u.ids[0]!)) next.free!.find((x) => x.id === u.ids[0])!.group = g.id;
    else {
      for (const q of next.groups) if (q.parts) q.parts = q.parts.filter((x) => x !== u.ids[0]);
      (g.parts ??= []).push(u.ids[0]!);
    }
  }
  prune(next);
  return next;
}

/** Dissolves one level. Subgroups and items move up to the surrounding group. */
export function dissolve(d: Design, group: string): Design {
  const next = cloneDesign(d);
  const old = next.groups!.find((g) => g.id === group)!;
  const up = <T extends object>(x: T, key: keyof T) => { if (old.parent) x[key] = old.parent as T[keyof T]; else delete x[key]; };
  for (const g of next.groups!) if (g.parent === group) up(g, 'parent');
  for (const x of next.free ?? []) if (x.group === group) up(x, 'group');
  const above = next.groups!.find((g) => g.id === old.parent);
  if (above && old.parts) above.parts = [...(above.parts ?? []), ...old.parts];
  next.groups = next.groups!.filter((g) => g.id !== group);
  prune(next);
  return next;
}

export function editGroup(d: Design, group: string, patch: Partial<Pick<Group, 'name' | 'kind'>>): Design {
  const next = cloneDesign(d);
  Object.assign(next.groups!.find((g) => g.id === group)!, patch);
  return next;
}

/** First free number, e.g. "Gruppe 3". */
export function freeName(d: Design, word: string): string {
  for (let n = 1; ; n++) if (!d.groups?.some((g) => g.name === `${word} ${n}`)) return `${word} ${n}`;
}

// ---- Position ----

type Patch = (x: FreeProduct) => Partial<Pick<FreeProduct, 'x' | 'y' | 'z' | 'turns' | 'angle'>>;
function edit(d: Design, ids: string[], patch: Patch): Design {
  const next = cloneDesign(d);
  for (const x of next.free ?? []) if (ids.includes(x.id)) Object.assign(x, patch(x));
  return next;
}
/** Own clear distances of these objects. One object has one entry for each purpose; without distances the entry of `use` goes. */
export function setClear(d: Design, ids: string[], clear: Clear | undefined, use = clear?.use): Design {
  const next = cloneDesign(d);
  for (const id of ids) {
    const x = next.free?.find((f) => f.id === id) ?? (next.overrides[id] ??= {});
    const [first, ...more] = [...clearsOf(x).filter((c) => c.use !== use && c.use !== clear?.use), ...(clear ? [{ ...clear }] : [])];
    if (first) x.clear = first; else delete x.clear;
    if (more.length) x.clears = more; else delete x.clears;
    if (next.overrides[id] && !Object.keys(next.overrides[id]).length) delete next.overrides[id];
  }
  return next;
}
const shifted = (x: FreeProduct, by: Vec3) => ({ x: round(x.x + by[0]), y: round(x.y + by[1]), z: round(x.z + by[2]) });
const turnedBy = (turns: number, n: number) => ((((turns + n) % 4) + 4) % 4) as FreeProduct['turns'];

export const moveBy = (d: Design, ids: string[], by: Vec3): Design => edit(d, ids, (x) => shifted(x, by));

export function removeAll(d: Design, ids: string[]): Design {
  const next = cloneDesign(d);
  next.free = next.free?.filter((x) => !ids.includes(x.id));
  if (next.dimensions) next.dimensions = next.dimensions.filter((x) => !ids.includes(x.a ?? '') && !ids.includes(x.b ?? ''));
  if (next.links) { next.links = next.links.filter((l) => !ids.includes(l.a.id) && !ids.includes(l.b.id)); if (!next.links.length) delete next.links; }
  prune(next);
  return next;
}

const spin = (x: FreeProduct, c: readonly [number, number], n: number): Partial<FreeProduct> => {
  let [dx, dy] = [x.x - c[0], x.y - c[1]];
  for (let i = 0; i < ((n % 4) + 4) % 4; i++) [dx, dy] = [-dy, dx];
  return { x: round(c[0] + dx), y: round(c[1] + dy), turns: turnedBy(x.turns, n) };
};
/** Turns the whole selection around its centre, by default a quarter clockwise seen from above. */
export function turn(d: Design, ids: string[], deg = 90): Design {
  const b = boxOf(d, ids);
  // The box around one turned product changes, its own middle does not.
  const one = ids.length === 1 ? d.free!.find((x) => x.id === ids[0]) : undefined;
  const c: [number, number] = one ? [one.x, one.y] : [mid(b, 0), mid(b, 1)];
  if (deg % 90 === 0) return edit(d, ids, (x) => spin(x, c, deg / 90));
  const [cos, sin] = [Math.cos(deg * Math.PI / 180), Math.sin(deg * Math.PI / 180)];
  return edit(d, ids, (x) => { const [dx, dy] = [x.x - c[0], x.y - c[1]]; return { x: round(c[0] + dx * cos - dy * sin), y: round(c[1] + dx * sin + dy * cos), ...heading(degrees(x) + deg) }; });
}

export type Side = 'min' | 'mid' | 'max';
const at = (b: Box, k: Axis, side: Side) => (side === 'mid' ? mid(b, k) : b[side][k]);

const along = (k: Axis, v: number): Vec3 => { const by: Vec3 = [0, 0, 0]; by[k] = v; return by; };
const moveEach = (d: Design, moves: [string[], Vec3][]): Design => {
  const by = new Map(moves.flatMap(([ids, v]) => ids.map((id) => [id, v] as const)));
  return edit(d, [...by.keys()], (x) => shifted(x, by.get(x.id)!));
};

/** Lines all units up with the reference. */
export const align = (d: Design, units: string[][], ref: Box, k: Axis, side: Side): Design =>
  moveEach(d, units.map((u) => [u, along(k, at(ref, k, side) - at(boxOf(d, u), k, side))]));

/** Same clear distance between neighbours. The two outer units stay. Needs at least three. */
export function distribute(d: Design, units: string[][], k: Axis): Design {
  if (units.length < 3) return d;
  const list = units.map((ids) => ({ ids, box: boxOf(d, ids) })).sort((a, b) => mid(a.box, k) - mid(b.box, k));
  const size = (b: Box) => b.max[k] - b.min[k];
  const [first, last] = [list[0]!.box, list[list.length - 1]!.box];
  const gap = (last.max[k] - first.min[k] - list.reduce((s, u) => s + size(u.box), 0)) / (list.length - 1);
  let pos = first.min[k];
  return moveEach(d, list.map((u) => { const by = along(k, pos - u.box.min[k]); pos += size(u.box) + gap; return [u.ids, by]; }));
}

// ---- Copies ----

/** Copies the selection once per patch. Groups that are selected completely are copied with their structure. */
export function copies(d: Design, ids: string[], patches: Patch[]): { design: Design; added: string[] } {
  const next = cloneDesign(d);
  const added: string[] = [];
  const whole = (d.groups ?? []).filter((g) => { const m = membersOf(d, g.id); return m.length && m.every((x) => ids.includes(x)); });
  for (const patch of patches) {
    // Shares the product data with the original; cloneDesign copies it with the next change.
    const newId = new Map(whole.map((g) => [g.id, uid('grp:')]));
    for (const g of whole) {
      const { parent, ...rest } = g;
      const up = parent && (newId.get(parent) ?? parent);
      next.groups!.push({ ...rest, id: newId.get(g.id)!, name: freeName(next, g.name.replace(/ \d+$/, '')), ...(up && { parent: up }) });
    }
    for (const x of d.free ?? []) if (ids.includes(x.id)) {
      const { group, ...rest } = x;
      const id = uid('free:');
      // A copy of a single member stays in the group, except in a bundle, whose contents are fixed.
      const g = group && (newId.get(group) ?? (groupsOf(d, x.id).some((q) => q.kind === 'bundle') ? undefined : group));
      next.free!.push({ ...rest, ...patch(x), id, ...(g && { group: g }) });
      added.push(id);
    }
  }
  return { design: next, added };
}

/** Rows, columns and layers. `count` includes the original, `step` is the distance from one to the next. */
export function gridArray(count: Vec3, step: Vec3): Patch[] {
  const out: Patch[] = [];
  for (let k = 0; k < count[2]; k++) for (let j = 0; j < count[1]; j++) for (let i = 0; i < count[0]; i++) if (i || j || k) out.push((x) => shifted(x, [i * step[0], j * step[1], k * step[2]]));
  return out;
}

/**
 * Around a point, seen from above. `count` includes the original. They turn along if every
 * step is a multiple of 90°; otherwise they keep their direction.
 */
export function circleArray(d: Design, ids: string[], count: number, centre: readonly [number, number], step: number): Patch[] {
  const b = boxOf(d, ids);
  const [cx, cy] = [mid(b, 0) - centre[0], mid(b, 1) - centre[1]];
  return Array.from({ length: Math.max(0, count - 1) }, (_, i): Patch => {
    const deg = step * (i + 1);
    if (step % 90 === 0) return (x) => spin(x, centre, deg / 90);
    const [c, s] = [Math.cos(deg * Math.PI / 180), Math.sin(deg * Math.PI / 180)];
    return (x) => shifted(x, [cx * c - cy * s - cx, cx * s + cy * c - cy, 0]);
  });
}

/** Mirrored place and direction at the plane x = at or y = at. The product itself is never mirrored: left and right versions are different articles. */
export const mirrored = (k: 0 | 1, plane: number): Patch => (x) => ({
  ...(k ? { y: round(2 * plane - x.y) } : { x: round(2 * plane - x.x) }),
  ...heading((k ? 180 : 360) - degrees(x)),
});
export const mirror = (d: Design, ids: string[], k: 0 | 1, plane: number): Design => edit(d, ids, mirrored(k, plane));

// ---- Snapping ----

export interface SnapOptions { objects: boolean; walls: boolean; /** Grid step in m, 0 = off. */ grid: number }
export interface Snapped { by: Vec3; guides: [Vec3, Vec3][] }

/**
 * Small correction that brings a moved box to an edge or centre of another object, to a wall, floor
 * or ceiling, or to the grid, in this order. Each axis is handled on its own. `reach` is the largest correction in m.
 */
export function snapBox(b: Box, axes: Axis[], others: Box[], room: Design['room'], o: SnapOptions, reach: number): Snapped {
  const by: Vec3 = [0, 0, 0];
  const guides: [Vec3, Vec3][] = [];
  const size: Vec3 = [room.length, room.width, room.height];
  const sides: Side[] = ['min', 'max', 'mid'];
  const hits: [Axis, number, Box | null][] = [];
  for (const k of axes) {
    let best: { d: number; at: number; other: Box | null } | null = null;
    const test = (from: number, to: number, other: Box | null) => { const d = to - from; if (Math.abs(d) <= reach && (!best || Math.abs(d) < Math.abs(best.d) - 1e-6)) best = { d, at: to, other }; };
    if (o.objects) for (const x of others) for (const s of sides) for (const q of sides) if ((s === 'mid') === (q === 'mid')) test(at(b, k, s), at(x, k, q), x);
    if (o.walls) { test(b.min[k], 0, null); test(b.max[k], size[k], null); }
    const hit = best as { d: number; at: number; other: Box | null } | null;
    if (hit) { by[k] = hit.d; hits.push([k, hit.at, hit.other]); }
    // The grid holds the centre of a footprint and the underside.
    else if (o.grid) { const v = k === 2 ? b.min[2] : mid(b, k); by[k] = Math.round(v / o.grid) * o.grid - v; }
  }
  const moved: Box = { min: AXES.map((k) => b.min[k] + by[k]) as Vec3, max: AXES.map((k) => b.max[k] + by[k]) as Vec3 };
  for (const [k, v, other] of hits) {
    const u = other ? union([moved, other]) : moved;
    // Drawn across the axis that is held, as long as both objects together.
    const line: Axis = k === 0 ? (axes.includes(1) ? 1 : 2) : 0;
    const p: Vec3 = [mid(moved, 0), mid(moved, 1), mid(moved, 2)];
    p[k] = v;
    const [a, c] = [[...p] as Vec3, [...p] as Vec3];
    a[line] = u.min[line] - 0.15; c[line] = u.max[line] + 0.15;
    guides.push([a, c]);
  }
  return { by, guides };
}

/** Correction that keeps a box inside the room as far as it fits. */
export function intoRoom(b: Box, room: Design['room']): Vec3 {
  const size: Vec3 = [room.length, room.width, room.height];
  return AXES.map((k) => (b.min[k] < 0 ? -b.min[k] : b.max[k] > size[k] ? Math.max(-b.min[k], size[k] - b.max[k]) : 0)) as Vec3;
}

// ---- Plant components ----

/** Free products and the plant components of the plant room can be moved. Pipes follow. */
export const isMovable = (d: Design, geo: Geometry, id: string): boolean => geo.spots.has(id) || !!d.free?.some((x) => x.id === id);

/**
 * Runs an operation for free products on plant components as well: the components stand in for products while it runs,
 * and their new place is kept in the project afterwards. A component counts with its plain body, so that it turns around its pipe
 * and pipe axes line up; `whole` = with the drive or handle on it.
 */
export function arranged(d: Design, geo: Geometry, ids: string[], op: (d: Design) => Design, whole = false): Design {
  const parts = ids.filter((id) => geo.spots.has(id));
  if (!parts.length) return op(d);
  const all = whole ? boxes(d, geo) : null;
  const stand = parts.map((id): FreeProduct => {
    const s = geo.spots.get(id)!;
    const { min, max } = all?.get(id) ?? s.box;
    const [l, w] = [(max[0] - min[0]) * 1000, (max[1] - min[1]) * 1000];
    return { id, product: {} as FreeProduct['product'], basis: 'placeholder', x: (min[0] + max[0]) / 2, y: (min[1] + max[1]) / 2, z: min[2], turns: s.turns ?? 0, box: { min: [0, 0, 0], max: [...(s.turns! % 2 ? [w, l] : [l, w]), (max[2] - min[2]) * 1000] as Vec3 } };
  });
  const next = op({ ...d, free: [...(d.free ?? []), ...stand] });
  if (next === d) return d;
  const out: Design = { ...next, free: next.free!.filter((x) => !parts.includes(x.id)), places: { ...next.places } };
  if (!out.free!.length && !d.free) delete out.free;
  for (const old of stand) {
    const now = next.free!.find((x) => x.id === old.id)!;
    const s = geo.spots.get(old.id)!;
    const by = turnedBy(now.turns, -old.turns);
    // Less than a rounding step is no movement; it would take a part out of line with its pipe.
    const [dx, dy, dz] = [now.x - old.x, now.y - old.y, now.z - old.z].map((v) => (Math.abs(v) < 0.0006 ? 0 : v)) as Vec3;
    if (!by && !dx && !dy && !dz) continue;
    const [ox, oy] = rotate([s.at[0] - old.x, s.at[1] - old.y, 0], by);
    const turns = turnedBy(s.turns ?? 0, by);
    out.places![old.id] = { at: [old.x + ox + dx, old.y + oy + dy, s.at[2] + dz].map((v) => Math.round(v * 1e5) / 1e5) as Vec3, ...(turns && { turns }), ...(s.tilt && { tilt: s.tilt }) };
  }
  if (!Object.keys(out.places!).length) delete out.places;
  return out;
}

/** Parts on a pipe: they can also be tilted, e.g. from a level into an upright pipe. */
export const canTilt = (d: Design, geo: Geometry, id: string): boolean => geo.spots.has(id) && !['gen', 'sep', 'hs', 'hr'].includes(id) && !d.plant.supply.some((x) => x.kind === 'indoor' && id === `plant.s.${x.id}`);

export function tilt(d: Design, geo: Geometry, ids: string[]): Design {
  const next = cloneDesign(d);
  for (const id of ids.filter((x) => canTilt(d, geo, x))) {
    const s = geo.spots.get(id)!;
    const n = turnedBy(s.tilt ?? 0, 1);
    (next.places ??= {})[id] = { at: s.at, ...(s.turns && { turns: s.turns }), ...(n && { tilt: n }) };
  }
  return next;
}

/** Puts a component at a place given by numbers. */
export function putAt(d: Design, geo: Geometry, id: string, at: Partial<Record<Axis, number>>): Design {
  const next = cloneDesign(d);
  const s = geo.spots.get(id)!;
  (next.places ??= {})[id] = { at: s.at.map((v, k) => at[k as Axis] ?? v) as Vec3, ...(s.turns && { turns: s.turns }), ...(s.tilt && { tilt: s.tilt }) };
  return next;
}

/** Gives components back to the automatic layout. */
export function automatic(d: Design, ids: string[]): Design {
  const next = cloneDesign(d);
  for (const id of ids) delete next.places?.[id];
  if (next.places && !Object.keys(next.places).length) delete next.places;
  return next;
}
