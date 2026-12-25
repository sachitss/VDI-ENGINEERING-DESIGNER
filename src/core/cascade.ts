import { frameOf } from './building';
import type { Extra } from './extra';
import type { Geometry, Vec3 } from './geometry';
import type { Design } from './model';
import { objectType } from './objects';
import { systemId } from './systems';
import type { Sizes } from './sizing';

/** Distance between two outdoor units of a cascade, m. An own starting value; the installation manual of the product decides. */
export const UNIT_GAP = 0.5;
export const unitsOf = (d: Design): number => Math.max(1, Math.round(d.plant.units ?? 1));
/** Output of all units together, kW. */
export const outputOf = (d: Design): number => d.plant.generatorKw * unitsOf(d);

/** Further units of the same kind beside the first one, with the pipes that join them outside. The first unit belongs to the heating plant itself. */
export function cascadeExtras(d: Design, geo: Geometry, sizes: Sizes): Extra[] {
  const b = d.building;
  const first = geo.bodies.find((x) => x.comp === 'gen')?.shape;
  const n = unitsOf(d);
  if (n < 2 || !b?.outdoor || first?.type !== 'box' || !d.plant.supply.some((x) => x.kind === 'indoor')) return [];
  const f = frameOf(b);
  const turns = b.outdoor.turns;
  const along = [[1, 0], [0, 1], [-1, 0], [0, -1]][turns]!;
  const back = [[0, -1], [1, 0], [0, 1], [-1, 0]][turns]!;
  const size = [first.max[0] - first.min[0], first.max[1] - first.min[1]];
  const wide = turns % 2 ? size[1]! : size[0]!;
  const deep = (turns % 2 ? size[0]! : size[1]!) / 2;
  const [cx, cy] = [(first.min[0] + first.max[0]) / 2, (first.min[1] + first.max[1]) / 2];
  // To the side with more room in front of the house.
  const [pos, len] = turns % 2 ? [b.outdoor.y, b.width] : [b.outdoor.x, b.length];
  const dir = (pos > len / 2 ? -1 : 1) * (turns === 0 || turns === 1 ? 1 : -1);
  const storey = b.outdoor.roof ? b.storeys.length : f.plant + 1;
  const [name, type] = [d.overrides.gen?.product?.name ?? d.plant.generatorName, objectType('heatPump')];
  const pt = (k: number, h: number, q: number): Vec3 => [cx + along[0]! * k + back[0]! * h, cy + along[1]! * k + back[1]! * h, first.min[2] + q];
  const out: Extra[] = [];
  const r = Math.max(0.0212, ...[...sizes.pipes.values()].slice(0, 1).map((p) => p.size.od / 2000));
  for (let i = 1; i < n; i++) {
    const s = dir * i * (wide + UNIT_GAP);
    const by = [along[0]! * s, along[1]! * s];
    const shape = { type: 'box' as const, min: [first.min[0] + by[0]!, first.min[1] + by[1]!, first.min[2]] as Vec3, max: [first.max[0] + by[0]!, first.max[1] + by[1]!, first.max[2]] as Vec3 };
    const o = (p: readonly number[]) => [p[0]! + f.ox, p[1]! + f.oy] as [number, number];
    out.push({
      id: `unit:${i + 1}`, key: `unit:${i + 1}`, trade: 'link', tag: 'unit', name: [`${name} (${i + 1})`, `${name} (${i + 1})`], storey, shapes: [shape], object: 'heatPump', ifc: type.ifc, clash: 'body', near: ['gen', 'unit:s', 'unit:r'],
      marks: [{ t: 'poly', close: true, fill: true, pts: [o(shape.min), o([shape.max[0], shape.min[1]]), o(shape.max), o([shape.min[0], shape.max[1]])] }, { t: 'text', at: o([(shape.min[0] + shape.max[0]) / 2, (shape.min[1] + shape.max[1]) / 2]), text: `HP ${i + 1}`, size: 0.2 }],
      list: { name: [`${name}, weitere Außeneinheit`, `${name}, further outdoor unit`], spec: `${d.plant.generatorKw} kW`, qty: 1, unit: 'pcs' }, props: [['RatedOutput_kW', d.plant.generatorKw], ['Unit', i + 1]],
    });
  }
  const far = dir * (n - 1) * (wide + UNIT_GAP);
  for (const [side, port, h, q] of [['s', wide / 2 - 0.09, 0.16, 0.2], ['r', wide / 2 - 0.29, 0.26, 0.32]] as const) {
    const sys = systemId(d, { circuit: null, side });
    const id = `unit:${side}`;
    const line = (key: string, pts: Vec3[], rad: number) => out.push({
      id, key, trade: 'link', tag: `run-${sys}`, name: side === 's' ? ['Sammelleitung Vorlauf der Kaskade', 'Cascade supply header'] : ['Sammelleitung Rücklauf der Kaskade', 'Cascade return header'], storey, shapes: [], clash: 'pipe',
      near: ['gen', 'unit:s', 'unit:r', ...Array.from({ length: n - 1 }, (_, i) => `unit:${i + 2}`), ...[...geo.routes.keys()].filter((k) => k.startsWith('gen') || k.includes('gen'))], ifc: ['IFCPIPESEGMENT', '.RIGIDSEGMENT.'],
      line: { pts, r: rad, insulated: 0.02, sys }, marks: [{ t: 'poly', pts: pts.map((p) => [p[0] + f.ox, p[1] + f.oy]), sys }],
      list: { name: side === 's' ? ['Sammelleitung Vorlauf der Kaskade', 'Cascade supply header'] : ['Sammelleitung Rücklauf der Kaskade', 'Cascade return header'], spec: '', qty: pts.slice(1).reduce((s, p, i) => s + Math.hypot(...p.map((v, k) => v - pts[i]![k]!)), 0), unit: 'm' },
    });
    line(`${id}|main`, [pt(port, deep + h, q), pt(port + far, deep + h, q)], r);
    for (let i = 0; i < n; i++) line(`${id}|${i}`, [pt(port + dir * i * (wide + UNIT_GAP), deep, q), pt(port + dir * i * (wide + UNIT_GAP), deep + h, q)], r * 0.8);
  }
  return out;
}
