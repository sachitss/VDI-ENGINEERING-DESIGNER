import { quarters, type Body, type Geometry, type Shape, type Vec3 } from './geometry';
import { groupsOf } from './arrange';
import { gaps } from './openings';
import { frameOf } from './building';
import { clashRules, type ClashGroup, type ClashPair, type Design, type Network, type ProductSnapshot } from './model';
export { segmentDistance } from './solid';
import type { Extra } from './extra';
import { beyond, partBoxes, placeParts, type Extent } from './parts';
import { roofOf } from './roof';
import { convexDistance, dot, hullOf, lerp, segmentDistance, sub, type AnyShape } from './solid';
import { spaces, type Space } from './space';
import type { Sizes } from './sizing';

/** space: `a` stands in the clear space of `b`, or the clear space of `a` is cut by the room (`b` = 'room'). */
export interface Clash { a: string; b: string; kind: 'hard' | 'clearance' | 'space'; /** Negative = overlap, m. */ distance: number; at: Vec3; /** Which clear space, or the edge of a roof slope. */ space?: Space['kind'] | 'edge'; /** Only the catalogue envelopes overlap; `distance` is measured between the drawn blocks. */ hull?: true }

interface Solid { owner: string; group: ClashGroup; near: Set<string>; shape: AnyShape; insulated: number; structure?: boolean; /** Drawn blocks of a product and whether they leave its envelope. */ parts?: { list: AnyShape[]; out: boolean } }

/** Distance of a point to a box. */
function pointBox(p: Vec3, min: Vec3, max: Vec3): number {
  const d = p.map((v, i) => Math.max(min[i]! - v, 0, v - max[i]!)) as Vec3;
  return Math.sqrt(dot(d, d));
}

/** Distance from a point moving along a segment to a box is convex, so ternary search is exact enough. */
function segmentBox(a: Vec3, b: Vec3, min: Vec3, max: Vec3): { d: number; at: Vec3 } {
  let [lo, hi] = [0, 1];
  for (let i = 0; i < 50; i++) {
    const [m1, m2] = [lo + (hi - lo) / 3, hi - (hi - lo) / 3];
    if (pointBox(lerp(a, b, m1), min, max) <= pointBox(lerp(a, b, m2), min, max)) hi = m2; else lo = m1;
  }
  const at = lerp(a, b, (lo + hi) / 2);
  return { d: pointBox(at, min, max), at };
}

/** Axis shortened by the radius, so that the capsule stays inside the real cylinder. */
function axis(s: Extract<Shape, { type: 'cyl' }>): [Vec3, Vec3] {
  const len = Math.sqrt(dot(sub(s.b, s.a), sub(s.b, s.a)));
  const t = len ? Math.min(s.r / len, 0.5) : 0;
  return [lerp(s.a, s.b, t), lerp(s.a, s.b, 1 - t)];
}

/** Surface distance; negative means overlap. */
function distance(a: AnyShape, b: AnyShape): { d: number; at: Vec3 } {
  if (a.type === 'convex' || b.type === 'convex') return convexDistance(a, b);
  if (a.type === 'cyl' && b.type === 'cyl') {
    const r = segmentDistance(...axis(a), ...axis(b));
    return { d: r.d - a.r - b.r, at: r.at };
  }
  if (a.type === 'box' && b.type === 'box') {
    const g = [0, 1, 2].map((i) => Math.max(a.min[i]! - b.max[i]!, b.min[i]! - a.max[i]!));
    const at = [0, 1, 2].map((i) => (Math.max(a.min[i]!, b.min[i]!) + Math.min(a.max[i]!, b.max[i]!)) / 2) as Vec3;
    return { d: g.every((x) => x < 0) ? Math.max(...g) : Math.hypot(...g.map((x) => Math.max(0, x))), at };
  }
  const [c, x] = a.type === 'cyl' ? [a, b as Extract<Shape, { type: 'box' }>] : [b as Extract<Shape, { type: 'cyl' }>, a as Extract<Shape, { type: 'box' }>];
  const r = segmentBox(...axis(c), x.min, x.max);
  return { d: r.d - c.r, at: r.at };
}

/** Smallest distance between two sets of shapes. */
function nearest(a: AnyShape[], b: AnyShape[]): { d: number; at: Vec3 } {
  let best = { d: Infinity, at: [0, 0, 0] as Vec3 };
  const boxes = b.map(hullOf);
  for (const p of a) {
    const [lo, hi] = hullOf(p);
    b.forEach((q, i) => {
      // Boxes that are further apart than the best pair cannot be closer; this saves most of the exact tests.
      const [from, to] = boxes[i]!;
      if (Math.max(from[0] - hi[0], lo[0] - to[0], from[1] - hi[1], lo[1] - to[1], from[2] - hi[2], lo[2] - to[2]) > Math.max(0, best.d)) return;
      const r = distance(p, q);
      if (r.d < best.d) best = r;
    });
  }
  return best;
}

const foot = (b: Extract<Shape, { type: 'box' }>): Vec3 => [(b.min[0] + b.max[0]) / 2, (b.min[1] + b.max[1]) / 2, b.min[2]];

/** Drawn blocks of a standing product in the room, if the catalogue has a complete drawing. */
function drawnParts(product: ProductSnapshot | undefined, hull: Extent | undefined, base: Vec3, turns: number): Pick<Solid, 'parts'> {
  const parts = hull && partBoxes(product?.shape);
  return parts ? { parts: { list: placeParts(parts, hull, base, turns), out: beyond(parts, hull) > 5 } } : {};
}

/** Geometric check of the plant room. Directly connected parts are excluded because they touch by design. */
export function findClashes(design: Design, net: Network, geo: Geometry, sizes: Sizes, extras: Extra[] = []): Clash[] {
  const rules = clashRules(design.rules);
  const ins = rules.insulation === 'none' ? 0 : design.rules.insulationMm / 1000;
  const tolerance = rules.toleranceMm / 1000;
  const solids: Solid[] = [];
  const touching = new Map<string, Set<string>>();
  for (const p of net.pipes.values()) {
    for (const c of [p.from.c, p.to.c]) {
      if (!touching.has(c)) touching.set(c, new Set([c]));
      touching.get(c)!.add(p.id);
      touching.get(c)!.add(c === p.from.c ? p.to.c : p.from.c);
    }
  }
  for (const [id, pts] of geo.routes) {
    const p = net.pipes.get(id);
    if (!p) continue;
    const near = new Set([id, ...touching.get(p.from.c)!, ...touching.get(p.to.c)!]);
    const r = sizes.pipes.get(id)!.size.od / 2000;
    for (let i = 1; i < pts.length; i++) solids.push({ owner: id, group: 'pipe', near, insulated: ins, shape: { type: 'cyl', a: pts[i - 1]!, b: pts[i]!, r } });
  }
  for (const b of geo.bodies) {
    if (b.detail) continue;
    solids.push({ owner: b.comp, group: 'comp', near: touching.get(b.comp) ?? new Set([b.comp]), insulated: 0, shape: b.shape, ...(b.comp === 'gen' && b.shape.type === 'box' && drawnParts(design.overrides.gen?.product, design.overrides.gen?.product?.shape?.box, foot(b.shape), design.building?.outdoor?.turns ?? geo.spots.get('gen')?.turns ?? 0)) });
  }
  for (const b of geo.free) {
    const x = design.free?.find((q) => q.id === b.comp);
    solids.push({ owner: b.comp, group: 'free', near: new Set(), insulated: 0, shape: b.shape, ...(x?.basis === 'catalogue' && drawnParts(x.product, x.box, [x.x, x.y, x.z], quarters(x))) });
  }
  // Appliances of a building are bodies as well; their size is entered.
  if (design.building) {
    const f = frameOf(design.building);
    for (const i of design.building.items) {
      const st = design.building.storeys.findIndex((s) => s.id === i.storey);
      if (st < 0) continue;
      const [a, c] = i.turns % 2 ? [i.size[1] / 2000, i.size[0] / 2000] : [i.size[0] / 2000, i.size[1] / 2000];
      const [x, y, z] = [i.x - f.ox, i.y - f.oy, f.levels[st]!];
      solids.push({ owner: i.id, group: 'free', near: new Set(), insulated: 0, shape: { type: 'box', min: [x - a, y - c, z], max: [x + a, y + c, z + i.size[2] / 1000] } });
    }
  }
  for (const b of beams(design)) solids.push({ owner: b.comp, group: 'beam', near: new Set(), insulated: 0, shape: b.shape, structure: true });

  // Sloped members are tested with their real shape. The covering is one closed surface: whatever passes it is a penetration.
  const roof = rules.roof ? roofOf(design) : null;
  const covering = new Set<string>();
  /** Enclosures on the roof through which pipes and ducts leave the building. */
  const heads = new Map((roof?.fittings ?? []).filter((f) => f.item.kind === 'shaft').map((f) => [f.item.id, hullOf(f.shape)] as const));
  const through = (a: Solid, b: Solid): boolean => {
    if (!heads.size || !['pipe', 'duct', 'tray', 'hanger'].includes(a.group)) return false;
    if (heads.has(b.owner)) return true;
    if (!covering.has(b.owner)) return false;
    const [lo, hi] = hullOf(a.shape);
    return [...heads.values()].some(([p, q]) => lo[0] > p[0] && lo[1] > p[1] && hi[0] < q[0] && hi[1] < q[1]);
  };
  if (roof) {
    for (const p of roof.parts) { solids.push({ owner: p.id, group: 'roof', near: new Set(), insulated: 0, shape: p.shape, structure: true }); if (p.kind === 'cover' || p.kind === 'lining') covering.add(p.id); }
    for (const f of roof.fittings) solids.push({ owner: f.item.id, group: 'top', near: covering, insulated: 0, shape: f.shape });
    for (const f of roof.solar) for (const shape of f.bodies) solids.push({ owner: f.field.id, group: 'top', near: covering, insulated: 0, shape });
  }

  for (const x of extras) {
    if (x.clash === 'none') continue;
    const near = new Set(x.near ?? []);
    for (const shape of x.shapes) solids.push({ owner: x.id, group: x.clash === 'structure' ? 'beam' : x.clash === 'body' ? 'free' : x.clash, near, insulated: 0, shape, ...(x.clash === 'structure' && { structure: true }) });
    if (x.line && (x.clash === 'pipe' || x.clash === 'duct')) for (let i = 1; i < x.line.pts.length; i++) solids.push({ owner: x.id, group: x.clash, near, insulated: x.line.insulated, shape: { type: 'cyl', a: x.line.pts[i - 1]!, b: x.line.pts[i]!, r: x.line.r } });
  }

  const bundle = new Map<string, string>();
  if (rules.skipBundles) for (const x of design.free ?? []) { const g = groupsOf(design, x.id).find((q) => q.kind === 'bundle'); if (g) bundle.set(x.id, g.id); }
  const together = (a: string, b: string) => bundle.has(a) && bundle.get(a) === bundle.get(b);

  const best = new Map<string, Clash>();
  // Most pairs are far apart: comparing their boxes first keeps large buildings fast.
  const reach = Math.max(design.rules.clearanceMm, rules.distanceMm ?? 0, ...Object.values(rules.pairs).map((p) => p?.mm ?? 0)) / 1000 + 2 * ins + 0.001;
  const hull = solids.map(({ shape, parts }) => { const all = [shape, ...(parts?.out ? parts.list : [])].map(hullOf); const k = new Float64Array(6); for (let i = 0; i < 3; i++) { k[i] = Math.min(...all.map((q) => q[0][i]!)); k[i + 3] = Math.max(...all.map((q) => q[1][i]!)) + reach; } return k; });
  const far = (a: Float64Array, b: Float64Array) => { for (let i = 0; i < 3; i++) if (a[i]! > b[i + 3]! || b[i]! > a[i + 3]!) return true; return false; };
  // Sweep along x: only solids whose ranges overlap there are compared. The order of the pairs stays that of the list.
  const byX = solids.map((_, i) => i).sort((i, j) => hull[i]![0]! - hull[j]![0]! || i - j);
  const pairs: [number, number][] = [];
  let open: number[] = [];
  for (const j of byX) {
    const from = hull[j]![0]!;
    const still: number[] = [];
    for (const i of open) { if (hull[i]![3]! < from) continue; still.push(i); if (!far(hull[i]!, hull[j]!)) pairs.push(i < j ? [i, j] : [j, i]); }
    still.push(j);
    open = still;
  }
  pairs.sort((p, q) => p[0] - q[0] || p[1] - q[1]);
  const floors = design.building ? frameOf(design.building).levels : null;
  const under = (low: number, high: number) => { const base = hull[high]![2]!; return hull[low]![5]! - reach <= base + 0.002 && floors!.some((z) => Math.abs(z - base) < 0.002); };
  {
    for (const [i, j] of pairs) {
      const [a, b] = [solids[i]!, solids[j]!];
      if (a.owner === b.owner || a.near.has(b.owner) || b.near.has(a.owner) || together(a.owner, b.owner)) continue;
      // Parts of the building carry each other. A panel lies above the rafters by its mounting.
      if (a.structure && b.structure) continue;
      if (through(a, b) || through(b, a)) continue;
      const pair = rules.pairs[pairOf(a.group, b.group)];
      if (pair?.off) continue;
      const clear = (pair?.mm ?? rules.distanceMm ?? design.rules.clearanceMm) / 1000;
      let { d, at } = distance(a.shape, b.shape);
      const overlap = () => (rules.insulation === 'both' ? d - a.insulated - b.insulated : d) < -tolerance - 1e-6;
      let only = false;
      if ((a.parts || b.parts) && (overlap() || a.parts?.out || b.parts?.out)) {
        // An envelope is a box around the product. The drawn blocks decide whether something really touches.
        const boxes = { d, at, hit: overlap() };
        ({ d, at } = nearest(a.parts?.list ?? [a.shape], b.parts?.list ?? [b.shape]));
        only = boxes.hit && !overlap();
        if (!only && boxes.d < d) ({ d, at } = boxes);
      }
      const free = d - a.insulated - b.insulated;
      const hard = rules.hard && overlap();
      if (only ? !rules.hard : !hard && !(rules.soft && free < clear - 1e-6)) continue;
      // A pipe inside the floor build-up may lie right under what stands on the floor.
      if (!hard && floors && ((a.group === 'free' && under(j, i)) || (b.group === 'free' && under(i, j)))) continue;
      const kind = hard ? 'hard' : 'clearance';
      const key = [a.owner, b.owner].sort().join('||');
      const prev = best.get(key);
      // An overlap of one part counts more than a small distance of another.
      if (!prev || (kind === prev.kind ? free < prev.distance : hard)) best.set(key, { a: a.owner, b: b.owner, kind, distance: free, at, ...(only && { hull: true as const }) });
    }
  }
  // A pipe or a component inside a door or window opening is a hard clash.
  const off = (k: Float64Array, min: Vec3, max: Vec3) => { for (let i = 0; i < 3; i++) if (k[i]! > max[i]! || k[i + 3]! < min[i]!) return true; return false; };
  if (rules.openings) for (const g of gaps(design)) for (const [n, b] of solids.entries()) {
    if (off(hull[n]!, g.hole.min, g.hole.max)) continue;
    if (b.group === 'roof' || b.group === 'top') continue;
    const { d, at } = distance(b.shape, { type: 'box', ...g.hole });
    if (d >= -Math.max(tolerance, 0.001)) continue;
    const key = `${b.owner}>>${g.id}>>hole`;
    const prev = best.get(key);
    if (!prev || d < prev.distance) best.set(key, { a: b.owner, b: g.id, kind: 'hard', distance: d, at });
  }
  if (rules.space || rules.openings) for (const s of spaces(design, net, geo)) {
    // The product space is the body itself, which the test above covers.
    if (s.kind === 'product') continue;
    const gap = s.kind === 'door' || s.kind === 'window';
    if (!(gap ? rules.openings : rules.space)) continue;
    const box: Shape = { type: 'box', min: s.min, max: s.max };
    for (const [n, b] of solids.entries()) {
      if (off(hull[n]!, s.min, s.max)) continue;
      if ((gap && b.group === 'roof') || b.owner === s.owner || b.near.has(s.owner) || together(b.owner, s.owner)) continue;
      const { d, at } = distance(b.shape, box);
      if (d >= -Math.max(tolerance, 0.001)) continue;
      const key = `${b.owner}>>${s.owner}>>${s.kind}`;
      const prev = best.get(key);
      if (!prev || d < prev.distance) best.set(key, { a: b.owner, b: s.owner, kind: 'space', distance: d, at, space: s.kind });
    }
    if (gap || s.kind === 'stair' || design.building?.fixtures?.some((x) => x.id === s.owner)) continue;
    // Walls, floor and ceiling limit a clear space as well. That goes for objects in the plant room, not for an outdoor unit or a radiator on another storey.
    const { room } = design;
    const size: Vec3 = [room.length, room.width, room.height];
    const self = design.building && solids.find((b) => b.owner === s.owner)?.shape;
    const middle = self && (self.type === 'cyl' ? [self.a, self.b] : self.type === 'box' ? [self.min, self.max] : null);
    if (middle && size.some((v, k) => { const m = (middle[0]![k]! + middle[1]![k]!) / 2; return m < 0 || m > v; })) continue;
    const over = Math.max(...[0, 1, 2].flatMap((k) => [-s.min[k]!, s.max[k]! - size[k]!]));
    if (over > Math.max(tolerance, 0.001)) best.set(`${s.owner}>>room>>${s.kind}`, { a: s.owner, b: 'room', kind: 'space', distance: -over, at: s.min.map((v, k) => (Math.max(0, v) + Math.min(size[k]!, s.max[k]!)) / 2) as Vec3, space: s.kind });
  }
  // Panels have to stay on their slope and away from its edge.
  if (roof) for (const f of roof.solar) {
    const over = f.edge - (f.edge < -Math.max(tolerance, 0.001) ? 0 : roof.roof.margin);
    if (over >= -Math.max(tolerance, 0.001)) continue;
    const hard = f.edge < 0 && over === f.edge;
    if (hard ? rules.hard : rules.space) best.set(`${f.field.id}>>edge`, { a: f.field.id, b: `roof:edge:${f.slope + 1}`, kind: hard ? 'hard' : 'space', distance: over, at: f.edgeAt, space: 'edge' });
  }
  const order = ['hard', 'space', 'clearance'];
  return [...best.values()].sort((x, y) => order.indexOf(x.kind) - order.indexOf(y.kind) || x.distance - y.distance);
}

const GROUPS: ClashGroup[] = ['pipe', 'comp', 'free', 'beam', 'roof', 'top', 'duct', 'tray', 'hanger'];
/** All pairs that can be tested. Parts of the building are not tested against each other. */
export const PAIRS: ClashPair[] = GROUPS.flatMap((a, i) => GROUPS.slice(i).map((b): ClashPair => `${a}-${b}`)).filter((p) => !['beam-beam', 'beam-roof', 'roof-roof', 'beam-top'].includes(p));
const pairOf = (a: ClashGroup, b: ClashGroup): ClashPair => (GROUPS.indexOf(a) <= GROUPS.indexOf(b) ? `${a}-${b}` : `${b}-${a}`);

export function beams(design: Design): Body[] {
  const { room } = design;
  return room.beams.map((b) => ({
    comp: `beam:${b.id}`, basis: 'standard',
    shape: { type: 'box', min: [b.x - b.width / 2, 0, room.height - b.drop], max: [b.x + b.width / 2, room.width, room.height] },
  }));
}
