import { frameOf, roofLevel, roomAt, storeyNo } from './building';
import { cloneDesign } from './edit';
import { FIXTURES, seatOf, sizeOf } from './fixtures';
import type { Building, Design, Fixture, FixtureKind, HouseRoom, P3, RoomUse, ServiceRules, ServiceRun, Storey } from './model';
import { serviceRules, steelSize, tidy } from './services';
import { uid } from './template';

/**
 * First layout of sprinklers, ventilation, trays and water for one storey with a corridor. It places what an engineer would
 * draw first and names what it left out. Areas, speeds and distances come from the rules of the project (own starting values);
 * a hydraulic, acoustic or fire protection calculation is not part of it.
 */
export type ServicePart = 'fire' | 'air' | 'tray' | 'water';
export type Left = 'noCorridor' | 'narrow' | 'low' | 'noShaft' | 'dry' | 'away' | 'noWall';
export interface Planned { design: Design; runs: number; parts: number; left: { why: Left; room: string }[]; flow: number; heads: number }

/** Outdoor air as persons per m², own starting values. */
const PEOPLE: Partial<Record<RoomUse, number>> = { office: 1 / 12.6, study: 1 / 12, meeting: 1 / 3, conference: 1 / 1.5, reception: 1 / 12, living: 1 / 15 };
/** Rooms with extract air only, m³/h per m². */
const EXTRACT: Partial<Record<RoomUse, number>> = { wc: 7, bath: 7, other: 2, storage: 1, packing: 3, kitchen: 7, laundry: 5 };
/** Water does harm there; the fire protection concept decides. */
const DRY: RoomUse[] = ['server', 'electric', 'lift', 'stairwell', 'plant'];
export const DUCTS = [100, 125, 160, 200, 250, 315, 400];
const SIDES = [150, 200, 250, 300, 350, 400, 450, 500, 600, 700, 800, 900, 1000, 1200, 1400];
export const airOf = (r: HouseRoom, rules: ServiceRules): { supply: number; extract: number } => {
  const a = r.l * r.w;
  const persons = PEOPLE[r.use];
  const supply = persons ? Math.max(1, Math.round(a * persons)) * rules.airPerson : 0;
  return { supply, extract: supply || Math.round((EXTRACT[r.use] ?? 0) * a) };
};
export const roundFor = (flow: number, speed: number): number => DUCTS.find((d) => flow / 3600 / (Math.PI * (d / 2000) ** 2) <= speed) ?? DUCTS[DUCTS.length - 1]!;
/** Width for a given height, mm. */
export const widthFor = (flow: number, speed: number, h: number): number => SIDES.find((w) => flow / 3600 / ((w * h) / 1e6) <= speed) ?? SIDES[SIDES.length - 1]!;
/** Steel pipe by the number of heads behind it. Own starting values, not a hydraulic calculation. */
export const headPipe = (heads: number): number => (heads <= 1 ? 20 : heads <= 3 ? 25 : heads <= 6 ? 32 : heads <= 12 ? 50 : heads <= 40 ? 80 : 100);
const r3 = (v: number) => Math.round(v * 1000) / 1000;
export const pipe = (sys: string, dn: number) => ({ sys, shape: 'pipe' as const, size: steelSize(dn), dn });

/** Corridor as the spine: u runs along it, c across it from the side of the shaft room. */
export interface Spine { room: HouseRoom; along: 0 | 1; from: number; to: number; wide: number; /** Across coordinate of c = 0 and direction of c. */ zero: number; way: 1 | -1; shaft: HouseRoom | null }
export function spineOf(b: Building, s: Storey): Spine | null {
  const halls = s.rooms.filter((r) => r.use === 'hall').sort((p, q) => Math.max(q.l, q.w) - Math.max(p.l, p.w));
  const room = halls[0];
  if (!room) return null;
  const along = room.l >= room.w ? 0 : 1;
  const shaftAt = b.shaft && roomAt(s, b.shaft.x, b.shaft.y);
  const beside = (r: HouseRoom) => (along ? Math.abs(r.x + r.l - room.x) < 0.02 || Math.abs(r.x - room.x - room.l) < 0.02 : Math.abs(r.y + r.w - room.y) < 0.02 || Math.abs(r.y - room.y - room.w) < 0.02);
  const shaft = shaftAt && beside(shaftAt) ? shaftAt : null;
  const [from, len, v0, wide] = along ? [room.y, room.w, room.x, room.l] : [room.x, room.l, room.y, room.w];
  // Without a shaft the lower side counts.
  const high = !!shaft && (along ? shaft.x > room.x : shaft.y > room.y);
  return { room, along, from, to: from + len, wide, zero: high ? v0 + wide : v0, way: high ? -1 : 1, shaft };
}
const put = (sp: Spine, u: number, c: number, z: number): P3 => { const v = sp.zero + sp.way * c; return sp.along ? [v, u, z] : [u, v, z]; };

/** Places across the corridor, m from the wall at the shaft. */
export const LANE = { supply: 0.325, fire: 0.75, power: 1.1, data: 1.6, extract: 0.325 };
/** Risers in the shaft room: u from its corner, c into the room (negative). */
export const RISER = { supply: [1.15, -2.4], extract: [2.65, -2.4], fire: [3.4, -3.8], power: [0.3, -1.1], data: [0.68, -0.7], busway: [0.2, -1.7], ac: [1.8, -3] } as const;
export interface Levels { duct: number; h: number; cross: number; crossH: number; tray: number }
/** Heights for the layers above a corridor: ducts on top, crossing branches below them, trays at the bottom. */
export function levelsFor(s: Storey, mainFlow: number, rules: ServiceRules, top = s.height - 0.1): Levels {
  const h = [200, 250, 300, 400, 500].find((x) => widthFor(mainFlow, rules.mainSpeed, x) <= 450) ?? 500;
  const crossH = mainFlow > 2000 ? 0.25 : 0.14;
  const low = top - h / 1000;
  const cross = low - crossH / 2 - 0.035;
  return { duct: low + h / 2000, h, cross, crossH, tray: r3(cross - crossH / 2 - 0.055) };
}

/** Heights above the corridor of a storey, as its automatic layout uses them. */
export function layersOf(b: Building, s: Storey, sp: Spine): Levels {
  const rules = serviceRules(b);
  const split = sp.shaft ? (sp.along ? sp.shaft.y : sp.shaft.x) + RISER.supply[0] : sp.from;
  const sums = { w: [0, 0], e: [0, 0] };
  for (const r of s.rooms) {
    if (r === sp.room) continue;
    const beside = sp.along ? Math.abs(r.x + r.l - sp.room.x) < 0.02 || Math.abs(r.x - sp.room.x - sp.room.l) < 0.02 : Math.abs(r.y + r.w - sp.room.y) < 0.02 || Math.abs(r.y - sp.room.y - sp.room.w) < 0.02;
    if (!beside) continue;
    const q = airOf(r, rules);
    const m = (sp.along ? r.y + r.w / 2 : r.x + r.l / 2) < split ? sums.w : sums.e;
    m[0]! += q.supply; m[1]! += q.extract;
  }
  return levelsFor(s, Math.max(...sums.w, ...sums.e, 1), rules);
}

export function planStorey(design: Design, storey: string, parts: readonly ServicePart[], lang: 'de' | 'en'): Planned | null {
  if (!design.building) return null;
  const d = cloneDesign(design);
  const b = d.building!;
  const s = b.storeys.find((x) => x.id === storey);
  if (!s) return null;
  const t = (de: string, en: string) => (lang === 'de' ? de : en);
  const rules = serviceRules(b);
  const left: Planned['left'] = [];
  const runs: ServiceRun[] = [];
  const made: Fixture[] = [];
  const done = (): Planned => {
    if (runs.length) (b.services ??= { runs: [] }).runs.push(...runs);
    if (made.length) (b.fixtures ??= []).push(...made);
    return { design: d, runs: runs.length, parts: made.length, left, flow: Math.round(flow), heads: made.filter((x) => x.kind === 'sprinkler').length };
  };
  let flow = 0;
  const run = (x: Omit<ServiceRun, 'id' | 'storey'>) => { const pts = tidy(x.pts); if (pts.length > 1) runs.push({ ...x, id: uid('sv'), storey, pts }); };
  const part = (kind: FixtureKind, p: P3, z?: number) => { const seat = seatOf(b, s, kind, p[0], p[1]); if (seat) made.push({ id: uid('fx'), kind, name: FIXTURES[kind].name[lang === 'de' ? 0 : 1], storey, ...seat, x: p[0], y: p[1], ...(z !== undefined && { z }) }); };
  const sp = spineOf(b, s);
  if (!sp) { left.push({ why: 'noCorridor', room: s.name }); return done(); }
  if (sp.wide < 2.2) { left.push({ why: 'narrow', room: sp.room.name }); return done(); }
  const { room: hall, along } = sp;
  // Rooms on both sides of the corridor.
  const sides = s.rooms.filter((r) => r !== hall).map((r) => {
    const [u0, lu, v0, lv] = along ? [r.y, r.w, r.x, r.l] : [r.x, r.l, r.y, r.w];
    const [hv, hw] = along ? [hall.x, hall.l] : [hall.y, hall.w];
    const side = Math.abs(v0 + lv - hv) < 0.02 ? -1 : Math.abs(v0 - hv - hw) < 0.02 ? 1 : 0;
    // c of the wall next to the corridor and the direction into the room.
    const near = side * sp.way < 0;
    return { r, u0, lu, deep: lv, side, c0: near ? 0 : sp.wide, into: near ? -1 : 1 };
  });
  for (const x of sides) if (!x.side && x.r.use !== 'garage') left.push({ why: 'away', room: x.r.name });
  const rooms = sides.filter((x) => x.side);
  const air = rooms.map((x) => ({ x, ...airOf(x.r, rules) }));
  const corner = sp.shaft ? (along ? sp.shaft.y : sp.shaft.x) : null;
  const total = air.reduce((q, x) => q + x.supply, 0);
  /** Mains leave the shaft to both sides. */
  const split = corner === null ? sp.from : corner + RISER.supply[0];
  const [west, east] = [air.filter((x) => x.x.u0 + x.x.lu / 2 < split), air.filter((x) => x.x.u0 + x.x.lu / 2 >= split)];
  const sum = (list: typeof air, k: 'supply' | 'extract') => list.reduce((q, x) => q + x[k], 0);
  const lv = layersOf(b, s, sp);
  const ceiling = s.ceiling ?? s.height;
  if (s.ceiling && lv.tray - 0.03 - 0.041 < s.ceiling) { left.push({ why: 'low', room: s.name }); return done(); }
  if (corner === null) left.push({ why: 'noShaft', room: s.name });
  /** Ways across the corridor below the ducts: u and half width. New ones keep away from those that are there. */
  const taken: [number, number][] = [];
  if (corner !== null) { if (parts.includes('tray')) taken.push([corner + RISER.data[0], rules.trayData / 2000 + 0.09]); if (parts.includes('air')) taken.push([corner + RISER.extract[0], widthFor(sum([...west, ...east], 'extract'), rules.mainSpeed * 1.1, Math.round(lv.crossH * 1000)) / 2000]); if (parts.includes('fire')) taken.push([corner + RISER.fire[0], 0.06]); }
  const freeAt = (u: number, half: number, more: [number, number][] = []): number => {
    const ok = (v: number) => ![...taken, ...more].some(([w, h]) => Math.abs(w - v) < h + half + 0.05);
    for (let i = 0; i <= 14; i++) for (const v of [u + i * 0.05, u - i * 0.05]) if (ok(v)) return r3(v);
    return u;
  };
  const cross = (u: number, half: number) => { const v = freeAt(u, half); taken.push([v, half]); return v; };
  /** Parts of a wide room next to each other, m. */
  const baysOf = (x: (typeof rooms)[number], most: number) => { const n = Math.max(1, Math.ceil(x.lu / most - 0.01)); return Array.from({ length: n }, (_, i) => x.u0 + ((i + 0.5) * x.lu) / n); };

  // ---- Sprinklers ----
  if (parts.includes('fire')) {
    const heads: { u: number; n: number }[] = [];
    const at = LANE.fire;
    for (const x of rooms) {
      if (DRY.includes(x.r.use)) { if (x.r.use !== 'stairwell' && x.r.use !== 'lift') left.push({ why: 'dry', room: x.r.name }); continue; }
      const bays = baysOf(x, rules.headGap);
      const n = Math.max(Math.ceil((x.lu / bays.length) * x.deep / rules.headArea - 0.01), Math.ceil(x.deep / rules.headGap - 0.01), Math.ceil(x.deep / 2 / rules.headWall - 0.01));
      for (const mid of bays) {
        const u = cross(mid, 0.03);
        const far = (k: number) => x.c0 + (x.into * x.deep * (k + 0.5)) / n;
        run({ ...pipe('SPR', headPipe(n)), name: t(`Sprinkler ${x.r.name}`, `Sprinkler ${x.r.name}`), pts: [put(sp, u, at, lv.duct), put(sp, u, at, lv.cross), put(sp, u, far(n - 1), lv.cross)] });
        for (let k = 0; k < n; k++) { run({ ...pipe('SPR', 15), name: t('Anschluss Sprinkler', 'Sprinkler drop'), pts: [put(sp, u, far(k), lv.cross), put(sp, u, far(k), ceiling)], hang: false }); part('sprinkler', put(sp, u, far(k), 0)); }
        heads.push({ u, n });
      }
    }
    // Corridor: heads directly on the main, between the branches.
    const gap = Math.min(3.6, rules.headGap, rules.headArea / sp.wide);
    const n = Math.max(1, Math.round((sp.to - sp.from) / gap));
    const step = (sp.to - sp.from) / n;
    for (let i = 0; i < n; i++) {
      // Not where something crosses below the main.
      const u = freeAt(sp.from + step * (i + 0.5), 0.06, corner !== null && parts.includes('tray') ? [[corner + RISER.power[0], 0.15]] : []);
      run({ ...pipe('SPR', 15), name: t('Anschluss Sprinkler', 'Sprinkler drop'), pts: [put(sp, u, at, lv.duct), put(sp, u, at, ceiling)], hang: false });
      part('sprinkler', put(sp, u, at, 0));
      heads.push({ u, n: 1 });
    }
    const first = corner === null ? sp.from : corner + RISER.fire[0];
    const [lo, hi] = [Math.min(...heads.map((h) => h.u)), Math.max(...heads.map((h) => h.u))];
    const count = (f: (u: number) => boolean) => heads.filter((h) => f(h.u)).reduce((q, h) => q + h.n, 0);
    const all = heads.reduce((q, h) => q + h.n, 0);
    const name = t(`Sprinklerhauptleitung ${s.name}`, `Sprinkler main ${s.name}`);
    if (lo < first - 0.1) run({ ...pipe('SPR', headPipe(count((u) => u < first))), name, pts: [put(sp, first, at, lv.duct), put(sp, lo, at, lv.duct)] });
    if (hi > first + 0.1) run({ ...pipe('SPR', headPipe(count((u) => u >= first))), name, pts: [put(sp, first, at, lv.duct), put(sp, hi, at, lv.duct)] });
    if (corner !== null) run({ ...pipe('SPR', headPipe(all)), name, pts: [put(sp, first, RISER.fire[1], lv.cross), put(sp, first, at, lv.cross), put(sp, first, at, lv.duct)] });
  }

  // ---- Air ----
  if (parts.includes('air')) {
    flow = total;
    for (const [k, sys] of [['supply', 'ZUL'], ['extract', 'ABL']] as const) {
      const at = k === 'supply' ? LANE.supply : sp.wide - LANE.extract;
      const kind: FixtureKind = k === 'supply' ? 'airSupply' : 'airExtract';
      const word = k === 'supply' ? t('Zuluft', 'Supply air') : t('Abluft', 'Extract air');
      const start = corner === null ? sp.from + 0.3 : corner + RISER[k][0];
      const spots: { u: number; q: number }[] = [];
      for (const x of air) {
        const q = x[k];
        if (!q) continue;
        // A branch has to fit into the layer where the ways cross.
        const widest = Math.max(...DUCTS.filter((v) => v <= lv.crossH * 1000));
        const most = rules.branchSpeed * 3600 * Math.PI * (widest / 2000) ** 2;
        const room = baysOf(x.x, 4).length;
        const split = room * Math.max(1, Math.ceil(q / room / most - 0.01));
        const bays = baysOf(x.x, x.x.lu / split);
        const each = q / bays.length;
        const n = Math.max(1, Math.ceil(each / 260));
        for (const mid of bays) {
          const dia = roundFor(each, rules.branchSpeed);
          const u = cross(mid + ((k === 'supply' ? -1 : 1) * x.x.lu) / split / 4, dia / 2000);
          const far = (i: number) => x.x.c0 + (x.x.into * x.x.deep * (i + (k === 'supply' ? 0.66 : 0.34))) / n;
          const ends = Array.from({ length: n }, (_, i) => far(i));
          const base = { sys, shape: 'round' as const, unit: 'm³/h' as const, name: `${word} ${x.x.r.name}` };
          run({ ...base, size: [dia, dia], flow: Math.round(each), pts: [put(sp, u, at, lv.duct), put(sp, u, at, lv.cross), put(sp, u, ends[n - 1]!, lv.cross), ...(n === 1 ? [put(sp, u, ends[0]!, ceiling)] : [])] });
          const small = roundFor(each / n, rules.branchSpeed);
          if (n > 1) for (const e of ends) run({ ...base, size: [small, small], flow: Math.round(each / n), pts: [put(sp, u, e, lv.cross), put(sp, u, e, ceiling)], hang: false });
          for (const e of ends) part(kind, put(sp, u, e, 0));
          spots.push({ u, q: each });
        }
      }
      if (!spots.length) continue;
      const name = t(`${word} Hauptkanal ${s.name}`, `${word} main ${s.name}`);
      for (const dir of [-1, 1]) {
        const list = spots.filter((x) => (x.u - start) * dir > 0);
        if (!list.length) continue;
        const q = list.reduce((m, x) => m + x.q, 0);
        const end = dir < 0 ? Math.min(...list.map((x) => x.u)) - 0.2 : Math.max(...list.map((x) => x.u)) + 0.2;
        run({ sys, shape: 'duct', size: [widthFor(q, rules.mainSpeed, lv.h), lv.h], name, flow: Math.round(q), unit: 'm³/h', pts: k === 'supply' ? [put(sp, start, at, lv.duct), put(sp, end, at, lv.duct)] : [put(sp, end, at, lv.duct), put(sp, start, at, lv.duct)] });
      }
      if (corner === null) continue;
      const q = spots.reduce((m, x) => m + x.q, 0);
      const flat = Math.round(lv.crossH * 1000);
      // The extract duct passes below the supply main; between shaft and corridor both are straight.
      if (k === 'supply') run({ sys, shape: 'duct', size: [widthFor(q, rules.mainSpeed, lv.h), lv.h], name, flow: Math.round(q), unit: 'm³/h', pts: [put(sp, start, RISER.supply[1], lv.duct), put(sp, start, at, lv.duct)] });
      else run({ sys, shape: 'duct', size: [widthFor(q, rules.mainSpeed * 1.1, flat), flat], name, flow: Math.round(q), unit: 'm³/h', pts: [put(sp, start, at, lv.duct), put(sp, start, at, lv.cross), put(sp, start, RISER.extract[1], lv.cross)] });
    }
  }

  // ---- Cable trays: power and data apart ----
  if (parts.includes('tray')) for (const [k, sys, wide, de, en] of [['power', 'ELT', rules.trayPower, 'Trasse Starkstrom', 'Power tray'], ['data', 'IT', rules.trayData, 'Trasse Daten', 'Data tray']] as const) {
    const c = k === 'power' ? LANE.power : LANE.power + rules.trayPower / 2000 + rules.trayGap + rules.trayData / 2000;
    const name = t(`${de} ${s.name}`, `${en} ${s.name}`);
    const tray = { sys, shape: 'tray' as const, size: [wide, rules.trayHeight] as [number, number], name, ...(rules.trayType !== 'perforated' && { tray: rules.trayType }) };
    run({ ...tray, pts: [put(sp, sp.from + 0.4, c, lv.tray), put(sp, sp.to - 0.4, c, lv.tray)] });
    if (corner === null) continue;
    const [u, r] = [corner + RISER[k][0], RISER[k][1]];
    run({ ...tray, pts: k === 'power' ? [put(sp, u, r, lv.tray), put(sp, u, c, lv.tray)] : [put(sp, u, r, lv.cross), put(sp, u, c, lv.cross), put(sp, u, c, lv.tray)] });
  }

  // ---- Water and waste in the wall between two sanitary rooms ----
  if (parts.includes('water')) {
    const wet = rooms.filter((x) => x.r.use === 'wc' || x.r.use === 'bath');
    const seen = new Set<string>();
    for (const x of wet) {
      if (seen.has(x.r.id)) continue;
      const own = wet.filter((q) => q !== x && q.side === x.side && Math.abs(q.u0 - x.u0 - x.lu) < 0.02)[0];
      seen.add(x.r.id); if (own) seen.add(own.r.id);
      const wall = x.u0 + x.lu;
      const deep = (k: number) => x.c0 + x.into * x.deep * k;
      const list = [...(b.fixtures ?? []), ...made].filter((q) => q.storey === s.id && ['toilet', 'urinal', 'basin'].includes(q.kind) && [x, own].some((w) => w && roomAt(s, q.x, q.y) === w.r));
      const uOf = (q: Fixture) => (along ? q.y : q.x);
      const vOf = (q: Fixture) => sp.way * ((along ? q.x : q.y) - sp.zero);
      const at = list.filter((q) => Math.abs(uOf(q) - wall) < 0.6);
      if (!at.length) { if (list.length) left.push({ why: 'noWall', room: x.r.name }); continue; }
      const cs = at.map(vOf);
      const [near, far] = [deep(0.06), deep(0.95)];
      const outer = x.into > 0 ? Math.max(...cs) : Math.min(...cs);
      const inner = x.into > 0 ? Math.min(...cs) : Math.max(...cs);
      const base = { hang: false as const };
      run({ ...pipe('PWC', 32), ...base, name: t(`Kaltwasser ${s.name}`, `Cold water ${s.name}`), insulation: 13, pts: [put(sp, wall, near, 1.35), put(sp, wall, outer, 1.35)] });
      run({ sys: 'SW', shape: 'pipe', size: [110, 110], dn: 100, ...base, name: t(`Schmutzwasser ${s.name}`, `Waste water ${s.name}`), pts: [put(sp, wall, inner, 0.22), put(sp, wall, far, 0.2)] });
      // Hot water with circulation, where a tank stands in the building and the basins have no heater of their own.
      const taps = at.filter((q) => q.kind === 'basin');
      const own2 = (b.fixtures ?? []).some((q) => q.kind === 'waterHeater' && q.storey === s.id && Math.abs(uOf(q) - wall) < 0.6);
      const hot = taps.length > 0 && !own2 && d.circuits.some((q) => q.type === 'dhw' && q.consumers.some((k) => k.place));
      if (hot) {
        // Beside the wall, so that the drops of the cold water stay free: hot water on one side, circulation on the other.
        const far2 = taps.map(vOf).reduce((m, v) => (x.into > 0 ? Math.max(m, v) : Math.min(m, v))) - 0.12;
        run({ ...pipe('PWH', 20), ...base, name: t(`Warmwasser ${s.name}`, `Hot water ${s.name}`), insulation: 20, pts: [put(sp, wall + HOT, near, 1.5), put(sp, wall + HOT, far2, 1.5)] });
        run({ ...pipe('PWHC', 15), ...base, name: t(`Zirkulation ${s.name}`, `Circulation ${s.name}`), insulation: 20, pts: [put(sp, wall + HOT, far2, 1.5), put(sp, wall + HOT, far2, 1.62), put(sp, wall - HOT, far2, 1.62), put(sp, wall - HOT, near, 1.62)] });
      }
      for (const q of at) {
        const [u, c] = [uOf(q), vOf(q)];
        const n = Math.sign(u - wall) || 1;
        if (hot && q.kind === 'basin') run({ ...pipe('PWH', 15), ...base, name: t('Anschluss Warmwasser', 'Hot water connection'), pts: [put(sp, wall + HOT, c - 0.12, 1.5), put(sp, wall + n * HOT, c - 0.12, 1.5), put(sp, wall + n * HOT, c - 0.12, 0.72)] });
        const z = q.kind === 'toilet' ? 1 : q.kind === 'urinal' ? 1.1 : 0.72;
        const w = c + 0.12;
        const e = wall + n * 0.1;
        run({ ...pipe('PWC', 15), ...base, name: t('Anschluss Kaltwasser', 'Cold water connection'), pts: [put(sp, wall, w, 1.35), put(sp, wall, w, z), put(sp, e, w, z)] });
        const dn = q.kind === 'toilet' ? 100 : 50;
        run({ sys: 'SW', shape: 'pipe', size: dn === 100 ? [110, 110] : [50, 50], dn, ...base, name: t('Anschluss Schmutzwasser', 'Waste connection'), pts: q.kind === 'toilet' ? [put(sp, e, c, 0.22), put(sp, wall, c, 0.22)] : [put(sp, e, c, q.kind === 'basin' ? 0.7 : 0.75), put(sp, wall, c, 0.7), put(sp, wall, c, 0.22)] });
      }
    }
  }
  return done();
}

/** Sprinklers of a hall without corridor, e.g. a garage: a main along the middle and branches across. */
export function planHall(design: Design, storey: string, roomId: string, lang: 'de' | 'en', z: number): { design: Design; heads: number; start: P3; end: P3 } | null {
  const d = cloneDesign(design);
  const b = d.building;
  const s = b?.storeys.find((x) => x.id === storey);
  const r = s?.rooms.find((x) => x.id === roomId);
  if (!b || !s || !r) return null;
  const rules = serviceRules(b);
  const along = r.l >= r.w ? 0 : 1;
  const [u0, lu, v0, lv] = along ? [r.y, r.w, r.x, r.l] : [r.x, r.l, r.y, r.w];
  const at = (u: number, v: number, h: number): P3 => (along ? [v, u, h] : [u, v, h]);
  const n = Math.max(Math.ceil(lu / rules.headGap - 0.01), 1);
  const m = Math.max(Math.ceil(((lu / n) * lv) / rules.headArea - 0.01), Math.ceil(lv / rules.headGap - 0.01), Math.ceil(lv / 2 / rules.headWall - 0.01));
  const runs: ServiceRun[] = [];
  const name = lang === 'de' ? 'Sprinkler' : 'Sprinkler';
  const mid = v0 + lv / 2;
  const low = z - 0.12;
  for (let i = 0; i < n; i++) {
    const u = u0 + ((i + 0.5) * lu) / n;
    for (const k of [0, 1]) {
      const vs = Array.from({ length: m }, (_, j) => v0 + ((j + 0.5) * lv) / m).filter((v) => (k ? v >= mid : v < mid)).sort((p, q) => Math.abs(p - mid) - Math.abs(q - mid));
      if (!vs.length) continue;
      runs.push({ id: uid('sv'), storey, ...pipe('SPR', headPipe(vs.length)), name: `${name} ${r.name}`, pts: tidy([at(u, mid, z), at(u, mid, low), at(u, vs[vs.length - 1]!, low)]) });
      for (const v of vs) {
        const p = at(u, v, low - 0.1);
        runs.push({ id: uid('sv'), storey, ...pipe('SPR', 15), name, pts: [at(u, v, low), p], hang: false });
        (b.fixtures ??= []).push({ id: uid('fx'), kind: 'sprinkler', name: FIXTURES.sprinkler.name[lang === 'de' ? 0 : 1], storey, x: p[0], y: p[1], turns: 0, z: p[2] });
      }
    }
  }
  const [start, end] = [at(u0 + 0.3, mid, z), at(u0 + lu - 0.3, mid, z)];
  runs.push({ id: uid('sv'), storey, ...pipe('SPR', headPipe(n * m)), name: `${name} ${lang === 'de' ? 'Hauptleitung' : 'main'} ${r.name}`, pts: [start, end] });
  (b.services ??= { runs: [] }).runs.push(...runs);
  return { design: d, heads: n * m, start, end };
}

/** Distance of hot water and circulation from the axis of the wall between two restrooms, m. */
const HOT = 0.125;
/** Height of the ducts above the covering of a flat roof, m. */
export const ROOF_DUCT = 1.35;
/** Risers in the shaft room through all storeys that already have a main of the system. An air handling unit on the flat roof feeds from above; one in the building then keeps its own storey and the next one. */
export function planRisers(design: Design, lang: 'de' | 'en', only?: 'air'): { design: Design; runs: number } | null {
  const d = cloneDesign(design);
  const b = d.building;
  if (!b?.services || !b.shaft) return null;
  const t = (de: string, en: string) => (lang === 'de' ? de : en);
  const rules = serviceRules(b);
  const { levels } = frameOf(b);
  const ends: Record<keyof typeof RISER, { i: number; z: number; sp: Spine; flow: number }[]> = { supply: [], extract: [], fire: [], power: [], data: [], busway: [], ac: [] };
  b.storeys.forEach((s, i) => {
    const sp = spineOf(b, s);
    if (!sp?.shaft) return;
    const corner = sp.along ? sp.shaft.y : sp.shaft.x;
    const own = b.services!.runs.filter((x) => x.storey === s.id);
    for (const [k, sys] of [['supply', 'ZUL'], ['extract', 'ABL'], ['fire', 'SPR'], ['power', 'ELT'], ['data', 'IT']] as const) {
      const p = put(sp, corner + RISER[k][0], RISER[k][1], 0);
      const hit = own.find((x) => x.sys === sys && [x.pts[0]!, x.pts[x.pts.length - 1]!].some((q) => Math.hypot(q[0] - p[0], q[1] - p[1]) < 0.02));
      if (hit) ends[k].push({ i, z: levels[i]! + [hit.pts[0]!, hit.pts[hit.pts.length - 1]!].find((q) => Math.hypot(q[0] - p[0], q[1] - p[1]) < 0.02)![2], sp, flow: hit.flow ?? 0 });
    }
  });
  const runs: ServiceRun[] = [];
  const add = (k: keyof typeof RISER, x: Omit<ServiceRun, 'id' | 'storey' | 'pts'>, list = ends[k]) => {
    if (list.length < 2) return;
    const lo = list[0]!; const hi = list[list.length - 1]!;
    const corner = lo.sp.along ? lo.sp.shaft!.y : lo.sp.shaft!.x;
    const p = put(lo.sp, corner + RISER[k][0], RISER[k][1], 0);
    const base = levels[lo.i]!;
    runs.push({ ...x, id: uid('sv'), storey: b.storeys[lo.i]!.id, pts: tidy([[p[0], p[1], lo.z - base], [p[0], p[1], hi.z - base]]), hang: false });
  };
  const units = (b.fixtures ?? []).filter((q) => q.kind === 'airUnit').map((q) => ({ q, n: storeyNo(b, q.storey) }));
  const above = units.find((q) => q.n === b.storeys.length)?.q;
  const inside = units.filter((q) => q.n >= 0 && q.n < b.storeys.length).map((q) => q.n);
  const split = above && inside.length ? Math.max(...inside) + 1 : -1;
  for (const [k, sys, de, en] of [['supply', 'ZUL', 'Steigkanal Zuluft', 'Supply air riser'], ['extract', 'ABL', 'Steigkanal Abluft', 'Extract air riser']] as const) {
    const riser = (list: (typeof ends)['supply'], extra = {}) => {
      // The storey of the air handling unit feeds the riser, it does not draw from it.
      const flow = list.filter((x) => !inside.includes(x.i)).reduce((q, x) => q + x.flow, 0);
      return flow ? { sys, shape: 'duct' as const, size: [widthFor(flow, rules.mainSpeed * 1.3, 750), 750] as [number, number], name: t(de, en), flow, unit: 'm³/h' as const, ...extra } : null;
    };
    const low = above ? ends[k].filter((x) => x.i <= split) : ends[k];
    const own = low.length > 1 && riser(low);
    if (own) add(k, own, low);
    const high = above ? ends[k].filter((x) => x.i > split) : [];
    const up = high.length ? riser(high, { name: t(`${de} zum Dachgerät`, `${en}, roof unit`) }) : null;
    if (!above || !up) continue;
    const first = high[0]!;
    const corner = first.sp.along ? first.sp.shaft!.y : first.sp.shaft!.x;
    const p = put(first.sp, corner + RISER[k][0], RISER[k][1], 0);
    const z = roofLevel(b)! + ROOF_DUCT;
    const base = levels[first.i]!;
    // Into the long side of the unit. A unit that stands beside the riser gets a bend.
    const [half, deep] = [sizeOf(above)[0] / 2000 - 0.5, sizeOf(above)[1] / 2000];
    const x = Math.max(above.x - half, Math.min(above.x + half, p[0]));
    const side = above.y - Math.sign(above.y - p[1]) * deep;
    const pts: P3[] = [[p[0], p[1], first.z - base], [p[0], p[1], z - base], ...(Math.abs(x - p[0]) > 0.01 ? [[p[0], (p[1] + side) / 2, z - base], [x, (p[1] + side) / 2, z - base]] as P3[] : []), [x, side, z - base]];
    runs.push({ ...up, id: uid('sv'), storey: b.storeys[first.i]!.id, pts: tidy(pts), hang: false });
  }
  if (only !== 'air') {
  add('fire', { ...pipe('SPR', 100), name: t('Sprinkler-Steigleitung', 'Sprinkler riser') });
  const build = rules.trayType !== 'perforated' && { tray: rules.trayType };
  add('power', { sys: 'ELT', shape: 'tray', ...build, size: [rules.trayPower, rules.trayHeight], name: t('Steigetrasse Starkstrom', 'Power tray riser') });
  add('data', { sys: 'IT', shape: 'tray', ...build, size: [rules.trayData, rules.trayHeight], name: t('Steigetrasse Daten', 'Data tray riser') });
  if (ends.power.length > 1) add('busway', { sys: 'ELT', shape: 'busway', size: [150, 100], name: t('Stromschiene Steigebereich', 'Busway riser') }, ends.power);
  }
  b.services.runs.push(...runs);
  return { design: d, runs: runs.length };
}
export { put as onSpine };
