import type { Body, Shape, Vec3 } from './geometry';
import type { Design, Network, Place } from './model';

/** Own positions of plant components. The layout places everything first; a component with an own position is then set down there, and only its pipes follow. */
interface Hull { min: Vec3; max: Vec3 }
/** Where a component stands now, whether by the layout or by the engineer. */
export interface Spot extends Place { box: Hull; own: boolean }

const K = [0, 1, 2] as const;
type K3 = typeof K[number];
const v3 = (f: (k: K3) => number): Vec3 => [f(0), f(1), f(2)];
const add = (a: Vec3, b: Vec3, n = 1): Vec3 => v3((k) => a[k] + b[k] * n);

/** First tilted around the own y axis, then turned seen from above, both in quarter turns. */
export function rotate(p: Vec3, turns: number, tilt = 0): Vec3 {
  let [x, y, z] = p;
  for (let i = 0; i < tilt; i++) [x, z] = [z, -x];
  for (let i = 0; i < turns; i++) [x, y] = [-y, x];
  return [x || 0, y || 0, z || 0];
}

export const hullOf = (s: Shape): Hull => (s.type === 'box' ? { min: s.min, max: s.max } : {
  // Across its axis a cylinder reaches its radius, along the axis only its ends.
  min: v3((k) => Math.min(s.a[k], s.b[k]) - (s.a[k] === s.b[k] ? s.r : 0)),
  max: v3((k) => Math.max(s.a[k], s.b[k]) + (s.a[k] === s.b[k] ? s.r : 0)),
});

const map = (s: Shape, f: (p: Vec3) => Vec3): Shape => {
  if (s.type === 'cyl') return { ...s, a: f(s.a), b: f(s.b) };
  const [a, b] = [f(s.min), f(s.max)];
  return { type: 'box', min: v3((k) => Math.min(a[k], b[k])), max: v3((k) => Math.max(a[k], b[k])) };
};

/** Standing equipment is held at its underside, everything else at its centre, so that another product size keeps the pipe axis or the floor. */
const stands = (kind: string) => kind === 'generator' || kind === 'separator' || kind === 'indoor';

/** Direction in which a pipe leaves each connection, before the component is turned. */
function outward(kind: string, port: string, flow: Vec3): Vec3 {
  if (kind === 'generator') return [1, 0, 0];
  if (kind === 'separator') return port.startsWith('p') ? [-1, 0, 0] : [1, 0, 0];
  if (kind === 'headerS' || kind === 'headerR') return port === 'in' || port === 'out' ? [-1, 0, 0] : [0, 0, 1];
  if (kind === 'indoor') return port === 'in' ? [0, 0, 1] : [1, 0, 0];
  if (port === 'byp') return [0, -1, 0];
  if (port === 'b') return [1, 0, 0];
  return port === 'out' ? flow : v3((k) => -flow[k] || 0);
}

/** Sets components with an own position down there, together with their connections. */
export function settle(design: Design, net: Network, bodies: Body[], ports: Map<string, Vec3>, fixed: (id: string) => boolean): { spots: Map<string, Spot>; dirs: Map<string, Vec3> } {
  const spots = new Map<string, Spot>();
  const dirs = new Map<string, Vec3>();
  for (const c of net.components.values()) {
    const own = bodies.filter((b) => b.comp === c.id);
    if (!own.length) continue;
    const { min, max } = hullOf(own[0]!.shape);
    const base: Vec3 = [(min[0] + max[0]) / 2, (min[1] + max[1]) / 2, stands(c.kind) ? min[2] : (min[2] + max[2]) / 2];
    const p = fixed(c.id) ? undefined : design.places?.[c.id];
    const [turns, tilt] = [p?.turns ?? 0, p?.tilt ?? 0];
    if (p) {
      const go = (q: Vec3): Vec3 => add(p.at, rotate(add(q, base, -1), turns, tilt));
      for (const b of own) b.shape = map(b.shape, go);
      for (const [k, q] of ports) if (k.startsWith(`${c.id}|`)) ports.set(k, go(q));
    }
    const s = own[0]!.shape;
    const flow: Vec3 = s.type === 'cyl' ? v3((k) => Math.sign(Math.round((s.b[k] - s.a[k]) * 1e4))) : [1, 0, 0];
    for (const k of ports.keys()) if (k.startsWith(`${c.id}|`)) {
      const port = k.slice(c.id.length + 1);
      // The flow of a turned part is already read from its turned body.
      const plain = s.type === 'cyl' && c.kind !== 'separator' && !c.kind.startsWith('header') && port !== 'byp' && port !== 'b';
      dirs.set(k, plain ? outward(c.kind, port, flow) : rotate(outward(c.kind, port, flow), turns, tilt));
    }
    if (!fixed(c.id)) spots.set(c.id, { at: p ? p.at : base, turns, tilt, box: hullOf(s), own: !!p });
  }
  return { spots, dirs };
}

interface Obstacle { box: Hull }
/** End of a pipe: place and direction away from the connection. */
export interface End { at: Vec3; dir: Vec3 }

const ORDERS: K3[][] = [[0, 1, 2], [0, 2, 1], [1, 0, 2], [1, 2, 0], [2, 0, 1], [2, 1, 0]];
const STUBS = [0, 0.08, 0.2, 0.4];
const [ELBOW, SIDEWAYS, WRONG, HIT] = [0.15, 0.6, 5, 3];
/** Ends that differ less than this count as in line. */
const SAME = 0.003;

/**
 * Orthogonal pipe between two connections: short, with few elbows, leaving both ends straight and passing
 * around other parts where a simple way exists. What is left over is found by the clash test.
 */
export function connect(a: End, b: End, r: number, obstacles: Obstacle[], room: Design['room']): Vec3[] {
  const ways: { pts: Vec3[]; cost: number }[] = [];
  const seen = new Set<string>();
  const reach = obstacles.map((o) => o.box);
  const take = (list: Vec3[]) => {
    const pts: Vec3[] = [];
    for (const p of list) {
      const last = pts[pts.length - 1];
      if (last && K.every((k) => Math.abs(p[k] - last[k]) < 1e-6)) continue;
      const before = pts[pts.length - 2];
      // Three points in one direction become two; a way back stays and is refused below.
      if (before && K.filter((k) => Math.abs(p[k] - before[k]) > 1e-6).length === 1 && K.some((k) => (p[k] - last![k]) * (last![k] - before[k]) > 1e-12)) pts.pop();
      pts.push(p);
    }
    if (pts.length < 2) return;
    const key = pts.map((p) => p.map((v) => v.toFixed(3)).join()).join(';');
    if (seen.has(key)) return;
    seen.add(key);
    let cost = (pts.length - 2) * ELBOW;
    let old: Vec3 | null = null;
    for (let i = 1; i < pts.length; i++) {
      const way = v3((k) => pts[i]![k] - pts[i - 1]![k]);
      cost += Math.abs(way[0]) + Math.abs(way[1]) + Math.abs(way[2]);
      const dot = (d: Vec3) => K.reduce<number>((s, k) => s + Math.sign(Math.abs(way[k]) < 1e-6 ? 0 : way[k]) * d[k], 0);
      if (i === 1) { const q = dot(a.dir); cost += q < 0 ? WRONG : q ? 0 : SIDEWAYS; }
      if (i === pts.length - 1) { const q = -dot(b.dir); cost += q < 0 ? WRONG : q ? 0 : SIDEWAYS; }
      if (old && dot(old) < 0) cost += WRONG;
      old = v3((k) => Math.sign(Math.abs(way[k]) < 1e-6 ? 0 : way[k]));
    }
    ways.push({ pts, cost });
  };
  const hits = (s: Vec3, e: Vec3): number => {
    const box = hullOf({ type: 'cyl', a: s, b: e, r });
    let n = 0;
    for (const o of reach) if (K.every((k) => box.min[k] < o.max[k] - 0.002 && box.max[k] > o.min[k] + 0.002)) n++;
    return n;
  };
  const near = (p: Vec3, q: Vec3): Vec3 => v3((k) => (Math.abs(p[k] - q[k]) < SAME ? q[k] : p[k]));
  // A difference of a few millimetres is no reason for two elbows: the pipe then runs from one end to the other.
  const goal = near(b.at, a.at);
  // Most connections of a moved group are straight and free: no search is needed then.
  const axis = K.filter((k) => Math.abs(goal[k] - a.at[k]) > 1e-6);
  if (axis.length === 1) {
    const s = Math.sign(goal[axis[0]!] - a.at[axis[0]!]);
    if (a.dir[axis[0]!] * s > 0.5 && b.dir[axis[0]!] * s < -0.5 && !hits(a.at, goal)) return [a.at, b.at];
  }
  for (const sa of STUBS) for (const sb of STUBS) {
    const p = add(a.at, a.dir, sa);
    const q = add(goal, b.dir, sb);
    const walk = (from: Vec3, to: Vec3, order: readonly K3[]): Vec3[] => { let at = from; return order.map((k) => { at = v3((i) => (i === k ? to[i] : at[i])); return at; }); };
    for (const o of ORDERS) take([a.at, p, ...walk(p, q, o), goal]);
    for (const k of K) {
      const [low, high] = [Math.min(p[k], q[k]), Math.max(p[k], q[k])];
      const rest: K3[] = K.filter((i) => i !== k);
      for (const v of [(low + high) / 2, low - 0.3, high + 0.3, low - 0.7, high + 0.7]) for (const o of [rest, [...rest].reverse()]) {
        const side = v3((i) => (i === k ? v : p[i]));
        take([a.at, p, side, ...walk(side, v3((i) => (i === k ? v : q[i])), o), q, goal]);
      }
    }
  }
  const size: Vec3 = [room.length, room.width, room.height];
  const outside = (p: Vec3) => K.some((k) => p[k] < r - 1e-6 && Math.min(a.at[k], b.at[k]) >= r - 1e-6) || K.some((k) => p[k] > size[k] - r + 1e-6 && Math.max(a.at[k], b.at[k]) <= size[k] - r + 1e-6);
  let best: { pts: Vec3[]; cost: number } | null = null;
  for (const w of ways.sort((x, y) => x.cost - y.cost)) {
    if (best && w.cost >= best.cost) break;
    let cost = w.cost;
    for (let i = 1; i < w.pts.length && (!best || cost < best.cost); i++) {
      const [s, e] = [w.pts[i - 1]!, w.pts[i]!];
      cost += HIT * hits(s, e);
      if (i < w.pts.length - 1 && outside(e)) cost += HIT;
    }
    if (!best || cost < best.cost) best = { pts: w.pts, cost };
  }
  const pts = best?.pts ?? [a.at, add(a.at, a.dir, 0.001)];
  // The last point is the connection itself, also when it is a hair off the straight line.
  if (best) pts[pts.length - 1] = b.at;
  return pts;
}
