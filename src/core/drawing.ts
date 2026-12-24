import { addRoom, editBuilding, emptyHouse } from './building';
import type { Building, Design, Drawing, DrawingLayer, Project, RoomUse, Underlay } from './model';
import { uid } from './template';

/** Imported drawings under the floor plan. Drawings count y upwards, plans downwards. */
export type P2 = [number, number];
export const UNITS = [['mm', 0.001], ['cm', 0.01], ['dm', 0.1], ['m', 1], ['inch', 0.0254], ['foot', 0.3048]] as const;

/** Matrix from the drawing to the plan, as SVG writes it. */
export function matrixOf(u: Pick<Underlay, 'unit' | 'scale' | 'base' | 'at' | 'turn'>): [number, number, number, number, number, number] {
  const k = u.unit * u.scale;
  const [c, s] = [Math.cos((u.turn * Math.PI) / 180) * k, Math.sin((u.turn * Math.PI) / 180) * k];
  // x to the right, y of the drawing against y of the plan
  const [a, b, d, e] = [c, -s, -s, -c];
  return [a, b, d, e, u.at[0] - a * u.base[0] - d * u.base[1], u.at[1] - b * u.base[0] - e * u.base[1]];
}
export const toPlan = (m: readonly number[], x: number, y: number): P2 => [m[0]! * x + m[2]! * y + m[4]!, m[1]! * x + m[3]! * y + m[5]!];
export function toDrawing(m: readonly number[], x: number, y: number): P2 {
  const det = m[0]! * m[3]! - m[1]! * m[2]!;
  const [p, q] = [x - m[4]!, y - m[5]!];
  return [(m[3]! * p - m[2]! * q) / det, (m[0]! * q - m[1]! * p) / det];
}

export const drawingOf = (p: Pick<Project, 'drawings'>, u: Underlay): Drawing | undefined => p.drawings?.find((d) => d.id === u.drawing);
export const shownLayers = (d: Drawing, u: Underlay): DrawingLayer[] => d.layers.filter((l) => !u.hidden.includes(l.name));

/** A floor plan is between 4 and 400 m large. Many files name a unit that was never used, so the size decides. */
export function guessUnit(size: number, said: number | null): { unit: number; sure: boolean } {
  const fits = (u: number) => size * u >= 4 && size * u <= 400;
  if (said && fits(said)) return { unit: said, sure: true };
  // In Germany m, cm and mm are all common. Inches without the file saying so are the last resort.
  const best = [0.001, 0.01, 1].filter(fits).sort((a, b) => Math.abs(Math.log(size * a / 25)) - Math.abs(Math.log(size * b / 25)))[0] ?? (fits(0.0254) ? 0.0254 : undefined);
  return best ? { unit: best, sure: false } : { unit: said ?? 0.001, sure: false };
}

/** Lays a drawing so that the corner of its outer walls meets the corner of the house. */
export function underlayFor(d: Drawing, b: Building, storey: string): Underlay {
  const o = d.walls ?? d.box;
  const u: Underlay = {
    id: uid('ul'), drawing: d.id, storey, unit: d.unit, scale: 1, base: [o[0], o[3]], at: [-b.outerWall, -b.outerWall], turn: Math.abs(d.slant) < 0.05 ? 0 : -d.slant,
    hidden: d.layers.filter((l) => l.off).map((l) => l.name), opacity: 0.6,
  };
  return u.turn ? { ...u, ...fitted(d, u, u.at) } : u;
}
/** Places several drawings. The storeys of one IFC file share their zero point, so they are moved and turned together. */
export function placeAll(list: { drawing: Drawing; storey: string }[], b: Building): Underlay[] {
  const wide = (d: Drawing) => { const o = d.walls ?? d.box; return (o[2] - o[0]) * (o[3] - o[1]); };
  const lead = list.filter((x) => x.drawing.kind === 'ifc').sort((x, y) => Number(!!y.drawing.walls) - Number(!!x.drawing.walls) || wide(y.drawing) - wide(x.drawing))[0];
  const first = lead && underlayFor(lead.drawing, b, lead.storey);
  return list.map(({ drawing, storey }) => ({ ...underlayFor(drawing, b, storey), ...(first && drawing.kind === 'ifc' && { base: first.base, at: first.at, turn: first.turn }) }));
}
/** Other storeys of the same IFC file: position, scale and rotation count for all of them. */
export const sisters = (p: Pick<Project, 'drawings'>, d: Design, u: Underlay): string[] => {
  const own = drawingOf(p, u);
  if (own?.kind !== 'ifc') return [u.id];
  return d.underlays!.filter((x) => { const q = drawingOf(p, x); return q?.kind === 'ifc' && q.file === own.file && q.origin.join() === own.origin.join(); }).map((x) => x.id);
};
const POSITION = ['unit', 'scale', 'base', 'at', 'turn', 'opacity', 'colours', 'loose', 'in3d'] as const;
/** Changes a drawing. What belongs to the file as a whole also changes on its other storeys. */
export function adjust(p: Pick<Project, 'drawings'>, d: Design, id: string, patch: Partial<Underlay>): Design {
  const all = sisters(p, d, d.underlays!.find((u) => u.id === id)!);
  const common = Object.fromEntries(Object.entries(patch).filter(([k]) => (POSITION as readonly string[]).includes(k)));
  return { ...d, underlays: d.underlays!.map((u) => (u.id === id ? { ...u, ...patch } : all.includes(u.id) ? { ...u, ...common } : u)) };
}

/** Outline of the walls in the plan. */
export function outline(d: Drawing, u: Underlay): { min: P2; max: P2 } {
  const m = matrixOf(u);
  const walls = d.walls && shownLayers(d, u).filter(isWall);
  const pts: P2[] = [];
  // A turned drawing needs its points; its box alone would become too large.
  if (walls?.length && u.turn % 90) for (const l of walls) for (const q of l.lines) for (let i = 0; i < q.length; i += 2) pts.push(toPlan(m, q[i]!, q[i + 1]!));
  else { const o = d.walls ?? d.box; pts.push(toPlan(m, o[0], o[1]), toPlan(m, o[2], o[1]), toPlan(m, o[2], o[3]), toPlan(m, o[0], o[3])); }
  const min: P2 = [Infinity, Infinity], max: P2 = [-Infinity, -Infinity];
  for (const p of pts) for (const k of [0, 1] as const) { if (p[k] < min[k]) min[k] = p[k]; if (p[k] > max[k]) max[k] = p[k]; }
  return { min, max };
}
/** Turns the picked line level or upright, whichever is nearer. */
export function levelled(u: Underlay, a: P2, b: P2): Partial<Underlay> | null {
  if (Math.hypot(b[0] - a[0], b[1] - a[1]) < 0.01) return null;
  const now = (Math.atan2(a[1] - b[1], b[0] - a[0]) * 180) / Math.PI;
  return turned(u, Math.round(now / 90) * 90 - now, a);
}
/** Moves the drawing until the corner of its outline lies at `at`. */
export function fitted(d: Drawing, u: Underlay, at: P2): Pick<Underlay, 'at'> {
  const o = outline(d, u);
  return { at: [round(u.at[0] + at[0] - o.min[0]), round(u.at[1] + at[1] - o.min[1])] };
}
const round = (v: number) => Math.round(v * 1e4) / 1e4;

export const isWall = (l: Pick<DrawingLayer, 'name'>): boolean => /wand|w[aä]nde|mauer|wall|\bmur|außenw|aussenw/i.test(l.name) && !/verkleid|belag|text|bema|dim|schraff|hatch|curtain/i.test(l.name);

export function removeUnderlay(d: Design, id: string): Design {
  const { underlays, ...rest } = d;
  const left = underlays!.filter((u) => u.id !== id);
  return left.length ? { ...rest, underlays: left } : rest;
}
/** Turns the drawing around a point of the plan. */
export function turned(u: Underlay, by: number, about: P2): Partial<Underlay> {
  const m = matrixOf(u);
  return { base: toDrawing(m, ...about), at: about, turn: ((((u.turn + by) % 360) + 540) % 360) - 180 };
}
/** Makes the length between two points of the plan the true one. The first point stays in its place. */
export function measured(u: Underlay, a: P2, b: P2, metres: number): Partial<Underlay> | null {
  const now = Math.hypot(b[0] - a[0], b[1] - a[1]);
  if (!(now > 1e-6) || !(metres > 0)) return null;
  return { base: toDrawing(matrixOf(u), ...a), at: a, scale: (u.scale * metres) / now };
}
export const moved = (u: Underlay, a: P2, b: P2): Partial<Underlay> => ({ at: [round(u.at[0] + b[0] - a[0]), round(u.at[1] + b[1] - a[1])] });

/** Straight wall lines along the axes of the plan: they hold the pointer while a room is drawn. `at` is x for upright lines and y for level ones. */
export interface Edge { at: number; from: number; to: number }
/** Everything that holds the pointer: edges along x and y, and the end points of all lines. */
export interface Grid { edges: [upright: Edge[], level: Edge[]]; ends: P2[] }
export function gridOf(list: { drawing: Drawing; underlay: Underlay }[]): Grid {
  const g: Grid = { edges: [[], []], ends: [] };
  for (const { drawing, underlay } of list) {
    const m = matrixOf(underlay);
    for (const l of shownLayers(drawing, underlay)) for (const q of l.lines) {
      let a = toPlan(m, q[0]!, q[1]!);
      g.ends.push(a);
      for (let i = 2; i < q.length; i += 2) {
        const b = toPlan(m, q[i]!, q[i + 1]!);
        const [dx, dy] = [Math.abs(a[0] - b[0]), Math.abs(a[1] - b[1])];
        if (dx < 0.002 && dy >= 0.2) g.edges[0].push({ at: (a[0] + b[0]) / 2, from: Math.min(a[1], b[1]), to: Math.max(a[1], b[1]) });
        else if (dy < 0.002 && dx >= 0.2) g.edges[1].push({ at: (a[1] + b[1]) / 2, from: Math.min(a[0], b[0]), to: Math.max(a[0], b[0]) });
        g.ends.push(b);
        a = b;
      }
    }
  }
  return g;
}
/** Nearest edge for one coordinate of a point, within `reach` metres. */
export function nearEdge(g: Grid, p: P2, k: 0 | 1, reach: number): number | null {
  let best: number | null = null;
  let d = reach;
  for (const e of g.edges[k]) { const q = Math.abs(e.at - p[k]); if (q < d && p[1 - k]! > e.from - 1 && p[1 - k]! < e.to + 1) { d = q; best = e.at; } }
  return best;
}
/** Nearest end point, else the crossing of the nearest upright and level edge, else the edge. */
export function nearPoint(g: Grid, p: P2, reach: number): P2 | null {
  let best: P2 | null = null;
  let d = reach;
  for (const e of g.ends) { const q = Math.hypot(e[0] - p[0], e[1] - p[1]); if (q < d) { d = q; best = e; } }
  if (best) return best;
  const [x, y] = [nearEdge(g, p, 0, reach), nearEdge(g, p, 1, reach)];
  return x === null && y === null ? null : [x ?? p[0], y ?? p[1]];
}

/** Use of a room from its name in the file. */
export function useFrom(name: string): RoomUse {
  const list: [RegExp, RoomUse][] = [
    [/heiz|technik|hausanschl|\bhar\b|boiler|plant|mechanical|utility/i, 'plant'], [/wasch|hauswirt|laundry|\bhwr\b/i, 'laundry'], [/garage|carport|stellplatz|parking/i, 'garage'],
    [/bad|dusch|\bwc\b|toilet|bath|shower|restroom|sanit/i, 'bath'], [/küche|kueche|kitchen|kochen/i, 'kitchen'], [/ess|dining/i, 'dining'], [/wohn|living|lounge/i, 'living'],
    [/schlaf|kind|gast|bedroom|eltern|child|guest/i, 'bedroom'], [/arbeit|büro|buero|office|study/i, 'study'], [/flur|diele|gang|treppe|windfang|hall|corridor|stair|foyer|entr|lobby/i, 'hall'],
    [/keller|abstell|lager|speis|vorrat|storage|cellar|closet|pantry/i, 'storage'],
  ];
  return list.find(([r]) => r.test(name))?.[1] ?? 'other';
}
const cm = (v: number) => Math.round(v * 100) / 100;

/** Rooms of an IFC file as rooms of the house. Only rectangles fit the model of the house; the others are named, not bent. */
export function roomsFrom(d: Design, drawing: Drawing, u: Underlay): { design: Design; added: number; left: { name: string; why: 'shape' | 'place' }[] } {
  const m = matrixOf(u);
  const left: { name: string; why: 'shape' | 'place' }[] = [];
  let design = d;
  let added = 0;
  for (const s of drawing.spaces ?? []) {
    const pts = Array.from({ length: s.pts.length / 2 }, (_, i) => toPlan(m, s.pts[2 * i]!, s.pts[2 * i + 1]!));
    const [xs, ys] = [pts.map((p) => p[0]), pts.map((p) => p[1])];
    const [x, y] = [Math.min(...xs), Math.min(...ys)];
    const [l, w] = [Math.max(...xs) - x, Math.max(...ys) - y];
    const area = Math.abs(pts.reduce((a, p, i) => { const q = pts[(i + 1) % pts.length]!; return a + p[0] * q[1] - q[0] * p[1]; }, 0)) / 2;
    if (area < 0.985 * l * w) { left.push({ name: s.name, why: 'shape' }); continue; }
    const [x0, y0] = [cm(x), cm(y)];
    const r = addRoom(design, u.storey, { x: x0, y: y0, l: cm(x + l) - x0, w: cm(y + w) - y0 }, useFrom(s.name), s.name);
    if (r) { design = r.design; added++; } else left.push({ name: s.name, why: 'place' });
  }
  return { design, added, left };
}

/** The house takes the size of the drawing: two opposite inner corners of the outer walls. Null if rooms would lie outside. */
export function sizeFrom(d: Design, a: P2, b: P2): Design | null {
  const [x, y] = [Math.min(a[0], b[0]), Math.min(a[1], b[1])];
  const [length, width] = [cm(Math.abs(a[0] - b[0])), cm(Math.abs(a[1] - b[1]))];
  if (length < 2 || width < 2) return null;
  const next = editBuilding(d, { length, width });
  // The corner becomes the zero point of the plan, so all drawings move with it.
  return next && { ...next, underlays: next.underlays?.map((u) => ({ ...u, at: [round(u.at[0] - x), round(u.at[1] - y)] })) };
}

/** A new house with the storeys and the size of the file, still without rooms. */
export function houseFrom(list: Drawing[], lang: 'de' | 'en'): Design {
  const d = emptyHouse(lang);
  const b = d.building!;
  const levels = list.filter((x) => x.level);
  if (levels.length) b.storeys = levels.map((x) => ({ ...b.storeys[1]!, id: uid('st'), name: x.name, height: clearOf(x) }));
  else b.storeys = [b.storeys[1]!];
  const big = [...list].sort((x, y) => size(y)[0] * size(y)[1] - size(x)[0] * size(x)[1])[0];
  if (big?.walls) { const [l, w] = size(big); b.length = cm(l - 2 * b.outerWall); b.width = cm(w - 2 * b.outerWall); }
  return d;
}
/** Length and width of the walls, straightened, m. */
export const size = (d: Drawing): [number, number] => {
  if (Math.abs(d.slant) >= 0.05) { const o = outline(d, { id: '', drawing: d.id, storey: '', unit: d.unit, scale: 1, base: [0, 0], at: [0, 0], turn: -d.slant, hidden: [], opacity: 1 }); return [o.max[0] - o.min[0], o.max[1] - o.min[1]]; }
  const o = d.walls ?? d.box; return [(o[2] - o[0]) * d.unit, (o[3] - o[1]) * d.unit];
};
/** Clear height from the distance of the storeys, less slab and build-up. */
export const clearOf = (d: Drawing): number => cm(Math.min(6, Math.max(2, (d.level?.height ?? 3.02) - 0.42)));

/** Storey of the house for a storey of the file: by name, otherwise by its number above the ground floor. */
/** Storey that a name or file name speaks of, counted from the ground floor. */
export function floorIn(name: string): number | null {
  const n = ` ${name.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ')} `;
  if (/keller|untergesch| [ku]g |cellar|basement/.test(n)) return -1;
  if (/erdgesch| eg |ground|parterre/.test(n)) return 0;
  const up = /(\d) ?(?:og |obergesch)|(\d) ?(?:st|nd|rd|th) (?:floor|storey|story)|(?:og|obergeschoss) ?(\d)/.exec(n);
  if (up) return Number(up[1] ?? up[2] ?? up[3]);
  const word = ['first', 'second', 'third'].findIndex((w) => n.includes(` ${w} floor`));
  return word < 0 ? null : word + 1;
}
export function storeyFor(d: Drawing, all: Drawing[], b: Building): string | null {
  const same = b.storeys.find((s) => s.name.trim().toLowerCase() === d.name.trim().toLowerCase());
  if (same) return same.id;
  if (!d.level) { const n = floorIn(d.name); return n === null ? null : b.storeys[n + Math.max(0, b.storeys.findIndex((s) => floorIn(s.name) === 0))]?.id ?? null; }
  const ground = (names: string[]) => Math.max(0, names.findIndex((n) => /erdgesch|^\s*eg\b|ground|parterre/i.test(n)));
  const inFile = all.filter((x) => x.level);
  const file0 = inFile.some((x) => /erdgesch|^\s*eg\b|ground/i.test(x.name)) ? ground(inFile.map((x) => x.name)) : Math.max(0, inFile.findIndex((x) => x.level!.z > -0.5));
  return b.storeys[inFile.indexOf(d) - file0 + ground(b.storeys.map((s) => s.name))]?.id ?? null;
}

/** Drawings that neither the design nor a revision uses do not go into files. */
export function withoutUnused(p: Project): Project {
  if (!p.drawings) return p;
  const used = new Set([p.design, ...p.revisions.map((r) => r.design)].flatMap((d) => d.underlays?.map((u) => u.drawing) ?? []));
  const drawings = p.drawings.filter((d) => used.has(d.id));
  if (drawings.length === p.drawings.length) return p;
  const { drawings: _, ...rest } = p;
  return drawings.length ? { ...rest, drawings } : rest;
}
export const pointsOf = (d: Drawing): number => d.layers.reduce((a, l) => a + l.lines.reduce((n, q) => n + q.length / 2, 0), 0);
