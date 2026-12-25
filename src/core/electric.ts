import { frameOf, levelsOf, roomAt, wallsOf } from './building';
import type { Device, Signal } from './controls';
import type { Extra, Mark } from './extra';
import { bodyOf, electricOf, FIXTURES, sizeOf } from './fixtures';
import type { Vec3 } from './geometry';
import type { Building, Design, Electric, Fixture, LayMethod } from './model';
import type { P2 } from './solid';
import type { Pair } from './systems';

/**
 * Circuits, cables and data points of a house. Everything follows from the placed parts, so a moved socket changes the cable
 * length and the voltage drop at once. It is a planning aid: the electrician proves protection, selectivity and earthing.
 */

/**
 * Ampacity in A for copper with PVC insulation at 25 °C, two and three loaded conductors.
 * Source: ABB, cable sizing, 2CDC400027D0104, tables after DIN VDE 0298-4.
 */
export const AMPACITY: Record<LayMethod, [mm2: number, two: number, three: number][]> = {
  A2: [[1.5, 16.5, 14], [2.5, 19.5, 18.5], [4, 27, 24], [6, 34, 31], [10, 46, 41], [16, 60, 55], [25, 80, 72]],
  B2: [[1.5, 17.5, 16], [2.5, 24, 21], [4, 32, 29], [6, 40, 36], [10, 55, 50], [16, 73, 66], [25, 95, 85]],
  C: [[1.5, 21, 18.5], [2.5, 29, 25], [4, 38, 35], [6, 49, 43], [10, 67, 63], [16, 90, 81], [25, 119, 102]],
};
/** Conductivity of warm copper at 70 °C in m/(Ω·mm²); at 20 °C it would be 56. */
export const KAPPA = 47;
/** Middle of the upper installation zone below the ceiling, m. */
const UPPER = 0.3;
/** Longest fixed data cable between cabinet and outlet, m. */
export const LINK_MAX = 90;

type Net = 'power' | 'data' | 'auto' | 'alarm' | 'fire';
const SYS: Record<Net, string> = { power: 'ELT', data: 'IT', auto: 'GA', alarm: 'BMA', fire: 'BMA' };

export interface Run { storey: number; pts: Vec3[] }
export interface Circuit {
  key: string; name: string; kind: 'socket' | 'light' | 'own' | 'feeder';
  /** Board that feeds it. */
  board: Fixture; parts: Fixture[];
  phases: 1 | 3; amps: number; mm2: number; cable: string;
  /** Known load, W, and how many parts have no value. */
  watts: number; unknown: number;
  /** Current for the voltage drop: known load, or the fuse while a value is missing or anything can be plugged in. */
  current: number; byFuse: boolean;
  /** Farthest part and all cable, m. */
  far: number; length: number;
  capacity: number;
  /** Percent, from the first board. */
  drop: number; limit: number;
  /** Proposal for the residual current device, counted per board; 0 = feeder without one. */
  rcd: number;
  problems: ('load' | 'capacity' | 'drop')[];
  runs: Run[];
}
export interface Link { part: Fixture; net: Exclude<Net, 'power'>; hub: Fixture; length: number; runs: Run[]; poe: boolean }
export interface Point { id: string; name: string; tag: string; signals: Partial<Record<Signal, number>>; to: string }
export interface ElectricResult {
  rules: Electric;
  circuits: Circuit[]; links: Link[];
  /** Parts that need a board, a cabinet, a station or an alarm panel that is not there. */
  orphans: { hub: 'board' | 'rack' | 'station' | 'alarmPanel' | 'firePanel'; parts: Fixture[] }[];
}

const cache = new WeakMap<Building, ElectricResult>();
const recent = new Map<string, ElectricResult>();
export function electricPlan(d: Design): ElectricResult | null {
  const b = d.building;
  if (!b?.fixtures?.length) return null;
  let r = cache.get(b);
  if (r) return r;
  // A change elsewhere in the building leaves the cables as they are.
  const key = JSON.stringify([b.fixtures, b.electric, b.shaft, b.length, b.width, b.outerWall, b.innerWall, b.storeys.map((s) => [s.id, s.height, s.buildUp, s.slab, s.ceiling, s.rooms.map((q) => [q.id, q.x, q.y, q.l, q.w, q.use])])]);
  r = recent.get(key);
  if (!r) { r = plan(d, b); if (recent.size > 3) recent.delete(recent.keys().next().value!); recent.set(key, r); }
  cache.set(b, r);
  return r;
}

const key = (x: number, y: number) => `${Math.round(x * 100)}|${Math.round(y * 100)}`;
interface Node { at: P2; to: [string, number][] }
/** Walls of one storey as a net of ways for cables. */
class Walls {
  nodes = new Map<string, Node>();
  constructor(lines: ReturnType<typeof wallsOf>, stops: P2[]) {
    const cross: P2[] = [...stops];
    for (const h of lines) if (!h.dir) for (const v of lines) if (v.dir && v.at > h.from - 0.02 && v.at < h.to + 0.02 && h.at > v.from - 0.02 && h.at < v.to + 0.02) cross.push([v.at, h.at]);
    for (const l of lines) {
      const on = [...new Set(cross.filter((p) => Math.abs(p[l.dir ? 0 : 1] - l.at) < 0.006 && p[l.dir] >= l.from - 0.02 && p[l.dir] <= l.to + 0.02).map((p) => p[l.dir]))].sort((p, q) => p - q);
      on.forEach((u, k) => { if (k) this.join(l.dir ? [l.at, on[k - 1]!] : [on[k - 1]!, l.at], l.dir ? [l.at, u] : [u, l.at]); });
    }
  }
  private node(p: P2): string { const k = key(...p); if (!this.nodes.has(k)) this.nodes.set(k, { at: p, to: [] }); return k; }
  private join(p: P2, q: P2) { const [a, b] = [this.node(p), this.node(q)]; if (a === b) return; const l = Math.hypot(p[0] - q[0], p[1] - q[1]); this.nodes.get(a)!.to.push([b, l]); this.nodes.get(b)!.to.push([a, l]); }
  private known = new Map<string, { dist: Map<string, number>; back: Map<string, string> }>();
  /** Shortest ways from any of the given nodes. Many cables start at the same cabinet, so ways from a single node are kept. */
  from(start: Iterable<string>): { dist: Map<string, number>; back: Map<string, string> } {
    const list = [...start].filter((s) => this.nodes.has(s));
    const one = list.length === 1 ? list[0]! : '';
    const old = this.known.get(one);
    if (old) return old;
    const dist = new Map<string, number>();
    const back = new Map<string, string>();
    const best = new Map<string, number>(list.map((s) => [s, 0]));
    // Binary heap; entries that were improved later are skipped when they come up.
    const heap: [number, string][] = [];
    const push = (e: [number, string]) => { let i = heap.push(e) - 1; while (i && heap[(i - 1) >> 1]![0] > e[0]) { heap[i] = heap[(i - 1) >> 1]!; i = (i - 1) >> 1; } heap[i] = e; };
    const pop = () => { const top = heap[0]!; const e = heap.pop()!; if (heap.length) { let i = 0; for (;;) { let c = 2 * i + 1; if (c >= heap.length) break; if (c + 1 < heap.length && heap[c + 1]![0] < heap[c]![0]) c++; if (heap[c]![0] >= e[0]) break; heap[i] = heap[c]!; i = c; } heap[i] = e; } return top; };
    for (const s of list) push([0, s]);
    while (heap.length) {
      const [v, k] = pop();
      if (dist.has(k)) continue;
      dist.set(k, v);
      for (const [q, l] of this.nodes.get(k)!.to) if (!dist.has(q) && v + l < (best.get(q) ?? Infinity)) { best.set(q, v + l); back.set(q, k); push([v + l, q]); }
    }
    const r = { dist, back };
    if (one) this.known.set(one, r);
    return r;
  }
}

/** Point of a wall axis next to a place. */
function onWall(lines: ReturnType<typeof wallsOf>, x: number, y: number): P2 {
  let best: { p: P2; d: number } | null = null;
  for (const w of lines) {
    const u = Math.max(w.from, Math.min(w.to, w.dir ? y : x));
    const p: P2 = w.dir ? [w.at, u] : [u, w.at];
    const dist = Math.hypot(p[0] - x, p[1] - y);
    if (!best || dist < best.d) best = { p, d: dist };
  }
  return best?.p ?? [x, y];
}

function plan(d: Design, b: Building): ElectricResult {
  const rules = electricOf(b);
  const levels = levelsOf(b);
  // On a flat roof cables run without walls from the shaft to the part.
  const lines = levels.map((_, i) => { const s = b.storeys[i]; return s ? wallsOf(b, s) : []; });
  const all = b.fixtures!.flatMap((x) => { const body = bodyOf(d, x); return body ? [{ x, i: body.storey, mid: body.min.map((v, k) => (v + body.max[k]!) / 2) as Vec3, wall: onWall(lines[body.storey]!, x.x, x.y) }] : []; });
  type Spot = (typeof all)[number];
  const of = (...k: Fixture['kind'][]) => all.filter((s) => k.includes(s.x.kind));
  const boards = of('board', 'subBoard');
  const main = of('board')[0] ?? null;
  const first = main ?? of('subBoard')[0] ?? null;
  /** Cables change the storey in the shaft, or above the first board. */
  const rise: P2 | null = b.shaft ? [b.shaft.x, b.shaft.y] : first ? [first.x.x, first.x.y] : all[0] ? [all[0].x.x, all[0].x.y] : null;
  const riser = levels.map((_, i): P2 => (rise ? onWall(lines[i]!, ...rise) : [0, 0]));
  const nets = levels.map((_, i) => new Walls(lines[i]!, [riser[i]!, ...all.filter((s) => s.i === i).map((s) => s.wall)]));
  const zone = (i: number) => (b.storeys[i] ? levels[i]! + b.storeys[i]!.height - UPPER : levels[i]! + 0.12);

  /** From the wall in the upper zone to the part: along the wall, then up, down or across the ceiling. */
  const leg = (s: Spot): Vec3[] => { const [w, m, z] = [s.wall, s.mid, zone(s.i)]; const pts: Vec3[] = [[w[0], w[1], z]]; pts.push([w[0], w[1], m[2]], [m[0], w[1], m[2]], [m[0], m[1], m[2]]); return pts; };
  const len = (p: Vec3[]) => p.slice(1).reduce((s, q, k) => s + Math.hypot(...q.map((v, n) => v - p[k]![n]!)), 0);
  const tidy = (p: Vec3[]) => { const out: Vec3[] = []; for (const q of p) { const [m, n] = [out[out.length - 1], out[out.length - 2]]; if (m && Math.hypot(...q.map((v, k) => v - m[k]!)) < 1e-6) continue; if (m && n) { const [u, v] = [m.map((w, k) => w - n[k]!), q.map((w, k) => w - m[k]!)]; const c = Math.hypot(u[1]! * v[2]! - u[2]! * v[1]!, u[2]! * v[0]! - u[0]! * v[2]!, u[0]! * v[1]! - u[1]! * v[0]!); if (c < 1e-9 && u.reduce((s, w, k) => s + w * v[k]!, 0) > 0) out.pop(); } out.push(q); } return out; };

  /** Cable tree from one part to others. `far` = longest way, `length` = all cable. */
  const tree = (from: Spot, to: Spot[]): { far: number; length: number; runs: Run[]; ways: Map<string, number> } => {
    const runs: Run[] = [];
    const ways = new Map<string, number>();
    const depth = levels.map(() => new Map<string, number>());
    let length = 0;
    const put = (storey: number, pts: Vec3[]) => { const q = tidy(pts); if (q.length > 1) runs.push({ storey, pts: q }); };
    const start = leg(from).reverse();
    put(from.i, start);
    length += len(start);
    depth[from.i]!.set(key(...from.wall), len(start));
    /** Takes the way to a node into the tree and gives its distance. */
    const reach = (i: number, at: P2): number => {
      const known = depth[i]!.get(key(...at));
      if (known !== undefined) return known;
      if (!depth[i]!.size) {
        // Up or down in the shaft, storey by storey.
        const base = reach(from.i, riser[from.i]!);
        const up = Math.sign(i - from.i);
        let sum = base;
        for (let k = from.i; k !== i; k += up) {
          const n = k + up;
          if (!depth[n]!.has(key(...riser[n]!))) {
            const pts: Vec3[] = [[...riser[k]!, zone(k)], [...riser[k]!, zone(n)], [riser[n]![0], riser[k]![1], zone(n)], [...riser[n]!, zone(n)]];
            put(Math.max(k, n), pts);
            length += len(pts);
            depth[n]!.set(key(...riser[n]!), sum + len(pts));
          }
          sum = depth[n]!.get(key(...riser[n]!))!;
        }
        return reach(i, at);
      }
      const { dist, back } = nets[i]!.from(depth[i]!.keys());
      const goal = key(...at);
      if (!dist.has(goal)) {
        // A room without a wall in common: straight, corner by corner.
        const [k0, v0] = [...depth[i]!][0]!;
        const p = nets[i]!.nodes.get(k0)?.at ?? at;
        const pts: Vec3[] = [[p[0], p[1], zone(i)], [at[0], p[1], zone(i)], [at[0], at[1], zone(i)]];
        put(i, pts); length += len(pts); depth[i]!.set(goal, v0 + len(pts));
        return v0 + len(pts);
      }
      const chain = [goal];
      while (!depth[i]!.has(chain[0]!)) chain.unshift(back.get(chain[0]!)!);
      const pts = chain.map((k): Vec3 => { const p = nets[i]!.nodes.get(k)?.at ?? at; return [p[0], p[1], zone(i)]; });
      const base = depth[i]!.get(chain[0]!)!;
      let sum = base;
      chain.forEach((k, n) => { if (n) { sum += len([pts[n - 1]!, pts[n]!]); depth[i]!.set(k, sum); } });
      put(i, pts);
      length += sum - base;
      return sum;
    };
    // The nearest part first keeps the tree short.
    const left = [...to];
    while (left.length) {
      let [n, best] = [0, Infinity];
      for (let i = 0; i < levels.length; i++) {
        const here = left.filter((s) => s.i === i);
        if (!here.length) continue;
        const { dist } = nets[i]!.from(depth[i]!.size ? depth[i]!.keys() : [key(...riser[i]!)]);
        for (const s of here) { const v = (dist.get(key(...s.wall)) ?? 999) + Math.abs(i - from.i) * 1000; if (v < best) [n, best] = [left.indexOf(s), v]; }
      }
      const s = left.splice(n, 1)[0]!;
      const l = leg(s);
      ways.set(s.x.id, reach(s.i, s.wall) + len(l));
      put(s.i, l);
      length += len(l);
    }
    return { far: Math.max(0, ...ways.values()), length, runs, ways };
  };

  // ---- Circuits ----
  const circuits: Circuit[] = [];
  const orphans: ElectricResult['orphans'] = [];
  const drops = new Map<string, number>();
  const make = (k: string, kind: Circuit['kind'], name: string, board: Spot, parts: Spot[]) => {
    const types = parts.map((s) => FIXTURES[s.x.kind]);
    const phases = types.some((t) => t.phases === 3) ? 3 : 1;
    const own = parts.flatMap((s) => (s.x.amps ? [s.x.amps] : []));
    const amps = own.length ? Math.max(...own) : kind === 'light' ? 10 : Math.max(...types.map((t) => t.amps ?? 16));
    const loads = parts.filter((s) => FIXTURES[s.x.kind].mains !== 'switch' && (kind !== 'socket' || s.x.watts));
    const watts = loads.reduce((s, q) => s + (q.x.watts ?? 0), 0);
    const unknown = kind === 'socket' || kind === 'feeder' ? 0 : loads.filter((q) => !q.x.watts).length;
    const volts = phases === 3 ? 400 * Math.sqrt(3) : 230;
    const byFuse = kind === 'socket' || kind === 'feeder' || unknown > 0;
    const load = watts / volts;
    const current = byFuse ? amps : load;
    const { far, length, runs } = tree(board, parts);
    const before = drops.get(board.x.id) ?? 0;
    const limit = kind === 'light' ? rules.dropLight : rules.dropOther;
    const dropOf = (a: number) => before + (((phases === 3 ? Math.sqrt(3) : 2) * far * current) / (KAPPA * a) / (phases === 3 ? 400 : 230)) * 100;
    const list = AMPACITY[rules.method].map(([a, two, three]) => ({ a, iz: (phases === 3 ? three : two) * rules.factor }));
    const set = parts.flatMap((s) => (s.x.mm2 ? [s.x.mm2] : []));
    const pick = set.length ? list.find((q) => q.a === Math.max(...set)) : list.find((q) => q.iz >= amps && dropOf(q.a) <= limit) ?? list.find((q) => q.iz >= amps);
    const { a: mm2, iz } = pick ?? list[list.length - 1]!;
    const drop = dropOf(mm2);
    const problems: Circuit['problems'] = [];
    if (load > amps) problems.push('load');
    if (iz < amps) problems.push('capacity');
    if (drop > limit + 1e-9) problems.push('drop');
    circuits.push({ key: k, name, kind, board: board.x, parts: parts.map((s) => s.x), phases, amps, mm2, cable: `NYM-J ${phases === 3 ? 5 : 3} × ${String(mm2).replace('.', ',')}`, watts, unknown, current, byFuse, far, length, capacity: iz, drop, limit, rcd: 0, problems, runs });
    if (kind === 'feeder') drops.set(parts[0]!.x.id, drop);
  };
  const count: Record<string, number> = {};
  const next = (letter: string) => `${letter}${(count[letter] = (count[letter] ?? 0) + 1)}`;
  const meter = of('meter')[0];
  if (meter && main) make(`feed:${main.x.id}`, 'feeder', next('E'), meter, [main]);
  if (main) for (const s of of('board').slice(1).concat(of('subBoard'))) make(`feed:${s.x.id}`, 'feeder', next('E'), main, [s]);
  const needs = all.filter((s) => FIXTURES[s.x.kind].mains && FIXTURES[s.x.kind].mains !== 'board');
  if (!first) { if (needs.length) orphans.push({ hub: 'board', parts: needs.map((s) => s.x) }); } else {
    /** The board of the own storey, otherwise the first one. */
    const boardOf = (s: Spot) => boards.find((q) => q.i === s.i && q !== first) ?? boards.find((q) => q.i === s.i) ?? first;
    const named = new Map<string, Spot[]>();
    const free: Spot[] = [];
    for (const s of needs) if (s.x.circuit?.trim()) named.set(s.x.circuit.trim(), [...(named.get(s.x.circuit.trim()) ?? []), s]); else free.push(s);
    for (const [n, list] of named) { const m = list.map((s) => FIXTURES[s.x.kind].mains); make(`name:${n}`, m.includes('own') ? 'own' : m.includes('socket') ? 'socket' : 'light', n, boardOf(list[0]!), list); }
    for (const s of free.filter((q) => FIXTURES[q.x.kind].mains === 'own')) make(`own:${s.x.id}`, 'own', next('F'), boardOf(s), [s]);
    /** Rooms stay together until the circuit is full. */
    const share = (list: Spot[], most: number, k: 'socket' | 'light') => {
      const counts = (s: Spot) => (FIXTURES[s.x.kind].mains === 'switch' ? 0 : 1);
      for (const i of new Set(list.map((s) => s.i))) {
        const rooms = new Map<string, Spot[]>();
        for (const s of list) if (s.i === i) { const r = roomAt(b.storeys[i]!, s.x.x, s.x.y)?.id ?? 'outside'; rooms.set(r, [...(rooms.get(r) ?? []), s]); }
        const groups: Spot[][] = [];
        for (const [, r] of rooms) {
          const n = r.reduce((s, q) => s + counts(q), 0);
          const last = groups[groups.length - 1];
          if (last && last.reduce((s, q) => s + counts(q), 0) + n <= most) { last.push(...r); continue; }
          let part: Spot[] = [];
          groups.push(part);
          for (const s of [...r].sort((p, q) => counts(q) - counts(p))) { if (counts(s) && part.reduce((m, q) => m + counts(q), 0) >= most) groups.push((part = [])); part.push(s); }
        }
        groups.forEach((g, n) => make(`${k}:${b.storeys[i]!.id}:${n}`, k, next('F'), boardOf(g[0]!), g));
      }
    };
    share(free.filter((q) => FIXTURES[q.x.kind].mains === 'light' || FIXTURES[q.x.kind].mains === 'switch'), rules.lights, 'light');
    share(free.filter((q) => FIXTURES[q.x.kind].mains === 'socket'), rules.sockets, 'socket');
  }

  // At least two devices per board, so that one fault does not switch off everything; neighbours in the list differ.
  for (const q of boards) { const list = circuits.filter((c) => c.kind !== 'feeder' && c.board.id === q.x.id); const n = Math.max(2, Math.ceil(list.length / 6)); list.forEach((c, k) => { c.rcd = (k % n) + 1; }); }

  // ---- Data, bus and alarm lines ----
  const links: Link[] = [];
  for (const [net, hub] of [['data', 'rack'], ['auto', 'station'], ['alarm', 'alarmPanel'], ['fire', 'firePanel']] as const) {
    const parts = all.filter((s) => FIXTURES[s.x.kind].line === net);
    const hubs = of(hub);
    if (!parts.length) continue;
    if (!hubs.length) { orphans.push({ hub, parts: parts.map((s) => s.x) }); continue; }
    for (const s of parts) {
      const h = hubs.find((q) => q.i === s.i) ?? hubs[0]!;
      const { length, runs } = tree(h, [s]);
      links.push({ part: s.x, net, hub: h.x, length, runs, poe: !!FIXTURES[s.x.kind].poe });
    }
  }
  return { rules, circuits, links, orphans: orphans.filter((o) => o.parts.length) };
}

/** Inputs and outputs of the building automation: heating devices and placed parts together. */
export function pointsOf(d: Design, devices: readonly Device[]): Point[] {
  const b = d.building;
  if (!b) return [];
  const out: Point[] = devices.filter((x) => ['AI', 'AO', 'DI', 'DO', 'BUS'].includes(x.signal)).map((x) => ({ id: x.id, name: '', tag: x.tag, signals: { [x.signal]: 1 }, to: x.to }));
  const links = new Map(electricPlan(d)?.links.map((l) => [l.part.id, l]) ?? []);
  for (const x of b.fixtures ?? []) {
    const s = FIXTURES[x.kind].signals;
    if (!s) continue;
    const n: Point['signals'] = {};
    for (const k of s) n[k] = (n[k] ?? 0) + 1;
    out.push({ id: x.id, name: x.name, tag: FIXTURES[x.kind].code, signals: n, to: links.get(x.id)?.hub.name ?? '' });
  }
  return out;
}
export const SIGNALS = ['AI', 'AO', 'DI', 'DO', 'BUS'] as const;
/** Points of the placed parts per station against what the station has. Null = not entered. */
export function capacityOf(d: Design): { station: Fixture; need: Record<'AI' | 'AO' | 'DI' | 'DO', number>; has: Fixture['io'] }[] {
  const r = electricPlan(d);
  return (d.building?.fixtures ?? []).filter((x) => x.kind === 'station').map((station) => {
    const need = { AI: 0, AO: 0, DI: 0, DO: 0 };
    for (const l of r?.links ?? []) if (l.net === 'auto' && l.hub.id === station.id) for (const s of FIXTURES[l.part.kind].signals ?? []) if (s in need) need[s as 'AI']++;
    return { station, need, has: station.io };
  });
}

/** Functions of the building automation and the parts each one needs. */
export const FUNCTIONS: { id: string; name: Pair; needs: Fixture['kind'][][] }[] = [
  { id: 'light', name: ['Licht nach Anwesenheit', 'Light by presence'], needs: [['presence'], ['light', 'wallLight']] },
  { id: 'heatWindow', name: ['Heizung aus bei offenem Fenster', 'Heating off while a window is open'], needs: [['windowContact'], ['roomController']] },
  { id: 'heatRoom', name: ['Heizung nach Anwesenheit und Zeitplan', 'Heating by presence and schedule'], needs: [['presence'], ['roomController']] },
  { id: 'acRoom', name: ['Raumklima nach Anwesenheit und Zeitplan', 'Room AC by presence and schedule'], needs: [['acCassette', 'acWall'], ['roomController'], ['presence']] },
  { id: 'shade', name: ['Sonnenschutz nach Wetter', 'Shading by weather'], needs: [['blind'], ['weather']] },
  { id: 'air', name: ['Lüften nach CO₂ und Feuchte', 'Ventilation by CO₂ and humidity'], needs: [['co2']] },
  { id: 'leak', name: ['Meldung bei Wasseraustritt', 'Message on water leak'], needs: [['leak']] },
  { id: 'absent', name: ['Zentral aus beim Verlassen', 'All off when leaving'], needs: [['pushButton', 'display']] },
  { id: 'surplus', name: ['Laden mit PV-Überschuss', 'Charging with PV surplus'], needs: [['wallbox'], ['inverter'], ['energyMeter']] },
  { id: 'energy', name: ['Energieverbrauch erfassen', 'Record the energy use'], needs: [['energyMeter']] },
  { id: 'gate', name: ['Garagentor melden und steuern', 'Report and control the garage door'], needs: [['gateDrive']] },
  { id: 'intrusion', name: ['Außenhaut überwachen', 'Monitor the building envelope'], needs: [['alarmPanel'], ['doorContact', 'motion'], ['siren']] },
  { id: 'video', name: ['Videoaufzeichnung', 'Video recording'], needs: [['camera'], ['recorder']] },
];
export function missingFor(d: Design, id: string): Fixture['kind'][][] {
  const have = new Set((d.building?.fixtures ?? []).map((x) => x.kind));
  // Room thermostats of the heating control do the same as a room controller.
  if (d.building?.controls && d.circuits.some((c) => c.type === 'floor')) have.add('roomController');
  return (FUNCTIONS.find((x) => x.id === id)?.needs ?? []).filter((or) => !or.some((k) => have.has(k)));
}
/** Recording: terabytes for all cameras with a known data rate. */
export function storageOf(d: Design): { tb: number; unknown: number; cameras: number } {
  const list = (d.building?.fixtures ?? []).filter((x) => x.kind === 'camera');
  const days = d.building ? electricOf(d.building).days : 0;
  return { tb: list.reduce((s, x) => s + ((x.mbit ?? 0) * 86400 * days) / 8e6, 0), unknown: list.filter((x) => !x.mbit).length, cameras: list.length };
}
/** Power that the network switch feeds: known load, parts without a value. */
export function poeOf(d: Design): { watts: number; unknown: number; parts: number } {
  const list = (d.building?.fixtures ?? []).filter((x) => FIXTURES[x.kind].poe);
  return { watts: list.reduce((s, x) => s + (x.watts ?? 0), 0), unknown: list.filter((x) => !x.watts).length, parts: list.length };
}

// ---- Model entries ----
const TITLE: Record<Net, Pair> = { power: ['Stromkreis', 'Circuit'], data: ['Datenleitung', 'Data cable'], auto: ['Steuerleitung', 'Control cable'], alarm: ['Meldeleitung', 'Alarm cable'], fire: ['Brandmeldeleitung', 'Fire alarm cable'] };
export const CABLE: Record<Exclude<Net, 'power'>, string> = { data: 'Cat 7 S/FTP', auto: 'J-Y(St)Y 2 × 2 × 0,8', alarm: 'J-Y(St)Y 2 × 2 × 0,8', fire: 'J-Y(St)Y 2 × 2 × 0,8 BMK' };
const TRADE_OF = { power: 'power', data: 'data', auto: 'auto', alarm: 'safe', fire: 'fire' } as const;
const DN = 0.005;

const WHOLE = [[0, 0, 0, 1, 1, 1]] as const;
export function fixtureExtras(d: Design): Extra[] {
  const b = d.building;
  const r = electricPlan(d);
  if (!b || !r) return [];
  const fr = frameOf(b);
  const levels = levelsOf(b);
  const out: Extra[] = [];
  for (const x of b.fixtures!) {
    const body = bodyOf(d, x);
    if (!body) continue;
    const t = FIXTURES[x.kind];
    const size = sizeOf(x);
    const { min, max } = body;
    const [mx, my] = [(min[0] + max[0]) / 2, (min[1] + max[1]) / 2];
    const big = size[0] >= 300 && size[1] >= 300;
    const box: Mark = { t: 'poly', close: true, fill: true, pts: [[min[0], min[1]], [max[0], min[1]], [max[0], max[1]], [min[0], max[1]]] };
    // Small devices get a symbol in front of the wall, large ones their outline.
    const n: P2 = [[0, 1], [-1, 0], [0, -1], [1, 0]][x.turns] as P2;
    const wall = t.mount === 'wall';
    const c: P2 = wall && !big ? [mx + n[0] * 0.13, my + n[1] * 0.13] : [mx, my];
    const shapes = (t.look ?? WHOLE).map((q) => {
      // Shares count along the back and from the back into the room.
      const [u0, u1, v0, v1] = [q[0], q[3], q[1], q[4]];
      const [ax, bx, ay, by] = x.turns === 0 ? [u0, u1, v0, v1] : x.turns === 1 ? [1 - v1, 1 - v0, u0, u1] : x.turns === 2 ? [1 - u1, 1 - u0, 1 - v1, 1 - v0] : [v0, v1, 1 - u1, 1 - u0];
      const at = (k: 0 | 1 | 2, s: number) => min[k] + (max[k] - min[k]) * s - (k === 0 ? fr.ox : k === 1 ? fr.oy : 0);
      return { type: 'box' as const, min: [at(0, ax), at(1, ay), at(2, q[2])] as Vec3, max: [at(0, bx), at(1, by), at(2, q[5])] as Vec3 };
    });
    const marks: Mark[] = x.kind === 'sprinkler' ? [{ t: 'circle', c, r: 0.07, fill: true }, { t: 'poly', pts: [[c[0] - 0.14, c[1]], [c[0] + 0.14, c[1]]] }, { t: 'poly', pts: [[c[0], c[1] - 0.14], [c[0], c[1] + 0.14]] }]
      : x.kind === 'light' ? [{ t: 'circle', c, r: 0.14 }, { t: 'poly', pts: [[c[0] - 0.1, c[1] - 0.1], [c[0] + 0.1, c[1] + 0.1]] }, { t: 'poly', pts: [[c[0] - 0.1, c[1] + 0.1], [c[0] + 0.1, c[1] - 0.1]] }]
      : x.kind === 'wallLight' ? [{ t: 'circle', c, r: 0.1 }, { t: 'poly', pts: [[c[0] - 0.07, c[1] - 0.07], [c[0] + 0.07, c[1] + 0.07]] }, { t: 'poly', pts: [[c[0] - 0.07, c[1] + 0.07], [c[0] + 0.07, c[1] - 0.07]] }]
        : big || size[0] >= 350 ? [box, ...(t.look && x.kind !== 'airUnit' && t.trade !== 'air' ? shapes.map((q): Mark => ({ t: 'poly', close: true, pts: ([[0, 0], [1, 0], [1, 1], [0, 1]] as const).map(([p, r]): P2 => [(p ? q.max[0] : q.min[0]) + fr.ox, (r ? q.max[1] : q.min[1]) + fr.oy]) })) : []), { t: 'text', at: [mx, my], text: t.code, size: Math.min(0.2, Math.max(0.09, Math.min(max[0] - min[0], max[1] - min[1]) * 0.5)) }]
          : [box, { t: 'circle', c, r: 0.095, fill: true }, ...(t.code ? [{ t: 'text' as const, at: c, text: t.code, size: t.code.length > 2 ? 0.06 : 0.09 }] : [])];
    if (x.kind === 'camera' && x.angle && x.range) {
      const mid = Math.atan2(n[1], n[0]) + ((x.aim ?? 0) * Math.PI) / 180;
      const half = (x.angle * Math.PI) / 360;
      marks.push({ t: 'poly', close: true, dash: true, pts: [[mx, my], ...Array.from({ length: 13 }, (_, k): P2 => { const a = mid - half + (k * half) / 6; return [mx + Math.cos(a) * x.range!, my + Math.sin(a) * x.range!]; })] });
    }
    out.push({
      id: x.id, key: x.id, trade: t.trade, tag: x.kind, name: [x.name, x.name], storey: body.storey, shapes, object: t.object ?? 'field', ifc: t.ifc, clash: x.kind === 'drain' || x.kind === 'liftCar' ? 'none' : 'body', marks,
      list: { name: t.name, spec: `${size.join(' × ')} mm`, qty: 1, unit: 'pcs' },
      props: [['Kind', x.kind], ['Load_W', x.watts ?? null], ['HeightMiddle_m', Math.round(((min[2] + max[2]) / 2 - levels[body.storey]!) * 100) / 100]],
    });
  }
  const line = (net: Net, id: string, no: string, spec: string, runs: Run[], props: Extra['props']) => runs.forEach((run, k) => {
    const length = run.pts.slice(1).reduce((s, q, i) => s + Math.hypot(...q.map((v, n) => v - run.pts[i]![n]!)), 0);
    const flat = run.pts.map((p): P2 => [p[0], p[1]]).filter((p, i, l) => !i || Math.hypot(p[0] - l[i - 1]![0], p[1] - l[i - 1]![1]) > 0.005);
    out.push({
      id, key: `${id}|${k}`, trade: TRADE_OF[net], tag: `cable-${net}`, name: [`${TITLE[net][0]} ${no}`, `${TITLE[net][1]} ${no}`], storey: run.storey, shapes: [], clash: 'none', ifc: ['IFCCABLESEGMENT', '.CABLESEGMENT.'],
      line: { pts: run.pts.map((p): Vec3 => [p[0] - fr.ox, p[1] - fr.oy, p[2]]), r: DN, insulated: 0, sys: SYS[net] },
      ...(flat.length > 1 && { marks: [{ t: 'poly' as const, pts: flat, dash: true, sys: SYS[net] }] }),
      list: { name: ['Leitung', 'Cable'], spec, qty: length, unit: 'm' }, props,
    });
  });
  for (const c of r.circuits) line('power', `elt:${c.key}`, c.name, c.cable, c.runs, [['Circuit', c.name], ['Fuse_A', c.amps], ['Conductor_mm2', c.mm2], ['VoltageDrop_percent', Math.round(c.drop * 100) / 100]]);
  for (const l of r.links) line(l.net, `net:${l.part.id}`, l.part.name, CABLE[l.net], l.runs, [['Length_m', Math.round(l.length * 10) / 10]]);
  return out;
}
