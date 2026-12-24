import type { Vec3 } from './geometry';
import type { Override, P3, ProductShape, ProductSnapshot, ShapePort } from './model';

type Box = NonNullable<ProductShape['box']>;
const dot = (a: P3, b: P3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const sub = (a: P3, b: P3): P3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];

/** Exact for whole quarter turns. */
export const cosSin = (turns: number): readonly [number, number] => (Number.isInteger(turns) ? ([[1, 0], [0, 1], [-1, 0], [0, -1]] as const)[((turns % 4) + 4) % 4]! : [Math.cos((turns * Math.PI) / 2), Math.sin((turns * Math.PI) / 2)]);

/** Connections of a standing product in the room. `base` is the middle of its underside, `turns` are quarter turns seen from above, also parts of one. */
export function placeJoints(ports: ShapePort[], box: Box, base: Vec3, turns: number): { at: Vec3; dir: Vec3 }[] {
  const [cos, sin] = cosSin(turns);
  // Product coordinates look at the front, the plan looks from above: y changes its sign.
  const spin = ([x, y, z]: P3): Vec3 => [x * cos + y * sin, x * sin - y * cos, z];
  return ports.map((p) => {
    const q = spin([p.o[0] - (box.min[0] + box.max[0]) / 2, p.o[1] - (box.min[1] + box.max[1]) / 2, p.o[2] - box.min[2]]);
    return { at: base.map((v, k) => v + q[k]! / 1000) as Vec3, dir: spin(p.d).map((v) => Math.round(v * 1e6) / 1e6 + 0) as Vec3 };
  });
}

/** A tank as the manufacturer drew it, in mm: diameter, height, and where its upright axis stands in the product coordinates. */
export interface TankBody { d: number; h: number; axis: [number, number]; base: number }

/**
 * Body of a tank from the drawing of its product. Connections on opposite sides mark the axis; without them it is the middle of
 * the envelope. The smaller side of the envelope is the diameter, because connections and handles stick out on the other one.
 */
export function tankBody(product: ProductSnapshot | undefined): TankBody | null {
  const s = product?.shape;
  if (!s?.box) return null;
  const { min, max } = s.box;
  const [l, w, h] = [0, 1, 2].map((k) => max[k]! - min[k]!) as [number, number, number];
  if (Math.min(l, w) < 100 || h < 100) return null;
  const pair = sideJoints(s.ports);
  return { d: Math.min(l, w), h, axis: pair ? [pair.x, pair.y] : [(min[0] + max[0]) / 2, (min[1] + max[1]) / 2], base: min[2] };
}

/** Highest and lowest pair of connections that look left and right, as buffer tanks have them. */
export function sideJoints(ports: ShapePort[]): { x: number; y: number; reach: number; high: number; low: number } | null {
  const [left, right] = [ports.filter((p) => p.d[0] < -0.9), ports.filter((p) => p.d[0] > 0.9)];
  const both = left.filter((p) => right.some((q) => Math.abs(q.o[2] - p.o[2]) < 5 && Math.abs(q.o[1] - p.o[1]) < 5));
  if (both.length < 2) return null;
  const z = both.map((p) => p.o[2]);
  const end = right.find((q) => Math.abs(q.o[2] - both[0]!.o[2]) < 5)!;
  return { x: (both[0]!.o[0] + end.o[0]) / 2, y: both[0]!.o[1], reach: (end.o[0] - both[0]!.o[0]) / 2, high: Math.max(...z), low: Math.min(...z) };
}

/** Air and flue gas pipes sit inside each other at the top: an inlet and an outlet on one upright axis. */
const inFlue = (p: ShapePort, all: ShapePort[]) => p.d[2] > 0.9 && all.some((q) => q !== p && q.flow !== p.flow && q.d[2] > 0.9 && Math.hypot(q.o[0] - p.o[0], q.o[1] - p.o[1]) < 5);

/**
 * Supply and return connection of a generator. The data name the flow direction of a connection but not what flows, so with
 * several of them the first of each direction is taken and marked as a guess until the engineer chooses.
 */
export function heatingJoints(o: Override | undefined): { out: number; in: number; sure: boolean } | null {
  const ports = o?.product?.shape?.box && o.product.shape.ports;
  if (!ports) return null;
  const of = (flow: 'in' | 'out') => ports.flatMap((p, i) => (p.flow === flow && !inFlue(p, ports) ? [i] : []));
  const [s, r] = [of('out'), of('in')];
  const known = s.length > 0 && r.length > 0;
  // Some data give no direction at all.
  const open = ports.flatMap((p, i) => (p.flow === '' ? [i] : []));
  if (!s.length) s.push(...open.filter((i) => i !== o.joints?.in));
  if (!r.length) r.push(...open.filter((i) => i !== (o.joints?.out ?? s[0])));
  const pick = (own: number | undefined, list: number[]) => (own !== undefined && ports[own] ? own : list[0]);
  const [a, b] = [pick(o.joints?.out, s), pick(o.joints?.in, r)];
  if (a === undefined || b === undefined || a === b) return null;
  return { out: a, in: b, sure: (known || !!o.joints) && (s.length === 1 || o.joints?.out !== undefined) && (r.length === 1 || o.joints?.in !== undefined) };
}

/** Third connection of a three-way valve in m: distance from the first connection along the axis, and out to the side. */
export function branchAt(shape: ProductShape | undefined): { along: number; out: number } | null {
  const x = shape?.axis;
  if (!x?.branch) return null;
  const v = sub(x.b, x.a);
  const l = Math.sqrt(dot(v, v));
  const u: P3 = [v[0] / l, v[1] / l, v[2] / l];
  const same = (p: P3, q: P3) => Math.abs(p[0] - q[0]) + Math.abs(p[1] - q[1]) + Math.abs(p[2] - q[2]) < 0.01;
  const third = shape!.ports.find((p) => !same(p.o, x.a) && !same(p.o, x.b) && Math.abs(dot(p.d, u)) < 0.1);
  if (!third) return null;
  const at = sub(third.o, x.a);
  const [along, out] = [dot(at, u) / 1000, dot(at, x.branch) / 1000];
  return out > 0.001 ? { along, out } : null;
}
