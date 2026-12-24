import { useMemo, type ReactNode } from 'react';
import { editFitting, editRoof, editSolar, collectorSize, MODULE, noShade, onRoofId, PITCH, ratingOf, removeOnRoof, ROOF_TYPES, roofOf, setRoof } from '../core/roof';
import { fullName } from '../core/model';
import type { Design, Roof, RoofFitting, RoofType, SolarField } from '../core/model';
import { fmt, ROOF_PART, ROOF_TYPE, windOf } from '../i18n';
import { snapshotOf } from '../products/kit';
import { harvestOf, shadeOf } from '../core/layout';
import { SolarPlan } from './SolarPlan';
import { useApp } from './context';
import { Badge, Check, Num, Pick, Row, Text } from './fields';
import { Fold, ProductData } from './ProductData';

/** Number of modules of the next solar field, in the ribbon. */
export function SolarFields() {
  const { t, drawing, setDrawing } = useApp();
  const pick = (label: string, v: number, set: (n: number) => void, max: number) => <select aria-label={label} title={label} value={v} onChange={(e) => set(Number(e.target.value))}>{Array.from({ length: max }, (_, i) => <option key={i} value={i + 1}>{i + 1}</option>)}</select>;
  return <div className="rfields two">
    <label>{t('Reihen × Spalten', 'Rows × columns')} {pick(t('Reihen', 'Rows'), drawing.rows, (rows) => setDrawing({ rows }), 12)} × {pick(t('Spalten', 'Columns'), drawing.cols, (cols) => setDrawing({ cols }), 24)}</label>
    <label>{t('Lange Seite', 'Long side')} <select value={drawing.upright ? 'up' : 'across'} aria-label={t('Lange Seite des Moduls', 'Long side of the module')} onChange={(e) => setDrawing({ upright: e.target.value === 'up' })}><option value="up">{t('zum First (hochkant)', 'up the slope (portrait)')}</option><option value="across">{t('quer', 'across (landscape)')}</option></select></label>
  </div>;
}

/** Properties of the roof, of what is built into it and of the solar fields. */
export function roofProps(d: Design, id: string): (() => ReactNode) | null {
  if (!d.building?.roof) return null;
  if (id === 'solar') return () => <SolarPlan />;
  if (id === 'roof' || id.startsWith('roof:')) return () => <RoofProps id={id} />;
  if (!onRoofId(d.building, id)) return null;
  return d.building.roof.solar.some((x) => x.id === id) ? () => <SolarProps id={id} /> : () => <FittingProps id={id} />;
}

function RoofProps({ id }: { id: string }) {
  const { sol, change, lang, t, select } = useApp();
  const k = lang === 'de' ? 0 : 1;
  const d = sol.design;
  const { roof: r, slopes, parts, top, eaves } = roofOf(d)!;
  const set = (p: Partial<Roof>) => change(editRoof(d, p));
  const [lo, hi] = PITCH[r.type];
  const second = { hip: t('Neigung der Walme', 'Pitch of the hip ends'), halfhip: t('Neigung der Krüppelwalme', 'Pitch of the half-hips'), mansard: t('Neigung unten', 'Lower pitch') }[r.type as string];
  const part = parts.find((x) => x.id === id);
  const slope = part && (part.kind === 'cover' || part.kind === 'lining') ? slopes[part.slope] : null;
  const mm = (v: number) => Math.round(v * 1000);
  return <div className="scroll">
    {part && <section><h2>{slope ? `${ROOF_PART[part.kind][k]} ${windOf(slope.azimuth, lang)}` : `${ROOF_PART[part.kind][k]} ${part.no}`}</h2>
      {part.length !== undefined && <Row label={t('Länge', 'Length')}>{fmt(lang, Math.max(...parts.filter((x) => x.id === id).map((x) => x.length ?? 0)), 2)} m</Row>}
      {slope && <><Row label={t('Fläche', 'Area')}>{fmt(lang, slope.area, 1)} m²</Row><Row label={t('Neigung', 'Pitch')}>{fmt(lang, slope.pitch, 1)}°</Row><Row label={t('Himmelsrichtung', 'Direction')}>{fmt(lang, slope.azimuth, 0)}° ({windOf(slope.azimuth, lang)})</Row></>}
    </section>}
    <Fold id="roof" title={t('Dach', 'Roof')} open>
      <Pick label={t('Dachform', 'Roof type')} value={r.type} options={ROOF_TYPES.map((x) => [x, ROOF_TYPE[x][k]] as const)} onChange={(x: RoofType) => change(setRoof(d, x))} />
      {!['hip', 'tent', 'flat', 'mono'].includes(r.type) && <Pick label={t('First verläuft', 'Ridge runs')} value={r.ridge} options={[['x', t('waagerecht im Plan', 'left to right in the plan')], ['y', t('senkrecht im Plan', 'top to bottom in the plan')]]} onChange={(ridge) => set({ ridge })} />}
      {['flat', 'mono'].includes(r.type) && <Pick label={t('Gefälle zum Planrand', 'Falls to the side of the plan')} value={`${r.ridge}${r.flip ? 1 : 0}`} options={[['x0', t('unten', 'bottom')], ['x1', t('oben', 'top')], ['y0', t('rechts', 'right')], ['y1', t('links', 'left')]]} onChange={(v) => set({ ridge: v[0] as 'x' | 'y', flip: v[1] === '1' })} />}
      <div className="grid2">
        <Num label={r.type === 'mansard' ? t('Neigung oben', 'Upper pitch') : t('Dachneigung', 'Pitch')} unit="°" value={r.pitch} min={lo} max={hi} onChange={(v) => set({ pitch: v! })} />
        {second && <Num label={second} unit="°" value={r.pitch2} min={15} max={80} onChange={(v) => set({ pitch2: v! })} />}
        {r.type === 'halfhip' && <Num label={t('Anteil des Walms an der Höhe', 'Share of the hip in the height')} unit="%" value={Math.round(r.part * 100)} min={10} max={90} onChange={(v) => set({ part: v! / 100 })} />}
        {r.type === 'mansard' && <Num label={t('Höhe des unteren Teils', 'Height of the lower part')} unit="m" value={r.part} min={1} max={4} onChange={(v) => set({ part: v! })} />}
        {r.type !== 'flat' && <Num label={t('Kniestock', 'Knee wall')} unit="m" value={r.knee} max={3} onChange={(v) => set({ knee: v! })} />}
        {r.type === 'flat' ? <Num label={t('Attika über Deckung', 'Parapet above covering')} unit="m" value={r.parapet} max={2} onChange={(v) => set({ parapet: v! })} /> : <>
          <Num label={t('Überstand Traufe', 'Overhang at the eaves')} unit="m" value={r.eaves} max={2} onChange={(v) => set({ eaves: v! })} />
          <Num label={t('Überstand Giebel', 'Overhang at the gable')} unit="m" value={r.verge} max={2} onChange={(v) => set({ verge: v! })} /></>}
        <Num label={t('Oberer Planrand zeigt nach', 'Top of the plan faces')} unit="°" value={r.north} max={359} onChange={(v) => set({ north: v! })} />
      </div>
      <p className="muted">{t('0° = Norden, 90° = Osten.', '0° = north, 90° = east.')}</p>
      {r.type !== 'flat' && <Check label={t('Räume des obersten Geschosses reichen bis unter die Schräge', 'Rooms of the top storey reach up to the slopes')} checked={!!r.open} onChange={(open) => set({ open: open || undefined, knee: open ? Math.max(r.knee, 1) : Math.min(r.knee, 0.3) })} />}
      {!r.open && <Num label={t('Decke unter dem Dach', 'Ceiling under the roof')} unit="m" value={r.ceiling} max={1} onChange={(v) => set({ ceiling: v! })} />}
      <Row label={t('Dachfläche', 'Roof area')}>{fmt(lang, slopes.reduce((a, x) => a + x.area, 0), 1)} m² <Badge q="calculated" /></Row>
      <Row label={t('Höhe über Traufe', 'Height above the eaves')}>{fmt(lang, top - eaves, 2)} m <Badge q="calculated" /></Row>
    </Fold>
    <Fold id="roofframe" title={t('Tragwerk', 'Structure')} open>
      <div className="grid3">
        <Num label={t('Sparren Breite', 'Rafter width')} unit="mm" value={mm(r.rafter.w)} min={40} max={300} onChange={(v) => set({ rafter: { ...r.rafter, w: v! / 1000 } })} />
        <Num label={t('Höhe', 'Depth')} unit="mm" value={mm(r.rafter.h)} min={80} max={500} onChange={(v) => set({ rafter: { ...r.rafter, h: v! / 1000 } })} />
        <Num label={t('Abstand höchstens', 'Spacing at most')} unit="mm" value={mm(r.rafter.spacing)} min={300} max={2000} onChange={(v) => set({ rafter: { ...r.rafter, spacing: v! / 1000 } })} />
        <Num label={t('Pfetten je Fläche', 'Purlins per slope')} value={r.purlins} max={4} onChange={(v) => set({ purlins: Math.round(v!) })} />
        <Num label={t('Pfette Breite', 'Purlin width')} unit="mm" value={mm(r.purlin.w)} min={60} max={400} onChange={(v) => set({ purlin: { ...r.purlin, w: v! / 1000 } })} />
        <Num label={t('Höhe', 'Depth')} unit="mm" value={mm(r.purlin.h)} min={80} max={600} onChange={(v) => set({ purlin: { ...r.purlin, h: v! / 1000 } })} />
        <Num label={t('Deckung mit Lattung', 'Covering with battens')} unit="mm" value={mm(r.cover)} min={5} max={600} onChange={(v) => set({ cover: v! / 1000 })} />
        {r.open && <Num label={t('Innenbekleidung', 'Lining')} unit="mm" value={mm(r.lining)} max={300} onChange={(v) => set({ lining: v! / 1000 })} />}
        <Num label={t('Randabstand Solar', 'Edge distance, solar')} unit="mm" value={mm(r.margin)} max={3000} onChange={(v) => set({ margin: v! / 1000 })} />
      </div>
      {['gable', 'hip', 'halfhip', 'mansard'].includes(r.type) && <Check label={t('Kehlbalken', 'Collar beams')} checked={!!r.collar} onChange={(collar) => set({ collar: collar || undefined })} />}
      {!r.open && r.type !== 'flat' && <Check label={t('Stiele unter den Pfetten, höchstens 4 m Abstand', 'Posts under the purlins, at most 4 m apart')} checked={!!r.posts} onChange={(posts) => set({ posts: posts || undefined })} />}
      <p className="muted">{t('Eingegebene Maße und übliche Startwerte, keine Statik. Den Nachweis führt die Tragwerksplanung.', 'Entered sizes and usual starting values, no structural calculation. A structural engineer has to verify them.')}</p>
    </Fold>
    <Fold id="roofparts" title={t('Auf dem Dach', 'On the roof')} note={`${r.fittings.length + r.solar.length}`} open>
      {[...r.solar, ...r.fittings].map((x) => <Row key={x.id} label={x.name}><button className="link" onClick={() => select(x.id)}>{t('Zeigen', 'Show')}</button></Row>)}
      {!r.fittings.length && !r.solar.length && <p className="muted">{t('Noch nichts. Im Register „Dach und Solar“ wählen und in den Dachplan klicken.', 'Nothing yet. Choose something on the tab “Roof and solar” and click in the roof plan.')}</p>}
    </Fold>
    <section><button className="danger" onClick={() => { change(removeOnRoof(d, 'roof')); select(null); }}>{t('Dach mit allem darauf entfernen', 'Remove the roof and everything on it')}</button></section>
  </div>;
}

function Position({ x, y, set }: { x: number; y: number; set: (p: { x?: number; y?: number }) => void }) {
  const { t } = useApp();
  return <div className="grid2"><Num label={t('Mitte von links', 'Centre from the left')} unit="m" value={x} min={-5} max={70} onChange={(v) => set({ x: v! })} /><Num label={t('Mitte von oben', 'Centre from the top')} unit="m" value={y} min={-5} max={70} onChange={(v) => set({ y: v! })} /></div>;
}

function FittingProps({ id }: { id: string }) {
  const { sol, change, lang, t, select } = useApp();
  const d = sol.design;
  const f = d.building!.roof!.fittings.find((x) => x.id === id)!;
  const set = (p: Partial<RoofFitting>) => change(editFitting(d, id, p));
  return <div className="scroll"><section><h2>{f.name}</h2>
    <Row label={t('Art', 'Type')}>{ROOF_PART[f.kind][lang === 'de' ? 0 : 1]}</Row>
    <Text label={t('Name', 'Name')} value={f.name} onChange={(name) => name.trim() && set({ name })} />
    <Position x={f.x} y={f.y} set={set} />
    <div className="grid3">
      <Num label={f.kind === 'vent' ? t('Durchmesser', 'Diameter') : t('Breite', 'Width')} unit="mm" value={f.size[0]} min={30} max={4000} onChange={(v) => set({ size: [v!, f.size[1]] })} />
      {f.kind !== 'vent' && <Num label={f.kind === 'window' ? t('Länge zum First', 'Length up the slope') : t('Tiefe', 'Depth')} unit="mm" value={f.size[1]} min={100} max={4000} onChange={(v) => set({ size: [f.size[0], v!] })} />}
      <Num label={t('Über der Deckung', 'Above the covering')} unit="mm" value={f.above} max={5000} onChange={(v) => set({ above: v! })} />
    </div>
    {f.kind !== 'vent' && <Check label={t('Sparren im Weg auswechseln', 'Cut the rafters in the way and add trimmers')} checked={!!f.trim} onChange={(trim) => set({ trim: trim || undefined })} />}
    <p className="muted">{t('Eingegebene Maße, keine Herstellerdaten. Ohne Auswechslung meldet die Kollisionsprüfung jeden Sparren, der im Weg liegt.', 'Entered sizes, no manufacturer data. Without trimmers the clash test reports every rafter in the way.')}</p>
    <button className="danger" onClick={() => { change(removeOnRoof(d, id)); select(null); }}>{t('Entfernen', 'Remove')}</button>
  </section></div>;
}

function SolarProps({ id }: { id: string }) {
  const { sol, change, lang, t, select, products, asleep, loadPart, reading } = useApp();
  const d = sol.design;
  const x = roofOf(d)!.solar.find((s) => s.field.id === id)!;
  const f = x.field;
  const pv = f.kind === 'pv';
  const set = (p: Partial<SolarField>) => change(editSolar(d, id, p));
  const size = (k: 0 | 1 | 2, v: number) => { const s: SolarField['size'] = [...f.size]; s[k] = v; set({ size: s }); };
  const flat = roofOf(d)!.slopes[x.slope]!.pitch <= 10;
  const rating = ratingOf(x);
  const site = d.building!.site;
  const south = !!site && site.lat < 0;
  const free = noShade(f, roofOf(d)!.roof, site);
  const light = useMemo(() => (site ? harvestOf(d, x, site) : null), [d, x, site]);
  const loss = shadeOf(d, id);
  const range = pv ? [] : products?.products.filter((p) => p.part === 19) ?? [];
  const makers = [...new Set(range.map((p) => p.manufacturer))].sort();
  const maker = f.product?.manufacturer ?? '';
  const models = range.filter((p) => p.manufacturer === maker);
  /** Article numbers repeat within a catalogue, so the list goes by position. */
  const chosen = f.product ? models.findIndex((p) => p.key === f.product!.key && p.name === f.product!.name && JSON.stringify(p.source) === JSON.stringify(f.product!.source)) : -1;
  /** Takes the collector of the catalogue. Without a usable shape the starting size applies again, never the size of the collector chosen before. */
  const assign = (p: (typeof range)[number]) => {
    const product = snapshotOf(p, products!);
    set({ product, rated: null, size: collectorSize(product) ?? [...MODULE.thermal.size] });
  };
  const own = f.product && collectorSize(f.product);
  return <div className="scroll"><section><h2>{f.name}</h2>
    <Row label={t('Art', 'Type')}>{pv ? t('Photovoltaik', 'Photovoltaics') : t('Solarthermie', 'Solar thermal')}</Row>
    <Row label={t('Module', 'Modules')}>{x.count}</Row>
    <Row label={t('Bruttofläche', 'Gross area')}>{fmt(lang, x.area, 1)} m² <Badge q="calculated" /></Row>
    <Row label={pv ? t('Nennleistung', 'Rated power') : t('Aperturfläche', 'Aperture area')}>{rating === null ? <Badge q="missing" /> : <>{fmt(lang, rating, 2)} {pv ? 'kWp' : 'm²'} <Badge q="calculated" /></>}</Row>
    <Row label={t('Neigung, Richtung', 'Tilt, direction')}>{fmt(lang, x.tilt, 0)}°, {windOf(x.azimuth, lang)} ({fmt(lang, x.azimuth, 0)}°)</Row>
    <Row label={t('Kleinster Randabstand', 'Smallest edge distance')}>{fmt(lang, x.edge * 1000, 0)} mm</Row>
    {light && <><Row label={t('Licht gegen die beste Fläche', 'Light compared with the best plane')}>{fmt(lang, light.share * 100, 0)} % · {fmt(lang, light.sun, 0)} kWh/m² <Badge q={site!.ghi ? 'calculated' : 'estimate'} /></Row>
      <Row label={t('Schatten durch Dacheinbauten und Reihen', 'Shade from roof fittings and rows')}>{fmt(lang, light.shade * 100, 1)} %</Row>
      {light.yield !== null && f.yield === null && <Row label={t('Jahresertrag aus dem Standort', 'Yearly yield from the location')}>{fmt(lang, light.yield, 0)} kWh <Badge q="estimate" /></Row>}</>}
    <button className="link" onClick={() => select('solar')}>{t('Standort, Verlegung und Stränge', 'Location, layout and strings')}</button>
    {f.yield !== null && rating !== null && <Row label={t('Jahresertrag', 'Yearly yield')}>{fmt(lang, rating * f.yield, 0)} kWh <Badge q="estimate" /></Row>}
  </section>
  <Fold id="solarfield" title={t('Feld', 'Field')} open>
    <Text label={t('Name', 'Name')} value={f.name} onChange={(name) => name.trim() && set({ name })} />
    <Position x={f.x} y={f.y} set={set} />
    <div className="grid2">
      <Num label={t('Reihen', 'Rows')} value={f.rows} min={1} max={60} onChange={(v) => set({ rows: Math.round(v!) })} />
      <Num label={t('Spalten', 'Columns')} value={f.cols} min={1} max={100} onChange={(v) => set({ cols: Math.round(v!) })} />
      <Num label={t('Fuge', 'Gap')} unit="mm" value={f.gap} max={1000} onChange={(v) => set({ gap: v! })} />
      <Num label={t('Abstand zur Deckung', 'Distance to the covering')} unit="mm" value={f.standoff} max={1000} onChange={(v) => set({ standoff: v! })} />
    </div>
    {f.rows * f.cols <= 600 && <Places field={f} loss={loss} set={(skip) => set({ skip })} />}
    <Check label={t('Lange Seite zum First', 'Long side up the slope')} checked={f.upright} onChange={(upright) => set({ upright })} />
    {flat && <>
      <div className="grid2"><Num label={t('Aufständerung', 'Tilt of the racks')} unit="°" value={f.tilt} max={80} onChange={(v) => set({ tilt: v! })} />{f.tilt > 0 && <Num label={t('Frei zwischen Reihen', 'Free between rows')} unit="m" value={f.rowGap} max={20} onChange={(v) => set({ rowGap: v! })} />}</div>
      {f.tilt > 0 && <><Pick label={t('Schaut im Plan nach', 'Faces in the plan')} value={String(f.face)} options={[['0', t('unten', 'bottom')], ['1', t('links', 'left')], ['2', t('oben', 'top')], ['3', t('rechts', 'right')]]} onChange={(v) => set({ face: Number(v) as SolarField['face'] })} />
        <Row label={south ? t('Ohne Schatten am 21.6. mittags', 'No shade at noon on 21 June') : t('Ohne Schatten am 21.12. mittags', 'No shade at noon on 21 December')}><button className="link" disabled={free === null} onClick={() => free !== null && set({ rowGap: Math.ceil(free * 100) / 100 })}>{free === null ? t('nicht möglich', 'not possible') : `${fmt(lang, free, 2)} m`}</button></Row>
        <p className="muted">{site ? t(`Gerechnet für ${fmt(lang, Math.abs(site.lat), 1)}° ${south ? 'Süd' : 'Nord'} und die Richtung der Reihen. Anklicken übernimmt den Wert.`, `Calculated for ${fmt(lang, Math.abs(site.lat), 1)}° ${south ? 'south' : 'north'} and the direction of the rows. Click to use the value.`) : t('Gerechnet für 51° Nord, weil noch kein Standort eingetragen ist. Anklicken übernimmt den Wert.', 'Calculated for 51° north because no location is entered yet. Click to use the value.')}</p></>}
    </>}
  </Fold>
  <Fold id="solarmodule" title={pv ? t('Modul', 'Module') : t('Kollektor', 'Collector')} open>
    {!pv && (range.length ? <>
      <Pick label={t('Hersteller, VDI 3805 Blatt 19', 'Manufacturer, VDI 3805 part 19')} value={maker} options={[['', t('keiner', 'none')], ...makers.map((m) => [m, m] as const)]} onChange={(m) => (m ? assign(range.find((p) => p.manufacturer === m)!) : set({ product: undefined, rated: null, size: [...MODULE.thermal.size] }))} />
      {f.product && <Pick label={t('Kollektor', 'Collector')} value={String(chosen)} options={[...(chosen < 0 ? [['-1', fullName(f.product)] as const] : []), ...models.map((p, i) => [String(i), `${p.name} ${p.articleNo}`.trim()] as const)]} onChange={(i) => models[Number(i)] && assign(models[Number(i)]!)} />}
    </> : asleep(19) ? <>
      <p className="muted">{t('Die Produktgruppe mit den Sonnenkollektoren (VDI 3805 Blatt 19) ist in diesem Projekt aus.', 'The product group with the solar collectors (VDI 3805 part 19) is off in this project.')}</p>
      <button className="ghost" disabled={!!reading} onClick={() => loadPart(19)}>{t('Produktgruppe einschalten', 'Switch the product group on')}</button>
    </> : <p className="muted">{t('Kollektoren aus Herstellerdaten stehen hier zur Wahl, sobald eine Produktdatenbank mit VDI 3805 Blatt 19 geladen ist.', 'Collectors of manufacturers can be chosen here once a product database with VDI 3805 part 19 is loaded.')}</p>)}
    <div className="grid3">{[t('Länge', 'Length'), t('Breite', 'Width'), t('Dicke', 'Thickness')].map((l, k) => <Num key={k} label={l} unit="mm" value={f.size[k]} min={5} max={6000} onChange={(v) => size(k as 0 | 1 | 2, v!)} />)}</div>
    <div className="grid2">
      <Num label={pv ? t('Leistung je Modul', 'Power per module') : t('Aperturfläche je Kollektor', 'Aperture area per collector')} unit={pv ? 'Wp' : 'm²'} nullable value={f.rated} max={2000} onChange={(rated) => set({ rated })} />
      <Num label={t('Spez. Jahresertrag', 'Specific yearly yield')} unit={pv ? 'kWh/kWp' : 'kWh/m²'} nullable value={f.yield} max={3000} onChange={(v) => set({ yield: v })} />
    </div>
    <p className="muted">{f.product ? `${own ? (own.every((v, k) => v === f.size[k]) ? t('Maße aus der Geometrie des Herstellers. Manche Einträge sind ein ganzes Feld aus mehreren Kollektoren: dann eine Reihe und eine Spalte wählen.', 'Sizes from the shape of the manufacturer. Some entries are a whole field of several collectors: choose one row and one column then.') : t('Maße von Hand geändert, sie weichen von der Geometrie des Herstellers ab.', 'Sizes changed by hand, they differ from the shape of the manufacturer.')) : t('Der Hersteller liefert zu diesem Eintrag keine Geometrie eines Kollektors, etwa bei Paketen und Stationen. Die Maße sind Startwerte: mit dem Datenblatt abgleichen.', 'The manufacturer supplies no shape of a collector for this entry, for example for packages and stations. The sizes are starting values: compare with the data sheet.')} ${t('Aperturfläche aus dem Datenblatt eintragen.', 'Enter the aperture area from the data sheet.')}` : t('Startwerte in verbreiteter Größe, keine Herstellerdaten. Mit dem Datenblatt abgleichen. Der Ertrag wird nicht berechnet, sondern aus einem Ertragsgutachten oder Simulationsprogramm eingetragen.', 'Starting values of a widely sold size, no manufacturer data. Compare with the data sheet. The yield is not calculated here; enter it from a yield report or a simulation.')}</p>
  </Fold>
  {f.product && <ProductData product={f.product} />}
  <section><button className="danger" onClick={() => { change(removeOnRoof(d, id)); select(null); }}>{t('Feld entfernen', 'Remove the field')}</button></section></div>;
}

/** The grid of a field from above: a click takes a single module out or puts it back. */
function Places({ field: f, loss, set }: { field: SolarField; loss: number[]; set: (skip: number[]) => void }) {
  const { t, lang } = useApp();
  const out = new Set(f.skip);
  let n = -1;
  return <div className="field"><label>{t('Plätze: Klick nimmt ein Modul heraus oder setzt es zurück', 'Places: a click takes a module out or puts it back')}</label>
    <div className="places" style={{ gridTemplateColumns: `repeat(${f.cols}, minmax(0, 1fr))` }}>{Array.from({ length: f.rows * f.cols }, (_, k) => {
      const here = !out.has(k);
      const l = here ? loss[++n] : undefined;
      const text = `${t('Reihe', 'Row')} ${Math.floor(k / f.cols) + 1}, ${t('Spalte', 'column')} ${(k % f.cols) + 1}${l ? `, ${t('Schatten', 'shade')} ${fmt(lang, l * 100, 0)} %` : ''}`;
      return <button key={k} className={here ? 'on' : ''} aria-pressed={here} aria-label={text} title={text} disabled={here && out.size >= f.rows * f.cols - 1} onClick={() => set(here ? [...out, k].sort((a, b) => a - b) : [...out].filter((v) => v !== k))}>{l && l >= 0.05 ? Math.round(l * 100) : ''}</button>;
    })}</div></div>;
}
