import { frameOf, onRoomWall, ROOF_ID, roofLevel, roomAt } from './building';
import { cloneDesign } from './edit';
import { FIXTURES, heightOf, sizeOf } from './fixtures';
import type { Building, Design, Fixture, FixtureKind, HouseRoom, P3, ServiceRules, ServiceRun, Storey } from './model';
import { rangeOf } from './openings';
import { isAc, serviceRules, spanOf, tidy } from './services';
import { layersOf, onSpine, RISER, spineOf, type Spine } from './servicesPlan';
import { uid } from './template';

/**
 * Room AC units of a variable refrigerant flow system: size by area and use of the room, place, pipes and controllers, one outdoor
 * unit per storey. The load is an estimate per m²; a cooling load calculation and the selection program of the maker decide.
 */
/** Nominal sizes to choose from, kW. Usual steps, not products. */
export const AC_SIZES = [1.7, 2.2, 2.8, 3.6, 4.5, 5.6, 7.1, 9, 11.2, 14] as const;
export const AC_OUT = [12.1, 15.5, 22.4, 28, 33.5, 40, 45, 50.4, 56, 67, 80] as const;
/** The automatic layout takes no larger indoor unit; a large room gets several, m and kW. */
const MOST = 7.1;
const REACH = 7.4;
export const isRoomAc = (k: FixtureKind): boolean => k === 'acCassette' || k === 'acWall';
/** Housing of a size, mm. Own planning sizes. */
export const acHousing = (kind: FixtureKind, kw: number): P3 => (kind === 'acCassette' ? (kw <= 5.6 ? [570, 570, 250] : [840, 840, 250]) : kind === 'acWall' ? (kw <= 3.6 ? [850, 220, 300] : kw <= 5.6 ? [1000, 240, 320] : [1150, 260, 350]) : kw <= 33.5 ? [930, 770, 1700] : [1240, 770, 1700]);
/** Outer diameters of the copper pipes for suction gas and liquid, mm. Own starting values. */
export const copperFor = (kw: number): [gas: number, liquid: number] => (kw <= 5.6 ? [12.7, 6.4] : kw <= 14 ? [15.9, 9.5] : kw <= 22.4 ? [19.1, 9.5] : kw <= 33.5 ? [22.2, 9.5] : kw <= 45 ? [28.6, 12.7] : kw <= 67 ? [28.6, 15.9] : [34.9, 19.1]);
const INSULATION = 13;

export const loadOf = (r: HouseRoom, rules: ServiceRules): number => (r.l * r.w * (rules.coolLoad[r.use] ?? 0)) / 1000;
export interface AcNeed { room: HouseRoom; kw: number; n: number; size: number }
/** Load of a room and the units it needs. Null for a room without cooling. */
export function acNeed(r: HouseRoom, rules: ServiceRules): AcNeed | null {
  const kw = loadOf(r, rules);
  if (kw < 0.05) return null;
  const n = Math.max(Math.ceil(kw / MOST - 1e-6), Math.ceil(Math.max(r.l, r.w) / REACH - 1e-6));
  return { room: r, kw, n, size: AC_SIZES.find((x) => x >= kw / n - 1e-6) ?? 14 };
}
export const unitsIn = (b: Building, s: Storey, r: HouseRoom): Fixture[] => (b.fixtures ?? []).filter((x) => x.storey === s.id && isRoomAc(x.kind) && roomAt(s, x.x, x.y)?.id === r.id);
/** Nominal capacity of the room AC units in a room, kW. */
export const coolIn = (b: Building, s: Storey, r: HouseRoom): number => unitsIn(b, s, r).reduce((m, x) => m + (x.cool ?? 0), 0);

export type AcLeft = 'acNoRoute' | 'acNoPlace' | 'acNoDrain' | 'acNoRoof';
export interface AcPlan { design: Design; units: number; kw: number; controllers: number; left: { why: AcLeft; room: string }[] }
type Box = [lo: P3, hi: P3];
const r3 = (v: number) => Math.round(v * 1000) / 1000;
const hit = (p: Box, q: Box, gap: number) => [0, 1, 2].every((k) => p[0][k]! < q[1][k]! + gap && p[1][k]! > q[0][k]! - gap);
const legs = (pts: readonly P3[], w: number, h: number): Box[] => pts.slice(1).map((b, i) => {
  const a = pts[i]!;
  const e = Math.abs(a[2] - b[2]) > 0.05 ? [w / 2, h / 2, 0] : [w / 2, w / 2, h / 2];
  return [a.map((v, k) => Math.min(v, b[k]!) - e[k]!) as P3, a.map((v, k) => Math.max(v, b[k]!) + e[k]!) as P3];
});

/** Units, controllers and pipes of one storey. Rooms that have a unit keep it. */
export function planAc(design: Design, storey: string, lang: 'de' | 'en'): AcPlan | null {
  const d = cloneDesign(design);
  const b = d.building;
  const s = b?.storeys.find((x) => x.id === storey);
  if (!b || !s) return null;
  const t = (de: string, en: string) => (lang === 'de' ? de : en);
  const word = (k: FixtureKind) => FIXTURES[k].name[lang === 'de' ? 0 : 1];
  const rules = serviceRules(b);
  const fixtures = (b.fixtures ??= []);
  const left: AcPlan['left'] = [];
  // The pipes of the storey are laid again for all its units.
  if (b.services) b.services.runs = b.services.runs.filter((x) => x.storey !== s.id || !isAc(x));
  const runs = b.services?.runs ?? [];
  const sp = spineOf(b, s);
  const lv = sp && sp.wide >= 2.2 ? layersOf(b, s, sp) : null;
  const kind: FixtureKind = s.ceiling ? 'acCassette' : 'acWall';
  const solid: Box[] = [
    ...runs.filter((x) => x.storey === s.id).flatMap((x) => { const [w, h] = spanOf(x); const e = (x.insulation ?? 0) / 500; return legs(x.pts, w + e, h + e); }),
    ...fixtures.filter((x) => x.storey === s.id && FIXTURES[x.kind].mount !== 'floor').map((x): Box => { const [w, h] = x.turns % 2 ? [sizeOf(x)[1], sizeOf(x)[0]] : sizeOf(x); const [lo, hi] = heightOf(x, s); return [[x.x - w / 2000, x.y - h / 2000, lo], [x.x + w / 2000, x.y + h / 2000, hi]]; }),
  ];
  const free = (list: Box[], gap: number) => !list.some((p) => solid.some((q) => hit(p, q, gap)));

  // ---- Lanes in the corridor beside the ducts ----
  const span = (w: number, c: number, z: number): Box => legs([onSpine(sp!, sp!.from + 0.3, c, z), onSpine(sp!, sp!.to - 0.3, c, z)], w, w)[0]!;
  // Each lane also keeps clear of the rods that hang the trays and ducts beside or below it.
  const rods = !sp || !lv ? [] : runs.filter((x) => x.storey === s.id && x.shape !== 'pipe' && x.pts.length === 2 && Math.abs(x.pts[0]![2] - x.pts[1]![2]) < 0.01).flatMap((x) => {
    const c = (q: P3) => sp.way * ((sp.along ? q[0] : q[1]) - sp.zero);
    const u = (q: P3) => (sp.along ? q[1] : q[0]);
    if (Math.abs(u(x.pts[0]!) - u(x.pts[1]!)) < 5 || c(x.pts[0]!) < 0 || c(x.pts[0]!) > sp.wide) return [];
    return [-1, 1].map((k) => c(x.pts[0]!) + k * (x.size[0] / 2000 + 0.04));
  });
  const lanes: number[] = [];
  // The middle of the corridor first, where the pipes hang between the rods of the power tray.
  const tries = Array.from({ length: 160 }, (_, i) => r3(i < 80 ? 0.94 + i / 100 : 0.7 + (i - 80) / 100));
  if (sp && lv) for (const w of [0.062, 0.044, 0.054]) {
    for (const c of tries) if (c < sp.wide - 0.3 && lanes.every((x) => Math.abs(x - c) > 0.075) && rods.every((x) => Math.abs(x - c) > w / 2 + 0.024) && free([span(w, c, lv.duct)], 0.03)) { lanes.push(c); break; }
  }
  const routed = lanes.length === 3 ? { sp: sp!, lv: lv!, lanes: lanes as [number, number, number] } : null;
  const OFF = [-0.07, 0, 0.07] as const;
  /** Three pipes from the corridor above the unit and down into it. */
  const branch = (u: number, c: number, top: number): P3[][] => routed!.lanes.map((lane, k) => [onSpine(sp!, u + OFF[k]!, lane, lv!.duct), onSpine(sp!, u + OFF[k]!, lane, lv!.cross), onSpine(sp!, u + OFF[k]!, c, lv!.cross), onSpine(sp!, u + OFF[k]!, c, top - 0.03)]);
  const uc = (x: number, y: number): [number, number] => { const [u, v] = sp!.along ? [y, x] : [x, y]; return [u, sp!.way * (v - sp!.zero)]; };
  const beside = (r: HouseRoom) => !!sp && (sp.along ? Math.abs(r.x + r.l - sp.room.x) < 0.02 || Math.abs(r.x - sp.room.x - sp.room.l) < 0.02 : Math.abs(r.y + r.w - sp.room.y) < 0.02 || Math.abs(r.y - sp.room.y - sp.room.w) < 0.02);
  const thick = [12.7, 6.4, 25].map((v, k) => (v + (k < 2 ? 2 * INSULATION : 12)) / 1000);

  // ---- Units ----
  const ends: { u: number; kw: number; pts: P3[][]; name: string }[] = [];
  const lay = (r: HouseRoom, x: Fixture): boolean => {
    if (!routed || !beside(r)) return false;
    const [u, c] = uc(x.x, x.y);
    const hi = heightOf(x, s)[1];
    const high = Math.min(hi, x.kind === 'acWall' ? hi : lv!.cross);
    const pts = branch(u, c, high);
    ends.push({ u, kw: x.cool ?? 0, pts, name: r.name });
    pts.forEach((p, k) => solid.push(...legs(p, thick[k]!, thick[k]!)));
    return true;
  };
  let made = 0;
  let controllers = 0;
  let kw = 0;
  for (const r of s.rooms) {
    const need = acNeed(r, rules);
    const own = unitsIn(b, s, r);
    for (const x of own) { kw += x.cool ?? 0; if (!lay(r, x)) left.push({ why: 'acNoRoute', room: r.name }); }
    if (need && !own.length) {
      const size = acHousing(kind, need.size);
      const [w, h] = [size[0] / 2000, size[1] / 2000];
      for (let i = 0; i < need.n; i++) {
        const long = r.l >= r.w;
        const want: [number, number] = long ? [r.x + (r.l * (i + 0.5)) / need.n, r.y + r.w / 2] : [r.x + r.l / 2, r.y + (r.w * (i + 0.5)) / need.n];
        const reach = (long ? r.l : r.w) / need.n / 2;
        const z = kind === 'acCassette' ? r3(s.ceiling! + size[2] / 1000 - 0.035) : undefined;
        const spots: { x: number; y: number; turns: 0 | 1 | 2 | 3; far: number }[] = [];
        if (kind === 'acCassette') {
          for (let x = r.x + w + 0.3; x <= r.x + r.l - w - 0.3 + 1e-6; x += 0.05) for (let y = r.y + h + 0.5; y <= r.y + r.w - h - 0.5 + 1e-6; y += 0.1) if (Math.abs(long ? x - want[0] : y - want[1]) <= reach) spots.push({ x: r3(x), y: r3(y), turns: 0, far: Math.hypot(x - want[0], y - want[1]) });
        } else {
          // At the wall, near the corridor first, clear of doors and windows.
          for (let q = 0; q < 2 * (r.l + r.w); q += 0.1) {
            const at = q < r.l ? [r.x + q, r.y + 0.1] : q < 2 * r.l ? [r.x + q - r.l, r.y + r.w - 0.1] : q < 2 * r.l + r.w ? [r.x + 0.1, r.y + q - 2 * r.l] : [r.x + r.l - 0.1, r.y + q - 2 * r.l - r.w];
            const seat = onRoomWall(b, r, at[0]!, at[1]!, size);
            if (!seat) continue;
            const blocked = s.openings.some((o) => Math.abs(o.x - seat.x) < (o.dir ? 0.4 : o.width / 2 + w) && Math.abs(o.y - seat.y) < (o.dir ? o.width / 2 + w : 0.4) && rangeOf(o)[1] > (z ?? FIXTURES.acWall.z!) - size[2] / 2000);
            if (!blocked) spots.push({ ...seat, far: Math.hypot(seat.x - want[0], seat.y - want[1]) + (sp && beside(r) ? 2 * Math.abs(uc(seat.x, seat.y)[1] < 0 ? uc(seat.x, seat.y)[1] : uc(seat.x, seat.y)[1] - sp.wide) : 0) });
          }
        }
        spots.sort((p, q) => p.far - q.far);
        const fixture = (p: (typeof spots)[number]): Fixture => ({ id: uid('fx'), kind, name: word(kind), storey: s.id, x: p.x, y: p.y, turns: p.turns, size, cool: need.size, ...(z !== undefined && { z }) });
        const ok = (p: (typeof spots)[number]) => {
          const x = fixture(p);
          const [lo, hi] = heightOf(x, s);
          const [a, c] = p.turns % 2 ? [h, w] : [w, h];
          if (!free([[[p.x - a, p.y - c, lo], [p.x + a, p.y + c, hi]]], 0.06)) return false;
          if (!routed || !beside(r)) return true;
          const [u, v] = uc(p.x, p.y);
          return free(branch(u, v, hi).flatMap((q, k) => legs(q, thick[k]!, thick[k]!)), 0.02);
        };
        const p = spots.find(ok);
        if (!p) { left.push({ why: 'acNoPlace', room: r.name }); continue; }
        const x = fixture(p);
        fixtures.push(x);
        made++;
        kw += need.size;
        const [lo, hi] = heightOf(x, s);
        const [a, c] = p.turns % 2 ? [h, w] : [w, h];
        solid.push([[p.x - a, p.y - c, lo], [p.x + a, p.y + c, hi]]);
        if (!lay(r, x)) left.push({ why: 'acNoRoute', room: r.name });
      }
    }
    // Every room with an AC unit gets a controller beside its door.
    if (unitsIn(b, s, r).length && !fixtures.some((x) => x.storey === s.id && x.kind === 'roomController' && roomAt(s, x.x, x.y)?.id === r.id)) {
      const door = s.openings.find((o) => o.kind === 'door' && o.x > r.x - 0.1 && o.x < r.x + r.l + 0.1 && o.y > r.y - 0.1 && o.y < r.y + r.w + 0.1);
      const at = door ? [1, -1].flatMap((n) => [0.35, 0.6, 0.9].map((e) => (door.dir ? [door.x + (door.x < r.x + r.l / 2 ? 0.1 : -0.1), door.y + n * (door.width / 2 + e)] : [door.x + n * (door.width / 2 + e), door.y + (door.y < r.y + r.w / 2 ? 0.1 : -0.1)]))) : [[r.x + 0.1, r.y + r.w / 2]];
      for (const [x, y] of at) {
        const seat = onRoomWall(b, r, x!, y!, FIXTURES.roomController.size);
        if (!seat || !free([[[seat.x - 0.06, seat.y - 0.06, 1.44], [seat.x + 0.06, seat.y + 0.06, 1.56]]], 0.02)) continue;
        fixtures.push({ id: uid('fx'), kind: 'roomController', name: word('roomController'), storey: s.id, ...seat });
        controllers++;
        break;
      }
    }
  }
  if (!fixtures.length) delete b.fixtures;

  // ---- Pipes ----
  if (routed && ends.length) {
    const list = (b.services ??= { runs: [] }).runs;
    const run = (x: Omit<ServiceRun, 'id' | 'storey' | 'shape'>) => { const pts = tidy(x.pts); if (pts.length > 1) list.push({ ...x, shape: 'pipe', id: uid('sv'), storey: s.id, pts }); };
    const od = (v: number): [number, number] => [v, v];
    for (const e of ends) {
      const c = copperFor(e.kw);
      run({ sys: 'KMS', size: od(c[0]), insulation: INSULATION, name: t(`Kältemittel Sauggas ${e.name}`, `Refrigerant gas ${e.name}`), pts: e.pts[0]! });
      run({ sys: 'KMF', size: od(c[1]), insulation: INSULATION, name: t(`Kältemittel flüssig ${e.name}`, `Refrigerant liquid ${e.name}`), pts: e.pts[1]! });
      run({ sys: 'KON', size: od(25), insulation: 6, name: t(`Kondensat ${e.name}`, `Condensate ${e.name}`), pts: [...e.pts[2]!].reverse() });
    }
    const [lo, hi] = [Math.min(...ends.map((e) => e.u)), Math.max(...ends.map((e) => e.u))];
    // Where both pipes leave the corridor towards the shaft: between the risers of the air.
    const corner0 = sp!.shaft ? (sp!.along ? sp!.shaft.y : sp!.shaft.x) + RISER.ac[0] : null;
    const leave = (u: number) => [0, 1].flatMap((k) => legs([onSpine(sp!, u + (1 - k) * 0.12, routed.lanes[k]!, lv!.cross), onSpine(sp!, u + (1 - k) * 0.12, RISER.ac[1] - 1.3, lv!.cross)], thick[k]!, thick[k]!));
    const corner = corner0 === null ? null : ([0, 0.1, -0.1, 0.2, 0.3, 0.4, -0.2, 0.5].map((v) => corner0 + v).find((u) => free(leave(u), 0.02)) ?? corner0);
    const name = [t(`Kältemittel Sauggas ${s.name}`, `Refrigerant gas ${s.name}`), t(`Kältemittel flüssig ${s.name}`, `Refrigerant liquid ${s.name}`), t(`Kondensat ${s.name}`, `Condensate ${s.name}`)];
    for (const k of [0, 1] as const) {
      const from = corner === null ? lo + OFF[k] : corner + (1 - k) * 0.12;
      for (const dir of [-1, 1]) {
        const part = ends.filter((e) => (e.u + OFF[k] - from) * dir > 0.01);
        if (!part.length) continue;
        const end = dir < 0 ? Math.min(...part.map((e) => e.u)) + OFF[k] : Math.max(...part.map((e) => e.u)) + OFF[k];
        run({ sys: k ? 'KMF' : 'KMS', size: od(copperFor(part.reduce((m, e) => m + e.kw, 0))[k]), insulation: INSULATION, name: name[k]!, pts: [onSpine(sp!, from, routed.lanes[k], lv!.duct), onSpine(sp!, end, routed.lanes[k], lv!.duct)] });
      }
    }
    // Condensate goes to the waste pipe in the wall of the restrooms.
    const waste = list.find((x) => x.storey === s.id && x.sys === 'SW' && x.dn === 100 && x.pts.length === 2 && Math.abs(x.pts[0]![2] - x.pts[1]![2]) < 0.1 && x.pts.every((p) => p[2] < 1) && Math.hypot(x.pts[0]![0] - x.pts[1]![0], x.pts[0]![1] - x.pts[1]![1]) > 1);
    const lane = routed.lanes[2];
    const [first, last] = [lo + OFF[2], hi + OFF[2]];
    if (waste) {
      const [wall, far] = uc(...(waste.pts[1]!.slice(0, 2) as [number, number]));
      const [, near] = uc(...(waste.pts[0]!.slice(0, 2) as [number, number]));
      const c = far + Math.sign(near - far) * 0.18;
      const way = (u: number) => [onSpine(sp!, u, lane, lv!.duct), onSpine(sp!, u, lane, lv!.cross), onSpine(sp!, u, c, lv!.cross), onSpine(sp!, u, c, waste.pts[1]![2]), onSpine(sp!, wall, c, waste.pts[1]![2])];
      const drop = [0.3, -0.3, 0.36, -0.36, 0.45, -0.45, 0.24, -0.24, 0.16, -0.16].map((v) => wall + v).find((u) => free(legs(way(u).slice(0, 4), 0.052, 0.052), 0.02)) ?? wall;
      const down = way(drop);
      run({ sys: 'KON', size: od(40), insulation: 6, name: name[2]!, pts: [onSpine(sp!, Math.min(first, drop), lane, lv!.duct), ...down] });
      if (last > drop) run({ sys: 'KON', size: od(32), insulation: 6, name: name[2]!, pts: [onSpine(sp!, last, lane, lv!.duct), onSpine(sp!, drop, lane, lv!.duct)] });
    } else { left.push({ why: 'acNoDrain', room: s.name }); run({ sys: 'KON', size: od(40), insulation: 6, name: name[2]!, pts: [onSpine(sp!, first, lane, lv!.duct), onSpine(sp!, last, lane, lv!.duct)] }); }
  }
  return { design: d, units: made, kw, controllers, left };
}

/** Storeys with room AC units and the outdoor unit each needs. */
export function acSystems(b: Building): { storey: Storey; no: number; kw: number; size: number }[] {
  const rules = serviceRules(b);
  return b.storeys.flatMap((s, no) => {
    const kw = (b.fixtures ?? []).filter((x) => x.storey === s.id && isRoomAc(x.kind)).reduce((m, x) => m + (x.cool ?? 0), 0);
    return kw > 0 ? [{ storey: s, no, kw, size: AC_OUT.find((x) => x >= kw * rules.coolShare - 1e-6) ?? AC_OUT[AC_OUT.length - 1]! }] : [];
  });
}

/** Units in one row on the roof and the space they need, m. */
const ROW = 5;
const PITCH = 1.34;
const DEEP = 2.4;
const LANE = 0.075;
/** Heights of liquid and gas above the covering, m. */
const HEIGHT = [0.65, 0.5] as const;
export const acSpace = (n: number): { w: number; h: number } => ({ w: Math.min(ROW, n) * PITCH, h: Math.ceil(n / ROW) * DEEP });
/** One outdoor unit per storey on a flat roof, in rows south of (x, y), with both refrigerant pipes through the shaft. */
export function acOnRoof(design: Design, lang: 'de' | 'en', x0: number, y0: number): { design: Design; left: AcLeft[] } {
  const d = cloneDesign(design);
  const b = d.building!;
  const t = (de: string, en: string) => (lang === 'de' ? de : en);
  const deck = roofLevel(b);
  const list = acSystems(b);
  if (!list.length) return { design, left: [] };
  if (deck === null || !b.services) return { design, left: ['acNoRoof'] };
  const f = frameOf(b);
  const left: AcLeft[] = [];
  b.fixtures = b.fixtures!.filter((x) => x.kind !== 'acOutdoor' || x.storey !== ROOF_ID);
  const old = new Set(b.services.runs.filter((x) => (x.sys === 'KMS' || x.sys === 'KMF') && x.pts.some((p, i) => i && Math.abs(p[2] - x.pts[i - 1]![2]) > 1.2)).map((x) => x.id));
  b.services.runs = b.services.runs.filter((x) => !old.has(x.id) && !(x.sys.startsWith('KM') && x.hang === false));
  const n = list.length;
  // The highest storey rises next to the ducts and turns west first; so no pipe crosses another one.
  const order = [...list].reverse();
  order.forEach((q, i) => {
    const sp: Spine | null = spineOf(b, q.storey);
    const main = (sys: string) => b.services!.runs.find((x) => x.storey === q.storey.id && x.sys === sys && x.name.endsWith(q.storey.name) && x.pts.length === 2);
    const mains = [main('KMS'), main('KMF')];
    const row = Math.floor(i / ROW);
    const col = i % ROW;
    const size = acHousing('acOutdoor', q.size);
    const y = y0 + 0.9 + row * DEEP;
    // The innermost lane belongs to the nearest unit in the nearest row; the last unit of a row takes the northern line.
    const x = x0 + (Math.min(ROW, n - row * ROW) - col - 0.5) * PITCH;
    const unit: Fixture = { id: uid('fx'), kind: 'acOutdoor', name: t(`Klima-Außeneinheit ${q.storey.name}`, `AC outdoor unit ${q.storey.name}`), storey: ROOF_ID, x: r3(x), y: r3(y + 0.55 + size[1] / 2000), turns: 0, size, cool: q.size };
    b.fixtures!.push(unit);
    if (!sp?.shaft || mains.some((m) => !m)) { left.push('acNoRoof'); return; }
    const lv = layersOf(b, q.storey, sp);
    const base = f.levels[q.no]!;
    const depth = RISER.ac[1] - 0.16 * i;
    const lane = x0 - 0.2 - i * LANE;
    for (const k of [0, 1] as const) {
      const c = main(k ? 'KMF' : 'KMS')!;
      const u = sp.along ? c.pts[0]![1] : c.pts[0]![0];
      const cLane = sp.way * ((sp.along ? c.pts[0]![0] : c.pts[0]![1]) - sp.zero);
      const z = r3(deck + HEIGHT[k] - base);
      const common = { sys: k ? 'KMF' : 'KMS', shape: 'pipe' as const, size: [copperFor(q.size)[k], copperFor(q.size)[k]] as [number, number], insulation: INSULATION, storey: q.storey.id };
      const foot = onSpine(sp, u, depth, lv.cross);
      b.services!.runs.push({ ...common, id: uid('sv'), name: k ? t(`Kältemittel flüssig ${q.storey.name}`, `Refrigerant liquid ${q.storey.name}`) : t(`Kältemittel Sauggas ${q.storey.name}`, `Refrigerant gas ${q.storey.name}`), pts: tidy([onSpine(sp, u, cLane, lv.duct), onSpine(sp, u, cLane, lv.cross), foot]) });
      const line = y + (col * LANE);
      b.services!.runs.push({ ...common, id: uid('sv'), hang: false, name: k ? t(`Steigleitung Kältemittel flüssig ${q.storey.name}`, `Refrigerant liquid riser ${q.storey.name}`) : t(`Steigleitung Kältemittel Sauggas ${q.storey.name}`, `Refrigerant gas riser ${q.storey.name}`),
        pts: tidy([foot, [foot[0], foot[1], z], [lane, foot[1], z], [lane, line, z], [unit.x, line, z], [unit.x, unit.y - size[1] / 2000 + 0.02, z]]) });
    }
  });
  return { design: d, left: [...new Set(left)] };
}

/** Takes the room AC off one storey, or off the whole building with its outdoor units. Room controllers stay. */
export function removeAc(design: Design, storey: string | null): Design | null {
  const d = cloneDesign(design);
  const b = d.building;
  if (!b) return null;
  const before = (b.fixtures?.length ?? 0) + (b.services?.runs.length ?? 0);
  const here = (s: string) => storey === null || s === storey;
  b.fixtures = b.fixtures?.filter((x) => !(isRoomAc(x.kind) && here(x.storey)) && !(storey === null && x.kind === 'acOutdoor'));
  if (!b.fixtures?.length) delete b.fixtures;
  if (b.services) b.services.runs = b.services.runs.filter((x) => !isAc(x) || !here(x.storey));
  return (b.fixtures?.length ?? 0) + (b.services?.runs.length ?? 0) < before ? d : null;
}
/** Own starting value: a unit heats a tenth more than it cools. */
export const HEAT_SHARE = 1.1;
export interface AcRoom { storey: Storey; no: number; room: HouseRoom; load: number; cool: number; units: number; heat: number; controller: boolean }
/** Every room with a load or a unit. */
export function acRooms(b: Building): AcRoom[] {
  const rules = serviceRules(b);
  return b.storeys.flatMap((storey, no) => {
    const own = (b.fixtures ?? []).filter((x) => x.storey === storey.id && (isRoomAc(x.kind) || x.kind === 'roomController')).map((x) => ({ x, room: roomAt(storey, x.x, x.y)?.id }));
    return storey.rooms.flatMap((room) => {
      const load = loadOf(room, rules);
      const units = own.filter((q) => q.room === room.id && isRoomAc(q.x.kind));
      if (load < 0.05 && !units.length) return [];
      const cool = units.reduce((m, q) => m + (q.x.cool ?? 0), 0);
      return [{ storey, no, room, load, cool, units: units.length, heat: cool * HEAT_SHARE, controller: own.some((q) => q.room === room.id && q.x.kind === 'roomController') }];
    });
  });
}
/** Gives a unit that was placed by hand the size its room still needs, or that the next storey without an outdoor unit needs. */
export function sizeAc(design: Design, id: string): Design {
  const d = cloneDesign(design);
  const b = d.building;
  const x = b?.fixtures?.find((q) => q.id === id);
  if (!b || !x || (!isRoomAc(x.kind) && x.kind !== 'acOutdoor')) return design;
  const s = b.storeys.find((q) => q.id === x.storey);
  if (x.kind === 'acOutdoor') {
    const list = acSystems(b);
    const no = b.fixtures!.filter((q) => q.kind === 'acOutdoor' && q !== x).length;
    x.cool = (list[no] ?? list[list.length - 1])?.size ?? AC_OUT[0];
  } else {
    delete x.cool;
    const room = s && roomAt(s, x.x, x.y);
    const rest = room ? loadOf(room, serviceRules(b)) - coolIn(b, s, room) : 0;
    x.cool = AC_SIZES.find((v) => v >= Math.min(rest, MOST) - 1e-6) ?? MOST;
    if (x.kind === 'acCassette' && s?.ceiling) x.z = r3(s.ceiling + 0.215);
  }
  x.size = acHousing(x.kind, x.cool);
  return d;
}
