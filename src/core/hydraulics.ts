import { G } from './fluid';
import type { FlowResult } from './flows';
import type { Geometry } from './geometry';
import { LOOP } from './house';
import type { Component, Design, Network, Quality, Value } from './model';
import { KVS_SERIES, ROUGHNESS } from './pipes';
import { flowState, type FlowState, type Sizes } from './sizing';

/** Generic loss coefficients. They are estimates until a product or a user value replaces them. */
export const GENERIC_ZETA: Partial<Record<Component['kind'], number>> = {
  shutoff: 0.2, strainer: 4, check: 3.5, sensor: 0.1, safety: 0, expansion: 0, bypassTee: 0.3, limiter: 0, vent: 0, drain: 0, gauge: 0, airSep: 2, separator: 1.5, headerS: 1, headerR: 1,
};
/** Parts that sit on a branch of the pipe. The circuit does not flow through them, so their kvs and nominal size belong to the branch. */
export const ON_BRANCH: ReadonlySet<Component['kind']> = new Set(['safety', 'expansion', 'gauge', 'vent', 'drain', 'limiter']);
export const ELBOW_ZETA = 0.5;
export const TEE_ZETA = { run: 0.3, branch: 1.3 };
/** Minimum pressure drop at a fully open balancing valve so that its flow can be measured. */
export const BALANCING_MIN_KPA = 3;
export const MIXING_MIN_KPA = 3;

/** Control valve of a single consumer: common design value until a product or a kvs is given. */
export const ZONE_VALVE_KPA = 4;

export const DARCY = 'Darcy-Weisbach, Colebrook-White';

export interface SectionResult extends FlowState {
  id: string; mass: number; t: number; dn: number; di: number; length: number; elbows: number;
  friction: number; local: number; dp: number; quality: Quality;
}
export interface CompResult { id: string; volume: number; dn: number; dp: Value; kvs: Value | null; zeta: number | null; authority?: number }
export interface ConsumerResult { id: string; circuit: string; mass: number; volume: number; loop: Value; excess: number; balancingDp: number | null; balancingKv: number | null }
export interface PumpResult {
  id: string; circuit: string | null; volume: number;
  /** Required head in kPa; quality is "missing" if a loss in the critical loop is unknown. */
  dp: Value; headM: number; critical: string | null; missing: string[];
  operating?: { volume: number; headM: number; sufficient: boolean };
}
export interface Hydraulics {
  sections: Map<string, SectionResult>;
  comps: Map<string, CompResult>;
  consumers: Map<string, ConsumerResult>;
  pumps: Map<string, PumpResult>;
}

const rank: Quality[] = ['input', 'catalogue', 'calculated', 'estimate', 'missing'];
export const worst = (qs: Quality[]): Quality => qs.reduce((a, b) => (rank.indexOf(b) > rank.indexOf(a) ? b : a), 'calculated' as Quality);

/** kPa for a flow in m³/h through a valve with the given kv. */
export const kvLoss = (v: number, kv: number, rho: number): number => (kv > 0 ? 100 * (v / kv) ** 2 * (rho / 1000) : Infinity);
export const kvFor = (v: number, dpKpa: number, rho: number): number => v * Math.sqrt((100 / dpKpa) * (rho / 1000));

/** Loss of the heating pipes in the floor: friction only, from the length that the area and the pipe spacing give. */
function loopLoss(design: Design, geo: Geometry, id: string, s: { mass: number; t: number }): Value | null {
  const loop = geo.house?.loops.get(id);
  if (loop) {
    const f = flowState(s.mass / loop.count, s.t, LOOP.id, LOOP.roughness);
    return { value: (f.gradient * loop.length) / loop.count / 1000, quality: 'calculated', source: DARCY };
  }
  // A radiator or a tank in the building without product data: a small generic loss, marked as an estimate.
  const u = design.circuits.find((c) => id.startsWith(`${c.id}.`));
  const p = u?.consumers.find((x) => `${u.id}.${x.id}` === id)?.place;
  return p && u!.type === 'radiator' ? { value: 1, quality: 'estimate', source: 'generic' } : null;
}

export function solveHydraulics(design: Design, net: Network, flows: FlowResult, sizes: Sizes, geo: Geometry): Hydraulics {
  const { rules, overrides, plant, circuits } = design;
  const k = ROUGHNESS[rules.material];

  const sections: Hydraulics['sections'] = new Map();
  for (const p of net.pipes.values()) {
    const f = flows.pipes.get(p.id)!;
    const size = sizes.pipes.get(p.id)!.size;
    const s = flowState(f.mass, f.t, size.id, k);
    const m = geo.measured.get(p.id);
    const length = (p.length ?? 0) + (m?.length ?? 0);
    const elbows = p.elbows + (m?.elbows ?? 0);
    const friction = (s.gradient * length) / 1000;
    const local = (elbows * ELBOW_ZETA * (s.rho / 2) * s.v ** 2) / 1000;
    sections.set(p.id, { ...s, id: p.id, mass: f.mass, t: f.t, dn: size.dn, di: size.id, length, elbows, friction, local, dp: friction + local, quality: elbows ? 'estimate' : 'calculated' });
  }

  // Reference section per component: the connected pipe with the largest flow.
  const ref = new Map<string, SectionResult>();
  for (const p of net.pipes.values()) {
    const s = sections.get(p.id)!;
    for (const c of [p.from.c, p.to.c]) if (!ref.has(c) || s.mass > ref.get(c)!.mass) ref.set(c, s);
  }

  const comps: Hydraulics['comps'] = new Map();
  const missing = (source: string): Value => ({ value: null, quality: 'missing', source });
  for (const c of net.components.values()) {
    const s = ref.get(c.id);
    if (!s) continue;
    const o = overrides[c.id];
    const pr = o?.product?.props;
    const base = { id: c.id, volume: s.volume, dn: pr?.dn?.value ?? s.dn };
    const byKvs = (kvs: number, quality: Quality, source: string): CompResult =>
      ({ ...base, zeta: null, kvs: { value: kvs, quality, source }, dp: { value: kvLoss(s.volume, kvs, s.rho), quality: 'calculated', source: 'kv' } });
    const byZeta = (z: number, quality: Quality, source: string): CompResult =>
      ({ ...base, zeta: z, kvs: null, dp: { value: (z * (s.rho / 2) * s.v ** 2) / 1000, quality, source } });

    // Hangs between supply and return: closed in the design point and never in the way of the flow.
    if (c.kind === 'relief') comps.set(c.id, { ...base, zeta: null, kvs: null, dp: { value: 0, quality: 'calculated', source: 'closed' } });
    else if (ON_BRANCH.has(c.kind) && !(o?.kvs || o?.zeta !== undefined || o?.dpKpa !== undefined)) comps.set(c.id, { ...base, zeta: null, kvs: null, dp: { value: 0, quality: 'calculated', source: 'branch' } });
    else if (o?.kvs) comps.set(c.id, byKvs(o.kvs, 'input', 'user'));
    else if (o?.zeta !== undefined) comps.set(c.id, byZeta(o.zeta, 'calculated', 'user ζ'));
    else if (o?.dpKpa !== undefined) comps.set(c.id, { ...base, zeta: null, kvs: null, dp: { value: o.dpKpa, quality: 'input', source: 'user' } });
    else if (pr?.kvs && c.kind !== 'balancing') comps.set(c.id, byKvs(pr.kvs.value, 'catalogue', 'VDI 3805'));
    else if (pr?.zeta) comps.set(c.id, byZeta(pr.zeta.value, 'calculated', 'VDI 3805 ζ'));
    else if (c.kind === 'generator') comps.set(c.id, { ...base, zeta: null, kvs: null, dp: plant.generatorDpKpa === null ? missing('generatorDp') : { value: plant.generatorDpKpa, quality: 'input', source: 'user' } });
    else if (c.kind === 'consumer') {
      const u = circuits.find((x) => x.id === c.circuit)!.consumers.find((x) => x.id === c.consumer)!;
      comps.set(c.id, { ...base, zeta: null, kvs: null, dp: u.dpKpa === null ? loopLoss(design, geo, c.id, s) ?? missing('consumerDp') : { value: u.dpKpa, quality: 'input', source: 'user' } });
    } else if (c.kind === 'balancing') comps.set(c.id, { ...base, zeta: null, kvs: null, dp: { value: BALANCING_MIN_KPA, quality: 'estimate', source: 'measuring minimum' } });
    else if (c.kind === 'flowmeter') comps.set(c.id, { ...base, zeta: null, kvs: null, dp: missing('kvs') });
    else if (c.kind === 'zoneValve') comps.set(c.id, { ...base, zeta: null, kvs: { value: s.volume > 0 ? kvFor(s.volume, ZONE_VALVE_KPA, s.rho) : null, quality: 'estimate', source: 'design value' }, dp: { value: ZONE_VALVE_KPA, quality: 'estimate', source: 'design value' } });
    else if (c.kind === 'indoor') comps.set(c.id, { ...base, zeta: null, kvs: null, dp: missing('indoorDp') });
    else if (c.kind === 'pump') comps.set(c.id, { ...base, zeta: null, kvs: null, dp: { value: 0, quality: 'calculated', source: 'pressure source' } });
    else if (c.kind === 'tee') comps.set(c.id, byZeta(TEE_ZETA.run, 'estimate', 'generic ζ'));
    else if (c.kind === 'mix3') comps.set(c.id, { ...base, zeta: null, kvs: null, dp: missing('kvs') }); // sized below
    else comps.set(c.id, byZeta(GENERIC_ZETA[c.kind] ?? 0, 'estimate', 'generic ζ'));
  }

  /** Loss of one step of a loop; tees depend on the port the path uses. */
  const stepLoss = (step: { id: string; via?: string }): Value => {
    const c = net.components.get(step.id)!;
    if (c.kind === 'tee' && step.via === 'branch') {
      const s = ref.get(c.id)!;
      return { value: (TEE_ZETA.branch * (s.rho / 2) * s.v ** 2) / 1000, quality: 'estimate', source: 'generic ζ' };
    }
    return comps.get(step.id)!.dp;
  };

  const consumers: Hydraulics['consumers'] = new Map();
  const pumps: Hydraulics['pumps'] = new Map();

  for (const c of circuits) {
    // Mixing valve: only the part between decoupler and bypass has variable flow.
    const valveItem = c.supply.find((x) => x.kind === 'mix3');
    if (valveItem && c.consumers.length) {
      const vid = `${c.id}.s.${valveItem.id}`;
      const loop = flows.loops.get(`${c.id}.${c.consumers[0]!.id}`)!;
      const teeItem = c.ret.find((x) => x.kind === 'bypassTee');
      const variable = variableLoss(net, vid, teeItem ? `${c.id}.r.${teeItem.id}` : null, loop, sections, stepLoss);
      const cr = comps.get(vid)!;
      if (cr.dp.quality === 'missing') {
        const need = Math.max(MIXING_MIN_KPA, variable);
        const rho = ref.get(vid)!.rho;
        const kvMax = kvFor(cr.volume, need, rho);
        const kvs = [...KVS_SERIES].reverse().find((x) => x <= kvMax) ?? KVS_SERIES[0]!;
        cr.kvs = { value: kvs, quality: 'calculated', source: 'authority' };
        cr.dp = { value: kvLoss(cr.volume, kvs, rho), quality: 'calculated', source: 'kv' };
      }
      cr.authority = cr.dp.value! / (cr.dp.value! + variable || 1);
    }

    const results: { id: string; sum: number; missing: string[]; quality: Quality; mass: number; volume: number; bal: boolean }[] = [];
    for (const u of c.consumers) {
      const id = `${c.id}.${u.id}`;
      const loop = flows.loops.get(id)!;
      const steps = uniqueSteps(loop.comps).map((s) => ({ s, v: stepLoss(s) }));
      const secs = loop.pipes.map((p) => sections.get(p)!);
      const s = ref.get(id)!;
      results.push({
        id, mass: s.mass, volume: s.volume, bal: u.balancing,
        sum: steps.reduce((a, x) => a + (x.v.value ?? 0), 0) + secs.reduce((a, x) => a + x.dp, 0),
        missing: steps.filter((x) => x.v.quality === 'missing').map((x) => x.s.id),
        quality: worst([...steps.map((x) => x.v.quality), ...secs.map((x) => x.quality)]),
      });
    }
    const max = Math.max(0, ...results.map((r) => r.sum));
    for (const r of results) {
      const excess = max - r.sum;
      const balancingDp = r.bal ? BALANCING_MIN_KPA + excess : null;
      const rho = ref.get(r.id)!.rho;
      consumers.set(r.id, {
        id: r.id, circuit: c.id, mass: r.mass, volume: r.volume, excess,
        loop: { value: r.sum, quality: r.quality, source: DARCY },
        balancingDp, balancingKv: balancingDp ? kvFor(r.volume, balancingDp, rho) : null,
      });
      if (r.bal) {
        const b = comps.get(`${r.id}.bal`)!;
        b.dp = { value: balancingDp, quality: r.quality, source: 'balancing' };
        b.kvs = { value: kvFor(r.volume, balancingDp!, rho), quality: r.quality, source: 'required kv' };
      }
    }
    const pumpItem = c.supply.find((x) => x.kind === 'pump');
    const pumpInRet = c.ret.find((x) => x.kind === 'pump');
    const pid = pumpItem ? `${c.id}.s.${pumpItem.id}` : pumpInRet ? `${c.id}.r.${pumpInRet.id}` : null;
    if (pid) {
      const critical = results.reduce<(typeof results)[number] | null>((a, b) => (!a || b.sum > a.sum ? b : a), null);
      pumps.set(pid, makePump(design, pid, c.id, ref.get(pid)!, max, worst(results.map((r) => r.quality)), critical?.id ?? null, [...new Set(results.flatMap((r) => r.missing))]));
    }
  }

  // Generator circuit.
  const primaryPump = [...plant.supply.map((x) => ({ ...x, side: 's' })), ...plant.ret.map((x) => ({ ...x, side: 'r' }))].find((x) => x.kind === 'pump');
  if (primaryPump) {
    const steps = flows.primary.comps.map((s) => ({ id: s.id, v: stepLoss(s) }));
    const secs = flows.primary.pipes.map((p) => sections.get(p)!);
    const sum = steps.reduce((a, x) => a + (x.v.value ?? 0), 0) + secs.reduce((a, x) => a + x.dp, 0);
    const pid = `plant.${primaryPump.side}.${primaryPump.id}`;
    pumps.set(pid, makePump(design, pid, null, ref.get(pid)!, sum, worst([...steps.map((x) => x.v.quality), ...secs.map((x) => x.quality)]), 'gen',
      steps.filter((x) => x.v.quality === 'missing').map((x) => x.id)));
  }
  return { sections, comps, consumers, pumps };
}

/** The decoupler appears at both ends of a loop but is passed once. */
const uniqueSteps = (steps: { id: string; via?: string }[]) => steps.filter((s, i) => s.id !== 'sep' || steps.findIndex((x) => x.id === 'sep') === i);

function variableLoss(net: Network, valve: string, tee: string | null, loop: { pipes: string[]; comps: { id: string; via?: string }[] },
  sections: Map<string, SectionResult>, step: (s: { id: string; via?: string }) => Value): number {
  let sum = 0;
  const walk = (from: string, next: (p: { from: { c: string }; to: { c: string } }, at: string) => string | null) => {
    let at = from;
    for (let guard = 0; guard < 200; guard++) {
      const pid = loop.pipes.find((id) => next(net.pipes.get(id)!, at) !== null);
      if (!pid) return;
      sum += sections.get(pid)!.dp;
      at = next(net.pipes.get(pid)!, at)!;
      const st = loop.comps.find((s) => s.id === at);
      if (st && at !== 'sep') sum += step(st).value ?? 0;
      if (at === 'sep') return;
    }
  };
  walk(valve, (p, at) => (p.to.c === at ? p.from.c : null));
  if (tee) walk(tee, (p, at) => (p.from.c === at ? p.to.c : null));
  return sum;
}

/** Head in m on a pump curve at a given flow, linear between points. */
export function curveHead(curve: [number, number][], v: number): number | null {
  const pts = [...curve].sort((a, b) => a[0] - b[0]);
  if (!pts.length || v < pts[0]![0] || v > pts[pts.length - 1]![0]) return null;
  for (let i = 1; i < pts.length; i++) {
    const [a, b] = [pts[i - 1]!, pts[i]!];
    if (v <= b[0]) return b[0] === a[0] ? b[1] : a[1] + ((b[1] - a[1]) * (v - a[0])) / (b[0] - a[0]);
  }
  return pts[pts.length - 1]![1];
}

/** Intersection of the full-speed pump curve with the quadratic system curve through the duty point. */
export function operatingPoint(curve: [number, number][], v: number, headM: number): { volume: number; headM: number; sufficient: boolean } | null {
  if (v <= 0 || headM <= 0) return null;
  const vs = curve.map((p) => p[0]);
  const [lo, hi] = [Math.min(...vs), Math.max(...vs)];
  const diff = (x: number) => (curveHead(curve, x) ?? NaN) - headM * (x / v) ** 2;
  if (!(diff(lo) > 0)) return null;
  const at = curveHead(curve, v);
  const sufficient = at !== null && at >= headM;
  if (diff(hi) > 0) return { volume: hi, headM: curveHead(curve, hi)!, sufficient };
  let [a, b] = [lo, hi];
  for (let i = 0; i < 60; i++) { const m = (a + b) / 2; if (diff(m) > 0) a = m; else b = m; }
  return { volume: a, headM: curveHead(curve, a)!, sufficient };
}

function makePump(design: Design, id: string, circuit: string | null, s: SectionResult, dp: number, quality: Quality, critical: string | null, missing: string[]): PumpResult {
  const headM = (dp * 1000) / (s.rho * G);
  const curve = design.overrides[id]?.product?.curve;
  const op = curve ? operatingPoint(curve, s.volume, headM) : null;
  return { id, circuit, volume: s.volume, dp: { value: dp, quality, source: DARCY }, headM, critical, missing, ...(op ? { operating: op } : {}) };
}
