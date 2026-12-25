import { useState } from 'react';
import { DOOR_HEIGHTS, scheduleOf, toModule } from '../core/doors';
import { OPENINGS, typeOf } from '../core/openings';
import { copyStorey } from '../core/office';
import { electricProps, EquipButtons } from './Electric';
import { addStorey, area, badRooms, copyRooms, editBuilding, editHeater, editItem, editRoom, editStorey, removeHouse, surface } from '../core/building';
import { lengthFor, radiatorOutputs } from '../core/radiator';
import { LOOP, USE_ORDER } from '../core/house';
import { assignProduct } from '../core/edit';
import { sameMaker } from '../products/changes';
import { snapshotOf } from '../products/kit';
import type { Building, Design, ItemKind, Opening, OpeningType, RoomUse } from '../core/model';
import { DEVICE, fmt, nameOf, SIGNAL } from '../i18n';
import { STAIR } from '../core/stairs';
import { heightsOf, ratingOf, roofOf, setRoof } from '../core/roof';
import { ROOF_TYPE } from '../i18n';
import { roofProps } from './RoofPanel';
import { StairManager, StairProps } from './Stairs';
import { useApp } from './context';
import { Badge, Check, Num, Pick, Row, Text } from './fields';
import { Fold, ProductData } from './ProductData';

export const USE: Record<RoomUse, [string, string]> = {
  plant: ['Technikraum', 'Plant room'], storage: ['Lager', 'Storage'], laundry: ['Waschküche', 'Wash room'], living: ['Wohnzimmer', 'Living room'], dining: ['Esszimmer', 'Dining room'], kitchen: ['Küche', 'Kitchen'],
  study: ['Arbeitszimmer', 'Study'], bedroom: ['Schlafzimmer', 'Bedroom'], bath: ['Bad', 'Bathroom'], hall: ['Flur', 'Hall'], garage: ['Garage', 'Garage'], other: ['Raum', 'Room'],
  office: ['Büro', 'Office'], meeting: ['Besprechung', 'Meeting room'], conference: ['Konferenzsaal', 'Conference hall'], reception: ['Empfang', 'Reception'], server: ['Serverraum', 'Server room'], wc: ['WC', 'Restroom'],
  hvac: ['Lüftungszentrale', 'HVAC room'], fire: ['Löschanlagenraum', 'Fire safety room'], electric: ['Elektroraum', 'Electrical room'], packing: ['Verpackung', 'Packing area'], stairwell: ['Treppenraum', 'Stairwell'], lift: ['Aufzug', 'Lift'],
};
export const ITEM_NAME: Record<ItemKind, [string, string]> = { washer: ['Waschmaschine', 'Washing machine'], dryer: ['Trockner', 'Dryer'], sink: ['Waschbecken', 'Sink'], freezer: ['Gefrierschrank', 'Freezer'], shelf: ['Regal', 'Shelf'] };
/** Names a new room and counts up when the name is taken. */
export const freeRoom = (b: Building | undefined, name: string): string => { const taken = new Set(b?.storeys.flatMap((s) => s.rooms.map((r) => r.name))); if (!taken.has(name)) return name; for (let n = 2; ; n++) if (!taken.has(`${name} ${n}`)) return `${name} ${n}`; };

/** Fields of the ribbon tab Building. */
export function RoomFields() {
  const { lang, t, drawing, setDrawing } = useApp();
  const k = lang === 'de' ? 0 : 1;
  return <div className="rfields two">
    <label>{t('Nutzung', 'Use')} <select aria-label={t('Raumnutzung', 'Room use')} value={drawing.use} onChange={(e) => setDrawing({ use: e.target.value as RoomUse, name: '' })}>{USE_ORDER.map((u) => <option key={u} value={u}>{USE[u][k]}</option>)}</select></label>
    <label>{t('Name', 'Name')} <input aria-label={t('Raumname', 'Room name')} value={drawing.name} placeholder={drawing.fallback} onChange={(e) => setDrawing({ name: e.target.value })} /></label>
  </div>;
}
export function HeaterFields() {
  const { lang, t, drawing, setDrawing } = useApp();
  return <div className="rfields two">
    <label>{t('Heizkörper L × H', 'Radiator L × H')} <select aria-label={t('Länge des Heizkörpers', 'Length of the radiator')} value={drawing.length} onChange={(e) => setDrawing({ length: Number(e.target.value) })}>{[400, 600, 800, 1000, 1200, 1400, 1600, 2000].map((v) => <option key={v} value={v}>{v}</option>)}</select> × <select aria-label={t('Höhe des Heizkörpers', 'Height of the radiator')} value={drawing.height} onChange={(e) => setDrawing({ height: Number(e.target.value) })}>{[300, 500, 600, 900, 1800].map((v) => <option key={v} value={v}>{v}</option>)}</select> mm</label>
    <label>{t('Rohrabstand im Boden', 'Pipe spacing in the floor')} <select aria-label={t('Rohrabstand', 'Pipe spacing')} value={drawing.spacing} onChange={(e) => setDrawing({ spacing: Number(e.target.value) })}><option value={0}>{t('nach Raum', 'by room')}</option>{[50, 100, 150, 200, 250].map((v) => <option key={v} value={v}>{fmt(lang, v, 0)} mm</option>)}</select></label>
  </div>;
}

/** Tab with the storeys, their rooms and what is in them. */
export function HouseTab() {
  const { sol, change, lang, t, select, selected, storey, setStorey, goPlan } = useApp();
  const d = sol.design;
  const b = d.building;
  if (!b) return <section><p className="muted">{t('Dieses Projekt besteht nur aus dem Technikraum. Ein Haus mit Geschossen beginnt unter „Gebäude“, „Neues Haus“.', 'This project is a plant room only. A house with storeys starts under “Building”, “New house”.')}</p></section>;
  const heaters = (room: string) => d.circuits.flatMap((c) => c.consumers.filter((u) => u.place?.room === room).map((u) => ({ id: `${c.id}.${u.id}`, c, u })));
  const roof = roofOf(d);
  return <>
    <Fold id="storey-roof" title={t('Dach', 'Roof')} note={roof ? ROOF_TYPE[roof.roof.type][lang === 'de' ? 0 : 1] : ''} open>
      {roof ? <><div className="addrow"><button className={storey === b.storeys.length ? 'primary' : ''} onClick={() => { setStorey(b.storeys.length); goPlan(); }}>{t('Dachplan', 'Roof plan')}</button><button className={selected === 'roof' ? 'on' : ''} onClick={() => select('roof')}>{t('Form und Tragwerk', 'Type and structure')}</button></div>
        <ul className="tree">{roof.solar.map((x) => <li key={x.field.id}><button className={selected === x.field.id ? 'on' : ''} onClick={() => { setStorey(b.storeys.length); select(x.field.id); goPlan(); }}><b>{x.field.name}</b><span>{x.count} × {ratingOf(x) !== null && `· ${fmt(lang, ratingOf(x)!, 1)} ${x.field.kind === 'pv' ? 'kWp' : 'm²'}`}</span></button></li>)}
          {roof.roof.fittings.map((x) => <li key={x.id}><button className={selected === x.id ? 'on' : ''} onClick={() => { setStorey(b.storeys.length); select(x.id); goPlan(); }}><b>{x.name}</b></button></li>)}</ul></>
        : <div className="addrow"><button onClick={() => { change(setRoof(d, 'gable')); select('roof'); }}>+ {t('Satteldach', 'Gable roof')}</button><span className="muted">{t('Weitere Formen im Register „Dach und Solar“.', 'More types on the tab “Roof and solar”.')}</span></div>}
    </Fold>
    {b.storeys.map((s, i) => [s, i] as const).reverse().map(([s, i]) => (
      <Fold key={s.id} id={`storey-${i}`} title={s.name} note={`${fmt(lang, s.rooms.reduce((a, r) => a + area(r), 0), 0)} m²`} open>
        <div className="addrow"><button className={storey === i ? 'primary' : ''} onClick={() => { setStorey(i); goPlan(); }}>{t('Grundriss', 'Floor plan')}</button>
          {i > 0 && !s.rooms.length && b.storeys[i - 1]!.rooms.length > 0 && <button onClick={() => change(copyRooms(d, b.storeys[i - 1]!.id, s.id))}>{t('Räume von unten übernehmen', 'Copy rooms from below')}</button>}
          {i > 0 && !s.rooms.length && b.storeys[i - 1]!.rooms.length > 0 && <button title={t('Räume, Türen, Fenster, Geräte, Elektro und Trassen', 'Rooms, doors, windows, devices, electrical parts and services')} onClick={() => change(copyStorey(d, b.storeys[i - 1]!.id, s.id))}>{t('Geschoss mit allem übernehmen', 'Copy storey with everything')}</button>}
          <button className={selected === s.id ? 'on' : ''} onClick={() => select(s.id)}>{t('Höhen', 'Heights')}</button></div>
        <ul className="tree">{s.rooms.map((r) => { const own = heaters(r.id); return <li key={r.id}><button className={selected === r.id ? 'on' : ''} onClick={() => { setStorey(i); select(r.id); goPlan(); }}><b>{r.name}</b><span>{fmt(lang, area(r), 1)} m²{own.length > 0 && ` · ${fmt(lang, own.reduce((a, x) => a + (x.c.type === 'dhw' ? 0 : x.u.loadKw * 1000), 0), 0)} W`}{own.some((x) => x.c.type === 'floor') && ` · ${t('Fußboden', 'floor')}`}{own.filter((x) => x.c.type === 'radiator').length > 0 && ` · ${own.filter((x) => x.c.type === 'radiator').length} ${t('HK', 'rad.')}`}</span></button></li>; })}
          {b.stairs?.filter((x) => x.storey === s.id).map((x) => <li key={x.id}><button className={selected === x.id ? 'on' : ''} onClick={() => { setStorey(i); select(x.id); goPlan(); }}><b>{x.name}</b><span>{STAIR[x.type][lang === 'de' ? 0 : 1]}</span></button></li>)}</ul>
      </Fold>
    ))}
    <section><div className="addrow"><button onClick={() => change(addStorey(d, `${b.storeys.length - 1}. ${t('Obergeschoss', 'floor')}`))}>+ {t('Geschoss', 'Storey')}</button></div></section>
  </>;
}

const Head = ({ id }: { id: string }) => { const { sol, lang } = useApp(); return <h2>{nameOf(sol, id, lang)}</h2>; };
function Remove({ id, label }: { id: string; label: string }) {
  const { sol, change, select } = useApp();
  return <button className="danger" onClick={() => { change(removeHouse(sol.design, id)); select(null); }}>{label}</button>;
}

/** Values of the house as a whole: shown when nothing is selected. */
export function HouseFields() {
  const { sol, change, t } = useApp();
  const d = sol.design;
  const b = d.building!;
  const set = (p: Partial<Building>) => change(editBuilding(d, p));
  return <Fold id="house" title={t('Haus', 'House')} open>
    <div className="grid2">
      <Num label={t('Länge innen', 'Inner length')} unit="m" value={b.length} min={3} max={60} onChange={(v) => set({ length: v! })} />
      <Num label={t('Breite innen', 'Inner width')} unit="m" value={b.width} min={3} max={60} onChange={(v) => set({ width: v! })} />
      <Num label={t('Außenwand', 'Outer wall')} unit="m" value={b.outerWall} min={0.1} max={1} onChange={(v) => set({ outerWall: v! })} />
      <Num label={t('Innenwand', 'Inner wall')} unit="m" value={b.innerWall} min={0.05} max={0.5} onChange={(v) => set({ innerWall: v! })} />
      <Num label={t('Rohre unter Decke', 'Pipes below ceiling')} unit="m" value={b.drop} min={0.05} max={1} onChange={(v) => set({ drop: v! })} />
    </div>
    <Check label={t('Trinkwarmwasser hat Vorrang vor der Heizung', 'Hot water has priority over heating')} checked={!!d.plant.dhwPriority} onChange={(dhwPriority) => change({ ...d, plant: { ...d.plant, dhwPriority } })} />
    <Check label={t('Kompakte Gewindeverbindungen im Technikraum', 'Compact threaded joints in the plant room')} checked={d.rules.joints === 'threaded'} onChange={(on) => change({ ...d, rules: { ...d.rules, joints: on ? 'threaded' : undefined } })} />
  </Fold>;
}

/** Gives radiators with a catalogue product the shortest length that covers the demand of the room. */
export function FitLengths({ ids }: { ids: readonly string[] }) {
  const { sol, change, t, products } = useApp();
  const [note, setNote] = useState('');
  const d = sol.design;
  const outputs = radiatorOutputs(d);
  const mine = ids.filter((id) => outputs.has(id) && (d.overrides[id]?.product?.data?.find((x) => x.record === '710.01')?.rows.length ?? 0) > 1);
  if (!mine.length) return null;
  const fit = () => {
    let next = d;
    let done = 0;
    for (const id of mine) {
      const product = d.overrides[id]!.product!;
      const o = outputs.get(id)!;
      const source = products?.products.find((x) => x.key === product.key && x.name === product.name && sameMaker(x.manufacturer, product.manufacturer) && x.source.file === product.source.file);
      const v = lengthFor(product, o.needs, o.supplyT, o.returnT, o.roomT);
      const size = d.circuits.flatMap((c) => c.consumers.map((u) => ({ id: `${c.id}.${u.id}`, u }))).find((x) => x.id === id)?.u.place?.size;
      if (!v || !source || !size) continue;
      next = assignProduct(editHeater(next, id, { size: [v, size[1], size[2]] }) ?? next, id, snapshotOf(source, products!, v));
      done++;
    }
    if (done) change(next);
    setNote(done === mine.length ? '' : t(`${mine.length - done} ohne passende Länge: Bautiefe, Bauhöhe oder Vorlauftemperatur ändern.`, `${mine.length - done} without a suitable length: change depth, height or supply temperature.`));
  };
  return <>
    <div className="addrow"><button disabled={!products} title={t('Kürzeste Baulänge des Katalogs, die den Wärmebedarf bei den Temperaturen des Heizkreises deckt', 'Shortest length of the catalogue that covers the heat demand at the temperatures of the circuit')} onClick={fit}>{mine.length > 1 ? t(`Baulängen nach Bedarf (${mine.length})`, `Lengths by demand (${mine.length})`) : t('Baulänge nach Bedarf', 'Length by demand')}</button></div>
    {!products && <p className="muted">{t('Dafür die Produktdatenbank öffnen.', 'Open the product database for this.')}</p>}
    {note && <div className="note" role="status">{note}</div>}
  </>;
}

/** Places a heater, its size and its pipe. */
export function HeaterFold({ id }: { id: string }) {
  const { sol, change, t, lang, select, products } = useApp();
  const d = sol.design;
  const c = d.circuits.find((x) => id.startsWith(`${x.id}.`));
  const u = c?.consumers.find((x) => `${c.id}.${x.id}` === id);
  const p = u?.place;
  if (!c || !u || !p) return null;
  const loop = sol.geo.house?.loops.get(id);
  const room = d.building!.storeys.flatMap((s) => s.rooms).find((r) => r.id === p.room);
  const set = (patch: Parameters<typeof editHeater>[2]) => change(editHeater(d, id, patch));
  const size = (k: 0 | 1 | 2, v: number) => { const s: [number, number, number] = [...p.size]; s[k] = v; set({ size: s }); };
  const product = d.overrides[id]?.product;
  const known = !!product;
  // Another length of the range needs the database again, because the shape depends on it.
  const lengths = product?.part === 6 ? product.data?.find((x) => x.record === '710.01')?.rows.map((r) => Number(r[0])).filter((x) => x > 0) ?? [] : [];
  const source = products?.products.find((x) => product && x.key === product.key && x.name === product.name && sameMaker(x.manufacturer, product.manufacturer) && x.source.file === product.source.file);
  const relength = (v: number) => { const next = editHeater(d, id, { size: [v, p.size[1], p.size[2]] }); change(assignProduct(next ?? d, id, snapshotOf(source!, products!, v))); };
  const out = radiatorOutputs(d).get(id);
  return <Fold id="heater" title={t('Einbauort', 'Place')} open>
    {room && <Row label={t('Raum', 'Room')}><button className="link" onClick={() => select(room.id)}>{room.name}</button></Row>}
    {c.type === 'floor' ? <>
      <Num label={t('Rohrabstand', 'Pipe spacing')} unit="mm" value={p.spacing} min={50} max={350} onChange={(v) => set({ spacing: v! })} />
      {loop && <><Row label={t('Heizrohr', 'Pipe in the floor')}>{fmt(lang, loop.length, 0)} m, {LOOP.od} × {LOOP.wall} mm <Badge q="calculated" /></Row><Row label={t('Kreise', 'Loops')}>{loop.count}</Row></>}
      {room && <Row label={t('Wärmestrom', 'Heat output')}>{fmt(lang, u.loadKw * 1000 / area(room), 0)} W/m²</Row>}
    </> : <>
      {!known && <div className="grid3">{([t('Länge', 'Length'), t('Tiefe', 'Depth'), t('Höhe', 'Height')]).map((l, k) => <Num key={k} label={l} unit="mm" value={p.size[k]} min={50} max={3000} onChange={(v) => size(k as 0 | 1 | 2, v!)} />)}</div>}
      {lengths.length > 1 && (source ? <Pick label={t('Baulänge aus dem Katalog', 'Length in the catalogue')} value={String(product!.props.length?.value ?? '')} options={lengths.map((v) => [String(v), `${fmt(lang, v, 0)} mm`] as const)} onChange={(v) => relength(Number(v))} /> : <p className="muted">{t('Zum Ändern der Baulänge die Produktdatenbank öffnen.', 'Open the product database to change the length.')}</p>)}
      <p className="muted">{known ? t('Maße aus dem zugeordneten Produkt.', 'Sizes from the assigned product.') : t('Eingegebene Maße, noch kein Produkt.', 'Entered sizes, no product yet.')}</p>
    </>}
    {out && <Row label={t(`Leistung bei ${c.supplyT}/${c.returnT}/${out.roomT} °C`, `Output at ${c.supplyT}/${c.returnT}/${out.roomT} °C`)}>{fmt(lang, out.gives, 0)} W <Badge q="calculated" /></Row>}
    {c.type === 'radiator' && <Row label={t('Bedarf', 'Demand')}>{fmt(lang, u.loadKw * 1000, 0)} W</Row>}
    {c.type === 'radiator' && <FitLengths ids={[id]} />}
    {c.type !== 'dhw' && <>
      <Check label={c.type === 'floor' ? t('Zonenventil mit Stellantrieb', 'Zone valve with actuator') : t('Thermostatventil', 'Thermostatic valve')} checked={!!u.valve} onChange={(valve) => change({ ...d, circuits: d.circuits.map((x) => (x.id === c.id ? { ...x, consumers: x.consumers.map((q) => (q.id === u.id ? { ...q, valve } : q)) } : x)) })} />
      <p className="muted">{t('Die Leistung folgt aus Fläche und Wärmebedarf des Raums.', 'The output follows from the area and the heat demand of the room.')}</p></>}
    <Remove id={id} label={t('Entfernen', 'Remove')} />
  </Fold>;
}

/** Properties of rooms, storeys, openings, appliances, manifold, shaft and field devices. Null for anything else. */
export function houseProps(d: Design, id: string): (() => React.ReactNode) | null {
  const b = d.building;
  if (!b) return null;
  if (id === 'stairs') return () => <StairManager />;
  if (b.stairs?.some((x) => x.id === id)) return () => <StairProps id={id} />;
  const el = electricProps(d, id);
  if (el) return el;
  const roof = roofProps(d, id);
  if (roof) return roof;
  if (b.storeys.some((s) => s.rooms.some((r) => r.id === id))) return () => <RoomProps id={id} />;
  if (b.storeys.some((s) => s.id === id)) return () => <StoreyProps id={id} />;
  if (b.storeys.some((s) => s.openings.some((o) => o.id === id))) return () => <OpeningProps id={id} />;
  if (b.items.some((i) => i.id === id)) return () => <ItemProps id={id} />;
  if (id.startsWith('manifold:') || id === 'shaft' || id === 'outdoor') return () => <PlaceProps id={id} />;
  if (id.startsWith('device:')) return () => <DeviceProps id={id} />;
  return null;
}

function RoomProps({ id }: { id: string }) {
  const { sol, change, t, lang, select } = useApp();
  const k = lang === 'de' ? 0 : 1;
  const d = sol.design;
  const b = d.building!;
  const s = b.storeys.find((x) => x.rooms.some((r) => r.id === id))!;
  const r = s.rooms.find((x) => x.id === id)!;
  const set = (p: Parameters<typeof editRoom>[2]) => change(editRoom(d, id, p));
  const own = d.circuits.flatMap((c) => c.consumers.filter((u) => u.place?.room === id).map((u) => ({ id: `${c.id}.${u.id}`, name: `${u.name}, ${c.name}`, kw: u.loadKw })));
  const net = (r.l - surface(b, r, 1) - surface(b, r, 3)) * (r.w - surface(b, r, 0) - surface(b, r, 2));
  const under = heightsOf(d, r);
  return <div className="scroll"><section>
    <Head id={id} />
    {badRooms(b, s).includes(id) && <div className="note error"><b>{t('Raum überschneidet sich', 'Room overlaps')}</b>{t('Maße ändern.', 'Change its size.')}</div>}
    <Text label={t('Name', 'Name')} value={r.name} onChange={(name) => name.trim() && set({ name })} />
    <Pick label={t('Nutzung', 'Use')} value={r.use} options={USE_ORDER.map((u) => [u, USE[u][k]] as const)} onChange={(use) => set({ use })} />
    <div className="grid2">
      {(['x', 'y', 'l', 'w'] as const).map((key) => <Num key={key} label={{ x: t('Abstand links', 'From the left'), y: t('Abstand oben', 'From the top'), l: t('Länge (Achse)', 'Length (axis)'), w: t('Breite (Achse)', 'Width (axis)') }[key]} unit="m" value={r[key]} max={60} onChange={(v) => set({ [key]: v! })} />)}
      <Num label={t('Wärmebedarf', 'Heat demand')} unit="W/m²" value={r.demand} max={300} onChange={(v) => set({ demand: v! })} />
    </div>
    <Row label={t('Fläche, Achsmaß', 'Area, wall axes')}>{fmt(lang, area(r), 1)} m²</Row>
    <Row label={t('Fläche, licht', 'Area, clear')}>{fmt(lang, net, 1)} m²</Row>
    {under && <><Row label={t('Höhe ab 2 m', '2 m high or more')}>{fmt(lang, under.high, 1)} m²</Row><Row label={t('Höhe 1 bis 2 m', '1 to 2 m high')}>{fmt(lang, under.middle, 1)} m²</Row><Row label={t('Höhe unter 1 m', 'Less than 1 m high')}>{fmt(lang, under.low, 1)} m²</Row><Row label={t('Wohnfläche unter der Schräge (WoFlV § 4)', 'Living area under the slope (WoFlV § 4)')}>{fmt(lang, under.high + under.middle / 2, 1)} m² <Badge q="calculated" /></Row><p className="muted">{t('Ab 2 m Höhe zählt die Fläche ganz, von 1 bis 2 m halb. Innenwände, Heizkörper und Einbauten sind nicht abgezogen.', 'Area counts fully from 2 m of height and half from 1 to 2 m. Heaters and built-in parts are not deducted.')}</p></>}
    <Row label={t('Wärmebedarf', 'Heat demand')}>{fmt(lang, area(r) * r.demand, 0)} W <Badge q="estimate" /></Row>
    <p className="muted">{t('Fläche mal eingegebener Wert. Das ersetzt keine Heizlastberechnung nach DIN EN 12831.', 'Area times the entered value. This does not replace a heat load calculation to EN 12831.')}</p>
  </section>
  <Fold id="roomheaters" title={t('Heizflächen', 'Heaters')} note={`${own.length}`} open>{own.map((x) => <Row key={x.id} label={x.name}><button className="link" onClick={() => select(x.id)}>{fmt(lang, x.kw * 1000, 0)} W</button></Row>)}{!own.length && <p className="muted">{t('Keine.', 'None.')}</p>}</Fold>
  <section><Remove id={id} label={t('Raum mit Inhalt löschen', 'Delete room and contents')} /></section><Fold id="roomequip" title={t('Elektro ausstatten', 'Electrical equipment')}><EquipButtons rooms={[id]} /></Fold></div>;
}

function StoreyProps({ id }: { id: string }) {
  const { sol, change, t } = useApp();
  const s = sol.design.building!.storeys.find((x) => x.id === id)!;
  const set = (p: Parameters<typeof editStorey>[2]) => change(editStorey(sol.design, id, p));
  return <div className="scroll"><section><Head id={id} />
    <Text label={t('Name', 'Name')} value={s.name} onChange={(name) => name.trim() && set({ name })} />
    <div className="grid2">
      <Num label={t('Raumhöhe', 'Room height')} unit="m" value={s.height} min={1.8} max={10} onChange={(v) => set({ height: v! })} />
      <Num label={t('Fußbodenaufbau', 'Floor build-up')} unit="m" value={s.buildUp} min={0.05} max={0.6} onChange={(v) => set({ buildUp: v! })} />
      <Num label={t('Rohdecke darunter', 'Slab below')} unit="m" value={s.slab} min={0.1} max={1} onChange={(v) => set({ slab: v! })} />
      <Num label={t('Abgehängte Decke', 'Suspended ceiling')} unit="m" nullable placeholder={t('keine', 'none')} value={s.ceiling ?? null} min={1.8} max={s.height} onChange={(v) => set({ ceiling: v ?? undefined })} />
    </div>
    <p className="muted">{t('Im Fußbodenaufbau liegen die Verteilleitungen und das Heizrohr.', 'The distribution pipes and the floor heating pipe lie in the floor build-up.')}</p>
  </section></div>;
}

/** Doors and windows for the ribbon: choose the type, then click next to a wall. */
export function OpeningFields() {
  const { t, lang, draw, setDraw } = useApp();
  const k = lang === 'de' ? 0 : 1;
  return <div className="rfields two">{(['door', 'window'] as const).map((kind) => {
    const list = (Object.keys(OPENINGS) as OpeningType[]).filter((x) => OPENINGS[x].kind === kind);
    const label = kind === 'door' ? t('Türen und Tore', 'Doors and gates') : t('Fensterarten', 'Window types');
    const now = draw?.startsWith('open:') ? draw.slice(5) : '';
    return <label key={kind}><span style={{ minWidth: 92 }}>{label}</span><select aria-label={label} style={{ width: 200 }} value={list.some((x) => x === now) ? now : ''} onChange={(e) => setDraw(e.target.value ? `open:${e.target.value as OpeningType}` : null)}>
      <option value="">{t('Art wählen, dann klicken', 'Choose a type, then click')}</option>{list.map((x) => <option key={x} value={x}>{OPENINGS[x].name[k]}</option>)}
    </select></label>;
  })}</div>;
}

function OpeningProps({ id }: { id: string }) {
  const { sol, change, t, lang, select } = useApp();
  const k = lang === 'de' ? 0 : 1;
  const d = sol.design;
  const b = d.building!;
  const row = scheduleOf(b).find((x) => x.o.id === id)!;
  const { o } = row;
  const type = typeOf(o);
  const kind = OPENINGS[type];
  const door = o.kind === 'door';
  const edit = (ids: string[], p: Partial<Opening>) => change(editBuilding(d, { storeys: b.storeys.map((s) => ({ ...s, openings: s.openings.map((x) => { if (!ids.includes(x.id)) return x; const next = { ...x, ...p }; for (const q of Object.keys(p) as (keyof Opening)[]) if (p[q] === undefined || p[q] === '') delete next[q]; return next; }) })) }));
  const set = (p: Partial<Opening>) => edit([id], p);
  const same = b.storeys.flatMap((s) => s.openings).filter((x) => x.id !== id && x.kind === o.kind && typeOf(x) === type).map((x) => x.id);
  const types = (Object.keys(OPENINGS) as OpeningType[]).filter((x) => OPENINGS[x].kind === o.kind && (row.outer || !OPENINGS[x].outer || x === type));
  return <div className="scroll"><section><Head id={id} />
    <Row label={t('Nummer in der Liste', 'Number in the list')}>{row.no}</Row>
    <Row label={t('Zwischen', 'Between')}>{row.rooms.map((r) => r?.name ?? (row.outer ? t('außen', 'outside') : '?')).join(' / ')}</Row>
    <Pick label={t('Art', 'Type')} value={type} options={types.map((x) => [x, OPENINGS[x].name[k]] as const)} onChange={(v) => { const n = OPENINGS[v]; set({ type: v, height: undefined, sill: undefined, ...(n.width > 1.4 !== kind.width > 1.4 && { width: n.width }) }); }} />
    <div className="grid2">
      <Num label={t('Breite', 'Width')} unit="m" value={o.width} min={0.4} max={6} onChange={(v) => set({ width: v! })} />
      <Num label={t('Höhe', 'Height')} unit="m" value={Math.round(row.height * 1000) / 1000} min={0.3} max={6} onChange={(v) => set({ height: v! })} />
      {!door && <Num label={t('Brüstung', 'Sill')} unit="m" value={row.sill} min={0} max={5} onChange={(v) => set({ sill: v! })} />}
      <Num label={t('U-Wert aus dem Datenblatt', 'U-value from the data sheet')} unit="W/(m²·K)" nullable value={o.u} min={0.1} max={7} onChange={(u) => set({ u: u ?? undefined })} />
    </div>
    <div className="addrow"><button title={t('12,5 cm Raster plus 1 cm Fuge', '12.5 cm steps plus 1 cm joint')} onClick={() => set({ width: toModule(o.width), ...(door && !kind.outer && { height: DOOR_HEIGHTS.reduce((p, q) => (Math.abs(q - row.height) < Math.abs(p - row.height) ? q : p)) }) })}>{t('Auf Mauermaß runden', 'Round to brick module')}</button></div>
    {door && type !== 'swingGate' && (kind.swing > 0 || (kind.beside && !row.outer)) && <Check label={row.outer ? t('Öffnet nach außen', 'Opens to the outside') : t('Öffnet zur anderen Seite', 'Opens to the other side')} checked={!!o.flip} onChange={(v) => set({ flip: v || undefined })} />}
    {door && ['swing', 'front', 'slide', 'pocket', 'fold'].includes(type) && <Check label={t('Anschlag am anderen Ende', 'Hinge at the other end')} checked={!!o.mirror} onChange={(v) => set({ mirror: v || undefined })} />}
    {door && <Pick label={t('Brandschutz, gefordert', 'Fire protection, required')} value={o.fire ?? ''} options={[['', t('keine Angabe', 'not stated')], ['RS', t('RS, rauchdicht', 'RS, smoke-tight')], ['T30', 'T30'], ['T30-RS', 'T30-RS'], ['T60', 'T60'], ['T90', 'T90']]} onChange={(fire) => set({ fire })} />}
    {row.outer && <Pick label={t('Einbruchhemmung, gefordert', 'Burglary resistance, required')} value={o.rc ?? ''} options={[['', t('keine Angabe', 'not stated')], ...['RC 1 N', 'RC 2 N', 'RC 2', 'RC 3'].map((x) => [x, x] as const)]} onChange={(rc) => set({ rc })} />}
    {row.outer && kind.glazed && <Pick label={t('Sonnenschutz', 'Sun protection')} value={o.shade ?? ''} options={[['', t('ohne', 'none')], ['roller', t('Rollladen', 'Roller shutter')], ['venetian', t('Raffstore', 'Venetian blind')], ['screen', t('Textilscreen', 'Fabric screen')]]} onChange={(v) => set({ shade: (v || undefined) as Opening['shade'] })} />}
    {same.length > 0 && <div className="addrow"><button onClick={() => edit(same, { width: o.width, height: o.height, sill: o.sill, u: o.u ?? undefined, fire: o.fire, rc: o.rc, shade: o.shade })}>{t(`Maße und Angaben auf ${same.length} gleiche übertragen`, `Copy sizes and data to ${same.length} of the same type`)}</button></div>}
    <Row label={t('Fläche', 'Area')}>{fmt(lang, row.area, 2)} m²</Row>
    <p className="muted">{t('Eingegebene Maße, keine Herstellerdaten. Die Kollisionsprüfung hält die Öffnung und den Bereich davor frei. Tiefe unten im Register Kollisionen.', 'Entered sizes, no manufacturer data. The clash test keeps the opening and the area in front of it free. Its depth is set in the tab Clashes below.')}</p>
    <button className="danger" onClick={() => { change(removeHouse(d, id)); select(null); }}>{t('Löschen', 'Delete')}</button></section></div>;
}

function ItemProps({ id }: { id: string }) {
  const { sol, change, t } = useApp();
  const i = sol.design.building!.items.find((x) => x.id === id)!;
  const size = (k: 0 | 1 | 2, v: number) => { const s: [number, number, number] = [...i.size]; s[k] = v; change(editItem(sol.design, id, { size: s })); };
  return <div className="scroll"><section><Head id={id} />
    <Text label={t('Name', 'Name')} value={i.name} onChange={(name) => name.trim() && change(editItem(sol.design, id, { name }))} />
    <div className="grid3">{[t('Breite', 'Width'), t('Tiefe', 'Depth'), t('Höhe', 'Height')].map((l, k) => <Num key={k} label={l} unit="mm" value={i.size[k]} min={50} max={4000} onChange={(v) => size(k as 0 | 1 | 2, v!)} />)}</div>
    <p className="muted">{t('Eingegebene Maße, keine Herstellerdaten.', 'Entered sizes, no manufacturer data.')}</p>
    <Remove id={id} label={t('Löschen', 'Delete')} /></section></div>;
}

function PlaceProps({ id }: { id: string }) {
  const { sol, t, lang, select } = useApp();
  const c = sol.design.circuits.find((x) => id === `manifold:${x.id}`);
  const loops = c?.consumers.map((u) => sol.geo.house?.loops.get(`${c.id}.${u.id}`)?.count ?? 1).reduce((a, x) => a + x, 0);
  return <div className="scroll"><section><Head id={id} />
    {c && <><Row label={t('Zonen', 'Zones')}>{c.consumers.length}</Row><Row label={t('Heizkreise im Boden', 'Loops in the floor')}>{loops}</Row><Row label={t('Temperaturen', 'Temperatures')}>{fmt(lang, c.supplyT, 0)}/{fmt(lang, c.returnT, 0)} °C</Row><button className="link" onClick={() => select(`circuit:${c.id}`)}>{t('Heizkreis bearbeiten', 'Edit circuit')}</button></>}
    {id === 'shaft' && <p className="muted">{t('Alle Steigleitungen stehen hier nebeneinander. Zum Verschieben im Grundriss ziehen; die Leitungen werden neu geführt.', 'All risers stand here side by side. Drag it in the floor plan to move it; the pipes are routed again.')}</p>}
    <Remove id={id} label={t('Löschen', 'Delete')} /></section></div>;
}

function DeviceProps({ id }: { id: string }) {
  const { sol, t, lang, select, change } = useApp();
  const k = lang === 'de' ? 0 : 1;
  const v = sol.devices.find((x) => x.id === id);
  if (!v) return null;
  const product = sol.design.overrides[id]?.product;
  return <div className="scroll"><section><Head id={id} />
    <Row label={t('Kennzeichen', 'Tag')}>{v.tag}</Row>
    <Row label={t('Gerät', 'Device')}>{DEVICE[v.kind][k]}</Row>
    <Row label={t('Gehört zu', 'Belongs to')}><button className="link" onClick={() => select(v.on)}>{nameOf(sol, v.on, lang)}</button></Row>
    {v.room && <Row label={t('Raum', 'Room')}>{nameOf(sol, v.room, lang)}</Row>}
    <Row label="Signal">{SIGNAL[v.signal][k]}</Row>
    {v.to && <Row label={t('Regler', 'Controller')}>{v.to}</Row>}
    {v.cable && <Row label={t('Kabel, Vorschlag', 'Cable, proposal')}>{v.cable}</Row>}
    <p className="muted">{t('Der Kabelvorschlag ersetzt keine Elektroplanung.', 'The cable proposal does not replace an electrical design.')}</p>
    <Remove id={id} label={t('Nicht planen', 'Leave out')} />
  </section>
  {product && <><Fold id="product" title={t('Produkt', 'Product')} open><p>{product.manufacturer} {product.name} {product.articleNo}</p><button onClick={() => { const { [id]: o, ...rest } = sol.design.overrides; const { product: _, ...keep } = o!; change({ ...sol.design, overrides: Object.keys(keep).length ? { ...rest, [id]: keep } : rest }); }}>{t('Zuordnung lösen', 'Unassign')}</button></Fold><ProductData product={product} /></>}</div>;
}
