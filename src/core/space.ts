import { freeBox, quarters, type Geometry, type Vec3 } from './geometry';
import { cosSin } from './joints';
import { frameOf } from './building';
import { stairsOf } from './stairs';
import { bodyOf } from './fixtures';
import { CAR_CLEAR } from './garage';
import { gaps } from './openings';
import { clashRules, type Clear, type Design, type Network, type ProductShape, type RoomKind } from './model';

/** Space that must stay clear around an object: from the manufacturer (VDI 3805 records 970.11 to 970.14) or entered by the engineer. */
export interface Space { owner: string; kind: SpaceKind; min: Vec3; max: Vec3; /** Entered in the project, not supplied by the manufacturer. */ own?: true }
export type SpaceKind = RoomKind | 'maintenance' | 'own' | 'door' | 'window' | 'stair';

const mm = (v: number) => v / 1000;
const SIDES = ['left', 'right', 'back', 'front', 'bottom', 'top'] as const;
export const NO_CLEAR: Clear = { left: 0, right: 0, back: 0, front: 0, bottom: 0, top: 0 };

/** Quarter turns seen from above, as free products turn. */
function turned(min: Vec3, max: Vec3, turns: number): [Vec3, Vec3] {
  let [a, b] = [min, max];
  // At a free angle the space is the box around its corners, which is on the safe side.
  if (!Number.isInteger(turns)) {
    const [c, s] = cosSin(turns);
    const at = [min, max].flatMap((p) => [min, max].map((q) => [p[0] * c - q[1] * s, p[0] * s + q[1] * c] as const));
    return [[Math.min(...at.map((p) => p[0])), Math.min(...at.map((p) => p[1])), a[2]], [Math.max(...at.map((p) => p[0])), Math.max(...at.map((p) => p[1])), b[2]]];
  }
  for (let i = 0; i < turns; i++) [a, b] = [[-b[1], a[0], a[2]], [-a[1], b[0], b[2]]];
  return [a, b];
}

/** From product coordinates (mm, front at −y) to the room. `base` is the centre of the footprint and the underside of `box`. */
function place(r: { min: Vec3; max: Vec3 }, box: { min: Vec3; max: Vec3 }, base: Vec3, turns: number): [Vec3, Vec3] {
  const c = [(box.min[0] + box.max[0]) / 2, (box.min[1] + box.max[1]) / 2, box.min[2]] as const;
  const [a, b] = turned([mm(r.min[0] - c[0]), mm(c[1] - r.max[1]), mm(r.min[2] - c[2])], [mm(r.max[0] - c[0]), mm(c[1] - r.min[1]), mm(r.max[2] - c[2])], turns);
  return [a.map((v, k) => v + base[k]!) as Vec3, b.map((v, k) => v + base[k]!) as Vec3];
}

/** An envelope with the clear distances of the engineer around it. */
function around(min: Vec3, max: Vec3, c: Clear, turns: number): [Vec3, Vec3] {
  const [a, b] = turned([-mm(c.left), -mm(c.back), -mm(c.bottom)], [mm(c.right), mm(c.front), mm(c.top)], turns);
  return [min.map((v, k) => v + a[k]!) as Vec3, max.map((v, k) => v + b[k]!) as Vec3];
}
/** All clear distances of the engineer around one object, one entry for each purpose. */
export const clearsOf = (x: { clear?: Clear; clears?: Clear[] } | undefined): Clear[] => [x?.clear, ...(x?.clears ?? [])].filter(anyClear);
/** Areas around devices, unlike those of doors, windows and stairs. */
export const DEVICE_SPACES: readonly SpaceKind[] = ['service', 'assembly', 'maintenance', 'delivery', 'product', 'own'];
export const anyClear = (c: Clear | undefined): c is Clear => !!c && SIDES.some((s) => c[s] > 0);

export function spaces(design: Design, net: Network, geo: Geometry): Space[] {
  const out: Space[] = [];
  const add = (owner: string, kind: SpaceKind, [min, max]: [Vec3, Vec3]) => out.push({ owner, kind, min, max });
  const addOwn = (owner: string, use: Clear['use'], [min, max]: [Vec3, Vec3]) => out.push({ owner, kind: use ?? 'own', min, max, own: true });
  const rooms = (owner: string, shape: ProductShape | undefined, box: { min: Vec3; max: Vec3 }, base: Vec3, turns: number) => { for (const r of shape?.rooms ?? []) add(owner, r.kind, place(r, box, base, turns)); };
  for (const x of design.free ?? []) {
    const b = freeBox(x);
    rooms(x.id, x.product.shape, x.box, [x.x, x.y, x.z], quarters(x));
    for (const v of clearsOf(x)) addOwn(x.id, v.use, around(b.min, b.max, v, quarters(x)));
  }
  for (const c of net.components.values()) {
    const o = design.overrides[c.id];
    const shape = o?.product?.shape;
    if (!clearsOf(o).length && !(c.kind === 'generator' && shape?.box && shape.rooms)) continue;
    const list = geo.bodies.filter((b) => b.comp === c.id && !b.detail).map((b) => b.shape);
    if (!list.length) continue;
    const [min, max] = [Math.min, Math.max].map((f, i) => [0, 1, 2].map((k) => f(...list.map((s) => (s.type === 'box' ? (i ? s.max : s.min)[k]! : f(s.a[k]!, s.b[k]!) + (s.a[k] === s.b[k] ? (i ? s.r : -s.r) : 0)))))) as [Vec3, Vec3];
    const turns = geo.spots.get(c.id)?.turns ?? 0;
    // Only the generator stands upright in the room as the manufacturer describes it; in-line parts turn with their pipe.
    if (c.kind === 'generator' && shape?.box) rooms(c.id, shape, shape.box, [(min[0] + max[0]) / 2, (min[1] + max[1]) / 2, min[2]], turns);
    for (const v of clearsOf(o)) addOwn(c.id, v.use, around(min, max, v, turns));
  }
  // The space in front of doors and windows.
  if (clashRules(design.rules).openings) for (const g of gaps(design)) for (const z of g.zones) out.push({ owner: g.id, kind: g.kind, ...z });
  // Doors of a parked car open on both sides.
  if (design.building?.fixtures?.some((x) => x.kind === 'car')) for (const x of design.building.fixtures) {
    const body = x.kind === 'car' ? bodyOf(design, x) : null;
    if (!body) continue;
    const { ox, oy } = frameOf(design.building);
    add(x.id, 'own', around([body.min[0] - ox, body.min[1] - oy, body.min[2] + 0.1], [body.max[0] - ox, body.max[1] - oy, body.max[2] - 0.4], CAR_CLEAR, x.turns));
  }
  // Clear height above the treads of a stair.
  if (design.building?.stairs) {
    const { levels } = frameOf(design.building);
    for (const x of stairsOf(design)) for (const t of x.treads) {
      const z = levels[x.from]! + t.z;
      const [xs, ys] = [t.poly.map((p) => p[0]), t.poly.map((p) => p[1])];
      out.push({ owner: x.stair.id, kind: 'stair', min: [Math.min(...xs) + 0.01, Math.min(...ys) + 0.01, z + 0.02], max: [Math.max(...xs) - 0.01, Math.max(...ys) - 0.01, z + x.stair.headroom] });
    }
  }
  return out;
}

/** Which of the clear spaces are drawn. */
export interface SpaceFilter { spaces: boolean; hideSpaces: readonly SpaceKind[]; /** Only those of these objects. */ owners?: readonly string[] | null; /** Only those that reach into this range of heights, m. */ level?: readonly [number, number] | null }
export const shownSpaces = (all: Space[], f: SpaceFilter): Space[] => (!f.spaces ? [] : all.filter((s) => !f.hideSpaces.includes(s.kind)
  && (!f.owners?.length || f.owners.includes(s.owner)) && (!f.level || (s.min[2] < f.level[1] - 0.01 && s.max[2] > f.level[0] + 0.01))));

/** One switch for some kinds: turned on from nothing it shows only these, otherwise it adds or hides them. */
export function switchSpaces(f: Pick<SpaceFilter, 'spaces' | 'hideSpaces'>, kinds: readonly SpaceKind[], every: readonly SpaceKind[]): { spaces: boolean; hideSpaces: SpaceKind[] } {
  if (!f.spaces) return { spaces: true, hideSpaces: every.filter((k) => !kinds.includes(k)) };
  const on = kinds.some((k) => !f.hideSpaces.includes(k));
  const hide = on ? [...new Set([...f.hideSpaces, ...kinds])] : f.hideSpaces.filter((k) => !kinds.includes(k));
  return every.every((k) => hide.includes(k)) ? { spaces: false, hideSpaces: [] } : { spaces: true, hideSpaces: hide };
}
