import { outputOf } from './cascade';
import { curveFindings } from './curves';
import { heatingJoints } from './joints';
import type { Clash } from './clash';
import { hullOf } from './solid';
import { beyond, partBoxes, undrawn } from './parts';
import { isMixed, type FlowResult } from './flows';
import { supportOf, type Geometry } from './geometry';
import { ON_BRANCH, type Hydraulics } from './hydraulics';
import type { Design, Network } from './model';
import type { Sizes } from './sizing';
import { inAttic, noShade, roofOf } from './roof';
import { capacityOf, electricPlan, LINK_MAX, missingFor, poeOf } from './electric';
import { electricOf, FIXTURES, sizeOf } from './fixtures';
import { linksOf } from './links';
import { LOOP_ID, solarLoopOf } from './solarLoop';
import { stairsOf } from './stairs';
import { stringsOf } from './strings';
import { shareOf } from './sun';
import { darkRooms, scheduleOf } from './doors';
import { PARKING, parkingOf } from './garage';
import { OPENINGS, overlap, rangeOf, typeOf } from './openings';
import { roomAt, wallsOf, area, badRooms, frameOf, plantRoom, ROOF_ID } from './building';
import { unitsOf } from './cascade';
import { blockedWalks } from './roofWay';
import { isPlaced } from './house';
import { radiatorOutputs } from './radiator';
import { serviceRules, type ServicePlan } from './services';
import { bareRooms, escapeWays, farFrom, fireDoors, fireRules, waysOut } from './fireSafety';
import { acRooms, acSystems, isRoomAc } from './roomAc';
import { trayLoads } from './trays';
import { airOf } from './servicesPlan';

export type Severity = 'error' | 'warning' | 'info';
export interface Issue {
  /** Stable code; the UI holds the German and English text. */
  code: string;
  severity: Severity;
  area: 'hydraulics' | 'thermal' | 'assembly' | 'data' | 'geometry';
  /** Component or pipe to jump to. */
  target: string;
  args: Record<string, string | number>;
}

/** Loss of a single product above which its size is questioned; a rule of this application, not of a standard. */
const HIGH_LOSS_KPA = 25;

const f = (x: number, d = 1) => Number(x.toFixed(d));

/** Evaluation engine. It only reports; it never changes the design. */
export function evaluate(design: Design, net: Network, flows: FlowResult, sizes: Sizes, hyd: Hydraulics, geo: Geometry, clashes: Clash[], services?: ServicePlan): Issue[] {
  const out: Issue[] = [];
  const add = (severity: Severity, area: Issue['area'], code: string, target: string, args: Issue['args'] = {}) => out.push({ severity, area, code, target, args });
  const { plant, circuits, rules, overrides, room } = design;

  if (outputOf(design) < flows.totalKw) add('error', 'thermal', 'generatorTooSmall', 'gen', { have: f(outputOf(design)), need: f(flows.totalKw) });
  if (flows.secondaryMass > flows.generatorMass * 1.02) add('warning', 'hydraulics', 'secondaryAbovePrimary', 'sep', { sec: f(flows.secondaryMass, 0), prim: f(flows.generatorMass, 0), t: f(flows.headerSupplyT) });
  if (heatingJoints(design.overrides.gen)?.sure === false) add('warning', 'data', 'generatorJoints', 'gen');
  if (!plant.supply.concat(plant.ret).some((x) => x.kind === 'safety')) add('error', 'assembly', 'noSafetyValve', 'gen');
  if (!plant.supply.concat(plant.ret).some((x) => x.kind === 'expansion')) add('error', 'assembly', 'noExpansion', 'gen');
  if (!plant.supply.concat(plant.ret).some((x) => x.kind === 'pump')) add('error', 'assembly', 'noPrimaryPump', 'gen');

  for (const c of circuits) {
    const cf = flows.circuits.get(c.id)!;
    const first = c.consumers[0] ? `${c.id}.${c.consumers[0].id}` : c.id;
    const all = c.supply.concat(c.ret);
    if (c.supplyT <= c.returnT) add('error', 'thermal', 'badTemps', first, { name: c.name });
    if (!cf.supplyReached) add('error', 'thermal', 'supplyNotReached', first, { name: c.name, need: c.supplyT, have: f(flows.headerSupplyT) });
    if (!isMixed(c) && flows.headerSupplyT > c.supplyT + 2) add(c.type === 'floor' ? 'error' : 'warning', 'thermal', 'unmixedTooHot', first, { name: c.name, need: c.supplyT, have: f(flows.headerSupplyT) });
    if (c.type === 'floor' && c.supplyT > 55) add('warning', 'thermal', 'floorHot', first, { name: c.name, t: c.supplyT });
    const pumpAt = c.supply.findIndex((x) => x.kind === 'pump');
    const valveAt = c.supply.findIndex((x) => x.kind === 'mix3');
    const hasPump = all.some((x) => x.kind === 'pump');
    if (!hasPump) add('error', 'assembly', 'noPump', first, { name: c.name });
    if (hasPump && !all.some((x) => x.kind === 'check')) add('warning', 'assembly', 'noCheck', first, { name: c.name });
    if (valveAt >= 0 && !c.ret.some((x) => x.kind === 'bypassTee')) add('error', 'assembly', 'noBypass', `${c.id}.s.${c.supply[valveAt]!.id}`, { name: c.name });
    if (valveAt < 0 && c.ret.some((x) => x.kind === 'bypassTee')) add('error', 'assembly', 'bypassWithoutValve', `${c.id}.r.${c.ret.find((x) => x.kind === 'bypassTee')!.id}`, { name: c.name });
    if (valveAt >= 0 && pumpAt >= 0 && pumpAt < valveAt) add('error', 'assembly', 'pumpBeforeValve', `${c.id}.s.${c.supply[pumpAt]!.id}`, { name: c.name });
    if (!all.some((x) => x.kind === 'strainer')) add('info', 'assembly', 'noStrainer', first, { name: c.name });
    if (c.supply[0]?.kind !== 'shutoff' || c.ret[c.ret.length - 1]?.kind !== 'shutoff') add('warning', 'assembly', 'noShutoff', first, { name: c.name });
    if (c.consumers.length > 1) for (const u of c.consumers) {
      const r = hyd.consumers.get(`${c.id}.${u.id}`)!;
      // A chosen presetting takes the excess instead; settingLow and settingFlow judge it.
      const preset = net.components.has(`${r.id}.cv`) && !!design.overrides[`${r.id}.cv`]?.product && !!design.overrides[`${r.id}.cv`]?.valve?.setting;
      if (!u.balancing && !preset && r.excess > 1) add('warning', 'hydraulics', 'unbalanced', r.id, { name: u.name, dp: f(r.excess) });
    }
    const vr = valveAt >= 0 ? hyd.comps.get(`${c.id}.s.${c.supply[valveAt]!.id}`) : undefined;
    if (vr?.authority !== undefined && vr.authority < rules.minAuthority) add('warning', 'hydraulics', 'lowAuthority', vr.id, { a: f(vr.authority, 2), min: rules.minAuthority });
  }

  for (const x of curveFindings({ design, net, hyd, flows })) add(x.severity, x.code.startsWith('curve') ? 'thermal' : 'hydraulics', x.code, x.target, x.args);

  for (const c of net.components.values()) {
    const r = hyd.comps.get(c.id);
    if (r && r.dp.value === null) add('warning', 'data', r.dp.source === 'generatorDp' ? 'missingGeneratorDp' : r.dp.source === 'indoorDp' ? 'missingUnitDp' : r.dp.source === 'consumerDp' ? 'missingConsumerDp' : 'missingKvs', c.id, { name: c.label });
    const o = overrides[c.id];
    if (o?.reversed && ['pump', 'check', 'mix3', 'strainer', 'flowmeter'].includes(c.kind)) add('error', 'assembly', 'reversed', c.id);
    const pr = o?.product?.props;
    if (o?.product) {
      const { status, qa } = o.product.source;
      if (/^(Gesperrt|Veraltet)$/i.test(status)) add('warning', 'data', 'productStatus', c.id, { status });
      if (qa === 'RED') add('warning', 'data', 'productQa', c.id);
      if (o.product.part === 17) add('info', 'data', 'drinkingWater', c.id);
    }
    if (pr) {
      const pipeDn = sizes.comps.get(c.id);
      if (pr.dn && pipeDn && pr.dn.value !== pipeDn && !ON_BRANCH.has(c.kind)) add(c.kind === 'mix3' || c.kind === 'pump' || c.kind === 'balancing' ? 'info' : 'warning', 'assembly', 'dnMismatch', c.id, { product: pr.dn.value, pipe: pipeDn });
      if (pr.tMax && pr.tMax.value < plant.generatorSupplyT && c.side !== 'r') add('error', 'data', 'tempLimit', c.id, { max: pr.tMax.value, t: plant.generatorSupplyT });
    }
    if (c.kind === 'balancing' && pr?.kvs && r?.kvs?.value && r.kvs.value > pr.kvs.value) add('error', 'hydraulics', 'balancingTooSmall', c.id, { need: f(r.kvs.value, 2), have: pr.kvs.value });
    if (r?.kvs?.quality === 'catalogue' && r.dp.value !== null && r.dp.value > HIGH_LOSS_KPA) add('warning', 'hydraulics', 'highLoss', c.id, { dp: f(r.dp.value), max: HIGH_LOSS_KPA });
    const pump = hyd.pumps.get(c.id);
    if (pump && o?.product?.curve && pump.dp.quality !== 'missing' && !pump.operating?.sufficient) add('error', 'hydraulics', 'pumpTooWeak', c.id, { h: f(pump.headM), v: f(pump.volume, 2) });
  }
  for (const s of hyd.sections.values()) {
    if (sizes.pipes.get(s.id)!.fixed && s.v > rules.maxVelocity) add('warning', 'hydraulics', 'velocity', s.id, { v: f(s.v, 2), max: rules.maxVelocity });
    else if (sizes.pipes.get(s.id)!.fixed && s.gradient > rules.maxGradient) add('warning', 'hydraulics', 'gradient', s.id, { r: f(s.gradient, 0), max: rules.maxGradient });
  }

  for (const c of clashes) {
    const code = c.space === 'edge' ? (c.kind === 'hard' ? 'solarOver' : 'solarEdge') : c.kind === 'hard' ? (c.a.startsWith('roof:') || c.b.startsWith('roof:') ? 'clashRoof' : 'clash') : c.hull ? 'envelopes' : c.kind === 'space' ? (c.b === 'room' ? 'spaceRoom' : 'space') : c.distance < 0 ? 'insulationCut' : 'clearance';
    add(c.kind === 'hard' ? 'error' : 'warning', 'geometry', code, c.a, { a: c.a, b: c.b, mm: f(Math.abs(c.distance) * 1000, 0), ...(c.space && { space: c.space }), ...(c.hull && { open: [c.a, c.b].reduce((k, id) => k + undrawn((design.free?.find((x) => x.id === id) ?? design.overrides[id])?.product?.shape), 0) }) });
  }
  for (const [id, product, hull] of [['gen', design.overrides.gen?.product, design.overrides.gen?.product?.shape?.box] as const, ...(design.free ?? []).filter((x) => x.basis === 'catalogue').map((x) => [x.id, x.product, x.box] as const)]) {
    const parts = hull && partBoxes(product?.shape);
    const off = parts ? beyond(parts, hull) : 0;
    if (off > 50) add('info', 'data', 'envelopeShort', id, { mm: f(off, 0) });
  }
  if (geo.top > room.height) add('error', 'geometry', 'tooHigh', 'hs', { need: f(geo.top, 2), have: room.height });
  if (geo.extent.x + 0.1 > room.length) add('error', 'geometry', 'tooLong', 'hs', { need: f(geo.extent.x + 0.1, 2), have: room.length });
  // With own positions only the headers need the space in front of them.
  const front = design.places ? geo.spots.get('hr')!.box.max[1] : geo.extent.y;
  if (front + (design.building ? 0.7 : 0.8) > room.width) add('warning', 'geometry', 'noAccess', 'hr', { need: f(front + 0.8, 2), have: room.width });
  for (const [id, x] of geo.spots) if (x.own && (x.box.min.some((v) => v < -0.005) || x.box.max[0] > room.length + 0.005 || x.box.max[1] > room.width + 0.005 || x.box.max[2] > room.height + 0.005)) add('warning', 'geometry', 'partOutside', id);
  for (const b of geo.free) {
    const [min, max] = hullOf(b.shape);
    const e = 1e-4;
    if (design.building && !inside(design, min, max)) { add('warning', 'geometry', 'outsideRoom', b.comp); continue; }
    if (design.building) continue;
    if (min[0] < -e || min[1] < -e || min[2] < -e || max[0] > room.length + e || max[1] > room.width + e || max[2] > room.height + e) add('error', 'geometry', 'outsideRoom', b.comp);
  }
  for (const x of design.free ?? []) {
    const { status, qa } = x.product.source;
    if (/^(Gesperrt|Veraltet)$/i.test(status)) add('warning', 'data', 'productStatus', x.id, { status });
    if (qa === 'RED') add('warning', 'data', 'productQa', x.id);
    if (!supportOf(room, x)) add('warning', 'geometry', 'unsupported', x.id);
  }
  if (design.building) { house(design, geo, sizes, add); if (services) serviceChecks(design, services, add); }
  if (design.links?.length) {
    const made = linksOf(design, net, geo, sizes);
    for (const l of design.links) { const r = made.find((x) => x.link.id === l.id); if (!r) add('error', 'geometry', 'linkLost', l.id, { name: l.name }); else if (r.assumed || r.guessed) add('warning', 'data', 'linkAssumed', l.id, { name: l.name }); }
    add('info', 'hydraulics', 'linksLoose', design.links[0]!.id, { n: design.links.length });
  }
  if (design.free?.length) add('info', 'data', 'freeProducts', design.free[0]!.id, { n: design.free.length });
  const placeholders = [...geo.bodies, ...geo.free].filter((b) => !b.detail && b.basis === 'placeholder').length;
  if (placeholders) add('info', 'data', 'placeholders', 'gen', { n: placeholders });

  const order: Severity[] = ['error', 'warning', 'info'];
  return out.sort((a, b) => order.indexOf(a.severity) - order.indexOf(b.severity));
}

/** Above this the floor surface gets warmer than people accept; common limit for occupied areas. */
const FLOOR_MAX_W = 100;

/** Floor of the top storey above the ground from which a building counts as a high-rise in Germany, model building code § 2 (4). */
const HIGH_RISE = 22;

type Add = (severity: Severity, area: Issue['area'], code: string, target: string, args?: Issue['args']) => void;
/** Air, sprinkler and water pipes, trays and their hangers. */
function serviceChecks(d: Design, plan: ServicePlan, add: Add): void {
  const b = d.building!;
  const { levels, ground } = frameOf(b);
  const top = b.storeys.reduce((m, s, i) => (s.rooms.some((r) => !['shaft', 'storage'].includes(r.use)) ? i : m), 0);
  const high = levels[top]! - ground;
  if (high > HIGH_RISE) add('info', 'geometry', 'highRise', b.storeys[top]!.id, { h: f(high, 1), max: HIGH_RISE });
  const runs = b.services?.runs ?? [];
  if (!runs.length) return;
  const rules = serviceRules(b);
  const stuck = plan.hangers.filter((x) => x.blocked);
  if (stuck.length) add('warning', 'geometry', 'hangerBlocked', stuck[0]!.id, { n: stuck.length });
  const heavy = plan.hangers.filter((x) => x.kg > rules.rodKg);
  if (heavy.length) { const worst = heavy.reduce((p, q) => (q.kg > p.kg ? q : p)); add('warning', 'geometry', 'hangerHeavy', worst.id, { n: heavy.length, kg: f(worst.kg, 0), max: rules.rodKg }); }
  const shared = plan.hangers.filter((x) => x.family === 'mixed');
  if (shared.length) add('warning', 'geometry', 'hangerMixed', shared[0]!.id, { n: shared.length });
  // Air speed from flow and section.
  let fast: { id: string; v: number } | null = null; let many = 0;
  for (const x of runs) {
    if (!x.flow || (x.shape !== 'duct' && x.shape !== 'round')) continue;
    const v = x.flow / 3600 / (x.shape === 'round' ? Math.PI * (x.size[0] / 2000) ** 2 : (x.size[0] * x.size[1]) / 1e6);
    if (v <= rules.mainSpeed * 1.35) continue;
    many++;
    if (!fast || v > fast.v) fast = { id: x.id, v };
  }
  if (fast) add('warning', 'hydraulics', 'airFast', fast.id, { n: many, v: f(fast.v, 1), max: f(rules.mainSpeed * 1.35, 1) });
  // Rooms without a sprinkler where the storey has some, and rooms that need air but have no outlet.
  const at = (s: string, kinds: string[]) => new Set((b.fixtures ?? []).filter((x) => x.storey === s && kinds.includes(x.kind)).map((x) => roomAt(b.storeys.find((q) => q.id === s)!, x.x, x.y)?.id));
  const dry: string[] = []; const stale: string[] = []; let dryId = ''; let staleId = '';
  for (const s of b.storeys) {
    const wet = at(s.id, ['sprinkler']);
    const air = at(s.id, ['airSupply', 'airExtract']);
    for (const r of s.rooms) {
      if (wet.size && !wet.has(r.id)) { dryId ||= r.id; dry.push(r.name); }
      if (air.size && !air.has(r.id) && airOf(r, rules).extract > 0) { staleId ||= r.id; stale.push(r.name); }
    }
  }
  if (dry.length) add('info', 'geometry', 'roomsDry', dryId, { n: dry.length, name: dry[0]! });
  if (stale.length) add('warning', 'geometry', 'roomsStale', staleId, { n: stale.length, name: stale[0]! });
  if (plan.seals.length) add('info', 'geometry', 'sealsOpen', plan.seals[0]!.id, { n: plan.seals.length });
  const full = [...trayLoads(b, electricPlan(d), rules.trayFill)].filter(([, x]) => x.percent > rules.trayFill).sort((p, q) => q[1].percent - p[1].percent);
  if (full.length) add('warning', 'geometry', 'trayFull', full[0]![0], { n: full.length, name: runs.find((x) => x.id === full[0]![0])!.name, p: f(full[0]![1].percent, 0), limit: rules.trayFill });
  add('info', 'geometry', 'serviceLimits', runs[0]!.id);
}

/** Room AC: size, controller, outdoor units. */
function climate(d: Design, rooms: ReturnType<typeof acRooms>, heated: Set<string>, add: Add) {
  const b = d.building!;
  const own = rooms.filter((x) => x.units);
  if (!own.length) return;
  const few = own.filter((x) => x.cool < x.load - 0.05);
  if (few.length) add('warning', 'thermal', 'acSmall', few[0]!.room.id, { n: few.length, name: few[0]!.room.name, have: f(few[0]!.cool, 1), need: f(few[0]!.load, 1) });
  const bare = own.filter((x) => !x.controller);
  if (bare.length) add('warning', 'data', 'acControl', bare[0]!.room.id, { n: bare.length, name: bare[0]!.room.name });
  const systems = acSystems(b);
  const out = b.fixtures!.filter((x) => x.kind === 'acOutdoor').reduce((m, x) => m + (x.cool ?? 0), 0);
  const need = systems.reduce((m, x) => m + x.kw, 0) * serviceRules(b).coolShare;
  if (out < need - 0.05) add('warning', 'thermal', 'acOutside', b.fixtures!.find((x) => isRoomAc(x.kind))!.id, { have: f(out, 1), need: f(need, 1) });
  const warm = own.filter((x) => x.room.demand > 0 && !heated.has(x.room.id) && x.heat >= (area(x.room) * x.room.demand) / 1000);
  if (warm.length) add('info', 'thermal', 'acHeats', warm[0]!.room.id, { n: warm.length, kw: f(warm.reduce((m, x) => m + (area(x.room) * x.room.demand) / 1000, 0), 1) });
  add('info', 'thermal', 'acLimits', 'hvac');
}
/** Escape routes, extinguishers, detectors and doors of the fire safety layout. */
function fireSafe(d: Design, add: Add) {
  const b = d.building!;
  const rules = fireRules(b);
  const bare: { id: string; name: string }[] = [];
  b.storeys.forEach((s, i) => {
    if (!s.rooms.length) return;
    const ways = escapeWays(d, i);
    const none = ways.filter((x) => !x.exit);
    if (none.length) add('error', 'geometry', 'escapeNone', none[0]!.room.id, { n: none.length, name: none[0]!.room.name, storey: s.name });
    const long = ways.filter((x) => x.exit && x.length > rules.route).sort((p, q) => q.length - p.length);
    if (long.length) add('warning', 'geometry', 'escapeLong', long[0]!.room.id, { n: long.length, name: long[0]!.room.name, storey: s.name, m: f(long[0]!.length, 1), limit: rules.route });
    if (ways.length > none.length && waysOut(d, i) < 2) add('warning', 'geometry', 'escapeOne', s.id, { storey: s.name });
    const { far, room } = farFrom(d, i, 'extinguisher');
    if (room && (!Number.isFinite(far) || far > rules.extinguisher)) add('warning', 'geometry', Number.isFinite(far) && far >= 0 ? 'extFar' : 'extNone', room.id, { storey: s.name, name: room.name, m: Number.isFinite(far) ? f(far, 1) : 0, limit: rules.extinguisher });
    bare.push(...bareRooms(b, s));
  });
  if (bare.length) add('warning', 'geometry', 'detectorBare', bare[0]!.id, { n: bare.length, name: bare[0]!.name });
  const plain = fireDoors(b).filter((x) => !x.o.fire);
  if (plain.length) add('warning', 'data', 'fireDoor', plain[0]!.o.id, { n: plain.length });
  add('info', 'geometry', 'fireLimits', 'firesafe');
}

/** Free products in a building have to stand in one of its rooms or outside. */
function inside(d: Design, min: readonly number[], max: readonly number[]): boolean {
  const b = d.building!;
  const f = frameOf(b);
  const [x0, x1, y0, y1] = [min[0]! + f.ox, max[0]! + f.ox, min[1]! + f.oy, max[1]! + f.oy];
  if (inAttic(d, min, max)) return true;
  if (x1 < 0 || y1 < 0 || x0 > b.length || y0 > b.width) return true;
  return b.storeys.some((s, i) => min[2]! > f.levels[i]! - 0.01 && max[2]! < f.levels[i]! + s.height + 0.01 && s.rooms.some((r) => x0 >= r.x - 0.01 && y0 >= r.y - 0.01 && x1 <= r.x + r.l + 0.01 && y1 <= r.y + r.w + 0.01));
}

function house(d: Design, geo: Geometry, sizes: Sizes, add: (severity: Severity, area: Issue['area'], code: string, target: string, args?: Issue['args']) => void) {
  const b = d.building!;
  const placed = d.circuits.flatMap((c) => c.consumers.filter((u) => u.place).map((u) => ({ c, u, id: `${c.id}.${u.id}` })));
  if (!plantRoom(b)) add(placed.length ? 'error' : 'info', 'geometry', 'noPlantRoom', 'gen');
  const home = plantRoom(b);
  // Reversible room AC units heat the rooms that have no radiator.
  const cooled = acRooms(b);
  const warm = new Map(cooled.map((x) => [x.room.id, x.heat]));
  const cold: { id: string; name: string; kw: number }[] = [];
  for (const s of b.storeys) {
    for (const id of badRooms(b, s)) add('error', 'geometry', 'roomOverlap', id, { name: s.rooms.find((r) => r.id === id)!.name });
    for (const r of s.rooms) if (r.demand > 0 && !placed.some((x) => x.u.place!.room === r.id) && !(warm.get(r.id)! >= area(r) * r.demand / 1000)) cold.push({ id: r.id, name: r.name, kw: area(r) * r.demand / 1000 });
  }
  // Many rooms of a large building become one message with the sum.
  if (cold.length > 8) add('warning', 'thermal', 'roomsCold', cold[0]!.id, { n: cold.length, kw: f(cold.reduce((s, x) => s + x.kw, 0), 1) });
  else for (const x of cold) add('warning', 'thermal', 'roomCold', x.id, { name: x.name, kw: f(x.kw, 2) });
  climate(d, cooled, new Set(placed.map((x) => x.u.place!.room)), add);
  if (b.fire) fireSafe(d, add);
  if (!b.shaft && home && placed.some((x) => x.u.place!.storey !== b.storeys[home.storey]!.id)) add('error', 'geometry', 'noShaft', 'gen');
  for (const c of d.circuits) {
    if (c.type !== 'floor' || !isPlaced(d, c)) continue;
    if (!c.manifold) add('error', 'geometry', 'noManifold', `circuit:${c.id}`, { name: c.name });
    if (!c.supply.some((x) => x.kind === 'limiter')) add('warning', 'assembly', 'noLimiter', `${c.id}.${c.consumers[0]!.id}`, { name: c.name });
  }
  const split: { id: string; name: string; m: number; k: number }[] = [];
  for (const { c, u, id } of placed) {
    const p = u.place!;
    const s = b.storeys.find((x) => x.id === p.storey);
    const r = s?.rooms.find((x) => x.id === p.room);
    if (!s || !r) continue;
    if (c.type === 'floor') {
      const q = (u.loadKw * 1000) / area(r);
      if (q > FLOOR_MAX_W) add('warning', 'thermal', 'floorDense', id, { name: u.name, q: f(q, 0), max: FLOOR_MAX_W });
      const loop = geo.house?.loops.get(id);
      if (loop && loop.count > 1) split.push({ id, name: u.name, m: loop.length, k: loop.count });
    }
    if (c.type === 'radiator') {
      const len = p.size[0] / 1000;
      if (len > (p.turns % 2 ? r.w : r.l) - b.innerWall) add('error', 'geometry', 'heatersClash', id, { name: u.name });
      if (s.openings.some((o) => o.kind === 'door' && (o.dir === 1) === (p.turns % 2 === 1) && Math.abs((o.dir ? o.x - p.x : o.y - p.y)) < 0.3 && Math.abs(o.dir ? o.y - p.y : o.x - p.x) < (len + o.width) / 2)) add('error', 'geometry', 'heaterAtDoor', id, { name: u.name });
    }
  }
  if (split.length > 8) add('info', 'hydraulics', 'loopsSplit', split[0]!.id, { n: split.length, k: split.reduce((s, x) => s + x.k, 0) });
  else for (const x of split) add('info', 'hydraulics', 'loopSplit', x.id, { name: x.name, m: f(x.m, 0), k: x.k });
  for (const [id, r] of radiatorOutputs(d)) if (r.gives < r.needs * 0.97) add('warning', 'thermal', 'radiatorWeak', id, { name: r.name, q: f(r.gives, 0), need: f(r.needs, 0), s: r.supplyT, r: r.returnT });
  const bare = placed.filter((x) => (x.c.type === 'radiator' || x.c.type === 'floor') && !x.u.valve);
  if (bare.length) add('warning', 'assembly', 'noZoneValve', bare[0]!.id, { k: bare.length });
  if (placed.length && !b.controls) add('info', 'assembly', 'noControls', 'gen');
  for (const id of geo.house?.forced ?? []) add('error', 'geometry', 'noRoute', id);
  const n = geo.house?.passes ?? [];
  if (n.length) add('info', 'geometry', 'passes', n[0]!.pipe, { walls: n.filter((x) => x.through !== 'floor').length, floors: n.filter((x) => x.through === 'floor').length });
  if (b.stairs?.length) {
    const list = stairsOf(d);
    const { ox, oy } = frameOf(b);
    add('info', 'geometry', 'stairStatics', b.stairs[0]!.id);
    for (const s of b.stairs) if (!list.some((x) => x.stair.id === s.id)) add('error', 'geometry', 'stairLost', s.id, { name: s.name });
    for (const x of list) {
      for (const p of x.problems) add(['outside', 'wall', 'hole', 'top'].includes(p.code) ? 'error' : p.code === 'pace' ? 'info' : 'warning', 'geometry', 'stair', x.stair.id, { name: x.stair.name, code: p.code, have: p.have, need: p.need });
      const h = x.hole;
      const up = b.storeys[x.to];
      if (h && up) for (const c of d.circuits) if (c.type === 'floor') for (const u of c.consumers) {
        const r = u.place && up.rooms.find((q) => q.id === u.place!.room);
        if (r && h.min[0] + ox < r.x + r.l && h.max[0] + ox > r.x && h.min[1] + oy < r.y + r.w && h.max[1] + oy > r.y) add('warning', 'geometry', 'stairFloor', x.stair.id, { name: x.stair.name, room: r.name });
      }
    }
    b.storeys.forEach((s, i) => { if (b.storeys[i + 1]?.rooms.length && s.rooms.length && !list.some((x) => x.from === i)) add('info', 'geometry', 'stairMissing', s.id, { name: s.name }); });
  }
  const el = electricPlan(d);
  if (el) {
    const all = b.fixtures!;
    // A gate drive works with its own control; the link to an automation station is optional.
    for (const o of el.orphans) if (o.parts.some((x) => x.kind !== 'gateDrive')) add('warning', 'data', 'noHub', o.parts[0]!.id, { hub: o.hub, n: o.parts.length });
    for (const c of el.circuits) for (const p of c.problems) add(p === 'drop' ? 'warning' : 'error', 'data', 'circuit', `elt:${c.key}`, { name: c.name, p, a: c.amps, mm2: String(c.mm2), iz: f(c.capacity, 1), i: f(c.current, 1), drop: f(c.drop, 1), limit: f(c.limit, 1), far: f(c.far, 0) });
    const blank = el.circuits.filter((c) => c.unknown);
    if (blank.length) add('info', 'data', 'loadUnknown', blank[0]!.parts.find((x) => !x.watts)!.id, { n: blank.reduce((s, c) => s + c.unknown, 0) });
    for (const l of el.links) if (l.net === 'data' && l.length > LINK_MAX) add('error', 'data', 'linkLong', `net:${l.part.id}`, { name: l.part.name, m: f(l.length, 0) });
    for (const x of all) {
      if (x.storey === ROOF_ID && b.roof?.type === 'flat') continue;
      const s = b.storeys.find((q) => q.id === x.storey);
      const t = FIXTURES[x.kind];
      const inside = x.x >= 0 && x.y >= 0 && x.x <= b.length && x.y <= b.width;
      if (!s || (inside && !roomAt(s, x.x, x.y))) { add('warning', 'geometry', 'fixtureLost', x.id, { name: x.name }); continue; }
      if (t.mount === 'wall' && inside && !wallsOf(b, s).some((w) => { const [u, v] = w.dir ? [x.y, x.x] : [x.x, x.y]; return u > w.from - 0.05 && u < w.to + 0.05 && Math.abs(v - w.at) < sizeOf(x)[1] / 2000 + b.innerWall / 2 + 0.06; })) add('warning', 'geometry', 'fixtureOff', x.id, { name: x.name });
    }
    for (const c of capacityOf(d)) for (const k of ['AI', 'AO', 'DI', 'DO'] as const) { const has = c.has?.[k]; if (has !== null && has !== undefined && has < c.need[k]) add('error', 'data', 'ioShort', c.station.id, { name: c.station.name, k, need: c.need[k], has }); }
    for (const id of electricOf(b).functions) { const m = missingFor(d, id); if (m.length) add('warning', 'data', 'functionParts', 'electric', { id, kinds: m.map((q) => q[0]!).join(',') }); }
    const poe = poeOf(d);
    const budget = electricOf(b).poe;
    if (budget !== null && poe.watts > budget) add('error', 'data', 'poeShort', all.find((x) => x.kind === 'rack')?.id ?? 'electric', { need: f(poe.watts, 0), has: budget });
    const bare = b.storeys.flatMap((s) => s.rooms.filter((r) => (r.use === 'bedroom' || r.use === 'hall') && !all.some((x) => (x.kind === 'smoke' || x.kind === 'fireDetector') && x.storey === s.id && roomAt(s, x.x, x.y)?.id === r.id)));
    if (bare.length) add('info', 'data', 'smokeMissing', bare[0]!.id, { n: bare.length });
    if (el.circuits.length) add('info', 'data', 'electricLimits', 'electric');
  }
  for (const x of parkingOf(d)) {
    if (x.width < x.need - 0.005) add('warning', 'geometry', 'carTight', x.id, { name: x.name, have: f(x.width, 2), need: f(x.need, 2), side: 0 });
    if (x.length < PARKING.length - 0.005) add('warning', 'geometry', 'carTight', x.id, { name: x.name, have: f(x.length, 2), need: f(PARKING.length, 2), side: 1 });
  }
  const rows = scheduleOf(b);
  for (const [i, x] of rows.entries()) {
    const other = rows.slice(i + 1).find((q) => q.storey === x.storey && overlap(q.o, x.o));
    if (other) add('error', 'geometry', 'openingOverlap', x.o.id, { a: x.no, b: other.no });
    if (x.sill + x.height > x.storey.height + 0.005) add('error', 'geometry', 'openingHigh', x.o.id, { no: x.no, head: f(x.sill + x.height, 2), h: f(x.storey.height, 2) });
    if (OPENINGS[typeOf(x.o)].outer && !x.outer) add('warning', 'geometry', 'openingInner', x.o.id, { no: x.no });
  }
  const dark = darkRooms(b);
  if (dark.length && b.storeys.some((s) => s.openings.some((o) => o.kind === 'window'))) add('info', 'geometry', 'daylight', dark[0]!.room.id, { n: dark.length, name: dark[0]!.room.name, have: f(dark[0]!.have, 1), need: f(dark[0]!.need, 1) });
  const loop = solarLoopOf(d, geo, sizes);
  if (loop?.gap) add('error', 'geometry', 'loopGap', LOOP_ID, { gap: loop.gap });
  else if (loop) {
    if (loop.tooFast) add('warning', 'hydraulics', 'loopFast', LOOP_ID, { dn: loop.size.dn, v: f(loop.v, 2), pa: f(loop.gradient, 0) });
    if (loop.missing.length) add('warning', 'data', 'loopLoss', LOOP_ID, { n: loop.missing.length });
    if (loop.fields.length > 1) add('info', 'hydraulics', 'loopFields', LOOP_ID, { n: loop.fields.length });
    add('info', 'hydraulics', 'loopLimits', LOOP_ID);
  }
  const roof = roofOf(d);
  if (roof) {
    add('info', 'geometry', 'roofStatics', 'roof');
    // In an open storey the top of a door or window has to stay below the slopes.
    if (roof.roof.open) for (const o of b.storeys[roof.storey]!.openings) {
      const { ox, oy } = frameOf(b);
      const top = roof.floor + rangeOf(o)[1];
      const end = (k: 1 | -1) => roof.under(Math.min(b.length, Math.max(0, o.x + (o.dir ? 0 : (k * o.width) / 2))) - ox, Math.min(b.width, Math.max(0, o.y + (o.dir ? (k * o.width) / 2 : 0))) - oy) ?? top;
      if (Math.min(end(1), end(-1)) < top - 0.01) add('warning', 'geometry', 'openingRoof', o.id, { cm: f((top - Math.min(end(1), end(-1))) * 100, 0) });
    }
    for (const x of blockedWalks(d, geo)) add('warning', 'geometry', 'walkBlocked', x.by, { no: x.walk + 1, name: roof.solar.find((q) => q.field.id === x.by)?.field.name ?? b.fixtures?.find((q) => q.id === x.by)?.name ?? roof.fittings.find((q) => q.item.id === x.by)?.item.name ?? d.plant.generatorName });
    if (b.outdoor?.roof || b.fixtures?.some((x) => x.storey === ROOF_ID)) add('info', 'geometry', 'roofPlant', 'roofplant', { n: (b.outdoor?.roof ? unitsOf(d) : 0) + (b.fixtures ?? []).filter((x) => x.storey === ROOF_ID && x.kind === 'airUnit').length });
    const hot = roof.solar.filter((x) => x.field.kind === 'thermal');
    if (hot.length && !b.solarLoop) add('info', 'hydraulics', 'solarLoose', hot[0]!.field.id);
    const site = b.site;
    if (roof.solar.length && !site) add('info', 'data', 'siteMissing', roof.solar[0]!.field.id);
    for (const x of roof.solar) {
      if (site) { const share = shareOf(site, x.tilt, x.azimuth); if (share < 0.75) add('info', 'geometry', 'solarAway', x.field.id, { name: x.field.name, share: Math.round(share * 100), azimuth: Math.round(x.azimuth), best: site.lat < 0 ? 0 : 180 }); }
      if (x.field.rows > 1 && x.field.tilt > 0 && roof.slopes[x.slope]!.pitch <= 10) { const need = noShade(x.field, roof.roof, site); if (need === null || need > x.field.rowGap + 0.01) add('warning', 'geometry', 'rowShade', x.field.id, { name: x.field.name, have: x.field.rowGap, need: need === null ? 0 : Math.ceil(need * 100) / 100, south: site && site.lat < 0 ? 1 : 0 }); }
    }
    const pv = roof.roof.electric && stringsOf(d);
    if (pv) {
      if (pv.limits.missing.length) add('info', 'data', 'stringData', 'solar', { n: pv.limits.missing.length });
      for (const s of pv.strings) if (s.state === 'high' || s.state === 'low') add(s.state === 'high' ? 'error' : 'warning', 'geometry', s.state === 'high' ? 'stringHigh' : 'stringLow', 'solar', { no: s.no, n: s.modules.length, max: pv.limits.max ?? 0, min: pv.limits.min ?? 0 });
      if (pv.e.mpps !== null && pv.limits.parallel !== null && pv.strings.length > pv.e.mpps * pv.limits.parallel) add('warning', 'geometry', 'stringMany', 'solar', { n: pv.strings.length, max: pv.e.mpps * pv.limits.parallel });
    }
    for (const x of roof.solar) if (x.field.rated === null) add('info', 'data', 'solarRated', x.field.id);
  }
  if (b.outdoor && geo.house) add('info', 'geometry', 'outdoorFrost', 'gen');
}
