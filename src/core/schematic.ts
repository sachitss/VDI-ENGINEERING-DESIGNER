import type { ConsumerType, Kind } from './model';
import type { Solution } from './engine';

export type P2 = [number, number];
export type Prim =
  | { t: 'poly'; pts: P2[]; close?: boolean; fill?: boolean; dash?: boolean }
  | { t: 'circle'; c: P2; r: number; fill?: boolean }
  | { t: 'text'; at: P2; text: string; size: number };

export interface Placed { comp: string; kind: Kind; x: number; y: number; /** Flow direction in degrees, clockwise on screen. */ rot: number; prims: Prim[] }
export interface Line { pipe: string; pts: P2[] }
export interface Schematic { symbols: Placed[]; lines: Line[]; width: number; height: number; titles: { x: number; y: number; circuit: string }[] }

const bow: Prim[] = [{ t: 'poly', pts: [[-10, -7], [-10, 7], [10, -7], [10, 7]], close: true, fill: true }];

/** Symbols follow the graphic conventions of EN ISO 10628 / DIN 1946 style schematics; flow points to +x. */
export function symbol(kind: Kind, type?: ConsumerType): Prim[] {
  switch (kind) {
    case 'shutoff': return bow;
    case 'mix3': return [...bow, { t: 'poly', pts: [[0, 0], [-7, 11], [7, 11]], close: true, fill: true }, { t: 'poly', pts: [[0, 0], [0, -11]] }, { t: 'circle', c: [0, -16], r: 5, fill: true }, { t: 'text', at: [0, -16], text: 'M', size: 7 }];
    case 'pump': return [{ t: 'circle', c: [0, 0], r: 12, fill: true }, { t: 'poly', pts: [[-6, -10.4], [12, 0], [-6, 10.4]], close: false }];
    case 'check': return [{ t: 'poly', pts: [[-9, -7], [9, 0], [-9, 7]], close: true, fill: true }, { t: 'poly', pts: [[9, -8], [9, 8]] }];
    case 'strainer': return [{ t: 'poly', pts: [[-10, -7], [10, -7], [10, 7], [-10, 7]], close: true, fill: true }, { t: 'poly', pts: [[-10, 7], [10, -7]], dash: true }];
    case 'balancing': return [...bow, { t: 'poly', pts: [[0, 0], [0, -11]] }, { t: 'poly', pts: [[-5, -11], [5, -11]] }, { t: 'poly', pts: [[-5, -14], [5, -14]] }];
    case 'sensor': return [{ t: 'poly', pts: [[0, 0], [0, -8]] }, { t: 'circle', c: [0, -15], r: 7, fill: true }, { t: 'text', at: [0, -15], text: 'T', size: 9 }];
    case 'flowmeter': return [{ t: 'circle', c: [0, 0], r: 11, fill: true }, { t: 'text', at: [0, 0], text: 'F', size: 10 }];
    case 'safety': return [{ t: 'poly', pts: [[0, 0], [0, -8]] }, { t: 'poly', pts: [[0, -8], [-6, -19], [6, -19]], close: true, fill: true }, { t: 'poly', pts: [[0, -8], [11, -14], [11, -2]], close: true, fill: true }];
    case 'relief': return [{ t: 'poly', pts: [[0, 0], [0, -6]] }, { t: 'poly', pts: [[-5, -6], [5, -6], [-5, -18], [5, -18]], close: true, fill: true }, { t: 'poly', pts: [[5, -12], [9, -15], [9, -9], [13, -12]] }, { t: 'poly', pts: [[0, -18], [0, -22]] }, { t: 'text', at: [0, -28], text: 'Δp', size: 8 }];
    case 'expansion': return [{ t: 'poly', pts: [[0, 0], [0, 10]] }, { t: 'circle', c: [0, 21], r: 11, fill: true }, { t: 'poly', pts: [[-11, 21], [11, 21]] }];
    case 'indoor': return [{ t: 'poly', pts: [[-13, -20], [13, -20], [13, 20], [-13, 20]], close: true, fill: true }, { t: 'text', at: [0, 0], text: 'IE', size: 11 }];
    case 'zoneValve': return [...bow, { t: 'poly', pts: [[0, 0], [0, -9]] }, { t: 'poly', pts: [[-5, -9], [5, -9], [5, -15], [-5, -15]], close: true, fill: true }];
    case 'limiter': return [{ t: 'poly', pts: [[0, 0], [0, -8]] }, { t: 'circle', c: [0, -15], r: 7, fill: true }, { t: 'text', at: [0, -15], text: 'TW', size: 7 }];
    case 'gauge': return [{ t: 'poly', pts: [[0, 0], [0, -8]] }, { t: 'circle', c: [0, -15], r: 7, fill: true }, { t: 'text', at: [0, -15], text: 'P', size: 9 }];
    case 'airSep': return [{ t: 'poly', pts: [[-7, -12], [7, -12], [7, 12], [-7, 12]], close: true, fill: true }, { t: 'circle', c: [0, -5], r: 2 }, { t: 'poly', pts: [[-4, 7], [4, 7]] }];
    case 'vent': return [{ t: 'poly', pts: [[0, 0], [0, -8]] }, { t: 'poly', pts: [[-4, -8], [4, -8], [4, -17], [-4, -17]], close: true, fill: true }];
    case 'drain': return [{ t: 'poly', pts: [[0, 0], [0, 7]] }, { t: 'poly', pts: [[-5, 7], [5, 17], [-5, 17], [5, 7]], close: true, fill: true }];
    case 'tee': case 'bypassTee': return [{ t: 'circle', c: [0, 0], r: 2.6, fill: true }];
    case 'consumer': return consumer(type ?? 'radiator');
    default: return [];
  }
}

function consumer(type: ConsumerType): Prim[] {
  const box: Prim = { t: 'poly', pts: [[0, -16], [48, -16], [48, 16], [0, 16]], close: true, fill: true };
  switch (type) {
    case 'radiator': return [box, ...[8, 16, 24, 32, 40].map((x): Prim => ({ t: 'poly', pts: [[x, -12], [x, 12]] }))];
    case 'floor': return [box, { t: 'poly', pts: [[0, -9], [42, -9], [42, -3], [8, -3], [8, 3], [42, 3], [42, 9], [0, 9]] }];
    case 'ahu': return [box, { t: 'poly', pts: [[0, 16], [48, -16]] }, { t: 'text', at: [36, 8], text: '+', size: 13 }];
    case 'fancoil': return [box, { t: 'circle', c: [33, 0], r: 9 }, { t: 'poly', pts: [[27, -6], [39, 6]] }, { t: 'poly', pts: [[27, 6], [39, -6]] }];
    case 'dhw': return [box, { t: 'poly', pts: [[0, -9], [14, -9], [8, -4], [20, 0], [8, 4], [14, 9], [0, 9]] }, { t: 'text', at: [35, 0], text: 'W', size: 11 }];
  }
}

const STEP = 46;
const COL = 235;
const RET = 62;

/** Relief valve in a branch: the outlet points to the other side of the circuit and is joined to it between two symbols. */
const bypassed = (): Prim[] => [
  ...symbol('relief').filter((q) => q.t !== 'poly' || q.pts[1]![1] !== -22).map((q): Prim => (q.t === 'poly' ? { ...q, pts: q.pts.map(([x, y]): P2 => [x, -y]) } : q.t === 'text' ? { ...q, at: [16, 13] } : q)),
  { t: 'poly', pts: [[0, 18], [0, RET / 2], [STEP / 2, RET / 2], [STEP / 2, RET]] }, { t: 'circle', c: [STEP / 2, RET], r: 2.6, fill: true },
];

/** Automatic schematic layout: plant on the left, headers at the bottom, one column per circuit. */
export function layoutSchematic(s: Solution): Schematic {
  const { design, net } = s;
  const { plant, circuits } = design;
  const symbols: Placed[] = [];
  const ports = new Map<string, P2>();
  const place = (comp: string, x: number, y: number, rot: number, type?: ConsumerType) => {
    const kind = net.components.get(comp)!.kind;
    symbols.push({ comp, kind, x, y, rot, prims: kind === 'relief' && Math.abs(rot) === 90 ? bypassed() : symbol(kind, type) });
    for (const p of ['in', 'a', 'b', 'out', 'run', 'branch', 'byp']) if (!ports.has(`${comp}|${p}`)) ports.set(`${comp}|${p}`, [x, y]);
  };

  const depth = Math.max(4, ...circuits.map((c) => Math.max(c.supply.length, c.ret.length)));
  const floors = Math.max(1, ...circuits.map((c) => c.consumers.length));
  const yTop = 70 + (floors - 1) * 62;
  const yS = yTop + 50 + (depth + 0.5) * STEP + 30;
  const yR = yS + 70;
  const plantN = Math.max(plant.supply.length, plant.ret.length);
  const genR = 130;
  const sepX = genR + (plantN + 1) * STEP;
  const sepR = sepX + 44;
  const x0 = sepR + 50;

  const rect = (comp: string, a: P2, b: P2, extra: Prim[] = []) => symbols.push({
    comp, kind: net.components.get(comp)!.kind, x: a[0], y: a[1], rot: 0,
    prims: [{ t: 'poly', pts: [[0, 0], [b[0] - a[0], 0], [b[0] - a[0], b[1] - a[1]], [0, b[1] - a[1]]], close: true, fill: true }, ...extra],
  });
  rect('gen', [30, yS - 40], [genR, yR + 40]);
  rect('sep', [sepX, yS - 55], [sepR, yR + 55], [{ t: 'poly', pts: [[0, 90], [44, 90]], dash: true }]);
  const xEnd = x0 + circuits.length * COL - 40;
  rect('hs', [x0, yS - 6], [xEnd, yS + 6]);
  rect('hr', [x0, yR - 6], [xEnd, yR + 6]);
  ports.set('gen|out', [genR, yS]); ports.set('gen|in', [genR, yR]);
  ports.set('sep|pIn', [sepX, yS]); ports.set('sep|pOut', [sepX, yR]);
  ports.set('sep|sOut', [sepR, yS]); ports.set('sep|sIn', [sepR, yR]);
  ports.set('hs|in', [x0, yS]); ports.set('hr|out', [x0, yR]);

  plant.supply.forEach((it, i) => place(`plant.s.${it.id}`, genR + (i + 1) * STEP, yS, 0));
  plant.ret.forEach((it, i) => place(`plant.r.${it.id}`, sepX - (i + 1) * STEP, yR, 180));

  const forced = new Map<string, P2[]>();
  const titles: Schematic['titles'] = [];
  circuits.forEach((c, ci) => {
    const xs = x0 + 30 + ci * COL;
    const xr = xs + RET;
    titles.push({ x: xs - 14, y: 8, circuit: c.id });
    ports.set(`hs|o${ci}`, [xs, yS]);
    ports.set(`hr|i${ci}`, [xr, yR]);
    const slot = (k: number) => yS - 36 - k * STEP;
    c.supply.forEach((it, i) => place(`${c.id}.s.${it.id}`, xs, slot(i), -90));
    // Return items from the header upwards; the bypass tee sits level with the mixing valve where possible.
    const rev = [...c.ret].reverse();
    const vi = c.supply.findIndex((x) => x.kind === 'mix3');
    let k = 0;
    for (const it of rev) {
      if (it.kind === 'bypassTee' && vi >= 0) k = Math.max(k, vi);
      place(`${c.id}.r.${it.id}`, xr, slot(k), 90);
      k++;
    }
    const n = c.consumers.length;
    const yU = (i: number) => yTop - i * 62;
    const cx = xr + 62;
    c.consumers.forEach((u, i) => {
      const id = `${c.id}.${u.id}`;
      const y = yU(i);
      place(id, cx, y, 0, c.type);
      ports.set(`${id}|in`, [cx, y - 9]);
      ports.set(`${id}|out`, [cx, y + 9]);
      if (u.balancing) place(`${id}.bal`, cx - 26, y + 9, 180);
      if (u.valve) place(`${id}.cv`, cx - 18, y - 9, 0);
      if (i < n - 1) place(`${c.id}.ts${i}`, xs, y - 9, 0);
      if (net.components.has(`${c.id}.tr${i}`)) place(`${c.id}.tr${i}`, xr, y + 9, 0);
    });
    if (c.returnType === 'reverse' && n > 1) {
      const top = yU(n - 1) + 9;
      const first = c.ret[0];
      const to = first ? `${c.id}.r.${first.id}|in` : `hr|i${ci}`;
      const target = ports.get(to)!;
      const p = [...net.pipes.values()].find((q) => `${q.to.c}|${q.to.p}` === to)!;
      forced.set(p.id, [[xr, top], [xr - 24, top], [xr - 24, yTop + 38], [xr, yTop + 38], target]);
    }
  });

  const lines: Line[] = [];
  for (const p of net.pipes.values()) {
    const a = ports.get(`${p.from.c}|${p.from.p}`)!;
    const b = ports.get(`${p.to.c}|${p.to.p}`)!;
    const f = forced.get(p.id);
    // Vertical mains, horizontal branches: leave the vertical line first only when starting on it.
    const bendAtX = p.side === 's' ? a[0] : b[0];
    const bendY = p.side === 's' ? b[1] : a[1];
    let pts = f ?? (a[0] === b[0] || a[1] === b[1] ? [a, b] : [a, [bendAtX, bendY] as P2, b]);
    if (p.role === 'bypass' && a[1] !== b[1]) pts = [a, [(a[0] + b[0]) / 2, a[1]], [(a[0] + b[0]) / 2, b[1]], b];
    lines.push({ pipe: p.id, pts });
  }
  return { symbols, lines, width: Math.max(xEnd + 60, x0 + circuits.length * COL + 40), height: yR + 80, titles };
}
