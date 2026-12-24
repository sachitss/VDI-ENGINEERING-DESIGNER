import type { DeviceKind } from './controls';
import type { Solution } from './engine';
import { LOOP } from './house';
import { fullName, type Kind } from './model';
import { PIPE_STANDARD } from './pipes';
import { ON_BRANCH } from './hydraulics';
import type { Pair } from './systems';
import { roofOf, type RoofSolid } from './roof';

export interface BomRow {
  group: 'equipment' | 'control' | 'pipe' | 'fitting' | 'insulation' | 'solar' | 'roof' | 'extra';
  kind: Kind | 'free' | 'device' | 'loop' | 'cabinet' | 'pipe' | 'elbow' | 'tee' | 'reducer' | 'insulation' | 'roof' | 'extra';
  /** Name of a part of another trade. */
  name?: Pair;
  /** Kind of a roof member, fitting or solar field. */
  roof?: RoofSolid['kind'];
  /** What a consumer is, so that the list says "Radiator" and not "Consumer". */
  use?: 'radiator' | 'dhw';
  /** Kind of a field device. */
  device?: DeviceKind;
  /** VDI 3805 part of a free-standing product; it has no component kind. */
  part?: number;
  dn: number | null; dn2?: number;
  spec: string; manufacturer: string; articleNo: string; source: string;
  qty: number; unit: 'pcs' | 'm' | 'm²';
}

/** Bill of materials, derived from the same network and geometry as every other output. */
export function billOfMaterials(s: Solution): BomRow[] {
  const rows = new Map<string, BomRow>();
  const add = (r: BomRow) => {
    const key = [r.kind, r.use, r.device, r.roof, r.name?.[0], r.part, r.dn, r.dn2, r.spec, r.manufacturer, r.articleNo].join('|');
    const e = rows.get(key);
    if (e) e.qty += r.qty; else rows.set(key, { ...r });
  };
  const blank = { manufacturer: '', articleNo: '', source: '' };
  const { design, net, sizes, hyd, geo } = s;
  for (const c of net.components.values()) {
    if (c.kind === 'tee' || c.kind === 'bypassTee') { add({ group: 'fitting', kind: 'tee', dn: sizes.comps.get(c.id) ?? null, spec: '', ...blank, qty: 1, unit: 'pcs' }); continue; }
    const pr = design.overrides[c.id]?.product;
    const r = hyd.comps.get(c.id);
    const pump = hyd.pumps.get(c.id);
    const u = c.kind === 'consumer' ? design.circuits.find((x) => x.id === c.circuit)!.consumers.find((x) => x.id === c.consumer) : undefined;
    const type = u && design.circuits.find((x) => x.id === c.circuit)!.type;
    // The floor heating itself is listed as pipe.
    if (u?.place && type === 'floor') continue;
    // Lengths of one range share a name, so the size belongs in the order text.
    const size = type === 'radiator' && pr ? [pr.props.height?.value, pr.props.width?.value, pr.props.length?.value] : [];
    const spec = pr ? `${pr.name}${size.length && size.every((x) => x) ? `, ${size.map((x) => Math.round(x!)).join(' × ')} mm` : ''}`
      : u?.place ? `${type === 'dhw' ? '⌀ ' : ''}${(type === 'dhw' ? [u.place.size[0], u.place.size[2]] : [u.place.size[2], u.place.size[1], u.place.size[0]]).join(' × ')} mm`
      : pump ? `${pump.volume.toFixed(2)} m³/h, ${pump.dp.quality === 'missing' ? '> ' : ''}${pump.headM.toFixed(1)} m`
        : r?.kvs?.value ? `kv ${r.kvs.value.toFixed(2)} m³/h`
          : c.kind === 'consumer' || c.kind === 'generator' ? c.label : '';
    const dn = c.kind === 'headerS' || c.kind === 'headerR' ? sizes.header.dn : pr?.props.dn?.value ?? r?.dn ?? null;
    add({
      group: 'equipment', kind: c.kind, ...((type === 'radiator' || type === 'dhw') && { use: type }), dn, spec, manufacturer: pr?.manufacturer ?? '', articleNo: pr?.articleNo ?? '',
      source: pr ? `${pr.source.file}, ${pr.source.dataDate}, ID ${pr.source.productId}` : '', qty: 1, unit: 'pcs',
    });
  }
  for (const { product: x } of design.free ?? []) add({
    group: 'equipment', kind: 'free', part: x.part, dn: x.props.dn?.value ?? null, spec: fullName(x), manufacturer: x.manufacturer, articleNo: x.articleNo,
    source: `${x.source.file}, ${x.source.dataDate}, ID ${x.source.productId}`, qty: 1, unit: 'pcs',
  });
  for (const x of s.devices) {
    // Pump control comes with the pump, sensors with a pocket are already components.
    if (x.kind === 'pumpControl' || x.kind === 'limiter' || x.kind === 'pressureSensor' || x.kind === 'pipeSensor' || x.kind === 'heatMeter') continue;
    const pr = design.overrides[x.id]?.product;
    add({ group: 'control', kind: 'device', device: x.kind, dn: null, spec: pr?.name ?? '', manufacturer: pr?.manufacturer ?? '', articleNo: pr?.articleNo ?? '', source: pr ? `${pr.source.file}, ${pr.source.dataDate}, ID ${pr.source.productId}` : '', qty: 1, unit: 'pcs' });
  }
  for (const c of design.circuits) if (geo.bodies.some((b) => b.comp === `manifold:${c.id}`)) add({ group: 'equipment', kind: 'cabinet', dn: null, spec: `${c.consumers.reduce((n, u) => n + (geo.house?.loops.get(`${c.id}.${u.id}`)?.count ?? 1), 0)}×`, ...blank, qty: 1, unit: 'pcs' });
  for (const l of geo.house?.loops.values() ?? []) add({ group: 'pipe', kind: 'loop', dn: null, spec: `${LOOP.od} × ${LOOP.wall} mm`, ...blank, qty: l.length, unit: 'm' });
  for (const sec of hyd.sections.values()) {
    if (sec.length > 0.001) {
      add({ group: 'pipe', kind: 'pipe', dn: sec.dn, spec: PIPE_STANDARD[design.rules.material], ...blank, qty: sec.length, unit: 'm' });
      if (design.rules.insulationMm) add({ group: 'insulation', kind: 'insulation', dn: sec.dn, spec: `${design.rules.insulationMm} mm`, ...blank, qty: sec.length, unit: 'm' });
    }
    if (sec.elbows) add({ group: 'fitting', kind: 'elbow', dn: sec.dn, spec: '90°', ...blank, qty: sec.elbows, unit: 'pcs' });
  }
  // A product with a different connection size needs a reducer on each connected pipe.
  for (const p of net.pipes.values()) for (const c of [p.from.c, p.to.c]) {
    if (ON_BRANCH.has(net.components.get(c)?.kind ?? 'tee')) continue;
    const dn = design.overrides[c]?.product?.props.dn?.value;
    const pipeDn = sizes.pipes.get(p.id)!.size.dn;
    if (dn && dn !== pipeDn) add({ group: 'fitting', kind: 'reducer', dn: Math.max(dn, pipeDn), dn2: Math.min(dn, pipeDn), spec: '', ...blank, qty: 1, unit: 'pcs' });
  }
  for (const x of s.extras) if (x.list) add({ group: 'extra', kind: 'extra', name: x.list.name ?? x.name, dn: x.list.dn ?? null, spec: x.list.spec, ...blank, qty: x.list.qty, unit: x.list.unit });
  const roof = roofOf(design);
  if (roof) {
    const r = roof.roof;
    for (const f of roof.solar) {
      const pr = f.field.product;
      add({ group: 'solar', kind: 'roof', roof: f.field.kind, dn: null, spec: [pr && fullName(pr), `${f.field.size.join(' × ')} mm`, f.field.rated !== null && `${f.field.rated} ${f.field.kind === 'pv' ? 'Wp' : 'm²'}`].filter(Boolean).join(', '), manufacturer: pr?.manufacturer ?? '', articleNo: pr?.articleNo ?? '', source: pr ? `${pr.source.file}, ${pr.source.dataDate}, ID ${pr.source.productId}` : '', qty: f.count, unit: 'pcs' });
    }
    for (const { item: i } of roof.fittings) add({ group: 'roof', kind: 'roof', roof: i.kind, dn: null, spec: i.kind === 'vent' ? `⌀ ${i.size[0]} mm` : `${i.size.join(' × ')} mm`, ...blank, qty: 1, unit: 'pcs' });
    const timber = (w: number, h: number) => `${Math.round(w * 1000)} × ${Math.round(h * 1000)} mm`;
    const sections: Partial<Record<RoofSolid['kind'], string>> = { rafter: timber(r.rafter.w, r.rafter.h), trimmer: timber(r.rafter.w, r.rafter.h), hip: timber(r.rafter.w + 0.04, r.rafter.h + Math.min(0.06, r.rafter.h / 3)), ridge: timber(r.purlin.w, r.purlin.h), purlin: timber(r.purlin.w, r.purlin.h), plate: '120 × 120 mm', post: '120 × 120 mm', collar: timber(0.06, Math.min(0.18, r.rafter.h)) };
    for (const [kind, size] of Object.entries(sections) as [RoofSolid['kind'], string][]) {
      const own = roof.parts.filter((p) => p.kind === kind);
      if (own.length) add({ group: 'roof', kind: 'roof', roof: kind, dn: null, spec: `${size}, ${new Set(own.map((p) => p.id)).size}×`, ...blank, qty: own.reduce((a, p) => a + (p.length ?? 0), 0), unit: 'm' });
    }
    for (const kind of ['cover', 'lining'] as const) { const own = roof.parts.filter((p) => p.kind === kind); if (own.length) add({ group: 'roof', kind: 'roof', roof: kind, dn: null, spec: `${Math.round(r[kind] * 1000)} mm`, ...blank, qty: own.reduce((a, p) => a + (p.area ?? 0), 0), unit: 'm²' }); }
  }
  const g = ['equipment', 'solar', 'control', 'fitting', 'pipe', 'insulation', 'roof'];
  return [...rows.values()].sort((a, b) => g.indexOf(a.group) - g.indexOf(b.group) || a.kind.localeCompare(b.kind) || (a.dn ?? 0) - (b.dn ?? 0));
}
