import { frameOf } from './building';
import { cloneDesign } from './edit';
import type { Vec3 } from './geometry';
import type { Design, SolarField } from './model';
import { facing, MODULE, noShade, ratingOf, roofOf, sunnySide, type Roofed, type Solar } from './roof';
import { area2, dot, hullOf, normalOf, sub, type AnyShape, type P2 } from './solid';
import { onPlane, shareOf, sum, type Site, type Sun } from './sun';
import { uid } from './template';

/** Laying of modules and collectors: how many fit on a slope and where, and how much light obstacles take from them. */
export interface LayRule {
  kind: SolarField['kind'];
  /** Long side up the slope, across, or whichever takes more modules. */
  way: 'best' | 'up' | 'across';
  /** At most so many. Null = as many as fit. */
  max: number | null;
  /** Free distance around roof windows, chimneys and vents, m. */
  clear: number;
  /** Takes out modules that lose more than this share of the direct sun to chimneys and vents, 0 to 1. Null = none. */
  loss: number | null;
  /** Takes away the fields of the same kind that lie on the slope. */
  replace: boolean;
  /** Module data. Absent = starting values. */
  like?: Pick<SolarField, 'size' | 'rated' | 'gap' | 'standoff' | 'product' | 'yield'>;
  /** Flat roof: tilt of the racks, 0 = lying. */
  tilt: number;
  /** Hours before and after noon of the shortest day without shade between the rows. */
  hours: number;
}
export const LAY: LayRule = { kind: 'pv', way: 'best', max: null, clear: 0.3, loss: null, replace: false, tilt: 15, hours: 0 };

export interface Laid { slope: number; field: SolarField; count: number; tilt: number; azimuth: number; design: Design }

const rad = (g: number) => (g * Math.PI) / 180;
const mm = (v: number) => Math.round(v * 1000) / 1000 || 0;
const DOWN: P2[] = [[0, 1], [-1, 0], [0, -1], [1, 0]];

/** Whether two convex outlines are closer than `free`, tested along the normals of their sides. */
function near(a: P2[], b: P2[], free: number): boolean {
  for (const poly of [a, b]) {
    const turn = Math.sign(area2(poly)) || 1;
    const other = poly === a ? b : a;
    for (let i = 0; i < poly.length; i++) {
      const [p, q] = [poly[i]!, poly[(i + 1) % poly.length]!];
      const len = Math.hypot(q[0] - p[0], q[1] - p[1]);
      if (len < 1e-9) continue;
      const [nx, ny] = [(turn * (q[1] - p[1])) / len, (-turn * (q[0] - p[0])) / len];
      if (Math.min(...other.map((v) => (v[0] - p[0]) * nx + (v[1] - p[1]) * ny)) >= free - 1e-9) return false;
    }
  }
  return true;
}
const outlineOf = (s: AnyShape): P2[] => { const [a, b] = hullOf(s); return [[a[0], a[1]], [b[0], a[1]], [b[0], b[1]], [a[0], b[1]]]; };

/** Smallest block of the grid with at least `n` places, without the modules that are too many. */
function block(ok: boolean[][], n: number): boolean[][] {
  const [R, C] = [ok.length, ok[0]!.length];
  const s = Array.from({ length: R + 1 }, () => new Array<number>(C + 1).fill(0));
  for (let i = 0; i < R; i++) for (let j = 0; j < C; j++) s[i + 1]![j + 1] = s[i]![j + 1]! + s[i + 1]![j]! - s[i]![j]! + (ok[i]![j] ? 1 : 0);
  let best: { cost: number; a: number; b: number; c: number; d: number } | null = null;
  for (let a = 0; a < R; a++) for (let b = a + 1; b <= R; b++) for (let c = 0; c < C; c++) for (let d = c + 1; d <= C; d++) {
    const k = s[b]![d]! - s[a]![d]! - s[b]![c]! + s[a]![c]!;
    if (k < n) continue;
    // Few empty places first, then a block that is neither one long row nor one tall column, high on the roof.
    const cost = ((b - a) * (d - c) - n) * 10 + Math.max(b - a, (d - c) / 2) + a * 0.01;
    if (!best || cost < best.cost) best = { cost, a, b, c, d };
    break;
  }
  if (!best) return ok;
  const { a, b, c, d } = best;
  const out = ok.map((r, i) => r.map((v, j) => v && i >= a && i < b && j >= c && j < d));
  let over = out.flat().filter(Boolean).length - n;
  for (let i = R - 1; i >= 0 && over > 0; i--) for (let j = C - 1; j >= 0 && over > 0; j--) if (out[i]![j]) { out[i]![j] = false; over--; }
  return out;
}

/** Lays modules on one slope: the grid is shifted until most of them fit. Null when none fits. The result is a new design, the given one stays. */
export function layOut(d: Design, slope: number, rule: LayRule, name: string): Laid | null {
  const b = d.building;
  const r = roofOf(d);
  const s = r?.slopes[slope];
  if (!b || !r || !s || !s.outline.length) return null;
  const f = frameOf(b);
  const like = rule.like ?? { ...MODULE[rule.kind], yield: null };
  const racked = s.pitch <= 10 && rule.tilt > 0;
  const face = r.roof.type === 'flat' ? sunnySide(r.roof, b.site) : 0;
  const down = racked ? DOWN[face]! : s.down;
  const e: P2 = [-down[1], down[0]];
  const cos = racked ? Math.cos(rad(rule.tilt)) : s.cos;
  const wall = r.roof.type === 'flat' && r.roof.parapet > 0 ? Math.min(0.25, b.outerWall) : 0;
  // Edges of the slope with their inward normals. Distances up the slope are longer than in the plan.
  const turn = Math.sign(area2(s.outline)) || 1;
  const flat = (v: P2): P2 => [v[0] * -s.down[1] + v[1] * s.down[0], -(v[0] * s.down[0] + v[1] * s.down[1]) / s.cos];
  const edges = s.outline.map((p, i) => { const [m, n] = [flat(p), flat(s.outline[(i + 1) % s.outline.length]!)]; return { m, n, len: Math.hypot(n[0] - m[0], n[1] - m[1]) }; }).filter((x) => x.len > 1e-9);
  const spin = (Math.sign(area2(s.outline.map(flat))) || turn);
  const keep = r.roof.margin + wall + 0.001;
  const inside = (v: P2) => { const g = flat(v); let min = Infinity; for (const { m, n, len } of edges) min = Math.min(min, (spin * ((n[0] - m[0]) * (g[1] - m[1]) - (n[1] - m[1]) * (g[0] - m[0]))) / len - keep); return min; };
  const taken = r.solar.filter((x) => x.slope === slope && !(rule.replace && x.field.kind === rule.kind));
  const blocks: { poly: P2[]; free: number }[] = [
    ...r.fittings.filter((x) => x.slope === slope).map((x) => ({ poly: outlineOf(x.shape), free: rule.clear })),
    ...taken.flatMap((x) => x.outlines.map((poly) => ({ poly, free: Math.max(like.gap, x.field.gap) / 1000 }))),
  ];
  let best: { score: number; ok: boolean[][]; q0: number; v0: number; up: boolean; gap: number } | null = null;
  const base: P2 = s.outline[0]!;
  const Q = s.outline.map((v) => (v[0] - base[0]) * e[0] + (v[1] - base[1]) * e[1]);
  const V = s.outline.map((v) => (v[0] - base[0]) * down[0] + (v[1] - base[1]) * down[1]);
  const [qa, qb, va, vb] = [Math.min(...Q), Math.max(...Q), Math.min(...V), Math.max(...V)];
  for (const up of rule.way === 'best' ? [true, false] : [rule.way === 'up']) {
    const [ml, mw] = up ? [like.size[0] / 1000, like.size[1] / 1000] : [like.size[1] / 1000, like.size[0] / 1000];
    const probe = { size: like.size, upright: up, tilt: rule.tilt, face } as SolarField;
    const gap = racked ? Math.ceil((noShade(probe, r.roof, b.site, rule.hours) ?? 1) * 100) / 100 : 0;
    const depth = ml * cos;
    const [dq, dv] = [mw + like.gap / 1000, racked ? depth + gap : depth + (like.gap / 1000) * cos];
    const [N, M] = [Math.ceil((qb - qa) / dq) + 1, Math.ceil((vb - va) / dv) + 1];
    if (N * M > 20000) continue;
    const steps = N * M > 1500 ? 6 : 12;
    // Shifts of the grid; the first ones start at the distance to the edge itself.
    const shifts = (step: number, first: number) => [...new Set([first, ...Array.from({ length: steps }, (_, k) => (k * step) / steps)].map((x) => (((x % step) + step) % step) - step))];
    for (const sq of shifts(dq, keep)) for (const sv of shifts(dv, keep * s.cos)) {
      let n = 0; let slack = Infinity;
      const ok = Array.from({ length: M + 1 }, (_, k) => Array.from({ length: N + 1 }, (_, j) => {
        const [q, v] = [qa + sq + j * dq, va + sv + k * dv];
        const P = (x: number, y: number): P2 => [base[0] + e[0] * x + down[0] * y, base[1] + e[1] * x + down[1] * y];
        const poly = [P(q, v), P(q + mw, v), P(q + mw, v + depth), P(q, v + depth)];
        const free = Math.min(...poly.map(inside));
        if (free < 0 || blocks.some((x) => near(poly, x.poly, x.free))) return false;
        n++; slack = Math.min(slack, free);
        return true;
      }));
      if (!n) continue;
      const score = Math.min(n, rule.max ?? Infinity) + Math.min(slack, 0.9) * 0.5;
      if (!best || score > best.score + 1e-9) best = { score, ok, q0: qa + sq, v0: va + sv, up, gap };
    }
  }
  if (!best) return null;
  const [ml, mw] = best.up ? [like.size[0] / 1000, like.size[1] / 1000] : [like.size[1] / 1000, like.size[0] / 1000];
  const [dq, dv] = [mw + like.gap / 1000, racked ? ml * cos + best.gap : (ml + like.gap / 1000) * cos];
  const id = uid('so');
  const place = (ok: boolean[][]): Laid | null => {
    const rows = ok.map((x, i) => (x.some(Boolean) ? i : -1)).filter((i) => i >= 0);
    if (!rows.length) return null;
    const cols = ok[0]!.map((_, j) => (ok.some((x) => x[j]) ? j : -1)).filter((j) => j >= 0);
    const [r0, r1, c0, c1] = [rows[0]!, rows[rows.length - 1]!, cols[0]!, cols[cols.length - 1]!];
    const [q, v] = [best!.q0 + (c0 * dq + c1 * dq + mw) / 2, best!.v0 + (r0 * dv + r1 * dv + ml * cos) / 2];
    const [n, m] = [c1 - c0 + 1, r1 - r0 + 1];
    const skip = Array.from({ length: n * m }, (_, k) => k).filter((k) => !ok[r0 + Math.floor(k / n)]![c0 + (k % n)]);
    const field: SolarField = {
      id, kind: rule.kind, name, x: mm(base[0] + e[0] * q + down[0] * v + f.ox), y: mm(base[1] + e[1] * q + down[1] * v + f.oy), rows: m, cols: n, upright: best!.up,
      size: [...like.size], rated: like.rated, gap: like.gap, standoff: like.standoff, tilt: racked ? rule.tilt : 0, rowGap: racked ? best!.gap : 0, face, yield: like.yield,
      ...(like.product && { product: like.product }), ...(skip.length && { skip }),
    };
    const design = cloneDesign(d);
    const roof = design.building!.roof!;
    if (rule.replace) { const gone = new Set(r.solar.filter((x) => x.slope === slope && x.field.kind === rule.kind).map((x) => x.field.id)); roof.solar = roof.solar.filter((x) => !gone.has(x.id)); }
    roof.solar.push(field);
    return { slope, field, count: n * m - skip.length, tilt: racked ? rule.tilt : s.pitch, azimuth: racked ? facing(r.roof, face) : s.azimuth, design };
  };
  let ok = best.ok;
  if (rule.loss !== null && b.site) {
    const all = place(ok)!;
    const mine = roofOf(all.design)!.solar.find((x) => x.field.id === id)!;
    const dark = new Set(mine.cells.filter((_, k) => shadeOf(all.design, id)[k]! > rule.loss!));
    const [r0, c0] = [ok.findIndex((x) => x.some(Boolean)), Math.min(...ok.map((x) => x.indexOf(true)).filter((j) => j >= 0))];
    ok = ok.map((x, i) => x.map((v, j) => v && !dark.has((i - r0) * all.field.cols + (j - c0))));
    if (!ok.flat().some(Boolean)) return null;
  }
  if (rule.max !== null && ok.flat().filter(Boolean).length > rule.max) ok = block(ok, Math.max(1, Math.round(rule.max)));
  return place(ok);
}

// ---- Shade ----
type Solid = { box: [Vec3, Vec3]; planes: { n: Vec3; d: number }[] };
const solidOf = (s: AnyShape): Solid => {
  const box = hullOf(s);
  if (s.type !== 'convex') return { box, planes: [0, 1, 2].flatMap((k) => [1, -1].map((g) => { const n: Vec3 = [0, 0, 0]; n[k] = g; return { n, d: g > 0 ? box[1][k]! : -box[0][k]! }; })) };
  return { box, planes: s.faces.map((f) => { const n = normalOf(s, f); return { n, d: dot(n, s.points[f[0]!]!) }; }) };
};
/** Whether a ray from p in direction v enters the body. */
function hits(p: Vec3, v: Vec3, s: Solid): boolean {
  let [lo, hi] = [1e-4, Infinity];
  for (const { n, d } of s.planes) {
    const [a, c] = [dot(n, v), d - dot(n, p)];
    if (Math.abs(a) < 1e-12) { if (c < 0) return false; } else if (a > 0) hi = Math.min(hi, c / a); else lo = Math.max(lo, c / a);
    if (lo >= hi) return false;
  }
  return true;
}
const shades = new WeakMap<Roofed, Map<string, number[]>>();
/**
 * Share of the direct sunlight of a year that chimneys, vents and the other rows of racks take from each module, 0 to 1.
 * Buildings, trees and hills around the house are not known and not counted. Without a location there is no result.
 */
export function shadeOf(d: Design, id: string): number[] {
  const r = roofOf(d);
  const x = r?.solar.find((s) => s.field.id === id);
  const site = d.building?.site;
  if (!r || !x || !site) return [];
  let own = shades.get(r);
  if (!own) shades.set(r, (own = new Map()));
  const done = own.get(id);
  if (done) return done;
  const things: Solid[] = r.fittings.filter((f) => f.item.kind !== 'window' && f.slope >= 0).map((f) => solidOf(f.shape));
  const rows = r.roof.type === 'flat' ? r.solar.filter((s) => s.tilt > 5).flatMap((s) => s.modules.map((m) => solidOf(m))) : [];
  const north = rad(r.roof.north);
  const level = (v: Vec3) => { const l = Math.hypot(...v); return v.map((k) => k / l) as Vec3; };
  const out = x.modules.map((m): number => {
    const [n, mid] = [normalOf(m, m.faces.reduce((a, f) => (normalOf(m, f)[2] > normalOf(m, a)[2] ? f : a))), m.points.reduce((a, p) => a.map((k, i) => k + p[i]! / m.points.length) as Vec3, [0, 0, 0] as Vec3)];
    const face = m.faces.reduce((a, f) => (normalOf(m, f)[2] > normalOf(m, a)[2] ? f : a)).map((i) => m.points[i]!);
    const c = face.reduce((a, p) => a.map((k, i) => k + p[i]! / face.length) as Vec3, [0, 0, 0] as Vec3);
    const spots = [c, ...face.map((p) => p.map((k, i) => c[i]! + (k - c[i]!) * 0.85) as Vec3)].map((p) => p.map((k, i) => k + n[i]! * 0.002) as Vec3);
    const reach = Math.max(...face.map((p) => Math.hypot(...sub(p, mid))));
    const close = [...things, ...rows.filter((s) => s.box[1][2] > mid[2] - reach && Math.hypot((s.box[0][0] + s.box[1][0]) / 2 - mid[0], (s.box[0][1] + s.box[1][1]) / 2 - mid[1]) > 0.02 && Math.hypot((s.box[0][0] + s.box[1][0]) / 2 - mid[0], (s.box[0][1] + s.box[1][1]) / 2 - mid[1]) < 12)];
    if (!close.length) return 0;
    const lit = (sun: Sun) => {
      const [h, a] = [rad(sun.height), rad(sun.azimuth) - north];
      // In the plan x runs to the right and y down; the upper edge faces `north`.
      const v = level([Math.sin(a) * Math.cos(h), -Math.cos(a) * Math.cos(h), Math.sin(h)]);
      return spots.filter((p) => !close.some((s) => hits(p, v, s))).length / spots.length;
    };
    const [part, none, all] = [sum(onPlane(site, x.tilt, x.azimuth, lit)), sum(onPlane(site, x.tilt, x.azimuth, () => 0)), sum(onPlane(site, x.tilt, x.azimuth))];
    return all > none ? 1 - (part - none) / (all - none) : 0;
  });
  own.set(id, out);
  return out;
}

export interface Harvest {
  /** Irradiation of the plane, kWh/(m²·a), and as a share of the best plane. */
  sun: number; share: number;
  /** PV with known power: yearly yield in kWh, before and after the shade on the roof. */
  yield: number | null;
  /** Share of the irradiation lost to obstacles on the roof. */
  shade: number;
  monthly: number[];
}
/** Light on a field and what a PV field makes of it. Collectors get no yield: it depends on tank and use. */
export function harvestOf(d: Design, x: Solar, site: Site): Harvest {
  const monthly = onPlane(site, x.tilt, x.azimuth);
  const all = sum(monthly);
  const beam = all - sum(onPlane(site, x.tilt, x.azimuth, () => 0));
  const loss = shadeOf(d, x.field.id);
  const shade = loss.length && all ? (beam * (sum(loss) / loss.length)) / all : 0;
  const kwp = x.field.kind === 'pv' ? ratingOf(x) : null;
  return { sun: all, share: shareOf(site, x.tilt, x.azimuth), yield: kwp === null ? null : kwp * all * (1 - shade) * site.pr, shade, monthly };
}
