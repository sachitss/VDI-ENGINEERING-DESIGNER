import { frameOf } from '../core/building';
import type { Solution } from '../core/engine';
import type { Shape, Vec3 } from '../core/geometry';
import { LOOP, shellOf } from '../core/house';

/** The whole model as plain solids for CAD programs that read no building data. Millimetres, right-handed, z up. */
export type MeshLayer = 'SUPPLY' | 'RETURN' | 'INSULATION' | 'EQUIPMENT' | 'HEATER' | 'LOOP' | 'WALL' | 'SLAB' | 'GLASS' | 'PRODUCT';
export interface Mesh { layer: MeshLayer; name: string; points: Vec3[]; /** Convex polygons as point numbers, seen from outside. */ faces: number[][] }
const COLOUR: Record<MeshLayer, [index: number, rgb: Vec3]> = {
  SUPPLY: [1, [0.78, 0.25, 0.18]], RETURN: [5, [0.18, 0.41, 0.7]], INSULATION: [9, [0.87, 0.9, 0.91]], EQUIPMENT: [3, [0.36, 0.5, 0.53]], HEATER: [30, [0.95, 0.95, 0.93]],
  LOOP: [31, [0.91, 0.64, 0.49]], WALL: [8, [0.79, 0.82, 0.83]], SLAB: [252, [0.7, 0.74, 0.75]], GLASS: [4, [0.7, 0.85, 0.93]], PRODUCT: [6, [0.44, 0.53, 0.57]],
};

// The design counts y from the back wall into the room; other programs expect the mirrored, right-handed axes.
const mm = (p: readonly number[]): Vec3 => [Math.round(p[0]! * 1e5) / 100, Math.round(-p[1]! * 1e5) / 100, Math.round(p[2]! * 1e5) / 100];

function solid(s: Shape, sides: number): Pick<Mesh, 'points' | 'faces'> {
  if (s.type === 'box') {
    const [a, b] = [s.min, s.max];
    const points = ([[a[0], b[1], a[2]], [b[0], b[1], a[2]], [b[0], a[1], a[2]], [a[0], a[1], a[2]], [a[0], b[1], b[2]], [b[0], b[1], b[2]], [b[0], a[1], b[2]], [a[0], a[1], b[2]]] as Vec3[]).map(mm);
    return { points, faces: [[3, 2, 1, 0], [4, 5, 6, 7], [0, 1, 5, 4], [1, 2, 6, 5], [2, 3, 7, 6], [3, 0, 4, 7]] };
  }
  const [a, b] = [mm(s.a), mm(s.b)];
  const r = s.r * 1000;
  const len = Math.hypot(b[0] - a[0], b[1] - a[1], b[2] - a[2]) || 1;
  const w = a.map((v, k) => (b[k]! - v) / len) as Vec3;
  const h: Vec3 = Math.abs(w[2]) > 0.9 ? [1, 0, 0] : [0, 0, 1];
  const cross = (p: Vec3, q: Vec3): Vec3 => [p[1] * q[2] - p[2] * q[1], p[2] * q[0] - p[0] * q[2], p[0] * q[1] - p[1] * q[0]];
  const u0 = cross(h, w);
  const n = Math.hypot(...u0);
  const u = u0.map((v) => v / n) as Vec3;
  const v = cross(w, u);
  const ring = (c: Vec3) => Array.from({ length: sides }, (_, i): Vec3 => { const t = (i / sides) * 2 * Math.PI; return [0, 1, 2].map((k) => Math.round((c[k]! + r * (Math.cos(t) * u[k]! + Math.sin(t) * v[k]!)) * 100) / 100) as Vec3; });
  const faces: number[][] = [Array.from({ length: sides }, (_, i) => sides - 1 - i), Array.from({ length: sides }, (_, i) => sides + i)];
  for (let i = 0; i < sides; i++) { const j = (i + 1) % sides; faces.push([i, j, sides + j, sides + i]); }
  return { points: [...ring(a), ...ring(b)], faces };
}

export function meshes(s: Solution, name: (id: string) => string, o: { shell?: boolean; loops?: boolean; insulation?: boolean; sides?: number } = {}): Mesh[] {
  const { shell = true, loops = true, insulation = false, sides = 12 } = o;
  const out: Mesh[] = [];
  const add = (layer: MeshLayer, label: string, shape: Shape, n = sides) => out.push({ layer, name: label, ...solid(shape, n) });
  for (const [id, r] of s.geo.routes) {
    const p = s.net.pipes.get(id);
    if (!p) continue;
    const rad = s.sizes.pipes.get(id)!.size.od / 2000;
    for (let i = 1; i < r.length; i++) {
      add(p.side === 's' ? 'SUPPLY' : 'RETURN', name(id), { type: 'cyl', a: r[i - 1]!, b: r[i]!, r: rad });
      if (insulation) add('INSULATION', name(id), { type: 'cyl', a: r[i - 1]!, b: r[i]!, r: rad + s.design.rules.insulationMm / 1000 });
    }
  }
  for (const b of s.geo.bodies) add(s.net.components.get(b.comp)?.kind === 'consumer' ? 'HEATER' : 'EQUIPMENT', name(b.comp), b.shape);
  for (const b of s.geo.free) add('PRODUCT', name(b.comp), b.shape);
  const house = s.design.building;
  if (house) {
    const f = frameOf(house);
    for (const i of house.items) {
      const st = house.storeys.findIndex((x) => x.id === i.storey);
      const [a, c] = i.turns % 2 ? [i.size[1] / 2000, i.size[0] / 2000] : [i.size[0] / 2000, i.size[1] / 2000];
      const [x, y, z] = [i.x - f.ox, i.y - f.oy, f.levels[st]!];
      add('EQUIPMENT', i.name, { type: 'box', min: [x - a, y - c, z], max: [x + a, y + c, z + i.size[2] / 1000] });
    }
    if (loops) for (const [id, l] of s.geo.house?.loops ?? []) for (let i = 1; i < l.line.length; i++) add('LOOP', name(id), { type: 'cyl', a: l.line[i - 1]!, b: l.line[i]!, r: LOOP.od / 2000 }, 6);
    if (shell) for (const w of shellOf(design(s))) add(w.kind === 'slab' ? 'SLAB' : w.kind === 'glass' ? 'GLASS' : 'WALL', house.storeys[w.storey]!.name, { type: 'box', min: w.min, max: w.max });
  }
  return out;
}
const design = (s: Solution) => s.design;

const fan = (f: number[]): [number, number, number][] => f.slice(2).map((_, i) => [f[0]!, f[i + 1]!, f[i + 2]!]);

/** Binary STL: one shell, no colours, no names. */
export function stl(list: Mesh[]): ArrayBuffer {
  const n = list.reduce((a, m) => a + m.faces.reduce((c, f) => c + f.length - 2, 0), 0);
  const buf = new ArrayBuffer(84 + n * 50);
  const v = new DataView(buf);
  new Uint8Array(buf).set(new TextEncoder().encode('VDI Engineering Designer, mm').slice(0, 80));
  v.setUint32(80, n, true);
  let at = 84;
  for (const m of list) for (const f of m.faces) for (const t of fan(f)) {
    const [a, b, c] = t.map((i) => m.points[i]!) as [Vec3, Vec3, Vec3];
    const [p, q] = [b.map((x, k) => x - a[k]!), c.map((x, k) => x - a[k]!)] as [number[], number[]];
    const nn = [p[1]! * q[2]! - p[2]! * q[1]!, p[2]! * q[0]! - p[0]! * q[2]!, p[0]! * q[1]! - p[1]! * q[0]!];
    const l = Math.hypot(...nn) || 1;
    for (const x of [...nn.map((k) => k / l), ...a, ...b, ...c]) { v.setFloat32(at, x, true); at += 4; }
    at += 2;
  }
  return buf;
}

/** Wavefront OBJ with one object per part. Colours follow the widespread "v x y z r g b" form, so that no second file is needed. */
export function obj(list: Mesh[]): string {
  const out = ['# VDI Engineering Designer, mm, z up'];
  let base = 1;
  list.forEach((m, i) => {
    out.push(`g ${m.layer}`, `o ${i + 1}_${m.name.replace(/[^\p{L}\p{N}]+/gu, '_')}`);
    const rgb = COLOUR[m.layer][1].join(' ');
    for (const p of m.points) out.push(`v ${p.join(' ')} ${rgb}`);
    for (const f of m.faces) out.push(`f ${f.map((k) => k + base).join(' ')}`);
    base += m.points.length;
  });
  return `${out.join('\n')}\n`;
}

/** 3D DXF R12: surfaces as 3DFACE, one layer per trade, pipe axes on layers of their own. */
export function dxf3d(s: Solution, list: Mesh[]): string {
  const out: (string | number)[] = [];
  const g = (c: number, v: string | number) => out.push(c, v);
  const layers: [string, number][] = [...(Object.keys(COLOUR) as MeshLayer[]).map((k): [string, number] => [k, COLOUR[k][0]]), ['AXIS_SUPPLY', 1], ['AXIS_RETURN', 5]];
  g(0, 'SECTION'); g(2, 'HEADER'); g(9, '$ACADVER'); g(1, 'AC1009'); g(9, '$INSUNITS'); g(70, 4); g(0, 'ENDSEC');
  g(0, 'SECTION'); g(2, 'TABLES'); g(0, 'TABLE'); g(2, 'LAYER'); g(70, layers.length);
  for (const [name, colour] of layers) { g(0, 'LAYER'); g(2, name); g(70, 0); g(62, colour); g(6, 'CONTINUOUS'); }
  g(0, 'ENDTAB'); g(0, 'ENDSEC'); g(0, 'SECTION'); g(2, 'ENTITIES');
  for (const m of list) for (const f of m.faces) {
    // A face has four corners at most; larger ends are split.
    const parts = f.length <= 4 ? [f] : Array.from({ length: Math.ceil((f.length - 2) / 2) }, (_, i) => [f[0]!, f[2 * i + 1]!, f[2 * i + 2]!, f[Math.min(2 * i + 3, f.length - 1)]!]);
    for (const q of parts) { g(0, '3DFACE'); g(8, m.layer); for (let k = 0; k < 4; k++) { const p = m.points[q[Math.min(k, q.length - 1)]!]!; g(10 + k, p[0]); g(20 + k, p[1]); g(30 + k, p[2]); } }
  }
  for (const [id, r] of s.geo.routes) {
    const p = s.net.pipes.get(id);
    if (p) for (let i = 1; i < r.length; i++) { const [a, b] = [mm(r[i - 1]!), mm(r[i]!)]; g(0, 'LINE'); g(8, p.side === 's' ? 'AXIS_SUPPLY' : 'AXIS_RETURN'); g(10, a[0]); g(20, a[1]); g(30, a[2]); g(11, b[0]); g(21, b[1]); g(31, b[2]); }
  }
  g(0, 'ENDSEC'); g(0, 'EOF');
  return `${out.join('\r\n')}\r\n`;
}
