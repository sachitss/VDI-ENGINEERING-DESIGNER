import type { Issue } from './core/checks';
import type { Solution } from './core/engine';
import { fullName, type ConsumerType, type Kind, type Quality } from './core/model';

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
};
export const CONSUMER: Record<ConsumerType, Pair> = {
  radiator: ['Heizkörper', 'Radiators'], floor: ['Fußbodenheizung', 'Floor heating'], ahu: ['Lüftungsgerät', 'Air handling unit'],
  fancoil: ['Gebläsekonvektor', 'Fan coil'], dhw: ['Trinkwassererwärmung', 'Domestic hot water'],
};
export const QUALITY: Record<Quality, Pair> = {
  input: ['Eingabe', 'Input'], catalogue: ['Katalogwert', 'Catalogue'], calculated: ['Berechnet', 'Calculated'],
  estimate: ['Schätzung', 'Estimate'], missing: ['Fehlt', 'Missing'],
};

/** Display name of a component, pipe or structure ID. */
export function nameOf(s: Solution, id: string, lang: Lang): string {
  const L = (p: Pair) => p[lang === 'de' ? 0 : 1];
  if (id.startsWith('beam:')) return lang === 'de' ? 'Unterzug' : 'Beam';
  const circuit = (cid: string | null) => (cid === null ? (lang === 'de' ? 'Erzeugerkreis' : 'Generator circuit') : s.design.circuits.find((c) => c.id === cid)?.name ?? '');
  if (id.startsWith('circuit:')) return circuit(id.slice(8));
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
  if (c.label) return c.label;
  return `${L(KIND[c.kind])}${c.kind.startsWith('header') ? '' : `, ${circuit(c.circuit)}`}`;
}

type Msg = (a: Record<string, string | number>) => { title: Pair; fix: Pair };
const n = (x: string | number | undefined) => String(x ?? '');
/** Clear spaces: VDI 3805 records 970.11 to 970.14 and the distances entered in the project. */
export const SPACE: Record<'product' | 'service' | 'delivery' | 'assembly' | 'own', Pair> = {
  product: ['Produktraum', 'product space'], service: ['Bedienraum', 'service space'], delivery: ['Einbringraum', 'delivery space'], assembly: ['Montageraum', 'assembly space'], own: ['eigenen Freiraum', 'own clear space'],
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
  unbalanced: (a) => ({ title: [`${n(a.name)}: ${n(a.dp)} kPa Überschuss ohne Abgleich`, `${n(a.name)}: ${n(a.dp)} kPa excess without balancing`], fix: ['Strangregulierventil aktivieren.', 'Enable the balancing valve.'] }),
  lowAuthority: (a) => ({ title: [`Ventilautorität ${n(a.a)} liegt unter ${n(a.min)}`, `Valve authority ${n(a.a)} is below ${n(a.min)}`], fix: ['Kleineren kvs-Wert wählen.', 'Choose a smaller kvs value.'] }),
  missingGeneratorDp: () => ({ title: ['Druckverlust des Erzeugers fehlt', 'Pressure loss of the generator is missing'], fix: ['Wert aus dem Datenblatt eintragen. Bis dahin ist die Förderhöhe unvollständig.', 'Enter the data sheet value. Until then the pump head is incomplete.'] }),
  missingConsumerDp: (a) => ({ title: [`${n(a.name)}: Druckverlust fehlt`, `${n(a.name)}: pressure loss is missing`], fix: ['Wert aus dem Datenblatt eintragen. Bis dahin ist die Förderhöhe unvollständig.', 'Enter the data sheet value. Until then the pump head is incomplete.'] }),
  missingKvs: () => ({ title: ['kvs-Wert fehlt', 'kvs value is missing'], fix: ['Produkt zuordnen oder kvs eintragen.', 'Assign a product or enter kvs.'] }),
  reversed: () => ({ title: ['Bauteil ist gegen die Fließrichtung eingebaut', 'Component is installed against the flow'], fix: ['Einbaurichtung drehen.', 'Turn the component around.'] }),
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
  clearance: (a) => ({ title: [`Nur ${n(a.mm)} mm Abstand: ${n(a.an)} und ${n(a.bn)}`, `Only ${n(a.mm)} mm clearance: ${n(a.an)} and ${n(a.bn)}`], fix: ['Abstand vergrößern oder Mindestabstand prüfen.', 'Increase the distance or review the minimum clearance.'] }),
  tooHigh: (a) => ({ title: [`Installation braucht ${n(a.need)} m Höhe, Raum hat ${n(a.have)} m`, `Installation needs ${n(a.need)} m of height, room has ${n(a.have)} m`], fix: ['Weniger Bauteile übereinander setzen oder höheren Raum wählen.', 'Stack fewer components or use a higher room.'] }),
  tooLong: (a) => ({ title: [`Installation braucht ${n(a.need)} m Länge, Raum hat ${n(a.have)} m`, `Installation needs ${n(a.need)} m of length, room has ${n(a.have)} m`], fix: ['Raum vergrößern oder Heizkreise aufteilen.', 'Enlarge the room or split the circuits.'] }),
  noAccess: (a) => ({ title: [`Mit 0,8 m Bediengang sind ${n(a.need)} m Raumtiefe nötig, vorhanden ${n(a.have)} m`, `A 0.8 m service aisle needs ${n(a.need)} m of room depth, available ${n(a.have)} m`], fix: ['Raumtiefe oder Aufstellung ändern.', 'Change the room depth or the layout.'] }),
  unsupported: () => ({ title: ['Produkt hängt frei im Raum', 'Product hangs free in the room'], fix: ['Es berührt weder Boden noch Wand noch Decke. Unter „Lage“ an eine Fläche setzen.', 'It touches no floor, wall or ceiling. Put it on a surface under “Position”.'] }),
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
