import { frameOf } from './building';
import type { Vec3 } from './geometry';
import { clashRules, type Design, type DoorType, type Opening, type OpeningType, type Storey } from './model';
import type { Pair } from './systems';

/** Doors and windows as the clash test sees them: the hole in the wall and the space people and leaves need in front of it. */
export interface Gap { id: string; kind: 'door' | 'window'; hole: { min: Vec3; max: Vec3 }; zones: { min: Vec3; max: Vec3 }[] }

/** Clear door height and window heights of the building model, m. */
export const DOOR_HEAD = 2.05;
export const WINDOW: readonly [sill: number, head: number] = [0.9, 2.1];

export interface OpeningKind {
  name: Pair; kind: Opening['kind'];
  /** Starting sizes in m, not a product. */
  width: number; height: number; sill: number;
  leaves: number;
  /** Depth a leaf needs when it turns, as a share of the opening width. */
  swing: number;
  /** The leaf slides along the wall in the room. */
  beside?: boolean;
  /** Rails under the ceiling, or a box above the opening. */
  above?: 'rails' | 'box';
  glazed?: boolean; outer?: boolean;
  /** Entries of IFC: predefined type and operation or partitioning. */
  ifc: readonly [string, string];
}
const k = (kind: Opening['kind'], de: string, en: string, width: number, height: number, sill: number, leaves: number, swing: number, ifc: OpeningKind['ifc'], more: Partial<OpeningKind> = {}): OpeningKind => ({ kind, name: [de, en], width, height, sill, leaves, swing, ifc, ...more });
export const OPENINGS: Record<OpeningType, OpeningKind> = {
  swing: k('door', 'Drehtür', 'Swing door', 0.9, DOOR_HEAD, 0, 1, 1, ['DOOR', 'SINGLE_SWING_LEFT']),
  double: k('door', 'Zweiflügelige Tür', 'Double door', 1.6, DOOR_HEAD, 0, 2, 0.5, ['DOOR', 'DOUBLE_DOOR_SINGLE_SWING']),
  front: k('door', 'Haustür mit Seitenteil', 'Front door with side panel', 1.5, 2.13, 0, 1, 0.68, ['DOOR', 'SINGLE_SWING_LEFT'], { outer: true, glazed: true }),
  slide: k('door', 'Schiebetür vor der Wand', 'Sliding door on the wall', 0.9, DOOR_HEAD, 0, 1, 0, ['DOOR', 'SLIDING_TO_LEFT'], { beside: true }),
  pocket: k('door', 'Schiebetür in der Wand', 'Pocket door', 0.9, DOOR_HEAD, 0, 1, 0, ['DOOR', 'SLIDING_TO_LEFT']),
  fold: k('door', 'Falttür', 'Folding door', 0.9, DOOR_HEAD, 0, 2, 0.5, ['DOOR', 'FOLDING_TO_LEFT']),
  terrace: k('door', 'Hebe-Schiebetür', 'Lift-and-slide door', 2.5, 2.2, 0, 2, 0, ['DOOR', 'DOUBLE_DOOR_SLIDING'], { outer: true, glazed: true }),
  sectional: k('door', 'Sektionaltor', 'Sectional garage door', 2.5, 2.125, 0, 4, 0, ['GATE', 'ROLLINGUP'], { outer: true, above: 'rails' }),
  roller: k('door', 'Rolltor', 'Roller door', 2.5, 2.125, 0, 1, 0, ['GATE', 'ROLLINGUP'], { outer: true, above: 'box' }),
  swingGate: k('door', 'Flügeltor', 'Hinged garage door', 2.5, 2.125, 0, 2, 0.5, ['GATE', 'DOUBLE_DOOR_SINGLE_SWING'], { outer: true }),
  turnTilt: k('window', 'Dreh-Kipp-Fenster', 'Turn-and-tilt window', 1.2, WINDOW[1] - WINDOW[0], WINDOW[0], 1, 0, ['WINDOW', 'SINGLE_PANEL'], { glazed: true }),
  sashes: k('window', 'Zweiflügeliges Fenster', 'Two-sash window', 1.6, 1.2, 0.9, 2, 0, ['WINDOW', 'DOUBLE_PANEL_VERTICAL'], { glazed: true }),
  fixed: k('window', 'Festverglasung', 'Fixed glazing', 1.2, 1.2, 0.9, 1, 0, ['WINDOW', 'SINGLE_PANEL'], { glazed: true }),
  strip: k('window', 'Lichtband', 'Strip window', 3, 0.6, 1.5, 3, 0, ['WINDOW', 'TRIPLE_PANEL_VERTICAL'], { glazed: true }),
  floorLength: k('window', 'Bodentiefes Fenster', 'Floor-length window', 1, 2.2, 0, 1, 0, ['WINDOW', 'SINGLE_PANEL'], { glazed: true }),
  cellar: k('window', 'Kellerfenster', 'Cellar window', 0.8, 0.5, 1.6, 1, 0, ['WINDOW', 'SINGLE_PANEL'], { glazed: true }),
};
export const typeOf = (o: Pick<Opening, 'kind' | 'type'>): OpeningType => o.type ?? (o.kind === 'door' ? 'swing' : 'turnTilt');
export const isDoorType = (t: OpeningType): t is DoorType => OPENINGS[t].kind === 'door';
/** Lower and upper edge above the floor, m. */
export function rangeOf(o: Opening): [number, number] { const t = OPENINGS[typeOf(o)]; const sill = o.kind === 'door' ? 0 : o.sill ?? t.sill; return [sill, sill + (o.height ?? t.height)]; }
/** Two openings in the same wall that take the same place. */
export function overlap(p: Opening, q: Opening): boolean {
  if (p.id === q.id || p.dir !== q.dir || Math.abs(p.dir ? p.x - q.x : p.y - q.y) > 0.06 || Math.abs(p.dir ? p.y - q.y : p.x - q.x) > (p.width + q.width) / 2 - 0.005) return false;
  const [[a, b], [c, d]] = [rangeOf(p), rangeOf(q)];
  return a < d - 0.005 && c < b - 0.005;
}
/** Wall thickness of a plain room without a building, m. Only for the picture and the hole. */
export const ROOM_WALL = 0.2;
const REVEAL = 0.05;
/** Stays free of the floor covering, so that pipes in the floor build-up do not count. */
const FLOOR = 0.02;

/** Side of the wall axis into which a door opens: +1 = towards higher x or y. A door in an outer wall opens inwards unless its leaf is turned; rails and sliding leaves stay inside. */
export function opensTo(b: { length: number; width: number }, o: Opening): 1 | -1 {
  const [at, size] = o.dir ? [o.x, b.length] : [o.y, b.width];
  const type = typeOf(o);
  const out = o.flip && OPENINGS[type].swing > 0 && type !== 'swingGate' ? -1 : 1;
  if (at < 0.5) return out;
  if (at > size - 0.5) return -out as 1 | -1;
  return o.flip ? -1 : 1;
}

export function gaps(design: Design): Gap[] {
  const { doorMm, windowMm } = clashRules(design.rules);
  const out: Gap[] = [];
  /** across = axis through the wall, `c` = wall axis there, `half` = half its thickness, sides = depth on the lower and higher side. */
  const add = (id: string, kind: Gap['kind'], across: 0 | 1, c: number, half: number, along: number, width: number, z: [number, number], sides: [number, number]) => {
    const box = (from: number, to: number): { min: Vec3; max: Vec3 } => {
      const [min, max]: [Vec3, Vec3] = [[0, 0, z[0]], [0, 0, z[1]]];
      min[across] = from; max[across] = to;
      min[across ? 0 : 1] = along - width / 2; max[across ? 0 : 1] = along + width / 2;
      return { min, max };
    };
    out.push({ id, kind, hole: box(c - half, c + half), zones: [...(sides[0] > 0 ? [box(c - half - sides[0], c - half)] : []), ...(sides[1] > 0 ? [box(c + half, c + half + sides[1])] : [])] });
  };
  const b = design.building;
  if (b) {
    const f = frameOf(b);
    b.storeys.forEach((s: Storey, i) => {
      for (const o of s.openings) {
        const across = o.dir ? 0 : 1;
        const at = o.dir ? o.x : o.y;
        const outer = at < 0.06 || at > (o.dir ? b.length : b.width) - 0.06;
        const [c, along] = o.dir ? [o.x - f.ox, o.y - f.oy] : [o.y - f.oy, o.x - f.ox];
        const z = f.levels[i]!;
        // The axis of an outer wall lies on its inner face.
        const low = at < 0.06;
        const half = (outer ? b.outerWall : b.innerWall) / 2;
        const middle = outer ? c + (low ? -half : half) : c;
        const swing = o.kind === 'door' ? opensTo(b, o) : 0;
        const type = OPENINGS[typeOf(o)];
        const [low0, high0] = rangeOf(o);
        // Garage doors with leaves open to the outside.
        const turns = typeOf(o) === 'swingGate' ? -swing : swing;
        const depth = (side: 1 | -1) => (o.kind === 'door' ? Math.max(doorMm / 1000, side === turns ? o.width * type.swing : 0) : outer && (side > 0) !== low ? 0 : windowMm / 1000);
        add(o.id, o.kind, across, middle, half, along, o.width, [z + Math.max(low0, o.kind === 'door' ? FLOOR : 0), z + high0], [depth(-1), depth(1)]);
        if (type.beside) {
          // The open leaf hangs in front of the wall beside the opening.
          const s = swing || 1;
          const u = along + (o.mirror ? -1 : 1) * o.width;
          const [from, to] = s > 0 ? [middle + half, middle + half + 0.08] : [middle - half - 0.08, middle - half];
          const [min, max]: [Vec3, Vec3] = [[0, 0, z + FLOOR], [0, 0, z + high0 + 0.1]];
          min[across] = from; max[across] = to; min[across ? 0 : 1] = u - o.width / 2; max[across ? 0 : 1] = u + o.width / 2;
          out[out.length - 1]!.zones.push({ min, max });
        }
      }
    });
    return out;
  }
  const { room } = design;
  for (const o of room.openings ?? []) {
    const across = o.wall === 'left' || o.wall === 'right' ? 0 : 1;
    const low = o.wall === 'left' || o.wall === 'back';
    const c = low ? -ROOM_WALL / 2 : (across ? room.width : room.length) + ROOM_WALL / 2;
    const deep = o.kind === 'door' ? Math.max(doorMm / 1000, o.outward ? 0 : o.width) : windowMm / 1000;
    // Pipes of a plain room end at the face of the wall, so the opening reaches a little into the room.
    add(`opening:${o.id}`, o.kind, across, low ? c + REVEAL / 2 : c - REVEAL / 2, (ROOM_WALL + REVEAL) / 2, o.at, o.width, o.kind === 'door' ? [FLOOR, o.height] : [o.sill, o.sill + o.height], low ? [0, deep] : [deep, 0]);
  }
  return out;
}
