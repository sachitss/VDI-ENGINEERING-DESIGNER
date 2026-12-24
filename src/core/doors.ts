import { frameOf, wallsOf } from './building';
import type { Extra } from './extra';
import type { Vec3 } from './geometry';
import type { Building, Design, HouseRoom, Opening, Storey } from './model';
import { OPENINGS, opensTo, rangeOf, typeOf } from './openings';
import type { Shape } from './geometry';

/** Doors and windows as parts: frame, leaves and panes for 3D, lists and exports, and what a schedule needs. */

/** Sizes of the brick module: 12.5 cm steps plus one joint of 1 cm. Clear heights of doors follow DIN 18100. */
export const toModule = (w: number): number => Math.round((Math.max(1, Math.round(w / 0.125)) * 0.125 + 0.01) * 1000) / 1000;
export const DOOR_HEIGHTS = [2.005, 2.13] as const;
/** Share of the floor area that windows of living rooms need, § 47 of the German model building code. */
export const DAYLIGHT = 1 / 8;

/** Rooms on both sides of an opening. */
export function roomsAt(b: Building, s: Storey, o: Opening): (HouseRoom | null)[] {
  const step = b.outerWall / 2 + 0.05;
  return [-1, 1].map((k) => { const [x, y] = o.dir ? [o.x + k * step, o.y] : [o.x, o.y + k * step]; return s.rooms.find((r) => x > r.x && x < r.x + r.l && y > r.y && y < r.y + r.w) ?? null; });
}
export interface OpeningRow { o: Opening; storey: Storey; no: string; rooms: (HouseRoom | null)[]; sill: number; height: number; area: number; outer: boolean; wall: number }
/** All openings with a number per storey, doors first. */
export function scheduleOf(b: Building): OpeningRow[] {
  return b.storeys.flatMap((storey, i) => (['door', 'window'] as const).flatMap((kind) => storey.openings.filter((o) => o.kind === kind).map((o, n): OpeningRow => {
    const [sill, head] = rangeOf(o);
    const at = o.dir ? o.x : o.y;
    const outer = at < 0.06 || at > (o.dir ? b.length : b.width) - 0.06;
    return { o, storey, no: `${kind === 'door' ? 'T' : 'F'}${i}.${String(n + 1).padStart(2, '0')}`, rooms: roomsAt(b, storey, o), sill, height: head - sill, area: o.width * (head - sill), outer, wall: outer ? b.outerWall : b.innerWall };
  })));
}
/** Rooms for longer stays whose glazed openings are smaller than the building code asks for. */
export function darkRooms(b: Building): { room: HouseRoom; have: number; need: number }[] {
  const have = new Map<string, number>();
  for (const x of scheduleOf(b)) if (x.outer && OPENINGS[typeOf(x.o)].glazed) for (const r of x.rooms) if (r) have.set(r.id, (have.get(r.id) ?? 0) + x.area);
  return b.storeys.flatMap((s) => s.rooms.filter((r) => ['living', 'dining', 'study', 'bedroom'].includes(r.use)).map((room) => ({ room, have: have.get(room.id) ?? 0, need: room.l * room.w * DAYLIGHT })).filter((x) => x.have < x.need - 0.005));
}

const FRAME = 0.07;
export function openingExtras(d: Design): Extra[] {
  const b = d.building;
  if (!b) return [];
  const f = frameOf(b);
  return b.storeys.flatMap((s, i): Extra[] => {
    if (!s.rooms.length || !s.openings.length) return [];
    const walls = wallsOf(b, s);
    return s.openings.flatMap((o): Extra[] => {
      const type = typeOf(o);
      const t = OPENINGS[type];
      const wall = walls.find((w) => w.dir === o.dir && Math.abs((o.dir ? o.x : o.y) - w.at) < 0.06);
      if (!wall) return [];
      const n = o.dir ? 0 : 1;
      const u = n ? 0 : 1;
      const [lo, hi] = [wall.min[n]!, wall.max[n]!];
      const mid = (lo + hi) / 2;
      const m = o.dir ? o.y : o.x;
      const [sill, top] = rangeOf(o);
      const head = Math.min(top, s.height);
      const z = f.levels[i]!;
      /** From and to along the wall, across it and in height, building coordinates. */
      const box = (u0: number, u1: number, n0: number, n1: number, z0: number, z1: number): Shape => { const [min, max]: [Vec3, Vec3] = [[0, 0, z + z0], [0, 0, z + z1]]; min[u] = u0; max[u] = u1; min[n] = n0; max[n] = n1; return { type: 'box', min: [min[0] - f.ox, min[1] - f.oy, min[2]], max: [max[0] - f.ox, max[1] - f.oy, max[2]] }; };
      const [a, c] = [m - o.width / 2, m + o.width / 2];
      const depth = o.kind === 'door' && !wall.outer ? [lo - 0.01, hi + 0.01] : [mid - 0.04, mid + 0.04];
      const shapes: Shape[] = [box(a, a + FRAME, depth[0]!, depth[1]!, sill, head), box(c - FRAME, c, depth[0]!, depth[1]!, sill, head), box(a + FRAME, c - FRAME, depth[0]!, depth[1]!, head - FRAME, head)];
      const panes: Shape[] = [];
      const [ia, ic] = [a + FRAME, c - FRAME];
      const each = (ic - ia) / t.leaves;
      if (o.kind === 'window') {
        shapes.push(box(ia, ic, depth[0]!, depth[1]!, sill, sill + FRAME));
        for (let k = 1; k < t.leaves; k++) shapes.push(box(ia + k * each - FRAME / 2, ia + k * each + FRAME / 2, depth[0]!, depth[1]!, sill + FRAME, head - FRAME));
        panes.push(box(ia, ic, mid - 0.02, mid + 0.02, sill + FRAME, head - FRAME));
      } else if (type === 'front') {
        const split = ia + (ic - ia) * 0.7;
        shapes.push(box(ia, split, mid - 0.035, mid + 0.035, 0.01, head - FRAME));
        panes.push(box(split, ic, mid - 0.015, mid + 0.015, 0.02, head - FRAME));
      } else if (type === 'terrace') {
        for (let k = 0; k < 2; k++) { const [p, q] = [ia + k * each, ia + (k + 1) * each]; const at = mid + (k ? 0.02 : -0.02); shapes.push(box(p, p + 0.06, at - 0.02, at + 0.02, 0.01, head - FRAME), box(q - 0.06, q, at - 0.02, at + 0.02, 0.01, head - FRAME), box(p + 0.06, q - 0.06, at - 0.02, at + 0.02, 0.01, 0.09)); panes.push(box(p + 0.06, q - 0.06, at - 0.012, at + 0.012, 0.09, head - FRAME)); }
      } else if (type === 'sectional') { const h = (head - FRAME) / t.leaves; for (let k = 0; k < t.leaves; k++) shapes.push(box(ia, ic, mid - 0.02, mid + 0.02, k * h + 0.005, (k + 1) * h - 0.005)); }
      else for (let k = 0; k < t.leaves; k++) shapes.push(box(ia + k * each + 0.003, ia + (k + 1) * each - 0.003, mid - 0.02, mid + 0.02, 0.01, head - FRAME));
      const name = t.name;
      const size = `${Math.round(o.width * 1000)} × ${Math.round((top - sill) * 1000)} mm`;
      const flip = o.mirror ? 'RIGHT' : 'LEFT';
      const out: Extra[] = [{
        id: o.id, key: o.id, trade: 'opening', tag: type, name, storey: i, shapes, glass: panes.length ? { shapes: panes, shown: o.kind === 'window' } : undefined, material: o.kind === 'window' || wall.outer ? 'frame' : 'timber', clash: 'none',
        ifc: [o.kind === 'door' ? 'IFCDOOR' : 'IFCWINDOW', `.${t.ifc[0]}.`],
        ifcTail: `${(top - sill).toFixed(3)},${o.width.toFixed(3)},.${t.ifc[0]}.,.${t.ifc[1].replace(/LEFT$/, flip)}.,$`,
        list: { spec: [size, o.fire, o.rc, o.shade && { roller: 'Rollladen / roller shutter', venetian: 'Raffstore / venetian blind', screen: 'Screen' }[o.shade]].filter(Boolean).join(', '), qty: 1, unit: 'pcs' },
        props: [['Type', type], ['Sill_mm', Math.round(sill * 1000)], ['External', wall.outer ? 'yes' : 'no'], ['FireRating', o.fire ?? null], ['SecurityRating', o.rc ?? null], ['ThermalTransmittance_W_m2K', o.u ?? null], ['Shading', o.shade ?? null], ['Basis', 'entered sizes, no manufacturer data']],
      }];
      if (t.above && wall.outer) {
        // Rails of a sectional door reach as far into the room as the door is high; a roller sits right above the opening.
        const into = opensTo(b, o);
        const face = into > 0 ? hi : lo;
        const reach = t.above === 'rails' ? top + 0.4 : 0.35;
        const [n0, n1] = into > 0 ? [face, face + reach] : [face - reach, face];
        const [z0, z1] = [Math.min(top + (t.above === 'rails' ? 0.02 : 0.01), s.height - 0.05), Math.min(top + (t.above === 'rails' ? 0.2 : 0.36), s.height)];
        out.push({ id: o.id, key: `${o.id}|above`, trade: 'opening', tag: `${type}-above`, name: t.above === 'rails' ? ['Laufschienen des Sektionaltors', 'Rails of the sectional door'] : ['Kasten des Rolltors', 'Box of the roller door'], storey: i, material: 'galvanised', clash: 'body', near: [o.id], ifc: ['IFCBUILDINGELEMENTPROXY', '.NOTDEFINED.'],
          shapes: t.above === 'rails' ? [box(a - 0.1, a + 0.02, n0, n1, z0, z1), box(c - 0.02, c + 0.1, n0, n1, z0, z1)] : [box(a - 0.15, c + 0.15, n0, n1, z0, z1)] });
      }
      return out;
    });
  });
}
