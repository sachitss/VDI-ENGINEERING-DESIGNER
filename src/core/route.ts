/** Finds orthogonal pipe routes on one storey: a 0.1 m grid with two levels, so that crossings are possible. */
export const CELL = 0.1;
export interface Cell { i: number; j: number }
/** `r` = radius with insulation in m. `outside` = may leave the building. */
export interface Leg { id: string; a: Cell; b: Cell; r: number; outside?: boolean }
/** Grid cell taken by a riser or a connection. `both` = on both levels. */
export interface Fixed extends Cell { r: number; both: boolean }
export interface Plane {
  /** Size of the building in cells. */
  nx: number; ny: number;
  /** Wall axes in cells: a wall at x = c (dir 1) or y = c (dir 0), from … to. */
  walls: { dir: 0 | 1; at: number; from: number; to: number }[];
  clear: number;
  fixed: Fixed[];
  legs: Leg[];
  /** Stair openings, from … up to but not including, in cells. A pipe goes around them where there is a way. */
  open?: { i0: number; j0: number; i1: number; j1: number }[];
}
export interface Step extends Cell { k: 0 | 1 }
export interface Routed { id: string; path: Step[]; /** No free way was found; the route ignores the other pipes. */ forced: boolean }

/** Cells around the building that pipes to an outdoor unit may use. */
const MARGIN = 45;
const [MOVE, BEND, LEVEL, ALONG_WALL, OUT, STAIR] = [10, 28, 45, 14, 4, 600];
const DI = [1, -1, 0, 0];
const DJ = [0, 0, 1, -1];

const cache = new Map<string, Routed[]>();
/** Routing the same storey again costs nothing, e.g. after a change of a temperature. */
export function routeStorey(p: Plane): Routed[] {
  const key = JSON.stringify(p);
  const old = cache.get(key);
  if (old) return old;
  const out = compute(p);
  if (cache.size > 40) cache.delete(cache.keys().next().value!);
  cache.set(key, out);
  return out;
}

/** Pipes that find no way are routed first in the next attempt. */
function compute(p: Plane): Routed[] {
  let legs = p.legs;
  let best: Routed[] | null = null;
  let least = Infinity;
  for (let n = 0; n < 8; n++) {
    const out = attempt({ ...p, legs });
    const bad = new Set(out.filter((x) => x.forced).map((x) => x.id));
    if (bad.size < least) { least = bad.size; best = out; }
    if (!bad.size) break;
    legs = [...legs.filter((l) => bad.has(l.id)), ...legs.filter((l) => !bad.has(l.id))];
  }
  return best!;
}

function attempt(p: Plane): Routed[] {
  const nx = p.nx + 2 * MARGIN;
  const ny = p.ny + 2 * MARGIN;
  const size = nx * ny;
  const at = (c: Cell, k = 0) => k * size + (c.j + MARGIN) * nx + c.i + MARGIN;
  /** Radius of the pipe that holds a cell, 0 = free. */
  const held = new Float32Array(2 * size);
  /** Bit 1 = beside a wall in x direction, bit 2 = beside a wall in y direction. */
  const wall = new Uint8Array(size);
  for (const w of p.walls) for (let n = w.from; n < w.to; n++) for (const s of [-1, 0]) {
    const c = w.dir ? { i: w.at + s, j: n } : { i: n, j: w.at + s };
    if (c.i >= -MARGIN && c.j >= -MARGIN && c.i < p.nx + MARGIN && c.j < p.ny + MARGIN) wall[at(c)]! |= w.dir ? 2 : 1;
  }
  const stair = new Uint8Array(size);
  for (const o of p.open ?? []) for (let i = Math.max(0, o.i0); i < Math.min(p.nx, o.i1); i++) for (let j = Math.max(0, o.j0); j < Math.min(p.ny, o.j1); j++) stair[at({ i, j })] = 1;
  const inside = (i: number, j: number) => i >= 0 && j >= 0 && i < p.nx && j < p.ny;
  const hold = (c: Cell, k: number, r: number) => { const n = at(c, k); held[n] = Math.max(held[n]!, r); };
  for (const f of p.fixed) { hold(f, 0, f.r); if (f.both) hold(f, 1, f.r); }

  const states = 2 * size * 5;
  const cost = new Int32Array(states);
  const from = new Int32Array(states);
  const heap = new Heap();

  const find = (leg: Leg, ignore: boolean): Step[] | null => {
    cost.fill(0x7fffffff);
    heap.clear();
    const [start, goal] = [at(leg.a), at(leg.b)];
    const free = (n: number) => {
      if (ignore || n === start || n === goal) return true;
      if (held[n]) return false;
      // A thick pipe also keeps its neighbours away.
      for (const d of [1, -1, nx, -nx]) { const m = n + d; if (m !== start && m !== goal && held[m]! && held[m]! + leg.r + p.clear > CELL + 1e-6) return false; }
      return true;
    };
    const guess = (i: number, j: number) => (Math.abs(i - leg.b.i) + Math.abs(j - leg.b.j)) * MOVE;
    for (let d = 0; d < 4; d++) { cost[start * 5 + d] = 0; from[start * 5 + d] = -1; heap.push(start * 5 + d, guess(leg.a.i, leg.a.j)); }
    while (heap.size) {
      const s = heap.pop();
      const n = Math.floor(s / 5);
      const dir = s % 5;
      if (n === goal) {
        const out: Step[] = [];
        for (let x = s; x >= 0; x = from[x]!) { const c = Math.floor(x / 5); const k = c >= size ? 1 : 0; const q = c - k * size; out.push({ i: (q % nx) - MARGIN, j: Math.floor(q / nx) - MARGIN, k }); }
        return out.reverse();
      }
      const k = n >= size ? 1 : 0;
      const q = n - k * size;
      const [i, j] = [(q % nx) - MARGIN, Math.floor(q / nx) - MARGIN];
      const g = cost[s]!;
      if (heap.last > g + guess(i, j)) continue;
      const go = (m: number, d: number, extra: number, h: number) => { const x = m * 5 + d; const c = g + extra; if (c < cost[x]!) { cost[x] = c; from[x] = s; heap.push(x, c + h); } };
      for (let d = 0; d < 4; d++) {
        const [a, b] = [i + DI[d]!, j + DJ[d]!];
        if (a < -MARGIN + 1 || b < -MARGIN + 1 || a > p.nx + MARGIN - 2 || b > p.ny + MARGIN - 2) continue;
        const isIn = inside(a, b);
        if (!isIn && !leg.outside) continue;
        const m = at({ i: a, j: b }, k);
        if (!free(m)) continue;
        const along = wall[at({ i: a, j: b })]! & (d < 2 ? 1 : 2) ? ALONG_WALL : 0;
        go(m, d, MOVE + along + (stair[at({ i: a, j: b })] ? STAIR : 0) + (isIn ? 0 : OUT) + (dir < 4 && dir !== d ? BEND : 0) + (k ? 1 : 0), guess(a, b));
      }
      const m = n + (k ? -size : size);
      if (free(m) && dir < 4) go(m, 4, LEVEL, guess(i, j));
    }
    return null;
  };

  return p.legs.map((leg) => {
    let path = find(leg, false);
    const forced = !path;
    path ??= find(leg, true) ?? [{ ...leg.a, k: 0 }, { ...leg.b, k: 0 }];
    for (const c of path) hold(c, c.k, leg.r);
    return { id: leg.id, path, forced };
  });
}

/** Binary heap of states with their estimated total cost. */
class Heap {
  private s: number[] = [];
  private c: number[] = [];
  last = 0;
  get size() { return this.s.length; }
  clear() { this.s.length = 0; this.c.length = 0; }
  push(state: number, cost: number) {
    const { s, c } = this;
    let i = s.length;
    s.push(state); c.push(cost);
    while (i) { const up = (i - 1) >> 1; if (c[up]! <= cost) break; s[i] = s[up]!; c[i] = c[up]!; i = up; }
    s[i] = state; c[i] = cost;
  }
  pop(): number {
    const { s, c } = this;
    const top = s[0]!;
    this.last = c[0]!;
    const state = s.pop()!;
    const cost = c.pop()!;
    const n = s.length;
    if (n) {
      let i = 0;
      for (;;) { let k = 2 * i + 1; if (k >= n) break; if (k + 1 < n && c[k + 1]! < c[k]!) k++; if (c[k]! >= cost) break; s[i] = s[k]!; c[i] = c[k]!; i = k; }
      s[i] = state; c[i] = cost;
    }
    return top;
  }
}
