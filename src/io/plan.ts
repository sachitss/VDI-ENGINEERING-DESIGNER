import { OPENINGS, opensTo, rangeOf, typeOf } from '../core/openings';
import { ALONG, area, FACE, frameOf, roofLevel, wallPieces } from '../core/building';
import type { Solution } from '../core/engine';
import { heaterSize, LOOP, unitSize } from '../core/house';
import type { ItemKind } from '../core/model';
import { lighter, onPaper, system, systemOf, type Shown } from '../core/systems';
import { roofOf } from '../core/roof';
import { hullOf } from '../core/solid';
import { TRADE_ACI, TRADE_LAYER, type TradeLayer } from './trades';
import type { Trade } from '../core/extra';
import { stringsOf } from '../core/strings';
import { DEVICE, windOf, fmt, nameOf, type Lang } from '../i18n';

/** Floor plan of one storey as simple shapes: the screen, SVG and DXF draw the same list. Metres, y downwards. */
export type Layer = 'WALL' | 'GLASS' | 'DOOR' | 'ROOM' | 'HEATER' | 'LOOP' | 'SUPPLY' | 'RETURN' | 'EQUIPMENT' | 'DEVICE' | 'SHAFT' | 'ROOF' | 'RAFTER' | 'PURLIN' | 'FITTING' | 'SOLAR' | 'DIM' | TradeLayer;
export type P2 = [number, number];
/** `sys` = system of a pipe; it sets colour, line type and the layer in DXF. */
export type Shape2 = { layer: Layer; id?: string; sys?: Shown } & (
  | { t: 'poly'; pts: P2[]; close?: boolean; fill?: boolean; width?: number; dash?: boolean }
  | { t: 'arc'; c: P2; r: number; from: P2; to: P2 }
  | { t: 'circle'; c: P2; r: number; fill?: boolean }
  | { t: 'text'; at: P2; text: string; size: number; bold?: boolean });
export interface Plan { shapes: Shape2[]; min: P2; max: P2 }

const ITEM: Record<ItemKind, string> = { washer: 'WM', dryer: 'TR', sink: '', freezer: 'GS', shelf: '' };

export function planOf(s: Solution, storey: number, lang: Lang, o: { loops?: boolean; pipes?: boolean; devices?: boolean; dims?: boolean; items?: boolean; frame?: boolean } & Partial<Record<Trade, boolean>> = {}): Plan {
  if (storey === s.design.building!.storeys.length) return roofPlan(s, lang, o);
  const { loops = true, pipes = true, devices = true, dims = true, items = true } = o;
  const d = s.design;
  const b = d.building!;
  const st = b.storeys[storey]!;
  const f = frameOf(b);
  const z0 = f.levels[storey]!;
  const out: Shape2[] = [];
  const box = (layer: Layer, x0: number, y0: number, x1: number, y1: number, id?: string, fill = true) => out.push({ layer, t: 'poly', close: true, fill, pts: [[x0, y0], [x1, y0], [x1, y1], [x0, y1]], ...(id && { id }) });
  const text = (layer: Layer, at: P2, t: string, size: number, bold = false, id?: string) => out.push({ layer, t: 'text', at, text: t, size, ...(bold && { bold }), ...(id && { id }) });
  /** Rectangle with its back towards −face. */
  const turned = (x: number, y: number, l: number, w: number, turns: number): [number, number, number, number] => { const [a, c] = turns % 2 ? [w / 2, l / 2] : [l / 2, w / 2]; return [x - a, y - c, x + a, y + c]; };

  const floorPipe = system(d.library, 'FBV');
  for (const r of st.rooms) box('ROOM', r.x, r.y, r.x + r.l, r.y + r.w, r.id);
  if (loops) for (const c of d.circuits) for (const u of c.consumers) {
    const loop = s.geo.house?.loops.get(`${c.id}.${u.id}`);
    if (loop && u.place?.storey === st.id) out.push({ layer: 'LOOP', t: 'poly', id: `${c.id}.${u.id}`, sys: floorPipe, pts: loop.line.map((p) => [p[0] + f.ox, p[1] + f.oy]), width: LOOP.od / 1000 });
  }
  for (const w of wallPieces(b, st)) {
    if (w.glass) { box('GLASS', w.min[0], w.min[1], w.max[0], w.max[1]); continue; }
    if (w.min[2] < 1 && w.max[2] > 1.2) box('WALL', w.min[0], w.min[1], w.max[0], w.max[1]);
    // Under a window the wall is seen from above.
    else if (w.min[2] < 0.01) box('WALL', w.min[0], w.min[1], w.max[0], w.max[1], undefined, false);
  }
  for (const x of st.openings) {
    const h = x.width / 2;
    if (x.kind === 'window') { box('GLASS', x.dir ? x.x - 0.06 : x.x - h, x.dir ? x.y - h : x.y - 0.06, x.dir ? x.x + 0.06 : x.x + h, x.dir ? x.y + h : x.y + 0.06, x.id); continue; }
    const type = typeOf(x);
    const kind = OPENINGS[type];
    const far0 = opensTo(b, x) * (type === 'swingGate' ? -1 : 1);
    // Along the wall and into the room, from the middle of the opening.
    const p = (u: number, n: number): P2 => (x.dir ? [x.x + n, x.y + u] : [x.x + u, x.y + n]);
    const door = { layer: 'DOOR' as const, id: x.id };
    if (kind.glazed && type !== 'front') { const [q, r] = [p(-h, -0.06), p(h, 0.06)]; box('GLASS', q[0], q[1], r[0], r[1], x.id); }
    if (type === 'slide' || type === 'pocket') { const s = x.mirror ? -1 : 1; const n = type === 'slide' ? far0 * (b.innerWall / 2 + 0.04) : 0; out.push({ ...door, t: 'poly', pts: [p(-h, 0), p(h, 0)], dash: true }, { ...door, t: 'poly', pts: [p(s * h, n), p(s * 3 * h, n)], width: 0.04 }); continue; }
    if (type === 'terrace') { out.push({ ...door, t: 'poly', pts: [p(-h, -0.03), p(0.05, -0.03)], width: 0.03 }, { ...door, t: 'poly', pts: [p(-0.05, 0.03), p(h, 0.03)], width: 0.03 }); continue; }
    if (type === 'sectional' || type === 'roller') { const deep = far0 * (type === 'sectional' ? rangeOf(x)[1] : 0.35); out.push({ ...door, t: 'poly', pts: [p(-h, 0), p(h, 0)], width: 0.05 }, { ...door, t: 'poly', close: true, fill: false, dash: true, pts: [p(-h, 0), p(h, 0), p(h, deep), p(-h, deep)] }); continue; }
    if (type === 'fold') { const w = x.width / 2; const e = x.mirror ? 1 : -1; out.push({ ...door, t: 'poly', pts: [p(-h, 0), p(h, 0)], dash: true }, { ...door, t: 'poly', pts: [p(e * h, 0), p(e * (h - 0.06), far0 * w), p(e * (h - 0.12), 0)] }); continue; }
    if (type === 'double' || type === 'swingGate') { for (const e of [-1, 1]) out.push({ ...door, t: 'poly', pts: [p(e * h, 0), p(e * h, far0 * h)] }, { ...door, t: 'arc', c: p(e * h, 0), r: h, from: p(e * h, far0 * h), to: p(0, 0) }); continue; }
    if (type === 'front' || x.mirror) { const w = x.width * kind.swing; const e = x.mirror ? 1 : -1; out.push({ ...door, t: 'poly', pts: [p(e * h, 0), p(e * h, far0 * w)] }, { ...door, t: 'arc', c: p(e * h, 0), r: w, from: p(e * h, far0 * w), to: p(e * (h - w), 0) }); if (type === 'front') { const [q, r] = [p(e * (h - w), -0.05), p(-e * h, 0.05)]; box('GLASS', Math.min(q[0], r[0]), Math.min(q[1], r[1]), Math.max(q[0], r[0]), Math.max(q[1], r[1]), x.id); } continue; }
    const hinge: P2 = x.dir ? [x.x, x.y - h] : [x.x - h, x.y];
    const shut: P2 = x.dir ? [x.x, x.y + h] : [x.x + h, x.y];
    const far = opensTo(b, x);
    const open: P2 = x.dir ? [x.x + far * x.width, x.y - h] : [x.x - h, x.y + far * x.width];
    out.push({ layer: 'DOOR', t: 'poly', pts: [hinge, open], id: x.id }, { layer: 'DOOR', t: 'arc', c: hinge, r: x.width, from: open, to: shut, id: x.id });
  }

  out.push(...marksOf(s, storey, dims, o));

  for (const v of s.geo.bodies) {
    const low = v.shape.type === 'box' ? v.shape.min[2] : Math.min(v.shape.a[2], v.shape.b[2]);
    if (low < z0 - (storey === f.plant ? 0.05 : st.buildUp) || low > z0 + st.height || v.comp.startsWith('manifold:')) continue;
    if (v.detail || v.comp === 'gen' || !s.net.components.has(v.comp) || (s.net.components.get(v.comp)!.kind === 'consumer')) continue;
    const q = v.shape;
    const [x0, y0, x1, y1] = q.type === 'box' ? [q.min[0], q.min[1], q.max[0], q.max[1]] : Math.abs(q.a[2] - q.b[2]) > 0.02 ? [q.a[0] - q.r, q.a[1] - q.r, q.a[0] + q.r, q.a[1] + q.r] : [Math.min(q.a[0], q.b[0]) - (q.a[0] === q.b[0] ? q.r : 0), Math.min(q.a[1], q.b[1]) - (q.a[1] === q.b[1] ? q.r : 0), Math.max(q.a[0], q.b[0]) + (q.a[0] === q.b[0] ? q.r : 0), Math.max(q.a[1], q.b[1]) + (q.a[1] === q.b[1] ? q.r : 0)];
    if (q.type === 'cyl' && Math.abs(q.a[2] - q.b[2]) > 0.02) out.push({ layer: 'EQUIPMENT', t: 'circle', c: [q.a[0] + f.ox, q.a[1] + f.oy], r: q.r, fill: true, id: v.comp });
    else box('EQUIPMENT', x0 + f.ox, y0 + f.oy, x1 + f.ox, y1 + f.oy, v.comp);
  }
  if (b.outdoor && !b.outdoor.roof && storey === f.plant + 1) {
    const g = s.geo.bodies.find((x) => x.comp === 'gen')?.shape;
    if (g?.type === 'box') { box('EQUIPMENT', g.min[0] + f.ox, g.min[1] + f.oy, g.max[0] + f.ox, g.max[1] + f.oy, 'gen'); text('EQUIPMENT', [b.outdoor.x, b.outdoor.y], lang === 'de' ? 'AE' : 'OU', 0.22, true, 'gen'); }
    else { const [l, w] = unitSize(d.overrides.gen?.product, 'outdoor') ?? [1100, 800]; box('EQUIPMENT', ...turned(b.outdoor.x, b.outdoor.y, l / 1000, w / 1000, b.outdoor.turns), 'outdoor'); }
  }
  if (items) for (const i of b.items) if (i.storey === st.id) { box('EQUIPMENT', ...turned(i.x, i.y, i.size[0] / 1000, i.size[1] / 1000, i.turns), i.id); if (ITEM[i.kind]) { out.push({ layer: 'EQUIPMENT', t: 'circle', c: [i.x, i.y], r: 0.2, id: i.id }); text('EQUIPMENT', [i.x, i.y], ITEM[i.kind], 0.16, false, i.id); } }

  for (const v of s.geo.free) {
    const [min, max] = hullOf(v.shape);
    if (min[2] <= z0 - 0.05 || min[2] >= z0 + st.height) continue;
    if (v.shape.type === 'convex') out.push({ layer: 'EQUIPMENT', t: 'poly', close: true, id: v.comp, pts: v.shape.points.slice(0, 4).map((p): P2 => [p[0] + f.ox, p[1] + f.oy]) });
    else box('EQUIPMENT', min[0] + f.ox, min[1] + f.oy, max[0] + f.ox, max[1] + f.oy, v.comp);
  }
  for (const c of d.circuits) {
    if (c.manifold?.storey === st.id) {
      const q = s.geo.bodies.find((x) => x.comp === `manifold:${c.id}`)?.shape;
      if (q?.type === 'box') box('EQUIPMENT', q.min[0] + f.ox, q.min[1] + f.oy, q.max[0] + f.ox, q.max[1] + f.oy, `manifold:${c.id}`);
    }
    for (const u of c.consumers) {
      const p = u.place;
      if (p?.storey !== st.id || c.type === 'floor') continue;
      const id = `${c.id}.${u.id}`;
      const { size } = heaterSize(p, d.overrides[id]?.product, c.type === 'dhw');
      if (c.type === 'dhw') { out.push({ layer: 'HEATER', t: 'circle', c: [p.x, p.y], r: Math.min(size[0], size[1]) / 2000, fill: true, id }); text('HEATER', [p.x, p.y], lang === 'de' ? 'TWW' : 'DHW', 0.16, false, id); }
      else {
        box('HEATER', ...turned(p.x, p.y, size[0] / 1000, size[1] / 1000, p.turns), id);
        const n = FACE[p.turns]!;
        if (dims) text('DIM', [p.x + n[0] * 0.24, p.y + n[1] * 0.2], `${fmt(lang, u.loadKw * 1000, 0)} W`, 0.13);
      }
    }
  }
  if (pipes) {
    const low = storey === f.plant ? z0 - 0.02 : z0 - st.buildUp - 0.01;
    for (const [id, r] of s.geo.routes) {
      const p = s.net.pipes.get(id);
      if (!p) continue;
      const od = s.sizes.pipes.get(id)!.size.od / 1000;
      const layer = p.side === 's' ? 'SUPPLY' : 'RETURN';
      const sys = systemOf(d, p);
      let run: P2[] = [];
      const flush = () => { if (run.length > 1) out.push({ layer, t: 'poly', pts: run, id, width: od, sys }); run = []; };
      for (let i = 1; i < r.length; i++) {
        const [a, c] = [r[i - 1]!, r[i]!];
        const flat = Math.abs(a[2] - c[2]) < 0.01;
        if (flat && a[2] > low && a[2] < z0 + st.height + 0.01) { if (!run.length) run.push([a[0] + f.ox, a[1] + f.oy]); run.push([c[0] + f.ox, c[1] + f.oy]); continue; }
        // A piece on another storey ends the line here.
        if (flat) { flush(); continue; }
        if (!flat && Math.min(a[2], c[2]) < z0 && Math.max(a[2], c[2]) > z0 + st.height) { flush(); out.push({ layer, t: 'circle', c: [a[0] + f.ox, a[1] + f.oy], r: od, id, fill: true, sys }); }
        else if (!flat && run.length === 0 && Math.abs(a[2] - c[2]) > 1 && Math.max(a[2], c[2]) > low && Math.min(a[2], c[2]) < z0 + st.height) out.push({ layer, t: 'circle', c: [a[0] + f.ox, a[1] + f.oy], r: od, id, sys });
      }
      flush();
    }
  }
  if (b.shaft) box('SHAFT', b.shaft.x - 0.06, b.shaft.y - 0.1, b.shaft.x + 0.06 + 0.1 * lanes(s), b.shaft.y + 0.2, 'shaft', false);
  if (devices) for (const v of s.devices) {
    if (!v.at || v.kind === 'pipeSensor' || v.kind === 'pumpControl' || v.kind === 'motor' || v.kind === 'limiter' || v.kind === 'pressureSensor' || v.kind === 'heatMeter' || v.kind === 'actuator' || v.kind === 'head') continue;
    const here = v.storey ? v.storey === st.id : v.kind === 'outdoorSensor' && storey === f.plant + 1;
    if (!here) continue;
    const at: P2 = [v.at[0] + f.ox, v.at[1] + f.oy];
    out.push({ layer: 'DEVICE', t: 'circle', c: at, r: 0.1, fill: true, id: v.id });
    text('DEVICE', [at[0], at[1] - 0.17], v.tag, 0.12, false, v.id);
  }
  // Names last, so that nothing covers them.
  for (const r of st.rooms) {
    const [x, y] = [r.x + r.l / 2, r.y + r.w / 2];
    const small = Math.min(1, r.l / (r.name.length * 0.135));
    text('ROOM', [x, y - 0.12], r.name, 0.22 * small, true, r.id);
    if (dims) text('ROOM', [x, y + 0.14], `${fmt(lang, area(r), 1)} m²`, 0.17 * Math.min(1, small * 1.2), false, r.id);
  }
  const o1 = b.outerWall;
  if (dims) {
    const y = -o1 - 0.55;
    const x = -o1 - 0.55;
    out.push({ layer: 'DIM', t: 'poly', pts: [[0, y], [b.length, y]] }, { layer: 'DIM', t: 'poly', pts: [[x, 0], [x, b.width]] });
    for (const v of [0, b.length]) out.push({ layer: 'DIM', t: 'poly', pts: [[v - 0.07, y + 0.07], [v + 0.07, y - 0.07]] });
    for (const v of [0, b.width]) out.push({ layer: 'DIM', t: 'poly', pts: [[x - 0.07, v + 0.07], [x + 0.07, v - 0.07]] });
    text('DIM', [b.length / 2, y - 0.17], `${fmt(lang, b.length, 2)} m`, 0.2); text('DIM', [x - 0.45, b.width / 2], `${fmt(lang, b.width, 2)} m`, 0.2);
  }
  const e = 1.35 + o1;
  const min: P2 = [-e, -e]; const max: P2 = [b.length + e - 0.6, b.width + e - 0.6];
  if (b.outdoor && !b.outdoor.roof && storey === f.plant + 1) { min[0] = Math.min(min[0], b.outdoor.x - 1); min[1] = Math.min(min[1], b.outdoor.y - 1); max[0] = Math.max(max[0], b.outdoor.x + 1); max[1] = Math.max(max[1], b.outdoor.y + 1); }
  return { shapes: out, min, max };
}

/** Symbols of stairs, electrical devices and the other trades on one storey. */
function marksOf(s: Solution, storey: number, dims: boolean, show: Partial<Record<Trade, boolean>>): Shape2[] {
  const out: Shape2[] = [];
  for (const x of s.extras) if (x.storey === storey && show[x.trade] !== false) for (const m of x.marks ?? []) {
    if (m.t === 'text' && x.trade === 'stair' && !dims) continue;
    const at = { layer: x.tag === 'unit' ? 'EQUIPMENT' as const : TRADE_LAYER[x.trade], id: x.id };
    if (m.t !== 'poly') { out.push({ ...at, ...m }); continue; }
    const { sys, ...rest } = m;
    out.push({ ...at, ...rest, ...(m.close && { fill: !!m.fill }), ...(sys && { sys: system(s.design.library, sys) }) });
  }
  return out;
}

/** The roof from above: slopes, structure under the covering, roof windows and solar fields. */
function roofPlan(s: Solution, lang: Lang, o: { frame?: boolean; dims?: boolean } & Partial<Record<Trade, boolean>>): Plan {
  const { frame = true, dims = true } = o;
  const b = s.design.building!;
  const f = frameOf(b);
  const r = roofOf(s.design);
  const out: Shape2[] = [];
  const at = (p: readonly number[]): P2 => [p[0]! + f.ox, p[1]! + f.oy];
  const o1 = b.outerWall;
  const poly = (layer: Layer, pts: readonly (readonly number[])[], id: string | undefined, fill: boolean) => out.push({ layer, t: 'poly', close: true, fill, pts: pts.map(at), ...(id && { id }) });
  if (r) {
    for (const x of r.slopes) if (x.outline.length) poly('ROOF', x.outline, `roof:cover:${x.no + 1}`, true);
    poly('WALL', [[-o1 - f.ox, -o1 - f.oy], [b.length + o1 - f.ox, -o1 - f.oy], [b.length + o1 - f.ox, b.width + o1 - f.oy], [-o1 - f.ox, b.width + o1 - f.oy]], undefined, false);
    if (frame) for (const x of r.parts) {
      if (x.kind === 'cover' || x.kind === 'lining' || x.kind === 'post') continue;
      const q = x.shape;
      const pts = q.type === 'convex' ? q.faces[0]!.map((i) => q.points[i]!) : q.type === 'box' ? [[q.min[0], q.min[1]], [q.max[0], q.min[1]], [q.max[0], q.max[1]], [q.min[0], q.max[1]]] : [];
      poly(x.kind === 'rafter' || x.kind === 'hip' || x.kind === 'trimmer' || x.kind === 'collar' ? 'RAFTER' : 'PURLIN', pts, x.id, x.kind === 'parapet');
    }
    for (const x of r.solar) {
      for (const m of x.outlines) poly('SOLAR', m, x.field.id, true);
      if (dims) out.push({ layer: 'SOLAR', t: 'text', at: r.roof.electric && x.field.kind === 'pv' ? [x.field.x, Math.min(...x.outlines.flat().map((p) => p[1])) + f.oy - 0.2] : [x.field.x, x.field.y], text: `${x.field.name}: ${x.count}×`, size: 0.3, bold: true, id: x.field.id });
    }
    // String numbers on the modules once electrical data are entered.
    const strings = dims && r.roof.electric ? stringsOf(s.design) : null;
    for (const g of strings?.strings ?? []) for (const m of g.modules) {
      const o = r.solar.find((x) => x.field.id === m.field)!.outlines[m.index]!.map(at);
      out.push({ layer: 'SOLAR', t: 'text', at: [o.reduce((a, p) => a + p[0], 0) / 4, o.reduce((a, p) => a + p[1], 0) / 4], text: `S${g.no}`, size: 0.26, id: m.field });
    }
    for (const x of r.fittings) {
      const q = x.shape;
      if (q.type === 'cyl') out.push({ layer: 'FITTING', t: 'circle', c: at(q.a), r: q.r, fill: true, id: x.item.id });
      else poly('FITTING', q.type === 'convex' ? q.points.slice(0, 4) : [[q.min[0], q.min[1]], [q.max[0], q.min[1]], [q.max[0], q.max[1]], [q.min[0], q.max[1]]], x.item.id, true);
    }
    out.push(...marksOf(s, b.storeys.length, dims, o));
    // Heat pumps on the roof with their pipes to the shaft.
    if (b.outdoor?.roof) {
      const g = s.geo.bodies.find((x) => x.comp === 'gen')?.shape;
      if (g?.type === 'box') { poly('EQUIPMENT', [[g.min[0], g.min[1]], [g.max[0], g.min[1]], [g.max[0], g.max[1]], [g.min[0], g.max[1]]], 'gen', true); out.push({ layer: 'EQUIPMENT', t: 'text', at: at([(g.min[0] + g.max[0]) / 2, (g.min[1] + g.max[1]) / 2]), text: 'HP 1', size: 0.2, bold: true, id: 'gen' }); }
      const deck = roofLevel(b) ?? Infinity;
      for (const [id, pts] of s.geo.routes) {
        const p = s.net.pipes.get(id);
        const run = pts.filter((q) => q[2] > deck);
        if (p && run.length > 1) out.push({ layer: p.side === 's' ? 'SUPPLY' : 'RETURN', t: 'poly', pts: run.map(at), id, width: s.sizes.pipes.get(id)!.size.od / 1000, sys: systemOf(s.design, p) });
      }
    }
    if (dims) for (const x of r.slopes) {
      if (!x.outline.length) continue;
      // An arrow at the lower edge shows where the water runs.
      const u = x.outline.map((p) => p[0] * x.down[0] + p[1] * x.down[1]);
      const low = Math.max(...u);
      const foot = x.outline.filter((_, i) => low - u[i]! < 0.01);
      const m = at([foot.reduce((a, p) => a + p[0], 0) / foot.length, foot.reduce((a, p) => a + p[1], 0) / foot.length]);
      const p = (along: number, side: number): P2 => [m[0] + x.down[0] * along - x.down[1] * side, m[1] + x.down[1] * along + x.down[0] * side];
      out.push({ layer: 'DIM', t: 'poly', pts: [p(0.1, 0), p(0.55, 0)] }, { layer: 'DIM', t: 'poly', pts: [p(0.4, -0.09), p(0.55, 0), p(0.4, 0.09)] });
      const text = `${windOf(x.azimuth, lang)}, ${fmt(lang, x.pitch, 0)}°, ${fmt(lang, x.area, 1)} m²`;
      out.push({ layer: 'DIM', t: 'text', at: p(x.down[0] ? 1.9 : 0.8, 0), text, size: 0.24 });
    }
  }
  const xs = r ? r.footprint.map((p) => at(p)) : [[-o1, -o1], [b.length + o1, b.width + o1]] as P2[];
  // Texts beside the left and right slopes need more room than those above and below.
  const side = r?.slopes.some((x) => x.down[0]) ? 3.4 : 0.6;
  return { shapes: out, min: [Math.min(...xs.map((p) => p[0])) - side, Math.min(...xs.map((p) => p[1])) - 1.3], max: [Math.max(...xs.map((p) => p[0])) + side, Math.max(...xs.map((p) => p[1])) + 1.9] };
}
const lanes = (s: Solution) => { const n = s.design.building!.storeys.length; return Math.max(1, new Set((s.geo.house?.passes ?? []).filter((p) => p.through === 'floor').map((p) => p.pipe)).size, n ? 1 : 0); };
export const alongOf = (turns: number) => ALONG[turns]!;

const INK: Record<Layer, [stroke: string, fill: string, width: number, colour: number]> = {
  WALL: ['#37474f', '#5f7078', 0.015, 7], OPENING: ['#78909c', '#eef2f3', 0.012, TRADE_ACI.OPENING], GLASS: ['#4a90b8', '#cfe6f2', 0.012, 4], DOOR: ['#78909c', 'none', 0.015, 8], ROOM: ['none', '#fbfcfc', 0, 9], HEATER: ['#9a3412', '#f6c9ae', 0.015, 30],
  LOOP: ['#e8a27c', 'none', 0.02, 31], SUPPLY: ['#c8402f', '#c8402f', 0.03, 1], RETURN: ['#2f69b3', '#2f69b3', 0.03, 5], EQUIPMENT: ['#455a64', '#d9e2e5', 0.015, 3], DEVICE: ['#5b3f9e', '#e5dcf7', 0.015, 6], SHAFT: ['#8d6e63', 'none', 0.02, 34],
  ROOF: ['#7a4a3a', '#f3e4dc', 0.03, 14], RAFTER: ['#b08a55', 'none', 0.012, 42], PURLIN: ['#8a5a20', '#e6d3b5', 0.02, 32], FITTING: ['#37474f', '#cfe6f2', 0.025, 4], SOLAR: ['#8fb3dc', '#1d3557', 0.02, 150], DIM: ['#607d8b', 'none', 0.01, 8],
  STAIR: ['#6d5a45', '#efe7db', 0.012, TRADE_ACI.STAIR], SOLAR_CIRCUIT: ['#c2570c', '#f7d9bf', 0.02, TRADE_ACI.SOLAR_CIRCUIT], POWER: ['#a86a00', '#ffefc2', 0.016, TRADE_ACI.POWER], AUTOMATION: ['#6a3fa0', '#e6daf5', 0.016, TRADE_ACI.AUTOMATION],
  SECURITY: ['#b3261e', '#f9d5d2', 0.016, TRADE_ACI.SECURITY], DATA: ['#1b7a4b', '#cfeedd', 0.016, TRADE_ACI.DATA], GARAGE: ['#5b6b52', '#e3eadd', 0.016, TRADE_ACI.GARAGE], CONNECTION: ['#c8402f', '#c8402f', 0.03, TRADE_ACI.CONNECTION],
  FIRE: ['#c1121f', '#f9d5d2', 0.02, TRADE_ACI.FIRE], AIR: ['#2f7de0', '#dbe9fb', 0.016, TRADE_ACI.AIR], WATER: ['#1f7f46', '#dff2e5', 0.018, TRADE_ACI.WATER], CABLE_TRAY: ['#c25a10', '#fbe3cf', 0.014, TRADE_ACI.CABLE_TRAY],
  HANGER: ['#5f6d74', '#5f6d74', 0.012, TRADE_ACI.HANGER], FURNITURE: ['#a08a6a', '#f6efe4', 0.01, TRADE_ACI.FURNITURE], ESCAPE_ROUTE: ['#00844a', '#00844a', 0.04, TRADE_ACI.ESCAPE_ROUTE],
};
export const LAYERS = Object.keys(INK) as Layer[];
export const colourOf = (l: Layer): number => INK[l][3];
const esc = (t: string) => t.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]!);

/** Colours and line width of a shape on paper, m. */
export function inkOf(x: Shape2): { stroke: string; fill: string; width: number; text: string; halo: boolean } {
  const [s0, f0, w] = INK[x.layer];
  // The pipe in the floor stays pale, so that rooms remain readable.
  const own = x.sys && onPaper(x.layer === 'LOOP' ? lighter(x.sys.colour, 0.45) : x.sys.colour);
  const [stroke, fill] = [own ?? s0, own ? (x.layer === 'LOOP' ? 'none' : own) : f0];
  const onPanel = x.t === 'text' && x.layer === 'SOLAR' && !x.bold;
  return { stroke, fill, width: x.t === 'poly' && x.width ? Math.max(w, x.width) : w, text: onPanel ? '#ffffff' : x.layer === 'ROOM' ? '#263238' : x.layer === 'SOLAR' ? '#1d3557' : stroke, halo: !onPanel };
}

export function shapeSvg(x: Shape2): string {
  const { stroke, fill, width, text } = inkOf(x);
  if (x.t === 'text' && x.layer === 'SOLAR' && !x.bold) return `<text x="${x.at[0].toFixed(3)}" y="${x.at[1].toFixed(3)}" font-size="${x.size.toFixed(3)}" text-anchor="middle" dominant-baseline="central" fill="#fff">${esc(x.text)}</text>`;
  if (x.t === 'text') return `<text paint-order="stroke" stroke="#fff" stroke-width="${(x.size * 0.22).toFixed(3)}" stroke-linejoin="round" x="${x.at[0].toFixed(3)}" y="${x.at[1].toFixed(3)}" font-size="${x.size.toFixed(3)}" text-anchor="middle" dominant-baseline="central"${x.bold ? ' font-weight="600"' : ''} fill="${text}">${esc(x.text)}</text>`;
  const style = `stroke="${stroke}" stroke-width="${x.t === 'poly' && x.width ? width.toFixed(3) : width}"`;
  if (x.t === 'circle') return `<circle cx="${x.c[0].toFixed(3)}" cy="${x.c[1].toFixed(3)}" r="${x.r.toFixed(3)}" fill="${x.fill ? fill : 'none'}" ${style}/>`;
  if (x.t === 'arc') return `<path d="M${x.from.join(' ')}A${x.r} ${x.r} 0 0 ${(x.from[0] - x.c[0]) * (x.to[1] - x.c[1]) - (x.from[1] - x.c[1]) * (x.to[0] - x.c[0]) > 0 ? 1 : 0} ${x.to.join(' ')}" fill="none" ${style} stroke-dasharray="0.06 0.05"/>`;
  return `<${x.close ? 'polygon' : 'polyline'} points="${x.pts.map((p) => p.map((v) => v.toFixed(3)).join(',')).join(' ')}" fill="${x.close && x.fill !== false ? fill : 'none'}" ${style}${x.dash ? ' stroke-dasharray="0.12 0.07"' : ''} stroke-linejoin="round"/>`;
}

/** Drawing to print, 1 unit = 1 m. */
export function planSvg(s: Solution, storey: number, lang: Lang, title: string): string {
  const p = planOf(s, storey, lang);
  const [x, y, w, h] = [p.min[0], p.min[1] - 0.7, p.max[0] - p.min[0], p.max[1] - p.min[1] + 0.7];
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${x} ${y} ${w} ${h}" width="${(w * 20).toFixed(0)}mm" height="${(h * 20).toFixed(0)}mm" font-family="system-ui,Arial,sans-serif"><title>${esc(title)}</title><rect x="${x}" y="${y}" width="${w}" height="${h}" fill="#fff"/>${p.shapes.map(shapeSvg).join('')}<text x="${x + 0.2}" y="${y + 0.4}" font-size="0.32" font-weight="600" fill="#263238">${esc(title)}</text></svg>`;
}

/** Name of a device for lists and tooltips. */
export const deviceTitle = (s: Solution, id: string, lang: Lang): string => { const v = s.devices.find((x) => x.id === id); return v ? `${v.tag} ${DEVICE[v.kind][lang === 'de' ? 0 : 1]}, ${nameOf(s, v.on, lang)}` : nameOf(s, id, lang); };
