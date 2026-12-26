import { frameOf, levelsOf, roomAt, storeyNo, wallsOf } from './building';
import { cloneDesign } from './edit';
import type { Extra, Mark, Trade } from './extra';
import { bodyOf } from './fixtures';
import { fireRules, fireWall } from './fireSafety';
import { TRAYS, trayOf } from './trays';
import type { Geometry, Vec3 } from './geometry';
import type { Building, Design, FixtureKind, Network, P3, RunShape, ServiceRules, ServiceRun } from './model';
import { PIPE_SIZES, sizeByDn } from './pipes';
import type { Sizes } from './sizing';
import type { AnyShape, Convex, P2 } from './solid';
import { system, systemOf, type Pair } from './systems';
import { uid } from './template';

/**
 * Pipes, air ducts, cable trays and busways beside the heating plant, with their hangers, labels and wall passages.
 * A run is what the engineer draws or the automatic planning proposes; everything else here follows from it.
 */

/** Own starting values of this program. No figure is taken from a standard; the specialist sets the ones of the project. */
export const SERVICE_RULES: ServiceRules = {
  pipeSpan: 2, ductSpan: 2.4, traySpan: 1.5, trapeze: 1.6, rodKg: 100, mixed: false,
  headArea: 12, headGap: 4, headWall: 2, mainSpeed: 6, branchSpeed: 3, airPerson: 30, trayGap: 0.2, coolLoad: { office: 70, study: 70, meeting: 120, conference: 130, reception: 80, server: 500, living: 60, dining: 70, bedroom: 50 }, coolShare: 0.85, hangers: true, labels: true, trayType: 'perforated', trayPower: 300, trayData: 200, trayHeight: 60, trayFill: 50,
};
export const serviceRules = (b: Building | undefined): ServiceRules => ({ ...SERVICE_RULES, ...b?.services?.rules, coolLoad: { ...SERVICE_RULES.coolLoad, ...b?.services?.rules?.coolLoad } });

export const RUN_SHAPE: Record<RunShape, Pair> = { pipe: ['Rohr', 'Pipe'], round: ['Runder Luftkanal', 'Round duct'], duct: ['Eckiger Luftkanal', 'Rectangular duct'], tray: ['Kabelrinne', 'Cable tray'], busway: ['Stromschiene', 'Busway'] };
/** Systems that each shape can carry. */
export const RUN_SYSTEMS: Record<RunShape, readonly string[]> = {
  pipe: ['SPR', 'PWC', 'PWH', 'PWHC', 'NPW', 'SW', 'RW', 'LUE', 'KLV', 'KLR', 'KMS', 'KMF', 'GAS', 'DL', 'KON'], round: ['ZUL', 'ABL', 'AUL', 'FOL', 'UML', 'RWA'], duct: ['ZUL', 'ABL', 'AUL', 'FOL', 'UML', 'RWA'], tray: ['ELT', 'IT', 'SV', 'GA', 'BMA'], busway: ['ELT', 'SV'],
};
/** What shares a hanger: pipes with pipes, ducts with ducts, trays with trays, a busway alone. */
export type Family = 'pipe' | 'air' | 'tray' | 'busway';
export const familyOf = (s: RunShape): Family => (s === 'round' || s === 'duct' ? 'air' : s);
/** Refrigerant and condensate pipes of the room AC units. */
export const isAc = (x: Pick<ServiceRun, 'shape' | 'sys'>): boolean => x.shape === 'pipe' && ['KMS', 'KMF', 'KON'].includes(x.sys);
export const tradeOf = (x: Pick<ServiceRun, 'shape' | 'sys'>): Extract<Trade, 'fire' | 'air' | 'water' | 'tray'> => (x.shape === 'tray' || x.shape === 'busway' ? 'tray' : x.shape !== 'pipe' || isAc(x) ? 'air' : x.sys === 'SPR' ? 'fire' : 'water');

const r3 = (v: number) => Math.round(v * 1000) / 1000 || 0;
/** Outer width and height of a run without insulation, m. */
export const spanOf = (x: Pick<ServiceRun, 'shape' | 'size'>): [number, number] => (x.shape === 'pipe' || x.shape === 'round' ? [x.size[0] / 1000, x.size[0] / 1000] : [x.size[0] / 1000, x.size[1] / 1000]);
export const steelSize = (dn: number): [number, number] => { const s = sizeByDn('steel', dn); return [s.od, s.od]; };
/** Smallest steel pipe that keeps the speed. flow in m³/h, speed in m/s. */
export const pipeFor = (flow: number, speed: number): number => (PIPE_SIZES.steel.find((p) => flow / 3600 / (Math.PI * (p.id / 2000) ** 2) <= speed) ?? PIPE_SIZES.steel[PIPE_SIZES.steel.length - 1]!).dn;
/** Mass of the filled run in kg/m, for the hangers. Ducts: sheet of 0.8 mm; trays: assumed cable load of 1.2 kg per cm of width. */
export function massOf(x: Pick<ServiceRun, 'shape' | 'size' | 'dn'>): number {
  if (x.shape === 'pipe') { const od = x.size[0] / 1000; const p = PIPE_SIZES.steel.find((q) => q.dn === x.dn); const id = p ? p.id / 1000 : od * 0.92; return (Math.PI / 4) * ((od ** 2 - id ** 2) * 7850 + id ** 2 * 1000); }
  if (x.shape === 'round') return Math.PI * (x.size[0] / 1000) * 0.0008 * 7850 * 1.2;
  if (x.shape === 'duct') return 2 * ((x.size[0] + x.size[1]) / 1000) * 0.0008 * 7850 * 1.2;
  return x.shape === 'tray' ? 3 + (x.size[0] / 10) * 1.2 : 18;
}
export const lengthOf = (x: Pick<ServiceRun, 'pts'>): number => x.pts.slice(1).reduce((s, q, i) => s + Math.hypot(...q.map((v, k) => v - x.pts[i]![k]!)), 0);
/** Size as it stands in lists and plans. */
export const sizeText = (x: Pick<ServiceRun, 'shape' | 'size' | 'dn'>): string => (x.shape === 'pipe' ? (x.dn ? `DN ${x.dn}` : `Ø ${x.size[0]}`) : x.shape === 'round' ? `Ø ${x.size[0]}` : `${x.size[0]} × ${x.size[1]}`);

// ---- Editing ----
function edit(d: Design, run: (b: Building) => boolean | void): Design | null {
  if (!d.building) return null;
  const next = cloneDesign(d);
  return run(next.building!) === false ? null : next;
}
/** A new tray takes the build that is set for the project. */
export function addRun(d: Design, run: Omit<ServiceRun, 'id'>): { design: Design; id: string } | null {
  const id = uid('sv');
  const pts = tidy(run.pts);
  if (pts.length < 2) return null;
  const design = edit(d, (b) => { if (storeyNo(b, run.storey) < 0) return false; const { trayType } = serviceRules(b); (b.services ??= { runs: [] }).runs.push({ ...run, ...(run.shape === 'tray' && !run.tray && trayType !== 'perforated' && { tray: trayType }), pts, id }); return true; });
  return design && { design, id };
}
export const editRuns = (d: Design, ids: readonly string[], patch: Partial<Omit<ServiceRun, 'id'>>): Design | null => edit(d, (b) => {
  const list = b.services?.runs.filter((x) => ids.includes(x.id)) ?? [];
  for (const x of list) { Object.assign(x, patch); for (const k of Object.keys(patch) as (keyof typeof patch)[]) if (patch[k] === undefined) delete x[k]; }
  return list.length > 0;
});
/** Shifts whole runs, m. */
export const shiftRuns = (d: Design, ids: readonly string[], by: P3): Design | null => edit(d, (b) => {
  const list = b.services?.runs.filter((x) => ids.includes(x.id)) ?? [];
  for (const x of list) x.pts = x.pts.map((p): P3 => [r3(p[0] + by[0]), r3(p[1] + by[1]), r3(p[2] + by[2])]);
  return list.length > 0;
});
export const removeRuns = (d: Design, ids: readonly string[]): Design | null => edit(d, (b) => {
  const n = b.services?.runs.length ?? 0;
  if (b.services) b.services.runs = b.services.runs.filter((x) => !ids.includes(x.id));
  if (b.services && !b.services.runs.length && !b.services.rules) delete b.services;
  return (b.services?.runs.length ?? 0) < n;
});
export const editServiceRules = (d: Design, patch: Partial<ServiceRules>): Design | null => edit(d, (b) => { const s = (b.services ??= { runs: [] }); s.rules = { ...s.rules, ...patch }; });

/** Every run, part and valve of one trade on a storey. Risers that begin there go too. */
export const removeTrade = (d: Design, storey: string, trade: ReturnType<typeof tradeOf>): Design | null => edit(d, (b) => {
  const before = (b.services?.runs.length ?? 0) + (b.fixtures?.length ?? 0);
  if (b.services) b.services.runs = b.services.runs.filter((x) => x.storey !== storey || tradeOf(x) !== trade || isAc(x));
  const own: FixtureKind[] = trade === 'fire' ? ['sprinkler'] : trade === 'air' ? ['airSupply', 'airExtract'] : [];
  if (b.fixtures && own.length) b.fixtures = b.fixtures.filter((x) => x.storey !== storey || !own.includes(x.kind));
  return (b.services?.runs.length ?? 0) + (b.fixtures?.length ?? 0) < before;
});

/** Without repeated points and points on a straight way. */
export function tidy(pts: readonly P3[]): P3[] {
  const out: P3[] = [];
  for (const q of pts) {
    const p: P3 = [r3(q[0]), r3(q[1]), r3(q[2])];
    const [m, n] = [out[out.length - 1], out[out.length - 2]];
    if (m && Math.hypot(...p.map((v, k) => v - m[k]!)) < 0.002) continue;
    if (m && n) { const a = m.map((v, k) => v - n[k]!); const b = p.map((v, k) => v - m[k]!); const l = Math.hypot(...a) * Math.hypot(...b); if (a.reduce((s, v, k) => s + v * b[k]!, 0) > l * 0.99999) out.pop(); }
    out.push(p);
  }
  return out;
}

// ---- Geometry ----
/** Straight piece on one storey. Building coordinates, heights above the floor of the plant room. */
interface Piece { run: string; storey: number; a: Vec3; b: Vec3; /** Start or end of a run lies here. */ from: boolean; to: boolean }
const isUp = (p: Pick<Piece, 'a' | 'b'>) => Math.abs(p.a[2] - p.b[2]) > Math.hypot(p.a[0] - p.b[0], p.a[1] - p.b[1]);

/** Cuts risers at every slab, so that each storey gets its own part. */
function pieces(b: Building, levels: number[], x: ServiceRun, no: number): Piece[] {
  const out: Piece[] = [];
  const cuts = levels.map((z, i) => { const s = b.storeys[i]; return { i, z: s ? z - (i ? s.buildUp + s.slab : 0) : levels[i - 1]! + b.storeys[i - 1]!.height }; });
  const home = (z: number) => { let n = 0; for (const c of cuts) if (z >= c.z - 1e-6) n = c.i; return n; };
  const abs = x.pts.map((p): Vec3 => [p[0], p[1], p[2] + levels[no]!]);
  for (let i = 1; i < abs.length; i++) {
    const [a, c] = [abs[i - 1]!, abs[i]!];
    const [from, to] = [i === 1, i === abs.length - 1];
    if (Math.abs(a[2] - c[2]) < 0.3) { out.push({ run: x.id, storey: home((a[2] + c[2]) / 2), a, b: c, from, to }); continue; }
    const up = c[2] > a[2];
    const inner = cuts.filter((q) => q.i && q.z > Math.min(a[2], c[2]) + 0.01 && q.z < Math.max(a[2], c[2]) - 0.01).sort((p, q) => (up ? p.z - q.z : q.z - p.z));
    let at = a;
    inner.forEach((q, k) => { const t = (q.z - a[2]) / (c[2] - a[2]); const p: Vec3 = [a[0] + (c[0] - a[0]) * t, a[1] + (c[1] - a[1]) * t, q.z]; out.push({ run: x.id, storey: home((at[2] + p[2]) / 2), a: at, b: p, from: from && !k, to: false }); at = p; });
    out.push({ run: x.id, storey: home((at[2] + c[2]) / 2), a: at, b: c, from: from && !inner.length, to });
  }
  return out;
}

const box = (a: readonly number[], b: readonly number[]): AnyShape => ({ type: 'box', min: [Math.min(a[0]!, b[0]!), Math.min(a[1]!, b[1]!), Math.min(a[2]!, b[2]!)], max: [Math.max(a[0]!, b[0]!), Math.max(a[1]!, b[1]!), Math.max(a[2]!, b[2]!)] });
/** Box around a straight piece. Inner ends reach half a width further and close the corner. */
function bodyBox(p: Piece, w: number, h: number): [Vec3, Vec3] {
  const up = isUp(p);
  const k = up ? 2 : Math.abs(p.a[0] - p.b[0]) >= Math.abs(p.a[1] - p.b[1]) ? 0 : 1;
  const s = Math.sign(p.b[k]! - p.a[k]!) || 1;
  const [ea, eb] = [p.from ? 0 : up ? h / 2 : w / 2, p.to ? 0 : up ? h / 2 : w / 2];
  const lo: Vec3 = [0, 0, 0]; const hi: Vec3 = [0, 0, 0];
  for (const i of [0, 1, 2] as const) {
    if (i === k) { const [f, t] = [p.a[i] - s * ea, p.b[i] + s * eb]; lo[i] = Math.min(f, t); hi[i] = Math.max(f, t); continue; }
    const half = i === 2 ? h / 2 : up ? (i ? h : w) / 2 : w / 2;
    lo[i] = Math.min(p.a[i], p.b[i]) - half; hi[i] = Math.max(p.a[i], p.b[i]) + half;
  }
  return [lo, hi];
}

// ---- Hangers ----
export interface Hanger { id: string; storey: number; family: Family | 'mixed'; /** Runs and heating pipes it carries. */ carries: string[]; /** Middle of the strut or clip, building coordinates. */ at: Vec3; dir: 0 | 1; width: number; rods: { x: number; y: number; from: number; to: number }[]; /** Load on one rod, kg. */ kg: number; /** A rod would pass through something. */ blocked: boolean }
interface Bar { id: string; family: Family; dir: 0 | 1; at: number; half: number; low: number; high: number; from: number; to: number; kg: number; single: boolean }

const STRUT = 0.041;
const ROD = 0.005;
interface Block { id: string; lo: Vec3; hi: Vec3 }
/** Distance that hangers keep from everything they do not carry, m. */
const AWAY = 0.022;
function hangersOf(bars: Bar[], obstacles: Block[], top: number, storey: number, name: string, rules: ServiceRules): Hanger[] {
  const out: Hanger[] = [];
  const spanFor = (f: Family) => (f === 'pipe' ? rules.pipeSpan : f === 'air' ? rules.ductSpan : rules.traySpan);
  const left = [...bars].sort((p, q) => p.dir - q.dir || p.at - q.at || p.from - q.from);
  const same = (p: Bar, q: Bar) => p.family === q.family || (rules.mixed && [p.family, q.family].every((f) => f === 'pipe' || f === 'tray'));
  while (left.length) {
    // Parallel runs of one kind at one height share a trapeze as long as it is not too wide.
    const set = [left.shift()!];
    for (let i = 0; i < left.length; i++) {
      const q = left[i]!;
      if (q.dir !== set[0]!.dir || set[0]!.family === 'busway' || !same(set[0]!, q) || Math.abs(q.low - set[0]!.low) > 0.06) continue;
      if (!set.some((p) => Math.min(p.to, q.to) - Math.max(p.from, q.from) > 0.5)) continue;
      const lo = Math.min(...set.map((p) => p.at - p.half), q.at - q.half); const hi = Math.max(...set.map((p) => p.at + p.half), q.at + q.half);
      if (hi - lo + 0.14 > rules.trapeze || !set.some((p) => Math.abs(p.at - q.at) - p.half - q.half < 0.4)) continue;
      set.push(q); left.splice(i, 1);
      // A long run can bring in others that were passed over before.
      i = -1;
    }
    const from = Math.min(...set.map((p) => p.from)); const to = Math.max(...set.map((p) => p.to));
    const span = Math.min(...set.map((p) => spanFor(p.family)));
    const run = to - from;
    if (run < 0.6) continue;
    const n = Math.max(1, Math.ceil(run / span));
    for (let i = 0; i < n; i++) {
      const spot = from + ((i + 0.5) * run) / n;
      const on = set.filter((p) => p.from <= spot + 0.01 && p.to >= spot - 0.01);
      if (!on.length) continue;
      const single = on.length === 1 && on[0]!.single;
      const [lo, hi] = [Math.min(...on.map((p) => p.at - p.half)), Math.max(...on.map((p) => p.at + p.half))];
      const [low, high] = [Math.min(...on.map((p) => p.low)), Math.max(...on.map((p) => p.high))];
      const base = single ? high : low - STRUT;
      const dir = set[0]!.dir;
      const along = (q: Block, u: number, half: number) => u + half > q.lo[dir] - AWAY && u - half < q.hi[dir] + AWAY;
      const across = (q: Block, from: number, to: number) => to > q.lo[1 - dir]! - AWAY && from < q.hi[1 - dir]! + AWAY;
      const near = obstacles.filter((q) => along(q, spot, 0.7) && across(q, lo - 0.4, hi + 0.4) && q.hi[2] > base - AWAY);
      const own = new Set(on.map((p) => p.id));
      const hits = (u: number, v: number) => near.some((q) => !own.has(q.id) && along(q, u, ROD) && across(q, v - ROD, v + ROD) && q.hi[2] > (single ? low - AWAY : base) && q.lo[2] < top - 0.01);
      /** The strut itself meets a run it does not carry. */
      const strut = (u: number, v: number[]) => !single && near.some((q) => !own.has(q.id) && along(q, u, STRUT / 2) && across(q, v[0]! - 0.03, v[1]! + 0.03) && q.hi[2] > base - AWAY && q.lo[2] < base + STRUT + AWAY);
      // A rod that meets something moves along the run first, then the trapeze gets wider.
      let best: { u: number; v: number[] } | null = null;
      for (const wide of single ? [0] : [0.04, 0.09, 0.15, 0.22, 0.3]) {
        for (const step of [0, 0.05, -0.05, 0.1, -0.1, 0.15, -0.15, 0.2, -0.2, 0.3, -0.3, 0.4, -0.4, 0.5, -0.5, 0.6, -0.6, 0.25, -0.25, 0.35, -0.35, 0.45, -0.45, 0.55, -0.55, 0.7, -0.7, 0.8, -0.8]) {
          const u = spot + step;
          if (u < from + 0.05 || u > to - 0.05) continue;
          const v = single ? [on[0]!.at] : [lo - wide, hi + wide];
          if (!v.some((q) => hits(u, q)) && !strut(u, v)) { best = { u, v }; break; }
        }
        if (best) break;
      }
      const { u, v } = best ?? { u: spot, v: single ? [on[0]!.at] : [lo - 0.04, hi + 0.04] };
      const mid = (v[0]! + v[v.length - 1]!) / 2;
      // Later hangers keep away from this one.
      const id = `hang:${name}:${out.length + 1}`;
      const block = (a: number, b: number, c: number, e: number, z0: number, z1: number) => obstacles.push({ id, lo: dir ? [c, a, z0] : [a, c, z0], hi: dir ? [e, b, z1] : [b, e, z1] });
      for (const q of v) block(u - ROD, u + ROD, q - ROD, q + ROD, base, top);
      if (!single) block(u - STRUT / 2, u + STRUT / 2, v[0]! - 0.03, v[1]! + 0.03, base, base + STRUT);
      const kinds = new Set(on.map((p) => p.family));
      out.push({
        id, storey, family: kinds.size > 1 ? 'mixed' : on[0]!.family, carries: [...new Set(on.map((p) => p.id))], dir: set[0]!.dir,
        at: set[0]!.dir ? [mid, u, base] : [u, mid, base], width: single ? 2 * on[0]!.half : v[1]! - v[0]!, blocked: !best,
        rods: v.map((q) => ({ ...(set[0]!.dir ? { x: q, y: u } : { x: u, y: q }), from: base, to: top })), kg: (on.reduce((s, p) => s + p.kg, 0) * run) / n / v.length,
      });
    }
  }
  return out;
}

// ---- The whole plan ----
export interface Seal { id: string; run: string; /** Between two fire compartments. */ fire?: true; storey: number; through: 'wall' | 'floor'; at: Vec3; spec: string }
export interface ServicePlan { hangers: Hanger[]; seals: Seal[]; near: Map<string, Set<string>>; pieces: Piece[] }

/** Half sizes of the damper in a duct at a wall, building coordinates, and the direction of the duct. */
function damper(run: ServiceRun, at: readonly number[]): [Vec3, 0 | 1] {
  const [w, h] = spanOf(run);
  const i = run.pts.findIndex((q, n) => n > 0 && [0, 1].every((k) => at[k]! > Math.min(q[k]!, run.pts[n - 1]![k]!) - 0.03 && at[k]! < Math.max(q[k]!, run.pts[n - 1]![k]!) + 0.03));
  const [p, q] = [run.pts[Math.max(0, i - 1)]!, run.pts[Math.max(1, i)]!];
  const k = Math.abs(p[0] - q[0]) >= Math.abs(p[1] - q[1]) ? 0 : 1;
  const e = 0.02;
  return [k ? [w / 2 + e, 0.15, h / 2 + e] : [0.15, w / 2 + e, h / 2 + e], k];
}

export function planServices(d: Design, net: Network, geo: Geometry, sizes: Sizes): ServicePlan {
  const b = d.building;
  const runs = b?.services?.runs ?? [];
  const near = new Map<string, Set<string>>();
  const none: ServicePlan = { hangers: [], seals: [], near, pieces: [] };
  if (!b || !b.services) return none;
  const f = frameOf(b);
  const rules = serviceRules(b);
  const byId = new Map(runs.map((x) => [x.id, x]));
  const levels = levelsOf(b);
  const all = runs.flatMap((x) => { const n = storeyNo(b, x.storey); return n < 0 ? [] : pieces(b, levels, x, n); });
  const boxes = all.map((p) => bodyBox(p, ...spanOf(byId.get(p.run)!)));
  const touch = (a: string, c: string) => { if (a === c) return; for (const [p, q] of [[a, c], [c, a]] as const) { if (!near.has(p)) near.set(p, new Set()); near.get(p)!.add(q); } };
  const at = (n: number) => all.flatMap((p, i) => (p.storey === n ? [i] : []));
  const fixtures = (b.fixtures ?? []).flatMap((x) => { const q = bodyOf(d, x); return q ? [{ id: x.id, ...q }] : []; });
  const hangers: Hanger[] = [];
  const seals: Seal[] = [];
  const { ox, oy } = f;
  // Systems whose runs are joined to each other. A run of another system that ends inside a run is a clash, not a branch.
  const families = [['SW', 'KON', 'LUE', 'RW'], ['PWC', 'PWH', 'PWHC']];
  const joined = (p: ServiceRun, q: ServiceRun) => p.sys === q.sys || (p.shape === 'tray' && q.shape === 'tray') || families.some((f) => f.includes(p.sys) && f.includes(q.sys));
  // A run that ends at another one is connected to it; the same goes for a part at its end.
  const join = (here: number[], parts: typeof fixtures) => {
    for (const i of here) for (const [end, p] of [[all[i]!.from, all[i]!.a], [all[i]!.to, all[i]!.b]] as const) {
      if (!end) continue;
      for (const j of here) if (all[j]!.run !== all[i]!.run && joined(byId.get(all[i]!.run)!, byId.get(all[j]!.run)!) && boxes[j]![0].every((v, k) => p[k]! > v - 0.06 && p[k]! < boxes[j]![1][k]! + 0.06)) touch(all[i]!.run, all[j]!.run);
      for (const x of parts) if (x.min.every((v, k) => p[k]! > v - 0.15 && p[k]! < x.max[k]! + 0.15)) touch(all[i]!.run, x.id);
    }
  };
  b.storeys.forEach((s, n) => {
    const here = at(n);
    const parts = fixtures.filter((x) => x.storey === n);
    join(here, parts);
    // Passages through walls and slabs.
    const spec = (x: ServiceRun) => sizeText(x);
    for (const w of wallsOf(b, s)) for (const i of here) {
      const p = all[i]!;
      if (isUp(p)) continue;
      const k = w.dir ? 0 : 1;
      const [u0, u1] = [p.a[k]!, p.b[k]!];
      if (Math.min(u0, u1) > w.at - 0.03 || Math.max(u0, u1) < w.at + 0.03) continue;
      const v = p.a[1 - k]!;
      if (v < w.from || v > w.to) continue;
      const m: Vec3 = k ? [v, w.at, p.a[2]] : [w.at, v, p.a[2]];
      seals.push({ id: `seal:${s.id}:${seals.length}`, run: p.run, storey: n, through: 'wall', at: m, spec: spec(byId.get(p.run)!), ...(b.fire && fireWall(roomAt(s, m[0] - (k ? 0 : 0.12), m[1] - (k ? 0.12 : 0)), roomAt(s, m[0] + (k ? 0 : 0.12), m[1] + (k ? 0.12 : 0))) && { fire: true as const }) });
    }
    if (n) for (const i of here) { const p = all[i]!; const cut = f.levels[n]! - s.buildUp - s.slab; if (isUp(p) && Math.min(p.a[2], p.b[2]) < cut + 0.02 && Math.max(p.a[2], p.b[2]) > f.levels[n]! - 0.02) seals.push({ id: `seal:${s.id}:${seals.length}`, run: p.run, storey: n, through: 'floor', at: [p.a[0], p.a[1], f.levels[n]!], spec: spec(byId.get(p.run)!) }); }
    if (!rules.hangers) return;
    // What hangs: level pieces above head height.
    const bars: Bar[] = [];
    const bar = (id: string, family: Family, p: { a: Vec3; b: Vec3 }, w: number, h: number, kg: number, single: boolean) => {
      const dir = Math.abs(p.a[0] - p.b[0]) >= Math.abs(p.a[1] - p.b[1]) ? 0 : 1;
      if (Math.abs(p.a[2] - p.b[2]) > 0.02 || p.a[2] - f.levels[n]! < 1.9 || p.a[2] > f.levels[n]! + s.height || Math.abs(p.a[1 - dir]! - p.b[1 - dir]!) > 0.02) return;
      bars.push({ id, family, dir, at: p.a[1 - dir]!, half: w / 2, low: p.a[2] - h / 2, high: p.a[2] + h / 2, from: Math.min(p.a[dir]!, p.b[dir]!), to: Math.max(p.a[dir]!, p.b[dir]!), kg, single });
    };
    const block: Block[] = here.map((i) => ({ id: all[i]!.run, lo: boxes[i]![0], hi: boxes[i]![1] }));
    for (const i of here) { const x = byId.get(all[i]!.run)!; if (x.hang === false || isUp(all[i]!)) continue; const [w, h] = spanOf(x); bar(x.id, familyOf(x.shape), all[i]!, w, h, massOf(x), x.shape === 'pipe' && x.size[0] < 90); }
    if (n === f.plant) for (const [id, pts] of geo.routes) {
      const size = sizes.pipes.get(id)?.size;
      if (!size || !net.pipes.has(id)) continue;
      const r = size.od / 2000 + 0.002;
      for (let i = 1; i < pts.length; i++) {
        const [a, c] = [pts[i - 1]!, pts[i]!].map((p): Vec3 => [p[0] + ox, p[1] + oy, p[2]]) as [Vec3, Vec3];
        block.push({ id, lo: [Math.min(a[0], c[0]) - r, Math.min(a[1], c[1]) - r, Math.min(a[2], c[2]) - r], hi: [Math.max(a[0], c[0]) + r, Math.max(a[1], c[1]) + r, Math.max(a[2], c[2]) + r] });
        const mass = (Math.PI / 4) * (((size.od / 1000) ** 2 - (size.id / 1000) ** 2) * 7850 + (size.id / 1000) ** 2 * 1000);
        bar(id, 'pipe', { a, b: c }, size.od / 1000, size.od / 1000, mass, true);
      }
    }
    for (const x of seals) if (x.fire && x.storey === n && familyOf(byId.get(x.run)!.shape) === 'air') { const [half] = damper(byId.get(x.run)!, x.at); block.push({ id: x.id, lo: x.at.map((v, k) => v - half[k]!) as Vec3, hi: x.at.map((v, k) => v + half[k]!) as Vec3 }); }
    for (const x of parts) block.push({ id: x.id, lo: x.min, hi: x.max });
    hangers.push(...hangersOf(bars, block, f.levels[n]! + s.height, n, s.id, rules));
  });
  const top = b.storeys.length;
  if (levels[top] !== undefined) {
    const here = at(top);
    join(here, fixtures.filter((x) => x.storey === top));
    const cut = levels[top - 1]! + b.storeys[top - 1]!.height;
    for (const i of here) { const p = all[i]!; if (isUp(p) && Math.min(p.a[2], p.b[2]) < cut + 0.02) seals.push({ id: `seal:roof:${seals.length}`, run: p.run, storey: top, through: 'floor', at: [p.a[0], p.a[1], cut], spec: sizeText(byId.get(p.run)!) }); }
  }
  return { hangers, seals, near, pieces: all };
}

// ---- Model entries ----
const flat = (p: readonly number[]): P2 => [p[0]!, p[1]!];
/** White band with an arrow on both sides that shows the flow. */
function label(a: Vec3, b: Vec3, r: number): { band: AnyShape; arrows: Convex[] } {
  const l = Math.hypot(...b.map((v, k) => v - a[k]!));
  const u = b.map((v, k) => (v - a[k]!) / l) as Vec3;
  const m = a.map((v, k) => (v + b[k]!) / 2) as Vec3;
  const p = (s: number): Vec3 => m.map((v, k) => v + u[k]! * s) as Vec3;
  const up: Vec3 = Math.abs(u[2]) > 0.5 ? [1, 0, 0] : [0, 0, 1];
  const side: Vec3 = [u[1] * up[2] - u[2] * up[1], u[2] * up[0] - u[0] * up[2], u[0] * up[1] - u[1] * up[0]];
  const h = Math.max(0.014, r * 0.85);
  const arrows = [1, -1].map((k): Convex => {
    const pt = (s: number, v: number, w: number): Vec3 => m.map((q, i) => q + u[i]! * s + up[i]! * v + side[i]! * k * w) as Vec3;
    const [n, o] = [r + 0.003, r + 0.008];
    const points = [pt(-0.09, -h, n), pt(-0.09, h, n), pt(0.09, 0, n), pt(-0.09, -h, o), pt(-0.09, h, o), pt(0.09, 0, o)];
    const faces = [[0, 1, 2], [5, 4, 3], [0, 3, 4, 1], [1, 4, 5, 2], [2, 5, 3, 0]];
    return { type: 'convex', points, faces: k > 0 ? faces.map((q) => [...q].reverse()) : faces };
  });
  return { band: { type: 'cyl', a: p(-0.15), b: p(0.15), r: r + 0.004 }, arrows };
}
const HANGER: Record<Hanger['family'], Pair> = { pipe: ['Rohrhalterung', 'Pipe hanger'], air: ['Kanalhalterung', 'Duct hanger'], tray: ['Trassenhalterung', 'Tray hanger'], busway: ['Stromschienenhalterung', 'Busway hanger'], mixed: ['Halterung für Rohre und Kabeltrasse', 'Hanger for pipes and tray'] };
const IFC: Record<RunShape, readonly [string, string]> = { pipe: ['IFCPIPESEGMENT', '.RIGIDSEGMENT.'], round: ['IFCDUCTSEGMENT', '.RIGIDSEGMENT.'], duct: ['IFCDUCTSEGMENT', '.RIGIDSEGMENT.'], tray: ['IFCCABLECARRIERSEGMENT', '.CABLETRAYSEGMENT.'], busway: ['IFCCABLESEGMENT', '.BUSBARSEGMENT.'] };

export function serviceExtras(d: Design, net: Network, geo: Geometry, sizes: Sizes, plan: ServicePlan): Extra[] {
  const b = d.building;
  if (!b?.services) return [];
  const rules = serviceRules(b);
  const { ox, oy, plant } = frameOf(b);
  const home = (p: readonly number[]): Vec3 => [p[0]! - ox, p[1]! - oy, p[2]!];
  const out: Extra[] = [];
  const byRun = new Map<string, Piece[]>();
  for (const p of plan.pieces) byRun.set(p.run, [...(byRun.get(p.run) ?? []), p]);
  for (const x of b.services.runs) {
    const own = byRun.get(x.id) ?? [];
    const [w, h] = spanOf(x);
    const trade = tradeOf(x);
    const sys = system(d.library, x.sys);
    const near = [...(plan.near.get(x.id) ?? [])];
    const name: Pair = [x.name || sys.name[0], x.name || sys.name[1]];
    // One entry per storey, in the order of the way.
    const parts: Piece[][] = [];
    for (const p of own) { const last = parts[parts.length - 1]; if (last && last[0]!.storey === p.storey) last.push(p); else parts.push([p]); }
    parts.forEach((list, no) => {
      const storey = list[0]!.storey;
      const key = no ? `${x.id}|${no}` : x.id;
      const length = list.reduce((s, p) => s + Math.hypot(...p.b.map((v, k) => v - p.a[k]!)), 0);
      const marks: Mark[] = [];
      let long: Piece | null = null;
      for (const p of list) {
        if (isUp(p)) { marks.push(x.shape === 'pipe' || x.shape === 'round' ? { t: 'circle', c: flat(p.a), r: Math.max(0.05, w / 2) } : { t: 'poly', close: true, sys: x.sys, pts: rectOf(bodyBox(p, w, h)) }); continue; }
        if (x.shape === 'pipe') marks.push({ t: 'poly', pts: [flat(p.a), flat(p.b)], sys: x.sys, width: Math.max(0.025, Math.min(0.06, w)) });
        else { const q = bodyBox(p, w, h); marks.push({ t: 'poly', close: true, sys: x.sys, pts: rectOf(q) }, { t: 'poly', pts: [flat(p.a), flat(p.b)], sys: x.sys, dash: true }); }
        if (!long || Math.hypot(p.b[0] - p.a[0], p.b[1] - p.a[1]) > Math.hypot(long.b[0] - long.a[0], long.b[1] - long.a[1])) long = p;
      }
      const run = long ? Math.hypot(long.b[0] - long.a[0], long.b[1] - long.a[1]) : 0;
      if (long && run > 2.4) {
        const [m, u] = [[(long.a[0] + long.b[0]) / 2, (long.a[1] + long.b[1]) / 2] as P2, [(long.b[0] - long.a[0]) / run, (long.b[1] - long.a[1]) / run] as P2];
        const o = w / 2 + 0.16;
        marks.push({ t: 'text', at: Math.abs(u[0]) > 0.5 ? [m[0], m[1] - o] : [m[0] + o + 0.35, m[1]], text: `${sys.code} ${sizeText(x)}`, size: 0.17 });
        if (x.shape !== 'tray' && x.shape !== 'busway') { const e = Math.max(0.07, w * 0.35); const q = (s: number, v: number): P2 => [m[0] + u[0] * s - u[1] * v, m[1] + u[1] * s + u[0] * v]; marks.push({ t: 'poly', pts: [q(-e, -e), q(e, 0), q(-e, e)], sys: x.sys }); }
      }
      const size = sizeText(x);
      const common = {
        id: x.id, trade, name, storey, near, marks, clash: x.shape === 'pipe' ? 'pipe' as const : familyOf(x.shape) === 'air' ? 'duct' as const : 'tray' as const, ifc: x.shape === 'tray' ? ['IFCCABLECARRIERSEGMENT', TRAYS[trayOf(x)].ifc] as const : IFC[x.shape],
        list: { name: [0, 1].map((k) => `${(x.shape === 'tray' ? TRAYS[trayOf(x)].name : RUN_SHAPE[x.shape])[k]}, ${sys.name[k]}`) as unknown as Pair, ...(x.dn && { dn: x.dn }), spec: x.shape === 'pipe' ? (x.dn ? '' : size) : `${size} mm`, qty: length, unit: 'm' as const },
        props: [['System', sys.code], ['Size_mm', x.shape === 'pipe' || x.shape === 'round' ? x.size[0] : `${x.size[0]} x ${x.size[1]}`], ['NominalDiameter', x.dn ?? null], ['Length_m', r3(length)], ['Flow', x.flow ?? null], ['FlowUnit', x.unit ?? null], ['Insulation_mm', x.insulation ?? null]] as Extra['props'],
      };
      if (x.shape === 'pipe' || x.shape === 'round') {
        out.push({ ...common, key, tag: `run-${x.sys}`, shapes: [], line: { pts: [home(list[0]!.a), ...list.map((p) => home(p.b))], r: w / 2, insulated: (x.insulation ?? 0) / 1000, sys: x.sys } });
      } else if (x.shape === 'duct' || x.shape === 'busway') {
        const e = (x.insulation ?? 0) / 500;
        out.push({ ...common, key, tag: `run-${x.sys}`, shapes: list.map((p) => { const [lo, hi] = bodyBox(p, w + e, h + e); return box(home(lo), home(hi)); }), sys: x.sys });
      } else {
        // Tray after its build: bottom and two sides, rungs, wires or a closed box. The cables inside are a picture of the filling, not counted cables.
        const [shapes, fill]: [AnyShape[], AnyShape[]] = [[], []];
        for (const p of list) {
          const [lo, hi] = bodyBox(p, w, h).map(home) as [Vec3, Vec3];
          const t = 0.003;
          const kind = trayOf(x);
          if (kind === 'trunking') { shapes.push(box(lo, hi)); continue; }
          if (isUp(p)) { shapes.push(box(lo, [hi[0], lo[1] + t, hi[2]]), box(lo, [lo[0] + t, hi[1], hi[2]]), box([hi[0] - t, lo[1], lo[2]], hi)); fill.push(box([lo[0] + 0.01, lo[1] + t, lo[2]], [hi[0] - 0.01, lo[1] + h * 0.4, hi[2]])); continue; }
          const k = Math.abs(p.a[0] - p.b[0]) >= Math.abs(p.a[1] - p.b[1]) ? 1 : 0;
          const wall = (v: number): AnyShape => { const [m, n]: [Vec3, Vec3] = [[...lo], [...hi]]; m[k] = v; n[k] = v + t; return box(m, n); };
          const u = (1 - k) as 0 | 1;
          const bar = (from: number, thick: number, z: number): AnyShape => { const [m, n]: [Vec3, Vec3] = [[...lo], [...hi]]; m[u] = from; n[u] = Math.min(hi[u], from + thick); m[2] = z; n[2] = z + thick; return box(m, n); };
          if (kind === 'ladder') { shapes.push(wall(lo[k]), wall(hi[k] - t)); for (let q = lo[u] + 0.1; q < hi[u] - 0.03; q += 0.3) shapes.push(bar(q, 0.025, lo[2])); }
          else if (kind === 'mesh') {
            const wire = 0.005;
            const long = (v: number, z: number): AnyShape => { const [m, n]: [Vec3, Vec3] = [[...lo], [...hi]]; m[k] = v; n[k] = v + wire; m[2] = z; n[2] = z + wire; return box(m, n); };
            const rows = Math.max(2, Math.round(w / 0.1));
            for (let q = 0; q <= rows; q++) shapes.push(long(lo[k] + ((hi[k] - lo[k] - wire) * q) / rows, lo[2]));
            shapes.push(long(lo[k], hi[2] - wire), long(hi[k] - wire, hi[2] - wire));
            for (let q = lo[u] + 0.05; q < hi[u]; q += 0.2) shapes.push(bar(q, wire, lo[2]));
          } else shapes.push(box(lo, [hi[0], hi[1], lo[2] + t]), wall(lo[k]), wall(hi[k] - t));
          const [m, n]: [Vec3, Vec3] = [[...lo], [...hi]]; m[k] += 0.02; n[k] -= 0.02; m[2] += t; n[2] = lo[2] + h * 0.55;
          fill.push(box(m, n));
        }
        out.push({ ...common, key, tag: `run-${x.sys}`, shapes, material: 'galvanised' });
        const { list: _l, props: _p, marks: _m, ...bare } = common;
        if (fill.length) out.push({ ...bare, key: `${key}|fill`, tag: `run-${x.sys}`, shapes: fill, sys: x.sys, clash: 'none', ifc: ['', ''], name: ['Kabelbelegung (Darstellung)', 'Cable filling (picture)'] });
      }
      if (rules.labels && x.shape === 'pipe') for (const p of list) {
        const l = Math.hypot(...p.b.map((v, k) => v - p.a[k]!));
        if (l < 1.2) continue;
        const n = Math.max(1, Math.round(l / 8));
        for (let i = 0; i < n; i++) { const q = (t: number): Vec3 => p.a.map((v, k) => v + (p.b[k]! - v) * t) as Vec3; labels(x.id, `${key}|label${p.a.map((v) => v.toFixed(2)).join()}|${i}`, trade, storey, home(q(i / n)), home(q((i + 1) / n)), w / 2 + (x.insulation ?? 0) / 1000, x.sys, `${sys.code} ${size}`); }
      }
    });
  }
  function labels(id: string, key: string, trade: Trade, storey: number, a: Vec3, c: Vec3, r: number, sys: string, text: string) {
    const q = label(a, c, r);
    const name: Pair = [`Rohrkennzeichen ${text}`, `Pipe label ${text}`];
    out.push({ id, key, trade, tag: 'label', name, storey, shapes: [q.band], material: 'enamel', ifc: ['', ''], clash: 'none', list: { name: ['Rohrkennzeichen mit Fließrichtung', 'Pipe label with flow direction'], spec: text, qty: 1, unit: 'pcs' } });
    out.push({ id, key: `${key}|a`, trade, tag: 'label', name, storey, shapes: q.arrows, sys, ifc: ['', ''], clash: 'none' });
  }
  // Heating pipes in the plant room get the same labels on their longest straight piece.
  if (rules.labels) for (const [id, pts] of geo.routes) {
    const p = net.pipes.get(id);
    const size = sizes.pipes.get(id)?.size;
    if (!p || !size) continue;
    let best: [Vec3, Vec3] | null = null;
    let l = 0.6;
    for (let i = 1; i < pts.length; i++) { const n = Math.hypot(...pts[i]!.map((v, k) => v - pts[i - 1]![k]!)); if (n > l && pts[i]![2] < d.room.height && pts[i]![2] > 0.2) { l = n; best = [pts[i - 1]!, pts[i]!]; } }
    const y = systemOf(d, p);
    if (best) labels(id, `${id}|label`, 'link', plant, ...best, size.od / 2000, y.id, `${y.code} DN ${size.dn}`);
  }
  for (const x of plan.hangers) {
    const single = x.rods.length === 1;
    const t = STRUT / 2;
    const [mx, my, z] = x.at;
    const e = x.width / 2 + (single ? 0 : 0.03);
    const strut = single ? [] : [box(home(x.dir ? [mx - e, my - t, z] : [mx - t, my - e, z]), home(x.dir ? [mx + e, my + t, z + STRUT] : [mx + t, my + e, z + STRUT]))];
    const clip = single ? [box(home([mx - 0.015, my - 0.015, z - 0.004]), home([mx + 0.015, my + 0.015, z + 0.03]))] : [];
    out.push({
      id: x.id, key: x.id, trade: 'hanger', tag: `hanger-${x.family}`, name: HANGER[x.family], storey: x.storey, near: x.carries, clash: 'hanger', material: 'galvanised', ifc: ['IFCDISCRETEACCESSORY', '.USERDEFINED.'],
      shapes: [...strut, ...clip, ...x.rods.map((r): AnyShape => ({ type: 'cyl', a: home([r.x, r.y, r.from]), b: home([r.x, r.y, r.to]), r: ROD }))],
      marks: [single ? { t: 'circle', c: [mx, my], r: 0.03 } : { t: 'poly', pts: x.dir ? [[mx - e, my], [mx + e, my]] : [[mx, my - e], [mx, my + e]] }],
      list: { spec: single ? 'M10' : `${Math.ceil((2 * e * 1000) / 50) * 50} mm, 2 × M10`, qty: 1, unit: 'pcs' },
      props: [['RodLength_m', r3(x.rods[0]!.to - x.rods[0]!.from)], ['LoadPerRod_kg', Math.round(x.kg)], ['Carries', x.carries.length], ['Basis', 'planning value of the program, no structural proof']],
    });
  }
  for (const x of plan.seals) {
    const run = b.services.runs.find((r) => r.id === x.run)!;
    const [px, py] = x.at;
    if (x.fire && familyOf(run.shape) === 'air') {
      // Fire damper in the wall between two compartments. Housing as a placeholder, a little larger than the duct.
      const [half] = damper(run, x.at);
      const c = home(x.at);
      out.push({ id: x.id, key: x.id, trade: 'air', tag: 'fire-damper', name: ['Brandschutzklappe', 'Fire damper'], storey: x.storey, object: 'fireDamper', near: [run.id, ...(plan.near.get(run.id) ?? [])], clash: 'duct', ifc: ['IFCDAMPER', '.FIREDAMPER.'],
        shapes: [box(c.map((v, n) => v - half[n]!) as Vec3, c.map((v, n) => v + half[n]!) as Vec3)],
        marks: [{ t: 'poly', close: true, sys: 'SPR', pts: [[px - half[0], py - half[1]], [px + half[0], py - half[1]], [px + half[0], py + half[1]], [px - half[0], py + half[1]]] }, { t: 'poly', sys: 'SPR', pts: [[px - half[0], py - half[1]], [px + half[0], py + half[1]]] }],
        list: { spec: `EI ${fireRules(b).minutes} ${x.spec}`, qty: 1, unit: 'pcs' }, props: [['FireResistance_min', fireRules(b).minutes], ['Run', run.name || run.sys], ['Basis', 'proposal, no product chosen']] });
      continue;
    }
    out.push({
      id: x.id, key: x.id, trade: tradeOf(run), tag: 'seal', name: x.fire ? ['Brandschutz-Durchführung', 'Fire stop'] : x.through === 'wall' ? ['Wanddurchführung', 'Wall passage'] : ['Deckendurchführung', 'Slab passage'], storey: x.storey, shapes: [], clash: 'none', ifc: ['', ''],
      marks: x.through === 'floor' ? [{ t: 'poly', pts: [[px - 0.07, py - 0.07], [px + 0.07, py + 0.07]] }, { t: 'poly', pts: [[px - 0.07, py + 0.07], [px + 0.07, py - 0.07]] }] : [],
      list: { spec: `${x.fire ? `EI ${fireRules(b).minutes} ` : ''}${system(d.library, run.sys).code} ${x.spec}`, qty: 1, unit: 'pcs' },
    });
  }
  return out;
}
const rectOf = ([lo, hi]: [Vec3, Vec3]): P2[] => [[lo[0], lo[1]], [hi[0], lo[1]], [hi[0], hi[1]], [lo[0], hi[1]]];
