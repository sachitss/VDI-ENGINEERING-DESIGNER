import { BLIND, CAP, FLANGES, FTF, GASKETS, LENGTHS, PIPE, REDUCERS, THREADS, type PN } from './data.ts';

/**
 * Standard parts as neutral geometry descriptions in mm. The browser view, STL and the STEP
 * generator (tools/parts_step.py) all read the same description, so they cannot drift apart.
 */
export type V3 = [number, number, number];
/** Local frame of a primitive: origin, local z axis and local x axis in part coordinates. */
export interface Frame { at: V3; z: V3; x: V3 }
export type Tone = 'steel' | 'dark' | 'thread' | 'seal' | 'body' | 'accent';
export type Prim = { frame: Frame; tone: Tone } & (
  /** Closed profile [r, z] turned about local z. `drill` bores through every face that spans the bolt circle. */
  | { type: 'rev'; pts: [number, number][]; drill?: { n: number; d: number; pcd: number } }
  /** Hollow eccentric transition; each ring is [radius, z, x offset]. */
  | { type: 'loft'; outer: [number, number, number][]; inner: [number, number, number][] }
  /** Hexagon across flats s from z0 to z1, optional bore, chamfered at the ends named. */
  | { type: 'hex'; s: number; z0: number; z1: number; bore: number; chamfer: ('z0' | 'z1')[] }
  /** Cylinder with a hexagon socket in the z1 face. */
  | { type: 'cap'; d: number; z0: number; z1: number; s: number; t: number }
  | { type: 'torus'; R: number; r: number }
  | { type: 'box'; min: V3; max: V3 }
);

export type FamilyId =
  | 'joint' | 'flange11' | 'flange05' | 'gasket' | 'reducerC' | 'reducerE'
  | 'gate' | 'globe' | 'check' | 'strainer' | 'ball' | 'butterfly'
  | 'bolt' | 'cap' | 'stud' | 'nut' | 'washer';
export interface Params { dn: number; pn: PN; dn2: number; d: number; L: number; din: boolean }
export interface Dim { key: string; de: string; en: string; value: number; unit?: '' }
export interface Part {
  id: string;
  standard: string;
  designation: string;
  dims: Dim[];
  prims: Prim[];
  /** Parts of the drawing that no standard fixes. Empty: every drawn main dimension is a table value. */
  schematic: { de: string; en: string }[];
}

const O: Frame = { at: [0, 0, 0], z: [0, 0, 1], x: [1, 0, 0] };
const at = (x: number, y: number, z: number, zAxis: V3 = [0, 0, 1], xAxis: V3 = [1, 0, 0]): Frame => ({ at: [x, y, z], z: zAxis, x: xAxis });
const cross = (a: V3, b: V3): V3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const turn = (f: Frame, v: V3): V3 => { const y = cross(f.z, f.x); return [0, 1, 2].map((i) => f.x[i]! * v[0] + y[i]! * v[1] + f.z[i]! * v[2]) as V3; };
/** Moves primitives into a parent frame. */
export const place = (prims: Prim[], f: Frame): Prim[] => prims.map((p) => {
  const o = turn(f, p.frame.at);
  return { ...p, frame: { at: [0, 1, 2].map((i) => f.at[i]! + o[i]!) as V3, z: turn(f, p.frame.z), x: turn(f, p.frame.x) } };
});
const cyl = (r: number, z0: number, z1: number, frame: Frame, tone: Tone, bore = 0): Prim =>
  ({ type: 'rev', pts: [[bore, z0], [r, z0], [r, z1], [bore, z1]], frame, tone });

const row = <T extends { dn: number }>(list: T[], dn: number): T => {
  const r = list.find((x) => x.dn === dn);
  if (!r) throw new RangeError(`DN ${dn} is not in the table`);
  return r;
};
const num = (x: number) => String(Number(x.toFixed(2)));
const D = (key: string, de: string, en: string, value: number, unit?: ''): Dim => ({ key, de, en, value, ...(unit === '' ? { unit } : {}) });
const RADII = { de: 'Übergangsradien sind nicht modelliert', en: 'Fillet radii are not modelled' };
const THREAD = { de: 'Gewinde als Zylinder mit Nenndurchmesser dargestellt', en: 'Threads are shown as a cylinder of nominal diameter' };

// ---- Fasteners ----
const thread = (d: number) => THREADS.find((t) => t.d === d) ?? (() => { throw new RangeError(`M${d} is not in the table`); })();
/** Thread length of a partly threaded bolt or screw. */
export const threadLength = (d: number, L: number, cap = false): number => (cap ? 2 * d + 12 : 2 * d + (L <= 125 ? 6 : L <= 200 ? 12 : 25));
const shank = (d: number, P: number, L: number, b: number): Prim[] => {
  const c = 0.6 * P;
  const tip: Prim = { type: 'rev', frame: O, tone: 'thread', pts: [[0, -L], [d / 2 - c, -L], [d / 2, -L + c], [d / 2, -Math.max(L - b, 0)], [0, -Math.max(L - b, 0)]] };
  return b < L ? [tip, cyl(d / 2, -(L - b), 0, O, 'steel')] : [tip];
};

/** Hexagon bolt; head above z = 0, shank below. Partly threaded where the standard allows it, otherwise fully. */
export function hexBolt(d: number, L: number, din = false): Part {
  const t = thread(d);
  const part = L >= (din ? t.min931 : t.min14);
  const std = din ? (part ? 'DIN 931' : 'DIN 933') : part ? 'ISO 4014' : 'ISO 4017';
  if (L > t.max14 || L < t.min17 || !LENGTHS.includes(L)) throw new RangeError(`M${d} x ${L} is outside the length range`);
  const b = part ? threadLength(d, L) : L;
  const s = din ? t.sD : t.s;
  return {
    id: `${std}_M${d}x${L}`.replace(' ', '_'), standard: std, designation: `${std} - M${d} x ${L}`, schematic: [THREAD],
    dims: [D('d', 'Gewinde M', 'Thread M', d), D('P', 'Steigung', 'Pitch', t.P), D('L', 'Länge', 'Length', L), D('b', 'Gewindelänge', 'Thread length', b), D('k', 'Kopfhöhe', 'Head height', t.k), D('s', 'Schlüsselweite', 'Width across flats', s)],
    prims: [{ type: 'hex', s, z0: 0, z1: t.k, bore: 0, chamfer: ['z1'], frame: O, tone: 'steel' }, ...shank(d, t.P, L, b)],
  };
}
export function capScrew(d: number, L: number): Part {
  const t = CAP.find((x) => x.d === d);
  if (!t || L < t.min || L > t.max || !LENGTHS.includes(L)) throw new RangeError(`M${d} x ${L} is outside the table`);
  const b = Math.min(threadLength(d, L, true), L);
  return {
    id: `ISO_4762_M${d}x${L}`, standard: 'ISO 4762 (DIN 912)', designation: `ISO 4762 - M${d} x ${L}`, schematic: [THREAD],
    dims: [D('d', 'Gewinde M', 'Thread M', d), D('P', 'Steigung', 'Pitch', t.P), D('L', 'Länge', 'Length', L), D('b', 'Gewindelänge', 'Thread length', b), D('dk', 'Kopfdurchmesser', 'Head diameter', t.dk), D('k', 'Kopfhöhe', 'Head height', t.k), D('s', 'Innensechskant', 'Hexagon socket', t.s), D('t', 'Sechskanttiefe', 'Socket depth', t.t)],
    prims: [{ type: 'cap', d: t.dk, z0: 0, z1: t.k, s: t.s, t: t.t, frame: O, tone: 'dark' }, ...shank(d, t.P, L, b)],
  };
}
export function stud(d: number, L: number): Part {
  const t = thread(d);
  const c = 0.6 * t.P;
  return {
    id: `DIN_976-1_M${d}x${L}`, standard: 'DIN 976-1', designation: `DIN 976-1 - M${d} x ${L}`, schematic: [THREAD],
    dims: [D('d', 'Gewinde M', 'Thread M', d), D('P', 'Steigung', 'Pitch', t.P), D('L', 'Länge', 'Length', L)],
    prims: [{ type: 'rev', frame: O, tone: 'thread', pts: [[0, 0], [d / 2 - c, 0], [d / 2, c], [d / 2, L - c], [d / 2 - c, L], [0, L]] }],
  };
}
/** Nut from z = 0 upwards. */
export function nut(d: number, din = false): Part {
  const t = thread(d);
  const std = din ? 'DIN 934' : 'ISO 4032';
  const [s, m] = din ? [t.sD, t.mD] : [t.s, t.m];
  return {
    id: `${std}_M${d}`.replace(' ', '_'), standard: std, designation: `${std} - M${d}`, schematic: [THREAD],
    dims: [D('d', 'Gewinde M', 'Thread M', d), D('P', 'Steigung', 'Pitch', t.P), D('m', 'Mutterhöhe', 'Nut height', m), D('s', 'Schlüsselweite', 'Width across flats', s)],
    prims: [{ type: 'hex', s, z0: 0, z1: m, bore: d, chamfer: ['z0', 'z1'], frame: O, tone: 'steel' }],
  };
}
export function washer(d: number): Part {
  const t = thread(d);
  return {
    id: `ISO_7089_${d}`, standard: 'ISO 7089 (DIN 125 A)', designation: `ISO 7089 - ${d}`, schematic: [],
    dims: [D('d1', 'Lochdurchmesser', 'Hole diameter', t.w1), D('d2', 'Außendurchmesser', 'Outside diameter', t.w2), D('h', 'Dicke', 'Thickness', t.h)],
    prims: [cyl(t.w2 / 2, 0, t.h, O, 'steel', t.w1 / 2)],
  };
}

// ---- Flanges, gaskets, reducers ----
/** Welding neck flange; sealing face at z = 0, neck towards +z. */
export function flange11(dn: number, pn: PN): Part {
  const f = row(FLANGES[pn], dn);
  const [ri, ra, rn] = [f.A / 2 - f.S, f.A / 2, f.N1 / 2];
  return {
    id: `EN_1092-1_11_DN${dn}_PN${pn}`, standard: 'EN 1092-1, 11/B1', designation: `EN 1092-1/11/B1 - DN ${dn} - PN ${pn}`, schematic: [RADII],
    dims: [D('D', 'Außendurchmesser', 'Outside diameter', f.D), D('K', 'Lochkreis', 'Bolt circle', f.K), D('L', 'Lochdurchmesser', 'Bolt hole', f.L), D('n', 'Anzahl Schrauben', 'Number of bolts', f.n, ''), D('M', 'Schraubengröße M', 'Bolt size M', f.M), D('C', 'Blattdicke', 'Flange thickness', f.C), D('H', 'Gesamthöhe', 'Overall height', f.H), D('d1', 'Dichtleiste', 'Raised face', f.d1), D('f', 'Höhe Dichtleiste', 'Raised face height', f.f), D('N1', 'Ansatzdurchmesser', 'Neck diameter', f.N1), D('A', 'Rohraußendurchmesser', 'Pipe outside diameter', f.A), D('S', 'Wanddicke', 'Wall thickness', f.S)],
    prims: [{
      type: 'rev', frame: O, tone: 'steel', drill: { n: f.n, d: f.L, pcd: f.K },
      pts: [[ri, 0], [f.d1 / 2, 0], [f.d1 / 2, f.f], [f.D / 2, f.f], [f.D / 2, f.C], [rn, f.C], [ra, f.H - f.h], [ra, f.H], [ri, f.H]],
    }],
  };
}
export function flange05(dn: number, pn: PN): Part {
  const f = row(FLANGES[pn], dn);
  const C = BLIND[pn][dn];
  if (!C) throw new RangeError(`No confirmed blind flange thickness for DN ${dn} PN ${pn}`);
  return {
    id: `EN_1092-1_05_DN${dn}_PN${pn}`, standard: 'EN 1092-1, 05/B1', designation: `EN 1092-1/05/B1 - DN ${dn} - PN ${pn}`, schematic: [],
    dims: [D('D', 'Außendurchmesser', 'Outside diameter', f.D), D('K', 'Lochkreis', 'Bolt circle', f.K), D('L', 'Lochdurchmesser', 'Bolt hole', f.L), D('n', 'Anzahl Schrauben', 'Number of bolts', f.n, ''), D('M', 'Schraubengröße M', 'Bolt size M', f.M), D('C', 'Blattdicke', 'Flange thickness', C), D('d1', 'Dichtleiste', 'Raised face', f.d1), D('f', 'Höhe Dichtleiste', 'Raised face height', f.f)],
    prims: [{ type: 'rev', frame: O, tone: 'steel', drill: { n: f.n, d: f.L, pcd: f.K }, pts: [[0, 0], [f.d1 / 2, 0], [f.d1 / 2, f.f], [f.D / 2, f.f], [f.D / 2, C], [0, C]] }],
  };
}
export const GASKET_T = 2;
export function gasket(dn: number, pn: PN, t = GASKET_T): Part {
  const g = row(GASKETS, dn);
  return {
    id: `EN_1514-1_IBC_DN${dn}_PN${pn}`, standard: 'EN 1514-1, IBC', designation: `EN 1514-1 - IBC - DN ${dn} - PN ${pn} - ${t}`,
    schematic: [{ de: `Dicke ${t} mm ist eine Annahme; maßgebend ist der Dichtungswerkstoff`, en: `Thickness ${t} mm is an assumption; the gasket material decides` }],
    dims: [D('d1', 'Innendurchmesser', 'Inside diameter', g.di), D('D', 'Außendurchmesser', 'Outside diameter', g[pn]), D('t', 'Dicke', 'Thickness', t)],
    prims: [cyl(g[pn] / 2, 0, t, O, 'seal', g.di / 2)],
  };
}
/** Reducer from the large end at z = 0 to the small end at z = L; eccentric with a flat side at -x. */
export function reducer(dn: number, dn2: number, eccentric: boolean): Part {
  const r = row(REDUCERS, dn);
  if (!r.to.includes(dn2)) throw new RangeError(`Reducer DN ${dn} x ${dn2} is not in the table`);
  const [a, b] = [PIPE[dn]!, PIPE[dn2]!];
  const [e, L] = [0.12 * r.L, r.L];
  const off = eccentric ? -(a.A - b.A) / 2 : 0;
  // The flat side stays flat inside and outside only up to the wall difference; the inner wall follows its own offset.
  const outer: [number, number, number][] = [[a.A / 2, 0, 0], [a.A / 2, e, 0], [b.A / 2, L - e, off], [b.A / 2, L, off]];
  const inner = outer.map(([ro, z, x], i) => [ro - (i < 2 ? a.S : b.S), z, x] as [number, number, number]);
  return {
    id: `EN_10253-2_${eccentric ? 'E' : 'C'}_DN${dn}x${dn2}`, standard: `EN 10253-2 (DIN 2616-${eccentric ? 1 : 2})`,
    designation: `EN 10253-2 - ${eccentric ? 'exz.' : 'konz.'} - ${num(a.A)} x ${num(a.S)} - ${num(b.A)} x ${num(b.S)}`,
    schematic: [{ de: 'Übergangskontur zwischen den Enden ist vereinfacht', en: 'Contour between the ends is simplified' }, { de: 'Wanddicken sind Normalwanddicken des Rohres', en: 'Wall thicknesses are the normal pipe walls' }],
    dims: [D('D', 'Großes Ende außen', 'Large end outside', a.A), D('T', 'Wanddicke groß', 'Wall, large end', a.S), D('D1', 'Kleines Ende außen', 'Small end outside', b.A), D('T1', 'Wanddicke klein', 'Wall, small end', b.S), D('L', 'Baulänge', 'Length', L), ...(eccentric ? [D('e', 'Achsversatz', 'Axis offset', -off)] : [])],
    prims: [eccentric ? { type: 'loft', outer, inner, frame: O, tone: 'steel' } : { type: 'rev', frame: O, tone: 'steel', pts: [...outer.map(([ro, z]) => [ro, z] as [number, number]), ...[...inner].reverse().map(([ri, z]) => [ri, z] as [number, number])] }],
  };
}

// ---- Valves: connection dimensions from standards, everything above the body schematic ----
export const VALVES = {
  gate: { series: 14, de: 'Absperrschieber', en: 'Gate valve' },
  globe: { series: 1, de: 'Absperrventil', en: 'Globe valve' },
  check: { series: 1, de: 'Rückschlagventil', en: 'Check valve' },
  strainer: { series: 1, de: 'Schmutzfänger', en: 'Y-strainer' },
  ball: { series: 27, de: 'Kugelhahn', en: 'Ball valve' },
  butterfly: { series: 20, de: 'Absperrklappe', en: 'Butterfly valve' },
} as const;
export type ValveId = keyof typeof VALVES;
/** Valve centred on the origin; pipe axis x, spindle +z. */
export function valve(kind: ValveId, dn: number, pn: PN): Part {
  const v = VALVES[kind];
  const L = (FTF[v.series] as Record<number, number>)[dn];
  if (!L) throw new RangeError(`${kind} DN ${dn} is not in the table`);
  const f = row(FLANGES[pn], dn);
  const X: V3 = [1, 0, 0]; const Y: V3 = [0, 1, 0];
  const ax = at(0, 0, 0, X, Y);
  const [bore, rb] = [dn / 2, dn * 0.62 + 8];
  const prims: Prim[] = [];
  const wheel = (z: number, R: number) => {
    prims.push({ type: 'torus', R, r: Math.max(4, R * 0.08), frame: at(0, 0, z), tone: 'accent' }, cyl(R * 0.2, z - R * 0.1, z + R * 0.1, O, 'accent'));
    for (const a of [0, 1, 2]) { const w = (a * 2 * Math.PI) / 3; prims.push(cyl(R * 0.07, 0, R, at(0, 0, z, [Math.cos(w), Math.sin(w), 0], [0, 0, 1]), 'accent')); }
  };
  const lever = (z: number, len: number) => prims.push({ type: 'box', min: [-6, -9, z - 5], max: [len, 9, z + 5], frame: O, tone: 'accent' });
  if (kind === 'butterfly') {
    const ro = row(GASKETS, dn)[pn] / 2 - 4;
    prims.push(cyl(ro, -L / 2, L / 2, ax, 'body', bore), cyl(bore + 1, -Math.max(2, dn * 0.02), Math.max(2, dn * 0.02), ax, 'steel'));
    const top = f.D / 2 + 35;
    prims.push(cyl(L * 0.3, ro - 2, top, O, 'body'), cyl(L * 0.16, top, top + 14, O, 'steel'));
    lever(top + 14, 110 + dn * 0.6);
  } else {
    const half = L / 2;
    const profile: [number, number][] = [
      [bore, -half], [f.d1 / 2, -half], [f.d1 / 2, -half + f.f], [f.D / 2, -half + f.f], [f.D / 2, -half + f.C], [rb, -half + f.C],
      [rb, half - f.C], [f.D / 2, half - f.C], [f.D / 2, half - f.f], [f.d1 / 2, half - f.f], [f.d1 / 2, half], [bore, half],
    ];
    prims.push({ type: 'rev', pts: profile, drill: { n: f.n, d: f.L, pcd: f.K }, frame: ax, tone: 'body' });
    // Bonnets start inside the body wall so that the solids merge.
    const base = rb - Math.max(3, (rb - bore) * 0.6);
    const R = Math.min(half - f.C - 2, dn * 0.6 + 8);
    if (kind === 'gate') {
      const h = dn * 1.35 + 60;
      prims.push(cyl(R * 0.8, base, h, O, 'body'), cyl(R, h, h + 12, O, 'body'), cyl(R * 0.35, h + 12, h + 45, O, 'body'), cyl(7 + dn * 0.02, h + 45, h + 75, O, 'steel'));
      wheel(h + 75, 45 + dn * 0.55);
    } else if (kind === 'globe') {
      const h = dn * 0.95 + 40;
      prims.push(cyl(R, base, h, O, 'body'), cyl(R * 1.15, h, h + 14, O, 'body'), cyl(R * 0.45, h + 14, h + 50, O, 'body'), cyl(6 + dn * 0.03, h + 50, h + 85, O, 'steel'));
      wheel(h + 85, 40 + dn * 0.6);
    } else if (kind === 'check') {
      prims.push(cyl(R, base, dn * 0.85 + 25, O, 'body'), cyl(R * 1.12, dn * 0.85 + 25, dn * 0.85 + 39, O, 'body'));
    } else if (kind === 'strainer') {
      const s = Math.SQRT1_2;
      const leg = at(0, 0, 0, [s, 0, -s], [s, 0, s]);
      const cover = dn * 0.5 + 10;
      const end = (half - f.C - 3) / s - cover - 12; // the cover stays clear of the flange
      prims.push(cyl(dn * 0.5 + 4, base * 1.05, end, leg, 'body'), cyl(cover, end, end + 12, leg, 'body'));
    } else {
      const top = Math.max(rb + 42, f.D / 2 + 15); // the lever passes above the flange
      prims.push(cyl(rb * 0.45, base, rb + 22, O, 'body'), cyl(6 + dn * 0.05, rb + 22, top, O, 'steel'));
      lever(top, 100 + dn * 1.4);
    }
  }
  const std = `EN 558-${v.series}${kind === 'ball' ? ' (DIN 3202 F4)' : ''}`;
  return {
    id: `EN_558-${v.series}_${kind}_DN${dn}_PN${pn}`, standard: `${std}, EN 1092-1`, designation: `${v.de} DN ${dn} - PN ${pn} - EN 558-${v.series}`, prims,
    schematic: kind === 'butterfly'
      ? [{ de: 'Nur Baulänge und Anschlussmaße sind genormt; Gehäuse, Zentrieraugen, Welle und Hebel sind schematisch', en: 'Only face-to-face length and mating dimensions are standardised; body, lugs, shaft and lever are schematic' }]
      : [{ de: 'Nur Baulänge und Flanschanschluss sind genormt; Gehäuse, Aufsatz und Betätigung sind schematisch', en: 'Only face-to-face length and flange connection are standardised; body, bonnet and operator are schematic' }, { de: 'Flanschdicke wie Stahlflansch Typ 11; Gussflansche können abweichen', en: 'Flange thickness as steel flange type 11; cast flanges may differ' }],
    dims: [D('FTF', 'Baulänge', 'Face-to-face length', L), D('D', 'Flansch außen', 'Flange outside', f.D), D('K', 'Lochkreis', 'Bolt circle', f.K), D('L', 'Lochdurchmesser', 'Bolt hole', f.L), D('n', 'Schrauben je Flansch', 'Bolts per flange', f.n, ''), D('M', 'Schraubengröße M', 'Bolt size M', f.M)],
  };
}

// ---- Bolted joint ----
export interface JointItem { part: Part; qty: number }
export interface Joint { items: JointItem[]; grip: number; required: number; bolt: { d: number; L: number }; washers: number }
export interface JointOptions { din?: boolean; washers?: 0 | 1 | 2; gasketT?: number; blind?: boolean; /** Additional clamped length, e.g. a wafer valve with its second gasket. */ extra?: number }

/**
 * Bolt set for two steel flanges. Bolt length = both flanges + gasket + washers (upper limit) + nut +
 * one thread pitch, rounded up to the next preferred length. Strength and tightening torque are not calculated.
 */
export function flangedJoint(dn: number, pn: PN, o: JointOptions = {}): Joint {
  const { din = false, washers = 2, gasketT = GASKET_T, blind = false, extra = 0 } = o;
  const f = row(FLANGES[pn], dn);
  const t = thread(f.M);
  const second = blind ? flange05(dn, pn) : flange11(dn, pn);
  const c2 = blind ? BLIND[pn][dn]! : f.C;
  const grip = f.C + c2 + gasketT + extra;
  const required = grip + washers * t.hMax + (din ? t.mD : t.m) + t.P;
  const L = LENGTHS.find((x) => x >= required && x >= t.min17);
  if (!L || L > t.max14) throw new RangeError(`No standard bolt length for ${required.toFixed(1)} mm`);
  const items: JointItem[] = blind ? [{ part: flange11(dn, pn), qty: 1 }, { part: second, qty: 1 }] : [{ part: second, qty: 2 }];
  items.push({ part: gasket(dn, pn, gasketT), qty: 1 }, { part: hexBolt(f.M, L, din), qty: f.n }, { part: nut(f.M, din), qty: f.n });
  if (washers) items.push({ part: washer(f.M), qty: f.n * washers });
  return { items, grip, required, bolt: { d: f.M, L }, washers };
}

/** Exploded by `gap` mm between the layers; 0 = assembled. */
export function jointPrims(dn: number, pn: PN, o: JointOptions = {}, gap = 0): Prim[] {
  const j = flangedJoint(dn, pn, o);
  const f = row(FLANGES[pn], dn);
  const t = thread(f.M);
  const g = o.gasketT ?? GASKET_T;
  const [one, two] = [flange11(dn, pn), o.blind ? flange05(dn, pn) : flange11(dn, pn)];
  const c2 = o.blind ? BLIND[pn][dn]! : f.C;
  const down: Frame = { at: [0, 0, -g / 2 - gap], z: [0, 0, -1], x: [1, 0, 0] };
  const out = [...place(two.prims, at(0, 0, g / 2 + gap)), ...place(one.prims, down), ...place(gasket(dn, pn, g).prims, at(0, 0, -g / 2))];
  const [bolt, nt, w] = [hexBolt(f.M, j.bolt.L, o.din), nut(f.M, o.din), washer(f.M)];
  for (let i = 0; i < f.n; i++) {
    const a = ((i + 0.5) * 2 * Math.PI) / f.n;
    const [x, y] = [Math.cos(a) * f.K / 2, Math.sin(a) * f.K / 2];
    let top = g / 2 + c2 + gap;
    let bot = -g / 2 - f.C - gap;
    if (j.washers >= 1) { bot -= t.h + gap / 3; out.push(...place(w.prims, at(x, y, bot))); }
    if (j.washers >= 2) { top += gap / 3; out.push(...place(w.prims, at(x, y, top))); top += t.h; }
    out.push(...place(bolt.prims, at(x, y, top + gap * 1.2)));
    out.push(...place(nt.prims, { at: [x, y, bot - gap / 3], z: [0, 0, -1], x: [1, 0, 0] }));
  }
  return out;
}

// ---- Catalogue ----
export const FAMILIES: { group: { de: string; en: string }; items: { id: FamilyId; de: string; en: string }[] }[] = [
  { group: { de: 'Flansche', en: 'Flanges' }, items: [
    { id: 'joint', de: 'Flanschverbindung komplett', en: 'Complete flanged joint' }, { id: 'flange11', de: 'Vorschweißflansch', en: 'Welding neck flange' },
    { id: 'flange05', de: 'Blindflansch', en: 'Blind flange' }, { id: 'gasket', de: 'Flachdichtung', en: 'Flat gasket' }] },
  { group: { de: 'Reduzierstücke', en: 'Reducers' }, items: [
    { id: 'reducerC', de: 'Reduzierstück konzentrisch', en: 'Concentric reducer' }, { id: 'reducerE', de: 'Reduzierstück exzentrisch', en: 'Eccentric reducer' }] },
  { group: { de: 'Armaturen', en: 'Valves' }, items: (Object.keys(VALVES) as ValveId[]).map((id) => ({ id, de: VALVES[id].de, en: VALVES[id].en })) },
  { group: { de: 'Schrauben und Muttern', en: 'Bolts and nuts' }, items: [
    { id: 'bolt', de: 'Sechskantschraube', en: 'Hexagon bolt' }, { id: 'cap', de: 'Zylinderschraube mit Innensechskant', en: 'Socket head cap screw' },
    { id: 'stud', de: 'Gewindebolzen', en: 'Threaded stud' }, { id: 'nut', de: 'Sechskantmutter', en: 'Hexagon nut' }, { id: 'washer', de: 'Scheibe', en: 'Washer' }] },
];
const isValve = (id: FamilyId): id is ValveId => id in VALVES;

/** Sizes offered for a family; every combination returned builds. */
export function options(id: FamilyId, p: Params): { dn?: number[]; pn?: PN[]; dn2?: number[]; d?: number[]; L?: number[]; din?: true } {
  const pn: PN[] = [6, 10, 16, 40];
  const dns = (Object.keys(BLIND[6]).map(Number));
  switch (id) {
    case 'joint': return { dn: dns, pn, din: true };
    case 'flange11': return { dn: FLANGES[p.pn].map((r) => r.dn), pn };
    case 'flange05': return { dn: Object.keys(BLIND[p.pn]).map(Number), pn };
    case 'gasket': return { dn: GASKETS.map((g) => g.dn), pn };
    case 'reducerC': case 'reducerE': return { dn: REDUCERS.map((r) => r.dn), dn2: (REDUCERS.find((r) => r.dn === p.dn) ?? REDUCERS[0]!).to };
    case 'bolt': { const t = THREADS.find((x) => x.d === p.d) ?? THREADS[0]!; return { d: THREADS.map((x) => x.d), L: LENGTHS.filter((l) => l >= t.min17 && l <= t.max14), din: true }; }
    case 'cap': { const t = CAP.find((x) => x.d === p.d) ?? CAP[0]!; return { d: CAP.map((x) => x.d), L: LENGTHS.filter((l) => l >= t.min && l <= t.max) }; }
    case 'stud': return { d: THREADS.map((x) => x.d), L: LENGTHS.filter((l) => l >= 40) };
    case 'nut': return { d: THREADS.map((x) => x.d), din: true };
    case 'washer': return { d: THREADS.map((x) => x.d) };
    default: return { dn: Object.keys(FTF[VALVES[id].series]).map(Number), pn };
  }
}
const near = (list: number[] | undefined, v: number) => (!list || list.includes(v) ? v : list.reduce((a, b) => (Math.abs(b - v) < Math.abs(a - v) ? b : a)));
/** Moves a selection to the nearest size the family offers. */
export function fit(id: FamilyId, p: Params): Params {
  let q = { ...p };
  q = { ...q, dn: near(options(id, q).dn, q.dn), d: near(options(id, q).d, q.d) };
  const o = options(id, q);
  return { ...q, dn2: near(o.dn2, q.dn2), L: near(o.L, q.L) };
}
export function build(id: Exclude<FamilyId, 'joint'>, p: Params): Part {
  if (isValve(id)) return valve(id, p.dn, p.pn);
  switch (id) {
    case 'flange11': return flange11(p.dn, p.pn);
    case 'flange05': return flange05(p.dn, p.pn);
    case 'gasket': return gasket(p.dn, p.pn);
    case 'reducerC': case 'reducerE': return reducer(p.dn, p.dn2, id === 'reducerE');
    case 'bolt': return hexBolt(p.d, p.L, p.din);
    case 'cap': return capScrew(p.d, p.L);
    case 'stud': return stud(p.d, p.L);
    case 'nut': return nut(p.d, p.din);
    case 'washer': return washer(p.d);
  }
}

/** Every part of the library once. */
export function allParts(): { family: FamilyId; part: Part }[] {
  const out = new Map<string, { family: FamilyId; part: Part }>();
  const base: Params = { dn: 50, pn: 16, dn2: 40, d: 16, L: 65, din: false };
  for (const { id } of FAMILIES.flatMap((g) => g.items)) {
    if (id === 'joint') continue;
    for (const pn of options(id, base).pn ?? [16 as PN]) {
      const p = { ...base, pn };
      for (const dn of options(id, p).dn ?? [50]) for (const dn2 of options(id, { ...p, dn }).dn2 ?? [40])
        for (const d of options(id, p).d ?? [16]) for (const L of options(id, { ...p, d }).L ?? [65]) for (const din of options(id, p).din ? [false, true] : [false]) {
          const part = build(id, { dn, pn, dn2, d, L, din });
          out.set(part.id, { family: id, part });
        }
    }
  }
  return [...out.values()];
}
