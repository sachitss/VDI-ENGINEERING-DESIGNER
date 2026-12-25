import { roofOf } from './roof';
import { stairHoles } from './stairs';
import type { AnyShape } from './solid';
import { ALONG, FACE, frameOf, manifoldLength, plantRoom, surface, wallPieces, wallsOf, zoneBox } from './building';
import type { Body, Shape, Vec3 } from './geometry';
import type { CircuitInput, Design, Network, Placement, ProductSnapshot, RoomUse } from './model';
import { CELL, routeStorey, type Cell, type Fixed, type Leg, type Plane } from './route';
import type { Sizes } from './sizing';
import { tankBody } from './joints';

/**
 * Pipes and equipment outside the plant room. All results are in the coordinates of the plant room,
 * so every other engine treats them like the rest of the plant.
 */

/** Pipes on a storey run below its ceiling (storey of the plant room) or in the floor build-up; the second level is for crossings. */
const FLOOR_LEVELS = [-0.08, -0.18] as const;
export const SECOND = 0.1;
/** Pipe of a floor heating loop, mm; a common size, no product. */
export const LOOP = { od: 17, wall: 2, id: 13, roughness: 0.007, maxLength: 100, z: -0.03 };

/** Horizontal place on a storey, the way from the pipe level there to the port, and whether it crosses both levels. */
interface Port { st: number; cell: Cell; way: Vec3[]; both: boolean }

export interface HouseResult {
  /** Pipes that found no free way. */
  forced: string[];
  /** Floor heating loops of a zone, one line per loop. */
  loops: Map<string, { line: Vec3[]; length: number; count: number }>;
  /** Places where pipes pass a wall or a floor. */
  passes: Pass[];
}
export interface Pass { pipe: string; through: 'wall' | 'outer' | 'floor'; storey: string; at: Vec3; /** With insulation, mm. */ d: number }

export const isPlaced = (d: Design, c: CircuitInput): boolean => !!d.building && c.consumers.length > 0 && c.consumers.every((u) => u.place);
/** Circuit whose pipes in the building are routed: everything has a place, and a floor heating has its manifold. */
export const isRouted = (d: Design, c: CircuitInput): boolean => isPlaced(d, c) && !!plantRoom(d.building!) && (c.type !== 'floor' || !!c.manifold);

/** Size of a placed consumer in mm: length, depth, height. A product replaces the entered size. */
export function heaterSize(p: Placement, product?: ProductSnapshot, tank = false): { size: [number, number, number]; basis: Body['basis'] } {
  const { length: l, width: w, height: h } = product?.props ?? {};
  const body = tank && !(l && w && h) ? tankBody(product) : null;
  if (body) return { size: [body.d, body.d, body.h], basis: 'catalogue' };
  return l && w && h ? { size: [l.value, w.value, h.value], basis: 'catalogue' } : { size: p.size, basis: 'placeholder' };
}

/** Indoor unit of a split heat pump: record 710.07 of VDI 3805 part 22 describes both units. */
export function unitSize(product: ProductSnapshot | undefined, which: 'indoor' | 'outdoor'): [number, number, number] | null {
  const g = product?.data?.find((x) => x.record === '710.07');
  if (!g) return null;
  const col = (name: RegExp) => g.fields.findIndex((f) => name.test(f.de));
  const [l, w, h, text] = [col(/^Länge/i), col(/^Breite/i), col(/^Höhe/i), col(/^Beschreibung/i)];
  if ([l, w, h, text].some((x) => x < 0)) return null;
  const row = g.rows.find((r) => (which === 'indoor' ? /innen/i : /au(ß|ss)en/i).test(r[text]!));
  const n = (k: number) => Number(row?.[k]?.replace(',', '.'));
  // The record calls the depth length and the side along the wall width.
  return row && n(l) > 0 && n(w) > 0 && n(h) > 0 ? [n(w), n(l), n(h)] : null;
}

export interface HouseInput {
  design: Design; net: Network; sizes: Sizes;
  ports: Map<string, Vec3>; bodies: Body[]; routes: Map<string, Vec3[]>;
  /** Ends of the pipes in the plant room that continue in the building: port and the way from it upwards. */
  ends: { port: string; way: Vec3[] }[];
  /** Height of the pipe levels under the ceiling of the plant storey. */
  ceiling: readonly [number, number];
}

export function buildHouse({ design, net, sizes, ports, bodies, routes, ends, ceiling }: HouseInput): HouseResult {
  const b = design.building!;
  const { ox, oy, plant, levels } = frameOf(b);
  const ins = design.rules.insulationMm / 1000;
  const at = new Map<string, Port>();
  const loops: HouseResult['loops'] = new Map();
  const cellOf = (x: number, y: number): Cell => ({ i: Math.floor(x / CELL + 1e-6), j: Math.floor(y / CELL + 1e-6) });
  /** Middle of a cell in plant coordinates. */
  const xy = (c: Cell): [number, number] => [(c.i + 0.5) * CELL - ox, (c.j + 0.5) * CELL - oy];
  const pt = (c: Cell, z: number): Vec3 => { const [x, y] = xy(c); return [x, y, z]; };
  const height = (st: number, k: 0 | 1) => (st === plant ? ceiling[k] : levels[st]! + FLOOR_LEVELS[k]);
  const storeyNo = (id: string) => b.storeys.findIndex((s) => s.id === id);
  const move = (c: Cell, [dx, dy]: readonly [number, number], n = 1): Cell => ({ i: c.i + Math.round(dx * n), j: c.j + Math.round(dy * n) });
  const straight = (a: string, z: string, pts: Vec3[]) => { for (const p of net.pipes.values()) if (p.from.c === a && p.to.c === z) { routes.set(p.id, tidy(pts)); return; } };
  const body = (comp: string, shape: Shape, basis: Body['basis'] = 'placeholder', detail = false) => bodies.push({ comp, shape, basis, ...(detail && { detail }) });
  const r = (comp: string) => { const dn = sizes.comps.get(comp); return Math.max(0.018, dn ? dn / 1000 : 0.018); };
  /** Sets a valve between two points. A product with its own length keeps the middle, or with `hold` the end next to the heater. Returns its two ends. */
  const inline = (comp: string, from: Vec3, to: Vec3, hold?: 'from' | 'to'): [Vec3, Vec3] => {
    const own = design.overrides[comp]?.product?.props.length?.value;
    const [l, now] = [own ? own / 1000 : 0, Math.hypot(...from.map((v, k) => to[k]! - v))];
    const u = from.map((v, k) => (to[k]! - v) / now);
    const more = l ? l - now : 0;
    const [p, q] = hold === 'from' ? [0, more] : hold === 'to' ? [more, 0] : [more / 2, more / 2];
    const [a, z] = [from.map((v, k) => v - u[k]! * p) as Vec3, to.map((v, k) => v + u[k]! * q) as Vec3];
    ports.set(`${comp}|in`, a); ports.set(`${comp}|out`, z); ports.set(`${comp}|mid`, a.map((v, k) => (v + z[k]!) / 2) as Vec3); body(comp, { type: 'cyl', a, b: z, r: r(comp) });
    return [a, z];
  };

  // ---- Ends in the plant room ----
  for (const e of ends) {
    const top = e.way[e.way.length - 1]!;
    at.set(e.port, { st: plant, cell: cellOf(top[0] + ox, top[1] + oy), way: [...e.way].reverse(), both: true });
  }

  // ---- Heaters, valves and tees ----
  for (const c of design.circuits) {
    if (!isRouted(design, c)) continue;
    const n = c.consumers.length;
    const id = (u: { id: string }) => `${c.id}.${u.id}`;
    const setTee = (k: string, p: Port, pos: Vec3) => { if (!net.components.has(k)) return; for (const q of ['in', 'run', 'branch', 'out']) { at.set(`${k}|${q}`, p); ports.set(`${k}|${q}`, pos); } ports.set(`${k}|mid`, pos); };
    if (c.type === 'floor') {
      const m = c.manifold!;
      const st = storeyNo(m.storey);
      const room = b.storeys[st]?.rooms.find((q) => m.x >= q.x - 0.01 && m.x <= q.x + q.l + 0.01 && m.y >= q.y - 0.01 && m.y <= q.y + q.w + 0.01);
      const nrm = FACE[m.turns]!;
      const alg = ALONG[m.turns]!;
      const deep = (room ? surface(b, room, m.turns) : 0) + 0.08;
      const L = manifoldLength(c) / 1000;
      const base = cellOf(m.x + nrm[0] * deep - alg[0] * (L / 2 - 0.15), m.y + nrm[1] * deep - alg[1] * (L / 2 - 0.15));
      const z0 = levels[st]!;
      const lower = height(st, 0);
      const [zs, zr] = [z0 + 0.62, z0 + 0.42];
      const sCell = (i: number) => move(move(base, alg, 2 + 2 * i), nrm);
      const rCell = (i: number) => move(base, alg, 3 + 2 * i);
      const feedS = move(base, nrm);
      const feedR = move(base, alg, 1);
      const order = c.returnType === 'direct' ? 'direct' : 'reverse';
      const [A, B] = [pt(base, z0 + 0.3), pt(rCell(n - 1), z0 + 0.3)];
      const [f0, f1] = [nrm[0] * 0.17, nrm[1] * 0.17];
      const [lo, hi] = [[Math.min(A[0], B[0]), Math.min(A[1], B[1])], [Math.max(A[0], B[0]), Math.max(A[1], B[1])]];
      body(`manifold:${c.id}`, { type: 'box', min: [lo[0]! - 0.06 + Math.min(0, f0), lo[1]! - 0.06 + Math.min(0, f1), z0 + 0.25], max: [hi[0]! + 0.06 + Math.max(0, f0), hi[1]! + 0.06 + Math.max(0, f1), z0 + 0.8] }, 'placeholder', true);
      c.consumers.forEach((u, i) => {
        const [sc, rc] = [sCell(i), rCell(i)];
        const [S, R] = [(z: number) => pt(sc, z), (z: number) => pt(rc, z)];
        const [cv, bal] = [`${id(u)}.cv`, `${id(u)}.bal`];
        const ts = `${c.id}.ts${i}`;
        setTee(ts, { st, cell: sc, way: [], both: false }, S(zs));
        const src = net.components.has(ts) ? ts : i ? `${c.id}.ts${i - 1}` : null;
        const head = net.components.has(cv) ? cv : id(u);
        const before: Vec3[] = i && src === `${c.id}.ts${i - 1}` ? [pt(sCell(i - 1), zs), S(zs)] : [S(zs)];
        let out: string;
        const [vi, vo] = u.valve ? inline(cv, S(z0 + 0.56), S(z0 + 0.5)) : [S(zs), S(zs)];
        if (u.valve) { out = `${cv}|out`; if (src) straight(src, cv, [...before, vi]); } else out = '';
        const exit: Port = { st, cell: sc, way: out ? [S(lower), vo] : [S(lower), S(zs)], both: false };
        if (out) at.set(out, exit);
        else if (net.components.has(ts)) at.set(`${ts}|branch`, exit);
        else if (src) at.set(`${src}|run`, { ...exit, way: [S(lower), S(zs), pt(sCell(i - 1), zs)] });
        if (i < n - 2) straight(ts, `${c.id}.ts${i + 1}`, [S(zs), pt(sCell(i + 1), zs)]);
        // Main supply enters at the first tee, or at the only zone.
        if (!i) {
          const feed: Port = { st, cell: feedS, way: [pt(feedS, lower), pt(feedS, zs), S(zs)], both: false };
          if (n > 1) at.set(`${ts}|in`, feed); else if (u.valve) at.set(`${head}|in`, { ...feed, way: [...feed.way, vi] });
        }
        // Return: from the zone up to the lower bar.
        const entry = u.balancing ? `${bal}|in` : '';
        const [bi, bo] = u.balancing ? inline(bal, R(z0 + 0.28), R(z0 + 0.34)) : [R(zr), R(zr)];
        const back: Port = { st, cell: rc, way: [R(lower), bi], both: false };
        if (entry) at.set(entry, back);
        const seq = order === 'direct' ? [...Array(n).keys()].reverse() : [...Array(n).keys()];
        const k = seq.indexOf(i);
        const tr = (q: number) => `${c.id}.tr${q}`;
        const next = k ? tr(i) : n > 1 ? tr(seq[1]!) : null;
        const tail: Vec3[] = k ? [R(zr)] : next ? [R(zr), pt(rCell(seq[1]!), zr)] : [R(zr)];
        if (k) setTee(tr(i), back, R(zr));
        if (next && u.balancing) straight(bal, next, [bo, ...tail]);
        else if (next) at.set(k ? `${next}|branch` : `${next}|run`, { ...back, way: [R(lower), ...tail] });
        if (k && k < n - 1) straight(tr(i), tr(seq[k + 1]!), [R(zr), pt(rCell(seq[k + 1]!), zr)]);
        if (k === n - 1) {
          const feed: Port = { st, cell: feedR, way: [pt(feedR, lower), pt(feedR, zr), R(zr)], both: false };
          if (n > 1) at.set(`${tr(i)}|out`, feed); else if (u.balancing) at.set(`${bal}|out`, { ...feed, way: [...feed.way, bo] });
        }

        // The zone itself: its connection is the point of the room nearest to the manifold.
        const p = u.place!;
        const zst = storeyNo(p.storey);
        const room = b.storeys[zst]?.rooms.find((q) => q.id === p.room);
        if (!room) return;
        const zone = zoneBox(room, p);
        const near = (v: number, from: number, len: number) => Math.max(from + 0.35, Math.min(from + len - 0.45, v));
        const [mx, my] = [(sc.i + 0.5) * CELL, (sc.j + 0.5) * CELL];
        let a = cellOf(near(mx, zone.x, zone.l), near(my, zone.y, zone.w));
        // A manifold in the zone needs a little room in front of it.
        if (mx > zone.x && mx < zone.x + zone.l && my > zone.y && my < zone.y + zone.w) a = move(move(a, nrm, 5), alg, 2);
        // Both connections have the same distance from the wall next to them.
        const [ax, ay] = [(a.i + 0.5) * CELL, (a.j + 0.5) * CELL];
        const side: [number, number] = Math.min(ax - zone.x, zone.x + zone.l - ax) < Math.min(ay - zone.y, zone.y + zone.w - ay) ? [0, 1] : [1, 0];
        const q = move(a, side);
        const zl = levels[zst]! + LOOP.z;
        const zf = height(zst, 0);
        at.set(`${id(u)}|in`, { st: zst, cell: a, way: [pt(a, zf), pt(a, zl)], both: false });
        at.set(`${id(u)}|out`, { st: zst, cell: q, way: [pt(q, zf), pt(q, zl)], both: false });
        ports.set(`${id(u)}|in`, pt(a, zl)); ports.set(`${id(u)}|out`, pt(q, zl)); ports.set(`${id(u)}|mid`, pt(a, zl));
        loops.set(id(u), loopOf([zone.x - ox, zone.y - oy, zone.l, zone.w], (p.spacing ?? 150) / 1000, zl, pt(a, zl), pt(q, zl)));
      });
      continue;
    }
    c.consumers.forEach((u, i) => {
      const p = u.place!;
      const st = storeyNo(p.storey);
      if (st < 0) return;
      const tank = c.type === 'dhw' || c.type === 'ahu';
      const { size, basis } = heaterSize(p, design.overrides[id(u)]?.product, c.type === 'dhw');
      const [l, dp, h] = size.map((v) => v / 1000) as [number, number, number];
      const nrm = FACE[p.turns]!;
      const alg = ALONG[p.turns]!;
      const z0 = levels[st]!;
      const zb = z0 + (tank ? 0.05 : 0.15);
      const [cx, cy] = [p.x - ox, p.y - oy];
      if (tank) body(id(u), { type: 'cyl', a: [cx, cy, zb], b: [cx, cy, zb + h], r: Math.min(l, dp) / 2 }, basis);
      else {
        const [hx, hy] = p.turns % 2 ? [dp / 2, l / 2] : [l / 2, dp / 2];
        body(id(u), { type: 'box', min: [cx - hx, cy - hy, zb], max: [cx + hx, cy + hy, zb + h] }, basis);
      }
      const e = tank ? 0 : l / 2 - 0.15;
      const sc = cellOf(p.x + alg[0] * e, p.y + alg[1] * e);
      const rc = move(sc, nrm, 1);
      const up = st !== plant;
      const z = height(st, 0);
      const end = up ? zb : zb + h;
      const dir = up ? 1 : -1;
      const [S, R] = [(v: number) => pt(sc, v), (v: number) => pt(rc, v)];
      // Return: beside the supply, then back under (or over) the heater.
      const bend = end - dir * 0.05;
      const back = tank ? [R(end)] : [R(bend), pt(move(rc, alg, -1), bend), pt(move(sc, alg, -1), bend), pt(move(sc, alg, -1), end)];
      const [ts, tr] = [`${c.id}.ts${i}`, `${c.id}.tr${i}`];
      const [ps, pr]: [Port, Port] = [{ st, cell: sc, way: [S(z)], both: st === plant }, { st, cell: rc, way: [R(z)], both: st === plant }];
      setTee(ts, ps, S(z)); setTee(tr, pr, R(z));
      const [cv, bal] = [`${id(u)}.cv`, `${id(u)}.bal`];
      const far = up ? 0 : Math.max(0.15, (z - end) / 2);
      const [v0, v1] = [end - dir * (0.12 + far), end - dir * (0.06 + far)];
      ports.set(`${id(u)}|in`, S(end)); ports.set(`${id(u)}|out`, back[back.length - 1]!); ports.set(`${id(u)}|mid`, S(end));
      if (u.valve) { const [a, q] = inline(cv, S(v0), S(v1), 'to'); at.set(`${cv}|in`, { ...ps, way: [S(z), a] }); straight(cv, id(u), [q, S(end)]); }
      else at.set(`${id(u)}|in`, { ...ps, way: [S(z), S(end)] });
      if (u.balancing) { const [a, q] = inline(bal, R(v1), R(v0), 'from'); at.set(`${bal}|out`, { ...pr, way: [R(z), q] }); straight(id(u), bal, [...back].reverse().concat([a])); }
      else at.set(`${id(u)}|out`, { ...pr, way: [R(z), ...back] });
    });
  }

  // ---- Legs per storey. A pipe to another storey goes through its own place in the shaft. ----
  // Pipes run below the ceiling of the plant storey and in the floor of the others, so they meet the stair opening of that slab.
  const holes = stairHoles(design);
  const openings = (st: number) => holes.filter((h) => h.storey === (st === plant ? st + 1 : st)).map((h) => ({ i0: Math.floor((h.min[0] + ox) / CELL - 0.5), j0: Math.floor((h.min[1] + oy) / CELL - 0.5), i1: Math.ceil((h.max[0] + ox) / CELL + 0.5), j1: Math.ceil((h.max[1] + oy) / CELL + 0.5) }));
  const planes: Plane[] = b.storeys.map((s, st) => ({
    ...(openings(st).length && { open: openings(st) }),
    nx: Math.round(b.length / CELL), ny: Math.round(b.width / CELL), clear: design.rules.clearanceMm / 1000, fixed: [], legs: [],
    walls: wallsOf(b, s).map((w) => ({ dir: w.dir, at: Math.round(w.at / CELL), from: Math.round(w.from / CELL), to: Math.round(w.to / CELL) })),
  }));
  const shaft = b.shaft ? cellOf(b.shaft.x, b.shaft.y) : null;
  const lanes = new Map<string, { cell: Cell; from: number; to: number }>();
  const todo: { id: string; a: Port; z: Port; r: number; outside: boolean; lane?: Cell }[] = [];
  let lane = 0;
  for (const p of net.pipes.values()) {
    if (routes.has(p.id)) continue;
    const a = at.get(`${p.from.c}|${p.from.p}`);
    const z = at.get(`${p.to.c}|${p.to.p}`);
    if (!a || !z || a.st < 0 || z.st < 0) continue;
    const rad = sizes.pipes.get(p.id)!.size.od / 2000 + ins;
    const same = a.st === z.st && a.cell.i === z.cell.i && a.cell.j === z.cell.j;
    if (same) { routes.set(p.id, tidy([...[...a.way].reverse(), ...z.way])); continue; }
    const t = { id: p.id, a, z, r: rad, outside: p.from.c === 'gen' || p.to.c === 'gen' };
    if (a.st === z.st) { todo.push(t); continue; }
    if (!shaft) continue;
    const cell = { i: shaft.i + lane++, j: shaft.j };
    lanes.set(p.id, { cell, from: Math.min(a.st, z.st), to: Math.max(a.st, z.st) });
    todo.push({ ...t, lane: cell });
  }
  const fix = (st: number, f: Fixed) => planes[st]!.fixed.push(f);
  for (const { cell, from, to } of lanes.values()) for (let s = from; s <= to; s++) fix(s, { ...cell, r: 0.02, both: true });
  // Heat pumps on the roof: their two pipes pass every storey.
  if (b.outdoor?.roof) for (const e of ends) if (e.port.startsWith('gen|')) { const p = e.way[e.way.length - 1]!; b.storeys.forEach((_, s) => fix(s, { ...cellOf(p[0] + ox, p[1] + oy), r: 0.03, both: true })); }
  // Risers of air, sprinkler and water take their place in the slabs they pass.
  for (const x of b.services?.runs ?? []) {
    const no = storeyNo(x.storey);
    if (no < 0) continue;
    for (let i = 1; i < x.pts.length; i++) {
      const [p, q] = [x.pts[i - 1]!, x.pts[i]!];
      if (Math.abs(p[2] - q[2]) < 0.6) continue;
      const half = x.shape === 'pipe' || x.shape === 'round' ? [x.size[0] / 2000, x.size[0] / 2000] : [x.size[0] / 2000, x.size[1] / 2000];
      const [z0, z1] = [Math.min(p[2], q[2]) + levels[no]!, Math.max(p[2], q[2]) + levels[no]!];
      b.storeys.forEach((_, st) => {
        const z = height(st, 0);
        if (z < z0 - 0.1 || z > z1 + 0.1) return;
        const [u, v] = [cellOf(Math.min(p[0], q[0]) - half[0]! - 0.05, Math.min(p[1], q[1]) - half[1]! - 0.05), cellOf(Math.max(p[0], q[0]) + half[0]! + 0.05, Math.max(p[1], q[1]) + half[1]! + 0.05)];
        for (let k = u.i; k <= v.i; k++) for (let l = u.j; l <= v.j; l++) fix(st, { i: k, j: l, r: 0.02, both: true });
      });
    }
  }
  for (const t of todo) for (const p of [t.a, t.z]) fix(p.st, { ...p.cell, r: t.r, both: p.both });
  // Thick pipes first: they have the least choice.
  for (const t of [...todo].sort((p, q) => Number(q.outside) - Number(p.outside) || q.r - p.r)) {
    const leg = (id: string, a: Cell, z: Cell): Leg => ({ id, a, b: z, r: Math.round(t.r * 1e4) / 1e4, ...(t.outside && { outside: true }) });
    if (t.lane) { planes[t.a.st]!.legs.push(leg(`${t.id}~a`, t.a.cell, t.lane)); planes[t.z.st]!.legs.push(leg(`${t.id}~b`, t.lane, t.z.cell)); }
    else planes[t.a.st]!.legs.push(leg(t.id, t.a.cell, t.z.cell));
  }
  const lines = new Map<string, Vec3[]>();
  const forced = new Set<string>();
  planes.forEach((p, st) => {
    if (!p.legs.length) return;
    for (const x of routeStorey(p)) { lines.set(x.id, x.path.map((s) => pt(s, height(st, s.k)))); if (x.forced) forced.add(x.id.replace(/~[ab]$/, '')); }
  });
  for (const t of todo) {
    const mid = t.lane ? [...lines.get(`${t.id}~a`)!, ...lines.get(`${t.id}~b`)!] : lines.get(t.id)!;
    routes.set(t.id, tidy([...[...t.a.way].reverse(), ...mid, ...t.z.way]));
  }
  return { forced: [...forced], loops, passes: passes(design, net, sizes, routes) };
}

/**
 * Double meander: flow and return lie side by side, so both ends come back to the connection. They reach it in a strip
 * along the wall next to it. The length follows from area and pipe spacing; long loops are split.
 */
function loopOf([x, y, l, w]: [number, number, number, number], s: number, z: number, a: Vec3, b: Vec3): { line: Vec3[]; length: number; count: number } {
  const e = 0.15;
  const length = Math.max(0, l - 2 * e) * Math.max(0, w - 2 * e) / s;
  // Wall next to the connection; d counts from it into the room, t along it from the nearer corner.
  const to = [a[1] - y, x + l - a[0], y + w - a[1], a[0] - x];
  const side = to.indexOf(Math.min(...to));
  const [deep, wide] = side % 2 ? [l, w] : [w, l];
  const along = side % 2 ? a[1] - y : a[0] - x;
  const far = along > wide / 2;
  const pt = (d: number, t: number): Vec3 => { const u = far ? wide - t : t; return side === 0 ? [x + u, y + d, z] : side === 1 ? [x + l - d, y + u, z] : side === 2 ? [x + u, y + w - d, z] : [x + d, y + u, z]; };
  const from = (p: Vec3): [number, number] => { const u = side % 2 ? p[1] - y : p[0] - x; return [[p[1] - y, x + l - p[0], y + w - p[1], p[0] - x][side]!, far ? wide - u : u]; };
  const [d0, d1] = [Math.min(deep / 2, Math.max(from(a)[0], from(b)[0]) + 0.12), deep - e];
  const legs = Math.max(1, Math.floor((wide - 2 * e + s / 2) / (2 * s)));
  const run = (first: 0 | 1): [number, number][] => {
    const out: [number, number][] = [];
    for (let i = 0; i < legs; i++) {
      // Even legs lead away from the wall. The pipe nearer to the next leg turns earlier.
      const near = (i + first) % 2;
      const t = e + i * 2 * s + (near ? s : 0);
      const [start, end] = i % 2 ? [d1, d0] : [d0, d1];
      const gap = (k: number, at: number) => (k ? (at === d1 ? d1 - s : d0 + s) : at);
      out.push([i ? gap(near ? 0 : 1, start) : start, t], [i < legs - 1 ? gap(near, end) : end, t]);
    }
    return out;
  };
  const [p, q] = [from(a), from(b)];
  // The connection farther from the corner passes the other one on the side of the wall.
  const lead = (c: [number, number], other: [number, number], t: number): [number, number][] => { const d = c[1] > other[1] ? Math.max(0.1, Math.min(c[0], other[0]) - 0.08) : c[0]; return [c, [d, c[1]], [d, t]]; };
  const outer = p[1] > q[1];
  const [flow, back] = [run(outer ? 0 : 1), run(outer ? 1 : 0)];
  const line = [...lead(p, q, flow[0]![1]), ...flow, ...[...lead(q, p, back[0]![1]), ...back].reverse()].map(([d, t]) => pt(d, t));
  return { line: line.filter((v, k) => !k || Math.hypot(v[0] - line[k - 1]![0], v[1] - line[k - 1]![1]) > 0.004), length, count: Math.max(1, Math.ceil(length / LOOP.maxLength)) };
}

/** Drops repeated and collinear points. */
function tidy(pts: Vec3[]): Vec3[] {
  const out: Vec3[] = [];
  for (const p of pts) {
    const last = out[out.length - 1];
    if (last && Math.hypot(p[0] - last[0], p[1] - last[1], p[2] - last[2]) < 1e-4) continue;
    const prev = out[out.length - 2];
    if (last && prev) {
      const cross = [0, 1, 2].filter((k) => Math.abs(p[k]! - prev[k]!) > 1e-4).length <= 1 && [0, 1, 2].filter((k) => Math.abs(last[k]! - prev[k]!) > 1e-4).length <= 1;
      if (cross && [0, 1, 2].every((k) => (last[k]! - prev[k]!) * (p[k]! - last[k]!) >= 0)) out.pop();
    }
    out.push(p);
  }
  return out;
}

/** Where pipes pass walls and floors: core holes, sleeves and fire or sound sealing have to be planned there. */
function passes(design: Design, net: Network, sizes: Sizes, routes: Map<string, Vec3[]>): Pass[] {
  const b = design.building!;
  const { ox, oy, plant, levels } = frameOf(b);
  const out: Pass[] = [];
  const walls = b.storeys.map((s) => wallsOf(b, s));
  for (const [id, pts] of routes) {
    const pipe = net.pipes.get(id);
    if (!pipe) continue;
    const d = Math.round(sizes.pipes.get(id)!.size.od + 2 * design.rules.insulationMm);
    for (let n = 1; n < pts.length; n++) {
      const [p, q] = [pts[n - 1]!, pts[n]!];
      if (Math.abs(p[2] - q[2]) > 0.05) {
        for (let s = 1; s < b.storeys.length; s++) {
          const z = levels[s]! - b.storeys[s]!.buildUp - b.storeys[s]!.slab / 2;
          if (Math.min(p[2], q[2]) < z && Math.max(p[2], q[2]) > z) out.push({ pipe: id, through: 'floor', storey: b.storeys[s]!.id, at: [p[0], p[1], z], d });
        }
        continue;
      }
      const st = levels.findIndex((lv, i) => p[2] >= lv - (i ? b.storeys[i]!.buildUp : 0.3) && p[2] < lv + b.storeys[i]!.height + 0.01);
      // In the floor build-up pipes run under the inner walls.
      if (st < 0) continue;
      for (const w of walls[st]!) {
        if (st !== plant && !w.outer) continue;
        const k = w.dir ? 0 : 1;
        const o = k ? oy : ox;
        const v = w.dir ? p[1] + oy : p[0] + ox;
        const [lo, hi] = [Math.min(p[k]!, q[k]!) + o, Math.max(p[k]!, q[k]!) + o];
        if (lo < w.at && hi > w.at && v > w.from && v < w.to) { const c = [...p] as Vec3; c[k] = w.at - o; out.push({ pipe: id, through: w.outer ? 'outer' : 'wall', storey: b.storeys[st]!.id, at: c, d }); }
      }
    }
  }
  return out;
}

export const USE_ORDER: RoomUse[] = ['plant', 'storage', 'laundry', 'living', 'dining', 'kitchen', 'study', 'bedroom', 'bath', 'hall', 'garage', 'other', 'office', 'meeting', 'conference', 'reception', 'server', 'wc', 'hvac', 'fire', 'electric', 'packing', 'stairwell', 'lift'];
/** Building parts in plant coordinates, for the 3D view and the exports. A roof brings its own walls. */
export function shellOf(design: Design): { shape: AnyShape; kind: 'outer' | 'inner' | 'glass' | 'slab'; storey: number; /** Belongs to the roof storey. */ roof?: boolean }[] {
  const b = design.building!;
  const { ox, oy, levels } = frameOf(b);
  const roof = roofOf(design);
  const out: ReturnType<typeof shellOf> = [];
  const holes = stairHoles(design);
  /** Slab without the stairwell openings. */
  const slab = (min: Vec3, max: Vec3, st: number): Shape[] => {
    let parts: [number, number, number, number][] = [[min[0], min[1], max[0], max[1]]];
    for (const h of holes) if (h.storey === st) parts = parts.flatMap(([x0, y0, x1, y1]) => {
      const [a, b0, c, d] = [Math.max(x0, h.min[0]), Math.max(y0, h.min[1]), Math.min(x1, h.max[0]), Math.min(y1, h.max[1])];
      if (c - a < 1e-6 || d - b0 < 1e-6) return [[x0, y0, x1, y1]];
      return ([[x0, y0, x1, b0], [x0, d, x1, y1], [x0, b0, a, d], [c, b0, x1, d]] as [number, number, number, number][]).filter((q) => q[2] - q[0] > 1e-6 && q[3] - q[1] > 1e-6);
    });
    return parts.map((q) => ({ type: 'box', min: [q[0], q[1], min[2]], max: [q[2], q[3], max[2]] }));
  };
  b.storeys.forEach((s, i) => {
    if (!s.rooms.length) return;
    const z = levels[i]!;
    for (const shape of slab([-b.outerWall - ox, -b.outerWall - oy, z - (i ? s.buildUp + s.slab : 0.25)], [b.length + b.outerWall - ox, b.width + b.outerWall - oy, z - (i ? s.buildUp : 0)], i)) out.push({ kind: 'slab', storey: i, shape });
    if (roof?.roof.open && roof.storey === i) return;
    for (const w of wallPieces(b, s)) out.push({ kind: w.glass ? 'glass' : w.outer ? 'outer' : 'inner', storey: i, shape: { type: 'box', min: [w.min[0] - ox, w.min[1] - oy, w.min[2] + z - (i ? s.buildUp : 0) * (w.min[2] ? 0 : 1)], max: [w.max[0] - ox, w.max[1] - oy, w.max[2] + z] } });
  });
  return [...out, ...(roof?.walls ?? []).flatMap((w) => (w.kind === 'slab' && w.shape.type === 'box' ? slab(w.shape.min, w.shape.max, b.storeys.length).map((shape) => ({ ...w, shape })) : [w])).map((w) => ({ ...w, ...(!roof!.roof.open && { roof: true }) }))];
}
