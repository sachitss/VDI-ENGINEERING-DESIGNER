import { isRouted } from './house';
import type { ChainItem, CircuitInput, Component, Design, Kind, Network, Pipe, PortRef, Side } from './model';

/**
 * Topology engine: turns the design (what the engineer wants) into a port-to-port graph.
 * IDs are deterministic, so overrides and selections survive every regeneration.
 */
export function buildNetwork(design: Design): Network {
  const components = new Map<string, Component>();
  const pipes = new Map<string, Pipe>();
  const add = (c: Component) => { components.set(c.id, c); return c; };
  const connect = (from: PortRef, to: PortRef, p: Omit<Pipe, 'id' | 'from' | 'to'>) => {
    const id = `${from.c}.${from.p}>${to.c}.${to.p}`;
    pipes.set(id, { id, from, to, ...p });
  };

  const { plant, circuits } = design;
  add({ id: 'gen', kind: 'generator', label: plant.generatorName, circuit: null, side: null });
  add({ id: 'sep', kind: 'separator', label: '', circuit: null, side: null });
  add({ id: 'hs', kind: 'headerS', label: '', circuit: null, side: 's', taps: circuits.length });
  add({ id: 'hr', kind: 'headerR', label: '', circuit: null, side: 'r', taps: circuits.length });

  const chain = (start: PortRef, items: ChainItem[], end: PortRef, circuit: string | null, side: Side, role: Pipe['role'],
    last?: Partial<Pipe>) => {
    let at = start;
    for (const it of items) {
      const id = `${circuit ?? 'plant'}.${side}.${it.id}`;
      add({ id, kind: it.kind, label: '', circuit, side, chainItem: it.id });
      connect(at, { c: id, p: inPort(it.kind) }, { circuit, side, role, length: null, elbows: 0 });
      at = { c: id, p: 'out' };
    }
    connect(at, end, { circuit, side, role, length: null, elbows: 0, ...last });
  };

  chain({ c: 'gen', p: 'out' }, plant.supply, { c: 'sep', p: 'pIn' }, null, 's', 'plant');
  chain({ c: 'sep', p: 'pOut' }, plant.ret, { c: 'gen', p: 'in' }, null, 'r', 'plant');
  connect({ c: 'sep', p: 'sOut' }, { c: 'hs', p: 'in' }, { circuit: null, side: 's', role: 'plant', length: null, elbows: 0 });
  connect({ c: 'hr', p: 'out' }, { c: 'sep', p: 'sIn' }, { circuit: null, side: 'r', role: 'plant', length: null, elbows: 0 });

  circuits.forEach((c, i) => buildCircuit(isRouted(design, c) ? { ...c, consumers: c.consumers.map((u) => ({ ...u, mainLength: 0, branchLength: 0 })) } : c, i, add, connect, chain, isRouted(design, c)));
  return { components, pipes };
}

/** Mixing valve ports: a = hot from header, b = bypass, out = mixed. */
export const inPort = (k: Kind): string => (k === 'mix3' ? 'a' : 'in');

function buildCircuit(
  c: CircuitInput, index: number,
  add: (c: Component) => Component,
  connect: (f: PortRef, t: PortRef, p: Omit<Pipe, 'id' | 'from' | 'to'>) => void,
  chain: (s: PortRef, items: ChainItem[], e: PortRef, circuit: string, side: Side, role: Pipe['role'], last?: Partial<Pipe>) => void,
  /** The routes in the building give lengths and elbows. */
  routed: boolean,
) {
  const bends = (k: number) => (routed ? 0 : k);
  const n = c.consumers.length;
  const cid = c.id;
  const base = { circuit: cid };

  // Consumers with their optional balancing valve on the return side.
  for (const u of c.consumers) {
    add({ id: `${cid}.${u.id}`, kind: 'consumer', label: u.name, circuit: cid, side: null, consumer: u.id });
    if (u.balancing) add({ id: `${cid}.${u.id}.bal`, kind: 'balancing', label: '', circuit: cid, side: 'r', consumer: u.id });
    if (u.valve) {
      add({ id: `${cid}.${u.id}.cv`, kind: 'zoneValve', label: '', circuit: cid, side: 's', consumer: u.id });
      connect({ c: `${cid}.${u.id}.cv`, p: 'out' }, { c: `${cid}.${u.id}`, p: 'in' }, { ...base, side: 's', role: 'consumer', length: 0, elbows: 0 });
    }
  }
  const entry = (u: { id: string; valve?: boolean }): PortRef => ({ c: `${cid}.${u.id}${u.valve ? '.cv' : ''}`, p: 'in' });
  const main = (i: number) => c.consumers[i]!.mainLength;

  // Supply distribution: tee i serves consumer i, the last consumer is fed directly.
  for (let i = 0; i < n - 1; i++) add({ id: `${cid}.ts${i}`, kind: 'tee', label: '', circuit: cid, side: 's' });
  const supplyEntry = (i: number): PortRef => (i < n - 1 ? { c: `${cid}.ts${i}`, p: 'in' } : entry(c.consumers[i]!));
  for (let i = 0; i < n - 1; i++) {
    const u = c.consumers[i]!;
    connect({ c: `${cid}.ts${i}`, p: 'branch' }, entry(u),
      { ...base, side: 's', role: 'consumer', length: u.branchLength, elbows: bends(2) });
    const next = supplyEntry(i + 1);
    const lastBranch = i + 1 === n - 1 ? c.consumers[i + 1]!.branchLength : 0;
    connect({ c: `${cid}.ts${i}`, p: 'run' }, next,
      { ...base, side: 's', role: 'main', length: main(i + 1) + lastBranch, elbows: bends(lastBranch ? 2 : 0) });
  }

  // Return collection. order = the sequence in which consumers join towards the plant room.
  const order = [...Array(n).keys()];
  if (c.returnType === 'direct') order.reverse();
  const consumerOut = (i: number): PortRef => {
    const u = c.consumers[i]!;
    if (!u.balancing) return { c: `${cid}.${u.id}`, p: 'out' };
    connect({ c: `${cid}.${u.id}`, p: 'out' }, { c: `${cid}.${u.id}.bal`, p: 'in' },
      { ...base, side: 'r', role: 'consumer', length: 0, elbows: 0 });
    return { c: `${cid}.${u.id}.bal`, p: 'out' };
  };
  const totalMain = c.consumers.reduce((s, _, i) => s + main(i), 0);
  let at = consumerOut(order[0]!);
  let carry = c.consumers[order[0]!]!.branchLength;
  for (let k = 1; k < n; k++) {
    const i = order[k]!;
    const id = `${cid}.tr${i}`;
    add({ id, kind: 'tee', label: '', circuit: cid, side: 'r' });
    const dist = c.returnType === 'direct' ? main(order[k - 1]!) : main(i);
    connect(at, { c: id, p: 'run' }, { ...base, side: 'r', role: 'main', length: dist + carry, elbows: bends(k === 1 ? 2 : 0) });
    connect(consumerOut(i), { c: id, p: 'branch' }, { ...base, side: 'r', role: 'consumer', length: c.consumers[i]!.branchLength, elbows: bends(2) });
    at = { c: id, p: 'out' };
    carry = 0;
  }
  const backLength = (c.returnType === 'direct' ? main(0) : totalMain) + carry;

  chain({ c: 'hs', p: `o${index}` }, c.supply, supplyEntry(0), cid, 's', 'branch',
    { role: 'main', length: main(0) + (n === 1 ? c.consumers[0]!.branchLength : 0), elbows: bends(4) });

  // First return pipe comes from the external network, the rest is inside the plant room.
  const [first, ...rest] = c.ret;
  if (first) {
    const fid = `${cid}.r.${first.id}`;
    add({ id: fid, kind: first.kind, label: '', circuit: cid, side: 'r', chainItem: first.id });
    connect(at, { c: fid, p: 'in' }, { ...base, side: 'r', role: 'main', length: backLength, elbows: bends(4) });
    chain({ c: fid, p: 'out' }, rest, { c: 'hr', p: `i${index}` }, cid, 'r', 'branch');
  } else {
    connect(at, { c: 'hr', p: `i${index}` }, { ...base, side: 'r', role: 'main', length: backLength, elbows: bends(4) });
  }

  const valve = c.supply.find((x) => x.kind === 'mix3');
  const tee = c.ret.find((x) => x.kind === 'bypassTee');
  if (valve && tee) {
    connect({ c: `${cid}.r.${tee.id}`, p: 'byp' }, { c: `${cid}.s.${valve.id}`, p: 'b' },
      { ...base, side: 'r', role: 'bypass', length: null, elbows: 0 });
  }
}

/** Upstream (feeding) port of a component for the main flow path. */
export function upstreamPort(c: Component): string | null {
  if (c.kind === 'separator' || c.kind === 'generator') return null;
  return c.kind === 'headerR' ? null : inPort(c.kind);
}

export function indexPipes(net: Network) {
  const into = new Map<string, Pipe>();
  const outOf = new Map<string, Pipe>();
  for (const p of net.pipes.values()) {
    into.set(`${p.to.c}|${p.to.p}`, p);
    outOf.set(`${p.from.c}|${p.from.p}`, p);
  }
  return { into, outOf };
}
