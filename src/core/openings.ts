import { frameOf } from './building';
import type { Vec3 } from './geometry';
import { clashRules, type Design, type Opening, type Storey } from './model';

/** Doors and windows as the clash test sees them: the hole in the wall and the space people and leaves need in front of it. */
export interface Gap { id: string; kind: 'door' | 'window'; hole: { min: Vec3; max: Vec3 }; zones: { min: Vec3; max: Vec3 }[] }

/** Clear door height and window heights of the building model, m. */
export const DOOR_HEAD = 2.05;
export const WINDOW: readonly [sill: number, head: number] = [0.9, 2.1];
/** Wall thickness of a plain room without a building, m. Only for the picture and the hole. */
export const ROOM_WALL = 0.2;
const REVEAL = 0.05;
/** Stays free of the floor covering, so that pipes in the floor build-up do not count. */
const FLOOR = 0.02;

/** Side of the wall axis into which a door opens: +1 = towards higher x or y. A door in an outer wall opens inwards. */
export function opensTo(b: { length: number; width: number }, o: Opening): 1 | -1 {
  const [at, size] = o.dir ? [o.x, b.length] : [o.y, b.width];
  if (at < 0.5) return 1;
  if (at > size - 0.5) return -1;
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
        const depth = (side: 1 | -1) => (o.kind === 'door' ? Math.max(doorMm / 1000, side === swing ? o.width : 0) : outer && (side > 0) !== low ? 0 : windowMm / 1000);
        add(o.id, o.kind, across, middle, half, along, o.width, o.kind === 'door' ? [z + FLOOR, z + DOOR_HEAD] : [z + WINDOW[0], z + WINDOW[1]], [depth(-1), depth(1)]);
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
