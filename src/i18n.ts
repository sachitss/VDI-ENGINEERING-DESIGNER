import { OPENINGS } from './core/openings';
import { FUNCTIONS } from './core/electric';
import { FIXTURES } from './core/fixtures';
import type { FixtureKind } from './core/model';
import type { StairProblem } from './core/stairs';
import { roofOf, type RoofSolid } from './core/roof';
import type { Issue } from './core/checks';
import type { DeviceKind, Signal } from './core/controls';
import type { Solution } from './core/engine';
import { fullName, type ConsumerType, type Kind, type Quality, type RoofType } from './core/model';

export type Lang = 'de' | 'en';
type Pair = readonly [de: string, en: string];

export const KIND: Record<Kind | 'pipe' | 'elbow' | 'reducer' | 'insulation', Pair> = {
  generator: ['Wärmeerzeuger', 'Heat generator'], separator: ['Hydraulische Weiche / Speicher', 'Hydraulic separator / buffer'],
  headerS: ['Verteiler (Vorlauf)', 'Supply header'], headerR: ['Sammler (Rücklauf)', 'Return header'],
  shutoff: ['Absperrarmatur', 'Shut-off valve'], strainer: ['Schmutzfänger', 'Strainer'], check: ['Rückschlagventil', 'Check valve'],
  mix3: ['Dreiwege-Mischventil', '3-way mixing valve'], pump: ['Umwälzpumpe', 'Circulating pump'], sensor: ['Temperaturfühler', 'Temperature sensor'],
  balancing: ['Strangregulierventil', 'Balancing valve'], flowmeter: ['Durchflussmesser', 'Flow meter'], tee: ['T-Stück', 'Tee'],
  bypassTee: ['Beimischanschluss', 'Bypass tee'], consumer: ['Verbraucher', 'Consumer'], safety: ['Sicherheitsventil', 'Safety valve'],
  expansion: ['Ausdehnungsgefäß', 'Expansion vessel'], pipe: ['Rohr', 'Pipe'], elbow: ['Bogen', 'Elbow'], reducer: ['Reduzierung', 'Reducer'],
  insulation: ['Dämmung', 'Insulation'],
  indoor: ['Inneneinheit', 'Indoor unit'], zoneValve: ['Thermostat- oder Zonenventil', 'Thermostatic or zone valve'], limiter: ['Sicherheitstemperaturwächter', 'Safety temperature limiter'],
  relief: ['Überströmventil (Differenzdruck)', 'Differential pressure relief valve'],
  airSep: ['Luft- und Schlammabscheider', 'Air and dirt separator'], vent: ['Entlüfter', 'Air vent'], drain: ['Füll- und Entleerungshahn', 'Fill and drain valve'], gauge: ['Manometer / Drucksensor', 'Pressure gauge / sensor'],
};
export const CONSUMER: Record<ConsumerType, Pair> = {
  radiator: ['Heizkörper', 'Radiators'], floor: ['Fußbodenheizung', 'Floor heating'], ahu: ['Lüftungsgerät', 'Air handling unit'],
  fancoil: ['Gebläsekonvektor', 'Fan coil'], dhw: ['Trinkwassererwärmung', 'Domestic hot water'],
};
export const DEVICE: Record<DeviceKind, Pair> = {
  controller: ['Anlagenregler', 'System controller'], zoneController: ['Einzelraumregler am Verteiler', 'Zone controller at the manifold'], roomThermostat: ['Raumthermostat', 'Room thermostat'],
  actuator: ['Thermischer Stellantrieb', 'Thermal actuator'], head: ['Thermostatkopf', 'Thermostatic head'], motor: ['Mischerstellmotor', 'Mixing valve actuator'], pumpControl: ['Pumpenansteuerung', 'Pump control'],
  outdoorSensor: ['Außentemperaturfühler', 'Outdoor temperature sensor'], pipeSensor: ['Rohrtemperaturfühler', 'Pipe temperature sensor'], tankSensor: ['Speicherfühler', 'Tank temperature sensor'],
  pressureSensor: ['Anlagendruck', 'System pressure sensor'], limiter: ['Sicherheitstemperaturwächter', 'Safety temperature limiter'], dhwSafety: ['Sicherheitsgruppe Trinkwasser', 'Drinking water safety group'],
  dhwMixer: ['Thermostatischer Trinkwassermischer', 'Thermostatic mixing valve, hot water'], heatMeter: ['Wärmezähler', 'Heat meter'],
};
export const SIGNAL: Record<Signal, Pair> = { AI: ['Messwert (AI)', 'Measured value (AI)'], AO: ['Stellsignal (AO)', 'Control signal (AO)'], DI: ['Meldung (DI)', 'Contact (DI)'], DO: ['Schalten (DO)', 'Switching (DO)'], BUS: ['Bus', 'Bus'], POWER: ['Netz', 'Mains'], none: ['ohne Hilfsenergie', 'no auxiliary energy'] };
export const QUALITY: Record<Quality, Pair> = {
  input: ['Eingabe', 'Input'], catalogue: ['Katalogwert', 'Catalogue'], calculated: ['Berechnet', 'Calculated'],
  estimate: ['Schätzung', 'Estimate'], missing: ['Fehlt', 'Missing'],
};

/** Members of a roof, what is built into it and what lies on it. */
export const ROOF_PART: Record<RoofSolid['kind'], Pair> = {
  rafter: ['Sparren', 'Rafter'], hip: ['Gratsparren', 'Hip rafter'], ridge: ['Firstpfette', 'Ridge purlin'], purlin: ['Mittelpfette', 'Purlin'], plate: ['Fußpfette', 'Wall plate'], collar: ['Kehlbalken', 'Collar beam'], post: ['Stiel', 'Post'], trimmer: ['Wechsel', 'Trimmer'],
  cover: ['Dachdeckung', 'Roof covering'], lining: ['Innenbekleidung', 'Roof lining'], parapet: ['Attika', 'Parapet'], window: ['Dachfenster', 'Roof window'], chimney: ['Schornstein', 'Chimney'], vent: ['Dunstrohr', 'Vent pipe'], shaft: ['Schachtkopf', 'Shaft head'], pv: ['Photovoltaikmodul', 'Photovoltaic module'], thermal: ['Sonnenkollektor', 'Solar thermal collector'],
};
export const ROOF_TYPE: Record<RoofType, Pair> = { flat: ['Flachdach', 'Flat roof'], mono: ['Pultdach', 'Mono-pitch roof'], gable: ['Satteldach', 'Gable roof'], hip: ['Walmdach', 'Hip roof'], halfhip: ['Krüppelwalmdach', 'Half-hip roof'], tent: ['Zeltdach', 'Tent roof'], mansard: ['Mansarddach', 'Mansard roof'] };
const WIND: Pair[] = [['Nord', 'north'], ['Nordost', 'north-east'], ['Ost', 'east'], ['Südost', 'south-east'], ['Süd', 'south'], ['Südwest', 'south-west'], ['West', 'west'], ['Nordwest', 'north-west']];
export const windOf = (azimuth: number, lang: Lang): string => WIND[Math.round(azimuth / 45) % 8]![lang === 'de' ? 0 : 1];

/** Finding on a stair and what helps. */
export function stairFault(p: { code: StairProblem; have: number; need: number }, lang: Lang): [title: string, fix: string] {
  const t = (de: string, en: string) => (lang === 'de' ? de : en);
  const [h, q] = [fmt(lang, p.have * 1000, 0), fmt(lang, p.need * 1000, 0)];
  const off = (de: string, en: string) => { const over = p.have > p.need; return t(`${de} ${h} mm, ${over ? 'höchstens' : 'mindestens'} ${q} mm`, `${en} ${h} mm, ${over ? 'at most' : 'at least'} ${q} mm`); };
  switch (p.code) {
    case 'rise': return [off('Steigung', 'Rise'), t('Anzahl der Steigungen ändern.', 'Change the number of risers.')];
    case 'going': return [off('Auftritt', 'Going'), t('Auftritt ändern.', 'Change the going.')];
    case 'width': return [off('Laufbreite', 'Width'), t('Treppe verbreitern.', 'Make the stair wider.')];
    case 'pace': return [off('Schrittmaß', 'Step rule'), t('Auftritt oder Zahl der Steigungen ändern. Faustregel für bequemes Gehen.', 'Change the going or the number of risers. Rule of thumb for comfortable walking.')];
    case 'flight': return [t(`${p.have} Steigungen in einem Lauf, üblich höchstens ${p.need}`, `${p.have} risers in one flight, usually at most ${p.need}`), t('Zwischenpodest vorsehen.', 'Plan a landing.')];
    case 'head': return [off('Durchgangshöhe', 'Headroom'), t('Größere Durchgangshöhe eintragen; die Deckenöffnung wächst mit.', 'Enter a larger headroom; the slab opening grows with it.')];
    case 'outside': return [t(`Treppe ragt ${h} mm aus dem Haus`, `Stair reaches ${h} mm out of the house`), t('Verschieben, drehen oder eine andere Treppenart wählen.', 'Move it, turn it or choose another type.')];
    case 'wall': return [t(`Treppe liegt ${h} mm in einer Wand`, `Stair lies ${h} mm inside a wall`), t('Verschieben, drehen oder den Raum vergrößern.', 'Move it, turn it or make the room larger.')];
    case 'hole': return [t(`Deckenöffnung schneidet ${h} mm eine Wand darüber`, `Slab opening cuts ${h} mm into a wall above`), t('Räume im oberen Geschoss auf die Öffnung abstimmen.', 'Match the rooms of the upper storey to the opening.')];
    case 'top': return [t(`Nur ${h} mm unter dem Dach, nötig ${q} mm`, `Only ${h} mm below the roof, needed ${q} mm`), t('Treppe zur Mitte des Hauses rücken oder das Dach dort anheben.', 'Move the stair to the middle of the house or raise the roof there.')];
  }
}

/** Display name of a component, pipe or structure ID. */
export function nameOf(s: Solution, id: string, lang: Lang): string {
  const L = (p: Pair) => p[lang === 'de' ? 0 : 1];
  if (id === 'solar') return lang === 'de' ? 'Solarplanung' : 'Solar planning';
  if (id === 'services') return lang === 'de' ? 'Trassen und Lüftung' : 'Services';
  if (id === 'roofplant') return lang === 'de' ? 'Technik auf dem Dach' : 'Equipment on the roof';
  if (id === 'hvac') return lang === 'de' ? 'Lüftung und Klima' : 'HVAC and AC';
  if (id === 'trays') return lang === 'de' ? 'Kabeltrassen' : 'Cable trays';
  if (id === 'firesafe') return lang === 'de' ? 'Brandschutz' : 'Fire safety';
  if (id === 'electric') return lang === 'de' ? 'Elektroplanung' : 'Electrical planning';
  if (id === 'solar:loop') return lang === 'de' ? 'Solarkreis' : 'Solar circuit';
  if (id === 'stairs') return lang === 'de' ? 'Treppenplanung' : 'Stair manager';
  const extra = s.extras.find((x) => x.id === id && x.trade !== 'opening' && x.tag !== 'label');
  if (extra) return L(extra.name);
  if (id === 'roof') return lang === 'de' ? 'Dach' : 'Roof';
  if (id.startsWith('roof:')) {
    const [, kind, no] = id.split(':') as [string, RoofSolid['kind'] | 'edge', string];
    const slope = roofOf(s.design)?.slopes[Number(no) - 1];
    const name = kind === 'edge' ? (lang === 'de' ? 'Rand der Dachfläche' : 'Edge of the slope') : L(ROOF_PART[kind]);
    return slope && (kind === 'edge' || kind === 'cover' || kind === 'lining') ? `${name} ${windOf(slope.azimuth, lang)}` : `${name} ${no}`;
  }
  const onTop = s.design.building?.roof && [...s.design.building.roof.fittings, ...s.design.building.roof.solar].find((x) => x.id === id);
  if (onTop) return onTop.name;
  if (id.startsWith('beam:')) return lang === 'de' ? 'Unterzug' : 'Beam';
  const circuit = (cid: string | null) => (cid === null ? (lang === 'de' ? 'Erzeugerkreis' : 'Generator circuit') : s.design.circuits.find((c) => c.id === cid)?.name ?? '');
  if (id.startsWith('circuit:')) return circuit(id.slice(8));
  const b = s.design.building;
  if (id.startsWith('opening:')) { const o = s.design.room.openings?.find((x) => x.id === id.slice(8)); return o?.kind === 'window' ? (lang === 'de' ? 'Fenster' : 'Window') : (lang === 'de' ? 'Tür' : 'Door'); }
  if (id === 'shaft') return lang === 'de' ? 'Steigeschacht' : 'Riser shaft';
  if (id.startsWith('manifold:')) return `${lang === 'de' ? 'Heizkreisverteiler' : 'Manifold'}, ${circuit(id.slice(9))}`;
  if (id.startsWith('device:')) { const v = s.devices.find((x) => x.id === id); if (v) return `${v.tag} ${L(DEVICE[v.kind])}`; }
  const inside = b && (b.items.find((x) => x.id === id) ?? b.storeys.flatMap((x) => x.rooms).find((x) => x.id === id) ?? b.storeys.find((x) => x.id === id));
  if (inside) return inside.name;
  const open = b?.storeys.flatMap((x) => x.openings).find((x) => x.id === id);
  if (open) {
    const st = b!.storeys.find((x) => x.openings.includes(open))!;
    // The room next to it tells which one is meant.
    const beside = st.rooms.find((r) => open.x > r.x - 0.1 && open.x < r.x + r.l + 0.1 && open.y > r.y - 0.1 && open.y < r.y + r.w + 0.1);
    return `${open.type ? L(OPENINGS[open.type].name) : open.kind === 'door' ? (lang === 'de' ? 'Tür' : 'Door') : (lang === 'de' ? 'Fenster' : 'Window')}, ${beside?.name ?? st.name}`;
  }
  const p = s.net.pipes.get(id);
  if (p) {
    const role = p.role === 'bypass' ? (lang === 'de' ? 'Beimischleitung' : 'Bypass') : p.side === 's' ? (lang === 'de' ? 'Vorlauf' : 'Supply') : (lang === 'de' ? 'Rücklauf' : 'Return');
    return `${circuit(p.circuit)}, ${role} DN ${s.sizes.pipes.get(id)!.size.dn}`;
  }
  const free = s.design.free?.find((x) => x.id === id);
  if (free) return fullName(free.product);
  const c = s.net.components.get(id);
  if (!c) return id;
  const own = s.design.overrides[id]?.label;
  if (own) return own;
  if (c.kind === 'separator') return s.design.plant.decoupling === 'buffer' ? (lang === 'de' ? 'Pufferspeicher' : 'Buffer tank') : (lang === 'de' ? 'Hydraulische Weiche' : 'Hydraulic separator');
  if (c.kind === 'zoneValve') { const type = s.design.circuits.find((x) => x.id === c.circuit)?.type; const own = s.net.components.get(`${c.circuit}.${c.consumer}`)?.label ?? ''; return `${type === 'floor' ? (lang === 'de' ? 'Zonenventil' : 'Zone valve') : (lang === 'de' ? 'Thermostatventil' : 'Thermostatic valve')}, ${own}`; }
  if (c.kind === 'consumer' && b) { const u = s.design.circuits.find((x) => x.id === c.circuit); if (u?.consumers.some((x) => x.id === c.consumer && x.place)) return `${u.type === 'radiator' ? (lang === 'de' ? 'Heizkörper' : 'Radiator') : u.type === 'floor' ? (lang === 'de' ? 'Fußbodenheizung' : 'Floor heating') : ''} ${c.label}`.trim(); }
  if (c.label) return c.label;
  return `${L(KIND[c.kind])}${c.kind.startsWith('header') ? '' : `, ${circuit(c.circuit)}`}`;
}

type Msg = (a: Record<string, string | number>) => { title: Pair; fix: Pair };
const n = (x: string | number | undefined) => String(x ?? '');
/** Clear spaces: VDI 3805 records 970.11 to 970.14 and the distances entered in the project. */
export const SPACE: Record<'product' | 'service' | 'delivery' | 'assembly' | 'maintenance' | 'own' | 'door' | 'window' | 'stair', Pair> = {
  product: ['Produktraum', 'product space'], service: ['Bedienraum', 'service space'], delivery: ['Einbringraum', 'delivery space'], assembly: ['Montageraum', 'mounting space'], maintenance: ['Wartungsraum', 'maintenance space'], own: ['eigenen Freiraum', 'own clear space'], door: ['freien Bereich', 'free area'], window: ['freien Bereich', 'free area'], stair: ['Kopfraum', 'headroom'],
};

export const ISSUES: Record<string, Msg> = {
  generatorTooSmall: (a) => ({ title: [`Erzeugerleistung ${n(a.have)} kW ist kleiner als der Bedarf ${n(a.need)} kW`, `Generator output ${n(a.have)} kW is below the demand of ${n(a.need)} kW`], fix: ['Größeren Erzeuger oder zweiten Erzeuger wählen oder Lasten prüfen.', 'Choose a larger or second generator, or check the loads.'] }),
  secondaryAbovePrimary: (a) => ({ title: [`Verbraucherstrom ${n(a.sec)} kg/h übersteigt Erzeugerstrom ${n(a.prim)} kg/h; Verteilervorlauf sinkt auf ${n(a.t)} °C`, `Consumer flow ${n(a.sec)} kg/h exceeds generator flow ${n(a.prim)} kg/h; header supply drops to ${n(a.t)} °C`], fix: ['Erzeugerspreizung verkleinern oder Spreizung der Heizkreise vergrößern.', 'Reduce the generator spread or increase the spread of the circuits.'] }),
  noSafetyValve: () => ({ title: ['Sicherheitsventil am Erzeuger fehlt', 'No safety valve at the generator'], fix: ['Sicherheitsventil im Erzeugervorlauf einsetzen.', 'Insert a safety valve in the generator supply.'] }),
  noExpansion: () => ({ title: ['Ausdehnungsgefäß fehlt', 'No expansion vessel'], fix: ['Ausdehnungsgefäß im Erzeugerrücklauf einsetzen.', 'Insert an expansion vessel in the generator return.'] }),
  noPrimaryPump: () => ({ title: ['Erzeugerkreis hat keine Pumpe', 'Generator circuit has no pump'], fix: ['Pumpe einsetzen oder im Gerät integrierte Pumpe dokumentieren.', 'Insert a pump, or document a pump built into the unit.'] }),
  badTemps: (a) => ({ title: [`${n(a.name)}: Vorlauf muss über dem Rücklauf liegen`, `${n(a.name)}: supply must be above return`], fix: ['Temperaturen korrigieren.', 'Correct the temperatures.'] }),
  supplyNotReached: (a) => ({ title: [`${n(a.name)}: benötigt ${n(a.need)} °C, Verteiler liefert ${n(a.have)} °C`, `${n(a.name)}: needs ${n(a.need)} °C, header delivers ${n(a.have)} °C`], fix: ['Erzeugervorlauf anheben oder Heizfläche für tiefere Temperatur auslegen.', 'Raise the generator supply or size the emitters for a lower temperature.'] }),
  unmixedTooHot: (a) => ({ title: [`${n(a.name)}: ungemischt mit ${n(a.have)} °C statt ${n(a.need)} °C`, `${n(a.name)}: unmixed at ${n(a.have)} °C instead of ${n(a.need)} °C`], fix: ['Mischventil und Beimischanschluss einsetzen oder Auslegungstemperatur anpassen.', 'Insert a mixing valve and bypass tee, or adjust the design temperature.'] }),
  floorHot: (a) => ({ title: [`${n(a.name)}: ${n(a.t)} °C ist für Fußbodenheizung zu hoch`, `${n(a.name)}: ${n(a.t)} °C is too high for floor heating`], fix: ['Vorlauftemperatur senken und Estrichgrenze prüfen.', 'Lower the supply temperature and check the screed limit.'] }),
  noPump: (a) => ({ title: [`${n(a.name)}: keine Pumpe im Heizkreis`, `${n(a.name)}: no pump in the circuit`], fix: ['Pumpe einsetzen; der Verteiler ist hydraulisch entkoppelt.', 'Insert a pump; the header is hydraulically decoupled.'] }),
  noCheck: (a) => ({ title: [`${n(a.name)}: kein Rückschlagventil`, `${n(a.name)}: no check valve`], fix: ['Rückschlagventil gegen Fehlzirkulation einsetzen.', 'Insert a check valve against unwanted circulation.'] }),
  noBypass: (a) => ({ title: [`${n(a.name)}: Mischventil ohne Beimischanschluss`, `${n(a.name)}: mixing valve without bypass tee`], fix: ['Beimischanschluss in den Rücklauf setzen.', 'Insert a bypass tee in the return.'] }),
  bypassWithoutValve: (a) => ({ title: [`${n(a.name)}: Beimischanschluss ohne Mischventil`, `${n(a.name)}: bypass tee without mixing valve`], fix: ['Mischventil einsetzen oder Anschluss entfernen.', 'Insert a mixing valve or remove the tee.'] }),
  pumpBeforeValve: (a) => ({ title: [`${n(a.name)}: Pumpe sitzt vor dem Mischventil`, `${n(a.name)}: pump sits upstream of the mixing valve`], fix: ['Pumpe hinter das Mischventil verschieben, sonst wird nicht beigemischt.', 'Move the pump downstream of the valve, otherwise nothing is mixed in.'] }),
  noStrainer: (a) => ({ title: [`${n(a.name)}: kein Schmutzfänger`, `${n(a.name)}: no strainer`], fix: ['Schmutzfänger im Rücklauf vorsehen.', 'Consider a strainer in the return.'] }),
  noShutoff: (a) => ({ title: [`${n(a.name)}: am Verteiler nicht absperrbar`, `${n(a.name)}: cannot be isolated at the header`], fix: ['Absperrarmatur direkt an Verteiler und Sammler setzen.', 'Place shut-off valves next to both headers.'] }),
  unbalanced: (a) => ({ title: [`${n(a.name)}: ${n(a.dp)} kPa Überschuss ohne Abgleich`, `${n(a.name)}: ${n(a.dp)} kPa excess without balancing`], fix: ['Strangregulierventil aktivieren oder am Thermostatventil eine Voreinstellung wählen.', 'Enable the balancing valve, or choose a presetting at the thermostatic valve.'] }),
  lowAuthority: (a) => ({ title: [`Ventilautorität ${n(a.a)} liegt unter ${n(a.min)}`, `Valve authority ${n(a.a)} is below ${n(a.min)}`], fix: ['Kleineren kvs-Wert wählen.', 'Choose a smaller kvs value.'] }),
  curveMax: (a) => ({ title: [`${n(a.name)}: Begrenzung ${n(a.have)} °C liegt unter dem Bedarf von ${n(a.need)} °C`, `${n(a.name)}: limit of ${n(a.have)} °C is below the ${n(a.need)} °C needed`], fix: ['Maximale Vorlauftemperatur der Heizkurve anheben oder Heizflächen vergrößern.', 'Raise the maximum supply temperature of the heating curve or enlarge the emitters.'] }),
  curveLow: (a) => ({ title: [`${n(a.name)}: Heizkurve gibt bei ${n(a.t)} °C nur ${n(a.have)} °C statt ${n(a.need)} °C`, `${n(a.name)}: heating curve gives only ${n(a.have)} °C instead of ${n(a.need)} °C at ${n(a.t)} °C`], fix: ['Steigung erhöhen oder Niveau anheben.', 'Raise the slope or the level.'] }),
  curveHigh: (a) => ({ title: [`${n(a.name)}: Heizkurve liegt mit ${n(a.have)} °C über dem Bedarf von ${n(a.need)} °C`, `${n(a.name)}: heating curve at ${n(a.have)} °C is above the ${n(a.need)} °C needed`], fix: ['Steigung oder Niveau senken; das spart Energie.', 'Lower the slope or the level; this saves energy.'] }),
  reliefEarly: (a) => ({ title: [`Überströmventil öffnet bei ${n(a.open)} kPa, die Pumpe hält ${n(a.dp)} kPa`, `Relief valve opens at ${n(a.open)} kPa, the pump keeps ${n(a.dp)} kPa`], fix: ['Öffnungsdruck über die Förderhöhe im Auslegungspunkt stellen, sonst fließt immer Wasser vorbei.', 'Set the opening pressure above the design head, otherwise water always bypasses.'] }),
  reliefNever: (a) => ({ title: [`Überströmventil öffnet nie: ${n(a.open)} kPa eingestellt, Pumpe höchstens ${n(a.dp)} kPa`, `Relief valve never opens: set to ${n(a.open)} kPa, pump reaches ${n(a.dp)} kPa`], fix: ['Mit druckgeregelter Pumpe ist es meist entbehrlich. Sonst Öffnungsdruck senken oder Pumpenregelung prüfen.', 'It is usually not needed with a pressure-controlled pump. Otherwise lower the setting or check the pump control.'] }),
  reliefRange: (a) => ({ title: [`Öffnungsdruck ${n(a.open)} kPa liegt außerhalb ${n(a.from)} bis ${n(a.to)} kPa`, `Opening pressure ${n(a.open)} kPa is outside ${n(a.from)} to ${n(a.to)} kPa`], fix: ['Einstellung ändern oder ein Produkt mit passendem Bereich wählen.', 'Change the setting or choose a product with a suitable range.'] }),
  reliefNoKvs: () => ({ title: ['Überströmventil ohne kvs-Wert', 'Relief valve without a kvs value'], fix: ['Produkt zuordnen oder kvs eintragen. Bis dahin ist der Bypassstrom unbekannt.', 'Assign a product or enter kvs. Until then the bypass flow is unknown.'] }),
  reliefNoPump: () => ({ title: ['Überströmventil in einem Kreis ohne Pumpe', 'Relief valve in a circuit without a pump'], fix: ['Ventil in den Kreis mit der Pumpe setzen.', 'Place the valve in the circuit with the pump.'] }),
  settingLow: (a) => ({ title: [`Voreinstellung ${n(a.set)} lässt nur ${n(a.share)} % des Durchflusses zu`, `Setting ${n(a.set)} lets only ${n(a.share)} % of the flow through`], fix: a.better ? [`Einstellung ${n(a.better)} wählen.`, `Choose setting ${n(a.better)}.`] : ['Größeres Ventil wählen.', 'Choose a larger valve.'] }),
  settingFlow: (a) => ({ title: [`Voreinstellung ${n(a.set)} gibt ${n(a.share)} % des Durchflusses`, `Setting ${n(a.set)} gives ${n(a.share)} % of the flow`], fix: a.better ? [`Einstellung ${n(a.better)} wählen.`, `Choose setting ${n(a.better)}.`] : ['Kleineres Ventil wählen.', 'Choose a smaller valve.'] }),
  missingGeneratorDp: () => ({ title: ['Druckverlust des Erzeugers fehlt', 'Pressure loss of the generator is missing'], fix: ['Wert aus dem Datenblatt eintragen. Bis dahin ist die Förderhöhe unvollständig.', 'Enter the data sheet value. Until then the pump head is incomplete.'] }),
  missingConsumerDp: (a) => ({ title: [`${n(a.name)}: Druckverlust fehlt`, `${n(a.name)}: pressure loss is missing`], fix: ['Wert aus dem Datenblatt eintragen. Bis dahin ist die Förderhöhe unvollständig.', 'Enter the data sheet value. Until then the pump head is incomplete.'] }),
  missingKvs: () => ({ title: ['kvs-Wert fehlt', 'kvs value is missing'], fix: ['Produkt zuordnen oder kvs eintragen.', 'Assign a product or enter kvs.'] }),
  reversed: () => ({ title: ['Bauteil ist gegen die Fließrichtung eingebaut', 'Component is installed against the flow'], fix: ['Einbaurichtung drehen.', 'Turn the component around.'] }),
  generatorJoints: () => ({ title: ['Anschlüsse des Wärmeerzeugers prüfen', 'Check the connections of the generator'], fix: ['Der Katalog nennt mehrere Ein- und Austritte ohne Medium. Vorlauf und Rücklauf in den Eigenschaften wählen.', 'The catalogue names several inlets and outlets without saying what flows. Choose supply and return in the properties.'] }),
  dnMismatch: (a) => ({ title: [`Produkt DN ${n(a.product)} an Rohr DN ${n(a.pipe)}`, `Product DN ${n(a.product)} on pipe DN ${n(a.pipe)}`], fix: ['Reduzierungen sind in der Stückliste enthalten; ihr Druckverlust ist nicht berechnet.', 'Reducers are in the bill of materials; their pressure loss is not calculated.'] }),
  balancingTooSmall: (a) => ({ title: [`Ventil zu klein: kv ${n(a.need)} nötig, kvs ${n(a.have)}`, `Valve too small: kv ${n(a.need)} needed, kvs ${n(a.have)}`], fix: ['Größere Nennweite wählen.', 'Choose a larger size.'] }),
  highLoss: (a) => ({ title: [`Hoher Druckverlust: ${n(a.dp)} kPa`, `High pressure loss: ${n(a.dp)} kPa`], fix: [`Mehr als ${n(a.max)} kPa an einem Bauteil. Größeren kvs-Wert prüfen.`, `More than ${n(a.max)} kPa across one component. Consider a larger kvs.`] }),
  productStatus: (a) => ({ title: [`Produktstatus im Kit: ${a.status}`, `Product status in the kit: ${a.status}`], fix: ['Anderes Produkt wählen oder Status in der Datenbank klären.', 'Choose another product or clarify the status in the database.'] }),
  productQa: () => ({ title: ['Produktdaten haben im Kit die Prüfung nicht bestanden', 'Product data failed the check in the kit'], fix: ['Meldungen des Produkts im VDI DMS Kit prüfen.', 'Review the messages for this product in the VDI DMS Kit.'] }),
  drinkingWater: () => ({ title: ['Produkt stammt aus Blatt 17 (Trinkwasser)', 'Product comes from part 17 (drinking water)'], fix: ['Eignung für Heizungswasser beim Hersteller prüfen.', 'Check with the manufacturer that it suits heating water.'] }),
  tempLimit: (a) => ({ title: [`Zulässig ${n(a.max)} °C, Anlage ${n(a.t)} °C`, `Rated for ${n(a.max)} °C, system runs at ${n(a.t)} °C`], fix: ['Produkt mit höherer Temperaturgrenze wählen.', 'Choose a product with a higher temperature limit.'] }),
  pumpTooWeak: (a) => ({ title: [`Pumpe erreicht ${n(a.h)} m bei ${n(a.v)} m³/h nicht`, `Pump does not reach ${n(a.h)} m at ${n(a.v)} m³/h`], fix: ['Größere Pumpe wählen oder Druckverlust senken.', 'Choose a larger pump or reduce the pressure loss.'] }),
  velocity: (a) => ({ title: [`Geschwindigkeit ${n(a.v)} m/s über ${n(a.max)} m/s`, `Velocity ${n(a.v)} m/s above ${n(a.max)} m/s`], fix: ['Nächstgrößere Nennweite wählen.', 'Choose the next larger pipe size.'] }),
  gradient: (a) => ({ title: [`Rohrreibung ${n(a.r)} Pa/m über ${n(a.max)} Pa/m`, `Friction ${n(a.r)} Pa/m above ${n(a.max)} Pa/m`], fix: ['Nächstgrößere Nennweite wählen.', 'Choose the next larger pipe size.'] }),
  clash: (a) => ({ title: [`Kollision: ${n(a.an)} und ${n(a.bn)}`, `Clash: ${n(a.an)} and ${n(a.bn)}`], fix: ['Bauteil oder Unterzug verschieben.', 'Move the component or the beam.'] }),
  clashRoof: (a) => ({ title: [`Kollision mit dem Dach: ${n(a.an)} und ${n(a.bn)}`, `Clash with the roof: ${n(a.an)} and ${n(a.bn)}`], fix: ['Bauteil verschieben oder Dach ändern. Für Dachfenster und Schornstein die Sparren auswechseln lassen.', 'Move the component or change the roof. For roof windows and chimneys have the rafters trimmed.'] }),
  solarOver: (a) => ({ title: [`${n(a.an)} ragt ${n(a.mm)} mm über den Rand der Dachfläche`, `${n(a.an)} reaches ${n(a.mm)} mm beyond the edge of the roof slope`], fix: ['Feld im Dachplan verschieben oder Reihen und Spalten verringern.', 'Move the field in the roof plan or reduce its rows and columns.'] }),
  solarEdge: (a) => ({ title: [`${n(a.an)}: ${n(a.mm)} mm zu nah am Rand der Dachfläche`, `${n(a.an)}: ${n(a.mm)} mm too close to the edge of the roof slope`], fix: ['Feld verschieben oder den Randabstand des Dachs prüfen.', 'Move the field or review the edge distance of the roof.'] }),
  roofStatics: () => ({ title: ['Das Dachtragwerk ist nicht statisch berechnet', 'The roof structure has no structural calculation'], fix: ['Querschnitte und Abstände sind eingegebene Werte. Tragfähigkeit, auch mit Solaranlage, Schnee und Wind, durch eine Tragwerksplanung nachweisen lassen.', 'Sections and spacings are entered values. Have a structural engineer verify the load capacity, also with the solar panels, snow and wind.'] }),
  openingRoof: (a) => ({ title: [`Oberkante liegt ${n(a.cm)} cm über der Dachschräge`, `The top is ${n(a.cm)} cm above the roof slope`], fix: ['Kniestock erhöhen, Öffnung in die Giebelwand setzen oder ein Dachfenster nehmen.', 'Raise the knee wall, put the opening in the gable wall or use a roof window.'] }),
  stair: (a) => { const p = { code: a.code as StairProblem, have: Number(a.have), need: Number(a.need) }; const [de, en] = [stairFault(p, 'de'), stairFault(p, 'en')]; return { title: [`${a.name}: ${de[0]}`, `${a.name}: ${en[0]}`], fix: [de[1], en[1]] }; },
  linkLost: (a) => ({ title: [`${a.name}: ein Ende fehlt`, `${a.name}: one end is missing`], fix: ['Verbindung löschen oder die Bauteile neu verbinden.', 'Delete the connection or connect the components again.'] }),
  linkAssumed: (a) => ({ title: [`${a.name}: Anschlusspunkt oder Nennweite angenommen`, `${a.name}: connection point or size assumed`], fix: ['Die Produktdaten nennen sie nicht. Anschluss und Nennweite rechts prüfen.', 'The product data do not state them. Check connection and size on the right.'] }),
  linksLoose: (a) => ({ title: [`${n(a.n)} Verbindungen sind nicht hydraulisch berechnet`, `${n(a.n)} connections are not in the hydraulic calculation`], fix: ['Volumenstrom, Druckverlust, Absperrungen und Sicherheitsteile dieser Leitungen selbst festlegen.', 'Decide flow, pressure loss, shut-off and safety parts of these pipes yourself.'] }),
  stairLost: (a) => ({ title: [`${a.name}: über diesem Geschoss ist kein Ziel`, `${a.name}: nothing lies above this storey`], fix: ['Räume im nächsten Geschoss zeichnen oder die Treppe löschen.', 'Draw rooms on the next storey or delete the stair.'] }),
  stairMissing: (a) => ({ title: [`${a.name}: keine Treppe nach oben`, `${a.name}: no stair to the next storey`], fix: ['Unter „Gebäude“, „Treppen“ ergänzen.', 'Add one under “Building”, “Stairs”.'] }),
  stairFloor: (a) => ({ title: [`${a.name}: Fußbodenheizung an der Deckenöffnung`, `${a.name}: floor heating at the slab opening`], fix: [`Die Heizkreise in „${a.room}“ sparen die Öffnung nicht aus. Belegte Fläche und Leistung dort von Hand prüfen.`, `The loops in “${a.room}” do not leave out the opening. Check the covered area and the output there by hand.`] }),
  stairStatics: () => ({ title: ['Treppen und Deckenöffnungen sind nicht statisch berechnet', 'Stairs and slab openings have no structural calculation'], fix: ['Tragfähigkeit, Randbewehrung und Auflager durch eine Tragwerksplanung nachweisen lassen.', 'Have the load capacity, edge reinforcement and supports proven by a structural engineer.'] }),
  solarLoose: () => ({ title: ['Sonnenkollektoren sind nicht an die Anlage angeschlossen', 'Solar thermal collectors are not connected to the system'], fix: ['Sie stehen in Dachplan, 3D, Stückliste und Kollisionsprüfung, aber noch nicht in Hydraulik und Wärmebilanz.', 'They are in the roof plan, 3D, bill of materials and clash test, but not yet in hydraulics or the heat balance.'] }),
  noHub: (a) => {
    const h: Record<string, [Pair, Pair]> = {
      board: [['Kein Verteiler', 'No distribution board'], ['Hauptverteiler an eine Wand setzen. Erst dann entstehen Stromkreise.', 'Place a main distribution board on a wall. Circuits need it.']],
      rack: [['Kein Netzwerkschrank', 'No network cabinet'], ['Netzwerkschrank setzen. Erst dann entstehen Datenleitungen.', 'Place a network cabinet. Data cables need it.']],
      station: [['Keine Automationsstation', 'No automation station'], ['Automationsstation setzen. Erst dann entstehen Steuerleitungen.', 'Place an automation station. Control cables need it.']],
      firePanel: [['Keine Brandmelderzentrale', 'No fire alarm panel'], ['Brandmelderzentrale setzen. Erst dann entstehen Meldeleitungen.', 'Place a fire alarm panel. Detector cables need it.']],
      alarmPanel: [['Keine Alarmzentrale', 'No alarm panel'], ['Alarmzentrale setzen. Erst dann entstehen Meldeleitungen.', 'Place an alarm panel. Alarm cables need it.']],
    };
    const [n, fix] = h[String(a.hub)]!;
    return { title: [`${n[0]} für ${a.n} Teile`, `${n[1]} for ${a.n} parts`], fix };
  },
  circuit: (a) => a.p === 'drop'
    ? { title: [`Stromkreis ${a.name}: Spannungsfall ${a.drop} %, erlaubt ${a.limit} %`, `Circuit ${a.name}: voltage drop ${a.drop} %, allowed ${a.limit} %`], fix: [`Der weiteste Punkt ist ${a.far} m entfernt. Größerer Querschnitt, kleinere Sicherung, Unterverteiler oder den Kreis teilen.`, `The farthest point is ${a.far} m away. Larger conductor, smaller fuse, a sub-board or split the circuit.`] }
    : a.p === 'load' ? { title: [`Stromkreis ${a.name}: Last größer als Sicherung ${a.a} A`, `Circuit ${a.name}: load above the ${a.a} A fuse`], fix: ['Kreis teilen oder größere Sicherung mit passendem Querschnitt wählen.', 'Split the circuit or choose a larger fuse with a matching conductor.'] }
      : { title: [`Stromkreis ${a.name}: ${a.mm2} mm² trägt ${a.iz} A, Sicherung ${a.a} A`, `Circuit ${a.name}: ${a.mm2} mm² carries ${a.iz} A, fuse ${a.a} A`], fix: ['Größeren Querschnitt oder kleinere Sicherung wählen, sonst ist die Leitung nicht geschützt.', 'Choose a larger conductor or a smaller fuse, otherwise the cable is not protected.'] },
  loadUnknown: (a) => ({ title: [`Leistung von ${a.n} Geräten fehlt`, `Power of ${a.n} devices is missing`], fix: ['Watt aus dem Datenblatt eintragen. Bis dahin rechnet der Spannungsfall mit dem vollen Sicherungsstrom.', 'Enter watts from the data sheet. Until then the voltage drop uses the full fuse current.'] }),
  linkLong: (a) => ({ title: [`Datenleitung zu ${a.name}: ${a.m} m`, `Data cable to ${a.name}: ${a.m} m`], fix: ['Fest verlegte Leitungen bleiben unter 90 m. Zweiten Netzwerkschrank setzen.', 'Fixed cables stay below 90 m. Place a second network cabinet.'] }),
  fixtureLost: (a) => ({ title: [`${a.name} steht in keinem Raum`, `${a.name} stands in no room`], fix: ['In einen Raum ziehen oder löschen.', 'Drag it into a room or delete it.'] }),
  fixtureOff: (a) => ({ title: [`${a.name} hängt an keiner Wand`, `${a.name} is not on a wall`], fix: ['Der Raum wurde geändert. Das Teil an eine Wand ziehen.', 'The room was changed. Drag the part to a wall.'] }),
  ioShort: (a) => ({ title: [`${a.name}: ${a.need} × ${a.k} nötig, ${a.has} vorhanden`, `${a.name}: ${a.need} × ${a.k} needed, ${a.has} available`], fix: ['Erweiterungsmodul oder zweite Station vorsehen.', 'Provide an extension module or a second station.'] }),
  functionParts: (a) => {
    const name = FUNCTIONS.find((x) => x.id === a.id)!.name;
    const list = String(a.kinds).split(',').map((k) => FIXTURES[k as FixtureKind].name);
    return { title: [`Funktion „${name[0]}“: Teile fehlen`, `Function “${name[1]}”: parts are missing`], fix: [`Es fehlt: ${list.map((x) => x[0]).join(', ')}.`, `Missing: ${list.map((x) => x[1]).join(', ')}.`] };
  },
  poeShort: (a) => ({ title: [`Switch speist ${a.has} W, nötig ${a.need} W`, `Switch feeds ${a.has} W, needed ${a.need} W`], fix: ['Switch mit mehr PoE-Leistung oder eigene Netzteile vorsehen.', 'Provide a switch with more PoE power or separate power supplies.'] }),
  acSmall: (a) => ({ title: [`${a.n} Räume mit zu kleinem Raumklimagerät, zum Beispiel ${a.name}: ${n(a.have)} statt ${n(a.need)} kW`, `${a.n} rooms with too small a room AC unit, for example ${a.name}: ${n(a.have)} instead of ${n(a.need)} kW`], fix: ['Größeres Gerät wählen oder ein weiteres setzen.', 'Choose a larger unit or add another one.'] }),
  acControl: (a) => ({ title: [`${a.n} Räume mit Klimagerät ohne Raumregler, zum Beispiel ${a.name}`, `${a.n} rooms with an AC unit but no room controller, for example ${a.name}`], fix: ['„Lüftung und Klima“, „Geschoss planen“ setzt fehlende Raumregler neben die Tür.', '“HVAC and AC”, “Plan storey” places missing room controllers beside the door.'] }),
  acOutside: (a) => ({ title: [`Klima-Außeneinheiten mit ${n(a.have)} kW, gebraucht werden ${n(a.need)} kW`, `AC outdoor units with ${n(a.have)} kW, needed are ${n(a.need)} kW`], fix: ['Außeneinheiten auf dem Dach planen oder einzeln neben das Haus setzen. Der Gleichzeitigkeitsfaktor steht bei den Regeln.', 'Plan outdoor units on the roof or place them one by one beside the house. The share of units running at the same time is one of the rules.'] }),
  acHeats: (a) => ({ title: [`${a.n} Räume mit zusammen ${n(a.kw)} kW Bedarf heizt das Raumklimagerät`, `The room AC heats ${a.n} rooms with a total demand of ${n(a.kw)} kW`], fix: ['Diese Wärme liefert nicht die Heizungsanlage. Heizleistung bei Auslegungstemperatur und Komfort mit den Daten des Herstellers prüfen.', 'This heat does not come from the heating plant. Check the output at the design temperature and the comfort with the data of the manufacturer.'] }),
  acLimits: () => ({ title: ['Größen der Raumklimageräte sind eine Schätzung nach Fläche und Nutzung', 'Sizes of the room AC units are an estimate by area and use'], fix: ['Eine Kühllastberechnung nach VDI 2078 und das Auslegungsprogramm des Herstellers ersetzen diese Werte. Rohrdurchmesser, Leitungslängen, Höhenunterschiede und die Kältemittelmenge je Raum gehören dazu.', 'A cooling load calculation after VDI 2078 and the selection program of the manufacturer replace these values. Pipe diameters, pipe lengths, height differences and the refrigerant quantity per room are part of it.'] }),
  trayFull: (a) => ({ title: [`${a.name}: Füllgrad etwa ${a.p} %, eingestellt sind höchstens ${a.limit} %`, `${a.name}: filled to about ${a.p} %, the limit is set to ${a.limit} %`], fix: ['Breitere oder höhere Trasse wählen. Der Vorschlag steht unter „Kabeltrassen“.', 'Choose a wider or higher tray. The proposal is under “Cable trays”.'] }),
  escapeNone: (a) => ({ title: [`${a.storey}: ${a.n} Räume ohne Rettungsweg, zum Beispiel ${a.name}`, `${a.storey}: ${a.n} rooms without an escape route, for example ${a.name}`], fix: ['Türen bis zu einem Treppenraum oder ins Freie setzen.', 'Place doors that lead to a stairwell or to the outside.'] }),
  escapeLong: (a) => ({ title: [`${a.storey}, ${a.name}: Rettungsweg ${n(a.m)} m, eingestellt sind höchstens ${n(a.limit)} m`, `${a.storey}, ${a.name}: escape route ${n(a.m)} m, the limit is set to ${n(a.limit)} m`], fix: ['Weiteren Treppenraum oder Ausgang vorsehen oder die Türen anders setzen.', 'Plan another stairwell or exit, or place the doors differently.'] }),
  escapeOne: (a) => ({ title: [`${a.storey}: nur ein baulicher Rettungsweg`, `${a.storey}: only one built escape route`], fix: ['Zweiten Treppenraum oder Ausgang vorsehen oder den zweiten Rettungsweg mit der Feuerwehr klären.', 'Plan a second stairwell or exit, or agree the second escape route with the fire brigade.'] }),
  extFar: (a) => ({ title: [`${a.storey}, ${a.name}: ${n(a.m)} m bis zum nächsten Feuerlöscher, eingestellt sind höchstens ${n(a.limit)} m`, `${a.storey}, ${a.name}: ${n(a.m)} m to the next fire extinguisher, the limit is set to ${n(a.limit)} m`], fix: ['Weiteren Feuerlöscher setzen, unter „Brandschutz“ auch automatisch.', 'Place another extinguisher, also automatically under “Fire safety”.'] }),
  extNone: (a) => ({ title: [`${a.storey}: kein Feuerlöscher erreichbar`, `${a.storey}: no fire extinguisher within reach`], fix: ['Unter „Brandschutz“ Feuerlöscher setzen lassen.', 'Have extinguishers placed under “Fire safety”.'] }),
  detectorBare: (a) => ({ title: [`${a.n} Räume ohne Brandmelder, zum Beispiel ${a.name}`, `${a.n} rooms without a fire detector, for example ${a.name}`], fix: ['Unter „Brandschutz“ ergänzen oder bewusst weglassen. Den Umfang der Überwachung legt das Brandschutzkonzept fest.', 'Add them under “Fire safety” or leave them out on purpose. The fire protection concept sets the extent of the monitoring.'] }),
  fireDoor: (a) => ({ title: [`${a.n} Türen zwischen Brandabschnitten ohne Feuerwiderstand`, `${a.n} doors between fire compartments without a fire rating`], fix: ['Feuerwiderstand an der Tür eintragen. Bei Aufzugstüren gilt die eigene Zulassung.', 'Enter the fire rating of the door. Lift doors have an approval of their own.'] }),
  fireLimits: () => ({ title: ['Brandschutz ist ein Vorentwurf, kein Brandschutzkonzept', 'The fire safety layout is a preliminary design, not a fire protection concept'], fix: ['Abschnitte, Feuerwiderstand, Rettungswege, Sprinkler und Brandmeldeanlage legt die Fachplanung mit der Behörde fest. Grenzwerte sind einstellbar: 35 m Rettungsweg und 20 m bis zum Feuerlöscher sind in Deutschland üblich, für Hochhäuser und Sonderbauten gelten eigene Regeln.', 'The specialist sets compartments, fire resistance, escape routes, sprinklers and fire alarm with the authority. The limits can be set: 35 m escape route and 20 m to an extinguisher are usual in Germany; high-rise and special buildings have rules of their own.'] }),
  smokeMissing: (a) => ({ title: [`${a.n} Schlafräume oder Flure ohne Rauchwarnmelder`, `${a.n} bedrooms or halls without a smoke alarm`], fix: ['Die Bauordnungen der Länder verlangen sie dort. „Räume ausstatten“ setzt sie.', 'German building codes require them there. “Equip rooms” places them.'] }),
  electricLimits: () => ({ title: ['Elektroplanung ist eine Vorplanung', 'The electrical planning is a preliminary design'], fix: ['Hausanschluss, Selektivität, Kurzschluss, Schleifenimpedanz, Schutzbereiche im Bad, Erdung und Überspannungsschutz weist die Elektrofachkraft nach. Leitungen sind nicht im Kollisionstest.', 'The electrician proves service connection, selectivity, short circuit, loop impedance, bathroom zones, earthing and surge protection. Cables are not in the clash test.'] }),
  carTight: (a) => ({ title: a.side ? [`${a.name}: Raum nur ${a.have} m lang, nötig ${a.need} m`, `${a.name}: room only ${a.have} m long, needed ${a.need} m`] : [`${a.name}: Platz nur ${a.have} m breit, nötig ${a.need} m`, `${a.name}: place only ${a.have} m wide, needed ${a.need} m`], fix: ['Maß nach der Muster-Garagenverordnung. Es gilt die Verordnung des Bundeslands.', 'Size after the German model garage regulation. The regulation of the state counts.'] }),
  openingHigh: (a) => ({ title: [`${a.no}: Oberkante ${a.head} m, Raum nur ${a.h} m hoch`, `${a.no}: head at ${a.head} m, room only ${a.h} m high`], fix: ['Höhe oder Brüstung verkleinern.', 'Reduce the height or the sill.'] }),
  openingOverlap: (a) => ({ title: [`${a.a} und ${a.b} liegen übereinander`, `${a.a} and ${a.b} overlap`], fix: ['Eine Öffnung verschieben, schmaler machen oder löschen.', 'Move one opening, make it narrower or delete it.'] }),
  openingInner: (a) => ({ title: [`${a.no}: Diese Art gehört in eine Außenwand`, `${a.no}: this type belongs in an outer wall`], fix: ['Andere Art wählen oder an eine Außenwand ziehen.', 'Choose another type or drag it to an outer wall.'] }),
  daylight: (a) => ({ title: [`${a.n} Aufenthaltsräume haben weniger Fensterfläche als 1/8 der Grundfläche`, `${a.n} habitable rooms have less window area than 1/8 of the floor area`], fix: [`${a.name}: ${a.have} m², nötig ${a.need} m² nach § 47 Musterbauordnung. Es gilt die Bauordnung des Bundeslands. Dachfenster zählen hier nicht mit.`, `${a.name}: ${a.have} m², needed ${a.need} m² after § 47 of the German model building code. The code of the state counts. Roof windows are not included here.`] }),
  loopGap: (a) => {
    const why: Record<string, [Pair, Pair]> = {
      tank: [['kein Speicher im Haus', 'no tank in the house'], ['Trinkwarmwasser-Speicher in einen Raum setzen und im Solarkreis wählen.', 'Place a hot water tank in a room and choose it in the solar circuit.']],
      field: [['kein Kollektorfeld auf dem Dach', 'no collector field on the roof'], ['Im Reiter „Dach und Solar“ Solarthermie setzen.', 'Place solar thermal in the tab “Roof and solar”.']],
      shaft: [['kein Schacht im Haus', 'no shaft in the house'], ['Im Reiter „Gebäude“ einen Schacht setzen.', 'Place a shaft in the tab “Building”.']],
      wall: [['kein Platz für die Solarstation', 'no place for the solar station'], ['Speicher in einen Raum mit freier Wand setzen.', 'Place the tank in a room with a free wall.']],
    };
    const w = why[String(a.gap)]!;
    return { title: [`Solarkreis ohne Leitung: ${w[0][0]}`, `Solar circuit without pipes: ${w[0][1]}`], fix: w[1] };
  },
  loopFast: (a) => ({ title: [`Solarkreis DN ${a.dn}: ${a.v} m/s und ${a.pa} Pa/m sind zu viel`, `Solar circuit DN ${a.dn}: ${a.v} m/s and ${a.pa} Pa/m are too much`], fix: ['Nennweite auf „automatisch“ stellen, größer wählen oder den Volumenstrom senken.', 'Set the nominal size to automatic, choose a larger one or lower the flow.'] }),
  loopLoss: (a) => ({ title: [`Solarkreis: ${a.n} Druckverluste fehlen`, `Solar circuit: ${a.n} pressure losses are missing`], fix: ['Werte aus den Datenblättern von Kollektor, Solarstation und Speicher eintragen. Bis dahin ist die Förderhöhe nur ein Mindestwert.', 'Enter the values from the data sheets of collector, solar station and tank. Until then the pump head is only a minimum.'] }),
  loopFields: (a) => ({ title: [`Abgleich der ${a.n} Kollektorfelder ist nicht berechnet`, `Balancing of the ${a.n} collector fields is not calculated`], fix: ['Der Strom ist nach der Fläche verteilt. Abgleichventile oder Tichelmann-Führung vorsehen.', 'The flow is shared by area. Provide balancing valves or a reverse return.'] }),
  loopLimits: () => ({ title: ['Solarkreis: Ausdehnungsgefäß, Stillstand und Ertrag sind nicht berechnet', 'Solar circuit: expansion vessel, stagnation and yield are not calculated'], fix: ['Gefäß, Sicherheitsventil und Ansprechdruck nach den Unterlagen des Kollektors auslegen. Der Speicher braucht einen eigenen Wärmetauscher für die Solaranlage.', 'Size vessel, safety valve and set pressure from the documents of the collector. The tank needs a separate coil for the solar circuit.'] }),
  solarRated: () => ({ title: ['Aperturfläche oder Leistung eines Moduls fehlt', 'Aperture area or power of a module is missing'], fix: ['Wert aus dem Datenblatt beim Solarfeld eintragen.', 'Enter the value from the data sheet at the solar field.'] }),
  envelopes: (a) => ({ title: [`Nur die Hüllmaße überschneiden sich: ${n(a.an)} und ${n(a.bn)}`, `Only the envelopes overlap: ${n(a.an)} and ${n(a.bn)}`], fix: [`Die gezeichneten Teile berühren sich nicht, Abstand ${n(a.mm)} mm.${a.open ? ` ${n(a.open)} Teile des Katalogs sind nicht gezeichnet.` : ''} Platz für Montage und Wartung prüfen.`, `The drawn parts do not touch, distance ${n(a.mm)} mm.${a.open ? ` ${n(a.open)} parts of the catalogue are not drawn.` : ''} Check the space for assembly and maintenance.`] }),
  envelopeShort: (a) => ({ title: [`Hüllmaß im Katalog passt nicht zur Zeichnung, bis ${n(a.mm)} mm Unterschied`, `Envelope in the catalogue does not match the drawing, up to ${n(a.mm)} mm difference`], fix: ['Der Hersteller gibt die Hülle an anderer Stelle an als die Teile. Die Kollisionsprüfung nutzt die gezeichneten Teile. Maße im Datenblatt prüfen.', 'The manufacturer states the envelope at another place than the parts. The clash test uses the drawn parts. Check the sizes in the data sheet.'] }),
  clearance: (a) => ({ title: [`Nur ${n(a.mm)} mm Abstand: ${n(a.an)} und ${n(a.bn)}`, `Only ${n(a.mm)} mm clearance: ${n(a.an)} and ${n(a.bn)}`], fix: ['Abstand vergrößern oder Mindestabstand prüfen.', 'Increase the distance or review the minimum clearance.'] }),
  missingUnitDp: () => ({ title: ['Druckverlust der Inneneinheit fehlt', 'Pressure loss of the indoor unit is missing'], fix: ['Wert aus dem Datenblatt unter „Eigene Werte“ eintragen.', 'Enter the data sheet value under “Own values”.'] }),
  roomOverlap: (a) => ({ title: [`Raum ${n(a.name)} überdeckt einen anderen oder ragt aus dem Gebäude`, `Room ${n(a.name)} covers another room or leaves the building`], fix: ['Lage oder Größe ändern.', 'Change its position or size.'] }),
  noPlantRoom: () => ({ title: ['Kein Technikraum gezeichnet', 'No technical room drawn'], fix: ['Einen Raum mit der Nutzung „Technik“ zeichnen. Bis dahin gibt es keine Rohrwege im Gebäude.', 'Draw a room with the use “Technical”. Until then there are no pipe routes in the building.'] }),
  noShaft: () => ({ title: ['Steigeschacht fehlt', 'Riser shaft is missing'], fix: ['Schacht im Grundriss setzen. Ohne ihn haben Rohre in andere Geschosse keinen Weg.', 'Place the shaft in the floor plan. Without it pipes to other storeys have no way.'] }),
  noManifold: (a) => ({ title: [`${n(a.name)}: Heizkreisverteiler fehlt`, `${n(a.name)}: manifold is missing`], fix: ['Verteiler im Grundriss setzen.', 'Place the manifold in the floor plan.'] }),
  noRoute: () => ({ title: ['Kein freier Rohrweg gefunden', 'No free pipe route found'], fix: ['Die Leitung kreuzt andere. Schacht, Verteiler oder Heizkörper versetzen, oder die Dämmdicke prüfen.', 'The pipe crosses others. Move the shaft, the manifold or a radiator, or review the insulation thickness.'] }),
  loopsSplit: (a) => ({ title: [`${n(a.n)} Zonen der Fußbodenheizung haben mehrere Heizkreise, zusammen ${n(a.k)}`, `${n(a.n)} floor heating zones have several loops, ${n(a.k)} in total`], fix: ['Lange Kreise wurden geteilt. Am Verteiler braucht jeder Kreis einen Abgang.', 'Long loops were split. Every loop needs an outlet at the manifold.'] }),
  roomsCold: (a) => ({ title: [`${n(a.n)} Räume mit zusammen ${n(a.kw)} kW Bedarf ohne Heizfläche`, `${n(a.n)} rooms with a total demand of ${n(a.kw)} kW without a heater`], fix: ['Heizkörper oder Fußbodenheizung setzen oder die Räume auf anderem Weg heizen, zum Beispiel mit Klimageräten oder Zuluft. Diese Wärme fehlt in der Bilanz des Wärmeerzeugers.', 'Place radiators or floor heating, or heat the rooms another way, for example with split units or supply air. This heat is missing in the balance of the heat generator.'] }),
  highRise: (a) => ({ title: [`Oberster Fußboden ${n(a.h)} m über dem Erdgeschoss: Hochhaus`, `Top floor is ${n(a.h)} m above the ground floor: high-rise`], fix: [`Nach § 2 Absatz 4 MBO gilt ein Gebäude ab ${n(a.max)} m als Hochhaus (gemessen ab Gelände). Brandschutzkonzept, Rettungswege, Feuerwehraufzug und Löschanlage mit der Behörde klären. Das Programm prüft davon nichts.`, `Under § 2 (4) of the German model building code a building above ${n(a.max)} m counts as a high-rise (measured from the ground). Settle fire protection concept, escape routes, firefighting lift and extinguishing system with the authority. The program checks none of this.`] }),
  hangerBlocked: (a) => ({ title: [`${n(a.n)} Abhängungen treffen auf ein anderes Teil`, `${n(a.n)} hangers meet another part`], fix: ['Kein freier Platz im Umkreis von 0,6 m entlang der Trasse. Leitung verschieben, Traverse verbreitern oder am Bauteil daneben befestigen.', 'No free place within 0.6 m along the run. Move the run, widen the trapeze or fix it to a part beside it.'] }),
  hangerHeavy: (a) => ({ title: [`${n(a.n)} Abhängungen über ${n(a.max)} kg je Gewindestange, höchstens ${n(a.kg)} kg`, `${n(a.n)} hangers above ${n(a.max)} kg per rod, up to ${n(a.kg)} kg`], fix: ['Abstand der Abhängungen verkleinern oder stärkere Stangen und Dübel nach Herstellerangabe wählen. Der Grenzwert steht unter „Trassen und Lüftung“, „Regeln“.', 'Reduce the hanger spacing or choose stronger rods and anchors from the manufacturer. The limit is under “Services”, “Rules”.'] }),
  hangerMixed: (a) => ({ title: [`${n(a.n)} Traversen tragen Rohre und Kabelrinnen zusammen`, `${n(a.n)} trapezes carry pipes and cable trays together`], fix: ['Rohre mit Rohren, Rinnen mit Rinnen: getrennte Traversen vorsehen und den Schalter „Rohre und Rinnen gemeinsam“ ausschalten.', 'Pipes with pipes, trays with trays: plan separate trapezes and switch off “Pipes and trays together”.'] }),
  airFast: (a) => ({ title: [`${n(a.n)} Luftleitungen schneller als ${n(a.max)} m/s, höchstens ${n(a.v)} m/s`, `${n(a.n)} air ducts faster than ${n(a.max)} m/s, up to ${n(a.v)} m/s`], fix: ['Größeren Querschnitt wählen oder den Luftstrom auf zwei Leitungen verteilen.', 'Choose a larger section or split the air flow between two ducts.'] }),
  roomsDry: (a) => ({ title: [`${n(a.n)} Räume ohne Sprinkler, zuerst ${n(a.name)}`, `${n(a.n)} rooms without sprinklers, first ${n(a.name)}`], fix: ['Technik-, Elektro- und Serverräume, Treppen und Aufzüge lässt die Automatik frei. Das Brandschutzkonzept legt fest, was dort gilt.', 'The automatic layout leaves out plant, electrical and server rooms, stairs and lifts. The fire protection concept decides what applies there.'] }),
  roomsStale: (a) => ({ title: [`${n(a.n)} Räume ohne Luftauslass, zuerst ${n(a.name)}`, `${n(a.n)} rooms without an air outlet, first ${n(a.name)}`], fix: ['Zuluftauslass oder Abluftventil setzen und anschließen.', 'Place and connect a supply outlet or an extract valve.'] }),
  sealsOpen: (a) => ({ title: [`${n(a.n)} Durchführungen durch Wände und Decken`, `${n(a.n)} passages through walls and slabs`], fix: ['Sie stehen in der Stückliste. Abschottung, Brandschutzklappen und Feuerwiderstand legt die Brandschutzplanung fest.', 'They are in the bill of materials. The fire protection design sets seals, fire dampers and fire resistance.'] }),
  serviceLimits: () => ({ title: ['Lüftung, Sprinkler, Wasser und Trassen sind eine Vorplanung', 'Air, sprinklers, water and trays are a preliminary design'], fix: ['Abstände, Luftmengen und Nennweiten sind eigene Startwerte des Programms, keine Normwerte. Druckverlust, Schall, Sprinklerhydraulik und Statik der Abhängungen weist die Fachplanung nach.', 'Spacing, air flows and sizes are own starting values of the program, not values of a standard. Specialists prove pressure loss, noise, sprinkler hydraulics and the strength of the hangers.'] }),
  roomCold: (a) => ({ title: [`${n(a.name)}: ${n(a.kw)} kW Bedarf ohne Heizfläche`, `${n(a.name)}: demand of ${n(a.kw)} kW without a heater`], fix: ['Heizkörper oder Fußbodenheizung setzen.', 'Place a radiator or floor heating.'] }),
  floorDense: (a) => ({ title: [`${n(a.name)}: ${n(a.q)} W/m² sind für Fußbodenheizung zu viel`, `${n(a.name)}: ${n(a.q)} W/m² is too much for floor heating`], fix: [`Mehr als ${n(a.max)} W/m² machen den Boden zu warm. Zusätzlichen Heizkörper vorsehen.`, `More than ${n(a.max)} W/m² makes the floor too warm. Add a radiator.`] }),
  loopSplit: (a) => ({ title: [`${n(a.name)}: ${n(a.m)} m Heizrohr, auf ${n(a.k)} Kreise geteilt`, `${n(a.name)}: ${n(a.m)} m of heating pipe, split into ${n(a.k)} loops`], fix: ['Am Verteiler entsprechend viele Anschlüsse vorsehen.', 'Provide as many connections at the manifold.'] }),
  heaterAtDoor: (a) => ({ title: [`${n(a.name)}: steht vor einer Tür`, `${n(a.name)}: stands in front of a door`], fix: ['Heizkörper versetzen.', 'Move the radiator.'] }),
  heatersClash: (a) => ({ title: [`${n(a.name)}: ragt über die Wand hinaus`, `${n(a.name)}: longer than its wall`], fix: ['Kürzere Baulänge wählen.', 'Choose a shorter radiator.'] }),
  radiatorWeak: (a) => ({ title: [`${n(a.name)}: ${n(a.q)} W statt ${n(a.need)} W`, `${n(a.name)}: ${n(a.q)} W instead of ${n(a.need)} W`], fix: [`Leistung aus den Herstellerdaten bei ${n(a.s)}/${n(a.r)} °C. Längeren, höheren oder tieferen Heizkörper wählen oder die Vorlauftemperatur erhöhen.`, `Output from the manufacturer’s data at ${n(a.s)}/${n(a.r)} °C. Choose a longer, higher or deeper radiator, or raise the supply temperature.`] }),
  noZoneValve: (a) => ({ title: [`${n(a.k)} Heizflächen ohne Regelventil`, `${n(a.k)} heaters without a control valve`], fix: ['„Fehlendes ergänzen“ im Register Gebäude setzt Thermostat- und Zonenventile.', '“Add what is missing” in the tab Building adds thermostatic and zone valves.'] }),
  noLimiter: (a) => ({ title: [`${n(a.name)}: kein Sicherheitstemperaturwächter`, `${n(a.name)}: no safety temperature limiter`], fix: ['Er schützt den Estrich, wenn der Mischer versagt. Hinter der Pumpe einsetzen.', 'It protects the screed if the mixing valve fails. Insert it behind the pump.'] }),
  noControls: () => ({ title: ['Regelung ist nicht geplant', 'Controls are not planned'], fix: ['„Fehlendes ergänzen“ im Register Gebäude legt Regler, Fühler und Antriebe an.', '“Add what is missing” in the tab Building adds controllers, sensors and actuators.'] }),
  siteMissing: () => ({ title: ['Kein Standort für die Solaranlage', 'No location for the solar panels'], fix: ['Breite und Länge unter „Dach und Solar, Standort und Sonne“ eintragen. Bis dahin gelten 51° Nord.', 'Enter latitude and longitude under “Roof and solar, Location and sun”. Until then 51° north applies.'] }),
  solarAway: (a) => ({ title: [`${n(a.name)}: nur ${n(a.share)} % des besten Lichts`, `${n(a.name)}: only ${n(a.share)} % of the best light`], fix: [`Das Feld schaut nach ${n(a.azimuth)}°, die Sonne steht hier mittags im ${a.best ? 'Süden' : 'Norden'}. Andere Dachfläche oder Aufständerung prüfen.`, `The field faces ${n(a.azimuth)}°, the noon sun stands in the ${a.best ? 'south' : 'north'} here. Consider another slope or racks.`] }),
  rowShade: (a) => ({ title: [`${n(a.name)}: Reihen beschatten sich`, `${n(a.name)}: rows shade each other`], fix: a.need ? [`Am kürzesten Tag (${a.south ? '21. Juni' : '21. Dezember'}) sind mittags ${n(a.need)} m frei nötig, geplant sind ${n(a.have)} m.`, `At noon on the shortest day (${a.south ? '21 June' : '21 December'}) ${n(a.need)} m are needed, ${n(a.have)} m are planned.`] : ['Am kürzesten Tag steht die Sonne hier zu tief. Mit Winterverlust rechnen oder flacher legen.', 'On the shortest day the sun is too low here. Accept the winter loss or lower the tilt.'] }),
  stringData: (a) => ({ title: [`PV-Stränge: ${n(a.n)} Werte fehlen`, `PV strings: ${n(a.n)} values missing`], fix: ['Aus den Datenblättern von Modul und Wechselrichter eintragen.', 'Enter them from the data sheets of module and inverter.'] }),
  stringHigh: (a) => ({ title: [`Strang S${n(a.no)}: ${n(a.n)} Module, höchstens ${n(a.max)} erlaubt`, `String S${n(a.no)}: ${n(a.n)} modules, at most ${n(a.max)} allowed`], fix: ['Bei Kälte überschreitet die Spannung die Grenze des Wechselrichters. Strang kürzen.', 'In the cold the voltage exceeds the limit of the inverter. Shorten the string.'] }),
  stringLow: (a) => ({ title: [`Strang S${n(a.no)}: ${n(a.n)} Module, mindestens ${n(a.min)} nötig`, `String S${n(a.no)}: ${n(a.n)} modules, at least ${n(a.min)} needed`], fix: ['Bei Hitze fällt die Spannung unter den MPP-Bereich. Strang verlängern oder anderen Wechselrichter wählen.', 'In the heat the voltage drops below the MPP range. Lengthen the string or choose another inverter.'] }),
  stringMany: (a) => ({ title: [`${n(a.n)} PV-Stränge, Anschlüsse für ${n(a.max)}`, `${n(a.n)} PV strings, connections for ${n(a.max)}`], fix: ['Längere Stränge, mehr MPP-Eingänge oder ein zweiter Wechselrichter.', 'Longer strings, more MPP inputs or a second inverter.'] }),
  passes: (a) => ({ title: [`${n(a.walls)} Wand- und ${n(a.floors)} Deckendurchführungen`, `${n(a.walls)} wall and ${n(a.floors)} floor penetrations`], fix: ['Kernbohrungen, Schallschutz und Brandschutz mit Bau und Statik abstimmen.', 'Agree core holes, sound and fire protection with the builder and the structural engineer.'] }),
  walkBlocked: (a) => ({ title: [`${a.name} steht auf Laufweg ${a.no} des Dachs`, `${a.name} stands on walkway ${a.no} of the roof`], fix: ['Gerät oder Feld verschieben, damit der Weg für die Wartung frei bleibt.', 'Move the unit or the field so that the way stays free for maintenance.'] }),
  roofPlant: (a) => ({ title: [`${a.n} Geräte auf dem Dach: Lasten, Wind, Schall und Absturzsicherung prüfen lassen`, `${a.n} units on the roof: have loads, wind, noise and fall protection checked`], fix: ['Aufstellung, Rahmen, Stützen und Laufwege sind ein Vorentwurf mit eigenen Startwerten. Tragwerk, Blitzschutz, Schallschutz und der Zugang zum Dach gehören in die Fachplanung.', 'Positions, frames, supports and walkways are a first draft with own starting values. Structure, lightning protection, noise and the access to the roof belong to the specialist planners.'] }),
  outdoorFrost: () => ({ title: ['Wasserführende Leitungen zur Außeneinheit', 'Water pipes to the outdoor unit'], fix: ['Frostschutz, Dämmung im Freien und die Schutzzone des Kältemittels nach Herstellerangabe prüfen.', 'Check frost protection, outdoor insulation and the safety zone of the refrigerant with the manufacturer’s data.'] }),
  tooHigh: (a) => ({ title: [`Installation braucht ${n(a.need)} m Höhe, Raum hat ${n(a.have)} m`, `Installation needs ${n(a.need)} m of height, room has ${n(a.have)} m`], fix: ['Weniger Bauteile übereinander setzen oder höheren Raum wählen.', 'Stack fewer components or use a higher room.'] }),
  tooLong: (a) => ({ title: [`Installation braucht ${n(a.need)} m Länge, Raum hat ${n(a.have)} m`, `Installation needs ${n(a.need)} m of length, room has ${n(a.have)} m`], fix: ['Raum vergrößern oder Heizkreise aufteilen.', 'Enlarge the room or split the circuits.'] }),
  noAccess: (a) => ({ title: [`Mit 0,8 m Bediengang sind ${n(a.need)} m Raumtiefe nötig, vorhanden ${n(a.have)} m`, `A 0.8 m service aisle needs ${n(a.need)} m of room depth, available ${n(a.have)} m`], fix: ['Raumtiefe oder Aufstellung ändern.', 'Change the room depth or the layout.'] }),
  unsupported: () => ({ title: ['Produkt hängt frei im Raum', 'Product hangs free in the room'], fix: ['Es berührt weder Boden noch Wand noch Decke. Unter „Lage“ an eine Fläche setzen.', 'It touches no floor, wall or ceiling. Put it on a surface under “Position”.'] }),
  partOutside: () => ({ title: ['Verschobenes Bauteil ragt aus dem Raum', 'Moved component reaches outside the room'], fix: ['Zurückschieben oder „Automatische Lage“ wählen.', 'Move it back or choose “Automatic position”.'] }),
  outsideRoom: () => ({ title: ['Produkt ragt aus dem Raum', 'Product reaches outside the room'], fix: ['Lage, Höhe oder Raummaße ändern.', 'Change its position or height, or the room size.'] }),
  insulationCut: (a) => ({ title: [`Dämmung oder Berührung ${n(a.mm)} mm: ${n(a.an)} und ${n(a.bn)}`, `Insulation or contact ${n(a.mm)} mm: ${n(a.an)} and ${n(a.bn)}`], fix: ['Die Körper überschneiden sich nicht oder nur innerhalb der Toleranz, die Dämmung passt aber nicht dazwischen.', 'The bodies do not overlap, or only within the tolerance, but the insulation does not fit between them.'] }),
  space: (a) => ({ title: [`${n(a.an)} ragt ${n(a.mm)} mm in den ${SPACE[a.space as keyof typeof SPACE][0]} von ${n(a.bn)}`, `${n(a.an)} reaches ${n(a.mm)} mm into the ${SPACE[a.space as keyof typeof SPACE][1]} of ${n(a.bn)}`], fix: ['Bauteil verschieben oder Freiraum prüfen.', 'Move the component or review the clear space.'] }),
  spaceRoom: (a) => ({ title: [`${n(a.an)}: ${SPACE[a.space as keyof typeof SPACE][0]} fehlt um ${n(a.mm)} mm`, `${n(a.an)}: ${SPACE[a.space as keyof typeof SPACE][1]} is short by ${n(a.mm)} mm`], fix: ['Wand, Boden oder Decke begrenzen den Freiraum. Produkt verschieben.', 'A wall, the floor or the ceiling limits the clear space. Move the product.'] }),
  freeProducts: (a) => ({ title: [`${n(a.n)} frei aufgestellte Produkte sind nicht angeschlossen`, `${n(a.n)} free-standing products are not connected`], fix: ['Sie stehen in Zeichnung, Stückliste und Kollisionsprüfung, aber nicht in Hydraulik und Leistung.', 'They are in the drawing, bill of materials and clash check, but not in hydraulics or output.'] }),
  placeholders: (a) => ({ title: [`${n(a.n)} Bauteile haben nur Platzhaltermaße`, `${n(a.n)} components have placeholder dimensions only`], fix: ['Herstellerprodukte zuordnen, bevor die Kollisionsprüfung verbindlich wird.', 'Assign manufacturer products before relying on the clash check.'] }),
};

export function issueText(s: Solution, i: Issue, lang: Lang): { title: string; fix: string } {
  const args = { ...i.args };
  if (args.a !== undefined && args.b !== undefined) { args.an = nameOf(s, String(args.a), lang); args.bn = nameOf(s, String(args.b), lang); }
  const m = ISSUES[i.code]?.(args);
  const k = lang === 'de' ? 0 : 1;
  const local = (t: string) => (lang === 'de' ? t.replace(/(\d)\.(\d)/g, '$1,$2') : t);
  return m ? { title: local(m.title[k]), fix: m.fix[k] } : { title: i.code, fix: '' };
}

export const fmt = (lang: Lang, x: number | null | undefined, digits = 1): string =>
  (x === null || x === undefined || !Number.isFinite(x) ? '–' : x.toLocaleString(lang === 'de' ? 'de-DE' : 'en-GB', { minimumFractionDigits: digits, maximumFractionDigits: digits }));
