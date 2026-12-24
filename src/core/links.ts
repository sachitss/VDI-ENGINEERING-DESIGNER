import { frameOf } from './building';
import { cloneDesign } from './edit';
import type { Extra } from './extra';
import { clean, quarters, type Geometry, type Vec3 } from './geometry';
import type { Component, Design, Link, LinkEnd, Network } from './model';
import { PIPE_STANDARD, sizeByDn } from './pipes';
import type { Sizes } from './sizing';
import { hullOf } from './solid';
import { cosSin, placeJoints } from './joints';
import { isSystem, systemId } from './systems';
import { uid } from './template';

/**
 * Pipes the engineer asked for between selected components. The ends name a connection of the product, so the route
 * follows when something is moved. They are drawn, tested and listed; the hydraulic calculation does not know them.
 */
export type Flow = 'in' | 'out' | '';
export interface Joint { port: string; at: Vec3; /** Direction out of the component. */ dir: Vec3; flow: Flow; /** From the catalogue, from the plant pipes, or only assumed on the envelope. */ basis: 'catalogue' | 'plant' | 'assumed'; no?: number }
export interface Routed { link: Link; pts: Vec3[]; length: number; elbows: number; dn: number; od: number; /** Nothing says how large the connection is. */ guessed: boolean; assumed: boolean; joints: [Joint, Joint] }
type Box = [Vec3, Vec3];

const add = (a: Vec3, b: Vec3, k = 1): Vec3 => [a[0] + b[0] * k, a[1] + b[1] * k, a[2] + b[2] * k];
const far = (a: Vec3, b: Vec3) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
const FACES: Vec3[] = [[-1, 0, 0], [1, 0, 0], [0, -1, 0], [0, 1, 0]];
/** Pipe size where neither product states one. */
export const PLAIN_DN = 25;

const productOf = (d: Design, id: string) => d.free?.find((x) => x.id === id)?.product ?? d.overrides[id]?.product;
export function envelope(geo: Geometry, id: string): Box | null {
  let out: Box | null = null;
  for (const b of [...geo.bodies, ...geo.free]) if (b.comp === id && !b.detail) { const [p, q] = hullOf(b.shape); out = out ? [out[0].map((v, k) => Math.min(v, p[k]!)) as Vec3, out[1].map((v, k) => Math.max(v, q[k]!)) as Vec3] : [p, q]; }
  return out;
}

/** Middles of the sides of a body, as a box. At a free angle they lie closer to the middle than the corners. */
function sidesOf(d: Design, geo: Geometry, id: string): Box | null {
  const body = envelope(geo, id);
  const x = d.free?.find((q) => q.id === id);
  if (!body || !x?.angle) return body;
  const [l, w] = [(x.box.max[0] - x.box.min[0]) / 2000, (x.box.max[1] - x.box.min[1]) / 2000];
  const [c, s] = cosSin(quarters(x)).map(Math.abs) as [number, number];
  const [dx, dy] = [Math.min(l / c, w / s), Math.min(l / s, w / c)];
  return [[x.x - dx, x.y - dy, body[0][2]], [x.x + dx, x.y + dy, body[1][2]]];
}

/** Connections of a component in the room. */
export function jointsOf(d: Design, net: Network, geo: Geometry, id: string): Joint[] {
  const free = d.free?.find((x) => x.id === id);
  const shape = productOf(d, id)?.shape;
  const c = net.components.get(id);
  const body = envelope(geo, id);
  if (shape?.ports.length && (free ? free.basis !== 'dimensions' : id === 'gen' && shape.box)) {
    const box = free ? free.box : shape.box!;
    const turns = free ? quarters(free) : d.building?.outdoor?.turns ?? geo.spots.get(id)?.turns ?? 0;
    const base: Vec3 | null = free ? [free.x, free.y, free.z] : body && [(body[0][0] + body[1][0]) / 2, (body[0][1] + body[1][1]) / 2, body[0][2]];
    if (base) return placeJoints(shape.ports, box, base, turns).map((j, i) => ({ ...j, port: `p${i}`, no: i + 1, flow: shape.ports[i]!.flow, basis: 'catalogue' as const }));
  }
  if (c && !c.kind.startsWith('header')) {
    const own = (['in', 'out'] as const).flatMap((k): Joint[] => { const at = geo.ports.get(`${id}|${k}`); return at ? [{ port: `n:${k}`, at, dir: [0, 0, 1], flow: k, basis: 'plant' }] : []; });
    if (own.length) return own;
  }
  return [];
}
/** Point on the envelope of a component that has no connection data. */
function onFace(body: Box, face: number, up: number): Joint {
  const n = FACES[face]!;
  const at = body[0].map((v, k) => (k === 2 ? v + (body[1][2] - v) * up : n[k] ? (n[k]! < 0 ? v : body[1][k]!) : (v + body[1][k]!) / 2)) as Vec3;
  return { port: `f${face}:${up}`, at, dir: n, flow: '', basis: 'assumed' };
}
/** Branch on a pipe at a share of its length. `side` is the direction it leaves in; without one it goes up. */
const SIDES: Vec3[] = [...FACES, [0, 0, -1], [0, 0, 1]];
function onLine(pts: Vec3[], f: number, side?: number): Joint | null {
  const total = pts.slice(1).reduce((a, p, i) => a + far(p, pts[i]!), 0);
  let rest = Math.max(0, Math.min(1, f)) * total;
  for (let i = 1; i < pts.length; i++) {
    const l = far(pts[i]!, pts[i - 1]!);
    if (rest <= l + 1e-9 && l > 1e-6) {
      const u = pts[i]!.map((v, k) => (v - pts[i - 1]![k]!) / l) as Vec3;
      const dir = side === undefined ? undefined : SIDES[side];
      const across = dir && Math.abs(dir[0] * u[0] + dir[1] * u[1] + dir[2] * u[2]) < 0.5;
      return { port: `t:${f}${across ? `:${side}` : ''}`, at: add(pts[i - 1]!, u, rest), dir: across ? dir : Math.abs(u[2]) > 0.5 ? [0, 1, 0] : [0, 0, 1], flow: '', basis: 'plant' };
    }
    rest -= l;
  }
  return null;
}
/** Axis of a pipe or header that can take a branch. */
const lineOf = (geo: Geometry, id: string): Vec3[] | null => { const r = geo.routes.get(id); if (r && r.length > 1) return r; const b = geo.bodies.find((x) => x.comp === id && x.shape.type === 'cyl' && !x.detail)?.shape; return b?.type === 'cyl' ? [b.a, b.b] : null; };

function jointAt(d: Design, net: Network, geo: Geometry, e: LinkEnd): Joint | null {
  if (e.port.startsWith('t:')) { const l = lineOf(geo, e.id); const [f, side] = e.port.slice(2).split(':').map(Number); return l && onLine(l, f!, side); }
  if (e.port.startsWith('f')) { const b = sidesOf(d, geo, e.id); const [face, up] = e.port.slice(1).split(':').map(Number) as [number, number]; return b && FACES[face] && up >= 0 && up <= 1 ? onFace(b, face, up) : null; }
  const all = jointsOf(d, net, geo, e.id);
  const same = all.find((j) => j.port === e.port);
  if (same) return same;
  // Another product may have other connections: the pipe then takes a free one, or the side of the envelope, and stays.
  const taken = new Set((d.links ?? []).flatMap((l) => [l.a, l.b]).filter((x) => x !== e && x.id === e.id).map((x) => x.port));
  const free = all.filter((j) => !taken.has(j.port));
  const next = free.find((j) => j.flow === e.port.slice(2)) ?? free[0] ?? all[0];
  const body = sidesOf(d, geo, e.id);
  return next ? { ...next, basis: 'assumed' } : body && onFace(body, 1, 0.5);
}

const dnOf = (d: Design, net: Network, sizes: Sizes, id: string): number | null => productOf(d, id)?.props.dn?.value ?? (net.components.get(id)?.kind.startsWith('header') ? null : sizes.comps.get(id) ?? sizes.pipes.get(id)?.size.dn ?? null);

/** End of the straight piece in front of a connection. It has to leave the envelope of its own component. */
function stub(j: Joint, box: Box | null, r: number, more = 0): Vec3 {
  const k = [0, 1, 2].reduce((m, i) => (Math.abs(j.dir[i]!) > Math.abs(j.dir[m]!) ? i : m), 0);
  const s = Math.sign(j.dir[k]!) || 1;
  const out = [...j.at] as Vec3;
  const edge = box ? (s > 0 ? box[1][k]! : box[0][k]!) : out[k]!;
  out[k] = (s > 0 ? Math.max(out[k]!, edge) : Math.min(out[k]!, edge)) + s * (Math.max(0.1, 3 * r) + more);
  return out;
}
const around = (a: Vec3, b: Vec3, r: number): Box => [a.map((v, k) => Math.min(v, b[k]!) - r) as Vec3, a.map((v, k) => Math.max(v, b[k]!) + r) as Vec3];

/** Axis-parallel way between two connections that keeps clear of bodies and pipes as far as it can. */
export function way(a: Joint, b: Joint, boxes: Box[], own: [Box | null, Box | null], r: number, room: Box | null): { pts: Vec3[]; cost: number } {
  const all = [...boxes, ...own.filter((x) => x !== null)];
  const near = r + 0.02;
  let least = Infinity;
  const cost = (pts: Vec3[], ends: boolean): number => {
    let sum = 0;
    for (let i = 1; i < pts.length && sum < least; i++) {
      const [u, v] = [pts[i - 1]!, pts[i]!];
      const l = far(u, v);
      // The first and last piece start inside their own envelope.
      const walls = ends ? boxes : all;
      sum += l + 0.25;
      if (room) for (let k = 0; k < 3; k++) if (Math.min(u[k]!, v[k]!) < room[0][k]! + r || Math.max(u[k]!, v[k]!) > room[1][k]! - r) sum += 40;
      for (const [lo, hi] of walls) {
        let deep = Infinity;
        for (let k = 0; k < 3; k++) deep = Math.min(deep, Math.min(Math.max(u[k]!, v[k]!) + near, hi[k]!) - Math.max(Math.min(u[k]!, v[k]!) - near, lo[k]!));
        if (deep > 1e-6) sum += 8 + deep;
      }
    }
    return sum;
  };
  const turn = (from: Vec3, to: Vec3, order: number[]) => { const out: Vec3[] = [from]; let at = from; for (const k of order) { at = [...at] as Vec3; at[k] = to[k]!; out.push(at); } return out; };
  let best: Vec3[] = [];
  const take = (mid: Vec3[]) => { const pts = clean([a.at, ...mid, b.at]); let c = cost(clean(mid), false); if (c < least) c += cost([a.at, mid[0]!], true) + cost([mid[mid.length - 1]!, b.at], true) + pts.length * 0.01; if (c < least) { least = c; best = pts; } };
  // A longer first piece lets two pipes at one product pass each other.
  for (const [s, e] of [[0, 0], [1, 0], [0, 1], [1, 1]] as const) {
    const [p, q] = [stub(a, own[0], r, s * (0.1 + 4 * r)), stub(b, own[1], r, e * (0.1 + 4 * r))];
    for (const o of [[0, 1, 2], [0, 2, 1], [1, 0, 2], [1, 2, 0], [2, 0, 1], [2, 1, 0]]) take(turn(p, q, o));
    for (let k = 0; k < 3; k++) {
      const [i, j] = [0, 1, 2].filter((x) => x !== k) as [number, number];
      const levels = new Set<number>([(p[k]! + q[k]!) / 2]);
      for (const s of [0.2, 0.45, 0.8, 1.3]) { levels.add(Math.max(p[k]!, q[k]!) + s); levels.add(Math.min(p[k]!, q[k]!) - s); }
      if (room) { levels.add(room[1][k]! - 0.15 - r); levels.add(room[0][k]! + 0.15 + r); }
      for (const [lo, hi] of own.filter((x) => x !== null)) { levels.add(hi[k]! + 0.1 + near); levels.add(lo[k]! - 0.1 - near); }
      for (const v of levels) for (const o of [[i, j], [j, i]]) { const via = [...p] as Vec3; via[k] = v; const end = [...q] as Vec3; end[k] = v; take([p, ...turn(via, end, o), q]); }
    }
  }
  return { pts: best, cost: least };
}

const cache = new WeakMap<Geometry, { links: Design['links']; out: Routed[] }>();
export function linksOf(d: Design, net: Network, geo: Geometry, sizes: Sizes): Routed[] {
  const reliefs = [...net.components.values()].filter((c) => c.kind === 'relief' && c.circuit);
  if (!d.links?.length && !reliefs.length) return [];
  let hit = cache.get(geo);
  if (!hit || hit.links !== d.links) {
    const own = d.links ?? [];
    // Each bypass goes round the pipes that are already there.
    const all = reliefs.reduce<Link[]>((list, c) => { const x = own.some((l) => l.a.id === c.id || l.b.id === c.id) ? null : bypassOf(d, list, net, geo, sizes, c); return x ? [...list, x] : list; }, own);
    cache.set(geo, (hit = { links: d.links, out: layLinks(d, all, net, geo, sizes) }));
  }
  return hit.out;
}

const BYPASS = '|byp';
/** The relief valve of a bypass pipe, or null for any other id. */
export const reliefOfBypass = (id: string): string | null => (id.endsWith(BYPASS) ? id.slice(0, -BYPASS.length) : null);

/** Pipe from a differential pressure relief valve to the other side of its circuit. It follows from the valve and is not stored. */
function bypassOf(d: Design, laid: Link[], net: Network, geo: Geometry, sizes: Sizes, valve: Component): Link | null {
  const box = sidesOf(d, geo, valve.id);
  if (!box) return null;
  const pipes = [...net.pipes.values()].filter((p) => p.circuit === valve.circuit && p.side !== valve.side && p.role !== 'bypass' && p.role !== 'consumer' && geo.routes.has(p.id)).map((p) => p.id);
  const c = box[0].map((v, k) => (v + box[1][k]!) / 2) as Vec3;
  const spots = branchSpots(geo, pipes, c, 3);
  const { boxes, room } = hurdles(d, geo, sizes);
  for (const x of layLinks(d, laid, net, geo, sizes)) boxes.set(x.link.id, x.pts.slice(1).map((p, k) => around(x.pts[k]!, p, x.od / 2000)));
  const r = sizeByDn(d.rules.material, dnOf(d, net, sizes, valve.id) ?? PLAIN_DN).od / 2000;
  let best: { cost: number; a: Joint; b: Joint & { on: string } } | null = null;
  // Only connections that face each other are tried, and only things near by can be in the way.
  const facing = (j: Joint, p: Vec3) => j.dir.reduce((m, v, k) => m + v * (p[k]! - j.at[k]!), 0) > 0;
  for (const a of FACES.map((_, face) => onFace(box, face, 0.5))) for (const b of spots) {
    if (!facing(a, b.at) || (b.dir[2] === 0 && !facing(b, c))) continue;
    const [lo, hi] = around(a.at, b.at, 1.5);
    const others = [...boxes].filter(([id]) => id !== valve.id && id !== b.on).flatMap(([, l]) => l).filter(([p, q]) => p.every((v, k) => v < hi[k]! && q[k]! > lo[k]!));
    const { cost } = way(a, b, others, [envelope(geo, valve.id), null], r, room);
    if (!best || cost < best.cost) best = { cost, a, b };
  }
  return best && { id: valve.id + BYPASS, name: '', a: { id: valve.id, port: best.a.port }, b: { id: best.b.on, port: best.b.port }, dn: null, sys: systemId(d, { circuit: valve.circuit, side: 'r' }) };
}

/** Points of the pipes with room for a branch, away from their ends and from fittings, in every direction; the nearest to `c` first. */
function branchSpots(geo: Geometry, pipes: string[], c: Vec3, count: number): (Joint & { on: string })[] {
  const free = (at: Vec3, own: string) => Math.min(...geo.bodies.filter((x) => x.comp !== own).map((x) => { const [lo, hi] = hullOf(x.shape); return Math.hypot(...at.map((v, k) => Math.max(lo[k]! - v, 0, v - hi[k]!))); }));
  const spots = pipes.flatMap((own) => { const l = lineOf(geo, own); return l ? [...Array(9)].map((_, k) => (k + 1) / 10).flatMap((f) => { const j = onLine(l, f); return j ? [{ own, l, f, at: j.at, room: free(j.at, own) }] : []; }) : []; });
  const wide = spots.filter((x) => x.room > 0.08);
  return (wide.length ? wide : spots.sort((p, q) => q.room - p.room).slice(0, 1)).sort((p, q) => far(p.at, c) - far(q.at, c)).slice(0, count)
    .flatMap(({ own, l, f }) => SIDES.flatMap((_, side) => { const j = onLine(l, f, side); return j?.port.endsWith(`:${side}`) ? [{ ...j, on: own }] : []; }));
}
/** Everything a pipe has to pass, by component or pipe, and the space it may use. */
export function hurdles(d: Design, geo: Geometry, sizes: Sizes): { boxes: Map<string, Box[]>; put: (id: string, b: Box) => void; room: Box } {
  const boxes = new Map<string, Box[]>();
  const put = (id: string, b: Box) => { const l = boxes.get(id); if (l) l.push(b); else boxes.set(id, [b]); };
  for (const b of [...geo.bodies, ...geo.free]) put(b.comp, hullOf(b.shape));
  for (const [id, r] of geo.routes) { const o = (sizes.pipes.get(id)?.size.od ?? 30) / 2000; for (let i = 1; i < r.length; i++) put(id, [r[i]!.map((v, k) => Math.min(v, r[i - 1]![k]!) - o) as Vec3, r[i]!.map((v, k) => Math.max(v, r[i - 1]![k]!) + o) as Vec3]); }
  const b = d.building;
  const f = b && frameOf(b);
  const room: Box = b && f ? [[-f.ox, -f.oy, Math.min(...f.levels)], [b.length - f.ox, b.width - f.oy, Math.max(...b.storeys.map((s, i) => f.levels[i]! + s.height))]] : [[0, 0, 0], [d.room.length, d.room.width, d.room.height]];
  return { boxes, put, room };
}
function layLinks(d: Design, links: Link[], net: Network, geo: Geometry, sizes: Sizes): Routed[] {
  const { boxes, put, room } = hurdles(d, geo, sizes);
  const out: Routed[] = [];
  const solid = (e: LinkEnd) => (e.port.startsWith('t:') ? null : envelope(geo, e.id));
  const known = links.flatMap((l) => {
    const link = isSystem(l.sys) ? l : { ...l, sys: 'WEV' };
    const [a, c] = [jointAt(d, net, geo, link.a), jointAt(d, net, geo, link.b)];
    return a && c ? [{ link, a, c, own: [solid(link.a), solid(link.b)] as [Box | null, Box | null] }] : [];
  });
  // The space in front of every connection stays free for its own pipe.
  for (const x of known) for (const [j, box] of [[x.a, x.own[0]], [x.c, x.own[1]]] as const) put(x.link.id, around(j.at, stub(j, box, 0.02), 0.02));
  for (const { link, a, c, own } of known) {
    // The pipe a branch sits on says nothing about the size of the branch.
    const stated = [link.a, link.b].filter((e) => !e.port.startsWith('t:')).map((e) => dnOf(d, net, sizes, e.id)).filter((x) => x !== null);
    const { dn, od } = sizeByDn(d.rules.material, link.dn ?? (stated.length ? Math.min(...stated) : PLAIN_DN));
    const r = od / 2000;
    const others = [...boxes].filter(([id]) => id !== link.a.id && id !== link.b.id && id !== link.id).flatMap(([, l]) => l);
    const { pts } = way(a, c, others, own, r, room);
    out.push({ link, pts, dn, od, length: pts.slice(1).reduce((s, p, i) => s + far(p, pts[i]!), 0), elbows: Math.max(0, pts.length - 2), guessed: link.dn === null && !stated.length, assumed: a.basis === 'assumed' || c.basis === 'assumed', joints: [a, c] });
    // The next pipe goes around this one.
    for (let i = 1; i < pts.length; i++) put(link.id, around(pts[i - 1]!, pts[i]!, r));
  }
  return out;
}

/** The ends of a pipe in the plant with what is joined to them: a branch starts right beside it. */
const beside = (net: Network, ids: string[]): string[] => [...new Set([...ids, ...[...net.pipes.values()].flatMap((p) => (ids.some((id) => id === p.id || id === p.from.c || id === p.to.c) ? [p.id, p.from.c, p.to.c] : []))])];

export function linkExtras(d: Design, net: Network, geo: Geometry, sizes: Sizes): Extra[] {
  const b = d.building;
  const f = b && frameOf(b);
  const storey = (z: number) => { let n = 0; f?.levels.forEach((v, i) => { if (z >= v - (i ? b!.storeys[i]!.buildUp : 0) - 0.02) n = i; }); return n; };
  return linksOf(d, net, geo, sizes).flatMap(({ link, pts, dn, od, length, elbows, guessed, assumed }): Extra[] => {
    const base = { id: link.id, trade: 'link' as const, name: (reliefOfBypass(link.id) ? ['Rohr vom Überströmventil', 'Pipe from the relief valve'] : [link.name, link.name]) as [string, string], storey: storey(Math.min(...pts.map((p) => p[2]))), shapes: [], clash: 'pipe' as const };
    const ground = f ? pts.map((p): [number, number] => [p[0] + f.ox, p[1] + f.oy]) : [];
    return [{
      ...base, key: link.id, line: { pts, r: od / 2000, insulated: d.rules.insulationMm / 1000, sys: link.sys }, near: reliefOfBypass(link.id) ? beside(net, [link.a.id, link.b.id]) : [link.a.id, link.b.id], ifc: ['IFCPIPESEGMENT', '.RIGIDSEGMENT.'],
      ...(f && { marks: [{ t: 'poly', pts: ground, sys: link.sys, width: od / 1000 }] }),
      list: { name: ['Rohr, Verbindung', 'Pipe, connection'], dn, spec: PIPE_STANDARD[d.rules.material], qty: length, unit: 'm' },
      props: [['From', link.a.id], ['To', link.b.id], ['System', link.sys], ['DN', dn], ['SizeBasis', link.dn !== null ? 'entered' : guessed ? 'assumed' : 'connection of the product'], ['ConnectionPoints', assumed ? 'assumed' : 'product or plant data'], ['Length_m', Math.round(length * 1000) / 1000], ['Hydraulics', reliefOfBypass(link.id) ? 'closed at the design point' : 'not calculated']],
    }, ...(elbows ? [{ ...base, key: `${link.id}|elbows`, clash: 'none' as const, ifc: ['', ''] as const, list: { name: ['Bogen 90°, Verbindung', 'Elbow 90°, connection'] as [string, string], dn, spec: '', qty: elbows, unit: 'pcs' as const } }] : [])];
  });
}

/** In-line parts have two opposite connections and take one pipe on each side. */
const inline = (d: Design, id: string) => { const s = productOf(d, id)?.shape; return !!s?.axis && s.ports.length <= 3; };

export type LinkRefusal = 'few' | 'circuit' | 'none';
/** Connects the components in the order in which they were selected. */
export function connect(d: Design, net: Network, geo: Geometry, sizes: Sizes, ids: string[], name: (n: number) => string): { design: Design; ids: string[]; assumed: boolean } | { why: LinkRefusal } {
  const list = ids.filter((id) => envelope(geo, id) || geo.routes.has(id));
  if (list.length < 2) return { why: 'few' };
  const next = cloneDesign(d);
  const links = (next.links ??= []);
  const made: string[] = [];
  let assumed = false;
  let inside = 0;
  const used = (id: string, port: string) => port.startsWith('p') && links.some((l) => (l.a.id === id && l.a.port === port) || (l.b.id === id && l.b.port === port));
  for (let i = 1; i < list.length; i++) {
    let [a, b] = [list[i - 1]!, list[i]!];
    const plant = (id: string) => net.components.has(id) || net.pipes.has(id);
    // The circuit already joins two parts of the plant.
    if (plant(a) && plant(b)) { inside++; continue; }
    // Supply runs from the generator, or from the plant, to the other part.
    if (b === 'gen' || (plant(b) && !plant(a))) [a, b] = [b, a];
    const line = (id: string) => (geo.routes.has(id) || net.components.get(id)?.kind.startsWith('header') ? lineOf(geo, id) : null);
    const [la, lb] = [line(a), line(b)];
    const [ba, bb] = [envelope(geo, a), envelope(geo, b)];
    const middle = (id: string, box: Box | null): Vec3 => (box ? box[0].map((v, k) => (v + box[1][k]!) / 2) as Vec3 : lineOf(geo, id)![0]!);
    const one = inline(d, a) || inline(d, b) || !!la || !!lb;
    // A connection of the plant already has its pipe, so the new one branches off that pipe, or further along the same line.
    const branches = (id: string, back: boolean): string[] => {
      if (line(id)) return [id];
      if (!net.components.has(id)) return [];
      const pipes = [...net.pipes.values()];
      const out: string[] = [];
      // Follow the line through valves and pumps up to the next separator, header or generator.
      for (let at = id; ;) {
        const next = pipes.filter((p) => (back ? p.to : p.from).c === at);
        if (next.length !== 1 || out.includes(next[0]!.id)) break;
        out.push(next[0]!.id);
        at = (back ? next[0]!.from : next[0]!.to).c;
        if (pipes.filter((p) => p.from.c === at || p.to.c === at).length !== 2 || at === 'gen') break;
      }
      return out.filter((p) => geo.routes.has(p));
    };
    const parts = [a, b].map((id) => new Set([id, ...branches(id, false), ...branches(id, true)])) as [Set<string>, Set<string>];
    const already = links.filter((l) => (parts[0].has(l.a.id) && parts[1].has(l.b.id)) || (parts[0].has(l.b.id) && parts[1].has(l.a.id))).length;
    for (let n = already; n < (one ? 1 : 2); n++) {
      const back = n === 1;
      const flowOf = (id: string): Flow => { const p = net.pipes.get(id); const k = net.components.get(id)?.kind; return p ? (p.side === 's' ? 'out' : 'in') : k === 'headerS' ? 'out' : k === 'headerR' ? 'in' : ''; };
      const from = back || (one && flowOf(la ? a : b) === 'in' && !!la) ? b : a;
      const to = from === a ? b : a;
      const options = (id: string, box: Box | null, other: string, want: Flow): (Joint & { on?: string })[] => {
        const c = middle(other, other === a ? ba : bb);
        const pipes = branches(id, want === 'in');
        if (pipes.length) return branchSpots(geo, pipes, c, 4);
        const all = jointsOf(d, net, geo, id).filter((j) => !used(id, j.port) && (j.flow === '' || j.flow === want));
        if (all.length || !box) return all;
        const m = middle(id, box);
        const face = Math.abs(c[0] - m[0]) > Math.abs(c[1] - m[1]) ? (c[0] < m[0] ? 0 : 1) : c[1] < m[1] ? 2 : 3;
        return [onFace(sidesOf(d, geo, id)!, face, one ? 0.5 : back ? 0.25 : 0.75)];
      };
      const [A, B] = [options(from, from === a ? ba : bb, to, 'out'), options(to, to === a ? ba : bb, from, 'in')];
      let best: { c: number; p: Joint & { on?: string }; q: Joint & { on?: string } } | null = null;
      const branch = [...A, ...B].some((j) => j.on);
      const { boxes, room } = hurdles(next, geo, sizes);
      if (branch) for (const x of layLinks(next, links, net, geo, sizes)) boxes.set(x.link.id, x.pts.slice(1).map((p, k) => around(x.pts[k]!, p, x.od / 2000)));
      // For a branch several places and directions are tried; the one with the clearest way wins.
      const trial = (p: Joint & { on?: string }, q: Joint & { on?: string }) => {
        const mine = [p.on ?? from, q.on ?? to];
        return way(p, q, [...boxes].filter(([id]) => !mine.includes(id)).flatMap(([, l]) => l), [p.on ? null : from === a ? ba : bb, q.on ? null : to === a ? ba : bb], sizeByDn(d.rules.material, PLAIN_DN).od / 2000, room).cost;
      };
      // Stated flow directions come first, then the shorter way; without any, supply takes the upper connections.
      for (const p of A) for (const q of B) { const c = far(p.at, q.at) + (p.flow ? 0 : 2) + (q.flow ? 0 : 2) + (back ? 0.3 : -0.3) * (p.at[2] + q.at[2]) + (branch ? trial(p, q) : 0); if (!best || c < best.c) best = { c, p, q }; }
      if (!best) continue;
      const circuit = [a, b].map((id) => net.components.get(id) ?? net.pipes.get(id)).find((x) => x)?.circuit ?? null;
      const store = [a, b].some((id) => productOf(d, id)?.part === 20);
      const side = back || (one && (flowOf(a) === 'in' || flowOf(b) === 'in')) ? 'r' : 's';
      const sys = store && circuit === null ? (side === 's' ? 'TLV' : 'TLR') : systemId(d, { circuit, side });
      const link: Link = { id: uid('ln'), name: name(links.length + 1), a: { id: best.p.on ?? from, port: best.p.port }, b: { id: best.q.on ?? to, port: best.q.port }, dn: null, sys };
      links.push(link); made.push(link.id);
      assumed ||= best.p.basis === 'assumed' || best.q.basis === 'assumed';
    }
  }
  return made.length ? { design: next, ids: made, assumed } : { why: inside ? 'circuit' : 'none' };
}

export const editLink = (d: Design, id: string, patch: Partial<Link>): Design => ({ ...d, links: d.links?.map((l) => (l.id === id ? { ...l, ...patch } : l)) });
export function removeLinks(d: Design, ids: string[]): Design | null {
  if (!d.links?.some((l) => ids.includes(l.id))) return null;
  const links = d.links.filter((l) => !ids.includes(l.id));
  const { links: _, ...rest } = d;
  return links.length ? { ...d, links } : rest;
}
