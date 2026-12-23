import type { Clash } from './clash';
import { isMixed, type FlowResult } from './flows';
import { supportOf, type Geometry } from './geometry';
import type { Hydraulics } from './hydraulics';
import type { Design, Network } from './model';
import type { Sizes } from './sizing';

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
export function evaluate(design: Design, net: Network, flows: FlowResult, sizes: Sizes, hyd: Hydraulics, geo: Geometry, clashes: Clash[]): Issue[] {
  const out: Issue[] = [];
  const add = (severity: Severity, area: Issue['area'], code: string, target: string, args: Issue['args'] = {}) => out.push({ severity, area, code, target, args });
  const { plant, circuits, rules, overrides, room } = design;

  if (plant.generatorKw < flows.totalKw) add('error', 'thermal', 'generatorTooSmall', 'gen', { have: f(plant.generatorKw), need: f(flows.totalKw) });
  if (flows.secondaryMass > flows.generatorMass * 1.02) add('warning', 'hydraulics', 'secondaryAbovePrimary', 'sep', { sec: f(flows.secondaryMass, 0), prim: f(flows.generatorMass, 0), t: f(flows.headerSupplyT) });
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
      if (!u.balancing && r.excess > 1) add('warning', 'hydraulics', 'unbalanced', r.id, { name: u.name, dp: f(r.excess) });
    }
    const vr = valveAt >= 0 ? hyd.comps.get(`${c.id}.s.${c.supply[valveAt]!.id}`) : undefined;
    if (vr?.authority !== undefined && vr.authority < rules.minAuthority) add('warning', 'hydraulics', 'lowAuthority', vr.id, { a: f(vr.authority, 2), min: rules.minAuthority });
  }

  for (const c of net.components.values()) {
    const r = hyd.comps.get(c.id);
    if (r && r.dp.value === null) add('warning', 'data', r.dp.source === 'generatorDp' ? 'missingGeneratorDp' : r.dp.source === 'consumerDp' ? 'missingConsumerDp' : 'missingKvs', c.id, { name: c.label });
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
      if (pr.dn && pipeDn && pr.dn.value !== pipeDn) add(c.kind === 'mix3' || c.kind === 'pump' || c.kind === 'balancing' ? 'info' : 'warning', 'assembly', 'dnMismatch', c.id, { product: pr.dn.value, pipe: pipeDn });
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
    const code = c.kind === 'hard' ? 'clash' : c.kind === 'space' ? (c.b === 'room' ? 'spaceRoom' : 'space') : c.distance < 0 ? 'insulationCut' : 'clearance';
    add(c.kind === 'hard' ? 'error' : 'warning', 'geometry', code, c.a, { a: c.a, b: c.b, mm: f(Math.abs(c.distance) * 1000, 0), ...(c.space && { space: c.space }) });
  }
  if (geo.top > room.height) add('error', 'geometry', 'tooHigh', 'hs', { need: f(geo.top, 2), have: room.height });
  if (geo.extent.x + 0.1 > room.length) add('error', 'geometry', 'tooLong', 'hs', { need: f(geo.extent.x + 0.1, 2), have: room.length });
  if (geo.extent.y + 0.8 > room.width) add('warning', 'geometry', 'noAccess', 'hr', { need: f(geo.extent.y + 0.8, 2), have: room.width });
  for (const b of geo.free) if (b.shape.type === 'box') {
    const { min, max } = b.shape;
    const e = 1e-4;
    if (min[0] < -e || min[1] < -e || min[2] < -e || max[0] > room.length + e || max[1] > room.width + e || max[2] > room.height + e) add('error', 'geometry', 'outsideRoom', b.comp);
  }
  for (const x of design.free ?? []) {
    const { status, qa } = x.product.source;
    if (/^(Gesperrt|Veraltet)$/i.test(status)) add('warning', 'data', 'productStatus', x.id, { status });
    if (qa === 'RED') add('warning', 'data', 'productQa', x.id);
    if (!supportOf(room, x)) add('warning', 'geometry', 'unsupported', x.id);
  }
  if (design.free?.length) add('info', 'data', 'freeProducts', design.free[0]!.id, { n: design.free.length });
  const placeholders = [...geo.bodies, ...geo.free].filter((b) => !b.detail && b.basis === 'placeholder').length;
  if (placeholders) add('info', 'data', 'placeholders', 'gen', { n: placeholders });

  const order: Severity[] = ['error', 'warning', 'info'];
  return out.sort((a, b) => order.indexOf(a.severity) - order.indexOf(b.severity));
}
