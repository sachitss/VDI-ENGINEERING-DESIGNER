import { CP } from './fluid';
import type { CircuitInput, Design, Network } from './model';
import { inPort, indexPipes } from './network';

export interface CircuitFlow {
  /** Mass flow through the consumers in kg/h. */
  mass: number;
  /** Share of the consumer flow taken from the header (rest recirculates through the bypass). */
  ratio: number;
  mixed: boolean;
  /** Required supply temperature is reached. */
  supplyReached: boolean;
}

export interface FlowResult {
  /** kg/h and mean temperature °C per pipe. */
  pipes: Map<string, { mass: number; t: number }>;
  circuits: Map<string, CircuitFlow>;
  /** Pipe and component IDs along the loop of each consumer, separator to separator. */
  loops: Map<string, { pipes: string[]; comps: { id: string; via?: string }[] }>;
  primary: { pipes: string[]; comps: { id: string }[] };
  generatorMass: number;
  secondaryMass: number;
  /** Temperatures around the decoupler. */
  headerSupplyT: number; headerReturnT: number; generatorReturnT: number;
  totalKw: number;
}

export const isMixed = (c: CircuitInput): boolean =>
  c.supply.some((x) => x.kind === 'mix3') && c.ret.some((x) => x.kind === 'bypassTee');

const massFlow = (kw: number, dt: number): number => (dt > 0 ? (kw * 3600) / (CP * dt) : 0);

/** Energy and mass balance of the decoupled plant, then flow assignment by walking the graph. */
export function solveFlows(design: Design, net: Network): FlowResult {
  const { plant, circuits } = design;
  const kw = (l: CircuitInput[]) => l.reduce((s, c) => s + c.consumers.reduce((a, u) => a + u.loadKw, 0), 0);
  const [heating, water] = [circuits.filter((c) => c.type !== 'dhw'), circuits.filter((c) => c.type === 'dhw')];
  /** With hot water priority only one of the two groups loads the generator and the headers. */
  const first = kw(water) > kw(heating) ? water : heating;
  const priority = !!plant.dhwPriority && heating.length > 0 && water.length > 0;
  const loads = (c: CircuitInput) => !priority || first.includes(c);
  const totalKw = priority ? kw(first) : kw(circuits);
  const generatorMass = massFlow(totalKw, plant.generatorSpread);
  const tG = plant.generatorSupplyT;

  /** Without effective mixing the consumer receives header water, so its return is header temperature minus the design spread. */
  const actualReturn = (c: CircuitInput, header: number) => (isMixed(c) && header > c.supplyT ? c.returnT : header - (c.supplyT - c.returnT));
  const masses = new Map(circuits.map((c) => [c.id, c.consumers.reduce((s, u) => s + massFlow(u.loadKw, c.supplyT - c.returnT), 0)]));
  let tD = tG;
  let tRm = tG - plant.generatorSpread;
  let secondaryMass = 0;
  const ratios = new Map<string, number>();
  for (let i = 0; i < 200; i++) {
    let energy = 0;
    secondaryMass = 0;
    for (const c of circuits) {
      const r = isMixed(c) && tD > c.supplyT ? (c.supplyT - c.returnT) / (tD - c.returnT) : 1;
      ratios.set(c.id, r);
      if (!loads(c)) continue;
      const m = masses.get(c.id)! * r;
      secondaryMass += m;
      energy += m * actualReturn(c, tD);
    }
    tRm = secondaryMass ? energy / secondaryMass : tRm;
    // Secondary flow above generator flow pulls return water up through the decoupler.
    const next = secondaryMass > generatorMass ? (generatorMass * tG + (secondaryMass - generatorMass) * tRm) / secondaryMass : tG;
    const change = Math.abs(next - tD);
    tD += 0.5 * (next - tD);
    if (change < 1e-9) break;
  }
  const generatorReturnT = generatorMass > secondaryMass && generatorMass > 0
    ? (secondaryMass * tRm + (generatorMass - secondaryMass) * tG) / generatorMass : tRm;

  const pipes: FlowResult['pipes'] = new Map([...net.pipes.keys()].map((id) => [id, { mass: 0, t: tD }]));
  const circuitFlows = new Map<string, CircuitFlow>();
  const loops: FlowResult['loops'] = new Map();
  const { into, outOf } = indexPipes(net);
  const add = (id: string, mass: number, t: number) => { const p = pipes.get(id)!; p.mass += mass; p.t = t; };

  for (const c of circuits) {
    const put = (id: string, mass: number, t: number) => { if (loads(c) || net.pipes.get(id)!.circuit) add(id, mass, t); };
    const ratio = ratios.get(c.id)!;
    const mixed = isMixed(c);
    circuitFlows.set(c.id, { mass: masses.get(c.id)!, ratio, mixed, supplyReached: tD >= c.supplyT - 0.05 });
    const tR = actualReturn(c, tD);
    for (const u of c.consumers) {
      const start = `${c.id}.${u.id}`;
      const loop = { pipes: [] as string[], comps: [{ id: start }] as { id: string; via?: string }[] };
      const m0 = massFlow(u.loadKw, c.supplyT - c.returnT);
      let m = m0;
      let t = mixed ? Math.min(c.supplyT, tD) : tD;
      for (let p = into.get(`${start}|in`); p;) {
        put(p.id, m, t);
        loop.pipes.push(p.id);
        const comp = net.components.get(p.from.c)!;
        loop.comps.push({ id: comp.id, via: p.from.p });
        if (comp.kind === 'separator') break;
        if (comp.kind === 'mix3' && mixed) { m *= ratio; t = tD; }
        p = into.get(`${comp.id}|${comp.kind === 'headerS' ? 'in' : inPort(comp.kind)}`);
      }
      m = m0;
      t = tR;
      for (let p = outOf.get(`${start}|out`); p;) {
        put(p.id, m, t);
        loop.pipes.push(p.id);
        const comp = net.components.get(p.to.c)!;
        loop.comps.push({ id: comp.id, via: p.to.p });
        if (comp.kind === 'separator') break;
        if (comp.kind === 'bypassTee' && mixed) {
          const byp = outOf.get(`${comp.id}|byp`);
          if (byp) put(byp.id, m * (1 - ratio), tR);
          m *= ratio;
        }
        if (comp.kind === 'headerR') t = tRm;
        p = outOf.get(`${comp.id}|out`);
      }
      loops.set(start, loop);
    }
  }

  const primary = { pipes: [] as string[], comps: [{ id: 'gen' }] };
  for (let p = outOf.get('gen|out'); p; p = outOf.get(`${p.to.c}|out`)) {
    add(p.id, generatorMass, tG);
    primary.pipes.push(p.id);
    if (p.to.c === 'sep') break;
    primary.comps.push({ id: p.to.c });
  }
  primary.comps.push({ id: 'sep' });
  for (let p = outOf.get('sep|pOut'); p; p = outOf.get(`${p.to.c}|out`)) {
    add(p.id, generatorMass, generatorReturnT);
    primary.pipes.push(p.id);
    if (p.to.c === 'gen') break;
    primary.comps.push({ id: p.to.c });
  }

  return {
    pipes, circuits: circuitFlows, loops, primary, generatorMass, secondaryMass,
    headerSupplyT: tD, headerReturnT: tRm, generatorReturnT, totalKw,
  };
}
