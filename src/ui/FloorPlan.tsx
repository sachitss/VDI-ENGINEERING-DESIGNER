import { useEffect, useMemo, useRef, useState } from 'react';
import { addHeater, addItem, addManifold, addOpening, addOutdoor, addRoom, editBuilding, editRoom, frameOf, inRoom, ITEM_SIZE, manifoldLength, moveTo, onRoomWall, outdoorOnRoof, ROOF_ID, roomAt, TANK, wallsOf } from '../core/building';
import { arranged, moveBy, toggle } from '../core/arrange';
import type { Vec3 } from '../core/geometry';
import { sizeAc } from '../core/roomAc';
import { addFixture, FIXTURES, isFixture, seatOf, sizeOf } from '../core/fixtures';
import type { Design, FixtureKind, HouseRoom, ItemKind, OpeningType, StairType, Storey, Underlay } from '../core/model';
import { addStair, canStair, stairsOf } from '../core/stairs';
import { addRun, shiftRuns } from '../core/services';
import { heightFor } from './Services';
import { TRADES } from './trades';
import { addFitting, addSolar, FITTING, MODULE, onRoofId, roofOf } from '../core/roof';
import { fmt, nameOf, ROOF_PART } from '../i18n';
import { SystemLegend } from './Library';
import { deviceTitle, planOf, shapeSvg, type P2, type Shape2 } from '../io/plan';
import { adjust, levelled, measured, moved, nearEdge, nearPoint, sizeFrom } from '../core/drawing';
import { Underlays, useUnderlays } from './Underlays';
import { useApp, type DrawTool } from './context';
import { OPENINGS } from '../core/openings';
import { shownSpaces, spaces } from '../core/space';
import { SPACE_COLOUR, SpaceLegend } from './Measure';
import { useZoomSteps } from './zoom';
import { ITEM_NAME } from './House';

type Rect = { x: number; y: number; l: number; w: number };
const CATCH = 12;

const stairType = (d: DrawTool) => (d.startsWith('stair:') ? (d.slice(6) as StairType) : null);
const openType = (d: DrawTool) => (d.startsWith('open:') ? (d.slice(5) as OpeningType) : null);
const isItem = (d: DrawTool): d is ItemKind => d in ITEM_SIZE;

/** Stands for the roof, which has no rooms. */
const ROOF: Storey = { id: 'roof', name: '', height: 0, buildUp: 0, slab: 0, rooms: [], openings: [] };
const FIT = { roofWindow: 'window', chimney: 'chimney', vent: 'vent' } as const;

/** Interactive floor plan: rooms are drawn, everything else is placed, picked and moved on it. */
export function FloorPlan({ fit }: { fit: number }) {
  const { sol, lang, t, project, trace, setTrace, change, selected, select, picked, pick, movable: movables, snap, storey, draw, setDraw, drawing, plan: show, setPlan, vis, menuAt, zoomStep } = useApp();
  const { design } = sol;
  const b = design.building!;
  const roof = roofOf(design);
  /** The roof follows after the last storey. */
  const at = Math.min(storey, b.storeys.length - (roof ? 0 : 1));
  const st = b.storeys[at] ?? ROOF;
  const plan = useMemo(() => planOf(sol, at, lang, { ...show, ...show.trades }), [sol, at, lang, show]);
  const svg = useRef<SVGSVGElement>(null);
  const [view, setView] = useState<{ x: number; y: number; w: number; h: number } | null>(null);
  const [mouse, setMouse] = useState<P2 | null>(null);
  const [rect, setRect] = useState<Rect | null>(null);
  const [note, setNote] = useState('');
  const act = useRef<{ mode: 'pan' | 'room' | 'move' | 'edge'; from: P2; px: P2; id?: string; side?: 0 | 1 | 2 | 3; moved: boolean } | null>(null);
  const [, redraw] = useState(0);
  useEffect(() => setView(null), [fit, at]);
  useEffect(() => { setNote(''); setRect(null); act.current = null; }, [draw, at]);
  const below = useUnderlays(st.id);
  /** Points picked on an imported drawing. */
  const [ends, setEnds] = useState<P2[]>([]);
  useEffect(() => setEnds([]), [trace, at, draw]);
  const whole = useMemo(() => {
    const [min, max] = [[...plan.min], [...plan.max]];
    // Imported drawings count too, but a very large site must not shrink the house to a dot.
    if (below.box) for (const k of [0, 1] as const) { const size = 2 * Math.max(b.length, b.width); min[k] = Math.max(min[k]! - size, Math.min(min[k]!, below.box.min[k])); max[k] = Math.min(max[k]! + size, Math.max(max[k]!, below.box.max[k])); }
    return { x: min[0]!, y: min[1]!, w: max[0]! - min[0]!, h: max[1]! - min[1]! };
  }, [plan, below.box, b.length, b.width]);
  /** Pixels at the left and at the top that the storey list, the switches and the legend cover. */
  const [cover, setCover] = useState<[number, number, number, number]>([0, 0, 0, 0]);
  useEffect(() => {
    const wrap = svg.current!.parentElement!;
    const look = () => {
      const r = wrap.getBoundingClientRect();
      const end = (q: string, k: 'right' | 'bottom') => { const e = wrap.querySelector(`:scope > ${q}`)?.getBoundingClientRect(); return e ? e[k] - (k === 'right' ? r.left : r.top) : 0; };
      const next: [number, number, number, number] = [end('.storeys', 'right'), Math.max(end('.canvas-tools', 'bottom'), end('.legend.systems', 'bottom')), r.width, r.height];
      setCover((old) => (old.some((x, i) => Math.abs(x - next[i]!) > 1) ? next : old));
    };
    look();
    const o = new ResizeObserver(look);
    for (const e of [wrap, ...wrap.children]) o.observe(e);
    return () => o.disconnect();
  }, [at, b.storeys.length, vis.legend]);
  /** A long building would lie below these; it gets the free part of the window. */
  const free = useMemo(() => {
    const [left, top, W, H] = cover;
    if (b.storeys.length < 7 || W - left < 200 || H - top < 100 || top > H / 2) return whole;
    const s = Math.min((W - left - 16) / whole.w, (H - top - 12) / whole.h);
    return { x: whole.x - left / s - (W - left - whole.w * s) / 2 / s, y: whole.y - top / s - (H - top - whole.h * s) / 2 / s, w: W / s, h: H / s };
  }, [whole, cover, b.storeys.length]);
  const v = view ?? free;

  const toPlan = (e: { clientX: number; clientY: number }): P2 => { const m = svg.current!.getScreenCTM()!.inverse(); return [e.clientX * m.a + m.e, e.clientY * m.d + m.f]; };
  const unit = () => 1 / (svg.current?.getScreenCTM()?.a ?? 50);
  const zoom = (x: number, y: number, by: number) => {
    const [px, py] = toPlan({ clientX: x, clientY: y });
    const k = Math.min(2.5 * whole.w / v.w, Math.max(0.08 * whole.w / v.w, by));
    setView({ x: px - (px - v.x) * k, y: py - (py - v.y) * k, w: v.w * k, h: v.h * k });
  };
  useZoomSteps(zoomStep, svg, zoom);
  useEffect(() => {
    const el = svg.current!;
    const wheel = (e: WheelEvent) => {
      e.preventDefault();
      zoom(e.clientX, e.clientY, Math.exp(e.deltaY * 0.0012));
    };
    el.addEventListener('wheel', wheel, { passive: false });
    return () => el.removeEventListener('wheel', wheel);
  });

  /** Room edges and outer walls hold the pointer; otherwise steps of 0.1 m. */
  const lines = useMemo(() => [0, 1].map((k) => [...new Set([0, k ? b.width : b.length, ...st.rooms.flatMap((r) => (k ? [r.y, r.y + r.w] : [r.x, r.x + r.l]))])]) as [number[], number[]], [b, st]);
  const hold = (p: P2, k: 0 | 1): number => {
    const near = lines[k].map((x) => [Math.abs(x - p[k]), x] as const).sort((x, y) => x[0] - y[0])[0]!;
    const line = nearEdge(below.grid, p, k, CATCH * unit());
    if (line !== null && line >= 0 && line <= (k ? b.width : b.length) && Math.abs(line - p[k]) < near[0]) return Math.round(line * 1000) / 1000;
    return near[0] < CATCH * unit() ? near[1] : Math.round(Math.max(0, Math.min(k ? b.width : b.length, p[k])) * 10) / 10;
  };
  const held = (p: P2): P2 => [hold(p, 0), hold(p, 1)];

  const refuse = {
    room: t('Hier passt kein Raum: mindestens 0,8 m, im Haus und ohne Überschneidung.', 'No room fits here: at least 0.8 m, inside the house and without overlap.'),
    none: t('Zuerst einen Raum anklicken, der schon gezeichnet ist.', 'Click inside a room that is already drawn.'),
    floor: t('Dieser Raum hat schon eine Fußbodenheizung.', 'This room already has floor heating.'),
    wall: t('Näher an eine Wand klicken, die lang genug und frei ist. Fenster nur in Außenwände.', 'Click closer to a wall that is long enough and free. Windows only in outer walls.'),
    stair: t('Von hier führt keine Treppe nach oben: im nächsten Geschoss Räume zeichnen oder ein geneigtes Dach mit geschlossener Decke wählen.', 'No stair can go up from here: draw rooms on the next storey or choose a pitched roof with a closed ceiling.'),
    roof: t('Auf das Dach klicken.', 'Click on the roof.'),
    manifold: t('Zuerst die Fußbodenzonen setzen, dann den Verteiler an eine Wand.', 'Set the floor heating zones first, then the manifold on a wall.'),
  };
  const traced = trace ? below.list.find((x) => x.underlay.id === trace.id) : undefined;
  const spot = (p: P2): P2 => nearPoint(below.grid, p, 1.4 * CATCH * unit()) ?? p;
  /** Points for an imported drawing: its lines hold the pointer. */
  const mark = (p: P2) => {
    if (!trace || !traced) return;
    const u = traced.underlay;
    const a = ends[0];
    const end = (d: Design | null, why: string) => { setNote(d ? '' : why); if (d) change(d); setTrace(null); };
    const put = (patch: Partial<Underlay> | null) => end(patch && adjust(project, design, u.id, patch), t('Die beiden Punkte liegen aufeinander.', 'The two points are the same.'));
    setNote('');
    if (trace.tool === 'zero') put(moved(u, spot(p), [0, 0]));
    else if (!a) setEnds([spot(p)]);
    else if (trace.tool === 'measure') setEnds([a, spot(p)]);
    else if (trace.tool === 'move') { const corner = (v: number, size: number) => [0, size].find((x) => Math.abs(x - v) < CATCH * unit()) ?? v; put(moved(u, a, [corner(p[0], b.length), corner(p[1], b.width)])); }
    else if (trace.tool === 'level') put(levelled(u, a, spot(p)));
    else end(sizeFrom(design, a, spot(p)), t('So passt das Haus nicht: Räume lägen außerhalb, oder das Maß ist unter 2 m.', 'The house does not fit this way: rooms would lie outside, or the size is below 2 m.'));
  };
  /** Next point of a run: at a right angle to the last one, on a grid of 5 cm. */
  const corner = (p: P2): P2 => {
    const [x, y] = [Math.round(p[0] * 20) / 20, Math.round(p[1] * 20) / 20];
    const last = ends[ends.length - 1];
    return !last ? [x, y] : Math.abs(x - last[0]) >= Math.abs(y - last[1]) ? [x, last[1]] : [last[0], y];
  };
  const lay = () => {
    if (st === ROOF || ends.length < 2) return;
    const spec = drawing.run;
    const z = heightFor(st, spec);
    const r = addRun(design, { name: '', storey: st.id, shape: spec.shape, sys: spec.sys, size: spec.size, ...(spec.shape === 'pipe' && { dn: spec.dn }), pts: ends.map((q) => [q[0], q[1], z]) });
    setEnds([]);
    if (r) { change(r.design); select(r.id); }
  };
  useEffect(() => {
    if (draw !== 'run') return;
    const key = (e: KeyboardEvent) => { if (e.key === 'Enter' && !(e.target as Element).closest?.('input, select, textarea, button')) lay(); };
    window.addEventListener('keydown', key);
    return () => window.removeEventListener('keydown', key);
  });
  const place = (p: P2) => {
    if (!draw) return;
    if (draw === 'run') {
      const q = corner(p);
      const last = ends[ends.length - 1];
      if (last && Math.hypot(q[0] - last[0], q[1] - last[1]) < 0.05) lay(); else setEnds([...ends, q]);
      return;
    }
    const [x, y] = p;
    const done = (r: { design: Design; id: string } | null, why: string) => { setNote(r ? '' : why); if (r) { change(r.design); select(r.id); } };
    const k = lang === 'de' ? 0 : 1;
    if (draw === 'pv' || draw === 'thermal') { const n = design.building!.roof!.solar.filter((s) => s.kind === draw).length + 1; done(addSolar(design, draw, `${draw === 'pv' ? 'PV' : t('Solarthermie', 'Solar thermal')} ${n}`, x, y, { rows: drawing.rows, cols: drawing.cols, upright: drawing.upright }), refuse.roof); }
    else if (draw === 'roofWindow' || draw === 'chimney' || draw === 'vent') { const kind = FIT[draw]; done(addFitting(design, kind, `${ROOF_PART[kind][k]} ${design.building!.roof!.fittings.filter((f) => f.kind === kind).length + 1}`, x, y), refuse.roof); }
    else if (stairType(draw)) { const r = addStair(design, st.id, stairType(draw)!, `${t('Treppe', 'Stair')} ${(b.stairs?.length ?? 0) + 1}`, x, y); done(r, canStair(design, at) ? refuse.none : refuse.stair); if (r) setDraw(null); }
    else if (openType(draw)) { const o = openType(draw)!; done(addOpening(design, st.id, OPENINGS[o].kind, x, y, OPENINGS[o].width, o), OPENINGS[o].outer ? t('Diese Art gehört in eine Außenwand, die lang genug und frei ist.', 'This type belongs in an outer wall that is long enough and free.') : refuse.wall); }
    else if (draw === 'door' || draw === 'window') done(addOpening(design, st.id, draw, x, y, drawing[draw]), refuse.wall);
    else if (draw === 'radiator' || draw === 'floor' || draw === 'dhw') done(addHeater(design, st.id, draw, x, y, lang, draw === 'radiator' ? { size: [drawing.length, 100, drawing.height] } : draw === 'floor' && drawing.spacing ? { spacing: drawing.spacing } : {}), draw === 'floor' && roomAt(st, x, y) ? refuse.floor : refuse.none);
    else if (draw === 'shaft') { change(editBuilding(design, { shaft: { x: Math.round(x * 10) / 10, y: Math.round(y * 10) / 10 } })); select('shaft'); setDraw(null); }
    else if (draw === 'outdoor') { const d = addOutdoor(design, x, y); change((st === ROOF && d && outdoorOnRoof(d, true, { x, y, turns: 0 })) || d); setDraw(null); }
    else if (draw === 'manifold') { const d = addManifold(design, st.id, x, y); setNote(d ? '' : refuse.manifold); if (d) { change(d); setDraw(null); } }
    else if (isFixture(draw)) done(((r) => r && { ...r, design: sizeAc(r.design, r.id) })(addFixture(design, st.id, draw, FIXTURES[draw].name[k], x, y)), FIXTURES[draw].outside ? t('In einen Raum oder außen neben das Haus klicken.', 'Click in a room or outside beside the house.') : refuse.none);
    else if (isItem(draw)) { const r = addItem(design, st.id, draw, ITEM_NAME[draw][lang === 'de' ? 0 : 1], x, y); done(r, refuse.none); }
  };

  const frame = frameOf(b);
  /** Clear spaces on this storey. */
  const allAreas = useMemo(() => (vis.spaces ? spaces(design, sol.net, sol.geo) : []), [vis.spaces, design, sol]);
  const areas = useMemo(() => {
    const z = st === ROOF ? undefined : frame.levels[at];
    return vis.spaces && z !== undefined ? shownSpaces(allAreas, { ...vis, owners: vis.spacesPicked ? picked : null, level: [z, z + st.height] }) : [];
  }, [allAreas, vis.spaces, vis.hideSpaces, vis.spacesPicked, vis.spacesPicked && picked, st, at]);
  /** Outline of what a click would place, or of what is being moved. */
  const ghost = ((): Shape2 | null => {
    if (!mouse) return null;
    const box = (x: number, y: number, l: number, w: number, turns = 0): Shape2 => { const [a, c] = turns % 2 ? [w / 2, l / 2] : [l / 2, w / 2]; return { layer: 'DIM', t: 'poly', close: true, pts: [[x - a, y - c], [x + a, y - c], [x + a, y + c], [x - a, y + c]] }; };
    const [x, y] = mouse;
    const outline = (d: Design, id: string): Shape2 | null => { const w = stairsOf(d).find((q) => q.stair.id === id); return w ? box((w.min[0] + w.max[0]) / 2 + frame.ox, (w.min[1] + w.max[1]) / 2 + frame.oy, w.max[0] - w.min[0], w.max[1] - w.min[1]) : null; };
    const r = roomAt(st, x, y);
    const wall = (size: readonly number[]) => { if (!r) return null; const p = onRoomWall(b, r, x, y, size, 0.03); return box(p.x, p.y, size[0]! / 1000, size[1]! / 1000, p.turns); };
    const free = (size: readonly number[]) => { if (!r) return null; const p = inRoom(b, r, x, y, size); return box(p.x, p.y, size[0]! / 1000, size[1]! / 1000); };
    const part = (kind: FixtureKind, size: readonly [number, number, number], turns: 0 | 1 | 2 | 3) => { const p = seatOf(b, st, kind, x, y, size, turns); return p && box(p.x, p.y, Math.max(0.12, size[0] / 1000), Math.max(0.12, size[1] / 1000), p.turns); };
    const moving = act.current?.mode === 'move' && act.current.moved ? act.current.id : undefined;
    const inWall = (door: boolean, width: number) => {
      const w = wallsOf(b, st).filter((q) => door || q.outer).map((q) => ({ q, d: Math.abs((q.dir ? x : y) - q.at), u: q.dir ? y : x })).filter((q) => q.d < 0.8 && q.u > q.q.from - 0.3 && q.u < q.q.to + 0.3).sort((p, q) => p.d - q.d)[0];
      return w ? box(w.q.dir ? w.q.at : w.u, w.q.dir ? w.u : w.q.at, width, 0.2, w.q.dir) : null;
    };
    const field = (r: number, c: number, up: boolean, size: readonly number[], gap: number): Shape2 => {
      const s = roof?.slopes.map((q) => ({ q, z: q.a * (x - frame.ox) + q.b * (y - frame.oy) + q.c })).sort((p, q) => p.z - q.z)[0]?.q;
      const [l, w] = [(r * (up ? size[0]! : size[1]!) + (r - 1) * gap) / 1000 * (s?.cos ?? 1), (c * (up ? size[1]! : size[0]!) + (c - 1) * gap) / 1000];
      return s?.down[0] ? box(x, y, l, w) : box(x, y, w, l);
    };
    if (moving) {
      const f = b.roof?.solar.find((q) => q.id === moving);
      if (f) return field(f.rows, f.cols, f.upright, f.size, f.gap);
      const w = b.roof?.fittings.find((q) => q.id === moving);
      if (w) return field(1, 1, true, [w.size[1], w.size[0]], 0);
      if (b.stairs?.some((q) => q.id === moving)) { const d = moveTo(design, st.id, moving, x, y); return d && outline(d, moving); }
      const o = st.openings.find((q) => q.id === moving);
      if (o) return inWall(o.kind === 'door' && !(o.type && OPENINGS[o.type].outer), o.width);
      const fx = b.fixtures?.find((q) => q.id === moving);
      if (fx) return part(fx.kind, sizeOf(fx), fx.turns);
      const spot = sol.geo.spots.get(moving);
      if (spot) { const [m, n] = [spot.box.min, spot.box.max]; const [dx, dy] = [x - act.current!.from[0] + frame.ox, y - act.current!.from[1] + frame.oy]; return box((m[0] + n[0]) / 2 + dx, (m[1] + n[1]) / 2 + dy, n[0] - m[0], n[1] - m[1]); }
      if (moving === 'shaft' || moving === 'outdoor' || moving === 'gen') return box(x, y, 0.5, 0.5);
      const item = b.items.find((q) => q.id === moving);
      if (item) return wall(item.size);
      const c = design.circuits.find((q) => moving === `manifold:${q.id}` || q.consumers.some((u) => `${q.id}.${u.id}` === moving));
      if (!c) return null;
      if (moving.startsWith('manifold:')) return wall([manifoldLength(c), 130]);
      const u = c.consumers.find((q) => `${c.id}.${q.id}` === moving)!;
      return c.type === 'dhw' ? free(u.place!.size) : wall(u.place!.size);
    }
    if (!draw || draw === 'room') return null;
    if (draw === 'pv' || draw === 'thermal') return field(drawing.rows, drawing.cols, drawing.upright, MODULE[draw].size, MODULE[draw].gap);
    if (draw === 'roofWindow' || draw === 'chimney' || draw === 'vent') { const q = FITTING[FIT[draw]].size; return field(1, 1, true, [q[1], q[0]], 0); }
    if (draw === 'radiator') return wall([drawing.length, 100]);
    if (draw === 'dhw') return free(TANK);
    if (draw === 'floor') return r && box(r.x + r.l / 2, r.y + r.w / 2, r.l - 0.2, r.w - 0.2);
    if (draw === 'manifold') return wall([900, 130]);
    if (draw === 'shaft') return box(x + 0.4, y, 0.9, 0.3);
    if (draw === 'outdoor') return box(x, y, 1.3, 0.55);
    if (openType(draw)) { const o = OPENINGS[openType(draw)!]; return inWall(o.kind === 'door' && !o.outer, o.width); }
    if (draw === 'door' || draw === 'window') return inWall(draw === 'door', drawing[draw]);
    if (stairType(draw)) { const r = addStair(design, st.id, stairType(draw)!, '', x, y); return r && outline(r.design, r.id); }
    if (isFixture(draw)) return part(draw, FIXTURES[draw].size, draw === 'car' && r && r.l > r.w ? 1 : 0);
    return isItem(draw) ? wall(ITEM_SIZE[draw]) : null;
  })();

  const room = st.rooms.find((r) => r.id === selected) ?? null;
  const edges: [P2, 0 | 1 | 2 | 3][] = room ? [[[room.x + room.l / 2, room.y], 0], [[room.x + room.l, room.y + room.w / 2], 1], [[room.x + room.l / 2, room.y + room.w], 2], [[room.x, room.y + room.w / 2], 3]] : [];
  const drag = (r: HouseRoom, side: 0 | 1 | 2 | 3, p: P2): Rect => {
    const q = held(p);
    if (side === 0) return { x: r.x, y: q[1], l: r.l, w: r.y + r.w - q[1] };
    if (side === 1) return { x: r.x, y: r.y, l: q[0] - r.x, w: r.w };
    if (side === 2) return { x: r.x, y: r.y, l: r.l, w: q[1] - r.y };
    return { x: q[0], y: r.y, l: r.x + r.l - q[0], w: r.w };
  };
  const runOf = (id?: string) => b.services?.runs.find((x) => x.id === id && x.storey === st.id);
  const movable = (id: string) => st === ROOF ? onRoofId(b, id) || (id === 'gen' && !!b.outdoor?.roof) || !!b.fixtures?.some((i) => i.id === id && i.storey === ROOF_ID) : !!runOf(id) || id === 'shaft' || id === 'outdoor' || (id === 'gen' && !!b.outdoor) || id.startsWith('manifold:') || b.items.some((i) => i.id === id) || !!b.fixtures?.some((i) => i.id === id && i.storey === st.id) || !!b.stairs?.some((q) => q.id === id && q.storey === st.id) || st.openings.some((o) => o.id === id) || sol.geo.spots.has(id) || design.circuits.some((c) => c.type !== 'floor' && c.consumers.some((u) => `${c.id}.${u.id}` === id));

  /** The run that is being dragged, at its new place. */
  const dragged = ((): P2[] | null => { const a = act.current; const x = a?.mode === 'move' && a.moved && mouse ? runOf(a.id) : undefined; return x ? x.pts.map((q): P2 => [q[0] + mouse![0] - a!.from[0], q[1] + mouse![1] - a!.from[1]]) : null; })();
  /** The object under the pointer. A radiator below a window or a part in a doorway wins over the opening. */
  const under = (e: React.MouseEvent) => {
    const el = (e.target as Element).closest<SVGElement>('[data-id],[data-edge]');
    if (!el?.classList.contains('grip')) return el;
    return document.elementsFromPoint(e.clientX, e.clientY).map((x) => x.closest<SVGElement>('[data-id]')).find((x) => ['HEATER', 'EQUIPMENT', 'DEVICE'].includes(x?.dataset.layer ?? '')) ?? el;
  };
  const down = (e: React.PointerEvent) => {
    if (e.button === 1) { act.current = { mode: 'pan', from: toPlan(e), px: [e.clientX, e.clientY], moved: false }; e.currentTarget.setPointerCapture(e.pointerId); return; }
    if (e.button) return;
    const p = toPlan(e);
    const el = under(e);
    const id = el?.dataset.id;
    const side = el?.dataset.edge;
    act.current = side !== undefined ? { mode: 'edge', side: Number(side) as 0 | 1 | 2 | 3, from: p, px: [e.clientX, e.clientY], moved: false }
      : draw === 'room' ? { mode: 'room', from: held(p), px: [e.clientX, e.clientY], moved: false }
        : !draw && !trace && !e.ctrlKey && !e.metaKey && id && (id === selected || snap.drag) && movable(id) ? { mode: 'move', id, from: p, px: [e.clientX, e.clientY], moved: false }
          : { mode: 'pan', from: p, px: [e.clientX, e.clientY], ...(id && { id }), moved: false };
    e.currentTarget.setPointerCapture(e.pointerId);
  };
  const move = (e: React.PointerEvent) => {
    const p = toPlan(e);
    setMouse(p);
    const a = act.current;
    if (!a) return;
    if (!a.moved && Math.hypot(e.clientX - a.px[0], e.clientY - a.px[1]) < 4) return;
    a.moved = true;
    if (a.mode === 'pan') setView({ ...v, x: v.x + a.from[0] - p[0], y: v.y + a.from[1] - p[1] });
    else if (a.mode === 'room') { const q = held(p); setRect({ x: Math.min(a.from[0], q[0]), y: Math.min(a.from[1], q[1]), l: Math.abs(q[0] - a.from[0]), w: Math.abs(q[1] - a.from[1]) }); }
    else if (a.mode === 'edge' && room) setRect(drag(room, a.side!, p));
    else redraw((n) => n + 1);
  };
  const up = (e: React.PointerEvent) => {
    const a = act.current;
    act.current = null;
    if (!a || e.button === 1) return;
    const p = toPlan(e);
    if (a.mode === 'room' && a.moved && rect) {
      const r = addRoom(design, st.id, rect, drawing.use, drawing.name.trim() || drawing.fallback);
      setNote(r ? '' : refuse.room);
      if (r) { change(r.design); select(r.id); }
    } else if (a.mode === 'edge' && a.moved && room && rect) { const d = editRoom(design, room.id, rect); setNote(d ? '' : refuse.room); if (d) change(d); }
    else if (a.mode === 'move' && a.moved) {
      // A component of the technical room moves by the same way as the pointer, everything else goes to the wall or place next to it.
      const by: Vec3 = [Math.round((p[0] - a.from[0]) * 100) / 100, Math.round((p[1] - a.from[1]) * 100) / 100, 0];
      const ids = picked.includes(a.id!) ? movables.filter((x) => sol.geo.spots.has(x)) : [a.id!];
      const d = runOf(a.id) ? shiftRuns(design, picked.includes(a.id!) ? picked : [a.id!], by) : sol.geo.spots.has(a.id!) ? arranged(design, sol.geo, ids, (x) => moveBy(x, ids, by)) : moveTo(design, st.id, a.id!, p[0], p[1]);
      setNote(d ? '' : refuse.none);
      if (d) { change(d); if (!picked.includes(a.id!)) select(a.id!); }
    }
    else if (!a.moved) { if (trace) mark(p); else if (draw && draw !== 'room') place(p); else if (!draw) { if ((e.ctrlKey || e.metaKey) && a.id) pick(toggle(design, a.id, picked)); else if (!a.id || a.id !== selected) select(a.id ?? null); } }
    setRect(null);
  };

  const name = (id: string) => (id.startsWith('device:') ? deviceTitle(sol, id, lang) : nameOf(sol, id, lang));
  const chosen = (x: Shape2) => !!x.id && picked.includes(x.id) && x.t !== 'text';
  const bad = useMemo(() => new Set(sol.clashes.flatMap((c) => [c.a, c.b])), [sol]);
  const u = unit();
  const what = trace ? ends.length === 2 ? null : ({
    zero: t('Innere Ecke der Außenwand hinten links anklicken. Sie wird der Nullpunkt des Hauses.', 'Click the inner corner of the outer wall at the back left. It becomes the zero point of the house.'),
    move: ends.length ? t('Ziel anklicken. Hausecken halten den Zeiger fest.', 'Click the target. House corners hold the pointer.') : t('Punkt der Zeichnung anklicken, der verschoben wird.', 'Click the point of the drawing that is moved.'),
    measure: ends.length ? t('Zweiten Punkt der bekannten Länge anklicken.', 'Click the second point of the known length.') : t('Ersten Punkt einer bekannten Länge anklicken, zum Beispiel eine Hausecke.', 'Click the first point of a known length, for example a house corner.'),
    level: ends.length ? t('Zweiten Punkt derselben Wand anklicken.', 'Click the second point of the same wall.') : t('Ersten Punkt einer geraden Wand anklicken.', 'Click the first point of a straight wall.'),
    size: ends.length ? t('Gegenüberliegende innere Ecke anklicken.', 'Click the opposite inner corner.') : t('Eine innere Ecke der Außenwände anklicken.', 'Click one inner corner of the outer walls.'),
  })[trace.tool] : draw && (draw === 'room' ? t(`${drawing.name.trim() || drawing.fallback}: Raum aufziehen. Kanten rasten an Wänden ein. Esc beendet.`, `${drawing.name.trim() || drawing.fallback}: drag the room. Edges snap to walls. Esc ends.`)
    : draw === 'run' ? (ends.length ? t('Nächsten Punkt anklicken. Doppelklick, Eingabetaste oder Rechtsklick legt die Leitung an.', 'Click the next point. Double click, Enter or right click creates the run.') : t('Anfang der Leitung anklicken. Esc beendet.', 'Click the start of the run. Esc ends.'))
    : draw === 'floor' ? t('Räume anklicken, die eine Fußbodenheizung bekommen. Esc beendet.', 'Click the rooms that get floor heating. Esc ends.')
      : draw === 'shaft' ? t('Stelle für die Steigleitungen anklicken. Sie gilt für alle Geschosse.', 'Click the place of the risers. It is the same on all storeys.')
        : draw === 'pv' || draw === 'thermal' || draw === 'roofWindow' || draw === 'chimney' || draw === 'vent' ? t('Stelle auf dem Dach anklicken. Esc beendet.', 'Click a place on the roof. Esc ends.')
        : stairType(draw) ? t('In den Raum klicken, in dem die Treppe beginnt. Sie dreht sich in die passende Lage. Esc beendet.', 'Click in the room where the stair starts. It turns itself to fit. Esc ends.')
        : draw === 'outdoor' ? t('Neben das Haus klicken. Das Gerät stellt sich vor die nächste Außenwand.', 'Click beside the house. The unit goes in front of the nearest outer wall.')
          : isFixture(draw) ? `${FIXTURES[draw].name[lang === 'de' ? 0 : 1]}: ${FIXTURES[draw].mount === 'wall' ? t('neben eine Wand klicken', 'click next to a wall') : t('Platz im Raum anklicken', 'click a place in the room')}${FIXTURES[draw].outside ? t(', auch außen am Haus', ', also outside the house') : ''}. ${t('Esc beendet.', 'Esc ends.')}`
          : draw === 'dhw' ? t('Platz im Raum anklicken. Esc beendet.', 'Click a place in the room. Esc ends.') : t('Neben eine Wand klicken. Esc beendet.', 'Click next to a wall. Esc ends.'));

  return (
    <div className="canvas-wrap">
      <svg ref={svg} className={`schematic floorplan${draw || trace ? ' placing' : ''}`} viewBox={`${v.x} ${v.y} ${v.w} ${v.h}`} role="img" aria-label={`${t('Grundriss', 'Floor plan')} ${st === ROOF ? t('Dach', 'Roof') : st.name}`}
        onPointerDown={down} onPointerMove={move} onPointerUp={up} onPointerLeave={() => setMouse(null)} onContextMenu={(e) => { e.preventDefault(); if (trace) setTrace(null); else if (draw === 'run' && ends.length) { if (ends.length > 1) lay(); else setEnds([]); } else if (draw) setDraw(null); else menuAt(e.clientX, e.clientY, under(e)?.dataset.id ?? null, e.ctrlKey && e.button === 2); }}>
        {st !== ROOF && <rect x={-b.outerWall} y={-b.outerWall} width={b.length + 2 * b.outerWall} height={b.width + 2 * b.outerWall} className={st.rooms.length ? 'site' : 'site empty-site'} />}
        {st !== ROOF && (draw === 'room' || !st.rooms.length) && <g className="metres">{Array.from({ length: Math.floor(b.length) + 1 }, (_, i) => <line key={`x${i}`} x1={i} x2={i} y1={0} y2={b.width} />)}{Array.from({ length: Math.floor(b.width) + 1 }, (_, i) => <line key={`y${i}`} y1={i} y2={i} x1={0} x2={b.length} />)}</g>}
        {plan.shapes.map((x, i) => (
          <g key={i} data-id={x.id} data-layer={x.layer} className={`${chosen(x) ? 'sel' : ''}${x.id && bad.has(x.id) && x.layer !== 'ROOM' ? ' clash' : ''}`} dangerouslySetInnerHTML={{ __html: shapeSvg(x) + (x.id && x.t !== 'text' ? `<title>${name(x.id).replace(/[&<]/g, ' ')}</title>` : '') }} />
        ))}
        <Underlays list={below.list} />
        {trace && traced && <Traced ends={ends} next={mouse && ends.length < 2 ? (trace.tool === 'move' && ends.length ? mouse : spot(mouse)) : null} u={u} />}
        {/* The lines of a door are thin: this surface takes the click. */}
        {!draw && !trace && st.openings.map((o) => <g key={o.id} data-id={o.id} className="grip"><rect x={o.x - (o.dir ? 0.2 : o.width / 2)} y={o.y - (o.dir ? o.width / 2 : 0.2)} width={o.dir ? 0.4 : o.width} height={o.dir ? o.width : 0.4}><title>{name(o.id)}</title></rect></g>)}
        {areas.map((z, i) => <rect key={i} x={z.min[0] + frame.ox} y={z.min[1] + frame.oy} width={z.max[0] - z.min[0]} height={z.max[1] - z.min[1]} fill={SPACE_COLOUR[z.kind]} fillOpacity={z.kind === 'stair' ? 0.1 : 0.18} stroke={SPACE_COLOUR[z.kind]} strokeWidth={(z.kind === 'stair' ? 0.6 : 1.2) * u} pointerEvents="none" />)}
        {(rect ?? null) && <><rect x={rect!.x} y={rect!.y} width={Math.max(0, rect!.l)} height={Math.max(0, rect!.w)} className="draft" /><text x={rect!.x + rect!.l / 2} y={rect!.y + rect!.w / 2} fontSize={16 * u} textAnchor="middle" className="draft-text">{fmt(lang, rect!.l, 1)} × {fmt(lang, rect!.w, 1)} m</text></>}
        {draw === 'run' && ends.length > 0 && <polyline className="draft" style={{ fill: 'none' }} points={[...ends, ...(mouse ? [corner(mouse)] : [])].join(' ')} strokeWidth={2 * u} />}
        {dragged && <polyline className="draft" style={{ fill: 'none' }} points={dragged.join(' ')} strokeWidth={2 * u} />}
        {ghost && ghost.t === 'poly' && <polygon points={ghost.pts.join(' ')} className="draft" />}
        {!draw && !trace && edges.map(([p, side]) => <circle key={side} cx={p[0]} cy={p[1]} r={6 * u} data-edge={side} className="edge" style={{ cursor: side % 2 ? 'ew-resize' : 'ns-resize' }}><title>{t('Wand ziehen', 'Drag the wall')}</title></circle>)}
        {st !== ROOF && !st.rooms.length && !rect && !below.list.length && <text x={b.length / 2} y={b.width / 2} fontSize={16 * u} textAnchor="middle" className="draft-text">{t('Raum wählen und hier aufziehen', 'Choose a room and drag it here')}</text>}
      </svg>
      {trace?.tool === 'measure' && ends.length === 2 && traced && <KnownLength now={Math.hypot(ends[1]![0] - ends[0]![0], ends[1]![1] - ends[0]![1])} cancel={() => setTrace(null)} set={(m) => { const patch = measured(traced.underlay, ends[0]!, ends[1]!, m); if (patch) change(adjust(project, design, traced.underlay.id, patch)); setTrace(null); }} />}
      <StoreyBar />
      {vis.spaces && !draw && st !== ROOF && <SpaceLegend areas={areas} all={allAreas} />}
      {vis.legend && !vis.spaces && !draw && st !== ROOF && <SystemLegend />}
      <div className="canvas-tools"><span className="layers">{(st === ROOF ? [['frame', t('Tragwerk', 'Structure')], ['dims', t('Maße', 'Sizes')]] as const : [['pipes', t('Leitungen', 'Pipes')], ['loops', t('Heizrohr im Boden', 'Floor pipe')], ['devices', t('Feldgeräte', 'Devices')], ['items', t('Geräte', 'Appliances')], ['dims', t('Maße', 'Sizes')]] as const).map(([k, l]) => <button key={k} aria-pressed={show[k]} onClick={() => setPlan({ ...show, [k]: !show[k] })}>{l}</button>)}{TRADES.filter(([k]) => sol.extras.some((x) => x.trade === k && x.storey === at)).map(([k, de, en]) => <button key={k} aria-pressed={show.trades[k] !== false} onClick={() => setPlan({ ...show, trades: { ...show.trades, [k]: show.trades[k] === false } })}>{t(de, en)}</button>)}</span><button onClick={() => setView(null)}>{t('Einpassen', 'Fit')}</button></div>
      {note ? <div className="hint bad" role="alert">{note}</div> : what ? <div className="hint" role="status">{what}</div> : selected && name(selected) !== selected ? <div className="hint">{name(selected)}</div> : null}
    </div>
  );
}

/** Picked points on an imported drawing, and the one the pointer would take next. */
function Traced({ ends, next, u }: { ends: P2[]; next: P2 | null; u: number }) {
  const [a, b] = [ends[0], ends[1] ?? next];
  return <g className="trace">{a && b && <line x1={a[0]} y1={a[1]} x2={b[0]} y2={b[1]} strokeWidth={1.6 * u} />}{ends.map((p, i) => <circle key={i} cx={p[0]} cy={p[1]} r={4 * u} />)}{next && <circle cx={next[0]} cy={next[1]} r={7 * u} strokeWidth={2 * u} className="held" />}</g>;
}

/** Asks for the true distance of two picked points. */
function KnownLength({ now, set, cancel }: { now: number; set: (metres: number) => void; cancel: () => void }) {
  const { t, lang } = useApp();
  const [text, setText] = useState(fmt(lang, now, 3));
  const v = Number(text.replace(',', '.'));
  return <form className="ask" onSubmit={(e) => { e.preventDefault(); if (v > 0) set(v); }}><label>{t('Wahrer Abstand', 'True distance')} <input autoFocus onFocus={(e) => e.target.select()} inputMode="decimal" value={text} onChange={(e) => setText(e.target.value)} aria-invalid={!(v > 0)} /> m</label><button className="primary" disabled={!(v > 0)}>OK</button><button type="button" onClick={cancel}>{t('Abbrechen', 'Cancel')}</button></form>;
}

/** Storeys from top to bottom, like in the house. */
export function StoreyBar({ all }: { all?: boolean }) {
  const { sol, storey, setStorey, vis, setVis, t } = useApp();
  const list = sol.design.building!.storeys.map((s, i) => [s, i] as const).reverse();
  return (
    <div className="storeys" role="tablist" aria-label={t('Geschosse', 'Storeys')}>
      {all && <button role="tab" aria-selected={vis.only === 'house'} onClick={() => setVis({ only: 'house' })}>{t('Ganzes Haus', 'Whole house')}</button>}
      {sol.design.building!.roof && <button role="tab" aria-selected={all ? vis.only === list.length : storey === list.length} onClick={() => { setStorey(list.length); if (all) setVis({ only: list.length }); }}>{t('Dach', 'Roof')}</button>}
      {list.map(([s, i]) => <button key={s.id} role="tab" aria-selected={all ? vis.only === i : storey === i} onClick={() => { setStorey(i); if (all) setVis({ only: i }); }}>{s.name}</button>)}
      {all && <button role="tab" aria-selected={vis.only === 'plant'} onClick={() => setVis({ only: 'plant' })}>{t('Technikraum', 'Plant room')}</button>}
    </div>
  );
}
