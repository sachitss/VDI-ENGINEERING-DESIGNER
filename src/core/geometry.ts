import type { Component, Design, FreeProduct, Network, Pipe, Mount } from './model';
import { indexPipes } from './network';
import { faceToFace, flangeOd } from './pipes';
import type { Sizes } from './sizing';
import { frameOf, plantRoom, roofLevel } from './building';
import { ROOF_FRAME } from './fixtures';
import { roofWay } from './roofWay';
import { connect, hullOf, rotate, settle, type End, type Spot as Seat } from './place';
import { branchAt, heatingJoints, placeJoints, sideJoints, tankBody } from './joints';
import { prism, type AnyShape } from './solid';
import { buildHouse, isRouted, unitSize, SECOND, type HouseResult } from './house';

/** Metres. x along the manifold, y from the back wall into the room, z up. */
export type Vec3 = [number, number, number];

export type Shape =
  | { type: 'cyl'; a: Vec3; b: Vec3; r: number }
  | { type: 'box'; min: Vec3; max: Vec3 };

export interface Body {
  comp: string;
  shape: Shape;
  /** Envelope from catalogue or standard dimensions, or only a placeholder. */
  basis: 'catalogue' | 'standard' | 'placeholder';
  /** Decorative parts are drawn but not used for clash detection. */
  detail?: boolean;
}

export interface Geometry {
  bodies: Body[];
  /** Envelopes of the free-standing products. */
  free: (Omit<Body, 'shape'> & { shape: AnyShape })[];
  ports: Map<string, Vec3>;
  routes: Map<string, Vec3[]>;
  /** Modelled length (m) and number of 90° elbows per pipe. */
  measured: Map<string, { length: number; elbows: number }>;
  /** Highest installed point; compared with the room height. */
  top: number;
  extent: { x: number; y: number };
  /** Position of every plant component that can be moved. */
  spots: Map<string, Seat>;
  /** Pipes and floor heating loops outside the plant room. */
  house?: HouseResult;
}

const GAP = 0.08; // straight pipe between two components
/** Threaded or press-fitted valves for small plants: usual lengths, no standard and no product. */
const THREADED: Partial<Record<Component['kind'], number>> = { shutoff: 0.07, strainer: 0.08, check: 0.065, mix3: 0.09, balancing: 0.09, flowmeter: 0.11 };
const mm = (v: number) => v / 1000;
export const dist = (a: Vec3, b: Vec3) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);

/** Installed length of an in-line component in m. */
function inlineLength(c: Component, dn: number, design: Design): { len: number; basis: Body['basis'] } {
  const cat = design.overrides[c.id]?.product?.props.length;
  if (cat) return { len: mm(cat.value), basis: 'catalogue' };
  const small = design.rules.joints === 'threaded' && dn <= 50 ? THREADED[c.kind] : undefined;
  if (small) return { len: small * (dn > 25 ? 1.4 : 1), basis: 'placeholder' };
  switch (c.kind) {
    case 'indoor': return { len: 0.4, basis: 'placeholder' };
    case 'airSep': return { len: 0.12, basis: 'placeholder' };
    case 'relief': return { len: 0.1, basis: 'placeholder' };
    case 'limiter': case 'vent': case 'drain': case 'gauge': return { len: 0.05, basis: 'placeholder' };
    case 'shutoff': return { len: mm(faceToFace(dn, 14)), basis: 'standard' };
    case 'strainer': case 'check': case 'mix3': case 'balancing': return { len: mm(faceToFace(dn, 1)), basis: 'standard' };
    case 'pump': return { len: dn <= 32 ? 0.18 : dn <= 40 ? 0.25 : dn <= 65 ? 0.34 : 0.45, basis: 'placeholder' };
    case 'flowmeter': return { len: mm(faceToFace(dn, 1)), basis: 'placeholder' };
    default: return { len: 0.1, basis: 'placeholder' };
  }
}

function inlineRadius(c: Component, dn: number, design: Design): number {
  const w = design.overrides[c.id]?.product?.props.width;
  if (w) return mm(w.value) / 2;
  if (design.rules.joints === 'threaded' && dn <= 50) return mm(dn) * (c.kind === 'pump' ? 2.2 : 1.1) + 0.008;
  if (['limiter', 'vent', 'drain', 'gauge'].includes(c.kind) || c.kind === 'sensor' || c.kind === 'tee' || c.kind === 'bypassTee' || c.kind === 'safety' || c.kind === 'relief' || c.kind === 'expansion') return mm(flangeOd(dn)) / 3;
  return (mm(flangeOd(dn)) / 2) * (c.kind === 'pump' ? 1.2 : 1);
}

type Heading = Pick<FreeProduct, 'turns' | 'angle'>;
/** Direction of a free product in quarter turns, with the part of a turn that is left. */
export const quarters = (p: Heading): number => p.turns + (p.angle ?? 0) / 90;
/** Direction in degrees from 0 to below 360, clockwise seen from above. */
export const degrees = (p: Heading): number => { const v = Math.round((p.turns * 90 + (p.angle ?? 0)) * 1000) / 1000; return ((v % 360) + 360) % 360; };
/** The stored form of a direction in degrees. */
export function heading(deg: number): Heading {
  const v = ((Math.round(deg * 1000) / 1000 % 360) + 360) % 360;
  const n = Math.max(0, Math.ceil(v / 90 - 0.5));
  const rest = Math.round((v - n * 90) * 1000) / 1000;
  return { turns: (n % 4) as FreeProduct['turns'], angle: rest || undefined };
}
const radians = (p: Heading) => (quarters(p) * Math.PI) / 2;

/** Body of a free-standing product: an upright box in its real direction. */
export function freeShape(p: Omit<FreeProduct, 'id' | 'product'>): AnyShape {
  if (!p.angle) return freeBox(p);
  const [l, w, h] = [0, 1, 2].map((k) => mm(p.box.max[k]! - p.box.min[k]!)) as Vec3;
  const [c, s] = [Math.cos(radians(p)), Math.sin(radians(p))];
  return prism(([[-l, -w], [l, -w], [l, w], [-l, w]] as const).map(([x, y]): [number, number] => [p.x + (x * c - y * s) / 2, p.y + (x * s + y * c) / 2]), p.z, p.z + h)!;
}

/** Smallest box parallel to the walls around a free-standing product. */
export function freeBox(p: Omit<FreeProduct, 'id' | 'product'>): Extract<Shape, { type: 'box' }> {
  const [l, w, h] = [0, 1, 2].map((k) => mm(p.box.max[k]! - p.box.min[k]!)) as Vec3;
  const [c, s] = p.angle ? [Math.abs(Math.cos(radians(p))), Math.abs(Math.sin(radians(p)))] : p.turns % 2 ? [0, 1] : [1, 0];
  const [dx, dy] = [(l * c + w * s) / 2, (l * s + w * c) / 2];
  return { type: 'box', min: [p.x - dx, p.y - dy, p.z], max: [p.x + dx, p.y + dy, p.z + h] };
}

type Room = Design['room'];
type Spot = Pick<FreeProduct, 'x' | 'y' | 'z' | 'turns' | 'angle'>;
const TOUCH = 0.005;
const round = (v: number) => Math.round(v * 1000) / 1000;

/** What holds a free-standing product: it touches the floor, a wall or the ceiling, or nothing at all. */
export function supportOf(room: Room, x: FreeProduct): Mount | null {
  const { min, max } = freeBox(x);
  if (Math.abs(min[2]) <= TOUCH) return 'floor';
  if (Math.abs(max[2] - room.height) <= TOUCH) return 'ceiling';
  return [min[0], min[1], max[0] - room.length, max[1] - room.width].some((d) => Math.abs(d) <= TOUCH) ? 'wall' : null;
}

/** Position with the back of the product on the wall next to (x, y), kept between the side walls and below the ceiling. */
export function onWall(room: Room, x: Omit<FreeProduct, 'id' | 'product'>): Spot {
  const [l, w, h] = [0, 1, 2].map((k) => mm(x.box.max[k]! - x.box.min[k]!)) as Vec3;
  const within = (v: number, size: number) => round(Math.max(l / 2, Math.min(size - l / 2, v)));
  const z = round(Math.max(0, Math.min(room.height - h, x.z)));
  const walls: [number, Spot][] = [
    [x.y, { x: within(x.x, room.length), y: w / 2, z, turns: 0 }],
    [room.length - x.x, { x: room.length - w / 2, y: within(x.y, room.width), z, turns: 1 }],
    [room.width - x.y, { x: within(x.x, room.length), y: room.width - w / 2, z, turns: 2 }],
    [x.x, { x: w / 2, y: within(x.y, room.width), z, turns: 3 }],
  ];
  return { ...walls.reduce((a, b) => (b[0] < a[0] ? b : a))[1], angle: undefined };
}

/** Geometry engine: places the plant-room equipment and routes every plant-room pipe orthogonally. */
export function buildGeometry(design: Design, net: Network, sizes: Sizes): Geometry {
  const { rules, plant, circuits, room } = design;
  const bodies: Body[] = [];
  const ports = new Map<string, Vec3>();
  const routes = new Map<string, Vec3[]>();
  const comp = (id: string) => net.components.get(id)!;
  const dnOf = (id: string) => design.overrides[id]?.product?.props.dn?.value ?? sizes.comps.get(id) ?? 25;
  const ins = mm(rules.insulationMm);
  const clear = mm(rules.clearanceMm);
  const threaded = rules.joints === 'threaded';
  const gapLen = threaded ? 0.05 : GAP;
  const house = design.building && plantRoom(design.building) ? design.building : null;
  /** In a building pipes run on a 0.1 m grid, so the plant stands on it too. */
  const grid = (v: number, up = true) => (house ? Math.round(((up ? Math.ceil((v - 0.05) * 10 - 1e-6) : Math.round((v - 0.05) * 10)) / 10 + 0.05) * 1000) / 1000 : v);
  const split = !!house?.outdoor && plant.supply.some((x) => x.kind === 'indoor');

  /** Place in-line components along an axis starting at `start`; dir is the direction of flow. */
  const stack = (ids: string[], start: Vec3, axis: 0 | 2, dir: 1 | -1, gap = gapLen): Vec3 => {
    let at = [...start] as Vec3;
    for (const id of ids) {
      const c = comp(id);
      const dn = dnOf(id);
      const { len, basis } = inlineLength(c, dn, design);
      const a = [...at] as Vec3; a[axis] += dir * gap;
      const b = [...a] as Vec3; b[axis] += dir * len;
      placeInline(c, a, b, dn, basis);
      at = [...b];
    }
    at[axis] += dir * gap;
    return at;
  };
  const placeInline = (c: Component, a: Vec3, b: Vec3, dn: number, basis: Body['basis']) => {
    const r = inlineRadius(c, dn, design);
    if (c.kind === 'indoor') {
      const size = (unitSize(design.overrides.gen?.product, 'indoor') ?? [400, 300, 720]).map(mm) as Vec3;
      ports.set(`${c.id}|in`, [a[0] + size[0] / 2, a[1], a[2] + size[1]]); ports.set(`${c.id}|out`, [a[0] + size[0], a[1], a[2]]); ports.set(`${c.id}|mid`, [a[0] + size[0] / 2, a[1], a[2]]);
      bodies.push({ comp: c.id, basis: unitSize(design.overrides.gen?.product, 'indoor') ? 'catalogue' : 'placeholder', shape: { type: 'box', min: [a[0], Math.max(0.01, a[1] - size[1] / 2), a[2] - size[2] / 2], max: [a[0] + size[0], Math.max(0.01, a[1] - size[1] / 2) + size[1], a[2] + size[2] / 2] } });
      return;
    }
    ports.set(`${c.id}|${c.kind === 'mix3' ? 'a' : 'in'}`, a);
    ports.set(`${c.id}|out`, b);
    ports.set(`${c.id}|mid`, [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2, (a[2] + b[2]) / 2]);
    if (c.kind === 'mix3') {
      const t = branchAt(design.overrides[c.id]?.product?.shape);
      const l = dist(a, b);
      ports.set(`${c.id}|b`, t ? [a[0] + ((b[0] - a[0]) / l) * t.along + t.out, a[1], a[2] + ((b[2] - a[2]) / l) * t.along] : [...ports.get(`${c.id}|mid`)!]);
    }
    bodies.push({ comp: c.id, shape: { type: 'cyl', a, b, r }, basis });
    // Handle or actuator: the product envelope reaches further on one side; it is turned towards the room.
    const reach = mm(design.overrides[c.id]?.product?.props.reach?.value ?? 0);
    if (reach > r + 0.005) {
      const at = (k: 0 | 1 | 2) => [Math.min(a[k], b[k]), Math.max(a[k], b[k])] as const;
      const [x, y, z] = [at(0), at(1), at(2)];
      const vertical = z[1] - z[0] > x[1] - x[0];
      bodies.push({ comp: c.id, basis: 'catalogue', shape: { type: 'box', min: [vertical ? x[0] - r : x[0], y[0], vertical ? z[0] : z[0] - r], max: [vertical ? x[1] + r : x[1], y[0] + reach, vertical ? z[1] : z[1] + r] } });
    }
  };
  const inlineTotal = (ids: string[]) => ids.reduce((s, id) => s + inlineLength(comp(id), dnOf(id), design).len + gapLen, gapLen);
  const maxFlange = Math.max(...[...sizes.comps.entries()].filter(([id]) => circuits.some((c) => id.startsWith(`${c.id}.`))).map(([, dn]) => (threaded && dn <= 50 ? mm(dn) * 2.2 + 0.03 : mm(flangeOd(dn)))), threaded ? 0.05 : 0.1);

  // --- Generator and decoupler ---
  const genSize: Vec3 = [
    mm(design.overrides.gen?.product?.props.length?.value ?? 1100),
    mm(design.overrides.gen?.product?.props.width?.value ?? 800),
    mm(design.overrides.gen?.product?.props.height?.value ?? 1600),
  ];
  const genBasis: Body['basis'] = design.overrides.gen?.product?.props.height ? 'catalogue' : 'placeholder';
  const sepIsBuffer = plant.decoupling === 'buffer';
  /** The tank of an assigned product. Its highest pair of side connections takes the supply, the lowest the return, as the water settles in it. */
  const tank = sepIsBuffer ? tankBody(design.overrides.sep?.product) : null;
  const realJoints = tank ? sideJoints(design.overrides.sep!.product!.shape!.ports) : null;
  const sepD = tank ? mm(realJoints ? realJoints.reach * 2 : tank.d) : sepIsBuffer ? ((plant.bufferLitres / 1000) * 4 / (Math.PI * 2.2)) ** (1 / 3) : Math.max(sizes.separatorD, 0.12);
  const sepH = tank ? mm(tank.h) : sepIsBuffer ? sepD * 2.2 : Math.max(1.2, sepD * 5);
  /** Connections of the product itself. Behind the generator there has to be room for its pipes. */
  const joints = heatingJoints(design.overrides.gen);
  const rowY = grid(split ? Math.max(0.25, sepD / 2 + 0.05) : Math.max(house ? 0.25 : 0.55, genSize[1] / 2 + (joints ? 0.3 : 0.1)));
  const sepBase = sepIsBuffer ? 0.1 : 0.25;
  const zHigh = realJoints ? sepBase + mm(realJoints.high - tank!.base) : Math.min(sepBase + sepH * 0.88, (split ? 1.5 : genSize[2]) - 0.15);
  const zLow = realJoints ? sepBase + mm(realJoints.low - tank!.base) : sepBase + sepH * 0.12;
  const plantIds = (side: 's' | 'r') => (side === 's' ? plant.supply : plant.ret).map((x) => `plant.${side}.${x.id}`);
  const genX = 0.3;
  const inner = split ? 0 : genSize[0];
  const runLen = Math.max(inlineTotal(plantIds('s')), inlineTotal(plantIds('r')) + (split ? 0.75 : 0)) + 0.2;
  /** Beside a generator with own connections the pipes need room to come round. */
  const lead = joints && !split ? 0.3 : 0;
  const sepX = genX + inner + lead + runLen + sepD / 2;
  /** Ends of plant-room pipes that go on in the building. */
  const ends: { port: string; way: Vec3[]; /** Last points that stay when the connection of the product lies elsewhere. */ keep?: number }[] = [];
  // The two pipe levels lie so far apart that the thickest insulated pipes can cross.
  const second = Math.max(SECOND, Math.ceil((mm(Math.max(0, ...[...sizes.pipes.values()].map((p) => p.size.od))) + 2 * ins + clear) * 100) / 100);
  const ceiling: readonly [number, number] = house ? [round(room.height - house.drop), round(room.height - house.drop - second)] : [0, 0];
  if (split) {
    // The generator stands outside. Water pipes connect it with the indoor unit and the return of the plant.
    const o = house!.outdoor!;
    const f = frameOf(house!);
    const size = (unitSize(design.overrides.gen?.product, 'outdoor') ?? [genSize[0] * 1000, genSize[1] * 1000, genSize[2] * 1000]).map(mm) as Vec3;
    const real = design.overrides.gen?.product?.props.height ? genSize : size;
    const [hx, hy] = o.turns % 2 ? [real[1] / 2, real[0] / 2] : [real[0] / 2, real[1] / 2];
    const deck = o.roof ? roofLevel(house!) : null;
    const [cx, cy, z] = [o.x - f.ox, o.y - f.oy, deck === null ? f.ground + 0.1 : deck + ROOF_FRAME];
    bodies.push({ comp: 'gen', shape: { type: 'box', min: [cx - hx, cy - hy, z], max: [cx + hx, cy + hy, z + real[2]] }, basis: genBasis });
    const back = [[0, -1], [1, 0], [0, 1], [-1, 0]][o.turns]!;
    const along = [[1, 0], [0, 1], [-1, 0], [0, -1]][o.turns]!;
    const deep = o.turns % 2 ? hx : hy;
    const at = (k: number, d: number, h: number): Vec3 => { const p = [cx + back[0]! * d + along[0]! * k, cy + back[1]! * d + along[1]! * k]; return [p[0]!, p[1]!, h]; };
    const cell = (p: Vec3): Vec3 => { const q = (v: number, off: number) => Math.round((Math.floor((v + off) * 10 + 1e-6) / 10 + 0.05 - off) * 1000) / 1000; return [q(p[0], f.ox), q(p[1], f.oy), p[2]]; };
    for (const [port, k] of [['gen|out', real[0] / 2 - 0.09], ['gen|in', real[0] / 2 - 0.29]] as const) {
      const p = at(k, deep, z + 0.2);
      const q = cell(at(k, deep + 0.15, z + 0.2));
      const turnAt: Vec3 = o.turns % 2 ? [q[0], p[1], p[2]] : [p[0], q[1], p[2]];
      ports.set(port, p);
      ends.push({ port, way: [p, turnAt, q, [q[0], q[1], ceiling[0]]] });
    }
    if (deck !== null) {
      // Along the roof to the shaft and down through all storeys.
      const [out, back] = ends as [(typeof ends)[number], (typeof ends)[number]];
      const tails = roofWay(design, house!, deck, out.way[2]!, back.way[2]!, ceiling[0]);
      [out, back].forEach((e, i) => { e.way = [...e.way.slice(0, 3), ...tails[i]!]; e.keep = tails[i]!.length; });
    }
  } else bodies.push({ comp: 'gen', shape: { type: 'box', min: [genX, rowY - genSize[1] / 2, 0.05], max: [genX + genSize[0], rowY + genSize[1] / 2, 0.05 + genSize[2]] }, basis: genBasis });
  bodies.push({ comp: 'sep', shape: { type: 'cyl', a: [sepX, rowY, sepBase], b: [sepX, rowY, sepBase + sepH], r: (tank ? mm(tank.d) : sepD) / 2 }, basis: tank ? 'catalogue' : 'placeholder' });
  if (!split) { ports.set('gen|out', [genX + genSize[0], rowY, zHigh]); ports.set('gen|in', [genX + genSize[0], rowY, zLow]); }
  ports.set('sep|pIn', [sepX - sepD / 2, rowY, zHigh]);
  ports.set('sep|pOut', [sepX - sepD / 2, rowY, zLow]);
  ports.set('sep|sOut', [sepX + sepD / 2, rowY, zHigh]);
  ports.set('sep|sIn', [sepX + sepD / 2, rowY, zLow]);
  stack(plantIds('s'), split ? [genX - gapLen, rowY, zHigh] : [genX + genSize[0] + lead, rowY, zHigh], 0, 1);
  const retEnd = stack(plantIds('r'), ports.get('sep|pOut')!, 0, -1);
  if (split) {
    const first = `plant.s.${plant.supply[0]!.id}`;
    const p = ports.get(`${first}|in`)!;
    const x = grid(p[0], false);
    ends.push({ port: `${first}|in`, way: [p, [p[0], p[1], p[2] + 0.06], [x, p[1], p[2] + 0.06], [x, p[1], ceiling[0]]] });
    const last = plant.ret[plant.ret.length - 1];
    const from = last ? ports.get(`plant.r.${last.id}|out`)! : ports.get('sep|pOut')!;
    // Beside the supply line, so that both can rise to the ceiling.
    const [rx, ry] = [grid(retEnd[0], false), rowY + 0.3];
    ends.push({ port: last ? `plant.r.${last.id}|out` : 'sep|pOut', way: [from, [rx, rowY, zLow], [rx, ry, zLow], [rx, ry, ceiling[0]]] });
  }

  // --- Headers: supply behind, return in front and lower ---
  const hR = mm(sizes.header.od) / 2;
  const planeGap = Math.max(maxFlange * 1.2 + 2 * ins, 2 * (hR + ins)) + clear + 0.05;
  const ySup = rowY;
  const yRet = grid(rowY + planeGap);
  const zSup = threaded ? 0.7 : 0.95;
  const zRet = zSup - Math.max(0.3, 2 * (hR + ins) + clear);
  const pitch = (house ? (v: number) => Math.ceil(v * 5 - 1e-6) / 5 : (v: number) => v)(Math.max(threaded ? 0.4 : 0.45, 2 * (maxFlange * 1.1 + clear) + 0.04));
  const headX = house ? grid(sepX + sepD / 2 + 0.6 + 0.07 + pitch * 0.25) - 0.07 - pitch * 0.25 : sepX + sepD / 2 + 0.75;
  const headLen = circuits.length * pitch + 0.1;
  bodies.push({ comp: 'hs', shape: { type: 'cyl', a: [headX, ySup, zSup], b: [headX + headLen, ySup, zSup], r: hR }, basis: 'standard' });
  bodies.push({ comp: 'hr', shape: { type: 'cyl', a: [headX, yRet, zRet], b: [headX + headLen, yRet, zRet], r: hR }, basis: 'standard' });
  ports.set('hs|in', [headX, ySup, zSup]);
  ports.set('hr|out', [headX, yRet, zRet]);
  // --- Branches ---
  const tops: number[] = [];
  const bypass: [string, Vec3[]][] = [];
  const exits: { cid: string; xs: number; xr: number; s: Vec3; r: Vec3 }[] = [];
  circuits.forEach((c, i) => {
    const xs = headX + 0.12 + pitch * (i + 0.25) - 0.05;
    const xr = xs + pitch / 2;
    ports.set(`hs|o${i}`, [xs, ySup, zSup + hR]);
    ports.set(`hr|i${i}`, [xr, yRet, zRet + hR]);
    const sIds = c.supply.map((x) => `${c.id}.s.${x.id}`);
    const topS = stack(sIds, [xs, ySup, zSup + hR + 0.04], 2, 1);

    // Return is stacked upwards against the flow, so that the bypass tee can meet the valve level.
    const rItems = [...c.ret].reverse();
    let z = zRet + hR + 0.04;
    const valve = c.supply.find((x) => x.kind === 'mix3');
    const valveZ = valve ? ports.get(`${c.id}.s.${valve.id}|b`)![2] : 0;
    for (const it of rItems) {
      const id = `${c.id}.r.${it.id}`;
      const dn = dnOf(id);
      const { len, basis } = inlineLength(comp(id), dn, design);
      z += gapLen;
      if (it.kind === 'bypassTee' && valve) z = Math.max(z, valveZ - len / 2);
      placeInline(comp(id), [xr, yRet, z + len], [xr, yRet, z], dn, basis);
      z += len;
    }
    if (valve && c.ret.some((x) => x.kind === 'bypassTee')) {
      const teeId = `${c.id}.r.${c.ret.find((x) => x.kind === 'bypassTee')!.id}`;
      const v = ports.get(`${c.id}.s.${valve.id}|b`)!;
      const t = ports.get(`${teeId}|mid`)!;
      ports.set(`${teeId}|byp`, t);
      bypass.push([`${teeId}.byp>${c.id}.s.${valve.id}.b`, clean([t, [xr, ySup, t[2]], [xr, ySup, v[2]], v])]);
    }
    tops.push(topS[2], z + gapLen);
    exits.push({ cid: c.id, xs, xr, s: topS, r: [xr, yRet, z + gapLen] });
  });

  // ---- Own positions: from here on every port is where the engineer wants it ----
  let real = false;
  const stay = new Set(circuits.flatMap((c) => c.consumers.map((u) => `${c.id}.${u.id}`)));
  const { spots, dirs } = settle(design, net, bodies, ports, (id) => stay.has(id) || (split && id === 'gen'));
  if (joints) {
    const shape = design.overrides.gen!.product!.shape!;
    const b = hullOf(bodies.find((x) => x.comp === 'gen')!.shape);
    const list = placeJoints(shape.ports, shape.box!, [(b.min[0] + b.max[0]) / 2, (b.min[1] + b.max[1]) / 2, b.min[2]], split ? house!.outdoor!.turns : spots.get('gen')?.turns ?? 0);
    for (const k of ['out', 'in'] as const) {
      const { at, dir } = list[joints[k]]!;
      const main = [0, 1, 2].reduce((m, i) => (Math.abs(dir[i]!) > Math.abs(dir[m]!) + 0.01 ? i : m), 0);
      ports.set(`gen|${k}`, at);
      dirs.set(`gen|${k}`, [0, 1, 2].map((i) => (i === main ? Math.sign(dir[i]!) : 0)) as Vec3);
      const e = ends.find((x) => x.port === `gen|${k}`);
      if (e) { const [low, ...rest] = e.way.slice(-1 - (e.keep ?? 1)) as [Vec3, ...Vec3[]]; e.way = clean([...connect({ at, dir: dirs.get(`gen|${k}`)! }, { at: low, dir: [0, 0, e.keep ? -1 : 1] }, 0.014, [{ box: b }], { ...room, length: 1e3, width: 1e3, height: 1e3 }), ...rest]); }
    }
    real = true;
  }
  const own = (port: string) => (real && port.startsWith('gen|')) || !!spots.get(port.slice(0, port.lastIndexOf('|')))?.own;
  const placed = [...spots.values()].some((x) => x.own);
  /** Pipes with a moved end. They are laid last, around everything that is there by then. */
  const later: { id: string; a: End; b: End }[] = [];
  const end = (port: string): End => ({ at: ports.get(port)!, dir: dirs.get(port)! });
  const lay = (id: string, a: string, b: string, way: () => Vec3[]) => { if (own(a) || own(b)) later.push({ id, a: end(a), b: end(b) }); else routes.set(id, way()); };
  const radius = (id: string) => mm(sizes.pipes.get(id)?.size.od ?? 28) / 2;
  const solids = () => bodies.filter((b) => !b.detail && !stay.has(b.comp)).map((b) => ({ box: hullOf(b.shape) }));

  lay('sep.sOut>hs.in', 'sep|sOut', 'hs|in', () => clean([ports.get('sep|sOut')!, [headX - 0.22, ySup, zHigh], [headX - 0.22, ySup, zSup], ports.get('hs|in')!]));
  lay('hr.out>sep.sIn', 'hr|out', 'sep|sIn', () => clean([ports.get('hr|out')!, [headX - 0.42, yRet, zRet], [headX - 0.42, yRet, zLow], [headX - 0.42, ySup, zLow], ports.get('sep|sIn')!]));
  for (const [id, way] of bypass) { const [a, b] = id.split('>').map((x) => { const at = x.lastIndexOf('.'); return `${x.slice(0, at)}|${x.slice(at + 1)}`; }) as [string, string]; lay(id, a, b, () => way); }
  /** Rises from a moved part to the pipe level below the ceiling, at the nearest free place of the grid. */
  const riser = (port: string): Vec3[] => {
    const p = end(port);
    const taken = ends.filter((e) => e.port !== port && e.way.length).map((e) => e.way[e.way.length - 1]!);
    const [gx, gy] = [grid(p.at[0] + p.dir[0] * 0.15, false), grid(p.at[1] + p.dir[1] * 0.15, false)];
    let to: [number, number] = [gx, gy];
    search: for (let n = 0; n < 12; n++) for (let i = -n; i <= n; i++) for (let j = -n; j <= n; j++) {
      if (Math.max(Math.abs(i), Math.abs(j)) !== n) continue;
      const q: [number, number] = [round(gx + i * 0.1), round(gy + j * 0.1)];
      if (q[0] < 0.05 || q[1] < 0.05 || q[0] > room.length - 0.05 || q[1] > room.width - 0.05 || taken.some((t) => Math.hypot(t[0] - q[0], t[1] - q[1]) < 0.19)) continue;
      to = q; break search;
    }
    const pipe = [...net.pipes.values()].find((x) => `${x.from.c}|${x.from.p}` === port || `${x.to.c}|${x.to.p}` === port);
    return clean([...connect(p, { at: [to[0], to[1], ceiling[0]], dir: [0, 0, -1] }, pipe ? radius(pipe.id) : 0.014, solids(), room)]);
  };
  for (const e of ends) if (own(e.port) && !e.port.startsWith('gen|')) e.way = riser(e.port);

  // All branches leave through the back wall on two levels.
  const maxBranchOd = Math.max(...[...net.pipes.values()].filter((p) => p.circuit).map((p) => mm(sizes.pipes.get(p.id)!.size.od)), 0.03);
  const zExit = Math.max(...tops) + maxBranchOd / 2 + 0.1;
  const { into, outOf } = indexPipes(net);
  for (const e of exits) {
    const c = circuits.find((x) => x.id === e.cid)!;
    const last = c.supply.length ? `${c.id}.s.${c.supply[c.supply.length - 1]!.id}|out` : `hs|o${circuits.indexOf(c)}`;
    const first = c.ret.length ? `${c.id}.r.${c.ret[0]!.id}|in` : `hr|i${circuits.indexOf(c)}`;
    const ps = outOf.get(last);
    const pr = into.get(first);
    if (house && isRouted(design, c)) {
      ends.push({ port: last, way: own(last) ? [] : [ports.get(last)!, [e.xs, ySup, ceiling[0]]] }, { port: first, way: own(first) ? [] : [ports.get(first)!, [e.xr, yRet, ceiling[0]]] });
      continue;
    }
    // A moved branch leaves through the wall right behind it.
    const wall = (port: string): End => ({ at: [Math.max(0.05, ports.get(port)![0]), 0, zExit], dir: [0, 1, 0] });
    if (ps) { if (own(last)) later.push({ id: ps.id, a: end(last), b: wall(last) }); else routes.set(ps.id, clean([ports.get(last)!, [e.xs, ySup, zExit], [e.xs, 0, zExit]])); }
    if (pr) { if (own(first)) later.push({ id: pr.id, a: wall(first), b: end(first) }); else routes.set(pr.id, clean([[e.xr, 0, zExit], [e.xr, yRet, zExit], ports.get(first)!])); }
  }

  // Moved ends choose their riser after all others have theirs.
  for (const e of ends) if (!e.way.length) e.way = riser(e.port);
  const built = house ? buildHouse({ design, net, sizes, ports, bodies, routes, ends, ceiling }) : undefined;

  // Remaining plant-room pipes are straight connections between placed ports.
  for (const p of net.pipes.values()) {
    if (routes.has(p.id)) continue;
    const a = ports.get(`${p.from.c}|${p.from.p}`);
    const b = ports.get(`${p.to.c}|${p.to.p}`);
    // Without a shaft or a manifold a pipe in the building has no way yet.
    if (a && b && !(split && (p.from.c === 'gen' || p.to.c === 'gen')) && !(p.length !== null && p.circuit) && !later.some((x) => x.id === p.id)) lay(p.id, `${p.from.c}|${p.from.p}`, `${p.to.c}|${p.to.p}`, () => clean([a, b]));
  }
  if (later.length) {
    const around = solids();
    const inPlant = (q: Vec3) => q[0] > -0.5 && q[1] > -0.5 && q[2] > -0.5 && q[0] < room.length + 0.5 && q[1] < room.width + 0.5 && q[2] < room.height + 0.5;
    const block = (id: string, r: Vec3[]) => { for (let i = 1; i < r.length; i++) if (inPlant(r[i]!) || inPlant(r[i - 1]!)) around.push({ box: hullOf({ type: 'cyl', a: r[i - 1]!, b: r[i]!, r: radius(id) + ins }) }); };
    for (const [id, r] of routes) block(id, r);
    // Short connections first: they have the least choice.
    for (const x of later.sort((p, q) => dist(p.a.at, p.b.at) - dist(q.a.at, q.b.at))) { const r = connect(x.a, x.b, radius(x.id) + ins, around, room); routes.set(x.id, r); block(x.id, r); }
  }

  const measured: Geometry['measured'] = new Map();
  for (const [id, r] of routes) {
    let length = 0;
    for (let i = 1; i < r.length; i++) length += dist(r[i - 1]!, r[i]!);
    measured.set(id, { length, elbows: Math.max(0, r.length - 2) });
  }
  addDetails(net, ports, bodies, spots);
  const moved = [...spots.values()].filter((x) => x.own).map((x) => x.box.max);
  const reach = (k: 0 | 1 | 2) => Math.max(...[...spots.values()].map((x) => x.box.max[k]));
  return {
    bodies, free: (design.free ?? []).map((x) => ({ comp: x.id, shape: freeShape(x), basis: x.basis === 'placeholder' ? 'placeholder' : 'catalogue' })), ports, routes, measured, spots,
    top: Math.max(built ? Math.max(...tops) + 0.05 : zExit + maxBranchOd / 2 + ins, ...moved.map((x) => x[2]), ...later.flatMap((x) => routes.get(x.id)!.map((q) => q[2] + radius(x.id) + ins))),
    extent: placed ? { x: reach(0), y: reach(1) } : { x: headX + headLen, y: Math.max(yRet + maxFlange, split ? yRet : rowY + genSize[1] / 2) },
    ...(built && { house: built }),
  };
}

/** Drop duplicate and collinear points. */
export function clean(pts: Vec3[]): Vec3[] {
  const out: Vec3[] = [];
  for (const p of pts) {
    if (out.length && dist(out[out.length - 1]!, p) < 1e-4) continue;
    const n = out.length;
    if (n >= 2) {
      const [a, b] = [out[n - 2]!, out[n - 1]!];
      if (Math.abs(dist(a, b) + dist(b, p) - dist(a, p)) < 1e-6) out.pop();
    }
    out.push(p);
  }
  return out;
}

/** Recognisable but non-binding shapes: motors, handles, vessels. */
function addDetails(net: Network, ports: Map<string, Vec3>, bodies: Body[], spots: Map<string, Seat>) {
  for (const c of net.components.values()) {
    const m = ports.get(`${c.id}|mid`);
    const body = bodies.find((b) => b.comp === c.id && !b.detail);
    if (!m || !body || body.shape.type !== 'cyl' || bodies.some((b) => b.comp === c.id && b.shape.type === 'box')) continue;
    const r = body.shape.r;
    // Handles and motors turn with their part, seen from above; what stands or hangs stays upright.
    const off = (dy: number, z: number): Vec3 => { const q = rotate([0, dy, 0], spots.get(c.id)?.turns ?? 0); return [m[0] + q[0], m[1] + q[1], z]; };
    const add = (dy: number, dz: number, rad: number) => bodies.push({
      comp: c.id, basis: 'placeholder', detail: true, shape: { type: 'cyl', a: m, b: off(dy, m[2] + dz), r: rad },
    });
    if (c.kind === 'pump') add(r + 0.12, 0, r * 0.7);
    if (c.kind === 'mix3') add(r + 0.1, 0, r * 0.45);
    if (c.kind === 'shutoff') add(r + 0.07, 0, 0.012);
    if (c.kind === 'balancing') add(r + 0.08, 0, 0.025);
    if (c.kind === 'safety') add(0, 0.2, 0.025);
    if (c.kind === 'relief') { add(0, 0.16, 0.022); add(r + 0.08, 0, 0.015); }
    if (c.kind === 'sensor') add(0.12, 0, 0.012);
    if (c.kind === 'strainer') add(r + 0.05, -0.05, r * 0.4);
    if (c.kind === 'expansion') {
      add(0.45, 0, 0.012);
      bodies.push({ comp: c.id, basis: 'placeholder', detail: true, shape: { type: 'cyl', a: off(0.6, 0.12), b: off(0.6, 0.72), r: 0.2 } });
    }
  }
}

export const isPlantPipe = (p: Pipe): boolean => p.length === null;
