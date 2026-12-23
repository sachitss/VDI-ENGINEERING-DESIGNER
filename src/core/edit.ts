import type { ChainItem, Design, FreeProduct, Kind, Network, Override, Pipe, ProductShape, ProductSnapshot } from './model';
import { freeBox, onWall, supportOf } from './geometry';
import { uid } from './template';

/** Copy for editing. Product geometry is large and never edited, so all copies share it. */
export function cloneDesign(d: Design): Design {
  const shapes = new Map<string, ProductShape>();
  const light = Object.fromEntries(Object.entries(d.overrides).map(([id, o]) => {
    if (!o.product?.shape) return [id, o];
    const { shape, ...product } = o.product;
    shapes.set(id, shape);
    return [id, { ...o, product }];
  }));
  const free = d.free?.map((x) => { const { shape: _, ...product } = x.product; return { ...x, product }; });
  const next = structuredClone({ ...d, overrides: light, ...(free && { free }) });
  d.free?.forEach((x, i) => { if (x.product.shape) (next.free![i]!.product as ProductSnapshot).shape = x.product.shape; });
  for (const [id, shape] of shapes) next.overrides[id]!.product!.shape = shape;
  return next;
}

/** Kinds that the engineer can insert into a chain. */
export const INSERTABLE: Kind[] = ['shutoff', 'mix3', 'pump', 'check', 'strainer', 'balancing', 'flowmeter', 'sensor', 'bypassTee', 'safety', 'expansion', 'gauge', 'airSep', 'limiter', 'vent', 'drain'];

interface Slot { circuit: string | null; side: 's' | 'r'; index: number }

const chainOf = (d: Design, circuit: string | null, side: 's' | 'r'): ChainItem[] => {
  const owner = circuit === null ? d.plant : d.circuits.find((c) => c.id === circuit)!;
  return side === 's' ? owner.supply : owner.ret;
};

/** Where a component dropped on this pipe would go; null if the pipe is not part of an editable chain. */
export function slotForPipe(d: Design, net: Network, pipe: Pipe): Slot | null {
  if (pipe.role === 'bypass' || pipe.role === 'consumer') return null;
  const find = (cid: string) => {
    const c = net.components.get(cid)!;
    if (!c.chainItem || !c.side) return null;
    return { c, index: chainOf(d, c.circuit, c.side).findIndex((x) => x.id === c.chainItem) };
  };
  const from = find(pipe.from.c);
  if (from) return { circuit: from.c.circuit, side: from.c.side!, index: from.index + 1 };
  const to = find(pipe.to.c);
  if (to) return { circuit: to.c.circuit, side: to.c.side!, index: to.index };
  return null;
}

const freshId = (chain: ChainItem[], kind: Kind): string => {
  let n = chain.length;
  while (chain.some((x) => x.id === `${kind}${n}`)) n++;
  return `${kind}${n}`;
};

/** Inserts a component; with a product, both are one step for undo. */
export function insertItem(d: Design, slot: Slot, kind: Kind, product?: ProductSnapshot): Design {
  const next = cloneDesign(d);
  const chain = chainOf(next, slot.circuit, slot.side);
  const id = freshId(chain, kind);
  chain.splice(slot.index, 0, { id, kind });
  if (product) next.overrides[`${slot.circuit ?? 'plant'}.${slot.side}.${id}`] = { product };
  return next;
}

/** Gives a component or a free-standing product new product data and keeps all other settings. `space` is for the latter only. */
export function assignProduct(d: Design, id: string, product: ProductSnapshot, space?: Pick<FreeProduct, 'box' | 'basis'>): Design {
  const next = cloneDesign(d);
  const free = next.free?.find((x) => x.id === id);
  if (free) {
    Object.assign(free, { product }, space);
  } else next.overrides[id] = { ...next.overrides[id], product };
  return next;
}

export function addFree(d: Design, item: Omit<FreeProduct, 'id'>): Design {
  const next = cloneDesign(d);
  (next.free ??= []).push({ ...item, id: uid('free:') });
  return next;
}

export function editFree(d: Design, id: string, patch: Partial<Pick<FreeProduct, 'x' | 'y' | 'z' | 'turns'>>): Design {
  const next = cloneDesign(d);
  Object.assign(next.free!.find((x) => x.id === id)!, patch);
  return next;
}

/** Move within the same chain. Moving to another chain is refused because sizes and sides differ. */
export function moveItem(d: Design, net: Network, comp: string, slot: Slot): Design | null {
  const c = net.components.get(comp);
  if (!c?.chainItem || c.circuit !== slot.circuit || c.side !== slot.side) return null;
  const next = cloneDesign(d);
  const chain = chainOf(next, slot.circuit, slot.side);
  const from = chain.findIndex((x) => x.id === c.chainItem);
  const [item] = chain.splice(from, 1);
  chain.splice(slot.index > from ? slot.index - 1 : slot.index, 0, item!);
  return next;
}

export function removeItem(d: Design, net: Network, comp: string): Design | null {
  const c = net.components.get(comp);
  if (!c?.chainItem || !c.side) return null;
  const next = cloneDesign(d);
  const chain = chainOf(next, c.circuit, c.side);
  chain.splice(chain.findIndex((x) => x.id === c.chainItem), 1);
  delete next.overrides[comp];
  return next;
}

export function setOverride(d: Design, id: string, patch: Partial<{ [K in keyof Override]: Override[K] | undefined }>): Design {
  const next = cloneDesign(d);
  const merged: Record<string, unknown> = { ...next.overrides[id], ...patch };
  for (const k of Object.keys(merged)) if (merged[k] === undefined) delete merged[k];
  if (Object.keys(merged).length) next.overrides[id] = merged as Override; else delete next.overrides[id];
  return next;
}

/** Why a component on a pipe or the generator cannot become another type now; null if it can. */
export const kindLocked = (d: Design, id: string): boolean => !!d.overrides[id]?.product;

/**
 * Turns a component of a pipe into another type at the same place. Its number stays, so groups and
 * dimensions keep it. Values that belong to the old type are dropped and returned by name.
 */
export function changeKind(d: Design, net: Network, comp: string, kind: Kind): { design: Design; dropped: string[] } | null {
  const c = net.components.get(comp);
  if (!c?.chainItem || !c.side || c.kind === kind || kindLocked(d, comp)) return null;
  const next = cloneDesign(d);
  chainOf(next, c.circuit, c.side).find((x) => x.id === c.chainItem)!.kind = kind;
  const own = next.overrides[comp];
  const dropped: string[] = [];
  if (own) {
    for (const k of ['kvs', 'zeta', 'dpKpa', 'reversed'] as const) if (own[k] !== undefined) { delete own[k]; if (k !== 'reversed') dropped.push({ kvs: 'kvs', zeta: 'ζ', dpKpa: 'kPa' }[k]); }
    if (!Object.keys(own).length) delete next.overrides[comp];
  }
  return { design: next, dropped };
}

/** Changes the product of a free-standing product in its place: what hung below the ceiling or on the wall still does. */
export function replaceFree(d: Design, id: string, product: ProductSnapshot, space: Pick<FreeProduct, 'box' | 'basis'>): Design {
  const old = d.free!.find((x) => x.id === id)!;
  const held = supportOf(d.room, old);
  const next = assignProduct(d, id, product, space);
  const x = next.free!.find((y) => y.id === id)!;
  const size = freeBox(x);
  const height = size.max[2] - size.min[2];
  if (held === 'ceiling') x.z = Math.max(0, Math.round((d.room.height - height) * 1000) / 1000);
  else if (held === 'wall') Object.assign(x, onWall(d.room, x));
  return next;
}
