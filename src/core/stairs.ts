import { frameOf, roomAt, wallsOf } from './building';
import { cloneDesign } from './edit';
import type { Extra, Hole, Mark } from './extra';
import type { Vec3 } from './geometry';
import type { Building, Design, Stair, StairType } from './model';
import { rangeOf } from './openings';
import { roofOf } from './roof';
import { clip, prism, rect, type AnyShape, type P2 } from './solid';
import type { Pair } from './systems';
import { uid } from './template';

/** Stairs as plain geometry. The checks compare with usual planning limits; they are no approval and no structural calculation. */
export const STAIR: Record<StairType, Pair> = {
  straight: ['Gerade, einläufig', 'Straight, one flight'], straightLanding: ['Gerade mit Zwischenpodest', 'Straight with landing'],
  quarterLanding: ['Zweiläufig, Viertelpodest (L)', 'L-shaped with quarter landing'], halfLanding: ['Zweiläufig, Halbpodest (U)', 'U-shaped with half landing'],
  quarterWinder: ['Viertelgewendelt', 'Quarter-turn with winders'], halfWinder: ['Halbgewendelt', 'Half-turn with winders'], spiral: ['Spindeltreppe', 'Spiral stair'],
};
export const STAIR_TYPES = Object.keys(STAIR) as StairType[];
/** Rise, going, usable width and risers in one flight, m. Usual values in German planning; the standard and the local building code decide. */
export const LIMITS: Record<Stair['use'], { rise: [number, number]; going: [number, number]; width: number }> = {
  home: { rise: [0.14, 0.2], going: [0.23, 0.37], width: 0.8 }, other: { rise: [0.14, 0.19], going: [0.26, 0.37], width: 1 },
};
export const FLIGHT_MAX = 18;
/** Step length 2 × rise + going, m. */
export const PACE: [number, number] = [0.59, 0.65];
export const HEADROOM = 2;
/** Narrow side of a winder tread, m. */
export const NARROW = 0.05;
const NEWEL = 0.15;
const TREAD = 0.045;
const RAIL = 0.9;

export type StairProblem = 'rise' | 'going' | 'width' | 'pace' | 'flight' | 'head' | 'outside' | 'wall' | 'hole' | 'top';
export interface Tread { poly: P2[]; z: number; kind: 'step' | 'landing' | 'wind' }
export interface Stairway {
  stair: Stair; from: number;
  /** Storey it reaches; the number of storeys stands for the attic. */
  to: number;
  height: number; steps: number; rise: number; pace: number;
  /** Plant coordinates, height above the lower floor. */
  treads: Tread[];
  /** Walking line from the first riser to the exit. */
  walk: P2[];
  min: P2; max: P2; hole: Hole | null;
  problems: { code: StairProblem; have: number; need: number }[];
  shapes: AnyShape[]; rails: AnyShape[]; /** Middle of a spiral stair. */ post: AnyShape | null;
}

const add = (a: P2, b: P2, k = 1): P2 => [a[0] + b[0] * k, a[1] + b[1] * k];
const neg = (a: P2): P2 => [-a[0], -a[1]];
const TURN: P2[] = [[1, 0], [0, 1], [-1, 0], [0, -1]];

/** Height from the floor of a storey to what follows above it. */
function above(d: Design, from: number): { to: number; height: number; slab: number } | null {
  const b = d.building!;
  const { levels } = frameOf(b);
  if (from + 1 < b.storeys.length && b.storeys[from + 1]!.rooms.length) { const n = b.storeys[from + 1]!; return { to: from + 1, height: levels[from + 1]! - levels[from]!, slab: n.slab + n.buildUp }; }
  const roof = roofOf(d);
  if (roof && roof.storey === from && !roof.roof.open && roof.roof.type !== 'flat') return { to: b.storeys.length, height: roof.floor - levels[from]!, slab: roof.roof.ceiling };
  return null;
}
export const stepsFor = (height: number, use: Stair['use']): number => { let n = Math.max(3, Math.round(height / 0.18)); while (height / n > LIMITS[use].rise[1] + 1e-9) n++; return n; };

/** Treads around the point where the stair starts, heading along +x with the turn to the side of `hand`. */
function plan(s: Stair, n: number): { treads: Tread[]; walk: P2[]; edge: P2[][] } {
  const treads: Tread[] = [];
  const walk: P2[] = [];
  const edge: P2[][] = [];
  const count = n - 1;
  const w = s.width;
  const a = s.going;
  let no = 0;
  if (s.type === 'spiral') {
    const r0 = Math.max(0.03, s.gap / 2);
    const step = a / (r0 + w / 2);
    const sign = s.hand === 'right' ? 1 : -1;
    const at = (t: number, r: number): P2 => [r * Math.sin(t), -sign * r * Math.cos(t)];
    const outer: P2[] = [];
    for (let i = 0; i < count; i++) {
      const [t0, t1] = [i * step, (i + 1) * step];
      treads.push({ poly: [at(t0, r0), at(t0, r0 + w), at((t0 + t1) / 2, (r0 + w) / Math.cos(step / 2) * 0.999), at(t1, r0 + w), at(t1, r0)], z: ++no, kind: 'wind' });
      walk.push(at(t0, r0 + w / 2)); outer.push(at(t0, r0 + w - 0.03));
      if (i === count - 1) { walk.push(at(t1, r0 + w / 2)); outer.push(at(t1, r0 + w - 0.03)); }
    }
    return { treads, walk, edge: [outer] };
  }
  // P = inner corner of the next tread, d = walking direction, o = away from the side of the turn.
  let d: P2 = [1, 0];
  let o: P2 = s.hand === 'right' ? [0, -1] : [0, 1];
  let P: P2 = [0, 0];
  const line = (q: P2) => walk.push(add(q, o, w / 2));
  const flight = (k: number) => {
    const from = P;
    line(P);
    for (let i = 0; i < k; i++) { const q = add(P, d, a); treads.push({ poly: [P, q, add(q, o, w), add(P, o, w)], z: ++no, kind: 'step' }); P = q; }
    line(P);
    if (k) edge.push([add(from, o, 0.04), add(P, o, 0.04)]);
  };
  const quarter = (wind: boolean) => {
    if (!wind) { treads.push({ poly: [P, add(P, d, w), add(add(P, d, w), o, w), add(P, o, w)], z: ++no, kind: 'landing' }); walk.push(add(add(P, o, w / 2), d, w / 2)); }
    else {
      const local = (u: number, v: number): P2 => add(add(P, o, u), d, v);
      // Three treads of 30° in a square; the newel post keeps the narrow side from running out to nothing.
      for (let i = 0; i < 3; i++) {
        const [t0, t1] = [(i * Math.PI) / 6, ((i + 1) * Math.PI) / 6];
        let poly = rect(0, 0, w, w);
        poly = clip(poly, 1, 1, -NEWEL);
        poly = clip(poly, -Math.sin(t0), Math.cos(t0), 0);
        poly = clip(poly, Math.sin(t1), -Math.cos(t1), 0);
        treads.push({ poly: poly.map(([u, v]) => local(u, v)), z: ++no, kind: 'wind' });
        const m = (t0 + t1) / 2;
        walk.push(local(Math.cos(m) * w / 2, Math.sin(m) * w / 2));
      }
    }
    [d, o] = [neg(o), d];
  };
  const turns = { straight: 0, straightLanding: 1, quarterLanding: 1, halfLanding: 1, quarterWinder: 3, halfWinder: 6 }[s.type];
  const rest = Math.max(0, count - turns);
  const k1 = s.type === 'straight' ? rest : Math.max(0, Math.min(rest, s.first ?? Math.ceil(rest / 2)));
  flight(k1);
  if (s.type === 'straightLanding') { const q = add(P, d, Math.max(w, a * 3)); treads.push({ poly: [P, q, add(q, o, w), add(P, o, w)], z: ++no, kind: 'landing' }); edge.push([add(P, o, 0.04), add(q, o, 0.04)]); P = q; }
  if (s.type === 'quarterLanding') quarter(false);
  if (s.type === 'halfLanding') {
    const far = add(P, o, -(s.gap + w));
    treads.push({ poly: [add(P, o, w), add(add(P, o, w), d, w), add(far, d, w), far], z: ++no, kind: 'landing' });
    walk.push(add(add(P, o, w / 2), d, w / 2), add(add(far, o, w / 2), d, w / 2));
    P = add(P, o, -s.gap);
    [d, o] = [neg(d), neg(o)];
  }
  if (s.type === 'quarterWinder') quarter(true);
  if (s.type === 'halfWinder') { quarter(true); quarter(true); }
  if (s.type !== 'straight') flight(rest - k1);
  return { treads, walk, edge };
}

const cache = new WeakMap<Building, Stairway[]>();
/** All stairs that reach a storey or the attic. */
export function stairsOf(d: Design): Stairway[] {
  const b = d.building;
  if (!b?.stairs?.length) return [];
  let out = cache.get(b);
  if (!out) { out = b.stairs.flatMap((s) => build(d, b, s) ?? []); cache.set(b, out); }
  return out;
}

function build(d: Design, b: Building, s: Stair): Stairway | null {
  const from = b.storeys.findIndex((x) => x.id === s.storey);
  const up = from < 0 ? null : above(d, from);
  if (!up) return null;
  const { ox, oy, levels } = frameOf(b);
  const n = Math.max(3, s.steps ?? stepsFor(up.height, s.use));
  const rise = up.height / n;
  const raw = plan(s, n);
  // Quarter turns, then the middle of the outline to its place.
  const e = TURN[s.turns]!;
  const spin = (p: P2): P2 => [p[0] * e[0] - p[1] * e[1], p[0] * e[1] + p[1] * e[0]];
  const all = raw.treads.flatMap((t) => t.poly.map(spin));
  const lim = (k: 0 | 1, f: typeof Math.min) => f(...all.map((p) => p[k]));
  const mid: P2 = [(lim(0, Math.min) + lim(0, Math.max)) / 2, (lim(1, Math.min) + lim(1, Math.max)) / 2];
  const put = (p: P2): P2 => { const q = spin(p); return [q[0] - mid[0] + s.x - ox, q[1] - mid[1] + s.y - oy]; };
  const treads = raw.treads.map((t) => ({ ...t, poly: t.poly.map(put), z: t.z * rise }));
  const walk = raw.walk.map(put);
  const pts = treads.flatMap((t) => t.poly);
  const min: P2 = [Math.min(...pts.map((p) => p[0])), Math.min(...pts.map((p) => p[1]))];
  const max: P2 = [Math.max(...pts.map((p) => p[0])), Math.max(...pts.map((p) => p[1]))];

  // Where the clear height below the slab is too small the slab has to be open.
  const under = up.height - up.slab;
  const open = treads.filter((t) => t.z + s.headroom > under - 1e-6).flatMap((t) => t.poly);
  const hole: Hole | null = open.length ? { id: s.id, storey: up.to, min: [Math.min(...open.map((p) => p[0])), Math.min(...open.map((p) => p[1]))], max: [Math.max(...open.map((p) => p[0])), Math.max(...open.map((p) => p[1]))] } : null;

  const z0 = levels[from]!;
  const shapes: AnyShape[] = [];
  let post: AnyShape | null = null;
  const body = (t: Tread, low: number, high: number) => { const x = prism(t.poly, z0 + Math.max(0, low), z0 + high); if (x) shapes.push(x); };
  for (const t of treads) body(t, s.build === 'concrete' ? t.z - (t.kind === 'landing' ? 0.18 : rise + 0.14) : t.z - TREAD, t.z);
  if (s.type === 'spiral') { const c = put([0, 0]); post = { type: 'cyl', a: [c[0], c[1], z0], b: [c[0], c[1], z0 + up.height + RAIL], r: Math.max(0.03, s.gap / 2) }; }
  else if (s.build !== 'concrete') {
    // Stringers below both edges of each flight.
    let k = 0;
    while (k < treads.length) {
      if (treads[k]!.kind !== 'step') { k++; continue; }
      let m = k;
      while (m + 1 < treads.length && treads[m + 1]!.kind === 'step') m++;
      const [p, q, q2, p2] = [treads[k]!.poly[0]!, treads[m]!.poly[1]!, treads[m]!.poly[2]!, treads[k]!.poly[3]!];
      const len = Math.hypot(q[0] - p[0], q[1] - p[1]);
      const dir: P2 = [(q[0] - p[0]) / len, (q[1] - p[1]) / len];
      const side: P2 = [(p2[0] - p[0]) / s.width, (p2[1] - p[1]) / s.width];
      const slope = (x: number, y: number) => z0 + treads[k]!.z + (((x - p[0]) * dir[0] + (y - p[1]) * dir[1]) / s.going) * rise;
      for (const v of [[p, q, 0.12], [p2, q2, -0.17]] as const) {
        const [a, c] = [add(v[0], side, v[2]), add(v[1], side, v[2])];
        const x = prism([a, c, add(c, side, 0.05), add(a, side, 0.05)], (x, y) => Math.max(z0, slope(x, y) - rise - 0.2), (x, y) => slope(x, y) - rise - 0.001);
        if (x) shapes.push(x);
      }
      k = m + 1;
    }
  }
  const rails: AnyShape[] = [];
  if (s.rail) for (const g of raw.edge) {
    const line = g.map(put);
    const heightAt = (p: P2) => { let best = treads[0]!; let near = Infinity; for (const t of treads) { const c: P2 = [t.poly.reduce((a, q) => a + q[0], 0) / t.poly.length, t.poly.reduce((a, q) => a + q[1], 0) / t.poly.length]; const r = Math.hypot(c[0] - p[0], c[1] - p[1]); if (r < near) { near = r; best = t; } } return best.z; };
    const pt = (p: P2, z: number): Vec3 => [p[0], p[1], z0 + z];
    for (let i = 1; i < line.length; i++) {
      const [p, q] = [line[i - 1]!, line[i]!];
      const [a, c] = s.type === 'spiral' ? [i * rise, Math.min(i + 1, treads.length) * rise] : [heightAt(p), heightAt(q)];
      rails.push({ type: 'cyl', a: pt(p, a + RAIL), b: pt(q, c + RAIL), r: 0.021 });
      const posts = Math.max(1, Math.round(Math.hypot(q[0] - p[0], q[1] - p[1]) / 0.9));
      for (let k = i > 1 ? 1 : 0; k <= posts; k++) { const f = k / posts; const m: P2 = [p[0] + (q[0] - p[0]) * f, p[1] + (q[1] - p[1]) * f]; const z = a + (c - a) * f; rails.push({ type: 'cyl', a: pt(m, Math.max(0, z - rise / 2)), b: pt(m, z + RAIL), r: 0.012 }); }
    }
  }

  // ---- Checks ----
  const problems: Stairway['problems'] = [];
  const bad = (code: StairProblem, have: number, need: number) => problems.push({ code, have, need });
  const L = LIMITS[s.use];
  const pace = 2 * rise + s.going;
  if (rise > L.rise[1] + 1e-6) bad('rise', rise, L.rise[1]); else if (rise < L.rise[0] - 1e-6) bad('rise', rise, L.rise[0]);
  if (s.going < L.going[0] - 1e-6) bad('going', s.going, L.going[0]); else if (s.going > L.going[1] + 1e-6) bad('going', s.going, L.going[1]);
  if (s.width < L.width - 1e-6) bad('width', s.width, L.width);
  if (pace < PACE[0] - 1e-6) bad('pace', pace, PACE[0]); else if (pace > PACE[1] + 1e-6) bad('pace', pace, PACE[1]);
  let run = 1;
  let longest = 1;
  for (const t of treads) { if (t.kind === 'landing') run = 1; else run++; longest = Math.max(longest, run); }
  if (longest > FLIGHT_MAX) bad('flight', longest, FLIGHT_MAX);
  if (s.headroom < HEADROOM - 1e-6) bad('head', s.headroom, HEADROOM);
  const inside = { x0: -ox, y0: -oy, x1: b.length - ox, y1: b.width - oy };
  const out = Math.max(inside.x0 - min[0], inside.y0 - min[1], max[0] - inside.x1, max[1] - inside.y1);
  if (out > 0.005) bad('outside', out, 0);
  else {
    // A wall that the treads cross, unless they pass through a door below its head.
    const cross = (st: number, list: { box: [P2, P2]; low: number }[]) => {
      let deep = 0;
      for (const w of wallsOf(b, b.storeys[st]!)) if (!w.outer) for (const { box: [lo, hi], low } of list) {
        const [k, m] = w.dir ? [0, 1] as const : [1, 0] as const;
        const [o, q] = w.dir ? [ox, oy] : [oy, ox];
        const c = w.at - o;
        const over = Math.min(hi[k] - (c - b.innerWall / 2), c + b.innerWall / 2 - lo[k]);
        const side = Math.min(hi[m], w.to - q) - Math.max(lo[m], w.from - q);
        if (over < 0.02 || side < 0.02) continue;
        const door = b.storeys[st]!.openings.find((x) => x.kind === 'door' && x.dir === w.dir && Math.abs((x.dir ? x.x : x.y) - w.at) < 0.06 && (x.dir ? x.y : x.x) - x.width / 2 - q <= lo[m] + 0.02 && (x.dir ? x.y : x.x) + x.width / 2 - q >= hi[m] - 0.02);
        if (!(door && low + s.headroom <= rangeOf(door)[1])) deep = Math.max(deep, Math.min(over, side));
      }
      return deep;
    };
    const boxOf = (p: P2[]): [P2, P2] => [[Math.min(...p.map((q) => q[0])), Math.min(...p.map((q) => q[1]))], [Math.max(...p.map((q) => q[0])), Math.max(...p.map((q) => q[1]))]];
    const w1 = cross(from, treads.map((t) => ({ box: boxOf(t.poly), low: t.z })));
    if (w1) bad('wall', w1, 0);
    if (hole && up.to < b.storeys.length) { const w2 = cross(up.to, [{ box: [hole.min, hole.max], low: 9 }]); if (w2) bad('hole', w2, 0); }
  }
  // Under a roof the slopes limit the clear height above the upper treads and the exit.
  const roof = roofOf(d);
  if (roof && (up.to === b.storeys.length || (roof.roof.open && (roof.storey === from || roof.storey === up.to)))) {
    const end = walk[walk.length - 1]!;
    const free = Math.min(...[...treads.map((t) => ({ p: t.poly.reduce<P2>((a, q) => [a[0] + q[0] / t.poly.length, a[1] + q[1] / t.poly.length], [0, 0]), z: t.z })), { p: end, z: up.height }].map(({ p, z }) => (roof.under(p[0], p[1]) ?? Infinity) - z0 - z));
    if (free < s.headroom - 0.005) bad('top', free, s.headroom);
  }
  return { stair: s, from, to: up.to, height: up.height, steps: n, rise, pace, treads, walk, min, max, hole, problems, shapes, rails, post };
}

export const stairHoles = (d: Design): Hole[] => stairsOf(d).flatMap((x) => x.hole ?? []);

/** Entries for plan, 3D, clash test, lists and exports. */
export function stairExtras(d: Design): Extra[] {
  const b = d.building;
  if (!b?.stairs?.length) return [];
  const { ox, oy } = frameOf(b);
  const home = ([x, y]: P2): P2 => [x + ox, y + oy];
  return stairsOf(d).flatMap((x): Extra[] => {
    const s = x.stair;
    const base = { id: s.id, trade: 'stair' as const, name: [s.name, s.name] as Pair };
    const [p, q] = [x.walk[x.walk.length - 2]!, x.walk[x.walk.length - 1]!];
    const len = Math.hypot(q[0] - p[0], q[1] - p[1]) || 1;
    const u: P2 = [(q[0] - p[0]) / len, (q[1] - p[1]) / len];
    const tip = (k: number): P2 => home([q[0] - u[0] * 0.16 + u[1] * k * 0.08, q[1] - u[1] * 0.16 - u[0] * k * 0.08]);
    const marks: Mark[] = [
      ...x.treads.map((t): Mark => ({ t: 'poly', pts: t.poly.map(home), close: true, fill: true })),
      { t: 'poly', pts: x.walk.map(home) }, { t: 'poly', pts: [tip(1), home(q), tip(-1)] }, { t: 'circle', c: home(x.walk[0]!), r: 0.045, fill: true },
      { t: 'text', at: home([(x.min[0] + x.max[0]) / 2, x.max[1] - 0.12]), text: `${x.steps} × ${Math.round(x.rise * 1000)} / ${Math.round(s.going * 1000)}`, size: 0.15 },
    ];
    const out: Extra[] = [{
      ...base, key: s.id, storey: x.from, shapes: x.shapes, material: s.build === 'timber' ? 'timber' : s.build === 'steel' ? 'frame' : 'concrete',
      ifc: ['IFCSTAIR', { straight: '.STRAIGHT_RUN_STAIR.', straightLanding: '.TWO_STRAIGHT_RUN_STAIR.', quarterLanding: '.QUARTER_TURN_STAIR.', halfLanding: '.HALF_TURN_STAIR.', quarterWinder: '.QUARTER_WINDING_STAIR.', halfWinder: '.HALF_WINDING_STAIR.', spiral: '.SPIRAL_STAIR.' }[s.type]],
      clash: 'structure', marks, list: { name: STAIR[s.type], spec: `${x.steps} × ${Math.round(x.rise * 1000)} / ${Math.round(s.going * 1000)} mm, ${Math.round(s.width * 1000)} mm`, qty: 1, unit: 'pcs' },
      props: [['NumberOfRisers', x.steps], ['RiserHeight_mm', Math.round(x.rise * 1000)], ['TreadLength_mm', Math.round(s.going * 1000)], ['Width_mm', Math.round(s.width * 1000)], ['RequiredHeadroom_mm', Math.round(s.headroom * 1000)], ['Basis', 'entered sizes, no structural calculation']],
    }];
    if (x.post) out.push({ ...base, key: `${s.id}|post`, name: [`${s.name}, Spindel`, `${s.name}, post`], storey: x.from, shapes: [x.post], material: 'frame', ifc: ['IFCMEMBER', '.POST.'], clash: 'structure' });
    if (x.rails.length) out.push({ ...base, key: `${s.id}|rail`, name: [`${s.name}, Geländer`, `${s.name}, railing`], storey: x.from, shapes: x.rails, material: 'stainless', ifc: ['IFCRAILING', '.HANDRAIL.'], clash: 'none' });
    // On the storey above the plan shows the opening.
    if (x.hole) out.push({ ...base, key: `${s.id}|hole`, name: [`${s.name}, Deckenöffnung`, `${s.name}, slab opening`], storey: x.to, shapes: [], ifc: ['', ''], clash: 'none', marks: [{ t: 'poly', close: true, dash: true, pts: rect(x.hole.min[0], x.hole.min[1], x.hole.max[0], x.hole.max[1]).map(home) }, { t: 'poly', dash: true, pts: [home(x.hole.min), home(x.hole.max)] }] });
    return out;
  });
}

// ---- Editing ----
const edit = (d: Design, run: (b: Building) => boolean | void): Design | null => { if (!d.building) return null; const next = cloneDesign(d); return run(next.building!) === false ? null : next; };
export const newStair = (type: StairType, storey: string, name: string, x: number, y: number): Stair => ({
  id: uid('sa'), name, type, storey, x, y, turns: 0, hand: 'right', width: type === 'spiral' ? 0.8 : 0.9, going: type === 'spiral' ? 0.24 : 0.27, steps: null, first: null,
  gap: type === 'halfLanding' ? 0.1 : type === 'spiral' ? 0.12 : 0, headroom: HEADROOM, build: type === 'spiral' ? 'steel' : 'timber', use: 'home', rail: true,
});

/** Tries the four directions and both sides and takes the one that fits best near the point. */
export function addStair(d: Design, storey: string, type: StairType, name: string, x: number, y: number): { design: Design; id: string } | null {
  const b = d.building;
  const from = b?.storeys.findIndex((s) => s.id === storey) ?? -1;
  if (!b || from < 0 || !above(d, from) || !roomAt(b.storeys[from]!, x, y)) return null;
  let best: { score: number; s: Stair } | null = null;
  for (const turns of [0, 1, 2, 3] as const) for (const hand of ['right', 'left'] as const) {
    const s = fitted(d, { ...newStair(type, storey, name, x, y), turns, hand });
    const w = s && build(d, b, s);
    if (!w) continue;
    const score = w.problems.reduce((a, p) => a + (p.code === 'outside' ? 100 + p.have * 10 : p.code === 'wall' ? 50 + p.have * 10 : p.code === 'hole' ? 20 + p.have * 10 : 5), 0) + Math.hypot(s.x - x, s.y - y);
    if (!best || score < best.score - 1e-6) best = { score, s };
  }
  if (!best) return null;
  const s = best.s;
  const design = edit(d, (n) => { (n.stairs ??= []).push(s); });
  return design && { design, id: s.id };
}
/** Moves a stair into the room around its middle, as far as it fits. */
function fitted(d: Design, s: Stair): Stair | null {
  const b = d.building!;
  const st = b.storeys.find((x) => x.id === s.storey)!;
  const w = build(d, b, s);
  const r = roomAt(st, s.x, s.y);
  if (!w || !r) return s;
  const [l, h] = [w.max[0] - w.min[0], w.max[1] - w.min[1]];
  const wall = (v: number, end: number) => (v < 0.01 || v > end - 0.01 ? 0 : b.innerWall / 2);
  const hold = (v: number, lo: number, hi: number, len: number) => (hi - lo < len ? (lo + hi) / 2 : Math.max(lo + len / 2, Math.min(hi - len / 2, v)));
  return { ...s, x: round(hold(s.x, r.x + wall(r.x, b.length), r.x + r.l - wall(r.x + r.l, b.length), l)), y: round(hold(s.y, r.y + wall(r.y, b.width), r.y + r.w - wall(r.y + r.w, b.width), h)) };
}
const round = (v: number) => Math.round(v * 1000) / 1000;
export const editStair = (d: Design, id: string, patch: Partial<Stair>) => edit(d, (b) => { const s = b.stairs?.find((x) => x.id === id); if (!s) return false; Object.assign(s, patch); return true; });
export const moveStair = (d: Design, id: string, x: number, y: number) => { const s = d.building?.stairs?.find((q) => q.id === id); const f = s && fitted(d, { ...s, x: round(x), y: round(y) }); return f ? editStair(d, id, { x: f.x, y: f.y }) : null; };
export const removeStair = (d: Design, id: string) => edit(d, (b) => { const n = b.stairs?.length ?? 0; b.stairs = b.stairs?.filter((x) => x.id !== id); if (b.stairs?.length === n || !n) return false; if (!b.stairs!.length) delete b.stairs; return true; });
export const canStair = (d: Design, storey: number): boolean => !!d.building && storey < d.building.storeys.length && !!above(d, storey);
