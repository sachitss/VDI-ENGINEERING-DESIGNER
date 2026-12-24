import type { Vec3 } from './geometry';
import { cosSin } from './joints';
import { prism, type AnyShape } from './solid';
import type { P3, ProductShape, ShapeLevel, Solid } from './model';

export interface Extent { min: P3; max: P3 }
const cross = (a: P3, b: P3): P3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const box = (x0: number, x1: number, y0: number, y1: number, z0: number, z1: number): P3[] => [x0, x1].flatMap((x) => [y0, y1].flatMap((y) => [z0, z1].map((z): P3 => [x, y, z])));
const pairs = (l: number[]) => Array.from({ length: l.length >> 1 }, (_, i): [number, number] => [l[2 * i]!, l[2 * i + 1]!]);

/** Points whose hull holds a block in its own coordinates; the same block rules as the drawing in `ui/solids.ts`. */
function points(s: Solid): P3[] {
  const [a = 0, b = 0, c = 0, d = 0, e = 0, f = 0, g = 0] = s.p;
  const rod = (l: number, r: number) => box(0, l, -r, r, -r, r);
  switch (s.t) {
    case 'QUAD': return box(0, a, 0, b, 0, c);
    case 'ZYLI': return rod(a, Math.abs(b));
    case 'KEGL': return rod(a, Math.max(Math.abs(b), Math.abs(c)));
    case 'KUGL': return box(-a, a, -a, a, -a, a);
    case 'RURO': return rod(b, Math.abs(c));
    case 'VKNT': return rod(a, Math.abs(b) / Math.cos(Math.PI / Math.max(3, Math.round(c) || 6)));
    case 'DREI': return box(0, a, 0, b, 0, c);
    case 'REKA': return box(0, b, 0, c, 0, d);
    case 'RERU': return [...box(0, 0, -d / 2, d / 2, -c / 2, c / 2), ...box(b, b, f - e, f + e, g - e, g + e)];
    case 'TOBO': return Array.from({ length: 13 }, (_, i) => (a * Math.PI * i) / 180 / 12).flatMap((w) => [b - c, b + c].flatMap((r) => [-c, c].map((z): P3 => [r * Math.sin(w), b - r * Math.cos(w), z])));
    case 'TRAN': return pairs(s.loops![0]!).flatMap(([x, y]): P3[] => [[x, y, 0], [x + a * (d || 0), y + b * (d || 0), c * (d || 0)]]);
    case 'ROTA': {
      const n = Math.hypot(a, b, c);
      if (!n) return [];
      const u: P3 = [a / n, b / n, c / n];
      const turn = ((g || 360) * Math.PI) / 180;
      return pairs(s.loops![0]!).flatMap(([x, y]) => {
        const v: P3 = [x - d, y - e, -f];
        const w = cross(u, v);
        const along = u[0] * v[0] + u[1] * v[1] + u[2] * v[2];
        return Array.from({ length: 25 }, (_, i): P3 => { const [q, h] = [Math.cos((turn * i) / 24), Math.sin((turn * i) / 24)]; return [0, 1, 2].map((k) => [d, e, f][k]! + v[k]! * q + w[k]! * h + u[k]! * along * (1 - q)) as P3; });
      });
    }
  }
}

const cache = new WeakMap<ShapeLevel, Extent[] | null>();
/** Blocks of the catalogue that are not drawn. */
export const undrawn = (shape: ProductShape | undefined): number => { const l = [shape?.fine, shape?.coarse].find((x) => x?.solids.length); return l ? l.formulas + Object.values(l.omitted).reduce((a, n) => a + n, 0) : 0; };
/** Up to this share of blocks may be missing; the finding names their number. */
const SHARE = 0.05;
/** Box of every drawn block in product coordinates (mm). Null if too much is not drawn, so that the drawing proves nothing. */
export function partBoxes(shape: ProductShape | undefined): Extent[] | null {
  const level = [shape?.fine, shape?.coarse].find((l) => l?.solids.length);
  if (!level) return null;
  const known = cache.get(level);
  if (known !== undefined) return known;
  const out: Extent[] = [];
  for (const s of level.solids) {
    const list = points(s);
    if (!list.length) continue;
    const z = cross(s.x, s.y);
    const at = list.map((p) => [0, 1, 2].map((k) => s.o[k]! + p[0] * s.x[k]! + p[1] * s.y[k]! + p[2] * z[k]!));
    out.push({ min: [0, 1, 2].map((k) => Math.min(...at.map((p) => p[k]!))) as P3, max: [0, 1, 2].map((k) => Math.max(...at.map((p) => p[k]!))) as P3 });
  }
  const whole = out.length > 0 && undrawn(shape) <= SHARE * out.length && out.every((b) => [...b.min, ...b.max].every(Number.isFinite));
  cache.set(level, whole ? out : null);
  return whole ? out : null;
}

/** How far the drawn blocks reach out of the envelope of the same product, mm. */
export const beyond = (parts: Extent[], hull: Extent): number => Math.max(0, ...parts.flatMap((p) => [0, 1, 2].flatMap((k) => [hull.min[k]! - p.min[k]!, p.max[k]! - hull.max[k]!])));

/** The blocks in the room. `base` is the middle of the underside of the envelope, `turns` are quarter turns seen from above. */
export function placeParts(parts: Extent[], hull: Extent, base: Vec3, turns: number): AnyShape[] {
  const [cos, sin] = cosSin(turns);
  const [cx, cy] = [(hull.min[0] + hull.max[0]) / 2, (hull.min[1] + hull.max[1]) / 2];
  // Product coordinates look at the front, the plan looks from above: y changes its sign.
  const spin = (x: number, y: number, z: number): Vec3 => [base[0] + ((x - cx) * cos + (y - cy) * sin) / 1000, base[1] + ((x - cx) * sin - (y - cy) * cos) / 1000, base[2] + (z - hull.min[2]) / 1000];
  return parts.map(({ min, max }) => {
    if (!Number.isInteger(turns)) {
      const flat = ([[min[0], min[1]], [max[0], min[1]], [max[0], max[1]], [min[0], max[1]]] as const).map(([x, y]) => { const q = spin(x, y, 0); return [q[0], q[1]] as [number, number]; });
      const body = prism(flat, spin(0, 0, min[2])[2], Math.max(spin(0, 0, max[2])[2], spin(0, 0, min[2])[2] + 1e-4));
      if (body) return body;
    }
    const [p, q] = [spin(...min), spin(...max)];
    return { type: 'box', min: p.map((v, k) => Math.min(v, q[k]!)) as Vec3, max: p.map((v, k) => Math.max(v, q[k]!)) as Vec3 };
  });
}
