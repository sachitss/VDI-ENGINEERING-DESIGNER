import { unitsOf } from '../core/cascade';
import type { FixtureKind } from '../core/model';
import { lengthOf, tradeOf } from '../core/services';
import { area } from '../core/building';
import { billOfMaterials } from '../core/bom';
import { radiatorOutputs } from '../core/radiator';
import type { Solution } from '../core/engine';
import type { Project } from '../core/model';
import { harvestOf } from '../core/layout';
import { ratingOf, roofOf } from '../core/roof';
import { fmt, issueText, ROOF_TYPE, type Lang } from '../i18n';
import type { Table } from './report';

/** Roof and solar fields as lines of the summary. */
function roofFacts(s: Solution, lang: Lang): [string, string][] {
  const r = roofOf(s.design);
  if (!r) return [];
  const t = (de: string, en: string) => (lang === 'de' ? de : en);
  const f = (x: number, d = 1) => fmt(lang, x, d);
  const field = (kind: 'pv' | 'thermal') => { const own = r.solar.filter((x) => x.field.kind === kind); const known = own.map(ratingOf); return { n: own.reduce((a, x) => a + x.count, 0), area: own.reduce((a, x) => a + x.area, 0), sum: known.every((x) => x !== null) ? known.reduce<number>((a, x) => a + x!, 0) : null }; };
  const [pv, st] = [field('pv'), field('thermal')];
  const site = s.design.building!.site;
  const yields = site ? r.solar.filter((x) => x.field.kind === 'pv').map((x) => harvestOf(s.design, x, site).yield) : [];
  return [
    ...(site ? [[t('Standort', 'Location'), `${site.name ? `${site.name}, ` : ''}${f(Math.abs(site.lat), 2)}° ${site.lat < 0 ? 'S' : 'N'}, ${f(Math.abs(site.lon), 2)}° ${site.lon < 0 ? 'W' : t('O', 'E')}`] as [string, string]] : []),
    ...(yields.length && yields.every((v) => v !== null) ? [[t('PV-Ertrag, Schätzung', 'PV yield, estimate'), `${f(yields.reduce<number>((a, v) => a + v!, 0), 0)} kWh/a${site!.ghi ? '' : t(', ohne Klimadaten', ', without climate data')}`] as [string, string]] : []),
    [t('Dach', 'Roof'), `${ROOF_TYPE[r.roof.type][lang === 'de' ? 0 : 1]}, ${f(r.slopes[0]!.pitch, 0)}°, ${f(r.slopes.reduce((a, x) => a + x.area, 0), 0)} m²`],
    ...(pv.n ? [[t('Photovoltaik', 'Photovoltaics'), `${pv.n} ${t('Module', 'modules')}, ${pv.sum === null ? '' : `${f(pv.sum, 2)} kWp, `}${f(pv.area)} m²`] as [string, string]] : []),
    ...(st.n ? [[t('Solarthermie', 'Solar thermal'), `${st.n} ${t('Kollektoren', 'collectors')}, ${f(st.area)} m² ${t('brutto', 'gross')}${st.sum === null ? '' : `, ${f(st.sum)} m² ${t('Apertur', 'aperture')}`}`] as [string, string]] : []),
  ];
}

/** Air, fire protection, trays, hangers and security of the building. */
function serviceFacts(s: Solution, lang: Lang): Overview['facts'] {
  const t = (de: string, en: string) => (lang === 'de' ? de : en);
  const f = (x: number, d = 0) => fmt(lang, x, d);
  const b = s.design.building;
  const runs = b?.services?.runs ?? [];
  const parts = b?.fixtures ?? [];
  const of = (...k: FixtureKind[]) => parts.filter((x) => k.includes(x.kind)).length;
  const metres = (trade: ReturnType<typeof tradeOf>) => runs.filter((x) => tradeOf(x) === trade).reduce((a, x) => a + lengthOf(x), 0);
  const rows: Overview['facts'] = [];
  if (metres('air')) rows.push([t('Lüftung', 'Ventilation'), `${f(metres('air'))} m ${t('Kanäle', 'ducts')}, ${of('airSupply', 'airExtract')} ${t('Auslässe', 'outlets')}`]);
  if (metres('fire') || of('sprinkler')) rows.push([t('Löschanlage', 'Sprinkler system'), `${of('sprinkler')} ${t('Sprinkler', 'heads')}, ${f(metres('fire'))} m ${t('Rohr', 'pipe')}`]);
  if (metres('tray')) rows.push([t('Kabelrinnen', 'Cable trays'), `${f(metres('tray'))} m`]);
  if (s.services.hangers.length) rows.push([t('Abhängungen', 'Hangers'), `${s.services.hangers.length}${s.services.hangers.some((h) => h.blocked) ? `, ${s.services.hangers.filter((h) => h.blocked).length} ${t('ohne freien Platz', 'without a free place')}` : ''}`]);
  if (of('camera')) rows.push([t('Videoüberwachung', 'Video surveillance'), `${of('camera')} ${t('Kameras', 'cameras')}`]);
  return rows;
}

/** Summary of a project. Every number and every note comes from the current design. */
export interface Overview { facts: [string, string][]; storeys: Table | null; remember: string[]; risks: string[]; next: string[] }

export function overview(s: Solution, project: Pick<Project, 'revisions'>, lang: Lang): Overview {
  const t = (de: string, en: string) => (lang === 'de' ? de : en);
  const f = (x: number, d = 1) => fmt(lang, x, d);
  const { design: d, flows, hyd, geo } = s;
  const b = d.building;
  const bom = billOfMaterials(s);
  const sum = (group: string) => bom.filter((r) => r.group === group && r.kind !== 'loop').reduce((a, r) => a + r.qty, 0);
  const heaters = d.circuits.flatMap((c) => c.consumers.map((u) => ({ c, u })));
  const rads = heaters.filter((x) => x.c.type === 'radiator').length;
  const zones = heaters.filter((x) => x.c.type === 'floor').length;
  const count = (sev: string) => s.issues.filter((i) => i.severity === sev).length;
  const passes = geo.house?.passes ?? [];
  const loop = [...(geo.house?.loops.values() ?? [])].reduce((a, l) => a + l.length, 0);
  const last = project.revisions[project.revisions.length - 1];
  const known = [...s.net.components.keys()].filter((id) => d.overrides[id]?.product).length;
  const facts: Overview['facts'] = [
    ...(b ? [[t('Gebäude', 'Building'), `${b.storeys.length} ${t('Geschosse', 'storeys')}, ${b.storeys.reduce((a, x) => a + x.rooms.length, 0)} ${t('Räume', 'rooms')}, ${f(b.storeys.reduce((a, x) => a + x.rooms.reduce((q, r) => q + area(r), 0), 0), 0)} m²`] as [string, string]] : []),
    [t('Wärmeerzeuger', 'Heat generator'), `${d.overrides.gen?.product ? `${d.overrides.gen.product.manufacturer} ${d.overrides.gen.product.name}` : d.plant.generatorName}, ${unitsOf(d) > 1 ? `${unitsOf(d)} × ` : ''}${f(d.plant.generatorKw)} kW`],
    [t('Bedarf', 'Demand'), `${f(flows.totalKw)} kW${d.plant.dhwPriority ? ` (${t('Vorrang Trinkwarmwasser', 'hot water priority')})` : ''}`],
    [t('Heizflächen', 'Heaters'), `${rads} ${t('Heizkörper', 'radiators')}, ${zones} ${t('Fußbodenzonen', 'floor heating zones')}`],
    [t('Heizkreise', 'Circuits'), d.circuits.map((c) => `${c.name} ${c.supplyT}/${c.returnT} °C`).join('; ')],
    [t('Rohrleitungen', 'Pipes'), `${f(sum('pipe'), 0)} m, ${t('gedämmt', 'insulated')} ${f(sum('insulation'), 0)} m (${d.rules.insulationMm} mm)`],
    ...(loop ? [[t('Heizrohr im Boden', 'Floor heating pipe'), `${f(loop, 0)} m`] as [string, string]] : []),
    [t('Regelung', 'Controls'), s.devices.length ? `${s.devices.length} ${t('Feldgeräte', 'field devices')}` : t('nicht geplant', 'not planned')],
    ...(passes.length ? [[t('Durchführungen', 'Penetrations'), `${passes.filter((p) => p.through !== 'floor').length} ${t('Wand', 'wall')}, ${passes.filter((p) => p.through === 'floor').length} ${t('Decke', 'floor')}`] as [string, string]] : []),
    ...serviceFacts(s, lang),
    ...roofFacts(s, lang),
    [t('Kollisionen', 'Clashes'), String(s.clashes.length)],
    [t('Prüfung', 'Checks'), `${count('error')} ${t('Fehler', 'errors')}, ${count('warning')} ${t('Warnungen', 'warnings')}, ${count('info')} ${t('Hinweise', 'notes')}`],
    [t('Stand', 'Status'), last ? `${t('Revision', 'Revision')} ${last.no}${last.approved ? `, ${t('freigegeben', 'approved')}` : ''}` : t('keine Revision gesichert', 'no revision saved')],
  ];
  const storeys: Table | null = b ? {
    title: t('Geschosse', 'Storeys'), numeric: [1, 2, 3, 4, 5],
    head: [t('Geschoss', 'Storey'), t('Räume', 'Rooms'), 'm²', 'kW', t('Heizkörper', 'Radiators'), t('Fußbodenzonen', 'Floor zones')],
    rows: b.storeys.map((x) => { const own = heaters.filter((h) => h.u.place?.storey === x.id && h.c.type !== 'dhw'); return [x.name, String(x.rooms.length), f(x.rooms.reduce((a, r) => a + area(r), 0), 0), f(own.reduce((a, h) => a + h.u.loadKw, 0)), String(own.filter((h) => h.c.type === 'radiator').length), String(own.filter((h) => h.c.type === 'floor').length)]; }),
  } : null;

  const remember: string[] = [];
  const risks: string[] = [];
  if (b) remember.push(t('Der Wärmebedarf je Raum ist Fläche mal eingegebener Wert in W/m². Vor der Ausführung braucht das Haus eine Heizlastberechnung nach DIN EN 12831.', 'The demand of a room is its area times the entered W/m². Before construction the house needs a heat load calculation to EN 12831.'));
  if (d.plant.dhwPriority) remember.push(t('Trinkwarmwasser hat Vorrang: Während der Speicher lädt, ruht die Heizung. Der Regler muss so eingestellt sein.', 'Hot water has priority: heating pauses while the tank is charged. The controller has to be set that way.'));
  if (b?.outdoor) remember.push(t('Leitungen zur Außeneinheit führen durch die Außenwand: Frostschutz, dichte Einführung und Kondensatablauf planen. Abstände und Schutzzone stehen in der Montageanleitung des Herstellers.', 'Pipes to the outdoor unit pass the outer wall: plan frost protection, a tight wall entry and a condensate drain. Distances and the safety zone are in the manufacturer’s installation manual.'));
  if (zones) remember.push(t('Der Sicherheitstemperaturwächter schaltet die Pumpe der Fußbodenheizung ab. Er muss unabhängig vom Regler verdrahtet sein.', 'The safety temperature limiter switches off the floor heating pump. It has to be wired independently of the controller.'));
  if (rads || zones) remember.push(t('Nach der Montage den hydraulischen Abgleich mit den Werten der Tabelle „Abgleich“ einstellen und protokollieren.', 'After installation set the hydraulic balancing with the values of the table “Balancing” and keep a record.'));
  remember.push(t('Vor dem Export eine Revision sichern. Sie bleibt unverändert, auch wenn sich Kataloge ändern.', 'Save a revision before you export. It stays unchanged even if catalogues change.'));

  const missing = [...hyd.comps.values()].filter((c) => c.dp.value === null).length;
  const place = [...geo.bodies].filter((x) => !x.detail && x.basis === 'placeholder').length;
  if (missing) risks.push(t(`${missing} Druckverluste fehlen. Die Förderhöhe der betroffenen Pumpen ist nur ein Mindestwert.`, `${missing} pressure losses are missing. The head of the pumps concerned is only a minimum.`));
  if (place) risks.push(t(`${place} Bauteile haben Platzhaltermaße (${known} haben ein Produkt). Eine bestandene Kollisionsprüfung gilt nur für die gezeigten Maße.`, `${place} components have placeholder sizes (${known} have a product). A clean clash test holds only for the sizes shown.`));
  if (b?.items.length) risks.push(t('Waschmaschine, Trockner und andere Geräte haben eingegebene Maße, keine Herstellerdaten. Strom, Wasser und Abwasser sind nicht geplant.', 'Washing machine, dryer and other appliances have entered sizes, no manufacturer data. Power, water and drainage are not planned.'));
  if (b?.controls) risks.push(t('Kabel sind ein Vorschlag. Querschnitt, Absicherung und Anschlussplan legt die Elektroplanung nach den Unterlagen des Reglers fest.', 'Cables are a proposal. The electrical design sets cross-section, fuses and terminals from the documents of the controller.'));
  const rated = radiatorOutputs(d);
  if (rated.size) remember.push(t(`Die Leistung von ${rated.size} Heizkörpern ist aus den Herstellerdaten auf die gewählten Temperaturen umgerechnet (Bad 24 °C, Flur und Nebenräume 15 °C, sonst 20 °C).`, `The output of ${rated.size} radiators is converted from the manufacturer’s data to the chosen temperatures (bathrooms 24 °C, halls and side rooms 15 °C, otherwise 20 °C).`));
  if (rads > rated.size) risks.push(t('Die Leistung eines Heizkörpers bei der gewählten Temperatur ist nicht nachgerechnet. Datenblatt prüfen, besonders unter 50 °C Vorlauf.', 'The output of a radiator at the chosen temperature is not verified. Check the data sheet, above all below 50 °C supply.'));
  if (b?.roof) risks.push(t('Das Dachtragwerk ist ein geometrisches Modell aus eingegebenen Maßen. Statik, Schnee- und Windlasten, Brandabstände und die Befestigung der Solaranlage sind nicht geprüft.', 'The roof structure is a geometric model of entered sizes. Structural design, snow and wind loads, fire distances and the fixing of the solar panels are not verified.'));
  if (b) risks.push(t('Wände und Decken sind vereinfacht. Tragwerk, Unterzüge und Treppen vor den Kernbohrungen mit den Bauplänen vergleichen.', 'Walls and slabs are simplified. Compare structure, beams and stairs with the building drawings before drilling.'));
  if (b?.services?.runs.length) {
    remember.push(t('Jedes Gewerk hat eigene Traversen. Wird eine Leitung verschoben, die Kollisionsprüfung und die Liste der Abhängungen neu ansehen.', 'Each trade has its own trapezes. When a run is moved, look at the clash test and the list of hangers again.'));
    risks.push(t('Abstände der Abhängungen, Sprinklerflächen und Luftgeschwindigkeiten sind Startwerte des Programms. Löschanlage, Statik der Abhängung und Luftmengen bemisst die Fachplanung.', 'Hanger distances, sprinkler areas and air speeds are starting values of the program. Specialists size the sprinkler system, the structure of the hangers and the air flows.'));
    if (s.services.seals.length) risks.push(t(`${s.services.seals.length} Durchführungen brauchen eine Abschottung oder ein Futterrohr nach dem Brandschutzkonzept.`, `${s.services.seals.length} passages need a fire seal or a sleeve after the fire protection concept.`));
  }
  if (s.issues.some((x) => x.code === 'highRise')) risks.push(t('Das Gebäude ist nach Musterbauordnung ein Hochhaus. Es braucht ein Brandschutzkonzept mit Sicherheitstreppenraum, Feuerwehraufzug und Druckbelüftung nach Landesrecht.', 'Under the German model building code the building is a high-rise. It needs a fire protection concept that covers safety stairs, firefighter lift and pressurisation as the state law requires.'));
  for (const i of s.issues.filter((x) => x.severity === 'error').slice(0, 5)) risks.unshift(`${t('Offener Fehler', 'Open error')}: ${issueText(s, i, lang).title}`);

  const next = [
    ...(count('error') ? [t('Offene Fehler unter „Prüfung“ beheben.', 'Solve the open errors under “Checks”.')] : []),
    ...(missing ? [t('Fehlende Druckverluste aus Datenblättern eintragen.', 'Enter the missing pressure losses from data sheets.')] : []),
    ...(place ? [t('Platzhalter durch Produkte aus der Datenbank ersetzen und die Kollisionsprüfung wiederholen.', 'Replace placeholders with products of the database and repeat the clash test.')] : []),
    t('Entwurf fachlich prüfen lassen. Dieses Programm ersetzt keine Planungsprüfung.', 'Have the design reviewed. This program does not replace an engineering review.'),
  ];
  return { facts, storeys, remember, risks, next };
}
