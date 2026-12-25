import { GroupsTab } from './Arrange';
import { chosen } from '../products/choice';
import { valuesOf } from '../products/nominal';
import { Sizes } from './InsertDialog';
import { ChoiceFields } from './ChoiceFields';
import { useMemo, useState } from 'react';
import { outdoorOnRoof } from '../core/building';
import { assignProduct, INSERTABLE } from '../core/edit';
import type { Kind, RoomOpening } from '../core/model';
import { symbol } from '../core/schematic';
import { circuitTemplate, uid } from '../core/template';
import { CONSUMER, fmt, KIND } from '../i18n';
import { snapshotOf } from '../products/kit';
import type { DbProduct } from '../products/types';
import { useApp } from './context';
import { Check, Num, Pick } from './fields';
import { HouseTab } from './House';
import { Fold } from './ProductData';
import { dragKind } from './Schematic';

const Icon = ({ kind }: { kind: Kind }) => (
  <svg viewBox="-24 -26 48 48" width="34" height="34" aria-hidden>{symbol(kind).map((p, i) => p.t === 'poly' ? (p.close ? <polygon key={i} points={p.pts.join(' ')} className="sym-fill" /> : <polyline key={i} points={p.pts.join(' ')} className="sym-line" />) : p.t === 'circle' ? <circle key={i} cx={p.c[0]} cy={p.c[1]} r={p.r} className="sym-fill" /> : <text key={i} x={p.at[0]} y={p.at[1]} fontSize={p.size} textAnchor="middle" dominantBaseline="central" className="sym-text">{p.text}</text>)}</svg>
);

export type LeftTab = 'house' | 'system' | 'parts' | 'products' | 'groups';

export function LeftPanel({ onOpen, onMain, tab, setTab, onHide }: { onHide: () => void; onOpen: () => void; onMain: () => void; tab: LeftTab; setTab: (t: LeftTab) => void }) {
  const { t, sol } = useApp();
  const house = !!sol.design.building;
  if (tab === 'house' && !house) tab = 'system';
  return (
    <aside className="left">
      <nav className="tabs" role="tablist">
        {([...(house ? [['house', t('Haus', 'House')] as const] : []), ['system', t('Anlage', 'System')], ['parts', t('Bauteile', 'Components')], ['products', t('Produkte', 'Products')], ['groups', t('Gruppen', 'Groups')]] as const).map(([k, l]) => <button key={k} role="tab" aria-selected={tab === k} onClick={() => setTab(k)}>{l}</button>)}
        <button className="hide" title={t('Fenster einklappen', 'Collapse panel')} aria-label={t('Linkes Fenster einklappen', 'Collapse the left panel')} onClick={onHide}>«</button>
      </nav>
      <div className="scroll">{tab === 'house' ? <HouseTab /> : tab === 'system' ? <SystemTab /> : tab === 'parts' ? <PartsTab /> : tab === 'groups' ? <GroupsTab /> : <ProductsTab onOpen={onOpen} onMain={onMain} />}</div>
    </aside>
  );
}

function SystemTab() {
  const { project, sol, change, lang, t, select, selected } = useApp();
  const d = project.design;
  const k = lang === 'de' ? 0 : 1;
  const plant = (patch: Partial<typeof d.plant>) => change({ ...d, plant: { ...d.plant, ...patch } });
  return (
    <>
      <Fold id="generation" title={t('Erzeugung', 'Generation')} open>
        <Pick label={t('Erzeuger', 'Generator')} value={d.plant.generatorType} options={[['heatpump', t('Wärmepumpe', 'Heat pump')], ['boiler', t('Heizkessel', 'Boiler')], ['districtHx', t('Fernwärmeübergabe', 'District heating')]]}
          onChange={(v) => plant({ generatorType: v, generatorName: { heatpump: t('Wärmepumpe', 'Heat pump'), boiler: t('Heizkessel', 'Boiler'), districtHx: t('Fernwärmeübergabe', 'District heating') }[v] })} />
        <div className="grid2">
          <Num label={t('Leistung', 'Output')} unit="kW" value={d.plant.generatorKw} min={0.1} max={50000} onChange={(v) => plant({ generatorKw: v! })} />
          <Num label={t('Vorlauf', 'Supply')} unit="°C" value={d.plant.generatorSupplyT} min={20} max={105} onChange={(v) => plant({ generatorSupplyT: v! })} />
          <Num label={t('Spreizung', 'Spread')} unit="K" value={d.plant.generatorSpread} min={1} max={60} onChange={(v) => plant({ generatorSpread: v! })} />
          <Num label={t('Druckverlust', 'Pressure loss')} unit="kPa" nullable placeholder={t('fehlt', 'missing')} value={d.plant.generatorDpKpa} max={500} onChange={(v) => plant({ generatorDpKpa: v })} />
          {d.building?.outdoor && <Num label={t('Geräte in Kaskade', 'Units in cascade')} value={d.plant.units ?? 1} min={1} max={10} onChange={(v) => plant({ units: Math.round(v!) })} />}
          {d.building?.outdoor && d.building.roof?.type === 'flat' && <Check label={t('Außeneinheiten auf dem Flachdach', 'Outdoor units on the flat roof')} checked={!!d.building.outdoor.roof} onChange={(on) => change(outdoorOnRoof(d, on))} />}
        </div>
        <Pick label={t('Entkopplung', 'Decoupling')} value={d.plant.decoupling} options={[['separator', t('Hydraulische Weiche', 'Hydraulic separator')], ['buffer', t('Pufferspeicher', 'Buffer tank')]]} onChange={(v) => plant({ decoupling: v })} />
        {d.plant.decoupling === 'buffer' && <Num label={t('Speicherinhalt', 'Tank volume')} unit="l" value={d.plant.bufferLitres} min={50} max={20000} onChange={(v) => plant({ bufferLitres: v! })} />}
      </Fold>
      <Fold id="circuits" title={t('Heizkreise', 'Circuits')} note={`${fmt(lang, sol.flows.totalKw, 0)} kW`} open>
        <ul className="tree">
          {d.circuits.map((c) => (
            <li key={c.id}>
              <button className={selected === `circuit:${c.id}` ? 'on' : ''} onClick={() => select(`circuit:${c.id}`)}><b>{c.name}</b><span>{CONSUMER[c.type][k]} · {fmt(lang, c.consumers.reduce((a, u) => a + u.loadKw, 0), 0)} kW · {c.supplyT}/{c.returnT} °C</span></button>
            </li>
          ))}
        </ul>
        <div className="addrow">{(Object.keys(CONSUMER) as (keyof typeof CONSUMER)[]).map((type) => (
          <button key={type} onClick={() => { const c = circuitTemplate(type, CONSUMER[type][k], [15]); change({ ...d, circuits: [...d.circuits, c] }); select(`circuit:${c.id}`); }}>+ {CONSUMER[type][k]}</button>
        ))}</div>
      </Fold>
      <Fold id="rules" title={t('Auslegung', 'Sizing rules')} open>
        <Pick label={t('Rohr', 'Pipe')} value={d.rules.material} options={[['steel', t('Stahl EN 10255 / 10220', 'Steel EN 10255 / 10220')], ['copper', t('Kupfer EN 1057', 'Copper EN 1057')]]} onChange={(material) => change({ ...d, rules: { ...d.rules, material } })} />
        <div className="grid2">
          <Num label={t('Rohrreibung max.', 'Max. friction')} unit="Pa/m" value={d.rules.maxGradient} min={20} max={500} onChange={(v) => change({ ...d, rules: { ...d.rules, maxGradient: v! } })} />
          <Num label={t('Geschwindigkeit', 'Velocity')} unit="m/s" value={d.rules.maxVelocity} min={0.2} max={4} onChange={(v) => change({ ...d, rules: { ...d.rules, maxVelocity: v! } })} />
          <Num label={t('Dämmung', 'Insulation')} unit="mm" value={d.rules.insulationMm} max={200} onChange={(v) => change({ ...d, rules: { ...d.rules, insulationMm: v! } })} />
          <Num label={t('Mindestabstand', 'Clearance')} unit="mm" value={d.rules.clearanceMm} max={500} onChange={(v) => change({ ...d, rules: { ...d.rules, clearanceMm: v! } })} />
        </div>
      </Fold>
      <Fold id="room" title={d.building ? t('Technikraum', 'Plant room') : t('Raum', 'Room')} open>
        {d.building ? <p className="muted">{t('Die Größe folgt aus dem Grundriss.', 'The size follows from the floor plan.')}</p> : <div className="grid3">
          {(['length', 'width', 'height'] as const).map((key) => <Num key={key} label={{ length: t('Länge', 'Length'), width: t('Tiefe', 'Depth'), height: t('Höhe', 'Height') }[key]} unit="m" value={d.room[key]} min={1} max={100} onChange={(v) => change({ ...d, room: { ...d.room, [key]: v! } })} />)}
        </div>}
        {d.room.beams.map((b, i) => (
          <div className="beam" key={b.id}>
            <div className="grid3">{(['x', 'width', 'drop'] as const).map((key) => <Num key={key} label={{ x: t('Unterzug x', 'Beam x'), width: t('Breite', 'Width'), drop: t('Höhe', 'Depth') }[key]} unit="m" value={b[key]} max={100} onChange={(v) => { const beams = structuredClone(d.room.beams); beams[i]![key] = v!; change({ ...d, room: { ...d.room, beams } }); }} />)}</div>
            <button className="link" onClick={() => change({ ...d, room: { ...d.room, beams: d.room.beams.filter((x) => x.id !== b.id) } })}>{t('Unterzug entfernen', 'Remove beam')}</button>
          </div>
        ))}
        <button onClick={() => change({ ...d, room: { ...d.room, beams: [...d.room.beams, { id: uid('b'), x: Math.round(sol.geo.extent.x * 7) / 10, width: 0.3, drop: 0.4 }] } })}>+ {t('Unterzug', 'Beam')}</button>
        {!d.building && <>{(d.room.openings ?? []).map((o) => {
          const set = (p: Partial<RoomOpening>) => change({ ...d, room: { ...d.room, openings: d.room.openings!.map((x) => (x.id === o.id ? { ...x, ...p } : x)) } });
          const name = o.kind === 'door' ? t('Tür', 'Door') : t('Fenster', 'Window');
          return <div className="beam" key={o.id}>
            <Pick label={name} value={o.wall} options={[['back', t('Rückwand', 'Back wall')], ['right', t('Rechte Wand', 'Right wall')], ['front', t('Vorderwand', 'Front wall')], ['left', t('Linke Wand', 'Left wall')]]} onChange={(wall) => set({ wall, at: Math.min(o.at, wall === 'back' || wall === 'front' ? d.room.length : d.room.width) })} />
            <div className="grid3">
              <Num label={t('Mitte', 'Centre')} unit="m" value={o.at} max={100} onChange={(v) => set({ at: v! })} /><Num label={t('Breite', 'Width')} unit="m" value={o.width} min={0.3} max={20} onChange={(v) => set({ width: v! })} /><Num label={t('Höhe', 'Height')} unit="m" value={o.height} min={0.3} max={20} onChange={(v) => set({ height: v! })} />
              {o.kind === 'window' && <Num label={t('Brüstung', 'Sill')} unit="m" value={o.sill} max={20} onChange={(v) => set({ sill: v! })} />}
            </div>
            {o.kind === 'door' && <Check label={t('Öffnet nach außen', 'Opens outwards')} checked={!!o.outward} onChange={(v) => set({ outward: v || undefined })} />}
            <button className="link" onClick={() => change({ ...d, room: { ...d.room, openings: d.room.openings!.filter((x) => x.id !== o.id) } })}>{t(`${name} entfernen`, `Remove ${name.toLowerCase()}`)}</button>
          </div>;
        })}
        {(['door', 'window'] as const).map((kind) => <button key={kind} onClick={() => change({ ...d, room: { ...d.room, openings: [...(d.room.openings ?? []), { id: uid('o'), kind, wall: kind === 'door' ? 'right' : 'back', at: Math.round((kind === 'door' ? d.room.width : d.room.length) * 5) / 10, width: kind === 'door' ? 0.9 : 1.2, height: kind === 'door' ? 2.05 : 1, sill: kind === 'door' ? 0 : 1.2 }] } })}>+ {kind === 'door' ? t('Tür', 'Door') : t('Fenster', 'Window')}</button>)}</>}
      </Fold>
    </>
  );
}

function PartsTab() {
  const { armed, arm, lang, t } = useApp();
  const k = lang === 'de' ? 0 : 1;
  return (
    <section>
      <p className="muted">{t('Bauteil auf eine Leitung im Schema ziehen, oder anklicken und dann die Leitung wählen.', 'Drag a component onto a pipe in the schematic, or click it and then pick the pipe.')}</p>
      <div className="palette">
        {INSERTABLE.map((kind) => (
          <button key={kind} draggable aria-pressed={armed === kind} onDragStart={(e) => dragKind(e, kind, arm)} onDragEnd={() => arm(null)} onClick={() => arm(armed === kind ? null : kind)}><Icon kind={kind} />{KIND[kind][k]}</button>
        ))}
      </div>
    </section>
  );
}

const LIMIT = 100;

function ProductsTab({ onOpen, onMain }: { onOpen: () => void; onMain: () => void }) {
  const { reading, products: db, choice, sol, selected, picked, lang, t, change, project, show } = useApp();
  const [q, setQ] = useState('');
  const [dn, setDn] = useState('');
  const [fit, setFit] = useState(true);
  // Several components of one kind take the same product in one step.
  const comps = picked.map((id) => sol.net.components.get(id)).filter((x) => !!x);
  const typeOf = (circuit: string | null) => project.design.circuits.find((c) => c.id === circuit)?.type;
  const comp = comps.length === picked.length && new Set(comps.map((x) => (x.kind === 'consumer' ? typeOf(x.circuit) : x.kind))).size === 1 ? comps[0] : undefined;
  const device = selected ? sol.devices.find((x) => x.id === selected) : undefined;
  const heater = comp?.kind === 'consumer' ? typeOf(comp.circuit) : undefined;
  /** VDI 3805 part of the heaters of a circuit. */
  const part = heater ? { radiator: 6, dhw: 20, floor: 0, ahu: 0, fancoil: 0 }[heater as string] : comp?.kind === 'separator' && project.design.plant.decoupling === 'buffer' ? 20 : undefined;
  const all = useMemo(() => db?.products ?? [], [db]);
  const within = useMemo(() => chosen(all, choice), [all, choice]);
  const dns = useMemo(() => [...new Set(all.flatMap((p) => valuesOf(p, 'dn')))].sort((a, b) => a - b), [all]);
  const found = useMemo(() => {
    const words = q.toLowerCase().split(/\s+/).filter(Boolean);
    const list = within.filter((p) => (!dn || valuesOf(p, 'dn').includes(Number(dn))) && (!fit || !comp || (part ? p.part === part : p.kinds.includes(comp.kind))) && words.every((w) => p.haystack.includes(w)));
    // With a component selected, sizes closest to its pipe come first.
    const pipe = comp && sol.sizes.comps.get(comp.id);
    const off = (p: DbProduct) => Math.min(1e4, ...valuesOf(p, 'dn').map((x) => Math.abs(x - (pipe ?? 0))));
    return pipe ? list.sort((a, b) => off(a) - off(b)) : list;
  }, [within, q, dn, fit, comp, part, sol]);
  const assign = (p: DbProduct) => {
    // A radiator keeps the length it was drawn with, or the nearest one of the range.
    const length = (id: string) => { const drawn = project.design.circuits.flatMap((c) => c.consumers.map((u) => ({ id: `${c.id}.${u.id}`, u }))).find((x) => x.id === id)?.u.place?.size[0]; return drawn && p.lengths.length ? p.lengths.reduce((a, x) => (Math.abs(x - drawn) < Math.abs(a - drawn) ? x : a)) : undefined; };
    change((device ? [device.id] : picked).reduce((d, id) => assignProduct(d, id, snapshotOf(p, db!, length(id))), project.design));
  };
  const any = ['', t('Alle', 'All')] as const;
  return (
    <>
      <section>
        <div className="addrow"><button className={db ? '' : 'primary'} onClick={onOpen}>{db ? t('Andere Datenbank öffnen', 'Open another database') : t('Produktdatenbank öffnen', 'Open product database')}</button><button onClick={onMain}>{t('Hauptdatenbank', 'Main database')}</button></div>
        {!db && reading && <p role="status">{t('Die Hauptdatenbank wird gelesen …', 'Reading the main database …')}</p>}
        {db ? <details><summary className="filename">{db.file}<span>{db.products.length.toLocaleString(lang)} {t('Varianten', 'variants')}</span></summary>
          <ul className="plain">{db.imports.map((i, k) => <li key={k}><i className={`dot qa-${i.qa.toLowerCase()}`} title={`QA ${i.qa || '–'}`} /> {i.file}, {t('Blatt', 'Part')} {i.part}, {t('Datenstand', 'data date')} {i.dataDate}. {i.status}</li>)}</ul>
          {db.skipped.map((s) => <p className="muted" key={s.reason}>{s.reason}: {t(`${s.n} unlesbare Werte nicht übernommen`, `${s.n} unreadable values not used`)}</p>)}
        </details>
          : <p className="muted">{t('Access-Datenbank des VDI DMS Kit wählen: VDI_Backend.accdb oder eine Projektdatenbank. Sie wird nur gelesen und bleibt auf diesem Rechner. Import und Pflege der Kataloge bleiben im Kit.', 'Choose the Access database of the VDI DMS Kit: VDI_Backend.accdb or a project database. It is only read and stays on this computer. Importing and maintaining catalogues stays in the kit.')}</p>}
      </section>
      {db && (
        <section>
          <input className="search" type="search" placeholder={t('Produkt, Artikelnummer, EAN, Baureihe', 'Product, article number, EAN, range')} value={q} onChange={(e) => setQ(e.target.value)} aria-label={t('Produktsuche', 'Product search')} />
          <ChoiceFields />
          <div className="grid2">
            <Pick label="DN" value={dn} options={[any, ...dns.map((x) => [String(x), String(x)] as const)]} onChange={setDn} />
          </div>
          {comp && <label className="check"><input type="checkbox" checked={fit} onChange={(e) => setFit(e.target.checked)} /> {t('Nur', 'Only')} {part ? `${t('Blatt', 'Part')} ${part}` : KIND[comp.kind][lang === 'de' ? 0 : 1]}</label>}
          <p className="muted">{found.length.toLocaleString(lang)} {t('Treffer', 'results')}{found.length > LIMIT ? t(`, die ersten ${LIMIT} werden gezeigt`, `, showing the first ${LIMIT}`) : ''}. {comps.length > 1 && comp ? t(`Zuordnen gilt für ${comps.length} Bauteile.`, `Assign applies to ${comps.length} components.`) : !comp && !device && t('Bauteil im Schema wählen, um ein Produkt zuzuordnen.', 'Select a component in the schematic to assign a product.')}</p>
          <ul className="products">
            {found.slice(0, LIMIT).map((p) => (
              <li key={`${p.src}-${p.source.productId}-${p.source.variant}-${p.key}`}>
                <div><b>{p.name}</b><span>{p.manufacturer}{p.articleNo && ` · ${p.articleNo}`}</span>
                  <span className="chips"><i className={`dot qa-${p.source.qa.toLowerCase()}`} title={`QA ${p.source.qa || '–'}, ${p.source.status}`} /><Sizes p={p} />{p.props.kvs && <i>kvs {fmt(lang, p.props.kvs.value, 2)}</i>}{p.lengths.length > 1 ? <i>{fmt(lang, p.lengths[0], 0)}–{fmt(lang, p.lengths[p.lengths.length - 1], 0)} mm</i> : p.props.length && <i>{fmt(lang, p.props.length.value, 0)} mm</i>}{p.part === 6 && p.props.height && <i>H {fmt(lang, p.props.height.value, 0)}</i>}{p.part === 6 && p.props.width && <i>{t('T', 'D')} {fmt(lang, p.props.width.value, 0)}</i>}{p.levels.coarse && <i className="lod" title="VDI 3805, 970.02">{t('Grob', 'Coarse')}</i>}{p.levels.fine && <i className="lod" title="VDI 3805, 970.03">{t('Fein', 'Fine')}</i>}</span></div>
                <span className="acts">{(p.levels.coarse || p.levels.fine) && <button onClick={() => show(snapshotOf(p, db))}>{t('Ansehen', 'View')}</button>}
                {(comp || device) && <button onClick={() => assign(p)}>{t('Zuordnen', 'Assign')}</button>}</span>
              </li>
            ))}
          </ul>
        </section>
      )}
    </>
  );
}
