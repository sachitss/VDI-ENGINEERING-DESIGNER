import { automatic, boxes, membersOf } from './arrange';
import { removeHouse, roomAt, wallsOf } from './building';
import { devicesOf } from './controls';
import { removeUnderlay, withoutUnused } from './drawing';
import { cloneDesign } from './edit';
import { solve, type Solution } from './engine';
import { dimensionOf, withRoom } from './measure';
import type { Design, FreeProduct, Project } from './model';
import { MATERIALS, OBJECTS } from './objects';
import { linksOf, removeLinks } from './links';
import { LOOP_ID, tanksOf } from './solarLoop';
import { stairsOf } from './stairs';
import { topStorey } from './roof';
import { SYSTEMS, type Library } from './systems';

/**
 * Finds what a project carries without using it. Nothing is removed here by itself: the engineer sees the list first.
 * `leftover` data belong to objects that no longer exist, so the result of the design stays the same without them.
 * `choice` are real objects or old states that are probably not wanted; each one is for the engineer to decide.
 */
export type Leftover = 'solarLoop' | 'override' | 'place' | 'group' | 'dimension' | 'deviceOff' | 'colour' | 'skip' | 'link' | 'underlay' | 'drawing';
export type Choice = 'twin' | 'circuit' | 'consumer' | 'opening' | 'item' | 'storey' | 'revision';
export interface Finding {
  key: string; kind: Leftover | Choice; sure: boolean;
  /** Object, or what is left of it. */
  id: string; name: string;
  /** Size in the project file, bytes. */
  bytes: number;
}

const size = (x: unknown) => new TextEncoder().encode(JSON.stringify(x) ?? '').length;
const same = (a: FreeProduct, b: FreeProduct) => a.product.key === b.product.key && a.product.manufacturer === b.product.manufacturer && (a.angle ?? 0) === (b.angle ?? 0) && (['x', 'y', 'z'] as const).every((k) => Math.abs(a[k] - b[k]) < 0.001) && a.turns === b.turns;

/** Library entries that say the same as the delivered library or name nothing in it. */
function idleColours(l: Library | undefined): string[] {
  const out: string[] = [];
  for (const [id, v] of Object.entries(l?.systems ?? {})) {
    const x = SYSTEMS.find((s) => s.id === id);
    if (!x || ((!v.colour || v.colour.toLowerCase() === x.colour) && (!v.code?.trim() || v.code.trim() === x.code))) out.push(`systems.${id}`);
  }
  for (const [part, list] of [['objects', OBJECTS], ['materials', MATERIALS]] as const) for (const [id, v] of Object.entries(l?.[part] ?? {})) {
    const x = (list as readonly { id: string; colour: string }[]).find((o) => o.id === id);
    if (!x || v.toLowerCase() === x.colour) out.push(`${part}.${id}`);
  }
  return out;
}

export function findings(p: Project, s: Solution): Finding[] {
  const d = p.design;
  const b = d.building;
  const out: Finding[] = [];
  const add = (kind: Finding['kind'], sure: boolean, id: string, name: string, what: unknown) => out.push({ key: `${kind}|${id}`, kind, sure, id, name, bytes: size(what) });

  // ---- Data without an object ----
  const all = b?.controls ? devicesOf({ ...d, building: { ...b, controls: { off: [] } } }, s.net, s.geo).map((x) => x.id) : [];
  // A device that is only switched off keeps its product, in case it comes back.
  const known = new Set([...s.net.components.keys(), ...s.net.pipes.keys(), ...all]);
  for (const [id, o] of Object.entries(d.overrides)) if (!known.has(id) && !(id.startsWith('device:') && !b?.controls)) add('override', true, id, o.product ? `${o.product.manufacturer} ${o.product.name}` : id, o);
  for (const [id, x] of Object.entries(d.places ?? {})) if (!s.net.components.has(id)) add('place', true, id, id, x);
  for (const g of d.groups ?? []) if (!membersOf(d, g.id).some((x) => s.net.components.has(x) || d.free?.some((f) => f.id === x))) add('group', true, g.id, g.name, g);
  if (d.dimensions?.length) { const at = withRoom(d, boxes(d, s.geo)); for (const x of d.dimensions) if (!dimensionOf(x, at)) add('dimension', true, x.id, [x.a, x.b].filter((q) => q && !at.has(q)).join(', '), x); }
  if (d.links) { const made = new Set(linksOf(d, s.net, s.geo, s.sizes).map((x) => x.link.id)); for (const l of d.links) if (!made.has(l.id)) add('link', true, l.id, l.name, l); }
  if (b?.solarLoop && !tanksOf(d).some((x) => x.id === b.solarLoop!.tank)) add('solarLoop', true, LOOP_ID, b.solarLoop.tank, b.solarLoop);
  for (const id of b?.controls?.off ?? []) if (!all.includes(id)) add('deviceOff', true, id, id.replace('device:', ''), id);
  for (const id of idleColours(d.library)) { const [part, k] = id.split('.') as ['systems' | 'objects' | 'materials', string]; add('colour', true, id, k, d.library?.[part]?.[k]); }
  for (const f of b?.roof?.solar ?? []) { const lost = f.skip?.filter((k) => k < 0 || k >= f.rows * f.cols) ?? []; if (f.skip && (lost.length || !f.skip.length)) add('skip', true, f.id, f.name, lost); }

  for (const u of d.underlays ?? []) if (!p.drawings?.some((x) => x.id === u.drawing) || !b?.storeys.some((x) => x.id === u.storey)) add('underlay', true, u.id, p.drawings?.find((x) => x.id === u.drawing)?.file ?? u.drawing, u);
  const kept = new Set(withoutUnused(p).drawings?.map((x) => x.id));
  for (const x of p.drawings ?? []) if (!kept.has(x.id)) add('drawing', true, x.id, `${x.file}, ${x.name}`, x);

  // ---- Objects and old states the engineer decides about ----
  const free = d.free ?? [];
  free.forEach((x, i) => { if (free.slice(0, i).some((y) => same(x, y))) add('twin', false, x.id, `${x.product.manufacturer} ${x.product.name}`, x); });
  for (const c of d.circuits) {
    if (!c.consumers.length) add('circuit', false, c.id, c.name, c);
    if (b) for (const u of c.consumers) if (u.place && !b.storeys.find((q) => q.id === u.place!.storey)?.rooms.some((r) => r.id === u.place!.room)) add('consumer', false, `${c.id}.${u.id}`, u.name, u);
  }
  if (b) {
    for (const st of b.storeys) {
      const walls = wallsOf(b, st);
      for (const o of st.openings) {
        const [at, u] = o.dir ? [o.x, o.y] : [o.y, o.x];
        if (!walls.some((w) => w.dir === o.dir && Math.abs(w.at - at) < 0.06 && u > w.from && u < w.to)) add('opening', false, o.id, st.name, o);
        else if (st.openings.slice(0, st.openings.indexOf(o)).some((q) => q.kind === o.kind && q.dir === o.dir && Math.hypot(q.x - o.x, q.y - o.y) < 0.01)) add('opening', false, o.id, st.name, o);
      }
    }
    b.items.forEach((i, n) => {
      const st = b.storeys.find((q) => q.id === i.storey);
      if (!st || !roomAt(st, i.x, i.y) || b.items.slice(0, n).some((q) => q.kind === i.kind && q.storey === i.storey && Math.hypot(q.x - i.x, q.y - i.y) < 0.01)) add('item', false, i.id, i.name, i);
    });
    (b.fixtures ?? []).forEach((x, n, all) => {
      const st = b.storeys.find((q) => q.id === x.storey);
      const inside = x.x >= 0 && x.y >= 0 && x.x <= b.length && x.y <= b.width;
      if (!st || (inside && !roomAt(st, x.x, x.y)) || all.slice(0, n).some((q) => q.kind === x.kind && q.storey === x.storey && Math.hypot(q.x - x.x, q.y - x.y) < 0.01 && q.z === x.z)) add('item', false, x.id, x.name, x);
    });
    const ways = stairsOf(d);
    for (const x of b.stairs ?? []) if (!ways.some((q) => q.stair.id === x.id)) add('item', false, x.id, x.name, x);
    // Only storeys above the last used one: removing one below would lower the rest of the house.
    if (b.storeys.some((q) => q.rooms.length)) b.storeys.forEach((q, i) => { if (i > topStorey(b) && !q.rooms.length) add('storey', false, q.id, q.name, q); });
  }
  // Approved revisions and the latest one always stay.
  p.revisions.forEach((r, i) => { if (!r.approved && i < p.revisions.length - 1) add('revision', false, String(r.no), `${r.no}${r.note ? `, ${r.note}` : ''}`, r); });
  return out;
}

/** Takes out what was chosen. Unused data that only then become free go as well when `leftovers` is set. Approved revisions are never touched. */
export function purge(p: Project, s: Solution, chosen: ReadonlySet<string>, leftovers = false): { project: Project; removed: Finding[] } {
  let project = p;
  let sol = s;
  const removed: Finding[] = [];
  let take = findings(p, s).filter((x) => chosen.has(x.key));
  // Removing an object can leave data behind, so the second and third look follow the first.
  for (let round = 0; take.length && round < 4; round++) {
    removed.push(...take);
    project = without(project, take);
    sol = solve(project.design);
    take = leftovers ? findings(project, sol).filter((x) => x.sure) : [];
  }
  return { project, removed };
}

function without(p: Project, list: Finding[]): Project {
  const ids = (k: Finding['kind']) => new Set(list.filter((x) => x.kind === k).map((x) => x.id));
  let d: Design = cloneDesign(p.design);
  const gone = ids('override');
  d.overrides = Object.fromEntries(Object.entries(d.overrides).filter(([id]) => !gone.has(id)));
  const places = ids('place');
  if (places.size) d = automatic(d, [...places]);
  const twins = ids('twin');
  if (twins.size) { d.free = d.free!.filter((x) => !twins.has(x.id)); if (!d.free.length) delete d.free; }
  const groups = ids('group');
  if (groups.size) { d.groups = d.groups!.filter((g) => !groups.has(g.id)); if (!d.groups.length) delete d.groups; }
  const dims = ids('dimension');
  if (dims.size) { d.dimensions = d.dimensions!.filter((x) => !dims.has(x.id)); if (!d.dimensions.length) delete d.dimensions; }
  d = removeLinks(d, [...ids('link')]) ?? d;
  for (const id of ids('colour')) { const [part, k] = id.split('.') as ['systems' | 'objects' | 'materials', string]; delete d.library![part]![k]; if (!Object.keys(d.library![part]!).length) delete d.library![part]; }
  if (d.library && !Object.keys(d.library).length) delete d.library;
  for (const id of ids('underlay')) d = removeUnderlay(d, id);
  const drawings = ids('drawing');
  const b = d.building;
  if (b) {
    if (ids('solarLoop').size) delete b.solarLoop;
    const off = ids('deviceOff');
    if (off.size) b.controls!.off = b.controls!.off.filter((x) => !off.has(x));
    for (const f of b.roof?.solar ?? []) if (ids('skip').has(f.id)) { f.skip = f.skip!.filter((k) => k >= 0 && k < f.rows * f.cols); if (!f.skip.length) delete f.skip; }
    const items = ids('item');
    b.items = b.items.filter((x) => !items.has(x.id));
    if (b.fixtures) { b.fixtures = b.fixtures.filter((x) => !items.has(x.id)); if (!b.fixtures.length) delete b.fixtures; }
    if (b.stairs) { b.stairs = b.stairs.filter((x) => !items.has(x.id)); if (!b.stairs.length) delete b.stairs; }
    const openings = ids('opening');
    const storeys = ids('storey');
    for (const st of b.storeys) st.openings = st.openings.filter((x) => !openings.has(x.id));
    b.storeys = b.storeys.filter((x) => !storeys.has(x.id));
    for (const id of ids('consumer')) d = removeHouse(d, id) ?? d;
  }
  const circuits = ids('circuit');
  d.circuits = d.circuits.filter((c) => !circuits.has(c.id));
  const revisions = ids('revision');
  const next: Project = { ...p, design: d, revisions: p.revisions.filter((r) => r.approved || !revisions.has(String(r.no))) };
  if (drawings.size) { next.drawings = p.drawings!.filter((x) => !drawings.has(x.id)); if (!next.drawings.length) delete next.drawings; }
  return next;
}

/** What other programs stumble over. The clean-up leaves it alone because the answer is a decision of the engineer. */
export type Hint = 'errors' | 'clashes' | 'roomName' | 'roomEmpty' | 'placeholder' | 'revision';
export function exchangeHints(p: Project, s: Solution): { kind: Hint; n: number; names: string[] }[] {
  const b = p.design.building;
  const out: ReturnType<typeof exchangeHints> = [];
  const add = (kind: Hint, n: number, names: string[] = []) => { if (n) out.push({ kind, n, names }); };
  add('errors', s.issues.filter((x) => x.severity === 'error').length);
  add('clashes', s.clashes.filter((x) => x.kind === 'hard').length);
  const names = (b?.storeys ?? []).flatMap((x) => x.rooms.map((r) => r.name.trim()));
  const twice = [...new Set(names.filter((x, i) => x && names.indexOf(x) !== i))];
  add('roomName', twice.length, twice);
  add('roomEmpty', names.filter((x) => !x).length);
  add('placeholder', new Set([...s.geo.bodies, ...s.geo.free].filter((x) => !x.detail && x.basis === 'placeholder').map((x) => x.comp)).size);
  if (!p.revisions.length) add('revision', 1);
  return out;
}
