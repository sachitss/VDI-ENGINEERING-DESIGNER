import { frameOf, levelsOf, roofLevel, storeyNo } from './building';
import type { Extra } from './extra';
import { bodyOf, ROOF_FRAME } from './fixtures';
import type { Geometry, Vec3 } from './geometry';
import type { Building, Design } from './model';
import { roofOf } from './roof';
import type { ServicePlan } from './services';
import { hullOf, type AnyShape, type P2 } from './solid';

/** What stands on a flat roof: ways of the pipes to the shaft, frames and feet, walkways. */
type Rect = [x0: number, y0: number, x1: number, y1: number];
const cell = (v: number) => Math.round((Math.floor(v * 10 + 1e-6) / 10 + 0.05) * 1000) / 1000;
/** Heights of the two pipes of the heat pumps above the covering, m. They cross on two levels. */
const LOW = 0.2;
const HIGH = 0.36;

/** Things on the roof that pipes go around, building coordinates. */
function hurdlesOf(d: Design, b: Building): Rect[] {
  const f = frameOf(b);
  const roof = roofOf(d);
  const flat = (s: AnyShape): Rect => { const [p, q] = hullOf(s); return [p[0] + f.ox, p[1] + f.oy, q[0] + f.ox, q[1] + f.oy]; };
  return [
    ...(roof?.fittings ?? []).filter((x) => x.item.kind !== 'shaft').map((x) => flat(x.shape)),
    ...(roof?.solar ?? []).flatMap((x) => x.bodies.map(flat)),
    ...(b.fixtures ?? []).filter((x) => storeyNo(b, x.storey) === b.storeys.length).flatMap((x) => { const q = bodyOf(d, x); return q ? [[q.min[0], q.min[1], q.max[0], q.max[1]] as Rect] : []; }),
  ];
}

/** Two places side by side in the shaft that no other riser takes, building coordinates. */
function lanesFor(d: Design, b: Building): [P2, P2] {
  const s = b.shaft ?? { x: b.length / 2, y: b.width / 2 };
  const f = frameOf(b);
  const head = roofOf(d)?.fittings.find((x) => x.item.kind === 'shaft');
  const room = b.storeys[f.plant]!.rooms.find((r) => s.x >= r.x && s.x <= r.x + r.l && s.y >= r.y && s.y <= r.y + r.w);
  let [x0, y0, x1, y1]: Rect = room ? [room.x + 0.15, room.y + 0.15, room.x + room.l - 0.15, room.y + room.w - 0.15] : [s.x - 2, s.y - 2, s.x + 2, s.y + 2];
  if (head) { const [p, q] = hullOf(head.shape); [x0, y0, x1, y1] = [Math.max(x0, p[0] + f.ox + 0.1), Math.max(y0, p[1] + f.oy + 0.1), Math.min(x1, q[0] + f.ox - 0.1), Math.min(y1, q[1] + f.oy - 0.1)]; }
  const taken: Rect[] = [[s.x - 0.05, s.y - 0.05, s.x + 1, s.y + 0.15]];
  for (const x of b.services?.runs ?? []) for (let i = 1; i < x.pts.length; i++) {
    const [p, q] = [x.pts[i - 1]!, x.pts[i]!];
    if (Math.abs(p[2] - q[2]) < 0.6) continue;
    const [w, h] = [x.size[0] / 2000, x.size[1] / 2000];
    taken.push([p[0] - w, p[1] - h, p[0] + w, p[1] + h]);
  }
  for (const x of b.fixtures ?? []) { const q = bodyOf(d, x); if (q && q.storey < b.storeys.length) taken.push([q.min[0], q.min[1], q.max[0], q.max[1]]); }
  const free = (p: P2) => p[0] > x0 && p[0] < x1 && p[1] > y0 && p[1] < y1 && !taken.some((t) => p[0] > t[0] - 0.1 && p[0] < t[2] + 0.1 && p[1] > t[1] - 0.1 && p[1] < t[3] + 0.1);
  const [cx, cy] = [cell(s.x), cell(s.y)];
  for (let n = 2; n < 40; n++) for (let i = -n; i <= n; i++) for (const j of Math.abs(i) === n ? Array.from({ length: 2 * n + 1 }, (_, k) => k - n) : [-n, n]) {
    const [p, q]: [P2, P2] = [[cx + i / 10, cy + j / 10], [cx + i / 10 + 0.2, cy + j / 10]];
    if (free(p) && free(q)) return [p, q];
  }
  return [[cx, cy - 0.4], [cx + 0.2, cy - 0.4]];
}

/** From behind the heat pump along the roof to the shaft and down to the pipe level of the plant room. One list of points per pipe, plant coordinates. */
export function roofWay(d: Design, b: Building, deck: number, out: Vec3, back: Vec3, bottom: number): [Vec3[], Vec3[]] {
  const f = frameOf(b);
  const lanes = lanesFor(d, b).map(([x, y]): P2 => [Math.round((x - f.ox) * 1000) / 1000, Math.round((y - f.oy) * 1000) / 1000]) as [P2, P2];
  const hurdles = hurdlesOf(d, b).map(([p, q, r, s]): Rect => [p - f.ox - 0.15, q - f.oy - 0.15, r - f.ox + 0.15, s - f.oy + 0.15]);
  const hits = (p: P2, q: P2) => hurdles.reduce((m, h) => {
    const [x0, x1] = [Math.max(Math.min(p[0], q[0]), h[0]), Math.min(Math.max(p[0], q[0]), h[2])];
    const [y0, y1] = [Math.max(Math.min(p[1], q[1]), h[1]), Math.min(Math.max(p[1], q[1]), h[3])];
    return x1 >= x0 && y1 >= y0 ? m + 1 + x1 - x0 + y1 - y0 : m;
  }, 0);
  const line = (a: P2, z: P2, m: number, first: 0 | 1): P2[] => (first ? [a, [a[0], m], [z[0], m], z] : [a, [m, a[1]], [m, z[1]], z]);
  let best = { cost: Infinity, first: 0 as 0 | 1, m: 0 };
  const a: P2 = [out[0], out[1]];
  const z = lanes[0];
  for (const first of [0, 1] as const) {
    const [lo, hi] = first ? [-f.oy + 0.4, b.width - f.oy - 0.4] : [-f.ox + 0.4, b.length - f.ox - 0.4];
    for (let m = lo; m <= hi; m += 0.1) {
      const pts = line(a, z, m, first);
      let cost = 0;
      for (let i = 1; i < pts.length; i++) cost += Math.abs(pts[i]![0] - pts[i - 1]![0]) + Math.abs(pts[i]![1] - pts[i - 1]![1]) + 100 * hits(pts[i - 1]!, pts[i]!);
      if (cost < best.cost - 1e-6) best = { cost, first, m: Math.round(m * 1000) / 1000 };
    }
  }
  const { first, m } = best;
  // The pipe that starts further back passes under the other one and takes the nearer place in the shaft.
  const outLow = first ? true : (out[0] - back[0]) * (m - out[0]) <= 0;
  const near = Math.abs(lanes[0][0] - m) <= Math.abs(lanes[1][0] - m) ? 0 : 1;
  const way = (q: Vec3, low: boolean): Vec3[] => {
    const h = deck + (low ? LOW : HIGH);
    const lane = lanes[low ? near : 1 - near]!;
    return [...line([q[0], q[1]], lane, m, first).map((p): Vec3 => [p[0], p[1], h]), [lane[0], lane[1], bottom]];
  };
  return [way(out, outLow), way(back, !outLow)];
}

const box = (min: Vec3, max: Vec3): AnyShape => ({ type: 'box', min, max });
/** Largest distance of the feet under pipes and ducts on the roof, m. */
const FEET = 2;
/** Frames under equipment, feet under pipes and ducts, and the walkways. */
export function roofExtras(d: Design, geo: Geometry, units: Extra[], plan: ServicePlan): Extra[] {
  const b = d.building;
  const roof = roofOf(d);
  if (!b || !roof || roofLevel(b) === null) return [];
  const f = frameOf(b);
  const top = b.storeys.length;
  const deck = levelsOf(b)[top]!;
  const cos = Math.cos((roof.roof.pitch * Math.PI) / 180);
  /** Covering at a place, plant coordinates. */
  const ground = (x: number, y: number) => (roof.under(x, y) ?? deck - (roof.roof.rafter.h + roof.roof.cover) / cos) + (roof.roof.rafter.h + roof.roof.cover) / cos;
  const out: Extra[] = [];
  const rect = (x0: number, y0: number, x1: number, y1: number): P2[] => [[x0 + f.ox, y0 + f.oy], [x1 + f.ox, y0 + f.oy], [x1 + f.ox, y1 + f.oy], [x0 + f.ox, y1 + f.oy]];
  const T = 0.1;
  const covers = roof.parts.filter((x) => x.kind === 'cover').map((x) => x.id);
  // ---- Frames: two beams along the longer side on legs ----
  const bodies: { id: string; min: Vec3; max: Vec3 }[] = [];
  const gen = b.outdoor?.roof && geo.bodies.find((x) => x.comp === 'gen')?.shape;
  if (gen) { const [min, max] = hullOf(gen); bodies.push({ id: 'gen', min, max }); }
  for (const x of units) if (x.tag === 'unit' && x.storey === top) { const [min, max] = hullOf(x.shapes[0]!); bodies.push({ id: x.id, min, max }); }
  for (const x of b.fixtures ?? []) if (x.kind === 'airUnit' || x.kind === 'acOutdoor') { const q = bodyOf(d, x); if (q?.storey === top) bodies.push({ id: x.id, min: [q.min[0] - f.ox, q.min[1] - f.oy, q.min[2]], max: [q.max[0] - f.ox, q.max[1] - f.oy, q.max[2]] }); }
  for (const x of bodies) {
    const k = x.max[0] - x.min[0] >= x.max[1] - x.min[1] ? 0 : 1;
    const [len, deep] = [x.max[k]! - x.min[k]!, x.max[1 - k]! - x.min[1 - k]!];
    const n = Math.max(2, Math.ceil(len / 2) + 1);
    const shapes: AnyShape[] = [];
    const at = (u: number, v: number, z: number): Vec3 => (k ? [x.min[0] + v, x.min[1] + u, z] : [x.min[0] + u, x.min[1] + v, z]);
    const z = x.min[2];
    for (const v of [0.08, deep - 0.08 - T]) {
      shapes.push(box(at(0, v, z - T), at(len, v + T, z)));
      for (let i = 0; i < n; i++) { const u = ((len - T) * i) / (n - 1); const p = at(u, v, 0); shapes.push(box([p[0], p[1], ground(p[0] + T / 2, p[1] + T / 2) + 0.005], [p[0] + T, p[1] + T, z - T])); }
    }
    out.push({
      id: `frame:${x.id}`, key: `frame:${x.id}`, trade: 'hanger', tag: 'roof-frame', name: ['Stahlrahmen auf dem Dach', 'Steel frame on the roof'], storey: top, shapes, material: 'galvanised', clash: 'hanger', near: [x.id, ...covers], ifc: ['IFCMEMBER', '.MEMBER.'],
      list: { spec: `${Math.round(len * 100) / 100} × ${Math.round(deep * 100) / 100} m`, qty: 1, unit: 'pcs' }, props: [['Basis', 'planning value of the program, no structural proof']],
    });
  }
  // ---- Feet under level pipes and ducts ----
  const feet = (id: string, a: Vec3, c: Vec3, w: number, h: number) => {
    const k = Math.abs(a[0] - c[0]) >= Math.abs(a[1] - c[1]) ? 0 : 1;
    const len = Math.abs(a[k]! - c[k]!);
    if (Math.abs(a[2] - c[2]) > 0.05 || len < 0.5) return;
    const n = Math.max(1, Math.ceil(len / FEET));
    for (let i = 0; i < n; i++) {
      const u = Math.min(a[k]!, c[k]!) + (len * (i + 0.5)) / n;
      const p = (du: number, dv: number, z: number): Vec3 => (k ? [a[0] + dv, u + du, z] : [u + du, a[1] + dv, z]);
      const m = p(0, 0, 0);
      if (heads.some(([q, r]) => m[0] > q[0] - 0.1 && m[1] > q[1] - 0.1 && m[0] < r[0] + 0.1 && m[1] < r[1] + 0.1)) continue;
      const base = ground(m[0], m[1]) + 0.005;
      const low = a[2] - h / 2;
      const half = Math.max(0.1, w / 2 + 0.03);
      const shapes = w > 0.3
        ? [box(p(-0.02, -half, low - 0.04), p(0.02, half, low)), ...[-1, 1].map((s) => box(p(-0.02, s * half - 0.02, base), p(0.02, s * half + 0.02, low - 0.04)))]
        : [box(p(-0.05, -half, base), p(0.05, half, Math.max(base + 0.02, low)))];
      const key = `foot:${id}:${out.length}`;
      out.push({ id: key, key, trade: 'hanger', tag: 'roof-foot', name: ['Dachstütze für Leitungen', 'Roof support for runs'], storey: top, shapes, material: 'galvanised', clash: 'hanger', near: [id, ...covers], ifc: ['IFCDISCRETEACCESSORY', '.USERDEFINED.'], list: { spec: w > 0.3 ? 'H' : 'I', qty: 1, unit: 'pcs' } });
    }
  };
  const heads = roof.fittings.filter((x) => x.item.kind === 'shaft').map((x) => hullOf(x.shape));
  const cool: { a: Vec3; b: Vec3; r: number; id: string }[] = [];
  for (const p of plan.pieces) if (p.storey === top) {
    const x = b.services!.runs.find((q) => q.id === p.run)!;
    if (x.sys === 'KMS' || x.sys === 'KMF') { if (Math.abs(p.a[2] - p.b[2]) < 0.02) cool.push({ id: x.id, a: [p.a[0] - f.ox, p.a[1] - f.oy, p.a[2]], b: [p.b[0] - f.ox, p.b[1] - f.oy, p.b[2]], r: x.size[0] / 2000 + (x.insulation ?? 0) / 1000 }); continue; }
    const e = (x.insulation ?? 0) / 500;
    feet(x.id, [p.a[0] - f.ox, p.a[1] - f.oy, p.a[2]], [p.b[0] - f.ox, p.b[1] - f.oy, p.b[2]], x.size[0] / 1000 + e, x.size[1] / 1000 + e);
  }
  // Refrigerant pipes lie side by side on two levels and share frames.
  for (const k of [0, 1] as const) {
    const lines = cool.filter((x) => (Math.abs(x.a[0] - x.b[0]) >= Math.abs(x.a[1] - x.b[1]) ? 0 : 1) === k).map((x) => ({ ...x, v: x.a[1 - k]!, from: Math.min(x.a[k]!, x.b[k]!), to: Math.max(x.a[k]!, x.b[k]!) })).sort((p, q) => p.v - q.v);
    while (lines.length) {
      const set = [lines.shift()!];
      for (let i = 0; i < lines.length; i++) { const q = lines[i]!; if (set.some((p) => Math.abs(p.v - q.v) < 0.18 && Math.min(p.to, q.to) - Math.max(p.from, q.from) > 0)) { set.push(q); lines.splice(i, 1); i = -1; } }
      const [from, to] = [Math.min(...set.map((x) => x.from)), Math.max(...set.map((x) => x.to))];
      if (to - from < 0.8) continue;
      const n = Math.max(1, Math.ceil((to - from) / FEET));
      for (let i = 0; i < n; i++) {
        const spot = from + ((to - from) * (i + 0.5)) / n;
        // A support stands between the pipes that turn off here.
        const turns = (q: number) => cool.some((x) => Math.abs(x.a[k]! - x.b[k]!) < 0.02 && Math.abs(x.a[k]! - q) < x.r + 0.14 && Math.max(x.a[1 - k]!, x.b[1 - k]!) > Math.min(...set.map((p) => p.v)) - 0.15 && Math.min(x.a[1 - k]!, x.b[1 - k]!) < Math.max(...set.map((p) => p.v)) + 0.15);
        const u = [0, 0.12, -0.12, 0.24, -0.24, 0.36, -0.36, 0.5, -0.5, 0.65, -0.65, 0.8, -0.8].map((q) => spot + q).find((q) => !turns(q)) ?? spot;
        const on = set.filter((x) => x.from < u - 0.1 && x.to > u + 0.1);
        if (!on.length) continue;
        const [lo, hi] = [Math.min(...on.map((x) => x.v - x.r)) - 0.03, Math.max(...on.map((x) => x.v + x.r)) + 0.03];
        const p = (v: number, z: number, du: number): Vec3 => (k ? [v, u + du, z] : [u + du, v, z]);
        const m = p((lo + hi) / 2, 0, 0);
        if (heads.some(([q, r]) => m[0] > q[0] - 0.1 && m[1] > q[1] - 0.1 && m[0] < r[0] + 0.1 && m[1] < r[1] + 0.1)) continue;
        const beams = [...new Set(on.map((x) => Math.round(x.a[2] * 100) / 100))].map((z) => z - Math.max(...on.filter((x) => Math.abs(x.a[2] - z) < 0.02).map((x) => x.r)));
        const high = Math.max(...beams);
        const base = ground(m[0], m[1]) + 0.005;
        const shapes = [...[lo - 0.03, hi].map((v) => box(p(v, base, -0.015), p(v + 0.03, high, 0.015))), ...beams.map((z) => box(p(lo - 0.03, z - 0.03, -0.015), p(hi + 0.03, z, 0.015)))];
        const key = `foot:ac:${out.length}`;
        out.push({ id: key, key, trade: 'hanger', tag: 'roof-foot', name: ['Dachstütze für Leitungen', 'Roof support for runs'], storey: top, shapes, material: 'galvanised', clash: 'hanger', near: [...on.map((x) => x.id), ...covers], ifc: ['IFCDISCRETEACCESSORY', '.USERDEFINED.'], list: { spec: `${on.length} × Ø`, qty: 1, unit: 'pcs' } });
      }
    }
  }
  // The two pipes of the heat pumps lie above each other for most of the way and share their supports.
  if (b.outdoor?.roof) {
    const legs = [...geo.routes].flatMap(([id, pts]) => pts.slice(1).flatMap((q, i) => { const p = pts[i]!; return Math.min(p[2], q[2]) > deck - 0.01 && Math.abs(p[2] - q[2]) < 0.02 && p[2] < deck + ROOF_FRAME ? [{ id, p, q, k: Math.abs(p[0] - q[0]) >= Math.abs(p[1] - q[1]) ? 0 : 1 }] : []; }));
    const ids = [...new Set(legs.map((x) => x.id))];
    for (const x of [...legs].sort((m, n) => m.p[2] - n.p[2])) {
      const len = Math.abs(x.p[x.k]! - x.q[x.k]!);
      if (len < 0.5) continue;
      const n = Math.max(1, Math.ceil(len / FEET));
      for (let i = 0; i < n; i++) {
        const u = Math.min(x.p[x.k]!, x.q[x.k]!) + (len * (i + 0.5)) / n;
        const v = x.p[1 - x.k]!;
        const on = legs.filter((q) => q.k === x.k && Math.abs(q.p[1 - q.k]! - v) < 0.08 && u > Math.min(q.p[q.k]!, q.q[q.k]!) && u < Math.max(q.p[q.k]!, q.q[q.k]!));
        if (on.some((q) => q.p[2] < x.p[2] - 0.01)) continue;
        const at = (du: number, dv: number, z: number): Vec3 => (x.k ? [v + dv, u + du, z] : [u + du, v + dv, z]);
        const m = at(0, 0, 0);
        if (heads.some(([q, r]) => m[0] > q[0] - 0.1 && m[1] > q[1] - 0.1 && m[0] < r[0] + 0.1 && m[1] < r[1] + 0.1)) continue;
        const base = ground(m[0], m[1]) + 0.005;
        const r = 0.045;
        const high = Math.max(...on.map((q) => q.p[2])) - r;
        const shapes = [...[-1, 1].map((s) => box(at(-0.02, s * 0.14 - 0.02, base), at(0.02, s * 0.14 + 0.02, high))), ...on.map((q) => box(at(-0.02, -0.14, q.p[2] - r - 0.03), at(0.02, 0.14, q.p[2] - r)))];
        const key = `foot:gen:${out.length}`;
        out.push({ id: key, key, trade: 'hanger', tag: 'roof-foot', name: ['Dachstütze für Leitungen', 'Roof support for runs'], storey: top, shapes, material: 'galvanised', clash: 'hanger', near: [...ids, 'gen', ...covers], ifc: ['IFCDISCRETEACCESSORY', '.USERDEFINED.'], list: { spec: on.length > 1 ? '2 × DN' : '1 × DN', qty: 1, unit: 'pcs' } });
      }
    }
  }
  // ---- Walkways ----
  (roof.roof.walks ?? []).forEach((w, i) => {
    const [x0, y0, x1, y1] = [w.x - f.ox, w.y - f.oy, w.x + w.l - f.ox, w.y + w.w - f.oy];
    const shape: AnyShape = { type: 'convex', points: [[x0, y0], [x1, y0], [x1, y1], [x0, y1]].flatMap(([x, y]) => [[x!, y!, ground(x!, y!) + 0.002], [x!, y!, ground(x!, y!) + 0.03]] as Vec3[]), faces: [[0, 6, 4, 2], [1, 3, 5, 7], [0, 2, 3, 1], [2, 4, 5, 3], [4, 6, 7, 5], [6, 0, 1, 7]] };
    out.push({
      id: `walk:${i}`, key: `walk:${i}`, trade: 'hanger', tag: 'walkway', name: ['Laufweg auf dem Dach', 'Walkway on the roof'], storey: top, shapes: [shape], material: 'galvanised', clash: 'none', ifc: ['IFCCOVERING', '.FLOORING.'],
      marks: [{ t: 'poly', close: true, dash: true, pts: rect(x0, y0, x1, y1) }], list: { spec: `${Math.round(Math.min(w.l, w.w) * 1000)} mm`, qty: Math.max(w.l, w.w), unit: 'm' },
    });
  });
  return out;
}

/** Equipment and modules that stand on a walkway. */
export function blockedWalks(d: Design, geo: Geometry): { walk: number; by: string }[] {
  const b = d.building;
  const walks = b?.roof?.walks ?? [];
  if (!b || !walks.length || roofLevel(b) === null) return [];
  const f = frameOf(b);
  const roof = roofOf(d)!;
  const all: [string, AnyShape][] = [
    ...(b.outdoor?.roof ? geo.bodies.filter((x) => x.comp === 'gen').map((x): [string, AnyShape] => ['gen', x.shape]) : []),
    ...roof.solar.flatMap((x) => x.bodies.map((s): [string, AnyShape] => [x.field.id, s])), ...roof.fittings.map((x): [string, AnyShape] => [x.item.id, x.shape]),
...(b.fixtures ?? []).filter((x) => storeyNo(b, x.storey) === b.storeys.length).flatMap((x): [string, AnyShape][] => { const q = bodyOf(d, x); return q ? [[x.id, box([q.min[0] - f.ox, q.min[1] - f.oy, q.min[2]], [q.max[0] - f.ox, q.max[1] - f.oy, q.max[2]])]] : []; }),
  ];
  const out = new Map<string, { walk: number; by: string }>();
  walks.forEach((w, walk) => { for (const [by, s] of all) { const [p, q] = hullOf(s); if (q[0] + f.ox > w.x + 0.01 && p[0] + f.ox < w.x + w.l - 0.01 && q[1] + f.oy > w.y + 0.01 && p[1] + f.oy < w.y + w.w - 0.01) out.set(`${walk}|${by}`, { walk, by }); } });
  return [...out.values()];
}
