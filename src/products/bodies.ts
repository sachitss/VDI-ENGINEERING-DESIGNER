import { inflateSync } from 'fflate';
import type { ProductShape, ShapeLevel, ShapePort, Solid, SolidType, RoomKind } from '../core/model';

/**
 * Manufacturer geometry, VDI 3805 record 970. The kit stores one row per building block:
 * 970.01 connections, 970.02 coarse shape, 970.03 fine shape. This module keeps the rows of a
 * whole database compactly and resolves one product at a time into drawable solids.
 */
export type P3 = [number, number, number];
type Row = Record<string, unknown>;
export interface Frame { o: P3; x: P3; y: P3; z: P3 }

const dot = (a: P3, b: P3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cross = (a: P3, b: P3): P3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const add = (a: P3, b: P3, f = 1): P3 => [a[0] + b[0] * f, a[1] + b[1] * f, a[2] + b[2] * f];
const unit = (a: P3): P3 | null => { const l = Math.sqrt(dot(a, a)); return l > 1e-9 ? [a[0] / l, a[1] / l, a[2] / l] : null; };

/** Right-handed frame from an origin, an x axis and an approximate y axis. */
export function frame(o: P3, ax: P3, ay: P3): Frame {
  const x = unit(ax) ?? [1, 0, 0];
  const y = unit(add(ay, x, -dot(ay, x))) ?? unit(cross(Math.abs(x[2]) < 0.9 ? [0, 0, 1] : [0, 1, 0], x))!;
  return { o, x, y, z: cross(x, y) };
}
const turn = (f: Frame, v: P3): P3 => add(add([f.x[0] * v[0], f.x[1] * v[0], f.x[2] * v[0]], f.y, v[1]), f.z, v[2]);
const inside = (outer: Frame, f: Frame): Frame => ({ o: add(outer.o, turn(outer, f.o)), x: turn(outer, f.x), y: turn(outer, f.y), z: turn(outer, f.z) });
const WORLD: Frame = { o: [0, 0, 0], x: [1, 0, 0], y: [0, 1, 0], z: [0, 0, 1] };

// ---- Compact store ----

const TYPES = ['ANSC', 'STRE', 'BOGN', 'KREI', 'WIED', 'RFER', 'QUAD', 'ZYLI', 'KEGL', 'KUGL', 'RURO', 'TOBO', 'VKNT', 'DREI', 'REKA', 'RERU', 'TRAN', 'ROTA'];
const FIRST_SOLID = TYPES.indexOf('QUAD');
const LEVEL: Record<string, number> = { '970.01': 1, '970.02': 2, '970.03': 3 };
const NUMBERS = ['Position_X', 'Position_Y', 'Position_Z', 'XAchse_X', 'XAchse_Y', 'XAchse_Z', 'YAchse_X', 'YAchse_Y', 'YAchse_Z', 'P1', 'P2', 'P3', 'P4', 'P5', 'P6', 'P7', 'P8', 'P9', 'P10', 'Material_Index'];
export const OBJECT_COLUMNS = ['Geometry_ID', 'Satzart', 'VDI_Index', 'Kennung', 'Object_Type', ...NUMBERS, 'Extra', 'Terme'];
export const ENVELOPE_COLUMNS = ['Env_X', 'Env_Y', 'Env_Z', 'Env_XX', 'Env_XY', 'Env_XZ', 'Env_YX', 'Env_YY', 'Env_YZ', 'Env_P1', 'Env_P2', 'Env_P3'];
export const MATERIAL_COLUMNS = ['Geometry_ID', 'Material_Index', 'Farbe_R', 'Farbe_G', 'Farbe_B', 'Spec_R', 'Spec_G', 'Spec_B'];
/** level, type, index, visibility, formula, then NUMBERS. */
const HEAD = 5;
const STRIDE = HEAD + NUMBERS.length;

export interface GeometryStore {
  /** Key is import id and geometry index of the manufacturer, `${import}|${index}`. */
  ids: Map<string, number>;
  importOf: Map<number, number>;
  rows: Map<number, Float64Array>;
  /** Rows of a main catalogue: block, first number and count of a geometry, and the blocks (deflate). */
  packed?: { at: Map<number, [number, number, number]>; blocks: Uint8Array[] };
  /** Fields 25 ff. of a block: other blocks it repeats or is trimmed by. Key `${geometry}|${row}`. */
  links: Map<string, number[]>;
  /** Blocks of a type unknown here; key `${geometry}|${level}`. */
  unknown: Map<string, Record<string, number>>;
  envelopes: Map<number, Float64Array>;
  colours: Map<number, Record<number, number>>;
  rooms: Map<number, NonNullable<ProductShape['rooms']>>;
}

const open = new WeakMap<GeometryStore, Map<number, Float64Array>>();
/** Rows of a geometry. The blocks used last stay unpacked, because neighbours usually follow. */
function rowsOf(s: GeometryStore, g: number): Float64Array | undefined {
  const at = s.packed?.at.get(g);
  if (!at) return s.rows.get(g);
  let m = open.get(s);
  if (!m) open.set(s, m = new Map());
  let b = m.get(at[0]);
  if (!b) {
    if (m.size > 3) m.delete(m.keys().next().value!);
    m.set(at[0], b = new Float64Array(inflateSync(s.packed!.blocks[at[0]]!).slice().buffer));
  }
  return b.subarray(at[1], at[1] + at[2]);
}

const ROOM: Record<string, RoomKind> = { '970.11': 'product', '970.12': 'service', '970.13': 'delivery', '970.14': 'assembly' };

/** Sums such as "1140+430-200". Everything else, above all formulas with letters, is not a number. */
export function sum(text: string): number | null {
  const s = text.trim();
  if (!/^[+-]?\d+(\.\d+)?([+-]\d+(\.\d+)?)*$/.test(s)) return null;
  return s.match(/[+-]?\d+(\.\d+)?/g)!.reduce((a, x) => a + Number(x), 0);
}

/** Clear space from the raw record, which the kit keeps as text: type QUAD, corner, two axes, three edge lengths. Null if it is another shape or a formula. */
export function roomOf(record: string): { min: P3; max: P3 } | null {
  const f = record.split(';');
  if (f[3] !== 'QUAD') return null;
  const n = f.slice(4, 16).map(sum);
  if (n.length < 12 || n.some((v) => v === null) || n.slice(9).every((v) => Math.abs(v!) < 1.001)) return null;
  return boxOf(new Float64Array(n as number[]));
}

export class StoreBuilder {
  private lists = new Map<number, number[]>();
  readonly store: GeometryStore = { ids: new Map(), importOf: new Map(), rows: new Map(), links: new Map(), unknown: new Map(), envelopes: new Map(), colours: new Map(), rooms: new Map() };

  addObject(r: Row): void {
    const g = r.Geometry_ID as number;
    const kind = ROOM[String(r.Satzart)];
    if (kind) {
      const box = roomOf(String(r.Extra ?? ''));
      if (box) this.store.rooms.set(g, [...(this.store.rooms.get(g) ?? []), { kind, ...box }]);
      return;
    }
    const level = LEVEL[String(r.Satzart)];
    if (!level) return;
    const name = String(r.Object_Type ?? '').toUpperCase();
    const type = TYPES.indexOf(name);
    const k = String(r.Kennung ?? 'G').toUpperCase();
    if (type < 0) {
      if (k === 'H' || k === 'D') return;
      const u = this.store.unknown.get(`${g}|${level}`) ?? {};
      u[name || '?'] = (u[name || '?'] ?? 0) + 1;
      this.store.unknown.set(`${g}|${level}`, u);
      return;
    }
    let l = this.lists.get(g);
    if (!l) this.lists.set(g, l = []);
    const row = ((this.store.rows.get(g)?.length ?? 0) + l.length) / STRIDE;
    const extra = String(r.Extra ?? '');
    let show = k === 'H' ? 1 : k === 'D' ? 2 : 0;
    if (type === 0) show = extra.startsWith('E|') ? 1 : extra.startsWith('A|') ? 2 : 0;
    else if (extra) {
      // Kit versions before 1.19.10 keep the whole record of a repetition instead of its links.
      const ids = (extra.startsWith('970.') ? extra.split(';').slice(24) : extra.split(/[;,\s]+/)).map((x) => x.trim()).filter((x) => /^\d+$/.test(x)).map(Number).filter((x) => x > 0);
      if (ids.length) this.store.links.set(`${g}|${row}`, ids);
    }
    l.push(level, type, Number(r.VDI_Index ?? 0), show, r.Terme ? 1 : 0);
    for (const c of NUMBERS) { const v = r[c]; l.push(v === null || v === undefined ? NaN : Number(v)); }
  }

  /** Moves finished lists into typed arrays; called between chunks to keep memory low. */
  pack(): void {
    for (const [g, l] of this.lists) {
      const old = this.store.rows.get(g);
      if (old) { const both = new Float64Array(old.length + l.length); both.set(old); both.set(l, old.length); this.store.rows.set(g, both); } else this.store.rows.set(g, new Float64Array(l));
    }
    this.lists.clear();
  }

  addGeometry(g: Row): void {
    const id = g.Geometry_ID as number;
    this.store.ids.set(`${g.Import_ID}|${g.VDI_Index}`, id);
    this.store.importOf.set(id, g.Import_ID as number);
    // An envelope of 0 or 1 mm is a placeholder of the manufacturer.
    if (g.Env_Form === 'QUAD' && [g.Env_P1, g.Env_P2, g.Env_P3].some((v) => Math.abs(Number(v ?? 0)) > 1.001)) this.store.envelopes.set(id, new Float64Array(ENVELOPE_COLUMNS.map((c) => Number(g[c] ?? 0))));
  }

  addMaterial(m: Row): void {
    const [surface, diffuse] = [[m.Farbe_R, m.Farbe_G, m.Farbe_B], [m.Spec_R, m.Spec_G, m.Spec_B]].map((c) => c.map((v) => Math.min(1, Math.max(0, Number(v ?? 0))))) as [number[], number[]];
    const spread = (c: number[]) => Math.max(...c) - Math.min(...c);
    // Some manufacturers put the colour into the ambient part only and leave the diffuse part black or grey.
    const c = Math.max(...diffuse) < 0.02 || (spread(diffuse) < 0.05 && spread(surface) > 0.1) ? surface : diffuse;
    const rgb = c.reduce((a, v) => a * 256 + Math.round(v * 255), 0);
    const id = m.Geometry_ID as number;
    const l = this.store.colours.get(id) ?? {};
    l[m.Material_Index as number] = rgb;
    this.store.colours.set(id, l);
  }
}

// ---- Resolving one product ----

interface Block { type: string; index: number; aux: boolean; formula: boolean; f: Frame; n: number[]; links: number[]; colour?: number }

const count = (o: Record<string, number>, k: string, n = 1) => { o[k] = (o[k] ?? 0) + n; };

function blocks(s: GeometryStore, g: number, level: number): Block[] {
  const r = rowsOf(s, g);
  if (!r) return [];
  const out: Block[] = [];
  for (let i = 0; i < r.length; i += STRIDE) {
    if (r[i] !== level) continue;
    const n = [...r.subarray(i + HEAD, i + STRIDE)];
    const v = (k: number) => (Number.isNaN(n[k]!) ? 0 : n[k]!);
    out.push({
      type: TYPES[r[i + 1]!]!, index: r[i + 2]!, aux: r[i + 3]! > 0, formula: r[i + 4] === 1,
      f: frame([v(0), v(1), v(2)], [v(3), v(4), v(5)], [v(6), v(7), v(8)]), n: n.slice(9, 19), links: s.links.get(`${g}|${i / STRIDE}`) ?? [],
      ...(Number.isNaN(n[19]!) ? {} : { colour: s.colours.get(g)?.[n[19]!] }),
    });
  }
  return out;
}

/** Sizes of the drawn connections, record 970.01. */
export function portSizes(s: GeometryStore, key: string): number[] {
  const r = rowsOf(s, s.ids.get(key) ?? -1);
  const out: number[] = [];
  for (let i = 0; r && i < r.length; i += STRIDE) if (r[i] === 1 && r[i + 1] === 0) out.push(r[i + HEAD + NUMBERS.indexOf('P2')]!);
  return out;
}

const STEP = Math.PI / 9;

/** Follows a chain of contour elements into one closed polygon in the plane of the block; null if a link is missing. */
export function contour(all: Map<number, Pick<Block, 'type' | 'f' | 'n' | 'formula'>>, start: number): { points: number[]; closed: boolean } | null {
  const parts: [number, number][][] = [];
  const seen = new Set<number>();
  let closed = false;
  for (let i = start; ;) {
    const e = all.get(i);
    if (!e || e.formula || seen.has(i)) { if (e && seen.has(i) && i === start) { closed = true; break; } return null; }
    seen.add(i);
    const n = e.n.map((x) => (Number.isNaN(x) ? 0 : x));
    const at = (x: number, y: number): [number, number] => [e.f.o[0] + x * e.f.x[0] + y * e.f.y[0], e.f.o[1] + x * e.f.x[1] + y * e.f.y[1]];
    if (e.type === 'KREI') {
      parts.push(Array.from({ length: 24 }, (_, k) => at(n[2]! + n[1]! * Math.cos((k * Math.PI) / 12), n[3]! + n[1]! * Math.sin((k * Math.PI) / 12))));
      closed = true;
    } else if (e.type === 'STRE') parts.push([at(n[1]!, n[2]!), at(n[3]!, n[4]!)]);
    else if (e.type === 'BOGN') {
      const [sx, sy, ex, ey] = [n[1]!, n[2]!, n[3]!, n[4]!];
      const cw = n[5]! < 0;
      let r = Math.abs(n[5]!);
      let [cx, cy] = [e.n[6]!, e.n[7]!];
      const off = Math.abs(Math.hypot(sx - cx, sy - cy) - r);
      if (!(off <= Math.max(0.05, r * 0.02))) {
        // Centre not stated or not matching the radius: the shorter arc through both points.
        const c = Math.hypot(ex - sx, ey - sy);
        r = Math.max(r, c / 2);
        const h = Math.sqrt(Math.max(0, r * r - (c * c) / 4)) * (cw ? -1 : 1);
        cx = (sx + ex) / 2 - (c ? ((ey - sy) / c) * h : 0);
        cy = (sy + ey) / 2 + (c ? ((ex - sx) / c) * h : 0);
      }
      const from = Math.atan2(sy - cy, sx - cx);
      let sweep = Math.atan2(ey - cy, ex - cx) - from;
      while (sweep <= 1e-9) sweep += 2 * Math.PI;
      while (sweep > 2 * Math.PI + 1e-9) sweep -= 2 * Math.PI;
      if (cw) sweep -= 2 * Math.PI;
      if (Math.hypot(sx - ex, sy - ey) < 1e-6) sweep = 2 * Math.PI;
      const steps = Math.max(1, Math.ceil(Math.abs(sweep) / STEP));
      const pts = Array.from({ length: steps + 1 }, (_, k) => at(cx + r * Math.cos(from + (sweep * k) / steps), cy + r * Math.sin(from + (sweep * k) / steps)));
      pts[0] = at(sx, sy); pts[steps] = at(ex, ey);
      parts.push(pts);
    } else return null;
    const next = n[0]!;
    if (!next || next === start) { closed ||= next === start; break; }
    i = next;
  }
  // Elements may be drawn against the direction of the chain.
  const gap = (a: [number, number], b: [number, number]) => Math.hypot(a[0] - b[0], a[1] - b[1]);
  const end = <T,>(l: T[]) => l[l.length - 1]!;
  if (parts.length > 1) {
    const [p, q] = [parts[0]!, parts[1]!];
    if (Math.min(gap(p[0]!, q[0]!), gap(p[0]!, end(q))) < Math.min(gap(end(p), q[0]!), gap(end(p), end(q))) - 1e-6) p.reverse();
    for (let i = 1; i < parts.length; i++) { const at = end(parts[i - 1]!); const l = parts[i]!; if (gap(at, end(l)) < gap(at, l[0]!) - 1e-6) l.reverse(); }
  }
  const pts: [number, number][] = [];
  for (const l of parts) for (const p of l) if (!pts.length || gap(end(pts), p) > 1e-4) pts.push(p);
  if (pts.length > 2 && gap(pts[0]!, end(pts)) < 1e-4) { pts.pop(); closed = true; }
  return { points: pts.flat().map(round), closed };
}

const round = (x: number) => Math.round(x * 1e3) / 1e3;
const round5 = (x: number) => Math.round(x * 1e5) / 1e5;
/** Number of parameters without which a block cannot be drawn. */
const REQUIRED: Record<SolidType, number[]> = {
  QUAD: [0, 1, 2], ZYLI: [0, 1], KEGL: [0], KUGL: [0], RURO: [1, 2], TOBO: [0, 1, 2], VKNT: [0, 1], DREI: [0, 1, 2], REKA: [1, 2, 3], RERU: [1, 2, 3, 4], TRAN: [3, 4], ROTA: [7],
};
export const MAX_SOLIDS = 20_000;

function resolve(s: GeometryStore, g: number, level: number, at: Frame, out: ShapeLevel, depth: number): void {
  const list = blocks(s, g, level);
  for (const [k, n] of Object.entries(s.unknown.get(`${g}|${level}`) ?? {})) count(out.omitted, k, n);
  const byIndex = new Map<number, Block>();
  const lines = new Map<number, Block>();
  for (const b of list) (['STRE', 'BOGN', 'KREI'].includes(b.type) ? lines : byIndex).set(b.index, b);
  const repeated = new Set(list.filter((b) => b.type === 'WIED').flatMap((b) => b.links).filter((i) => byIndex.get(i)?.type === 'WIED'));

  const put = (b: Block, f: Frame): void => {
    if (out.solids.length >= MAX_SOLIDS) { count(out.omitted, b.type); return; }
    const t = b.type as SolidType;
    if (b.formula || REQUIRED[t].some((i) => Number.isNaN(b.n[i]!))) { out.formulas++; return; }
    const n = b.n.map((x) => (Number.isNaN(x) ? 0 : x));
    const solid: Solid = { t, o: f.o.map(round) as P3, x: f.x.map(round5) as P3, y: f.y.map(round5) as P3, p: [], ...(b.colour === undefined ? {} : { rgb: b.colour }) };
    if (t === 'TRAN' || t === 'ROTA') {
      const c = contour(lines, n[t === 'TRAN' ? 4 : 7]!);
      if (!c || c.points.length < 4) { out.formulas++; return; }
      if (t === 'TRAN') {
        const d = unit([n[0]!, n[1]!, n[2]!]) ?? [0, 0, 1];
        solid.p = [...d.map(round5), round(n[3]!)];
        solid.loops = [c.points, ...n.slice(5, 8).filter((i) => i > 0).map((i) => contour(lines, i)?.points).filter((x): x is number[] => !!x)];
      } else {
        solid.p = [...n.slice(0, 6).map(round5), round(n[6]! || 360), c.closed ? 1 : 0];
        solid.loops = [c.points];
      }
    } else { solid.p = n.slice(0, 7).map(round); while (solid.p.length > 1 && !solid.p[solid.p.length - 1]) solid.p.pop(); }
    if (b.links.some((i) => { const x = byIndex.get(i); return x?.aux; })) out.untrimmed++;
    out.solids.push(solid);
  };
  const isSolid = (b: Block) => TYPES.indexOf(b.type) >= FIRST_SOLID;
  const refer = (b: Block, f: Frame): void => {
    if (b.formula || Number.isNaN(b.n[3]!)) { out.formulas++; return; }
    const target = s.ids.get(`${s.importOf.get(g)}|${b.n[3]}`);
    if (target === undefined || depth > 4) { count(out.omitted, 'RFER'); return; }
    const has = (l: number) => blocks(s, target, l).some((x) => isSolid(x) || x.type === 'RFER' || x.type === 'WIED');
    resolve(s, target, has(level) ? level : has(2) ? 2 : 3, f, out, depth + 1);
  };
  const repeat = (b: Block, f: Frame, nest: number): void => {
    if (b.formula || Number.isNaN(b.n[0]!) || nest > 6) { out.formulas++; return; }
    const n = b.n.map((x) => (Number.isNaN(x) ? 0 : x));
    const step = frame([n[1]!, n[2]!, n[3]!], [n[4]!, n[5]!, n[6]!], [n[7]!, n[8]!, n[9]!]);
    let cur = f;
    for (let i = 0; i < Math.min(5000, Math.round(n[0]!)); i++) {
      for (const j of b.links) {
        const x = byIndex.get(j);
        if (!x || x === b) continue;
        const fx = inside(cur, x.f);
        if (x.type === 'WIED') repeat(x, fx, nest + 1); else if (x.type === 'RFER') refer(x, fx); else if (isSolid(x)) put(x, fx);
      }
      cur = inside(cur, step);
    }
  };

  for (const b of list) {
    if (b.type === 'RFER') refer(b, inside(at, b.f));
    else if (b.type === 'WIED') { if (!repeated.has(b.index)) repeat(b, inside(at, b.f), 0); }
    else if (isSolid(b) && !b.aux) put(b, inside(at, b.f));
  }
}

function level(s: GeometryStore, g: number, n: number): ShapeLevel | undefined {
  const out: ShapeLevel = { solids: [], omitted: {}, formulas: 0, untrimmed: 0 };
  resolve(s, g, n, WORLD, out, 0);
  return out.solids.length || out.formulas || Object.keys(out.omitted).length ? out : undefined;
}

/** Which levels a geometry offers, without resolving it. */
export function levelsOf(s: GeometryStore, key: string): { coarse: boolean; fine: boolean } {
  const g = s.ids.get(key);
  const out = { coarse: false, fine: false };
  if (g === undefined) return out;
  const r = rowsOf(s, g) ?? new Float64Array();
  for (let i = 0; i < r.length; i += STRIDE) if (r[i + 1]! >= 4) { if (r[i] === 2) out.coarse = true; else if (r[i] === 3) out.fine = true; }
  if (s.unknown.has(`${g}|2`)) out.coarse = true;
  if (s.unknown.has(`${g}|3`)) out.fine = true;
  return out;
}

/** Box parallel to the product axes around the manufacturer's envelope. */
export function boxOf(e: Float64Array): NonNullable<ProductShape['box']> {
  const f = frame([e[0]!, e[1]!, e[2]!], [e[3]!, e[4]!, e[5]!], [e[6]!, e[7]!, e[8]!]);
  const min: P3 = [Infinity, Infinity, Infinity];
  const max: P3 = [-Infinity, -Infinity, -Infinity];
  for (let i = 0; i < 8; i++) {
    const p = add(f.o, turn(f, [i & 1 ? e[9]! : 0, i & 2 ? e[10]! : 0, i & 4 ? e[11]! : 0]));
    for (let k = 0; k < 3; k++) { min[k] = Math.min(min[k]!, round(p[k]!)); max[k] = Math.max(max[k]!, round(p[k]!)); }
  }
  return { min, max };
}

/** Two opposite connections on one axis, with the side on which the envelope reaches furthest. */
export function axisOf(ports: ShapePort[], box: ProductShape['box']): ProductShape['axis'] {
  for (let i = 0; i < ports.length; i++) for (let j = i + 1; j < ports.length; j++) {
    let [a, b] = [ports[i]!, ports[j]!];
    const v = add(b.o, a.o, -1);
    const length = Math.sqrt(dot(v, v));
    if (length < 5 || length > 5000) continue;
    let u = unit(v)!;
    if (dot(a.d, u) > -0.999 || dot(b.d, u) < 0.999) continue;
    if (a.flow === 'out' && b.flow === 'in') { [a, b] = [b, a]; u = [-u[0], -u[1], -u[2]]; }
    let side: P3 | undefined;
    if (box) {
      let best = -Infinity;
      for (let k = 0; k < 3; k++) for (const sign of [1, -1] as const) {
        const d: P3 = [0, 0, 0]; d[k] = sign;
        if (Math.abs(dot(d, u)) > 0.01) continue;
        const reach = sign > 0 ? box.max[k]! - a.o[k]! : a.o[k]! - box.min[k]!;
        if (reach > best + 0.5) { best = reach; side = d; }
      }
    }
    side ??= frame([0, 0, 0], u, [0, 0, 1]).y;
    const third = ports.find((p) => p !== a && p !== b && Math.abs(dot(p.d, u)) < 0.1);
    return { a: a.o, b: b.o, side, ...(third ? { branch: unit(add(third.d, u, -dot(third.d, u)))! } : {}) };
  }
  return undefined;
}

/** Everything needed to draw one product; undefined if the database holds no geometry for it. */
export function shapeOf(s: GeometryStore, key: string): ProductShape | undefined {
  const g = s.ids.get(key);
  if (g === undefined) return undefined;
  const ports: ShapePort[] = [];
  const r = rowsOf(s, g);
  if (r) for (let i = 0; i < r.length; i += STRIDE) {
    if (r[i] !== 1 || r[i + 1] !== 0) continue;
    const o = [r[i + HEAD]!, r[i + HEAD + 1]!, r[i + HEAD + 2]!].map(round) as P3;
    const d = unit([r[i + HEAD + 3]!, r[i + HEAD + 4]!, r[i + HEAD + 5]!]);
    if (d && !o.some(Number.isNaN) && !r[i + 4]) ports.push({ o, d: d.map(round5) as P3, flow: r[i + 3] === 1 ? 'in' : r[i + 3] === 2 ? 'out' : '' });
  }
  const e = s.envelopes.get(g);
  const rooms = s.rooms.get(g);
  // Many manufacturers draw the envelope around the service space as well. The product space is then the body itself.
  const body = rooms?.some((x) => x.kind !== 'product') ? rooms.find((x) => x.kind === 'product') : undefined;
  const box = body ? { min: body.min, max: body.max } : e && boxOf(e);
  const [coarse, fine, axis] = [level(s, g, 2), level(s, g, 3), axisOf(ports, box)];
  if (!coarse && !fine && !ports.length) return undefined;
  return { geometry: key.split('|')[1]!, ports, ...(rooms && { rooms }), ...(coarse && { coarse }), ...(fine && { fine }), ...(axis && { axis }), ...(box && { box }) };
}
