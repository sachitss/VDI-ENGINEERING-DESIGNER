import { useMemo, useState } from 'react';
import { cloneDesign } from '../core/edit';
import { harvestOf, LAY, layOut, type Laid, type LayRule } from '../core/layout';
import type { Design, PvElectric, Roof } from '../core/model';
import { editRoof, LATITUDE, ratingOf, roofOf } from '../core/roof';
import { ELECTRIC, stringsOf } from '../core/strings';
import { advice, bestPlane, CLEARNESS, DAYS, dayOf, declination, halfDay, newSite, noonOf, onPlane, readClimate, shareOf, sum, summerDay, sunFrom, winterDay, type Site } from '../core/sun';
import { fmt, windOf } from '../i18n';
import { useApp } from './context';
import { Badge, Check, Num, Pick, Row, Text } from './fields';
import { Fold } from './ProductData';

/** Places to start with: name, latitude, longitude, offset from UTC. Any other place is entered by its coordinates. */
const PLACES: [string, number, number, number][] = [
  ['Berlin', 52.52, 13.41, 1], ['Hamburg', 53.55, 9.99, 1], ['Köln / Cologne', 50.94, 6.96, 1], ['Frankfurt', 50.11, 8.68, 1], ['Stuttgart', 48.78, 9.18, 1], ['München / Munich', 48.14, 11.58, 1], ['Leipzig', 51.34, 12.37, 1], ['Wien / Vienna', 48.21, 16.37, 1], ['Zürich', 47.38, 8.54, 1],
  ['Madrid', 40.42, -3.7, 1], ['Rom / Rome', 41.9, 12.5, 1], ['Oslo', 59.91, 10.75, 1], ['London', 51.51, -0.13, 0], ['Kathmandu', 27.72, 85.32, 5.75], ['Delhi', 28.61, 77.21, 5.5], ['Dubai', 25.2, 55.27, 4], ['Singapore', 1.35, 103.82, 8], ['Tokyo', 35.68, 139.69, 9], ['New York', 40.71, -74.01, -5], ['Quito', -0.18, -78.47, -5], ['Nairobi', -1.29, 36.82, 3],
  ['Lima', -12.05, -77.04, -5], ['São Paulo', -23.55, -46.63, -3], ['Johannesburg', -26.2, 28.05, 2], ['Kapstadt / Cape Town', -33.92, 18.42, 2], ['Santiago', -33.45, -70.67, -4], ['Buenos Aires', -34.6, -58.38, -3], ['Sydney', -33.87, 151.21, 10], ['Auckland', -36.85, 174.76, 12],
];
const clock = (h: number) => { const m = Math.round((((h % 24) + 24) % 24) * 60); return `${String(Math.floor(m / 60) % 24).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`; };
const percent = (tilt: number) => Math.tan((tilt * Math.PI) / 180) * 100;
const setSite = (d: Design, site: Site | undefined): Design => { const n = cloneDesign(d); if (site) n.building!.site = site; else delete n.building!.site; return n; };

/** Rule of the last automatic laying; kept while the page is open. */
let lastRule: LayRule = LAY;
let lastLeast = 80;

/** Location, sun, automatic laying, fields and strings of the roof. */
export function SolarPlan() {
  const { sol, t } = useApp();
  const site = sol.design.building!.site;
  return <div className="scroll">
    <Place />
    {site && <><SunChart site={site} /><Orientation site={site} /></>}
    <Laying />
    <Fields />
    <StringPlan />
    <p className="muted" style={{ padding: '0 12px 12px' }}>{t('Horizont, Bäume und Nachbarhäuser sind nicht erfasst. Statik, Windlast und Brandabstände sind nicht geprüft.', 'Horizon, trees and neighbouring houses are not included. Structure, wind loads and fire distances are not verified.')}</p>
  </div>;
}

function Place() {
  const { sol, change, lang, t } = useApp();
  const d = sol.design;
  const s = d.building!.site;
  const r = d.building!.roof!;
  const [text, setText] = useState('');
  const [bad, setBad] = useState(false);
  const set = (p: Partial<Site>) => change(setSite(d, { ...s!, ...p }));
  const best = s && advice(s);
  const dark = s && bestPlane(s, 'dark');
  const months = DAYS.map((_, m) => new Date(Date.UTC(2025, m, 15)).toLocaleString(lang === 'de' ? 'de-DE' : 'en-GB', { month: 'short', timeZone: 'UTC' }));
  return <>
    <Fold id="site" title={t('Standort', 'Location')} note={s?.name || undefined} open>
      <Pick label={t('Ort', 'Place')} value={String(PLACES.findIndex((p) => s && p[1] === s.lat && p[2] === s.lon))} options={[['-1', s ? t('eigene Koordinaten', 'own coordinates') : t('bitte wählen oder eingeben', 'choose or enter')], ...PLACES.map((p, i) => [String(i), p[0]] as const)]} onChange={(i) => { const p = PLACES[Number(i)]; if (p) change(setSite(d, { ...newSite(p[1], p[2], p[0]), utc: p[3] })); }} />
      {!s && <><p className="muted">{t(`Ohne Standort rechnet das Programm mit ${LATITUDE}° Nord und zeigt keine Erträge.`, `Without a location the program uses ${LATITUDE}° north and shows no yields.`)}</p><button className="ghost" onClick={() => change(setSite(d, newSite(LATITUDE, 10)))}>{t('Koordinaten eingeben', 'Enter coordinates')}</button></>}
      {s && <>
        <Text label={t('Name', 'Name')} value={s.name} onChange={(name) => set({ name })} />
        <div className="grid3">
          <Num label={t('Breite (Süd −)', 'Latitude (S −)')} unit="°" value={s.lat} min={-90} max={90} onChange={(lat) => set({ lat: lat!, ghi: null })} />
          <Num label={t('Länge (West −)', 'Longitude (W −)')} unit="°" value={s.lon} min={-180} max={180} onChange={(lon) => set({ lon: lon!, ghi: null })} />
          <Num label={t('Zeit zu UTC', 'Clock to UTC')} unit="h" value={s.utc} min={-12} max={14} onChange={(utc) => set({ utc: utc! })} />
        </div>
        <Num label={t('Oberer Planrand zeigt nach (0° = Norden, 90° = Osten)', 'Top of the plan faces (0° = north, 90° = east)')} unit="°" value={r.north} max={359} onChange={(v) => change(editRoof(d, { north: v! }))} />
        <Row label={t('Halbkugel', 'Hemisphere')}>{s.lat < 0 ? t('Süd: Sonne mittags im Norden', 'south: noon sun in the north') : s.lat > 0 ? t('Nord: Sonne mittags im Süden', 'north: noon sun in the south') : t('Äquator', 'equator')}</Row>
        {Math.abs(s.lat) < 23.44 && <p className="muted">{t('Zwischen den Wendekreisen steht die Mittagssonne im Laufe des Jahres auf beiden Seiten.', 'Between the tropics the noon sun stands on both sides during the year.')}</p>}
        <Row label={t('Beste Neigung im Jahr', 'Best tilt for the year')}>{fmt(lang, Math.max(best!.tilt, 0), 0)}° ({fmt(lang, percent(best!.tilt), 0)} %) <Badge q={best!.basis === 'climate' ? 'calculated' : 'estimate'} /></Row>
        <Row label={t('Beste Richtung', 'Best direction')}>{windOf(best!.azimuth, lang)} ({fmt(lang, best!.azimuth, 0)}°)</Row>
        <Row label={t('Beste Neigung im Winterhalbjahr', 'Best tilt for the winter half-year')}>{fmt(lang, dark!.tilt, 0)}° <Badge q={s.ghi ? 'calculated' : 'estimate'} /></Row>
        <p className="muted">{t('Die Winterneigung passt zu Solarthermie mit Heizungsunterstützung. ', 'The winter tilt suits solar thermal systems that support the heating. ')}{best!.tilt < 10 && t('Unter 10° reinigt der Regen die Module kaum noch. ', 'Below 10° rain hardly cleans the panels any more. ')}{best!.basis === 'latitude' && t('Ohne Klimadaten: Näherung aus der geografischen Breite nach Jacobson und Jadhav (2018).', 'Without climate data: fit from latitude after Jacobson and Jadhav (2018).')}</p>
      </>}
    </Fold>
    {s && <Fold id="climate" title={t('Einstrahlung', 'Irradiation')} note={`${fmt(lang, sum(onPlane(s, 0, 0)), 0)} kWh/m²`} open={!s.ghi}>
      {s.ghi ? <>
        <div className="grid3">{s.ghi.map((v, m) => <Num key={m} label={months[m]!} unit="kWh/m²" value={v} max={400} onChange={(x) => set({ ghi: s.ghi!.map((o, k) => (k === m ? x! : o)) })} />)}</div>
        <button className="ghost" onClick={() => set({ ghi: null })}>{t('Klimadaten entfernen', 'Remove the climate data')}</button>
      </> : <>
        <p className="muted">{t(`Noch keine Klimadaten: Das Programm nimmt überall einen mittleren Himmel an (Klarheitsindex ${String(CLEARNESS).replace('.', ',')}). Vergleiche zwischen Dachflächen sind brauchbar, Erträge nur grob.`, `No climate data yet: the program assumes an average sky everywhere (clearness index ${CLEARNESS}). Comparisons between slopes are usable, yields are only rough.`)}</p>
        <div className="field"><label htmlFor="ghi">{t('12 Monatswerte der waagerechten Einstrahlung in kWh/m², oder Inhalt einer PVGIS-Datei „Monthly radiation“', '12 monthly values of the horizontal irradiation in kWh/m², or the content of a PVGIS file “Monthly radiation”')}</label>
          <textarea id="ghi" rows={3} value={text} onChange={(e) => { setText(e.target.value); setBad(false); }} style={{ width: '100%' }} /></div>
        {bad && <small className="err">{t('Zwölf Werte von Januar bis Dezember nötig.', 'Twelve values from January to December are needed.')}</small>}
        <button className="ghost" disabled={!text.trim()} onClick={() => { const v = readClimate(text); if (v) { set({ ghi: v }); setText(''); } else setBad(true); }}>{t('Übernehmen', 'Use')}</button>
      </>}
      <Num label={t('PV: Anteil nach Verlusten (Performance Ratio)', 'PV: share after losses (performance ratio)')} unit="%" value={Math.round(s.pr * 100)} min={30} max={100} onChange={(v) => set({ pr: v! / 100 })} />
      <p className="muted">{t('Startwert 80 % ist ein Planungswert, kein Herstellerwert.', 'The starting value of 80 % is a planning value, not manufacturer data.')}</p>
      <Bars values={onPlane(s, best!.tilt, best!.azimuth)} months={months} label={t('Einstrahlung auf die beste Fläche je Monat, kWh/m²', 'Irradiation of the best plane per month, kWh/m²')} />
    </Fold>}
  </>;
}

function Bars({ values, months, label }: { values: number[]; months: string[]; label: string }) {
  const { lang } = useApp();
  const top = Math.max(...values);
  return <figure className="curve"><figcaption>{label}</figcaption><svg viewBox="0 0 300 110" role="img" aria-label={label}>
    <line x1={4} x2={296} y1={92} y2={92} className="gridline" />
    {values.map((v, m) => { const h = Math.max(1, (v / top) * 72); const x = 6 + m * 24.3; return <g key={m}><title>{months[m]}: {fmt(lang, v, 0)} kWh/m²</title><rect x={x - 1} y={8} width={24} height={98} fill="transparent" /><path d={`M${x} 92V${92 - h + 3}q0-3 3-3h14q3 0 3 3V92z`} fill="var(--accent)" /><text x={x + 10} y={103} textAnchor="middle">{months[m]!.slice(0, 3)}</text>{(v === top || v === Math.min(...values)) && <text x={x + 10} y={92 - h - 4} textAnchor="middle">{fmt(lang, v, 0)}</text>}</g>; })}
  </svg></figure>;
}

/** Paths of the sun on the shortest and longest day and at the equinox: height over compass direction. */
function SunChart({ site }: { site: Site }) {
  const { lang, t } = useApp();
  const [month, setMonth] = useState(new Date().getMonth() + 1);
  const south = site.lat < 0;
  /** Direction from the side of the noon sun, so that the curves stay in one piece. */
  const side = (a: number) => (south ? ((a + 180) % 360) - 180 : a - 180);
  const X = (a: number) => 150 + (side(a) / 180) * 140;
  const Y = (h: number) => 128 - (h / 90) * 116;
  const path = (n: number) => {
    const w = halfDay(site.lat, n);
    const out: string[] = [];
    let last: number | null = null;
    for (let k = 0; k <= 96 && w > 0; k++) { const s = sunFrom(site.lat, n, -w + (k * w) / 48); const x = X(s.azimuth); out.push(`${last === null || Math.abs(x - last) > 60 ? 'M' : 'L'}${x.toFixed(1)} ${Y(Math.max(0, s.height)).toFixed(1)}`); last = x; }
    return out.join('');
  };
  const days = [[winterDay(site.lat), t('kürzester Tag', 'shortest day')], [dayOf(3, 21), t('21. März', '21 March')], [summerDay(site.lat), t('längster Tag', 'longest day')]] as const;
  const now = dayOf(month, 21);
  const half = halfDay(site.lat, now) / 15;
  const noon = noonOf(site, now);
  const top = sunFrom(site.lat, now, 0);
  const wind = south ? [180, 270, 0, 90, 180] : [0, 90, 180, 270, 0];
  return <Fold id="sunpath" title={t('Sonnenlauf', 'Path of the sun')} open>
    <figure className="curve"><svg viewBox="0 0 300 146" role="img" aria-label={t('Sonnenhöhe über Himmelsrichtung', 'Height of the sun over compass direction')}>
      {[0, 30, 60, 90].map((h) => <g key={h}><line x1={10} x2={290} y1={Y(h)} y2={Y(h)} className="gridline" /><text x={10} y={Y(h) - 2}>{h}°</text></g>)}
      {wind.map((a, i) => <text key={i} x={10 + i * 70} y={141} textAnchor={i === 0 ? 'start' : i === 4 ? 'end' : 'middle'}>{windOf(a, lang)}</text>)}
      {days.map(([n, name]) => { const s = sunFrom(site.lat, n, 0); return <g key={name}><path d={path(n)} fill="none" stroke="var(--accent)" strokeWidth={2} strokeLinejoin="round" />{s.height > 0 && <text x={X(s.azimuth)} y={Y(s.height) - 4} textAnchor="middle" paintOrder="stroke" stroke="var(--panel)" strokeWidth={3}>{name} {fmt(lang, s.height, 0)}°</text>}</g>; })}
      {Array.from({ length: 25 }, (_, h) => h).map((h) => { const s = sunFrom(site.lat, now, (h - noon) * 15); return s.height > 0 && h < 24 ? <circle key={h} cx={X(s.azimuth)} cy={Y(s.height)} r={3.2} fill="var(--warn)" stroke="var(--panel)"><title>{clock(h)}: {t('Höhe', 'height')} {fmt(lang, s.height, 0)}°, {windOf(s.azimuth, lang)} {fmt(lang, s.azimuth, 0)}°</title></circle> : null; })}
    </svg><figcaption>{t('Punkte: volle Stunden am 21. des gewählten Monats', 'Dots: full hours on the 21st of the chosen month')}</figcaption></figure>
    <Pick label={t('Monat', 'Month')} value={String(month)} options={DAYS.map((_, m) => [String(m + 1), new Date(Date.UTC(2025, m, 15)).toLocaleString(lang === 'de' ? 'de-DE' : 'en-GB', { month: 'long', timeZone: 'UTC' })] as const)} onChange={(v) => setMonth(Number(v))} />
    <Row label={t('Auf- und Untergang am 21.', 'Sunrise and sunset on the 21st')}>{half <= 0 ? t('Polarnacht', 'polar night') : half >= 12 ? t('Polartag', 'polar day') : `${clock(noon - half)} – ${clock(noon + half)}`}</Row>
    <Row label={t('Höchster Stand', 'Highest position')}>{clock(noon)}, {fmt(lang, top.height, 0)}° {t('im', 'in the')} {windOf(top.azimuth, lang)}</Row>
    <Row label={t('Deklination', 'Declination')}>{fmt(lang, declination(now), 1)}°</Row>
    <p className="muted">{t('Uhrzeit ohne Sommerzeit, rechnerisch ohne Lichtbrechung und ohne Berge am Horizont.', 'Clock time without daylight saving, without refraction and without hills on the horizon.')}</p>
  </Fold>;
}

/** Share of the best irradiation for every tilt and direction, with the slopes of the roof in it. */
function Orientation({ site }: { site: Site }) {
  const { sol, lang, t } = useApp();
  const r = roofOf(sol.design)!;
  const start = site.lat < 0 ? 180 : 0;
  const cells = useMemo(() => Array.from({ length: 10 }, (_, i) => Array.from({ length: 24 }, (_, j) => shareOf(site, i * 10, (start + j * 15 + 7.5) % 360))), [site, start]);
  const X = (a: number) => 26 + ((((a - start) % 360) + 360) % 360) / 360 * 264;
  const Y = (g: number) => 6 + g * 1.2;
  const marks = [...r.slopes.filter((s) => s.outline.length).map((s) => ({ a: s.azimuth, g: s.pitch, n: `${t('Dachfläche', 'Slope')} ${windOf(s.azimuth, lang)}` })), ...r.solar.filter((s) => s.field.tilt > 0 && r.slopes[s.slope]!.pitch <= 10).map((s) => ({ a: s.azimuth, g: s.tilt, n: s.field.name }))];
  const wind = [0, 90, 180, 270, 360].map((x) => (start + x) % 360);
  return <Fold id="orient" title={t('Neigung und Richtung', 'Tilt and direction')} open>
    <figure className="curve"><svg viewBox="0 0 300 146" role="img" aria-label={t('Anteil der besten Einstrahlung nach Neigung und Richtung', 'Share of the best irradiation by tilt and direction')}>
      {cells.map((row, i) => row.map((v, j) => <rect key={`${i}-${j}`} x={26 + j * 11} y={6 + i * 12} width={11.2} height={12.2} fill="var(--accent)" fillOpacity={Math.max(0.04, (v - 0.2) / 0.8) ** 1.6}><title>{i * 10}°, {windOf(start + j * 15 + 7.5, lang)}: {fmt(lang, v * 100, 0)} %</title></rect>))}
      {[0, 30, 60, 90].map((g) => <text key={g} x={22} y={Math.min(126, Y(g) + 9)} textAnchor="end">{g}°</text>)}
      {wind.map((a, i) => <text key={i} x={26 + i * 66} y={139} textAnchor={i === 0 ? 'start' : i === 4 ? 'end' : 'middle'}>{windOf(a, lang)}</text>)}
      {marks.map((m, i) => <circle key={i} cx={X(m.a)} cy={Y(Math.min(m.g, 90))} r={5} fill="var(--panel)" stroke="var(--ink)" strokeWidth={2}><title>{m.n}: {fmt(lang, m.g, 0)}°, {fmt(lang, shareOf(site, m.g, m.a) * 100, 0)} %</title></circle>)}
    </svg><figcaption>{t('Je kräftiger, desto mehr Licht im Jahr. Kreise: dieses Dach.', 'The stronger the colour, the more light per year. Circles: this roof.')}</figcaption></figure>
    {marks.map((m, i) => <Row key={i} label={`${m.n}, ${fmt(lang, m.g, 0)}° (${fmt(lang, percent(m.g), 0)} %)`}>{fmt(lang, shareOf(site, m.g, m.a) * 100, 0)} % · {fmt(lang, sum(onPlane(site, m.g, m.a)), 0)} kWh/m²</Row>)}
  </Fold>;
}

function Laying() {
  const { sol, change, lang, t, select } = useApp();
  const d = sol.design;
  const r = roofOf(d)!;
  const site = d.building!.site;
  const [rule, setRuleState] = useState(lastRule);
  const [least, setLeastState] = useState(lastLeast);
  const setRule = (p: Partial<LayRule>) => setRuleState((x) => (lastRule = { ...x, ...p }));
  const pv = rule.kind === 'pv';
  const flat = r.slopes.some((s) => s.pitch <= 10);
  /** The last field of the kind is the model for the next ones. */
  const last = [...r.solar].reverse().find((x) => x.field.kind === rule.kind)?.field;
  const full: LayRule = { ...rule, ...(last && { like: { size: last.size, rated: last.rated, gap: last.gap, standoff: last.standoff, yield: last.yield, ...(last.product && { product: last.product }) } }) };
  const name = (n: number) => `${pv ? 'PV' : t('Solarthermie', 'Solar thermal')} ${n}`;
  const next = Math.max(0, ...r.solar.filter((x) => x.field.kind === rule.kind).map((x) => Number(/(\d+)$/.exec(x.field.name)?.[1] ?? 0))) + 1;
  const list = useMemo(() => r.slopes.map((s) => ({ s, laid: layOut(d, s.no, full, name(next)) })), [d, rule, lang]); // eslint-disable-line react-hooks/exhaustive-deps
  const share = (x: Laid) => (site ? shareOf(site, x.tilt, x.azimuth) : null);
  const amount = (x: Laid) => { const q = x.field.rated; return pv ? (q === null ? '' : `${fmt(lang, (x.count * q) / 1000, 2)} kWp`) : `${fmt(lang, (x.count * x.field.size[0] * x.field.size[1]) / 1e6, 1)} m²`; };
  const all = () => {
    let now = d; let n = next; let left = rule.max ?? Infinity; let id: string | null = null;
    for (const { s } of [...list].filter((x) => x.laid && (share(x.laid) ?? 1) * 100 >= least).sort((a, b) => (share(b.laid!) ?? 0) - (share(a.laid!) ?? 0))) {
      if (left <= 0) break;
      const x = layOut(now, s.no, { ...full, max: rule.max === null ? null : left }, name(n));
      if (x) { now = x.design; left -= x.count; n++; id = x.field.id; }
    }
    if (id) { change(now); }
  };
  return <Fold id="laying" title={t('Automatisch verlegen', 'Automatic layout')} open>
    <Pick label={t('Was', 'What')} value={rule.kind} options={[['pv', t('Photovoltaik-Module', 'Photovoltaic modules')], ['thermal', t('Sonnenkollektoren', 'Solar collectors')]]} onChange={(kind: LayRule['kind']) => setRule({ kind, tilt: kind === 'pv' ? 15 : 45, max: null })} />
    <Pick label={t('Lange Seite', 'Long side')} value={rule.way} options={[['best', t('was mehr Module ergibt', 'whichever takes more modules')], ['up', t('zum First (hochkant)', 'up the slope (portrait)')], ['across', t('quer', 'across (landscape)')]]} onChange={(way: LayRule['way']) => setRule({ way })} />
    <div className="grid2">
      <Num label={t('Höchstens Stück', 'At most, pieces')} nullable placeholder={t('so viele wie passen', 'as many as fit')} value={rule.max} min={1} max={5000} onChange={(max) => setRule({ max: max === null ? null : Math.round(max) })} />
      <Num label={t('Abstand zum Dachrand', 'Distance to the edge')} unit="mm" value={Math.round(r.roof.margin * 1000)} max={3000} onChange={(v) => change(editRoof(d, { margin: v! / 1000 }))} />
      <Num label={t('Abstand zu Fenster, Schornstein', 'Distance to window, chimney')} unit="mm" value={Math.round(rule.clear * 1000)} max={5000} onChange={(v) => setRule({ clear: v! / 1000 })} />
      {site && <Num label={t('Weglassen ab Schattenverlust', 'Leave out from a shade loss of')} unit="%" nullable placeholder={t('nie', 'never')} value={rule.loss === null ? null : Math.round(rule.loss * 100)} max={100} onChange={(v) => setRule({ loss: v === null ? null : v / 100 })} />}
      {flat && <><Num label={t('Aufständerung', 'Tilt of the racks')} unit="°" value={rule.tilt} max={80} onChange={(v) => setRule({ tilt: v! })} />
        <Num label={t('Ohne Reihenschatten am kürzesten Tag, Stunden um Mittag ±', 'No row shade on the shortest day, hours around noon ±')} unit="h" value={rule.hours} max={4} onChange={(v) => setRule({ hours: v! })} /></>}
    </div>
    {flat && site && <button className="link" onClick={() => setRule({ tilt: Math.max(10, Math.round((pv ? advice(site) : bestPlane(site, 'dark')).tilt)) })}>{t('Beste Neigung des Standorts nehmen', 'Use the best tilt of the location')}</button>}
    <Check label={t('Vorhandene Felder dieser Art auf der Fläche ersetzen', 'Replace existing fields of this kind on the slope')} checked={rule.replace} onChange={(replace) => setRule({ replace })} />
    <p className="muted">{last ? t(`Maße und Daten wie „${last.name}“.`, `Sizes and data like “${last.name}”.`) : t('Startwerte für Maße und Leistung, keine Herstellerdaten. Nach dem Verlegen rechts ändern.', 'Starting values for size and power, no manufacturer data. Change them on the right after laying.')}</p>
    <div className="dtable"><table><thead><tr><th>{t('Dachfläche', 'Slope')}</th><th className="n">{t('Stück', 'Pieces')}</th><th className="n">{pv ? 'kWp' : 'm²'}</th><th className="n">{t('Licht', 'Light')}</th><th /></tr></thead><tbody>
      {list.map(({ s, laid }) => <tr key={s.no}><td>{windOf(s.azimuth, lang)} {fmt(lang, s.pitch, 0)}°</td><td className="n">{laid ? laid.count : 0}</td><td className="n">{laid ? amount(laid).replace(/ .*/, '') : ''}</td><td className="n">{laid && site ? `${fmt(lang, share(laid)! * 100, 0)} %` : '–'}</td><td>{laid && <button className="link" onClick={() => { change(laid.design); select(laid.field.id); }}>{t('Verlegen', 'Lay')}</button>}</td></tr>)}
    </tbody></table></div>
    {site && r.slopes.length > 1 && <div className="grid2"><Num label={t('Nur Flächen ab', 'Only slopes from')} unit="%" value={least} max={100} onChange={(v) => { lastLeast = v!; setLeastState(v!); }} /><button className="ghost" style={{ alignSelf: 'end' }} disabled={!list.some((x) => x.laid && share(x.laid)! * 100 >= least)} onClick={all}>{t('Alle geeigneten belegen', 'Lay on all suitable ones')}</button></div>}
  </Fold>;
}

function Fields() {
  const { sol, lang, t, select } = useApp();
  const d = sol.design;
  const { solar } = roofOf(d)!;
  const site = d.building!.site;
  const rows = useMemo(() => solar.map((x) => ({ x, h: site ? harvestOf(d, x, site) : null })), [d, solar, site]);
  if (!rows.length) return null;
  return <Fold id="solarfields" title={t('Felder', 'Fields')} note={`${rows.length}`} open>
    {(['pv', 'thermal'] as const).map((kind) => {
      const own = rows.filter((q) => q.x.field.kind === kind);
      if (!own.length) return null;
      const rated = own.map((q) => ratingOf(q.x));
      const total = own.every((q) => q.h?.yield != null) ? own.reduce((a, q) => a + q.h!.yield!, 0) : null;
      const kwp = rated.every((v) => v !== null) ? rated.reduce<number>((a, v) => a + v!, 0) : null;
      return <div key={kind}>
        <div className="dtable"><table><thead><tr><th>{kind === 'pv' ? 'PV' : t('Thermie', 'Thermal')}</th><th className="n">{t('Stück', 'Pieces')}</th><th className="n">{kind === 'pv' ? 'kWp' : 'm²'}</th><th className="n">{t('Licht', 'Light')}</th><th className="n">{t('Schatten', 'Shade')}</th>{kind === 'pv' && <th className="n">kWh/a</th>}</tr></thead><tbody>
          {own.map(({ x, h }) => <tr key={x.field.id}><td><button className="link" onClick={() => select(x.field.id)}>{x.field.name}</button></td><td className="n">{x.count}</td><td className="n">{kind === 'pv' ? fmt(lang, ratingOf(x), 2) : fmt(lang, x.area, 1)}</td><td className="n">{h ? `${fmt(lang, h.share * 100, 0)} %` : '–'}</td><td className="n">{h ? `${fmt(lang, h.shade * 100, 1)} %` : '–'}</td>{kind === 'pv' && <td className="n">{h?.yield != null ? fmt(lang, h.yield, 0) : '–'}</td>}</tr>)}
        </tbody></table></div>
        {kind === 'pv' && <>{kwp !== null && <Row label={t('Zusammen', 'Total')}>{fmt(lang, kwp, 2)} kWp{total !== null && <> · {fmt(lang, total, 0)} kWh/a <Badge q="estimate" /></>}</Row>}{total !== null && kwp ? <Row label={t('je kWp', 'per kWp')}>{fmt(lang, total / kwp, 0)} kWh/kWp</Row> : null}</>}
        {kind === 'thermal' && <p className="muted">{t('Der Wärmeertrag hängt von Speicher und Verbrauch ab und wird nicht berechnet.', 'The heat yield depends on tank and use and is not calculated.')}</p>}
      </div>;
    })}
    {!site && <p className="muted">{t('Licht, Schatten und Ertrag erscheinen, sobald der Standort eingetragen ist.', 'Light, shade and yield appear once the location is entered.')}</p>}
    {site && !site.ghi && <p className="muted">{t('Ertrag mit angenommenem mittlerem Himmel. Für brauchbare Werte Klimadaten eintragen.', 'Yield with an assumed average sky. Enter climate data for usable values.')}</p>}
  </Fold>;
}

function StringPlan() {
  const { sol, change, lang, t } = useApp();
  const d = sol.design;
  const x = stringsOf(d);
  if (!x) return null;
  const e = x.e;
  const set = (p: Partial<PvElectric>) => change(editRoof(d, { electric: { ...ELECTRIC, ...d.building!.roof!.electric, ...p } } as Partial<Roof>));
  const N = (label: string, unit: string, k: keyof PvElectric, min: number, max: number) => <Num label={label} unit={unit} nullable={k !== 'tMin' && k !== 'tMax'} placeholder={t('fehlt', 'missing')} value={e[k]} min={min} max={max} onChange={(v) => set({ [k]: v } as Partial<PvElectric>)} />;
  const v = (n: number | null) => (n === null ? '–' : `${fmt(lang, n, 0)} V`);
  const state = { ok: t('passt', 'fits'), high: t('zu hoch', 'too high'), low: t('zu niedrig', 'too low'), unknown: t('Daten fehlen', 'data missing') };
  return <Fold id="strings" title={t('PV-Stränge', 'PV strings')} note={d.building!.roof!.electric ? `${x.strings.length}` : undefined}>
    <p className="muted">{t('Werte aus den Datenblättern von Modul und Wechselrichter eintragen. Nichts davon ist vorbelegt.', 'Enter the values from the data sheets of module and inverter. None of them is filled in for you.')}</p>
    <b>{t('Modul bei 25 °C', 'Module at 25 °C')}</b>
    <div className="grid3">{N(t('Leerlauf Uoc', 'Open circuit Voc'), 'V', 'voc', 1, 200)}{N(t('MPP Umpp', 'MPP Vmpp'), 'V', 'vmp', 1, 200)}{N('Impp', 'A', 'imp', 0.1, 40)}{N(t('Temp. Uoc', 'Temp. Voc'), '%/K', 'tcVoc', -1, 0)}{N(t('Temp. Umpp', 'Temp. Vmpp'), '%/K', 'tcVmp', -1, 0)}{N('Isc', 'A', 'isc', 0.1, 40)}</div>
    <b>{t('Zelltemperatur', 'Cell temperature')}</b>
    <div className="grid2">{N(t('kälteste', 'coldest'), '°C', 'tMin', -50, 25)}{N(t('heißeste', 'hottest'), '°C', 'tMax', 25, 100)}</div>
    <b>{t('Wechselrichter', 'Inverter')}</b>
    <div className="grid3">{N(t('U max', 'V max'), 'V', 'vMax', 50, 2000)}{N(t('MPP von', 'MPP from'), 'V', 'mppMin', 20, 2000)}{N(t('MPP bis', 'MPP to'), 'V', 'mppMax', 50, 2000)}{N(t('I je MPP', 'I per MPP'), 'A', 'iMax', 1, 200)}{N(t('MPP-Eingänge', 'MPP inputs'), '', 'mpps', 1, 50)}{N(t('Leistung AC', 'AC power'), 'kW', 'ac', 0.1, 1000)}</div>
    <Num label={t('Module je Strang', 'Modules per string')} nullable placeholder={x.limits.max ? t(`Vorschlag, höchstens ${x.limits.max}`, `proposed, at most ${x.limits.max}`) : t('offen', 'open')} value={e.perString} min={1} max={60} onChange={(n) => set({ perString: n === null ? null : Math.round(n) })} />
    <Row label={t('Erlaubte Länge', 'Allowed length')}>{x.limits.min ?? '?'} – {x.limits.max ?? '?'} {t('Module', 'modules')} <Badge q={x.limits.min !== null && x.limits.max !== null ? 'calculated' : 'missing'} /></Row>
    {x.limits.min !== null && x.limits.max !== null && x.limits.min > x.limits.max && <div className="note error"><b>{t('Modul und Wechselrichter passen nicht zusammen', 'Module and inverter do not match')}</b>{t('Keine Stranglänge erfüllt beide Spannungsgrenzen.', 'No string length meets both voltage limits.')}</div>}
    {x.limits.parallel !== null && <Row label={t('Stränge parallel je MPP', 'Parallel strings per MPP')}>{x.limits.parallel}</Row>}
    {e.mpps !== null && x.limits.parallel !== null && <Row label={t('Anschlüsse am Wechselrichter', 'Connections at the inverter')}>{x.strings.length} {t('von', 'of')} {e.mpps * x.limits.parallel} {x.strings.length > e.mpps * x.limits.parallel && <Badge q="missing" />}</Row>}
    {e.ac !== null && x.kwp !== null && <Row label={t('Module zu Wechselrichter', 'Modules to inverter')}>{fmt(lang, (x.kwp / e.ac) * 100, 0)} %</Row>}
    {d.building!.roof!.electric && <div className="dtable"><table><thead><tr><th>{t('Strang', 'String')}</th><th className="n">{t('Module', 'Modules')}</th><th>{t('Richtung', 'Direction')}</th><th className="n">{t('U kalt', 'V cold')}</th><th className="n">{t('U heiß', 'V hot')}</th><th /></tr></thead><tbody>
      {x.strings.map((s) => <tr key={s.no}><td>S{s.no}</td><td className="n">{s.modules.length}</td><td>{windOf(s.azimuth, lang)} {fmt(lang, s.tilt, 0)}°</td><td className="n">{v(s.vMax)}</td><td className="n">{v(s.vMin)}</td><td>{state[s.state]}</td></tr>)}
    </tbody></table></div>}
    {x.uneven.map((u) => <p key={u.group} className="muted">{t(`Gruppe ${u.group}: ${u.modules} Module ergeben ungleiche Stränge (${u.lengths.join(', ')}). Ungleiche Stränge nicht am selben MPP-Eingang anschließen.`, `Group ${u.group}: ${u.modules} modules make unequal strings (${u.lengths.join(', ')}). Do not connect unequal strings to one MPP input.`)}</p>)}
    <p className="muted">{t('Die Nummern stehen im Dachplan auf den Modulen. Kabelwege, Absicherung und Überspannungsschutz plant die Elektrofachkraft.', 'The numbers stand on the modules in the roof plan. Cable routes, fuses and surge protection are planned by an electrician.')}</p>
  </Fold>;
}
