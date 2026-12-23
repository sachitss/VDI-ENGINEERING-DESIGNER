import type { Solution } from '../core/engine';
import type { Shape, Vec3 } from '../core/geometry';
import { fullName, type Component, type ProductSnapshot } from '../core/model';
import { frameOf } from '../core/building';
import { shellOf } from '../core/house';
import { VERSION } from '../brand';
import { DEVICE, nameOf, SIGNAL, type Lang } from '../i18n';

const B64 = '0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz_$';

/** Stable IFC GUID from a text key: re-exports keep the identity of every element. */
export function ifcGuid(key: string): string {
  const h = [0x811c9dc5, 0x01000193, 0x9e3779b9, 0x85ebca6b];
  for (let i = 0; i < key.length; i++) for (let k = 0; k < 4; k++) h[k] = Math.imul(h[k]! ^ (key.charCodeAt(i) + k * 131), 0x01000193 + k * 2) >>> 0;
  for (let k = 0; k < 8; k++) h[k % 4] = Math.imul(h[k % 4]! ^ (h[(k + 1) % 4]! >>> 13), 0x5bd1e995) >>> 0;
  let n = h.reduce((a, x) => (a << 32n) | BigInt(x), 0n);
  let s = '';
  for (let i = 0; i < 22; i++) { s = B64[Number(n & 63n)]! + s; n >>= 6n; }
  return s;
}

const str = (t: string) => `'${t.replace(/\\/g, '\\\\').replace(/'/g, "''").replace(/[^\x20-\x7e]+/g, (m) => `\\X2\\${[...Array(m.length).keys()].map((i) => m.charCodeAt(i).toString(16).toUpperCase().padStart(4, '0')).join('')}\\X0\\`)}'`;
const real = (x: number) => { const t = Number(x.toFixed(6)).toString(); return /[.e]/.test(t) ? t.replace('e', 'E') : `${t}.`; };

function entity(c: Component, s: Solution): [cls: string, type: string] {
  switch (c.kind) {
    case 'generator': return s.design.plant.generatorType === 'boiler' ? ['IFCBOILER', '.WATER.'] : s.design.plant.generatorType === 'heatpump' ? ['IFCUNITARYEQUIPMENT', '.USERDEFINED.'] : ['IFCHEATEXCHANGER', '.PLATE.'];
    case 'separator': return s.design.plant.decoupling === 'buffer' ? ['IFCTANK', '.STORAGE.'] : ['IFCTANK', '.USERDEFINED.'];
    case 'headerS': case 'headerR': return ['IFCPIPEFITTING', '.USERDEFINED.'];
    case 'tee': case 'bypassTee': return ['IFCPIPEFITTING', '.JUNCTION.'];
    case 'shutoff': return ['IFCVALVE', '.ISOLATING.'];
    case 'mix3': return ['IFCVALVE', '.MIXING.'];
    case 'check': return ['IFCVALVE', '.CHECK.'];
    case 'balancing': return ['IFCVALVE', '.REGULATING.'];
    case 'safety': return ['IFCVALVE', '.PRESSURERELIEF.'];
    case 'strainer': return ['IFCFILTER', '.STRAINER.'];
    case 'sensor': return ['IFCSENSOR', '.TEMPERATURESENSOR.'];
    case 'flowmeter': return ['IFCFLOWMETER', '.WATERMETER.'];
    case 'pump': return ['IFCPUMP', '.CIRCULATOR.'];
    case 'indoor': return ['IFCUNITARYEQUIPMENT', '.USERDEFINED.'];
    case 'zoneValve': return ['IFCVALVE', '.REGULATING.'];
    case 'limiter': return ['IFCSENSOR', '.TEMPERATURESENSOR.'];
    case 'gauge': return ['IFCSENSOR', '.PRESSURESENSOR.'];
    case 'airSep': return ['IFCFILTER', '.USERDEFINED.'];
    case 'vent': return ['IFCVALVE', '.AIRRELEASE.'];
    case 'drain': return ['IFCVALVE', '.DRAWOFFCOCK.'];
    case 'expansion': return ['IFCTANK', '.PRESSUREVESSEL.'];
    case 'consumer': {
      const t = s.design.circuits.find((x) => x.id === c.circuit)!.type;
      return t === 'radiator' ? ['IFCSPACEHEATER', '.RADIATOR.'] : t === 'floor' ? ['IFCSPACEHEATER', '.USERDEFINED.'] : t === 'dhw' ? ['IFCTANK', '.STORAGE.'] : t === 'ahu' ? ['IFCUNITARYEQUIPMENT', '.AIRHANDLER.'] : ['IFCUNITARYEQUIPMENT', '.USERDEFINED.'];
    }
  }
}

/** Class of a free-standing product by its VDI 3805 part. The exact type is left open where the part does not define it. */
const FREE: Record<number, [cls: string, type: string]> = {
  2: ['IFCVALVE', '.NOTDEFINED.'], 3: ['IFCBOILER', '.NOTDEFINED.'], 4: ['IFCPUMP', '.NOTDEFINED.'], 5: ['IFCAIRTERMINAL', '.NOTDEFINED.'], 6: ['IFCSPACEHEATER', '.NOTDEFINED.'],
  7: ['IFCFAN', '.NOTDEFINED.'], 11: ['IFCCOIL', '.NOTDEFINED.'], 14: ['IFCDUCTSILENCER', '.NOTDEFINED.'], 16: ['IFCDAMPER', '.FIREDAMPER.'], 17: ['IFCVALVE', '.NOTDEFINED.'],
  19: ['IFCSOLARDEVICE', '.SOLARCOLLECTOR.'], 20: ['IFCTANK', '.NOTDEFINED.'], 22: ['IFCUNITARYEQUIPMENT', '.NOTDEFINED.'], 23: ['IFCUNITARYEQUIPMENT', '.NOTDEFINED.'],
  24: ['IFCACTUATOR', '.NOTDEFINED.'], 29: ['IFCPIPEFITTING', '.NOTDEFINED.'], 35: ['IFCDAMPER', '.NOTDEFINED.'], 45: ['IFCSANITARYTERMINAL', '.NOTDEFINED.'],
};

/** IFC4 (STEP) export with geometry, ports, port connections, systems and property sets. */
export function exportIfc(s: Solution, project: { id: string; name: string; author: string }, lang: Lang, now = new Date()): string {
  const lines: string[] = [];
  const e = (body: string) => { lines.push(`#${lines.length + 1}=${body};`); return `#${lines.length}`; };
  const gid = (k: string) => `'${ifcGuid(`${project.id}|${k}`)}'`;
  const list = (a: string[]) => `(${a.join(',')})`;
  const pt = (v: readonly number[]) => e(`IFCCARTESIANPOINT(${list(v.map(real))})`);
  const dir = (v: readonly number[]) => e(`IFCDIRECTION(${list(v.map(real))})`);

  const person = e(`IFCPERSON($,${str(project.author || 'n/a')},$,$,$,$,$,$)`);
  const org = e(`IFCORGANIZATION($,'VDI Engineering Designer',$,$,$)`);
  const po = e(`IFCPERSONANDORGANIZATION(${person},${org},$)`);
  const app = e(`IFCAPPLICATION(${org},'${VERSION}','VDI Engineering Designer','VED')`);
  const oh = e(`IFCOWNERHISTORY(${po},${app},$,.NOCHANGE.,$,$,$,${Math.floor(now.getTime() / 1000)})`);
  const units = e(`IFCUNITASSIGNMENT(${list([
    e('IFCSIUNIT(*,.LENGTHUNIT.,$,.METRE.)'), e('IFCSIUNIT(*,.AREAUNIT.,$,.SQUARE_METRE.)'), e('IFCSIUNIT(*,.VOLUMEUNIT.,$,.CUBIC_METRE.)'),
    e('IFCSIUNIT(*,.PLANEANGLEUNIT.,$,.RADIAN.)'), e('IFCSIUNIT(*,.PRESSUREUNIT.,$,.PASCAL.)'), e('IFCSIUNIT(*,.THERMODYNAMICTEMPERATUREUNIT.,$,.DEGREE_CELSIUS.)'),
    e('IFCSIUNIT(*,.POWERUNIT.,$,.WATT.)'),
  ])})`);
  const origin = pt([0, 0, 0]);
  const [zAxis, xAxis] = [dir([0, 0, 1]), dir([1, 0, 0])];
  const wcs = e(`IFCAXIS2PLACEMENT3D(${origin},${zAxis},${xAxis})`);
  const ctx = e(`IFCGEOMETRICREPRESENTATIONCONTEXT($,'Model',3,1.E-05,${wcs},$)`);
  const bodyCtx = e(`IFCGEOMETRICREPRESENTATIONSUBCONTEXT('Body','Model',*,*,*,*,${ctx},$,.MODEL_VIEW.,$)`);
  const proj = e(`IFCPROJECT(${gid('project')},${oh},${str(project.name)},$,$,$,$,${list([ctx])},${units})`);
  const place = (rel: string) => e(`IFCLOCALPLACEMENT(${rel},${wcs})`);
  const siteP = place('$'); const site = e(`IFCSITE(${gid('site')},${oh},'Site',$,$,${siteP},$,$,.ELEMENT.,$,$,$,$,$)`);
  const bldP = place(siteP); const bld = e(`IFCBUILDING(${gid('building')},${oh},'Building',$,$,${bldP},$,$,.ELEMENT.,$,$,$)`);
  const house = s.design.building && s.design.building.storeys.some((x) => x.rooms.length) ? s.design.building : null;
  const stP = place(bldP);
  const f = house && frameOf(house);
  // All storeys share one placement; their level is an attribute, the geometry is in building coordinates.
  const levels = house ? house.storeys.map((x, i) => e(`IFCBUILDINGSTOREY(${gid(`storey|${x.id}`)},${oh},${str(x.name)},$,$,${stP},$,$,.ELEMENT.,${real(f!.levels[i]!)})`)) : [];
  const storey = house ? levels[f!.plant]! : e(`IFCBUILDINGSTOREY(${gid('storey')},${oh},${str(lang === 'de' ? 'Heizzentrale' : 'Plant room')},$,$,${stP},$,$,.ELEMENT.,0.)`);
  e(`IFCRELAGGREGATES(${gid('agg1')},${oh},$,$,${proj},${list([site])})`);
  e(`IFCRELAGGREGATES(${gid('agg2')},${oh},$,$,${site},${list([bld])})`);
  e(`IFCRELAGGREGATES(${gid('agg3')},${oh},$,$,${bld},${list(house ? levels : [storey])})`);

  const style = (r: number, g: number, b: number) => e(`IFCSURFACESTYLE($,.BOTH.,${list([e(`IFCSURFACESTYLESHADING(${e(`IFCCOLOURRGB($,${real(r)},${real(g)},${real(b)})`)},0.)`)])})`);
  const styles = { s: style(0.78, 0.22, 0.18), r: style(0.16, 0.38, 0.72), n: style(0.55, 0.6, 0.64), w: style(0.82, 0.84, 0.85) };

  // The design counts y from the back wall into the room, which is a left-handed system. IFC is
  // right-handed: without this step other programs would show the plant as its mirror image.
  const flip = (sh: Shape): Shape => (sh.type === 'cyl'
    ? { ...sh, a: [sh.a[0], -sh.a[1], sh.a[2]], b: [sh.b[0], -sh.b[1], sh.b[2]] }
    : { ...sh, min: [sh.min[0], -sh.max[1], sh.min[2]], max: [sh.max[0], -sh.min[1], sh.max[2]] });

  const solid = (design: Shape, colour: keyof typeof styles, inner = 0): string => {
    const sh = flip(design);
    let item: string;
    if (sh.type === 'cyl') {
      const d: Vec3 = [sh.b[0] - sh.a[0], sh.b[1] - sh.a[1], sh.b[2] - sh.a[2]];
      const len = Math.hypot(...d);
      const u = d.map((x) => x / len) as Vec3;
      const ref: Vec3 = Math.abs(u[2]) > 0.9 ? [1, 0, 0] : [0, 0, 1];
      const p2 = e(`IFCAXIS2PLACEMENT2D(${pt([0, 0])},$)`);
      const profile = inner > 0 ? e(`IFCCIRCLEHOLLOWPROFILEDEF(.AREA.,$,${p2},${real(sh.r)},${real(inner)})`) : e(`IFCCIRCLEPROFILEDEF(.AREA.,$,${p2},${real(sh.r)})`);
      item = e(`IFCEXTRUDEDAREASOLID(${profile},${e(`IFCAXIS2PLACEMENT3D(${pt(sh.a)},${dir(u)},${dir(ref)})`)},${zAxis},${real(len)})`);
    } else {
      const [w, dp, h] = [0, 1, 2].map((i) => sh.max[i]! - sh.min[i]!) as Vec3;
      const p2 = e(`IFCAXIS2PLACEMENT2D(${pt([w / 2, dp / 2])},$)`);
      item = e(`IFCEXTRUDEDAREASOLID(${e(`IFCRECTANGLEPROFILEDEF(.AREA.,$,${p2},${real(w)},${real(dp)})`)},${e(`IFCAXIS2PLACEMENT3D(${pt(sh.min)},${zAxis},${xAxis})`)},${zAxis},${real(h)})`);
    }
    e(`IFCSTYLEDITEM(${item},${list([styles[colour]])},$)`);
    return item;
  };
  const shape = (items: string[]) => (items.length ? e(`IFCPRODUCTDEFINITIONSHAPE($,$,${list([e(`IFCSHAPEREPRESENTATION(${bodyCtx},'Body','SweptSolid',${list(items)})`)])})`) : '$');

  const elements: string[] = [];
  const ifcOf = new Map<string, string>();
  const pipeOf = new Map<string, string>();
  const systems = new Map<string, string[]>();
  const toSystem = (circuit: string | null, id: string) => { const k = circuit ?? ''; systems.set(k, [...(systems.get(k) ?? []), id]); };
  const pset = (el: string, key: string, name: string, props: [string, string | number | null | undefined][]) => {
    const ps = props.filter(([, v]) => v !== null && v !== undefined && v !== '').map(([n, v]) => e(`IFCPROPERTYSINGLEVALUE(${str(n)},$,${typeof v === 'number' ? `IFCREAL(${real(v)})` : `IFCLABEL(${str(String(v).slice(0, 255))})`},$)`));
    if (ps.length) e(`IFCRELDEFINESBYPROPERTIES(${gid(`${key}|${name}|rel`)},${oh},$,$,${list([el])},${e(`IFCPROPERTYSET(${gid(`${key}|${name}`)},${oh},${str(name)},$,${list(ps)})`)})`);
  };
  const portIds = new Map<string, string>();
  const portsOf = (el: string, key: string, names: [string, 'SOURCE' | 'SINK'][]) => {
    const ids = names.map(([n, flow]) => {
      const id = e(`IFCDISTRIBUTIONPORT(${gid(`${key}|port|${n}`)},${oh},${str(n)},$,$,${place(stP)},$,.${flow}.,.PIPE.,.HEATING.)`);
      portIds.set(`${key}|${n}`, id);
      return id;
    });
    if (ids.length) e(`IFCRELNESTS(${gid(`${key}|nest`)},${oh},$,$,${el},${list(ids)})`);
  };

  const catalogue = (el: string, key: string, pr: ProductSnapshot) => {
    pset(el, key, 'Pset_ManufacturerTypeInformation', [['ArticleNumber', pr.articleNo], ['ModelLabel', pr.name], ['Manufacturer', pr.manufacturer]]);
    pset(el, key, 'VED_VDI3805_Source', [['Part', String(pr.part)], ['File', pr.source.file], ['Edition', pr.source.edition], ['DataDate', pr.source.dataDate], ['KitDatabase', pr.source.database], ['KitProductId', String(pr.source.productId)], ['Variant', pr.source.variant], ['KitStatus', pr.source.status], ['KitQA', pr.source.qa]]);
  };

  const { net, design, geo, hyd, sizes } = s;
  for (const c of net.components.values()) {
    const [cls, type] = entity(c, s);
    const items = geo.bodies.filter((b) => b.comp === c.id && !b.detail).map((b) => solid(b.shape, c.kind === 'headerS' ? 's' : c.kind === 'headerR' ? 'r' : 'n'));
    const el = e(`${cls}(${gid(c.id)},${oh},${str(nameOf(s, c.id, lang))},$,${str(c.kind)},${place(stP)},${shape(items)},${str(c.id)},${type})`);
    elements.push(el);
    ifcOf.set(c.id, el);
    toSystem(c.circuit, el);
    const r = hyd.comps.get(c.id);
    const pump = hyd.pumps.get(c.id);
    pset(el, c.id, 'VED_Design', [
      ['NominalDiameter', c.kind.startsWith('header') ? sizes.header.dn : r?.dn], ['VolumeFlow_m3h', r?.volume], ['PressureLoss_kPa', r?.dp.value], ['PressureLossQuality', r?.dp.quality],
      ['kv_m3h', r?.kvs?.value], ['kvQuality', r?.kvs?.quality], ['ValveAuthority', r?.authority],
      ['RequiredHead_m', pump?.headM], ['RequiredHeadQuality', pump?.dp.quality], ['GeometryBasis', geo.bodies.find((b) => b.comp === c.id)?.basis ?? 'not modelled'],
    ]);
    const pr = design.overrides[c.id]?.product;
    if (pr) catalogue(el, c.id, pr);
    const names = new Map<string, 'SOURCE' | 'SINK'>();
    for (const p of net.pipes.values()) { if (p.from.c === c.id) names.set(p.from.p, 'SOURCE'); if (p.to.c === c.id) names.set(p.to.p, 'SINK'); }
    portsOf(el, c.id, [...names]);
  }
  for (const p of net.pipes.values()) {
    const sec = hyd.sections.get(p.id)!;
    const size = sizes.pipes.get(p.id)!.size;
    const r = geo.routes.get(p.id) ?? [];
    const items = r.slice(1).map((b, i) => solid({ type: 'cyl', a: r[i]!, b, r: size.od / 2000 }, p.side, size.id / 2000));
    const el = e(`IFCPIPESEGMENT(${gid(p.id)},${oh},${str(nameOf(s, p.id, lang))},$,${str(p.role)},${place(stP)},${shape(items)},${str(p.id)},.RIGIDSEGMENT.)`);
    elements.push(el);
    pipeOf.set(p.id, el);
    toSystem(p.circuit, el);
    pset(el, p.id, 'VED_Design', [
      ['NominalDiameter', size.dn], ['OuterDiameter_mm', size.od], ['WallThickness_mm', size.wall], ['TotalLength_m', sec.length], ['LengthOutsideModel_m', p.length ?? 0],
      ['MassFlow_kgh', sec.mass], ['Velocity_ms', sec.v], ['Temperature_C', sec.t], ['FrictionGradient_Pam', sec.gradient], ['PressureLoss_kPa', sec.dp], ['PressureLossQuality', sec.quality],
    ]);
    portsOf(el, p.id, [['in', 'SINK'], ['out', 'SOURCE']]);
    e(`IFCRELCONNECTSPORTS(${gid(`${p.id}|c1`)},${oh},$,$,${portIds.get(`${p.from.c}|${p.from.p}`)},${portIds.get(`${p.id}|in`)},$)`);
    e(`IFCRELCONNECTSPORTS(${gid(`${p.id}|c2`)},${oh},$,$,${portIds.get(`${p.id}|out`)},${portIds.get(`${p.to.c}|${p.to.p}`)},$)`);
  }
  (design.free ?? []).forEach((x, i) => {
    const [cls, type] = FREE[x.product.part] ?? ['IFCBUILDINGELEMENTPROXY', '.NOTDEFINED.'];
    const el = e(`${cls}(${gid(x.id)},${oh},${str(fullName(x.product))},$,${str(`VDI 3805-${x.product.part}`)},${place(stP)},${shape([solid(geo.free[i]!.shape, 'n')])},${str(x.id)},${type})`);
    ifcOf.set(x.id, el);
    pset(el, x.id, 'VED_Design', [['GeometryBasis', x.basis], ['Connected', 'no']]);
    catalogue(el, x.id, x.product);
  });
  // Groups become IfcGroup, bundles an assembly. What belongs to an assembly must not hang on the storey as well.
  const groups = design.groups ?? [];
  const inner = (id: string): string[] => [...groups.filter((g) => g.parent === id).map(groupOf), ...(design.free ?? []).filter((x) => x.group === id).map((x) => ifcOf.get(x.id)!), ...(groups.find((g) => g.id === id)!.parts ?? []).flatMap((x) => ifcOf.get(x) ?? [])];
  const made = new Map<string, string>();
  const inBundle = (id: string | undefined): boolean => { const g = groups.find((x) => x.id === id); return !!g && (g.kind === 'bundle' || inBundle(g.parent)); };
  // Inside a bundle a subgroup is an assembly too, because only elements can be parts of one.
  const groupOf = (g: (typeof groups)[number]): string => {
    const old = made.get(g.id);
    if (old) return old;
    const parts = inner(g.id);
    const assembly = inBundle(g.id);
    const own = assembly ? e(`IFCELEMENTASSEMBLY(${gid(g.id)},${oh},${str(g.name)},$,$,${place(stP)},$,${str(g.id)},.NOTDEFINED.,.NOTDEFINED.)`) : e(`IFCGROUP(${gid(g.id)},${oh},${str(g.name)},$,$)`);
    e(assembly ? `IFCRELAGGREGATES(${gid(`${g.id}|rel`)},${oh},$,$,${own},${list(parts)})` : `IFCRELASSIGNSTOGROUP(${gid(`${g.id}|rel`)},${oh},$,$,${list(parts)},$,${own})`);
    made.set(g.id, own);
    if (assembly && !inBundle(g.parent)) elements.push(own);
    return own;
  };
  groups.forEach(groupOf);
  for (const x of design.free ?? []) if (!inBundle(x.group)) elements.push(ifcOf.get(x.id)!);
  if (house && f) {
    // Parts belong to the storey they stand on; pipes in a floor build-up to the storey above it.
    const groupsOfStorey = new Map<number, string[]>();
    const at = (z: number) => { let n = 0; f.levels.forEach((v, i) => { if (z >= v - (i ? house.storeys[i]!.buildUp : 0) - 0.02) n = i; }); return n; };
    const low = new Map<string, number>();
    for (const b of geo.bodies) low.set(b.comp, Math.min(low.get(b.comp) ?? Infinity, b.shape.type === 'box' ? b.shape.min[2] : Math.min(b.shape.a[2], b.shape.b[2])));
    for (const [id, r] of geo.routes) low.set(id, Math.min(...r.map((p) => p[2])));
    for (const b of geo.free) low.set(b.comp, b.shape.type === 'box' ? b.shape.min[2] : 0);
    const idOf = new Map([...ifcOf, ...pipeOf].map(([k, v]) => [v, k]));
    const put = (n: number, el: string) => groupsOfStorey.set(n, [...(groupsOfStorey.get(n) ?? []), el]);
    for (const el of elements) put(at(low.get(idOf.get(el) ?? '') ?? 0), el);
    for (const v of s.devices) {
      const cls = v.kind === 'controller' || v.kind === 'zoneController' ? ['IFCCONTROLLER', '.PROGRAMMABLE.'] : v.kind === 'roomThermostat' ? ['IFCUNITARYCONTROLELEMENT', '.THERMOSTAT.'] : v.kind === 'actuator' || v.kind === 'motor' ? ['IFCACTUATOR', '.ELECTRICACTUATOR.'] : v.kind === 'head' ? ['IFCACTUATOR', '.THERMOSTATICACTUATOR.'] : ['outdoorSensor', 'tankSensor', 'pipeSensor'].includes(v.kind) ? ['IFCSENSOR', '.TEMPERATURESENSOR.'] : null;
      if (!cls || !v.at) continue;
      const p = v.at;
      const el = e(`${cls[0]}(${gid(v.id)},${oh},${str(`${v.tag} ${DEVICE[v.kind][lang === 'de' ? 0 : 1]}`)},$,$,${place(stP)},${shape([solid({ type: 'box', min: [p[0] - 0.04, p[1] - 0.02, p[2] - 0.04], max: [p[0] + 0.04, p[1] + 0.02, p[2] + 0.04] }, 'n')])},${str(v.tag)},${cls[1]})`);
      pset(el, v.id, 'VED_Control', [['Signal', SIGNAL[v.signal][lang === 'de' ? 0 : 1]], ['Controller', v.to], ['CableProposal', v.cable], ['ActsOn', nameOf(s, v.on, lang)]]);
      put(Math.max(0, v.storey ? house.storeys.findIndex((x) => x.id === v.storey) : at(p[2])), el);
    }
    for (const i of house.items) {
      const n = house.storeys.findIndex((x) => x.id === i.storey);
      const [a, c] = i.turns % 2 ? [i.size[1] / 2000, i.size[0] / 2000] : [i.size[0] / 2000, i.size[1] / 2000];
      const [x, y, z] = [i.x - f.ox, i.y - f.oy, f.levels[n]!];
      put(n, e(`${i.kind === 'sink' ? 'IFCSANITARYTERMINAL' : i.kind === 'shelf' ? 'IFCFURNITURE' : 'IFCELECTRICAPPLIANCE'}(${gid(i.id)},${oh},${str(i.name)},$,$,${place(stP)},${shape([solid({ type: 'box', min: [x - a, y - c, z], max: [x + a, y + c, z + i.size[2] / 1000] }, 'n')])},${str(i.id)},${i.kind === 'washer' ? '.WASHINGMACHINE.' : i.kind === 'dryer' ? '.TUMBLEDRYER.' : i.kind === 'freezer' ? '.FREEZER.' : i.kind === 'sink' ? '.SINK.' : '.SHELF.'})`));
    }
    shellOf(design).forEach((w, k) => put(w.storey, w.kind === 'glass'
      ? e(`IFCWINDOW(${gid(`shell|${k}`)},${oh},${str(lang === 'de' ? 'Fenster' : 'Window')},$,$,${place(stP)},${shape([solid({ type: 'box', min: w.min, max: w.max }, 'w')])},$,$,$,.WINDOW.,$,$)`)
      : e(`${w.kind === 'slab' ? 'IFCSLAB' : 'IFCWALL'}(${gid(`shell|${k}`)},${oh},${str(w.kind === 'slab' ? (lang === 'de' ? 'Decke' : 'Slab') : lang === 'de' ? 'Wand' : 'Wall')},$,$,${place(stP)},${shape([solid({ type: 'box', min: w.min, max: w.max }, 'w')])},$,${w.kind === 'slab' ? '.FLOOR.' : '.STANDARD.'})`)));
    house.storeys.forEach((x, i) => {
      const spaces = x.rooms.map((q) => {
        const el = e(`IFCSPACE(${gid(q.id)},${oh},${str(q.name)},$,$,${place(stP)},${shape([solid({ type: 'box', min: [q.x - f.ox + 0.06, q.y - f.oy + 0.06, f.levels[i]!], max: [q.x + q.l - f.ox - 0.06, q.y + q.w - f.oy - 0.06, f.levels[i]! + x.height] }, 'w')])},${str(q.name)},.ELEMENT.,.INTERNAL.,$)`);
        pset(el, q.id, 'VED_Room', [['Use', q.use], ['Area_m2', q.l * q.w], ['HeatDemand_Wm2', q.demand], ['HeatDemandBasis', 'entered value, no heat load calculation']]);
        return el;
      });
      if (spaces.length) e(`IFCRELAGGREGATES(${gid(`spaces|${x.id}`)},${oh},$,$,${levels[i]},${list(spaces)})`);
      const own = groupsOfStorey.get(i);
      if (own?.length) e(`IFCRELCONTAINEDINSPATIALSTRUCTURE(${gid(`contain|${x.id}`)},${oh},$,$,${list(own)},${levels[i]})`);
    });
  } else e(`IFCRELCONTAINEDINSPATIALSTRUCTURE(${gid('contain')},${oh},$,$,${list(elements)},${storey})`);
  for (const [k, ids] of systems) {
    const name = k ? design.circuits.find((c) => c.id === k)!.name : lang === 'de' ? 'Erzeugerkreis' : 'Generator circuit';
    const sys = e(`IFCDISTRIBUTIONSYSTEM(${gid(`sys|${k}`)},${oh},${str(name)},$,$,$,.HEATING.)`);
    e(`IFCRELASSIGNSTOGROUP(${gid(`sysrel|${k}`)},${oh},$,$,${list(ids)},$,${sys})`);
    e(`IFCRELSERVICESBUILDINGS(${gid(`sysbld|${k}`)},${oh},$,$,${sys},${list([bld])})`);
  }
  const ts = now.toISOString().slice(0, 19);
  return `ISO-10303-21;\nHEADER;\nFILE_DESCRIPTION(('ViewDefinition [ReferenceView_V1.2]'),'2;1');\nFILE_NAME(${str(`${project.name}.ifc`)},'${ts}',(${str(project.author)}),(''),'VDI Engineering Designer ${VERSION}','VDI Engineering Designer ${VERSION}','');\nFILE_SCHEMA(('IFC4'));\nENDSEC;\nDATA;\n${lines.join('\n')}\nENDSEC;\nEND-ISO-10303-21;\n`;
}
