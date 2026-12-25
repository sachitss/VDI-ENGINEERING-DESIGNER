import { boxes } from './arrange';
import { frameOf } from './building';
import type { Solution } from './engine';
import type { Vec3 } from './geometry';
import type { Building, HouseRoom, Opening } from './model';
import { rangeOf, typeOf } from './openings';
import type { P2 } from './solid';
import { stairsOf, type Stairway } from './stairs';

/**
 * Way of a camera through the house: round the outside, in through the front door, from room to room through the doors,
 * up the stairs and through the services. Plant coordinates, metres. The way avoids walls, stairs, heaters and devices.
 */
export interface Pose { eye: Vec3; /** Direction of sight in the plan, radians, and upwards. */ yaw: number; pitch: number }
export interface Take {
  id: string;
  kind: 'outside' | 'storey' | 'services';
  storey?: number;
  seconds: number;
  /** Poses in equal steps of time. */
  poses: Pose[];
  /** Room that the camera is in, from this second on. */
  rooms: { from: number; room: string }[];
  /** Doors that stand open. */
  doors: string[];
}
export interface WalkOptions { /** Walking speed, m/s. */ speed: number; eye: number; /** Turn round once in every room. */ look: boolean; /** Seconds of the flight round the house. */ orbit: number; /** On storeys with many rooms visit one of several equal rooms. */ short?: boolean }
/** From this number of rooms a storey is walked in short form. */
export const MANY_ROOMS = 12;
/** Rooms of one kind have the same use, the same name without its number and the same size. */
export const kindOf = (r: HouseRoom) => `${r.use}|${r.name.replace(/[\d.]+/g, '').trim()}|${r.l.toFixed(1)}|${r.w.toFixed(1)}`;
/** Storeys with the same rooms as one below: index, and the index of that one. */
export function likeBelow(b: Building): Map<number, number> {
  const seen = new Map<string, number>();
  const out = new Map<number, number>();
  b.storeys.forEach((s, i) => { if (!s.rooms.length) return; const k = s.rooms.map((r) => `${kindOf(r)}|${r.x.toFixed(1)}|${r.y.toFixed(1)}`).sort().join('\n'); const first = seen.get(k); if (first === undefined) seen.set(k, i); else out.set(i, first); });
  return out;
}
export const WALK: WalkOptions = { speed: 1.1, eye: 1.6, look: true, orbit: 14 };
/** Poses per second. */
export const RATE = 10;
const STEP = 0.1;
/** Half the width a person needs. */
const BODY = 0.24;
/** Turning, radians per second. */
const TURN = (48 * Math.PI) / 180;

/** Free floor of one storey as squares of 10 cm. */
interface Floor { w: number; h: number; x0: number; y0: number; free: Uint8Array; room: Int16Array; rooms: HouseRoom[]; cost: Float32Array }
const cell = (f: Floor, p: P2): number => { const [i, j] = [Math.floor((p[0] - f.x0) / STEP), Math.floor((p[1] - f.y0) / STEP)]; return i < 0 || j < 0 || i >= f.w || j >= f.h ? -1 : j * f.w + i; };
const middle = (f: Floor, c: number): P2 => [f.x0 + ((c % f.w) + 0.5) * STEP, f.y0 + (Math.floor(c / f.w) + 0.5) * STEP];

function floorOf(s: Solution, storey: number, stairs: Stairway[]): Floor {
  const b = s.design.building!;
  const st = b.storeys[storey]!;
  const { ox, oy, levels } = frameOf(b);
  const pad = 2;
  const [w, h] = [Math.ceil((b.length + 2 * pad) / STEP), Math.ceil((b.width + 2 * pad) / STEP)];
  const f: Floor = { w, h, x0: -ox - pad, y0: -oy - pad, free: new Uint8Array(w * h), room: new Int16Array(w * h).fill(-1), rooms: st.rooms, cost: new Float32Array(w * h).fill(1) };
  const each = (x0: number, y0: number, x1: number, y1: number, g: (c: number) => void) => {
    for (let j = Math.max(0, Math.ceil((y0 - f.y0) / STEP - 0.5)); j < h && f.y0 + (j + 0.5) * STEP <= y1; j++) for (let i = Math.max(0, Math.ceil((x0 - f.x0) / STEP - 0.5)); i < w && f.x0 + (i + 0.5) * STEP <= x1; i++) g(j * w + i);
  };
  const wall = b.innerWall / 2 + BODY;
  st.rooms.forEach((r, n) => {
    each(r.x - ox, r.y - oy, r.x + r.l - ox, r.y + r.w - oy, (c) => { f.room[c] = n; });
    each(r.x - ox + wall, r.y - oy + wall, r.x + r.l - ox - wall, r.y + r.w - oy - wall, (c) => { f.free[c] = 1; });
    // Near the walls it is slower, so the way keeps to the middle.
    each(r.x - ox, r.y - oy, r.x + r.l - ox, r.y + r.w - oy, (c) => { const p = middle(f, c); const d = Math.min(p[0] - (r.x - ox), r.x + r.l - ox - p[0], p[1] - (r.y - oy), r.y + r.w - oy - p[1]); f.cost[c] = 1 + 2 * Math.max(0, 0.8 - d); });
  });
  const block = (min: readonly number[], max: readonly number[], more = BODY) => each(min[0]! - more, min[1]! - more, max[0]! + more, max[1]! + more, (c) => { f.free[c] = 0; });
  const z = levels[storey]!;
  for (const x of boxes(s.design, s.geo).values()) if (x.min[2] < z + 1.85 && x.max[2] > z + 0.12) block(x.min, x.max);
  for (const i of b.items) if (i.storey === st.id) { const [a, c] = i.turns % 2 ? [i.size[1] / 2000, i.size[0] / 2000] : [i.size[0] / 2000, i.size[1] / 2000]; block([i.x - ox - a, i.y - oy - c], [i.x - ox + a, i.y - oy + c]); }
  for (const x of s.extras) if (x.storey === storey && x.trade !== 'opening' && x.trade !== 'stair' && x.clash === 'body') for (const q of x.shapes) if (q.type === 'box' && q.min[2] < z + 1.85 && q.max[2] > z + 0.12) block(q.min, q.max);
  for (const x of stairs) if (x.from === storey) block(x.min, x.max); else if (x.to === storey && x.hole) block(x.hole.min, x.hole.max, 0.1);
  // Doors: the way leads through the middle of the opening.
  for (const o of st.openings) if (o.kind === 'door') {
    const [deep, half] = [(o.x < 0.06 || o.y < 0.06 || o.x > b.length - 0.06 || o.y > b.width - 0.06 ? b.outerWall : b.innerWall) + BODY + 0.12, Math.max(0.06, o.width / 2 - 0.32)];
    each(o.x - ox - (o.dir ? deep : half), o.y - oy - (o.dir ? half : deep), o.x - ox + (o.dir ? deep : half), o.y - oy + (o.dir ? half : deep), (c) => { f.free[c] = 1; });
  }
  // Foot and exit of the stairs.
  for (const x of stairs) {
    const [a, c, u, v] = [x.walk[0]!, x.walk[1]!, x.walk[x.walk.length - 1]!, x.walk[x.walk.length - 2]!];
    const lane = (p: P2, q: P2) => { const l = Math.hypot(q[0] - p[0], q[1] - p[1]) || 1; for (let t = 0; t <= 0.75; t += 0.05) { const m: P2 = [p[0] + ((p[0] - q[0]) / l) * t, p[1] + ((p[1] - q[1]) / l) * t]; const at = cell(f, m); if (at >= 0 && f.room[at]! >= 0) each(m[0] - 0.15, m[1] - 0.15, m[0] + 0.15, m[1] + 0.15, (k) => { f.free[k] = 1; }); } };
    if (x.from === storey) lane(a, c);
    if (x.to === storey) lane(u, v);
  }
  return f;
}

/** Shortest ways from one square to all others (Dijkstra with a heap). */
function spread(f: Floor, from: number): { far: Float64Array; back: Int32Array } {
  const far = new Float64Array(f.free.length).fill(Infinity);
  const back = new Int32Array(f.free.length).fill(-1);
  const heap: [number, number][] = [[0, from]];
  far[from] = 0;
  const pop = () => {
    const top = heap[0]!;
    const end = heap.pop()!;
    if (heap.length) { let i = 0; heap[0] = end; for (;;) { let m = i; for (const k of [2 * i + 1, 2 * i + 2]) if (k < heap.length && heap[k]![0] < heap[m]![0]) m = k; if (m === i) break; [heap[i], heap[m]] = [heap[m]!, heap[i]!]; i = m; } }
    return top;
  };
  const push = (x: [number, number]) => { heap.push(x); let i = heap.length - 1; while (i) { const p = (i - 1) >> 1; if (heap[p]![0] <= heap[i]![0]) break; [heap[i], heap[p]] = [heap[p]!, heap[i]!]; i = p; } };
  while (heap.length) {
    const [d, c] = pop();
    if (d > far[c]!) continue;
    const [x, y] = [c % f.w, Math.floor(c / f.w)];
    for (let j = -1; j <= 1; j++) for (let i = -1; i <= 1; i++) {
      if ((!i && !j) || x + i < 0 || y + j < 0 || x + i >= f.w || y + j >= f.h) continue;
      const n = c + j * f.w + i;
      if (!f.free[n] || (i && j && (!f.free[c + i] || !f.free[c + j * f.w]))) continue;
      const e = d + (i && j ? 1.414 : 1) * f.cost[n]!;
      if (e < far[n]!) { far[n] = e; back[n] = c; push([e, n]); }
    }
  }
  return { far, back };
}
/** Nearest free square, at most a metre away. */
function near(f: Floor, p: P2): number {
  let best = -1, d = 1;
  for (let c = 0; c < f.free.length; c++) if (f.free[c] && f.room[c]! >= 0) { const m = middle(f, c); const q = Math.hypot(m[0] - p[0], m[1] - p[1]); if (q < d) { d = q; best = c; } }
  return best;
}
/** Leaves out the corners of a way that can be cut without touching anything. */
function straight(f: Floor, line: P2[]): P2[] {
  const clear = (a: P2, b: P2) => { const l = Math.hypot(b[0] - a[0], b[1] - a[1]); for (let t = 0; t <= l; t += STEP / 2) { const c = cell(f, [a[0] + ((b[0] - a[0]) * t) / l, a[1] + ((b[1] - a[1]) * t) / l]); if (c < 0 || !f.free[c]) return false; } return true; };
  const out: P2[] = [line[0]!];
  let i = 0;
  while (i < line.length - 1) { let k = Math.min(line.length - 1, i + 25); while (k > i + 1 && !clear(line[i]!, line[k]!)) k--; out.push(line[k]!); i = k; }
  return out;
}

const turnTo = (from: number, to: number): number => ((((to - from) % (2 * Math.PI)) + 3 * Math.PI) % (2 * Math.PI)) - Math.PI;

/** Collects poses in time. */
class Track {
  raw: { p: Vec3; yaw: number; pitch: number }[] = [];
  rooms: { from: number; room: string }[] = [];
  constructor(private o: WalkOptions) {}
  get yaw() { return this.raw[this.raw.length - 1]?.yaw ?? 0; }
  start(p: Vec3, yaw: number) { this.raw.push({ p, yaw, pitch: 0 }); }
  enter(room: string) { if (this.rooms.at(-1)?.room !== room) this.rooms.push({ from: this.raw.length / RATE, room }); }
  turn(by: number, pitch = -0.08) {
    const n = Math.max(1, Math.round((Math.abs(by) / TURN) * RATE));
    const last = this.raw[this.raw.length - 1]!;
    const from = last.yaw;
    for (let i = 1; i <= n; i++) this.raw.push({ p: last.p, yaw: from + (by * i) / n, pitch: pitch * Math.sin((Math.PI * i) / n) });
  }
  hold(seconds: number) { const l = this.raw[this.raw.length - 1]!; for (let i = 0; i < seconds * RATE; i++) this.raw.push({ ...l }); }
  /** Walks along points; looks where the way leads. */
  go(line: Vec3[], where?: (p: Vec3) => string | null, speed = this.o.speed) {
    const len = [0];
    for (let i = 1; i < line.length; i++) len.push(len[i - 1]! + Math.hypot(...line[i]!.map((v, k) => v - line[i - 1]![k]!)));
    const all = len[len.length - 1]!;
    if (all < 0.05) return;
    const at = (d: number): Vec3 => { const x = Math.min(Math.max(d, 0), all); let i = 1; while (i < line.length - 1 && len[i]! < x) i++; const t = (x - len[i - 1]!) / (len[i]! - len[i - 1]! || 1); return line[i]!.map((v, k) => line[i - 1]![k]! + (v - line[i - 1]![k]!) * t) as Vec3; };
    const toward = (d: number) => { const [p, q] = [at(Math.min(d, all - 0.1)), at(Math.min(d + 1, all))]; return Math.atan2(q[1] - p[1], q[0] - p[0]); };
    const first = turnTo(this.yaw, toward(0));
    if (Math.abs(first) > 0.5) this.turn(first, 0);
    let yaw = this.yaw;
    for (let d = speed / RATE; d < all + speed / RATE; d += speed / RATE) {
      const p = at(d);
      yaw += turnTo(yaw, toward(d));
      const q = at(Math.min(d + 1, all));
      this.raw.push({ p, yaw, pitch: Math.max(-0.35, Math.min(0.35, Math.atan2(q[2] - p[2], 1.3))) });
      const r = where?.(p);
      if (r) this.enter(r);
    }
  }
  /** Rounds corners and changes of speed: each pose becomes the mean of its neighbours. */
  poses(): Pose[] {
    let list = this.raw;
    for (const n of [4, 3]) list = list.map((_, i) => {
      const own = Array.from({ length: 2 * n + 1 }, (__, k) => list[Math.min(list.length - 1, Math.max(0, i + k - n))]!);
      const mean = (g: (x: (typeof own)[number]) => number) => own.reduce((a, x) => a + g(x), 0) / own.length;
      return { p: [mean((x) => x.p[0]), mean((x) => x.p[1]), mean((x) => x.p[2])] as Vec3, yaw: mean((x) => x.yaw), pitch: mean((x) => x.pitch) };
    });
    const r = (v: number) => Math.round(v * 1e4) / 1e4;
    return list.map((x) => ({ eye: x.p.map(r) as Vec3, yaw: r(x.yaw), pitch: r(x.pitch) }));
  }
}

/** Tangent of half the picture, across and upwards, of a 16:9 picture from outside. */
const SPREAD = Math.tan((20 * Math.PI) / 180) * 1.2;
/** Distance from the middle of a box at which all of it is in the picture, with a small margin. `a` is the direction, `up` the height of the eye as an angle. */
export function distanceFor(box: { min: Vec3; max: Vec3 }, a: number, up: number): number {
  const ahead: Vec3 = [-Math.cos(a) * Math.cos(up), -Math.sin(a) * Math.cos(up), -Math.sin(up)];
  const side: Vec3 = [-Math.sin(a), Math.cos(a), 0];
  const top: Vec3 = [-Math.cos(a) * Math.sin(up), -Math.sin(a) * Math.sin(up), Math.cos(up)];
  const half = box.min.map((v, k) => (box.max[k]! - v) / 2) as Vec3;
  const dot = (p: Vec3, q: Vec3) => p[0] * q[0] + p[1] * q[1] + p[2] * q[2];
  let r = 0;
  for (const i of [-1, 1]) for (const j of [-1, 1]) for (const k of [-1, 1]) {
    const c: Vec3 = [i * half[0], j * half[1], k * half[2]];
    r = Math.max(r, Math.abs(dot(c, side)) / SPREAD - dot(c, ahead), (Math.abs(dot(c, top)) / SPREAD) * (16 / 9) - dot(c, ahead));
  }
  return r * 0.99;
}
/** Eye outside a box that looks at its middle. */
export function outsidePose(box: { min: Vec3; max: Vec3 }, a: number, up: number, r = distanceFor(box, a, up)): Pose {
  const mid = box.min.map((v, k) => (v + box.max[k]!) / 2) as Vec3;
  return { eye: [mid[0] + r * Math.cos(a) * Math.cos(up), mid[1] + r * Math.sin(a) * Math.cos(up), mid[2] + r * Math.sin(up)], yaw: a + Math.PI, pitch: -up };
}

/** One full circle around a box at a rising height. */
export function orbitTake(id: string, kind: 'outside' | 'services', box: { min: Vec3; max: Vec3 }, seconds: number): Take {
  // One distance for the whole circle, so that the house does not grow and shrink.
  const r = Math.max(...Array.from({ length: 24 }, (_, i) => distanceFor(box, (i * Math.PI) / 12, 0.4)));
  const n = Math.max(2, Math.round(seconds * RATE));
  return { id, kind, seconds: n / RATE, doors: [], rooms: [], poses: Array.from({ length: n + 1 }, (_, i): Pose => {
    const t = i / n;
    // Slow at the start and at the end.
    const e = t < 0.1 ? (t * t) / 0.2 : t > 0.9 ? 0.9 - (1 - t) ** 2 / 0.2 : t - 0.05;
    const a = Math.PI * 0.35 + (e / 0.9) * 2 * Math.PI;
    const up = 0.22 + 0.33 * Math.sin(Math.PI * t);
    return outsidePose(box, a, up, r);
  }) };
}

export interface Walk { takes: Take[]; /** Rooms that the way does not reach. */ missed: { storey: number; room: string }[] }
export function walkOf(s: Solution, box: { min: Vec3; max: Vec3 }, o: WalkOptions = WALK): Walk {
  const b = s.design.building;
  const takes: Take[] = [];
  const missed: Walk['missed'] = [];
  if (!b) return { takes: [orbitTake('outside', 'outside', box, o.orbit)], missed };
  const { ox, oy, levels, plant } = frameOf(b);
  takes.push(orbitTake('outside', 'outside', box, o.orbit));
  const stairs = stairsOf(s.design).filter((x) => x.to < b.storeys.length);
  const used = b.storeys.map((x, i) => ({ x, i })).filter(({ x }) => x.rooms.length);
  const isFront = (q: Opening) => q.kind === 'door' && (q.x < 0.06 || q.y < 0.06 || q.x > b.length - 0.06 || q.y > b.width - 0.06);
  const entry = used.find(({ x }) => x.openings.some((q) => isFront(q) && typeOf(q) === 'front')) ?? used.find(({ i }) => i > plant) ?? used[0];
  if (!entry) return { takes, missed };
  // Ground floor, upwards, then the cellar with the technical room.
  const order = [...used.filter(({ i }) => i >= entry.i), ...used.filter(({ i }) => i < entry.i).reverse()];
  let arrive: { p: P2; yaw: number } | null = null;
  for (const [n, { x: st, i }] of order.entries()) {
    const f = floorOf(s, i, stairs);
    const track = new Track(o);
    const z = levels[i]!;
    const eye = z + Math.min(o.eye, st.height - 0.35);
    const name = (p: Vec3) => { const c = cell(f, [p[0], p[1]]); const r = c >= 0 ? f.room[c]! : -1; return r >= 0 ? st.rooms[r]!.id : null; };
    let here = -1;
    const front = i === entry.i ? st.openings.find((q) => isFront(q) && typeOf(q) === 'front') ?? st.openings.find(isFront) : undefined;
    if (front) {
      const side = (front.dir ? front.x : front.y) < 0.06 ? 1 : -1;
      const m: P2 = [front.x - ox, front.y - oy];
      const out = (k: number): Vec3 => (front.dir ? [m[0] + side * k, m[1], eye] : [m[0], m[1] + side * k, eye]);
      const yaw = Math.atan2(front.dir ? 0 : side, front.dir ? side : 0);
      const inner = out(b.outerWall + 0.6);
      here = near(f, [inner[0], inner[1]]);
      if (here >= 0) { const h = middle(f, here); track.start(out(-4.5), yaw); track.hold(0.6); track.go([out(-4.5), out(0.2), [h[0], h[1], eye]], name); }
    }
    if (here < 0) {
      // Where a stair arrives or starts, otherwise the hall or the largest room.
      const own = arrive ?? (() => { const q = stairs.find((x) => x.from === i); if (!q) return null; const [a, c] = [q.walk[0]!, q.walk[1]!]; const l = Math.hypot(c[0] - a[0], c[1] - a[1]) || 1; return { p: [a[0] - ((c[0] - a[0]) / l) * 0.5, a[1] - ((c[1] - a[1]) / l) * 0.5] as P2, yaw: Math.atan2(a[1] - c[1], a[0] - c[0]) }; })();
      if (own) here = near(f, own.p);
      if (here < 0) { const r = st.rooms.find((q) => q.use === 'hall') ?? [...st.rooms].sort((p, q) => q.l * q.w - p.l * p.w)[0]!; for (const k of [r, ...st.rooms]) { here = near(f, [k.x + k.l / 2 - ox, k.y + k.w / 2 - oy]); if (here >= 0) break; } }
      if (here < 0) { missed.push(...st.rooms.map((r) => ({ storey: i, room: r.id }))); continue; }
      const h = middle(f, here);
      track.start([h[0], h[1], eye], own?.yaw ?? 0);
      const r = name([h[0], h[1], eye]);
      if (r) track.enter(r);
      track.hold(0.8);
    }
    arrive = null;
    /** Standing place of a room: free, near the middle. */
    const spots = new Map<number, number>();
    const reach = spread(f, here).far;
    for (let c = 0; c < f.free.length; c++) {
      const r = f.room[c]!;
      if (r < 0 || !f.free[c] || reach[c] === Infinity) continue;
      const m = middle(f, c);
      const q = st.rooms[r]!;
      const d = Math.hypot(m[0] - (q.x + q.l / 2 - ox), m[1] - (q.y + q.w / 2 - oy));
      const old = spots.get(r);
      if (old === undefined) { spots.set(r, c); continue; }
      const k = middle(f, old);
      if (d < Math.hypot(k[0] - (q.x + q.l / 2 - ox), k[1] - (q.y + q.w / 2 - oy))) spots.set(r, c);
    }
    st.rooms.forEach((r, k) => { if (!spots.has(k)) missed.push({ storey: i, room: r.id }); });
    const path = (to: number) => { const { back } = spread(f, here); const line: P2[] = []; for (let c = to; c >= 0; c = c === here ? -1 : back[c]!) line.push(middle(f, c)); return straight(f, line.reverse()).map((p): Vec3 => [p[0], p[1], eye]); };
    const left = new Set(spots.keys());
    if (o.short && st.rooms.length >= MANY_ROOMS) { const seen = new Set<string>(); st.rooms.forEach((r, k) => { if (left.has(k) && (seen.size === seen.add(kindOf(r)).size)) left.delete(k); }); }
    while (left.size) {
      const { far } = spread(f, here);
      // The technical room comes last in the cellar: it is what the visit leads to.
      const rank = (r: number) => far[spots.get(r)!]! + (st.rooms[r]!.use === 'plant' ? 1e4 : 0);
      const next = [...left].sort((p, q) => rank(p) - rank(q))[0]!;
      left.delete(next);
      const to = spots.get(next)!;
      if (to !== here) track.go(path(to), name);
      here = to;
      const m = middle(f, here);
      const r = name([m[0], m[1], eye]);
      if (r) track.enter(r);
      const use = st.rooms[next]!.use;
      if (o.look && (use !== 'hall' || st.rooms.length === 1)) track.turn(2 * Math.PI, use === 'plant' ? -0.22 : -0.1); else track.hold(0.3);
    }
    const up = stairs.find((x) => x.from === i && order[n + 1]?.i === x.to);
    if (up) {
      const foot = near(f, up.walk[0]!);
      if (foot >= 0 && spread(f, here).far[foot]! < Infinity) {
        if (foot !== here) track.go(path(foot), name);
        const len = [0];
        up.walk.forEach((p, k) => { if (k) len.push(len[k - 1]! + Math.hypot(p[0] - up.walk[k - 1]![0], p[1] - up.walk[k - 1]![1])); });
        const m = middle(f, foot);
        track.go([[m[0], m[1], eye], ...up.walk.map((p, k): Vec3 => [p[0], p[1], eye + (up.height * len[k]!) / len[len.length - 1]!])], undefined, o.speed * 0.75);
        const [e, d] = [up.walk[up.walk.length - 1]!, up.walk[up.walk.length - 2]!];
        const l = Math.hypot(e[0] - d[0], e[1] - d[1]) || 1;
        arrive = { p: [e[0] + ((e[0] - d[0]) / l) * 0.4, e[1] + ((e[1] - d[1]) / l) * 0.4], yaw: Math.atan2(e[1] - d[1], e[0] - d[0]) };
      }
    }
    const poses = track.poses();
    // Doors that the camera passes stand open.
    const doors = st.openings.filter((q) => q.kind === 'door' && poses.some((p) => Math.hypot(p.eye[0] - (q.x - ox), p.eye[1] - (q.y - oy)) < Math.max(0.5, q.width / 2) && p.eye[2] < z + rangeOf(q)[1])).map((q) => q.id);
    takes.push({ id: `storey${i}`, kind: 'storey', storey: i, seconds: (poses.length - 1) / RATE, poses, rooms: track.rooms, doors });
  }
  takes.push(orbitTake('services', 'services', box, o.orbit));
  return { takes, missed };
}

/** Pose at a second, between the stored ones. */
export function poseAt(t: Take, second: number): Pose {
  const x = Math.min(Math.max(second * RATE, 0), t.poses.length - 1);
  const [i, k] = [Math.floor(x), x % 1];
  const [a, b] = [t.poses[i]!, t.poses[Math.min(i + 1, t.poses.length - 1)]!];
  const mix = (p: number, q: number) => p + (q - p) * k;
  return { eye: a.eye.map((v, j) => mix(v, b.eye[j]!)) as Vec3, yaw: mix(a.yaw, b.yaw), pitch: mix(a.pitch, b.pitch) };
}
/** Second of a stay in a room at which the camera looks along the longest free way inside it. */
export function bestSecond(t: Take, r: HouseRoom, ox: number, oy: number, from: number, to: number): number {
  let [best, at] = [-1, (from + to) / 2];
  for (let q = from + 0.3; q < to - 0.3; q += 0.2) {
    const { eye, yaw } = poseAt(t, q);
    const [x, y, c, s] = [eye[0] + ox - r.x, eye[1] + oy - r.y, Math.cos(yaw), Math.sin(yaw)];
    if (x < 0 || y < 0 || x > r.l || y > r.w) continue;
    const far = Math.min(c > 1e-6 ? (r.l - x) / c : c < -1e-6 ? -x / c : Infinity, s > 1e-6 ? (r.w - y) / s : s < -1e-6 ? -y / s : Infinity);
    if (far > best) [best, at] = [far, q];
  }
  return at;
}
export const roomIn = (t: Take, second: number): string | null => [...t.rooms].reverse().find((r) => r.from <= second)?.room ?? null;
