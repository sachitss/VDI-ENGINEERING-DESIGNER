import type { DeviceKind } from './controls';
import type { Solution } from './engine';
import { LOOP } from './house';
import { fullName, type Kind } from './model';
import { PIPE_STANDARD } from './pipes';

export interface BomRow {
  group: 'equipment' | 'control' | 'pipe' | 'fitting' | 'insulation';
  kind: Kind | 'free' | 'device' | 'loop' | 'cabinet' | 'pipe' | 'elbow' | 'tee' | 'reducer' | 'insulation';
  /** What a consumer is, so that the list says "Radiator" and not "Consumer". */
  use?: 'radiator' | 'dhw';
  /** Kind of a field device. */
  device?: DeviceKind;
  /** VDI 3805 part of a free-standing product; it has no component kind. */
  part?: number;
  dn: number | null; dn2?: number;
  spec: string; manufacturer: string; articleNo: string; source: string;
  qty: number; unit: 'pcs' | 'm';
}

/** Bill of materials, derived from the same network and geometry as every other output. */
export function billOfMaterials(s: Solution): BomRow[] {
  const rows = new Map<string, BomRow>();
  const add = (r: BomRow) => {
    const key = [r.kind, r.use, r.device, r.part, r.dn, r.dn2, r.spec, r.manufacturer, r.articleNo].join('|');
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
    const dn = design.overrides[c]?.product?.props.dn?.value;
    const pipeDn = sizes.pipes.get(p.id)!.size.dn;
    if (dn && dn !== pipeDn) add({ group: 'fitting', kind: 'reducer', dn: Math.max(dn, pipeDn), dn2: Math.min(dn, pipeDn), spec: '', ...blank, qty: 1, unit: 'pcs' });
  }
  const g = ['equipment', 'control', 'fitting', 'pipe', 'insulation'];
  return [...rows.values()].sort((a, b) => g.indexOf(a.group) - g.indexOf(b.group) || a.kind.localeCompare(b.kind) || (a.dn ?? 0) - (b.dn ?? 0));
}
