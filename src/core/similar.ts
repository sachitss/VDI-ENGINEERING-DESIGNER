import type { Solution } from './engine';
import { objectOf } from './objects';
import type { Design, ProductSnapshot } from './model';
import { roofOf } from './roof';

/** What makes objects alike: their type, and the product or size in it. Empty: the object states none. */
export interface Trait { type: string; product: string; size: string }

const productKey = (p: ProductSnapshot | undefined) => (p ? [p.manufacturer.toLowerCase(), p.part, p.articleNo, p.name].join('|') : '');
const mm = (l: readonly number[]) => l.map((x) => Math.round(x)).join('x');

/** Everything that can be picked, with its traits. Parts of the building stand in the list too; the structure of the roof counts by kind. */
export function traitsOf(s: Solution): Map<string, Trait> {
  const d: Design = s.design;
  const out = new Map<string, Trait>();
  const put = (id: string, type: string, size = '', product = '') => out.set(id, { type, size, product });
  const drawn = new Set(s.geo.bodies.map((b) => b.comp));
  for (const c of s.net.components.values()) {
    if (!drawn.has(c.id)) continue;
    const product = d.overrides[c.id]?.product;
    const heater = c.kind === 'consumer' ? d.circuits.find((q) => q.id === c.circuit)?.consumers.find((u) => `${c.circuit}.${u.id}` === c.id) : undefined;
    const dn = product?.props.dn?.value ?? s.sizes.comps.get(c.id);
    put(c.id, c.kind === 'consumer' ? `consumer ${objectOf(d, c).id}` : c.kind, heater?.place ? mm(heater.place.size) : dn ? `DN ${dn}` : '', productKey(product));
  }
  for (const p of s.net.pipes.values()) if (s.geo.routes.has(p.id)) put(p.id, `pipe ${p.circuit} ${p.side}`, `DN ${s.sizes.pipes.get(p.id)?.size.dn}`);
  for (const x of d.free ?? []) put(x.id, `part ${x.product.part}`, x.product.props.dn ? `DN ${x.product.props.dn.value}` : mm(x.box.max.map((v, k) => v - x.box.min[k]!)), productKey(x.product));
  for (const x of s.extras) if (!out.has(x.id)) put(x.id, `${x.trade} ${x.tag ?? x.line?.sys ?? ''}`, x.list?.dn ? `DN ${x.list.dn}` : '');
  for (const v of s.devices) put(v.id, `device ${v.kind}`);
  const b = d.building;
  for (const i of b?.items ?? []) put(i.id, `item ${i.kind}`, mm(i.size));
  for (const st of b?.storeys ?? []) for (const o of st.openings) put(o.id, `opening ${o.kind}`, `${Math.round(o.width * 1000)}`);
  const r = roofOf(d);
  if (r) {
    for (const f of r.roof.fittings) put(f.id, `roof ${f.kind}`);
    for (const f of r.roof.solar) put(f.id, `solar ${f.kind}`, mm(f.size), productKey(f.product));
    for (const p of r.parts) put(p.id, `frame ${p.kind}`);
  }
  return out;
}

/** The selection and everything like one of its members. */
export function similar(all: Map<string, Trait>, ids: string[], by: keyof Trait): string[] {
  const key = (t: Trait) => (by === 'type' ? t.type : t[by] && `${t.type}\n${t[by]}`);
  const want = new Set(ids.map((id) => all.get(id)).filter((t) => t !== undefined).map(key).filter(Boolean));
  return [...ids, ...[...all].filter(([id, t]) => want.has(key(t)) && !ids.includes(id)).map(([id]) => id)];
}
/** Everything except pipes, which follow their components, and the structure of the roof. */
export const whole = (all: Map<string, Trait>): string[] => [...all].filter(([, t]) => !/^(pipe|frame|link) /.test(t.type)).map(([id]) => id);
