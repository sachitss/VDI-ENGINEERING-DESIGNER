import type { Drawing, DrawingLayer } from '../../core/model';
import { guessUnit, isWall } from '../../core/drawing';
import { uid } from '../../core/template';

/** More points than this make the plan slow; what exceeds it is left out and named. */
export const LIMIT = 1_500_000;
export type RawLayer = DrawingLayer;

/** Extent of the bulk of the lines. A forgotten line far away must not shrink the drawing to a dot. */
export function bulk(lines: number[][]): [number, number, number, number] | null {
  const boxes: [number, number, number, number][] = [];
  for (const q of lines) {
    let [a, b, c, d] = [Infinity, Infinity, -Infinity, -Infinity];
    for (let i = 0; i < q.length; i += 2) { const x = q[i]!, y = q[i + 1]!; if (x < a) a = x; if (x > c) c = x; if (y < b) b = y; if (y > d) d = y; }
    boxes.push([a, b, c, d]);
  }
  if (!boxes.length) return null;
  const range = (k: 0 | 1) => {
    const mid = boxes.map((b) => (b[k]! + b[k + 2]!) / 2).sort((x, y) => x - y);
    const q = (f: number) => mid[Math.min(mid.length - 1, Math.floor(f * mid.length))]!;
    const w = q(0.95) - q(0.05);
    // A quarter more on both sides still belongs to it.
    return w > 0 && mid.length > 20 ? [q(0.05) - 1.5 * w, q(0.95) + 1.5 * w] as const : [-Infinity, Infinity] as const;
  };
  const [rx, ry] = [range(0), range(1)];
  const inside = boxes.filter((b) => { const [x, y] = [(b[0] + b[2]) / 2, (b[1] + b[3]) / 2]; return x >= rx[0] && x <= rx[1] && y >= ry[0] && y <= ry[1]; });
  const out: [number, number, number, number] = [Infinity, Infinity, -Infinity, -Infinity];
  for (const b of inside) { if (b[0] < out[0]) out[0] = b[0]; if (b[1] < out[1]) out[1] = b[1]; if (b[2] > out[2]) out[2] = b[2]; if (b[3] > out[3]) out[3] = b[3]; }
  return out;
}

/** Direction that most of the line length follows, against the axes. */
export function slantOf(lines: number[][]): number {
  const bins = new Float64Array(900);
  let all = 0;
  const each = (f: (deg: number, len: number) => void) => { for (const q of lines) for (let i = 2; i < q.length; i += 2) { const [dx, dy] = [q[i]! - q[i - 2]!, q[i + 1]! - q[i - 1]!]; const len = Math.hypot(dx, dy); if (len) f((((Math.atan2(dy, dx) * 180) / Math.PI) % 90 + 90) % 90, len); } };
  // Short pieces belong to curves and letters.
  each((deg, len) => { bins[Math.round(deg * 10) % 900]! += len * len; all += len * len; });
  const near = (i: number) => bins[(i + 899) % 900]! + bins[i]! + bins[(i + 1) % 900]!;
  let best = 0;
  for (let i = 1; i < 900; i++) if (near(i) > near(best)) best = i;
  if (near(best) < 0.25 * all) return 0;
  let [sum, w] = [0, 0];
  each((deg, len) => { let d = deg - best / 10; if (d > 45) d -= 90; if (d < -45) d += 90; if (Math.abs(d) < 0.15) { sum += d * len * len; w += len * len; } });
  let a = best / 10 + (w ? sum / w : 0);
  if (a > 45) a -= 90;
  return Math.abs(a) < 0.02 ? 0 : Math.round(a * 1000) / 1000;
}

/** Moves the drawing to its own origin, rounds it, and finds unit, extent, walls and direction. */
export function finish(o: { file: string; name: string; kind: Drawing['kind']; layers: RawLayer[]; said: number | null; notes: Drawing['notes']; spaces?: Drawing['spaces']; level?: Drawing['level']; /** Common zero point of the storeys of one file. */ origin?: [number, number] }): Drawing | null {
  let points = 0;
  let cut = 0;
  const kept = o.layers.map((l) => ({ ...l, lines: l.lines.filter((q) => { if (q.length < 4 || !q.every(Number.isFinite)) return false; if (points + q.length / 2 > LIMIT) { cut++; return false; } points += q.length / 2; return true; }) })).filter((l) => l.lines.length || l.texts?.length);
  const visible = kept.filter((l) => !l.off);
  const box = bulk((visible.some((l) => l.lines.length) ? visible : kept).flatMap((l) => l.lines));
  if (!box) return null;
  const size = Math.max(box[2] - box[0], box[3] - box[1]) || 1;
  const step = 10 ** (Math.floor(Math.log10(size)) - 5);
  const digits = Math.max(0, Math.round(-Math.log10(step)));
  const r = (v: number) => Number(v.toFixed(digits));
  const [ox, oy] = o.origin ?? [r(box[0]), r(box[1])];
  const shift = (q: number[]) => {
    const out: number[] = [];
    for (let i = 0; i < q.length; i += 2) { const [x, y] = [r(q[i]! - ox), r(q[i + 1]! - oy)]; const n = out.length; if (!n || out[n - 2] !== x || out[n - 1] !== y) out.push(x, y); }
    return out;
  };
  const layers = kept.map((l): DrawingLayer => ({
    name: l.name, colour: l.colour, ...(l.off && { off: true }), lines: l.lines.map(shift).filter((q) => q.length >= 4),
    ...(l.texts?.length && { texts: l.texts.filter((t) => Number.isFinite(t.x + t.y + t.h) && t.text.trim()).map((t) => ({ x: r(t.x - ox), y: r(t.y - oy), h: r(t.h) || step, turn: Math.round(t.turn * 10) / 10, text: t.text })) }),
  }));
  const wall = layers.filter((l) => !l.off && isWall(l)).flatMap((l) => l.lines);
  const walls = bulk(wall);
  const { unit, sure } = o.kind === 'ifc' ? { unit: o.said ?? 1, sure: true } : guessUnit(size, o.said);
  return {
    id: uid('dr'), file: o.file, name: o.name, kind: o.kind, unit, sure, origin: [ox, oy], box: [r(box[0] - ox), r(box[1] - oy), r(box[2] - ox), r(box[3] - oy)],
    // Walls that make up only a corner of the drawing are a legend or a detail.
    ...(walls && Math.max(walls[2] - walls[0], walls[3] - walls[1]) > size / 4 && { walls }),
    slant: slantOf(wall.length ? wall : layers.filter((l) => !l.off).flatMap((l) => l.lines)), layers,
    ...(o.spaces?.length && { spaces: o.spaces.map((s) => ({ name: s.name, pts: shift(s.pts) })) }), ...(o.level && { level: o.level }),
    notes: [...o.notes, ...(cut ? [['cut', cut] as [ 'cut', number]] : [])],
  };
}

/** Joins single pieces that meet end to end and drops points inside straight lines. */
export function chain(segments: [number, number, number, number][], eps: number): number[][] {
  const key = (x: number, y: number) => `${Math.round(x / eps)},${Math.round(y / eps)}`;
  const at = new Map<string, number[]>();
  segments.forEach((s, i) => { for (const k of [key(s[0], s[1]), key(s[2], s[3])]) { const l = at.get(k); if (l) l.push(i); else at.set(k, [i]); } });
  const used = new Uint8Array(segments.length);
  const out: number[][] = [];
  segments.forEach((s, i) => {
    if (used[i]) return;
    used[i] = 1;
    let line = [s[0], s[1], s[2], s[3]];
    for (let turn = 0; turn < 2; turn++) {
      for (;;) {
        const [x, y] = line.slice(-2) as [number, number];
        const next = at.get(key(x, y))?.find((j) => !used[j]);
        if (next === undefined) break;
        used[next] = 1;
        const q = segments[next]!;
        if (key(q[0], q[1]) === key(x, y)) line.push(q[2], q[3]); else line.push(q[0], q[1]);
      }
      if (!turn) { const back: number[] = []; for (let k = line.length - 2; k >= 0; k -= 2) back.push(line[k]!, line[k + 1]!); line = back; }
    }
    // A closed line should not start in the middle of a straight side.
    const n = line.length;
    if (n > 6 && key(line[0]!, line[1]!) === key(line[n - 2]!, line[n - 1]!)) {
      const at = (k: number) => [line[2 * k]!, line[2 * k + 1]!] as const;
      const count = n / 2 - 1;
      let far = 0;
      for (let k = 1; k < count; k++) if (Math.hypot(at(k)[0] - at(0)[0], at(k)[1] - at(0)[1]) > Math.hypot(at(far)[0] - at(0)[0], at(far)[1] - at(0)[1])) far = k;
      line = Array.from({ length: count + 1 }, (_, k) => at((far + k) % count)).flat();
    }
    out.push(straight(line, eps));
  });
  return out;
}
function straight(q: number[], eps: number): number[] {
  const out = [q[0]!, q[1]!];
  for (let i = 2; i < q.length - 2; i += 2) {
    const [ax, ay] = out.slice(-2) as [number, number];
    const [bx, by, cx, cy] = [q[i]!, q[i + 1]!, q[i + 2]!, q[i + 3]!];
    const len = Math.hypot(cx - ax, cy - ay);
    const off = len ? Math.abs((cx - ax) * (by - ay) - (cy - ay) * (bx - ax)) / len : Infinity;
    const ahead = (bx - ax) * (cx - bx) + (by - ay) * (cy - by) >= 0;
    if (off > eps || !ahead) out.push(bx, by);
  }
  out.push(q[q.length - 2]!, q[q.length - 1]!);
  return out;
}
