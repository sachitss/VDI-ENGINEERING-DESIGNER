import { cloneDesign } from './edit';
import { frameOf, wallPieces } from './building';
import type { Vec3 } from './geometry';
import type { Building, Design, HouseRoom, ProductSnapshot, Roof, RoofFitting, RoofType, SolarField } from './model';
import type { MaterialId } from './objects';
import { area2, clip, cut, prism, rect, turnedBox, type AnyShape, type Convex, type P2 } from './solid';
import { bestByLatitude, rowGapFor, sunAt, noonOf, winterDay, type Site } from './sun';
import { uid } from './template';

/**
 * Roofs over the rectangle of the outer walls. Every roof is the space below a few inclined planes, so each slope is the
 * part of the plan where its own plane is the lowest one. Rafters, purlins, covering and walls are cut out of that.
 * Shapes are in the coordinates of the plant, positions on the roof in those of the building.
 */
export const ROOF_TYPES: RoofType[] = ['flat', 'mono', 'gable', 'hip', 'halfhip', 'tent', 'mansard'];
/** Lowest and highest pitch that can be entered. */
export const PITCH: Record<RoofType, [number, number]> = { flat: [0, 5], mono: [5, 45], gable: [10, 60], hip: [10, 60], halfhip: [20, 60], tent: [10, 60], mansard: [10, 45] };
const START: Record<RoofType, Partial<Roof>> = {
  // 2 % fall
  flat: { pitch: 1.2, knee: 0, eaves: 0, verge: 0, purlins: 0 }, mono: { pitch: 12, purlins: 1 }, gable: { pitch: 38, purlins: 1, collar: true }, hip: { pitch: 30, pitch2: 30, purlins: 1 },
  halfhip: { pitch: 42, pitch2: 50, part: 0.4, purlins: 1, collar: true }, tent: { pitch: 30, purlins: 1 }, mansard: { pitch: 28, pitch2: 68, part: 2.3, purlins: 0, knee: 0.1, eaves: 0.3, collar: true },
};
/** Usual sizes to start with. They are planning values, not the result of a structural calculation. */
export function newRoof(type: RoofType, old?: Roof): Roof {
  const base: Roof = {
    type, ridge: 'x', pitch: 35, pitch2: 35, part: 0.4, ceiling: 0.2, knee: 0.3, eaves: 0.5, verge: 0.3, rafter: { w: 0.08, h: 0.2, spacing: 0.75 }, purlins: 1, purlin: { w: 0.14, h: 0.22 }, posts: true,
    cover: 0.1, lining: 0.03, parapet: 0.3, margin: 0.3, north: 0, fittings: [], solar: [],
  };
  const keep = old && { ridge: old.ridge, flip: old.flip, open: old.open, ceiling: old.ceiling, rafter: old.rafter, purlin: old.purlin, cover: old.cover, lining: old.lining, margin: old.margin, north: old.north, fittings: old.fittings, solar: old.solar, ...(old.walks && { walks: old.walks }), electric: old.electric };
  return JSON.parse(JSON.stringify({ ...base, ...keep, ...START[type], ...(type === 'flat' && { open: undefined }) })) as Roof;
}
/** Module and collector sizes to start with: a size that is widely sold, not a product. */
export const MODULE: Record<SolarField['kind'], Pick<SolarField, 'size' | 'rated' | 'gap' | 'standoff'>> = {
  pv: { size: [1762, 1134, 30], rated: 440, gap: 20, standoff: 90 }, thermal: { size: [2050, 1200, 85], rated: null, gap: 40, standoff: 60 },
};
/** Length, width and thickness of a collector from the shape of its manufacturer, mm. Null for entries without a shape and for shapes that cannot be a collector, such as pump stations and packages. */
export function collectorSize(p: ProductSnapshot): SolarField['size'] | null {
  const box = p.shape?.box;
  if (!box) return null;
  const [l, w, h] = [0, 1, 2].map((k) => Math.round(box.max[k]! - box.min[k]!)).sort((a, b) => b - a) as SolarField['size'];
  return h >= 20 && h <= 300 && w >= 300 && l >= 500 && l <= 6000 ? [l, w, h] : null;
}
export const FITTING: Record<RoofFitting['kind'], Pick<RoofFitting, 'size' | 'above'>> = { window: { size: [780, 1180], above: 50 }, chimney: { size: [400, 400], above: 800 }, vent: { size: [110, 110], above: 400 }, shaft: { size: [2000, 1500], above: 1200 } };

export type RoofPartKind = 'rafter' | 'hip' | 'ridge' | 'purlin' | 'plate' | 'collar' | 'post' | 'trimmer' | 'cover' | 'lining' | 'parapet';
export interface RoofPart { id: string; kind: RoofPartKind; slope: number; no: number; shape: AnyShape; /** Of timber, along its axis, m. */ length?: number; /** Of a covering, m². */ area?: number }
export interface Slope {
  no: number;
  /** Underside of the rafters: z = a·x + b·y + c. */
  a: number; b: number; c: number;
  cos: number; pitch: number;
  /** Direction in which water runs off, seen from above. */
  down: P2;
  /** Compass direction the slope faces, 0 = north, 90 = east. */
  azimuth: number;
  /** Outline of the covering in the plan. */
  outline: P2[];
  area: number;
}
export interface Solar {
  field: SolarField; slope: number;
  modules: Convex[];
  /** Place of each module in the grid of the field. */
  cells: number[];
  /** Bodies for the clash test: each row down to the covering. */
  bodies: Convex[];
  outlines: P2[][];
  /** Smallest distance of a corner to the edge of the slope, m. Negative = beyond it. */
  edge: number; edgeAt: Vec3;
  count: number; area: number; tilt: number; azimuth: number;
}
export interface Roofed {
  roof: Roof; slopes: Slope[]; parts: RoofPart[];
  /** Walls of the attic, or of the open storey. */
  walls: { shape: AnyShape; kind: 'outer' | 'inner' | 'glass' | 'slab'; storey: number }[];
  fittings: { item: RoofFitting; slope: number; shape: AnyShape }[]; solar: Solar[];
  /** Storey under the roof, floor of the attic, top of the walls and highest point. */
  storey: number; floor: number; eaves: number; top: number;
  footprint: P2[];
  /** Underside of the lowest layer at a place in plant coordinates; null outside the walls. */
  under: (x: number, y: number) => number | null;
}

const rad = (g: number) => (g * Math.PI) / 180;
const deg = (r: number) => (r * 180) / Math.PI;
const EDGE = 0.06;
const cache = new WeakMap<Building, Roofed | null>();

/** Top storey that has rooms; the roof stands on it. */
export const topStorey = (b: Building): number => { for (let i = b.storeys.length - 1; i >= 0; i--) if (b.storeys[i]!.rooms.length) return i; return b.storeys.length - 1; };

export function roofOf(d: Design): Roofed | null {
  const b = d.building;
  if (!b?.roof) return null;
  let r = cache.get(b);
  if (r === undefined) { r = build(b, b.roof); cache.set(b, r); }
  return r;
}

type Side = 'back' | 'front' | 'left' | 'right';
interface Plane { a: number; b: number; c: number; cos: number; down: P2 }

function build(b: Building, r: Roof): Roofed {
  const { ox, oy, levels } = frameOf(b);
  const storey = topStorey(b);
  const st = b.storeys[storey]!;
  const [X0, Y0, X1, Y1] = [-b.outerWall - ox, -b.outerWall - oy, b.length + b.outerWall - ox, b.width + b.outerWall - oy];
  const open = !!r.open && r.type !== 'flat';
  const floor = open ? levels[storey]! : levels[storey]! + st.height + r.ceiling;
  const eaves = floor + r.knee;
  const flat = r.type === 'flat';
  const plate = flat ? 0 : 0.12;
  const { w: rw, h: rh } = r.rafter;

  // ---- Planes: height over the inner edge of the wall plate, rising into the building ----
  const plane = (side: Side, tan: number, z = eaves + plate, t = EDGE): Plane => {
    const cos = 1 / Math.sqrt(1 + tan * tan);
    if (side === 'back') return { a: 0, b: tan, c: z - tan * (Y0 + t), cos, down: [0, -1] };
    if (side === 'front') return { a: 0, b: -tan, c: z + tan * (Y1 - t), cos, down: [0, 1] };
    if (side === 'left') return { a: tan, b: 0, c: z - tan * (X0 + t), cos, down: [-1, 0] };
    return { a: -tan, b: 0, c: z + tan * (X1 - t), cos, down: [1, 0] };
  };
  const alongX = r.ridge === 'x';
  const [span, ends] = alongX ? [Y1 - Y0, X1 - X0] : [X1 - X0, Y1 - Y0];
  const [low, high]: [Side, Side] = alongX ? ['front', 'back'] : ['right', 'left'];
  const [endA, endB]: [Side, Side] = alongX ? ['left', 'right'] : ['back', 'front'];
  const [t1, t2] = [Math.tan(rad(r.pitch)), Math.tan(rad(r.pitch2))];
  let planes: Plane[];
  let falls: Side[];
  switch (r.type) {
    case 'flat': case 'mono': { const s = r.flip ? high : low; planes = [plane(s, t1)]; falls = [s]; break; }
    case 'gable': planes = [plane(low, t1), plane(high, t1)]; falls = [low, high]; break;
    case 'hip': planes = [plane(low, t1), plane(high, t1), plane(endA, t2), plane(endB, t2)]; falls = [low, high, endA, endB]; break;
    case 'halfhip': {
      const z = eaves + plate + t1 * (span / 2 - EDGE) * (1 - Math.min(0.9, Math.max(0.1, r.part)));
      planes = [plane(low, t1), plane(high, t1), plane(endA, t2, z), plane(endB, t2, z)]; falls = [low, high]; break;
    }
    case 'tent': { const t = (t1 * (span / 2 - EDGE)) / (ends / 2 - EDGE); planes = [plane(low, t1), plane(high, t1), plane(endA, t), plane(endB, t)]; falls = [low, high, endA, endB]; break; }
    case 'mansard': { const z = eaves + plate + r.part; const t = EDGE + r.part / t2; planes = [plane(low, t2), plane(high, t2), plane(low, t1, z, t), plane(high, t1, z, t)]; falls = [low, high]; }
  }
  const over = (s: Side) => (falls.includes(s) ? r.eaves : r.verge);
  const parapet = flat && r.parapet > 0;
  const [fx0, fy0, fx1, fy1] = parapet ? [X0, Y0, X1, Y1] : [X0 - over('left'), Y0 - over('back'), X1 + over('right'), Y1 + over('front')];
  const footprint = rect(fx0, fy0, fx1, fy1);
  /** Height of a slope, `s` above the underside of its rafters. */
  const z = (i: number, s: number) => (x: number, y: number) => { const p = planes[i]!; return p.a * x + p.b * y + p.c + s / p.cos; };
  /** Part of a polygon in which this slope is the lowest one. */
  const region = (i: number, s: number, poly: P2[] = footprint): P2[] => planes.reduce((q, o, j) => { const p = planes[i]!; return j === i || !q.length ? q : clip(q, o.a - p.a, o.b - p.b, o.c + s / o.cos - p.c - s / p.cos); }, poly);
  /** Takes away what would reach through a neighbouring slope: where a steep one meets a flat one, plumb cuts alone are not enough. */
  const below = (i: number, s: number, shape: Convex | null) => planes.reduce((q, p, j) => (j === i ? q : cut(q, [-p.a, -p.b, 1], p.c + s / p.cos)), shape);
  const skin = rh + r.cover;
  const slopes = planes.map((p, no): Slope => {
    const outline = region(no, skin);
    return { no, ...p, pitch: deg(Math.acos(p.cos)), azimuth: (((r.north + deg(Math.atan2(p.down[0], -p.down[1]))) % 360) + 360) % 360, outline, area: Math.abs(area2(outline)) / p.cos };
  });
  const parts: RoofPart[] = [];
  const count: Partial<Record<RoofPartKind, number>> = {};
  const add = (kind: RoofPartKind, slope: number, shape: AnyShape | null, o: { length?: number; area?: number; id?: string } = {}) => {
    if (!shape) return;
    const no = (count[kind] = (count[kind] ?? 0) + 1);
    parts.push({ id: o.id ?? `roof:${kind}:${no}`, kind, slope, no, shape, ...(o.length !== undefined && { length: o.length }), ...(o.area !== undefined && { area: o.area }) });
  };
  /** Axes of a slope in the plan: q along the eaves, u up the slope. */
  const across = (i: number): P2 => { const [x, y] = planes[i]!.down; return [-y, x]; };
  const qOf = (i: number, p: readonly number[]) => { const e = across(i); return p[0]! * e[0] + p[1]! * e[1]; };
  const uOf = (i: number, p: readonly number[]) => { const d = planes[i]!.down; return -p[0]! * d[0] - p[1]! * d[1]; };
  const band = (i: number, poly: P2[], q0: number, q1: number, u0 = -Infinity, u1 = Infinity): P2[] => {
    const e = across(i); const d = planes[i]!.down;
    let out = clip(clip(poly, e[0], e[1], -q0), -e[0], -e[1], q1);
    if (u0 > -Infinity) out = clip(out, -d[0], -d[1], -u0);
    if (u1 < Infinity) out = clip(out, d[0], d[1], u1);
    return out;
  };
  const reach = (v: number[]): [number, number] => [Math.min(...v), Math.max(...v)];
  const pointAt = (i: number, q: number, u: number): P2 => { const e = across(i); const d = planes[i]!.down; return [e[0] * q - d[0] * u, e[1] * q - d[1] * u]; };
  const slopeAt = (x: number, y: number, s = skin): number => { let best = -1; let v = Infinity; planes.forEach((_, i) => { const k = z(i, s)(x, y); if (k < v) { v = k; best = i; } }); return x >= fx0 && x <= fx1 && y >= fy0 && y <= fy1 ? best : -1; };
  const walls = rect(X0, Y0, X1, Y1);

  // ---- Roof windows, chimneys and vents ----
  const fittings: Roofed['fittings'] = [];
  const holes: { i: number; q0: number; q1: number; u0: number; u1: number }[] = [];
  for (const f of r.fittings) {
    const [x, y] = [f.x - ox, f.y - oy];
    const i = slopeAt(x, y);
    if (i < 0) { fittings.push({ item: f, slope: -1, shape: { type: 'box', min: [x - 0.1, y - 0.1, floor], max: [x + 0.1, y + 0.1, floor + 0.1] } }); continue; }
    const p = planes[i]!;
    const [q, u] = [qOf(i, [x, y]), uOf(i, [x, y])];
    const roof = z(i, skin)(x, y);
    const [a, c] = [f.size[0] / 2000, (f.size[1] / 2000) * (f.kind === 'window' ? p.cos : 1)];
    if (f.kind === 'vent') fittings.push({ item: f, slope: i, shape: { type: 'cyl', a: [x, y, z(i, -0.3)(x, y)], b: [x, y, roof + f.above / 1000], r: a } });
    else if (f.kind === 'chimney' || f.kind === 'shaft') fittings.push({ item: f, slope: i, shape: { type: 'box', min: [x - (p.down[0] ? c : a), y - (p.down[0] ? a : c), floor], max: [x + (p.down[0] ? c : a), y + (p.down[0] ? a : c), roof + f.above / 1000] } });
    else fittings.push({ item: f, slope: i, shape: prism([pointAt(i, q - a, u - c), pointAt(i, q + a, u - c), pointAt(i, q + a, u + c), pointAt(i, q - a, u + c)], z(i, -(open ? r.lining : 0)), z(i, skin + f.above / 1000))! });
    if (f.trim) { const free = f.kind === 'window' ? 0.02 : 0.05; holes.push({ i, q0: q - a - free, q1: q + a + free, u0: u - c - free, u1: u + c + free }); }
  }

  // ---- Rafters, with trimmers where the engineer had them cut ----
  const along: number[][] = [];
  planes.forEach((p, i) => {
    const own = region(i, rh / 2);
    along[i] = [];
    if (!own.length) return;
    const [w0, w1] = reach(walls.map((v) => qOf(i, v)));
    const [f0, f1] = reach(footprint.map((v) => qOf(i, v)));
    const [from, to] = [w0 + rw / 2, w1 - rw / 2];
    const n = Math.max(1, Math.ceil((to - from) / Math.max(0.2, r.rafter.spacing) - 1e-6));
    const at = Array.from({ length: n + 1 }, (_, k) => from + ((to - from) * k) / n);
    if (w0 - f0 > 0.15) at.unshift(f0 + rw / 2);
    if (f1 - w1 > 0.15) at.push(f1 - rw / 2);
    const mine = holes.filter((h) => h.i === i);
    for (const q of at) {
      const strip = band(i, own, q - rw / 2, q + rw / 2);
      if (!strip.length) continue;
      const [lo, hi] = reach(strip.map((v) => uOf(i, v)));
      if (hi - lo < 0.2) continue;
      along[i]!.push(q);
      let pieces: [number, number][] = [[lo, hi]];
      for (const h of mine) if (q + rw / 2 > h.q0 && q - rw / 2 < h.q1) pieces = pieces.flatMap(([a, c]): [number, number][] => [[a, Math.min(c, h.u0 - rw)], [Math.max(a, h.u1 + rw), c]]).filter(([a, c]) => c - a > 0.05);
      for (const [a, c] of pieces) add('rafter', i, below(i, rh, prism(band(i, strip, q - rw, q + rw, a, c), z(i, 0), z(i, rh))), { length: (c - a) / p.cos });
    }
    for (const h of mine) {
      const inWay = (q: number) => q + rw / 2 > h.q0 && q - rw / 2 < h.q1;
      const [left, right] = [Math.max(...along[i]!.filter((q) => q < h.q0 && !inWay(q))), Math.min(...along[i]!.filter((q) => q > h.q1 && !inWay(q)))];
      if (!Number.isFinite(left) || !Number.isFinite(right) || !along[i]!.some(inWay)) continue;
      for (const u of [h.u0 - rw, h.u1]) add('trimmer', i, prism(band(i, own, left + rw / 2, right - rw / 2, u, u + rw), z(i, 0), z(i, rh)), { length: right - left - rw });
    }
  });

  // ---- Hip rafters between slopes that meet at an angle ----
  const deep = Math.min(0.06, rh / 3);
  for (let i = 0; i < planes.length; i++) for (let j = i + 1; j < planes.length; j++) {
    const [p, o] = [planes[i]!, planes[j]!];
    if (Math.abs(p.down[0] * o.down[0] + p.down[1] * o.down[1]) > 0.5) continue;
    const both = region(i, rh / 2).filter((v) => Math.abs(z(i, rh / 2)(v[0], v[1]) - z(j, rh / 2)(v[0], v[1])) < 1e-5);
    if (both.length < 2) continue;
    const [m, n] = [both[0]!, both[1]!];
    const len = Math.hypot(n[0] - m[0], n[1] - m[1]);
    if (len < 0.3) continue;
    const side: P2 = [-(n[1] - m[1]) / len * (rw / 2 + 0.02), ((n[0] - m[0]) / len) * (rw / 2 + 0.02)];
    const strip: P2[] = [[m[0] + side[0], m[1] + side[1]], [n[0] + side[0], n[1] + side[1]], [n[0] - side[0], n[1] - side[1]], [m[0] - side[0], m[1] - side[1]]];
    const rise = z(i, 0)(n[0], n[1]) - z(i, 0)(m[0], m[1]);
    const id = `roof:hip:${(count.hip ?? 0) + 1}`;
    [i, j].forEach((k, nth) => add('hip', k, prism(region(k, rh / 2, area2(strip) < 0 ? [...strip].reverse() : strip), z(k, -deep), z(k, rh)), { id, length: nth ? 0 : Math.hypot(len, rise) }));
  }

  // ---- Purlins: plate on the wall, ridge and what lies between ----
  const { w: pw, h: ph } = r.purlin;
  const beams: { q0: number; q1: number; u: number; i: number; under: number }[] = [];
  const lying = (kind: 'purlin' | 'ridge' | 'plate', i: number, poly: P2[], top: number, h: number) => {
    if (!poly.length) return;
    const [q0, q1] = reach(poly.map((v) => qOf(i, v)));
    add(kind, i, prism(poly, top - h, top), { length: q1 - q0 });
    if (kind !== 'plate') beams.push({ q0, q1, u: reach(poly.map((v) => uOf(i, v))).reduce((a, x) => a + x / 2, 0), i, under: top - h });
  };
  planes.forEach((p, i) => {
    const own = region(i, 0);
    if (!own.length) return;
    const lower = r.type === 'mansard' && i < 2;
    const upper = r.type === 'mansard' && i > 1;
    const [w0, w1] = reach(walls.map((v) => uOf(i, v)));
    const foot = !upper && !(r.type === 'halfhip' && i > 1);
    if (plate && foot) lying('plate', i, band(i, region(i, 0, walls), -1e6, 1e6, w0 + EDGE, w0 + EDGE + plate), eaves + plate, plate);
    if (plate && r.type === 'mono') lying('plate', i, band(i, walls, -1e6, 1e6, w1 - EDGE - plate, w1 - EDGE), z(i, 0)(...pointAt(i, 0, w1 - EDGE - plate)), plate);
    const [lo, hi] = reach(own.map((v) => uOf(i, v)));
    const from = Math.max(lo, w0);
    const to = Math.min(hi, w1);
    const at = lower ? [] : Array.from({ length: Math.round(r.purlins) }, (_, k) => from + ((to - from) * (k + 1)) / (Math.round(r.purlins) + 1));
    if (upper) at.unshift(from + 0.02 + pw / 2);
    if (r.type === 'halfhip' && i > 1) at.length = 0;
    for (const u of at) lying('purlin', i, band(i, own, -1e6, 1e6, u - pw / 2, u + pw / 2), z(i, 0)(...pointAt(i, 0, u - pw / 2)), ph);
    // Level upper edge that two opposite slopes share.
    if (r.type !== 'mono' && !flat) {
      const crest = own.filter((v) => Math.abs(uOf(i, v) - hi) < 1e-6);
      const twin = planes.findIndex((o, j) => j > i && o.down[0] === -p.down[0] && o.down[1] === -p.down[1] && crest.length > 1 && crest.every((v) => Math.abs(z(j, 0)(v[0], v[1]) - z(i, 0)(v[0], v[1])) < 1e-5));
      if (twin >= 0) {
        const [q0, q1] = reach(crest.map((v) => qOf(i, v)));
        if (q1 - q0 > 0.2) lying('ridge', i, [pointAt(i, q0, hi - pw / 2), pointAt(i, q1, hi - pw / 2), pointAt(i, q1, hi + pw / 2), pointAt(i, q0, hi + pw / 2)], z(i, 0)(...pointAt(i, 0, hi - pw / 2)), ph);
      }
    }
  });
  const inner = rect(-ox, -oy, b.length - ox, b.width - oy);
  if (r.posts && !open && !flat) for (const m of beams) {
    // At both ends and at most four metres apart, standing on the ceiling inside the walls.
    const [w0, w1] = reach(inner.map((v) => qOf(m.i, v)));
    const [a, c] = [Math.max(m.q0, w0) + 0.1, Math.min(m.q1, w1) - 0.1];
    if (m.under - floor < 0.3 || c < a) continue;
    const n = Math.max(1, Math.ceil((c - a) / 4 - 1e-6));
    for (let k = 0; k <= n; k++) { const [x, y] = pointAt(m.i, a + ((c - a) * k) / n, m.u); add('post', m.i, { type: 'box', min: [x - 0.06, y - 0.06, floor], max: [x + 0.06, y + 0.06, m.under] }, { length: m.under - floor }); }
  }

  // ---- Collar beams tie two opposite rafters, on the purlins or at two thirds of the height ----
  const pair: [number, number] = r.type === 'mansard' ? [2, 3] : [0, 1];
  if (r.collar && planes.length > 1 && r.type !== 'tent') {
    const [i, j] = pair;
    const p = planes[i]!;
    const own = region(i, 0);
    const [lo, hi] = reach(own.map((v) => uOf(i, v)));
    const [ch, cw] = [Math.min(0.18, rh), 0.06];
    const base = Math.max(lo, reach(walls.map((v) => uOf(i, v)))[0]);
    const seat = beams.find((m) => m.i === i && m.u < hi - 0.3);
    const bottom = seat ? seat.under + ph : z(i, 0)(...pointAt(i, 0, base + (hi - base) * 0.6));
    const tan = Math.sqrt(1 / (p.cos * p.cos) - 1);
    const mid = hi;
    const half = (z(i, rh)(...pointAt(i, 0, mid)) - bottom - ch) / tan;
    const [w0, w1] = reach(walls.map((v) => qOf(i, v)));
    if (half > 0.2) for (const q of along[i]!) {
      if (q < w0 || q > w1) continue;
      const ends = [pointAt(i, q, mid - half + 0.05), pointAt(i, q, mid + half - 0.05)] as const;
      if (slopeAt(...ends[0], rh) !== i || slopeAt(...ends[1], rh) !== j) continue;
      add('collar', i, prism([pointAt(i, q - cw / 2, mid - half), pointAt(i, q + cw / 2, mid - half), pointAt(i, q + cw / 2, mid + half), pointAt(i, q - cw / 2, mid + half)], bottom, bottom + ch), { length: 2 * half });
    }
  }

  // ---- Covering, lining and parapet ----
  planes.forEach((_, i) => add('cover', i, prism(slopes[i]!.outline, z(i, rh), z(i, skin)), { id: `roof:cover:${i + 1}`, area: slopes[i]!.area }));
  if (open && r.lining > 0) planes.forEach((p, i) => { const poly = region(i, 0, inner); add('lining', i, prism(poly, z(i, -r.lining), z(i, 0)), { id: `roof:lining:${i + 1}`, area: Math.abs(area2(poly)) / p.cos }); });
  if (parapet) {
    const top = Math.max(...walls.map((v) => z(0, skin)(v[0], v[1]))) + r.parapet;
    const w = Math.min(0.25, b.outerWall);
    for (const [x0, y0, x1, y1] of [[X0, Y0, X1, Y0 + w], [X0, Y1 - w, X1, Y1], [X0, Y0 + w, X0 + w, Y1 - w], [X1 - w, Y0 + w, X1, Y1 - w]] as const) add('parapet', 0, { type: 'box', min: [x0, y0, floor], max: [x1, y1, top] }, { length: Math.max(x1 - x0, y1 - y0) });
  }

  // ---- Walls up to the slopes ----
  const shell: Roofed['walls'] = [];
  const under = (kind: Roofed['walls'][number]['kind'], poly: P2[], z0: number, z1: number) => {
    planes.forEach((p, i) => {
      let own = region(i, 0, poly);
      if (own.length) own = clip(own, p.a, p.b, p.c - z0 - 1e-4);
      if (!own.length) return;
      const sloped = clip(own, -p.a, -p.b, z1 - p.c);
      const level = clip(own, p.a, p.b, p.c - z1);
      if (sloped.length) { const s = prism(sloped, z0, z(i, 0)); if (s) shell.push({ kind, storey, shape: s }); }
      if (level.length && level !== own) { const s = prism(level, z0, z1); if (s) shell.push({ kind, storey, shape: s }); }
    });
  };
  if (open) for (const w of wallPieces(b, st)) {
    const top = w.max[2] > st.height - 0.001 && !w.glass;
    under(w.glass ? 'glass' : w.outer ? 'outer' : 'inner', rect(w.min[0] - ox, w.min[1] - oy, w.max[0] - ox, w.max[1] - oy), w.min[2] + levels[storey]! - (w.min[2] || !storey ? 0 : st.buildUp), top ? 1e4 : w.max[2] + levels[storey]!);
  } else {
    if (r.ceiling > 0) shell.push({ kind: 'slab', storey, shape: { type: 'box', min: [X0, Y0, floor - r.ceiling], max: [X1, Y1, floor] } });
    if (!parapet) for (const [side, x0, y0, x1, y1] of [['back', X0, Y0, X1, -oy], ['front', X0, b.width - oy, X1, Y1], ['left', X0, -oy, -ox, b.width - oy], ['right', b.length - ox, -oy, X1, b.width - oy]] as const) under('outer', rect(x0, y0, x1, y1), floor, falls.includes(side) && r.type !== 'mono' ? eaves : 1e4);
  }

  // ---- Solar fields ----
  const solar = r.solar.map((f): Solar => {
    const [x, y] = [f.x - ox, f.y - oy];
    const i = Math.max(0, slopeAt(x, y));
    const p = planes[i]!;
    const [ml, mw] = f.upright ? [f.size[0] / 1000, f.size[1] / 1000] : [f.size[1] / 1000, f.size[0] / 1000];
    const [gap, thick, off] = [f.gap / 1000, f.size[2] / 1000, f.standoff / 1000];
    const racked = slopes[i]!.pitch <= 10 && f.tilt > 0;
    const down: P2 = racked ? ([[0, 1], [-1, 0], [0, -1], [1, 0]] as P2[])[f.face]! : p.down;
    const e: P2 = [-down[1], down[0]];
    const [cos, sin] = racked ? [Math.cos(rad(f.tilt)), Math.sin(rad(f.tilt))] : [p.cos, Math.sqrt(1 - p.cos * p.cos)];
    const [cols, rows] = [Math.max(1, Math.round(f.cols)), Math.max(1, Math.round(f.rows))];
    const width = cols * mw + (cols - 1) * gap;
    const step = racked ? ml * cos + f.rowGap : (ml + gap) * cos;
    const total = (rows - 1) * step + ml * cos;
    const [E, D, N]: [Vec3, Vec3, Vec3] = [[e[0], e[1], 0], [down[0] * cos, down[1] * cos, -sin], [down[0] * sin, down[1] * sin, cos]];
    const modules: Convex[] = []; const bodies: Convex[] = []; const outlines: P2[][] = []; const cells: number[] = [];
    const empty = new Set(f.skip);
    for (let k = 0; k < rows; k++) {
      // Rows count from the upper edge down.
      const v = -total / 2 + k * step + (ml * cos) / 2;
      const c: P2 = [x + down[0] * v, y + down[1] * v];
      const corner = (q: number, w: number): P2 => [c[0] + e[0] * q + down[0] * w, c[1] + e[1] * q + down[1] * w];
      const row = [corner(-width / 2, -(ml * cos) / 2), corner(width / 2, -(ml * cos) / 2), corner(width / 2, (ml * cos) / 2), corner(-width / 2, (ml * cos) / 2)];
      const ground = z(i, skin);
      const base = racked ? Math.max(...row.map((q) => ground(q[0], q[1]))) + off + (ml / 2) * sin : ground(c[0], c[1]) + off / p.cos;
      const C: Vec3 = [c[0], c[1], base];
      const lid = (px: number, py: number) => base + thick / cos - ((px - c[0]) * down[0] + (py - c[1]) * down[1]) * (sin / cos);
      const at = (n: number) => -width / 2 + n * (mw + gap);
      const strip = (q0: number, q1: number): P2[] => [corner(q0, -(ml * cos) / 2), corner(q1, -(ml * cos) / 2), corner(q1, (ml * cos) / 2), corner(q0, (ml * cos) / 2)];
      for (let n = 0, from = -1; n <= cols; n++) {
        const here = n < cols && !empty.has(k * cols + n);
        if (here) { const q = at(n); modules.push(turnedBox(C, E, D, N, [q, -ml / 2, 0], [q + mw, ml / 2, thick])); outlines.push(strip(q, q + mw)); cells.push(k * cols + n); if (from < 0) from = n; }
        // Modules next to each other are one body for the clash test.
        else if (from >= 0) { const s = prism(strip(at(from), at(n - 1) + mw), ground, lid); if (s) bodies.push(s); from = -1; }
      }
    }
    // Distance of the corners to the edge, measured on the slope.
    const w = parapet ? Math.min(0.25, b.outerWall) : 0;
    const field = parapet ? rect(X0 + w, Y0 + w, X1 - w, Y1 - w) : slopes[i]!.outline;
    const flatten = (v: P2): P2 => [qOf(i, v), uOf(i, v) / p.cos];
    const poly = field.map(flatten);
    const turn = Math.sign(area2(poly));
    let edge = slopeAt(x, y) < 0 ? -1 : Infinity;
    let edgeAt: Vec3 = [x, y, z(i, skin)(x, y)];
    for (const o of outlines) for (const v of o) {
      const g = flatten(v);
      poly.forEach((m, k) => { const n = poly[(k + 1) % poly.length]!; const dist = (turn * ((n[0] - m[0]) * (g[1] - m[1]) - (n[1] - m[1]) * (g[0] - m[0]))) / Math.hypot(n[0] - m[0], n[1] - m[1]); if (dist < edge) { edge = dist; edgeAt = [v[0], v[1], z(i, skin)(v[0], v[1])]; } });
    }
    const azimuth = (((r.north + deg(Math.atan2(down[0], -down[1]))) % 360) + 360) % 360;
    return { field: f, slope: i, modules, cells, bodies, outlines, edge, edgeAt, count: cells.length, area: (cells.length * f.size[0] * f.size[1]) / 1e6, tilt: racked ? f.tilt : slopes[i]!.pitch, azimuth };
  });

  let top = eaves;
  for (const p of parts) if (p.shape.type === 'convex') for (const v of p.shape.points) top = Math.max(top, v[2]); else if (p.shape.type === 'box') top = Math.max(top, p.shape.max[2]);
  return {
    roof: r, slopes, parts, walls: shell, fittings, solar, storey, floor, eaves, top, footprint,
    under: (x, y) => { if (x < X0 || x > X1 || y < Y0 || y > Y1) return null; const i = slopeAt(x, y, 0); return i < 0 ? null : z(i, open ? -r.lining : 0)(x, y); },
  };
}

export interface RoofSolid { id: string; group: 'frame' | 'cover' | 'fitting' | 'solar'; kind: RoofPartKind | RoofFitting['kind'] | SolarField['kind']; shape: AnyShape; material: MaterialId; /** Part type that gives the colour. */ object?: string }
/** Everything of the roof as single bodies, for the 3D view and the exports. */
export function roofSolids(d: Design): RoofSolid[] {
  const r = roofOf(d);
  if (!r) return [];
  return [
    ...r.parts.map((p): RoofSolid => ({ id: p.id, group: p.kind === 'cover' || p.kind === 'lining' ? 'cover' : 'frame', kind: p.kind, shape: p.shape, material: p.kind === 'cover' ? (r.roof.type === 'flat' ? 'concrete' : 'tile') : p.kind === 'parapet' ? 'masonry' : p.kind === 'lining' ? 'enamel' : 'timber' })),
    ...r.fittings.map((f): RoofSolid => ({ id: f.item.id, group: 'fitting', kind: f.item.kind, shape: f.shape, material: f.item.kind === 'window' ? 'glass' : f.item.kind === 'chimney' ? 'masonry' : 'plastic' })),
    ...r.solar.flatMap((s) => s.modules.map((shape): RoofSolid => ({ id: s.field.id, group: 'solar', kind: s.field.kind, shape, material: 'glass', object: s.field.kind === 'pv' ? 'pv' : 'solar' }))),
  ];
}

/** Peak power of a PV field in kWp, or aperture area of a collector field in m². Null while the value of a module is not known. */
export const ratingOf = (s: Solar): number | null => (s.field.rated === null ? null : s.field.kind === 'pv' ? (s.count * s.field.rated) / 1000 : s.count * s.field.rated);
/** Latitude that counts while no location is entered. */
export const LATITUDE = 51;
/** Compass direction to which racks face. */
export const facing = (r: Roof, face: SolarField['face']) => (((r.north + [180, 270, 0, 90][face]!) % 360) + 360) % 360;
/** Free distance between tilted rows so that they do not shade each other on the shortest day of the hemisphere, from `hours` before to `hours` after solar noon. Null where the sun is too low for that. */
export function noShade(f: SolarField, r: Roof, site?: Site, hours = 0): number | null {
  const s = site ?? { lat: LATITUDE, lon: 0, utc: 0 };
  const h = ((f.upright ? f.size[0] : f.size[1]) / 1000) * Math.sin(rad(f.tilt));
  const n = winterDay(s.lat);
  let gap = 0;
  for (let t = -hours; t <= hours + 1e-9; t += 0.25) {
    const sun = sunAt(s, n, noonOf(s, n) + t);
    if (sun.height <= 1) return null;
    gap = Math.max(gap, rowGapFor(h, sun, facing(r, f.face)) ?? 0);
  }
  return gap;
}
/** Side of the plan whose direction is closest to the equator. */
export const sunnySide = (r: Roof, site?: Site): SolarField['face'] => { const to = bestByLatitude(site?.lat ?? LATITUDE).azimuth; const off = (k: number) => Math.abs(((facing(r, k as SolarField['face']) - to + 540) % 360) - 180); return ([0, 1, 2, 3] as const).reduce((a, k) => (off(k) < off(a) - 1e-6 ? k : a), 0 as SolarField['face']); };

/** Floor area of a room by the clear height under the slopes, on a 5 cm raster between the walls. Null without slopes over the room. */
export function heightsOf(d: Design, r: HouseRoom): { high: number; middle: number; low: number; floor: number; max: number } | null {
  const b = d.building!;
  const x = roofOf(d);
  if (!x?.roof.open || !b.storeys[x.storey]!.rooms.includes(r)) return null;
  const { ox, oy } = frameOf(b);
  const base = x.floor;
  const e = b.innerWall / 2;
  const out = { high: 0, middle: 0, low: 0, floor: 0, max: 0 };
  const [x0, y0] = [r.x > 0.01 ? r.x + e : r.x, r.y > 0.01 ? r.y + e : r.y];
  const [x1, y1] = [r.x + r.l < b.length - 0.01 ? r.x + r.l - e : r.x + r.l, r.y + r.w < b.width - 0.01 ? r.y + r.w - e : r.y + r.w];
  const [n, m] = [Math.ceil((x1 - x0) / 0.05), Math.ceil((y1 - y0) / 0.05)];
  const cell = ((x1 - x0) / n) * ((y1 - y0) / m);
  for (let i = 0; i < n; i++) for (let j = 0; j < m; j++) {
    const h = (x.under(x0 + ((i + 0.5) * (x1 - x0)) / n - ox, y0 + ((j + 0.5) * (y1 - y0)) / m - oy) ?? base) - base;
    out[h >= 2 ? 'high' : h >= 1 ? 'middle' : 'low'] += cell;
    out.floor += cell; out.max = Math.max(out.max, h);
  }
  return out;
}
/** Whether a box stands in the attic between its floor and the slopes. */
export function inAttic(d: Design, min: readonly number[], max: readonly number[]): boolean {
  const r = roofOf(d);
  if (!r || min[2]! < r.floor - 0.01) return false;
  return [[0, 0], [1, 0], [0, 1], [1, 1]].every(([i, j]) => { const u = r.under(i ? max[0]! : min[0]!, j ? max[1]! : min[1]!); return u !== null && u > max[2]! - 0.01; });
}

// ---- Editing. Every function returns a changed copy, or null if there is nothing to do ----
function edit(d: Design, run: (r: Roof, b: Building) => boolean | void): Design | null {
  if (!d.building?.roof) return null;
  const next = cloneDesign(d);
  return run(next.building!.roof!, next.building!) === false ? null : next;
}
export function setRoof(d: Design, type: RoofType | null): Design | null {
  if (!d.building || (type === null && !d.building.roof)) return null;
  const next = cloneDesign(d);
  if (type === null) delete next.building!.roof; else next.building!.roof = newRoof(type, next.building!.roof);
  return next;
}
export const editRoof = (d: Design, patch: Partial<Roof>) => edit(d, (r) => { Object.assign(r, patch); r.pitch = Math.min(PITCH[r.type][1], Math.max(PITCH[r.type][0], r.pitch)); });
const cm = (v: number) => Math.round(v * 100) / 100 || 0;

export function addFitting(d: Design, kind: RoofFitting['kind'], name: string, x: number, y: number): { design: Design; id: string } | null {
  const id = uid('rf');
  const design = edit(d, (r) => { r.fittings.push({ id, kind, name, x: cm(x), y: cm(y), size: [...FITTING[kind].size], above: FITTING[kind].above }); });
  return design && onRoof(design, x, y) ? { design, id } : null;
}
const onRoof = (d: Design, x: number, y: number) => { const r = roofOf(d)!; const f = frameOf(d.building!); const [p, q] = [r.footprint[0]!, r.footprint[2]!]; return x - f.ox >= p[0] && x - f.ox <= q[0] && y - f.oy >= p[1] && y - f.oy <= q[1]; };
/** A field with as many modules as fit around the place, up to the numbers wanted. */
export function addSolar(d: Design, kind: SolarField['kind'], name: string, x: number, y: number, o: { rows: number; cols: number; upright: boolean }): { design: Design; id: string } | null {
  if (!d.building?.roof || !onRoof(d, x, y)) return null;
  const id = uid('so');
  const flat = d.building.roof.type === 'flat';
  const field: SolarField = { id, kind, name, x: cm(x), y: cm(y), ...o, ...structuredClone(MODULE[kind]), tilt: flat ? (kind === 'pv' ? 15 : 45) : 0, rowGap: 0, face: flat ? sunnySide(d.building.roof, d.building.site) : 0, yield: null };
  if (flat) field.rowGap = cm((noShade(field, d.building.roof, d.building.site) ?? 1) + 0.005);
  const design = edit(d, (r) => { r.solar.push(field); });
  return design && { design, id };
}
export const editFitting = (d: Design, id: string, patch: Partial<RoofFitting>) => edit(d, (r) => { const f = r.fittings.find((x) => x.id === id); if (!f) return false; Object.assign(f, patch); return true; });
export const editSolar = (d: Design, id: string, patch: Partial<SolarField>) => edit(d, (r) => { const f = r.solar.find((x) => x.id === id); if (!f) return false; Object.assign(f, patch); if ((patch.rows ?? patch.cols) !== undefined && !patch.skip) delete f.skip; if (!f.skip?.length) delete f.skip; return true; });
export const onRoofId = (b: Building | undefined, id: string): boolean => !!b?.roof && (b.roof.fittings.some((f) => f.id === id) || b.roof.solar.some((f) => f.id === id));
export function moveOnRoof(d: Design, id: string, x: number, y: number): Design | null {
  if (!d.building?.roof || !onRoof(d, x, y)) return null;
  return editFitting(d, id, { x: cm(x), y: cm(y) }) ?? editSolar(d, id, { x: cm(x), y: cm(y) });
}
export const removeOnRoof = (d: Design, id: string) => (id === 'roof' ? setRoof(d, null) : onRoofId(d.building, id) ? edit(d, (r) => { r.fittings = r.fittings.filter((f) => f.id !== id); r.solar = r.solar.filter((f) => f.id !== id); }) : null);
