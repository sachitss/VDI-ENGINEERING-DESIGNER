import { freezing } from '../core/fluid';
import type { Glycol, SolarLoop } from '../core/model';
import { PIPE_SIZES } from '../core/pipes';
import { editLoop, setLoop, solarLoopOf, STATION, tanksOf } from '../core/solarLoop';
import { fmt, ISSUES } from '../i18n';
import { useApp } from './context';
import { Num, Pick, Row } from './fields';

/** Properties of the solar circuit between the collectors and the hot water tank. */
export function LoopProps() {
  const { sol, lang, t, change, select } = useApp();
  const d = sol.design;
  const x = solarLoopOf(d, sol.geo, sol.sizes)!;
  const l = x.loop;
  const k = lang === 'de' ? 0 : 1;
  const set = (p: Partial<SolarLoop>) => change(editLoop(d, p));
  const tanks = tanksOf(d);
  const why = x.gap && ISSUES.loopGap!({ gap: x.gap });
  const least = x.missing.length ? '> ' : '';
  return <div className="scroll"><section><h2>{t('Solarkreis', 'Solar circuit')}</h2>
    {why && <div className="note error"><b>{why.title[k]}</b>{why.fix[k]}</div>}
    <Pick label={t('Speicher', 'Tank')} value={l.tank} options={[...(tanks.some((q) => q.id === l.tank) ? [] : [[l.tank, t('fehlt', 'missing')] as const]), ...tanks.map((q) => [q.id, q.name] as const)]} onChange={(tank) => set({ tank, at: undefined })} />
    <Pick label={t('Frostschutz, Propylenglykol', 'Antifreeze, propylene glycol')} value={String(l.glycol)} options={[['0', t('ohne, nur Wasser', 'none, water only')], ...[30, 40, 50].map((g) => [String(g), `${g} %, ${t('bis', 'down to')} ${fmt(lang, freezing(g as Glycol))} °C`] as const)]} onChange={(v) => set({ glycol: Number(v) as Glycol })} />
    <Num label={t('Volumenstrom je m² Kollektor', 'Flow per m² of collector')} unit="l/(h·m²)" value={l.flow} min={5} max={120} onChange={(v) => v !== null && set({ flow: v })} />
    <Num label={t('Mittlere Temperatur für die Berechnung', 'Mean temperature for the calculation')} unit="°C" value={l.mean} min={5} max={95} onChange={(v) => v !== null && set({ mean: v })} />
    <Pick label={t('Nennweite', 'Nominal size')} value={l.dn === null ? '' : String(l.dn)} options={[['', `${t('automatisch', 'automatic')}: DN ${x.size.dn}`], ...PIPE_SIZES[d.rules.material].map((s) => [String(s.dn), `DN ${s.dn}`] as const)]} onChange={(v) => set({ dn: v ? Number(v) : null })} />
    <h3>{t('Druckverluste aus den Datenblättern', 'Pressure losses from the data sheets')}</h3>
    <Num label={t('Kollektorfeld', 'Collector field')} unit="kPa" nullable value={l.fieldKpa} max={500} onChange={(fieldKpa) => set({ fieldKpa })} />
    <Num label={t('Wärmetauscher im Speicher', 'Coil in the tank')} unit="kPa" nullable value={l.coilKpa} max={500} onChange={(coilKpa) => set({ coilKpa })} />
    <Num label={t('Solarstation und Armaturen', 'Solar station and valves')} unit="kPa" nullable value={l.stationKpa} max={500} onChange={(stationKpa) => set({ stationKpa })} />
    <h3>{t('Ergebnis', 'Result')}</h3>
    <Row label={t('Kollektorfläche', 'Collector area')}>{fmt(lang, x.area, 2)} m²{x.known ? '' : t(' brutto', ' gross')}</Row>
    {!x.known && <p className="muted">{t('Die Aperturfläche fehlt bei einem Solarfeld. Bis sie eingetragen ist, rechnet das Programm dort mit der Bruttofläche.', 'The aperture area of a solar field is missing. Until it is entered, the gross area is used there.')}</p>}
    <Row label={t('Volumenstrom', 'Volume flow')}>{fmt(lang, x.volume * 1000, 0)} l/h</Row>
    <Row label={t('Geschwindigkeit', 'Velocity')}>{fmt(lang, x.v, 2)} m/s</Row>
    <Row label={t('Rohrreibung', 'Pipe friction')}>{fmt(lang, x.gradient, 0)} Pa/m</Row>
    {!x.gap && <>
      <Row label={t('Rohrlänge, beide Leitungen', 'Pipe length, both pipes')}>{fmt(lang, x.length, 1)} m</Row>
      <Row label={t('Bögen', 'Elbows')}>{x.elbows}</Row>
      <Row label={t('Inhalt der Rohre', 'Content of the pipes')}>{fmt(lang, x.content, 1)} l</Row>
      <Row label={t('Druckverlust der Rohre', 'Pressure loss of the pipes')}>{fmt(lang, x.pipesKpa, 1)} kPa</Row>
      <Row label={t('Druckverlust gesamt', 'Total pressure loss')}>{least}{fmt(lang, x.sumKpa, 1)} kPa</Row>
      <Row label={t('Förderhöhe der Pumpe', 'Pump head')}>{least}{fmt(lang, x.headM, 2)} m</Row></>}
    {x.station && <><h3>{t('Solarstation', 'Solar station')}</h3>
      <Num label={t('Lage x im Grundriss', 'Position x in the plan')} unit="m" value={Math.round(x.station.x * 100) / 100} max={d.building!.length} onChange={(v) => v !== null && set({ at: { x: v, y: x.station!.y } })} />
      <Num label={t('Lage y im Grundriss', 'Position y in the plan')} unit="m" value={Math.round(x.station.y * 100) / 100} max={d.building!.width} onChange={(v) => v !== null && set({ at: { x: x.station!.x, y: v } })} />
      {l.at && <div className="addrow"><button onClick={() => set({ at: undefined })}>{t('Platz automatisch suchen', 'Find a place automatically')}</button></div>}
      <p className="muted">{t(`${STATION.join(' × ')} mm ist eine eigene Startgröße, kein Produkt. Die Station rückt an die nächste Wand.`, `${STATION.join(' × ')} mm is an own starting size, not a product. The station moves to the nearest wall.`)}</p></>}
    <p className="muted">{t('Die Anschlüsse am Speicher und am Kollektor sind angenommen. Der Solarertrag geht nicht in die Heizlast oder den Wärmeerzeuger ein.', 'The connections at the tank and the collector are assumed. The solar yield does not reduce the heating load or the heat generator.')}</p>
    <button className="danger" onClick={() => { change(setLoop(d, null)); select(null); }}>{t('Solarkreis löschen', 'Delete solar circuit')}</button>
  </section></div>;
}
