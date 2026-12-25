import { groupsOf, membersOf, removeAll } from '../core/arrange';
import { ArrangeForm, PlaceRows, SelectionProps, TurnRow } from './Arrange';
import { hasCurve } from '../core/curves';
import { editFree, removeItem, setOverride } from '../core/edit';
import { onWall, supportOf, type Vec3 } from '../core/geometry';
import { Swatch } from './Library';
import { heatingJoints } from '../core/joints';
import { objectOf } from '../core/objects';
import { systemOf } from '../core/systems';
import { fullName, type CircuitInput, type ConsumerInput, type Material, type Override, type ProductSnapshot, type PropKey } from '../core/model';
import { PIPE_SIZES, PIPE_STANDARD, PIPE_DENSITY, ROUGHNESS, type PipeSize } from '../core/pipes';
import { uid } from '../core/template';
import { CONSUMER, fmt, issueText, KIND, nameOf } from '../i18n';
import { partName } from '../products/registry';
import { density } from '../core/fluid';
import { FixButton } from './FixButton';
import { useApp } from './context';
import { LOOP_ID } from '../core/solarLoop';
import { LoopProps } from './SolarLoop';
import { BypassProps, LinkProps } from './Links';
import { reliefOfBypass } from '../core/links';
import { RunProps, serviceProps } from './Services';
import { HeaterFold, HouseFields, houseProps } from './House';
import { ClearFold, DimList } from './Measure';
import { Fold, ProductData } from './ProductData';
import { Badge, Check, Num, Pick, Row, Text } from './fields';
import { PumpCurve } from './PumpCurve';

export const PROP: Record<PropKey, [string, string, string]> = {
  dn: ['Nennweite', 'Nominal diameter', ''], kvs: ['kvs', 'kvs', 'm³/h'], kvsMin: ['kleinster kv', 'Smallest kv', 'm³/h'], zeta: ['ζ', 'ζ', ''], pn: ['Nenndruck PN', 'Pressure rating PN', ''],
  tMax: ['Temperatur max.', 'Max. temperature', '°C'], tMin: ['Temperatur min.', 'Min. temperature', '°C'], length: ['Baulänge', 'Length', 'mm'], width: ['Breite', 'Width', 'mm'], height: ['Höhe', 'Height', 'mm'],
  reach: ['Ausladung ab Rohrachse', 'Reach from pipe axis', 'mm'], weight: ['Masse', 'Mass', 'kg'], power: ['Leistung', 'Power', 'kW'], dp: ['Druckverlust', 'Pressure loss', 'kPa'], volume: ['Inhalt', 'Volume', 'l'], headMax: ['Förderhöhe max.', 'Max. head', 'm'], flowMax: ['Förderstrom max.', 'Max. flow', 'm³/h'],
};

export function Properties({ children, onHide }: { children?: React.ReactNode; onHide: () => void }) {
  const { t } = useApp();
  return <aside className="right"><nav className="tabs"><b>{t('Eigenschaften', 'Properties')}</b><button className="hide" title={t('Fenster einklappen', 'Collapse panel')} aria-label={t('Rechtes Fenster einklappen', 'Collapse the right panel')} onClick={onHide}>»</button></nav><Content />{children}</aside>;
}

function Content() {
  const { selected, picked, sol, t, lang } = useApp();
  if (picked.length > 1) { const runs = sol.design.building?.services?.runs ?? []; return picked.every((id) => runs.some((x) => x.id === id)) ? <RunProps ids={picked} /> : <SelectionProps />; }
  if (selected?.startsWith('circuit:')) return <CircuitProps id={selected.slice(8)} />;
  if (selected && sol.net.pipes.has(selected)) return <PipeProps id={selected} />;
  if (selected && sol.design.links?.some((l) => l.id === selected)) return <LinkProps id={selected} />;
  if (selected && reliefOfBypass(selected)) return <BypassProps id={selected} />;
  if (selected === LOOP_ID && sol.design.building?.solarLoop) return <LoopProps />;
  const service = selected && serviceProps(sol, selected);
  if (service) return service();
  const inHouse = selected && houseProps(sol.design, selected);
  if (inHouse) return inHouse();
  if (selected && sol.net.components.has(selected)) return <CompProps id={selected} />;
  if (selected && sol.design.free?.some((x) => x.id === selected)) return <FreeProps id={selected} />;
  const f = sol.flows;
  return (
    <div className="scroll">{sol.design.building && <HouseFields />}{sol.net.components.size > 0 && <><Fold id="plant" title={t('Anlage', 'System')} open>
      <Row label={t('Gesamtleistung', 'Total load')}>{fmt(lang, f.totalKw)} kW</Row>
      <Row label={t('Erzeugerstrom', 'Generator flow')}>{fmt(lang, f.generatorMass, 0)} kg/h</Row>
      <Row label={t('Verbraucherstrom', 'Consumer flow')}>{fmt(lang, f.secondaryMass, 0)} kg/h</Row>
      <Row label={t('Verteiler Vorlauf', 'Header supply')}>{fmt(lang, f.headerSupplyT)} °C</Row>
      <Row label={t('Sammler Rücklauf', 'Header return')}>{fmt(lang, f.headerReturnT)} °C</Row>
      <Row label={t('Erzeuger Rücklauf', 'Generator return')}>{fmt(lang, f.generatorReturnT)} °C</Row>
      <Row label={t('Verteiler', 'Header')}>DN {sol.sizes.header.dn}</Row>
    </Fold>
    <Fold id="plantfacts" title={t('Mengen und Raum', 'Quantities and room')} open><PlantFacts /></Fold></>}
    <DimList />
    <section><p className="muted">{t('Bauteil oder Leitung anklicken, um Werte zu sehen und zu ändern.', 'Click a component or pipe to see and change its values.')}</p></section></div>
  );
}

/** Quantities of the whole plant room, all calculated from the design. */
function PlantFacts() {
  const { sol, lang, t } = useApp();
  const m = sol.design.rules.material;
  let [length, water, mass] = [0, 0, 0];
  for (const s of sol.hyd.sections.values()) { const x = pipeFacts(m, sol.sizes.pipes.get(s.id)!.size, s.length, s.t); length += s.length; water += x.litres; mass += x.kg; }
  const { room } = sol.design;
  const parts = [...sol.net.components.values()].filter((c) => sol.geo.bodies.some((b) => b.comp === c.id));
  const known = parts.filter((c) => sol.design.overrides[c.id]?.product).length;
  return <>
    <Row label={t('Heizkreise', 'Circuits')}>{sol.design.circuits.length}</Row>
    <Row label={t('Rohrlänge gesamt', 'Total pipe length')}>{fmt(lang, length)} m <Badge q="calculated" /></Row>
    <Row label={t('Wasserinhalt der Rohre', 'Water in the pipes')}>{fmt(lang, water)} l <Badge q="calculated" /></Row>
    <Row label={t('Masse der Rohre, leer', 'Mass of the pipes, empty')}>{fmt(lang, mass, 0)} kg <Badge q="calculated" /></Row>
    <Row label={t('Rohr', 'Pipe')}>{PIPE_STANDARD[m]}</Row>
    <Row label={t('Bauteile mit Produkt', 'Components with a product')}>{known} {t('von', 'of')} {parts.length}</Row>
    <Row label={t('Raum', 'Room')}>{fmt(lang, room.length, 2)} × {fmt(lang, room.width, 2)} × {fmt(lang, room.height, 2)} m</Row>
    <Row label={t('Platzbedarf der Anlage', 'Space taken by the plant')}>{fmt(lang, sol.geo.extent.x, 2)} × {fmt(lang, sol.geo.extent.y, 2)} × {fmt(lang, sol.geo.top, 2)} m</Row>
  </>;
}

/** Water content and empty mass of a straight pipe; bends count with their length on the axis. */
function pipeFacts(m: Material, size: PipeSize, length: number, temperature: number): { litres: number; kg: number; water: number } {
  const litres = Math.PI / 4 * (size.id / 100) ** 2 * length * 10;
  return { litres, kg: Math.PI / 4 * (size.od ** 2 - size.id ** 2) / 1e6 * length * PIPE_DENSITY[m], water: litres * density(temperature) / 1000 };
}

function Issues({ ids }: { ids: string[] }) {
  const { sol, lang } = useApp();
  const list = sol.issues.filter((i) => i.code !== 'freeProducts' && (ids.includes(i.target) || ids.includes(String(i.args.b ?? ''))));
  return <>{list.map((i, k) => { const x = issueText(sol, i, lang); return <div key={k} className={`note ${i.severity}`}><b>{x.title}</b>{x.fix}<FixButton issue={i} /></div>; })}</>;
}

function PipeProps({ id }: { id: string }) {
  const { sol, lang, t, change, project, select } = useApp();
  const s = sol.hyd.sections.get(id)!;
  const { fixed, size } = sol.sizes.pipes.get(id)!;
  const pipe = sol.net.pipes.get(id)!;
  const { material } = project.design.rules;
  const facts = pipeFacts(material, size, s.length, s.t);
  return (
    <div className="scroll"><section>
      <h2>{nameOf(sol, id, lang)}</h2>
      <Issues ids={[id]} />
      <Pick label={t('Nennweite', 'Pipe size')} value={fixed ? String(s.dn) : ''} options={[['', t(`Automatisch (DN ${s.dn})`, `Automatic (DN ${s.dn})`)], ...PIPE_SIZES[project.design.rules.material].map((p) => [String(p.dn), `DN ${p.dn} (${p.od} × ${p.wall})`] as const)]} onChange={(v) => change(setOverride(project.design, id, { dn: v ? Number(v) : undefined }))} />
      <Row label={t('Massenstrom', 'Mass flow')}>{fmt(lang, s.mass, 0)} kg/h</Row>
      <Row label={t('Volumenstrom', 'Volume flow')}>{fmt(lang, s.volume, 3)} m³/h</Row>
      <Row label={t('Temperatur', 'Temperature')}>{fmt(lang, s.t)} °C</Row>
      <Row label={t('Geschwindigkeit', 'Velocity')}>{fmt(lang, s.v, 2)} m/s</Row>
      <Row label={t('Reynolds-Zahl', 'Reynolds number')}>{fmt(lang, s.re, 0)}</Row>
      <Row label={t('Rohrreibung', 'Friction')}>{fmt(lang, s.gradient, 0)} Pa/m <Badge q="calculated" /></Row>
      <Row label={t('Länge', 'Length')}>{fmt(lang, s.length, 2)} m</Row>
      <Row label={t('Bögen', 'Elbows')}>{s.elbows}</Row>
      <Row label={t('Druckverlust', 'Pressure loss')}>{fmt(lang, s.dp, 2)} kPa <Badge q={s.quality} /></Row>
      <Row label={t('davon Rohrreibung', 'of which friction')}>{fmt(lang, s.friction, 2)} kPa</Row>
      <Row label={t('davon Bögen und Einzelwiderstände', 'of which bends and local losses')}>{fmt(lang, s.local, 2)} kPa</Row>
    </section>
    <Fold id="pipe" title={t('Rohr', 'Pipe')} open>
      <Row label={t('Werkstoff', 'Material')}>{material === 'steel' ? t('Stahl', 'steel') : t('Kupfer', 'copper')}</Row>
      <Row label={t('Maßnorm', 'Dimension standard')}>{PIPE_STANDARD[material]}</Row>
      <Row label={t('Außendurchmesser × Wand', 'Outside diameter × wall')}>{fmt(lang, size.od)} × {fmt(lang, size.wall)} mm</Row>
      <Row label={t('Innendurchmesser', 'Inside diameter')}>{fmt(lang, size.id)} mm</Row>
      <Row label={t('Rauheit', 'Roughness')}>{fmt(lang, ROUGHNESS[material], 4)} mm</Row>
      <Row label={t('Dämmdicke', 'Insulation thickness')}>{project.design.rules.insulationMm} mm</Row>
      <Row label={t('Durchmesser mit Dämmung', 'Diameter with insulation')}>{fmt(lang, size.od + 2 * project.design.rules.insulationMm)} mm</Row>
      <Row label={t('Wasserinhalt', 'Water content')}>{fmt(lang, facts.litres, 2)} l <Badge q="calculated" /></Row>
      <Row label={t('Masse leer', 'Mass, empty')}>{fmt(lang, facts.kg)} kg <Badge q="calculated" /></Row>
      <Row label={t('Masse gefüllt, ohne Dämmung', 'Mass, filled, without insulation')}>{fmt(lang, facts.kg + facts.water)} kg <Badge q="calculated" /></Row>
    </Fold>
    <Fold id="course" title={t('Verlauf', 'Course')} open>
      <Row label="System"><Swatch x={systemOf(sol.design, pipe)} /> {systemOf(sol.design, pipe).code}, {systemOf(sol.design, pipe).name[lang === 'de' ? 0 : 1]}</Row>
      <Row label={t('Seite', 'Side')}>{pipe.side === 's' ? t('Vorlauf', 'supply') : t('Rücklauf', 'return')}</Row>
      <Row label={t('Von', 'From')}><button className="link" onClick={() => select(pipe.from.c)}>{nameOf(sol, pipe.from.c, lang)}</button></Row>
      <Row label={t('Nach', 'To')}><button className="link" onClick={() => select(pipe.to.c)}>{nameOf(sol, pipe.to.c, lang)}</button></Row>
      <Row label={t('Wasserdichte', 'Water density')}>{fmt(lang, density(s.t))} kg/m³</Row>
    </Fold></div>
  );
}

function CompProps({ id }: { id: string }) {
  const { sol, lang, t, change, project, select, show, curves } = useApp();
  const k = lang === 'de' ? 0 : 1;
  const c = sol.net.components.get(id)!;
  const part = objectOf(sol.design, c);
  const r = sol.hyd.comps.get(id);
  const o = project.design.overrides[id];
  const pump = sol.hyd.pumps.get(id);
  const set = (p: Parameters<typeof setOverride>[2]) => change(setOverride(project.design, id, p));
  const canResist = !['generator', 'consumer', 'separator', 'headerS', 'headerR', 'tee', 'pump', 'balancing', 'relief'].includes(c.kind);
  const consumer = sol.hyd.consumers.get(id);
  return (
    <div className="scroll">
      <section>
        <h2>{nameOf(sol, id, lang)}</h2>
        <p className="muted">{KIND[c.kind][k]}</p>
        <Row label={t('Bauteilart', 'Part type')}>{part.name[k]}</Row>
        <Row label="IFC">{part.ifc[0]}{part.ifc[1] !== '.USERDEFINED.' && part.ifc[1] !== '.NOTDEFINED.' && ` ${part.ifc[1].replace(/\./g, '')}`}</Row>
        <Issues ids={[id]} />
        {pump && <>
          <Row label={t('Förderstrom', 'Flow')}>{fmt(lang, pump.volume, 2)} m³/h</Row>
          <Row label={t('Förderhöhe', 'Head')}>{pump.dp.quality === 'missing' ? '> ' : ''}{fmt(lang, pump.headM, 2)} m <Badge q={pump.dp.quality} /></Row>
          <Row label={t('Druckverlust', 'Pressure loss')}>{pump.dp.quality === 'missing' ? '> ' : ''}{fmt(lang, pump.dp.value)} kPa</Row>
          {pump.critical && <Row label={t('Ungünstigster Verbraucher', 'Critical consumer')}><button className="link" onClick={() => select(pump.critical)}>{nameOf(sol, pump.critical, lang)}</button></Row>}
          {pump.missing.length > 0 && <div className="note warning"><b>{t('Förderhöhe unvollständig', 'Head incomplete')}</b>{t('Es fehlen Druckverluste von: ', 'Pressure losses are missing for: ')}{pump.missing.map((m, i) => <span key={m}>{i > 0 && ', '}<button className="link" onClick={() => select(m)}>{nameOf(sol, m, lang)}</button></span>)}</div>}
          {o?.product?.curve && <PumpCurve curve={o.product.curve} duty={[pump.volume, pump.headM]} op={pump.operating} />}
        </>}
        {!pump && r && <>
          <Row label="DN">{c.kind.startsWith('header') ? sol.sizes.header.dn : r.dn}</Row>
          <Row label={t('Volumenstrom', 'Volume flow')}>{fmt(lang, r.volume, 2)} m³/h</Row>
          {r.kvs && <Row label={c.kind === 'balancing' ? t('Erforderlicher kv', 'Required kv') : 'kvs'}>{fmt(lang, r.kvs.value, 2)} m³/h <Badge q={r.kvs.quality} /></Row>}
          {r.zeta !== null && <Row label="ζ">{fmt(lang, r.zeta, 2)} <Badge q={r.dp.quality} /></Row>}
          <Row label={t('Druckverlust', 'Pressure loss')}>{fmt(lang, r.dp.value, 2)} kPa <Badge q={r.dp.quality} /></Row>
          {r.authority !== undefined && <Row label={t('Ventilautorität', 'Valve authority')}>{fmt(lang, r.authority, 2)}</Row>}
        </>}
        {['pump', 'mix3', 'zoneValve', 'balancing', 'relief'].includes(c.kind) && <button onClick={() => curves(id)}>{t('Kennlinien und Einstellung', 'Curves and settings')}</button>}
        {consumer && <>
          <Row label={t('Druckverlust des Kreises', 'Loop pressure loss')}>{consumer.loop.quality === 'missing' ? '> ' : ''}{fmt(lang, consumer.loop.value)} kPa</Row>
          <Row label={t('Überschuss', 'Excess')}>{fmt(lang, consumer.excess)} kPa</Row>
        </>}
        {c.kind === 'separator' && project.design.plant.decoupling === 'separator' && <Row label={t('Erforderlicher Durchmesser', 'Required diameter')}>{fmt(lang, sol.sizes.separatorD * 1000, 0)} mm <Badge q="estimate" /></Row>}
      </section>
      {consumer && <HeaterFold id={id} />}
      {sol.geo.spots.has(id) && <ArrangeForm />}
      <Operation id={id} />
      {canResist && <Fold id="ownvalues" title={t('Eigene Werte', 'Own values')} open>
        <div className="grid2">
          <Num label="kvs" unit="m³/h" nullable min={0.01} value={o?.kvs ?? null} placeholder={t('auto', 'auto')} onChange={(v) => set({ kvs: v ?? undefined })} />
          <Num label="ζ" nullable max={500} value={o?.zeta ?? null} placeholder={t('auto', 'auto')} onChange={(v) => set({ zeta: v ?? undefined })} />
        </div>
      </Fold>}
      {sol.geo.bodies.some((b) => b.comp === id) && <ClearFold ids={[id]} />}
      {o?.product && <Fold id="product" title={t('Produkt', 'Product')} open>
        <ProductRows product={o.product} />
        {o.product.shape && !o.product.shape.axis && c.kind !== 'generator' && <div className="note">{t('Das Produkt hat keine zwei gegenüberliegenden Anschlüsse. In der Anlage bleibt deshalb das Symbol; die echte Form zeigt die Produktansicht.', 'The product has no two opposite connections. The plant therefore keeps the symbol; the product view shows the real shape.')}</div>}
        {c.kind === 'generator' && <GeneratorJoints o={o} set={set} />}
        <div className="addrow">{(o.product.shape?.coarse || o.product.shape?.fine) && <button onClick={() => show(o.product!)}>{t('Produktansicht', 'Product view')}</button>}
        <button onClick={() => set({ product: undefined })}>{t('Zuordnung lösen', 'Unassign')}</button></div>
      </Fold>}
      {o?.product && <ProductData product={o.product} />}
      {c.chainItem && <section>
        <Text label={t('Bezeichnung', 'Label')} value={o?.label ?? ''} onChange={(v) => set({ label: v || undefined })} />
        <Check label={t('Gegen Fließrichtung eingebaut', 'Installed against the flow')} checked={!!o?.reversed} onChange={(v) => set({ reversed: v || undefined })} />
        <button className="danger" onClick={() => { change(removeItem(project.design, sol.net, id)); select(null); }}>{t('Bauteil entfernen', 'Remove component')}</button>
      </section>}
      {c.circuit && <section><button className="link" onClick={() => select(`circuit:${c.circuit}`)}>{t('Heizkreis bearbeiten', 'Edit circuit')}</button></section>}
    </div>
  );
}

/** Which connections of the generator carry the heating water. The catalogue names their direction, not what flows. */
function GeneratorJoints({ o, set }: { o: Override; set: (p: Partial<Override>) => void }) {
  const { lang, t } = useApp();
  const ports = o.product?.shape?.ports ?? [];
  const now = heatingJoints(o);
  if (!now) return <div className="note">{t('Die Rohre enden an angenommenen Stellen: Das Produkt nennt keinen Eintritt und Austritt.', 'The pipes end at assumed positions: the product states no inlet and outlet.')}</div>;
  const box = o.product!.shape!.box!;
  const name = (i: number) => {
    const p = ports[i]!;
    const k = [0, 1, 2].reduce((m, j) => (Math.abs(p.d[j]!) > Math.abs(p.d[m]!) ? j : m), 0);
    const side = ([[['links', 'left'], ['rechts', 'right']], [['vorn', 'front'], ['hinten', 'back']], [['unten', 'bottom'], ['oben', 'top']]] as [string, string][][])[k]![p.d[k]! > 0 ? 1 : 0]!;
    return `${i + 1}: ${{ in: t('Eintritt', 'inlet'), out: t('Austritt', 'outlet'), '': t('ohne Richtung', 'no direction') }[p.flow]}, ${t(...side)}, ${t('Höhe', 'height')} ${fmt(lang, p.o[2] - box.min[2], 0)} mm`;
  };
  const list = ports.map((_, i) => [String(i), name(i)] as const);
  return <>
    <Pick label={t('Anschluss Vorlauf', 'Supply connection')} value={String(now.out)} options={list.filter(([i]) => Number(i) !== now.in)} onChange={(v) => set({ joints: { in: now.in, out: Number(v) } })} />
    <Pick label={t('Anschluss Rücklauf', 'Return connection')} value={String(now.in)} options={list.filter(([i]) => Number(i) !== now.out)} onChange={(v) => set({ joints: { out: now.out, in: Number(v) } })} />
    {!now.sure && <div className="note warning"><b>{t('Anschlüsse bitte prüfen', 'Please check the connections')}</b>{t('Der Katalog nennt nur Eintritt und Austritt, nicht das Medium. Vorgeschlagen sind die jeweils ersten.', 'The catalogue names only inlet and outlet, not what flows. The first of each is proposed.')} <button onClick={() => set({ joints: { out: now.out, in: now.in } })}>{t('So übernehmen', 'Accept')}</button></div>}
  </>;
}

/** Operating point and position of a component, taken from the pipe that reaches it and from the 3D geometry. */
function Operation({ id }: { id: string }) {
  const { sol, select, lang, t } = useApp();
  const pipes = [...sol.net.pipes.values()].filter((p) => p.from.c === id || p.to.c === id);
  const inlet = pipes.filter((p) => p.to.c === id);
  const outlet = pipes.filter((p) => p.from.c === id);
  const c = sol.net.components.get(id)!;
  const bodies = sol.geo.bodies.filter((b) => b.comp === id);
  const flow = (p: typeof pipes[number]) => sol.hyd.sections.get(p.id);
  const single = inlet.length === 1 && outlet.length === 1 ? flow(inlet[0]!) : undefined;
  const box = bodies.map((b) => (b.shape.type === 'box' ? [b.shape.min, b.shape.max] : [0, 1].map((k) => { const s = b.shape as { a: Vec3; b: Vec3; r: number }; return [0, 1, 2].map((i) => { const way = s.b[i]! - s.a[i]!; const across = Math.abs(way) > 1e-6 ? 0 : s.r; return k ? Math.max(s.a[i]!, s.b[i]!) + across : Math.min(s.a[i]!, s.b[i]!) - across; }); })));
  const min = [0, 1, 2].map((i) => Math.min(...box.map((b) => b[0]![i]!)));
  const max = [0, 1, 2].map((i) => Math.max(...box.map((b) => b[1]![i]!)));
  const pipeRow = (p: typeof pipes[number], label: string) => { const s = flow(p); return s && <Row key={p.id + label} label={label}><button className="link" onClick={() => select(p.id)}>DN {s.dn}, {p.side === 's' ? t('Vorlauf', 'supply') : t('Rücklauf', 'return')}</button><br />{fmt(lang, s.t)} °C, {fmt(lang, s.mass, 0)} kg/h</Row>; };
  return (
    <>
      <Fold id="operation" title={t('Betrieb', 'Operation')} open>
        {c.circuit && <Row label={t('Heizkreis', 'Circuit')}>{nameOf(sol, `circuit:${c.circuit}`, lang)}</Row>}
        {single && <>
          <Row label={t('Massenstrom', 'Mass flow')}>{fmt(lang, single.mass, 0)} kg/h</Row>
          <Row label={t('Temperatur', 'Temperature')}>{fmt(lang, single.t)} °C</Row>
          <Row label={t('Geschwindigkeit im Rohr', 'Velocity in the pipe')}>{fmt(lang, single.v, 2)} m/s</Row>
        </>}
        {inlet.map((p) => pipeRow(p, t('Eintritt', 'Inlet')))}{outlet.map((p) => pipeRow(p, t('Austritt', 'Outlet')))}
      </Fold>
      {bodies.length > 0 && <Fold id="place" title={t('Lage und Maße', 'Position and size')} open>
        <Row label={t('Maße im Modell, x × y × z', 'Size in the model, x × y × z')}>{min.map((v, i) => fmt(lang, (max[i]! - v) * 1000, 0)).join(' × ')} mm</Row>
        <Row label={t('Herkunft der Maße', 'Source of the size')}>{{ catalogue: t('aus Katalog', 'from catalogue'), standard: t('nach Norm', 'per standard'), placeholder: t('Platzhalter', 'placeholder') }[bodies[0]!.basis]}</Row>
        <Row label={t('Mitte x / y', 'Centre x / y')}>{fmt(lang, (min[0]! + max[0]!) / 2, 2)} / {fmt(lang, (min[1]! + max[1]!) / 2, 2)} m</Row>
        <Row label={t('Unterkante / Oberkante', 'Underside / top')}>{fmt(lang, min[2]!, 2)} / {fmt(lang, max[2]!, 2)} m</Row>
        <PlaceRows id={id} />
      </Fold>}
    </>
  );
}

function ProductRows({ product: p }: { product: ProductSnapshot }) {
  const { lang, t } = useApp();
  const k = lang === 'de' ? 0 : 1;
  return (
    <>
      <Row label={t('Hersteller', 'Manufacturer')}>{p.manufacturer}</Row>
      <Row label={t('Bezeichnung', 'Name')}>{p.name}</Row>
      {p.articleNo && <Row label={t('Artikelnummer', 'Article number')}>{p.articleNo}</Row>}
      {p.ean && <Row label="EAN / GTIN">{p.ean}</Row>}
      {(Object.keys(p.props) as PropKey[]).map((x) => <Row key={x} label={PROP[x][k]}>{fmt(lang, p.props[x]!.value, Number.isInteger(p.props[x]!.value) ? 0 : 2)} {PROP[x][2]}</Row>)}
      <Row label="Status">{p.source.status || '–'} <i className={`dot qa-${p.source.qa.toLowerCase()}`} title={`QA ${p.source.qa}`} /></Row>
      <p className="muted src">{p.source.database}, {t('Produkt', 'product')} {p.source.productId}<br />{t('Blatt', 'Part')} {p.part}, {p.source.file}<br />{t('Datenstand', 'Data date')} {p.source.dataDate}</p>
      <Row label={t('Geometrie', 'Geometry')}>{p.shape ? [p.shape.coarse && t('Grob', 'coarse'), p.shape.fine && t('Fein', 'fine')].filter(Boolean).join(', ') || t('nur Anschlüsse', 'connections only') : t('keine im Projekt', 'none in the project')}</Row>
    </>
  );
}

function FreeProps({ id }: { id: string }) {
  const { project, change, select, pick, sol, lang, t, show, place } = useApp();
  const x = project.design.free!.find((f) => f.id === id)!;
  const groups = groupsOf(project.design, id);
  const bundle = groups.find((g) => g.kind === 'bundle');
  const height = Math.round(x.box.max[2] - x.box.min[2]) / 1000;
  const support = supportOf(sol.design.room, x);
  const set = (patch: Parameters<typeof editFree>[2]) => change(editFree(project.design, id, patch));
  return (
    <div className="scroll">
      <section>
        <h2>{fullName(x.product)}</h2>
        <p className="muted">{t('Blatt', 'Part')} {x.product.part}: {partName(x.product.part, lang)}</p>
        <Issues ids={[id]} />
        <div className="note"><b>{t('Frei aufgestellt', 'Free-standing')}</b>{t('Nicht an Leitungen angeschlossen und nicht Teil der Berechnung.', 'Not connected to pipes and not part of the calculation.')}</div>
        <Row label={t('Abmessungen', 'Dimensions')}>{x.basis !== 'placeholder' ? `${x.box.max.map((v, i) => fmt(lang, v - x.box.min[i]!, 0)).join(' × ')} mm` : t('Platzhalter, keine Geometrie in den Daten', 'placeholder, no geometry in the data')}</Row>
        {x.basis === 'dimensions' && <p className="muted">{t('Gezeichnet als Hüllkörper aus Baulänge, Bautiefe und Bauhöhe. Die genaue Form gibt der Hersteller nur als Formel an.', 'Drawn as a box from length, depth and height. The manufacturer gives the exact shape only as formulas.')}</p>}
        {groups.length > 0 && <Row label={t('Gruppe', 'Group')}>{groups.map((g, i) => <span key={g.id}>{i > 0 && ' › '}<button className="link" onClick={() => pick(membersOf(project.design, g.id))}>{g.name}</button></span>)}</Row>}
      </section>
      <ArrangeForm />
      {bundle ? <section><div className="note">{t(`Fester Teil des Bündels „${bundle.name}“. Zum Ändern das Bündel wählen und verschieben oder auflösen.`, `Fixed part of the bundle “${bundle.name}”. Select the bundle to move or dissolve it.`)}</div></section> : <Fold id="position" title={t('Lage, Mitte und Unterkante', 'Position, centre and underside')} open>
        <div className="grid3">{(['x', 'y', 'z'] as const).map((a) => <Num key={a} label={{ x: t('Länge x', 'Length x'), y: t('Tiefe y', 'Depth y'), z: t('Höhe z', 'Height z') }[a]} unit="m" min={-100} max={100} value={x[a]} onChange={(v) => set({ [a]: v! })} />)}</div>
        <TurnRow ids={[id]} />
        <Row label={t('Befestigung', 'Mounting')}>{support ? { floor: t('auf dem Boden', 'on the floor'), wall: t('an der Wand', 'on the wall'), ceiling: t('an der Decke', 'on the ceiling') }[support] : t('keine, hängt frei', 'none, hangs free')}</Row>
        <div className="addrow">
          <button onClick={() => place({ mode: 'room', move: id, mount: support, product: x.product, box: x.box, basis: x.basis, turns: x.turns, angle: x.angle, z: x.z })}>{t('Verschieben', 'Move')}</button>
          <button onClick={() => set({ z: 0 })}>{t('Auf den Boden', 'To the floor')}</button>
          <button onClick={() => set(onWall(sol.design.room, x))}>{t('An die Wand', 'To the wall')}</button>
          <button onClick={() => set({ z: Math.round((sol.design.room.height - height) * 1000) / 1000 })}>{t('An die Decke', 'To the ceiling')}</button>
        </div>
      </Fold>}
      <ClearFold ids={[id]} />
      <Fold id="product" title={t('Produkt', 'Product')} open>
        <ProductRows product={x.product} />
        <div className="addrow">{(x.product.shape?.coarse || x.product.shape?.fine) && <button onClick={() => show(x.product)}>{t('Produktansicht', 'Product view')}</button>}
          {!bundle && <button className="danger" onClick={() => { change(removeAll(project.design, [id])); select(null); }}>{t('Entfernen', 'Remove')}</button>}</div>
      </Fold>
      <ProductData product={x.product} />
    </div>
  );
}

function CircuitProps({ id }: { id: string }) {
  const { project, change, select, sol, lang, t, curves } = useApp();
  const d = project.design;
  const c = d.circuits.find((x) => x.id === id);
  if (!c) return null;
  const k = lang === 'de' ? 0 : 1;
  const set = (patch: Partial<CircuitInput>) => change({ ...d, circuits: d.circuits.map((x) => (x.id === id ? { ...x, ...patch } : x)) });
  const setU = (uidv: string, patch: Partial<ConsumerInput>) => set({ consumers: c.consumers.map((u) => (u.id === uidv ? { ...u, ...patch } : u)) });
  const at = d.circuits.indexOf(c);
  const move = (n: number) => { const l = [...d.circuits]; l.splice(at, 1); l.splice(at + n, 0, c); change({ ...d, circuits: l }); };
  return (
    <div className="scroll">
      <section>
        <h2>{c.name}</h2>
        <Issues ids={[...sol.net.components.values()].filter((x) => x.circuit === id).map((x) => x.id)} />
        <Text label={t('Name', 'Name')} value={c.name} onChange={(name) => name.trim() && set({ name })} />
        <Pick label={t('Verbraucherart', 'Consumer type')} value={c.type} options={(Object.keys(CONSUMER) as CircuitInput['type'][]).map((x) => [x, CONSUMER[x][k]] as const)} onChange={(type) => set({ type })} />
        <div className="grid2">
          <Num label={t('Vorlauf', 'Supply')} unit="°C" value={c.supplyT} min={15} max={105} onChange={(v) => set({ supplyT: v! })} />
          <Num label={t('Rücklauf', 'Return')} unit="°C" value={c.returnT} min={10} max={100} onChange={(v) => set({ returnT: v! })} />
        </div>
        <Pick label={t('Rückführung', 'Return layout')} value={c.returnType} options={[['direct', t('Zweirohr, direkt', 'Two-pipe, direct')], ['reverse', t('Tichelmann', 'Reverse return')]]} onChange={(returnType) => set({ returnType })} />
        {hasCurve(c) && <button onClick={() => curves(c.id)}>{t('Heizkurve und Betrieb', 'Heating curve and operation')}</button>}
      </section>
      <Fold id="consumers" title={t('Verbraucher', 'Consumers')} note={`${c.consumers.length}`} open>
        {c.consumers.map((u) => (
          <details key={u.id} open={c.consumers.length < 3}>
            <summary>{u.name}<span>{fmt(lang, u.loadKw)} kW{u.dpKpa === null ? ` · ${t('Δp fehlt', 'Δp missing')}` : ''}</span></summary>
            <Text label={t('Name', 'Name')} value={u.name} onChange={(name) => setU(u.id, { name })} />
            <div className="grid2">
              <Num label={t('Leistung', 'Load')} unit="kW" value={u.loadKw} min={0.01} max={10000} onChange={(v) => setU(u.id, { loadKw: v! })} />
              <Num label={t('Druckverlust', 'Pressure loss')} unit="kPa" nullable placeholder={t('fehlt', 'missing')} value={u.dpKpa} max={500} onChange={(v) => setU(u.id, { dpKpa: v })} />
              <Num label={t('Hauptleitung', 'Main length')} unit="m" value={u.mainLength} max={2000} onChange={(v) => setU(u.id, { mainLength: v! })} />
              <Num label={t('Anbindung', 'Branch length')} unit="m" value={u.branchLength} max={2000} onChange={(v) => setU(u.id, { branchLength: v! })} />
            </div>
            <Check label={t('Strangregulierventil', 'Balancing valve')} checked={u.balancing} onChange={(balancing) => setU(u.id, { balancing })} />
            {c.consumers.length > 1 && <button className="link" onClick={() => set({ consumers: c.consumers.filter((x) => x.id !== u.id) })}>{t('Entfernen', 'Remove')}</button>}
          </details>
        ))}
        <button onClick={() => { const last = c.consumers[c.consumers.length - 1]!; set({ consumers: [...c.consumers, { ...last, id: uid('u'), name: `${c.name} ${c.consumers.length + 1}`, balancing: true }] }); }}>+ {t('Verbraucher', 'Consumer')}</button>
      </Fold>
      <section>
        <div className="addrow">
          <button disabled={at === 0} onClick={() => move(-1)}>← {t('Position', 'Position')}</button>
          <button disabled={at === d.circuits.length - 1} onClick={() => move(1)}>{t('Position', 'Position')} →</button>
          <button className="danger" disabled={d.circuits.length === 1} onClick={() => { change({ ...d, circuits: d.circuits.filter((x) => x.id !== id) }); select(null); }}>{t('Heizkreis löschen', 'Delete circuit')}</button>
        </div>
      </section>
    </div>
  );
}
