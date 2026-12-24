import type { Design, Pipe } from './model';

/**
 * System library: every medium with its code, colours and class. The program works out only heating
 * pipes; the other systems are there for coordination, drawings and exports.
 *
 * `colour` and `aci` are the usual colours of German drawings and of the medical gas and air
 * standards. `din` is the group of DIN 2403, which colours a pipe by its medium: heating supply and
 * return are both water and therefore both green. Sources and limits: docs/colours.md.
 */
export type Pair = readonly [de: string, en: string];
export type Trade = 'heat' | 'cool' | 'plumb' | 'gas' | 'air' | 'med' | 'elec';
export const TRADE: Record<Trade, Pair> = {
  heat: ['Heizung', 'Heating'], cool: ['Kälte', 'Cooling'], plumb: ['Sanitär und Wasser', 'Plumbing and water'], gas: ['Brennstoff, Dampf, Druckluft', 'Fuel, steam, compressed air'],
  air: ['Lüftung und Klima', 'Ventilation and air conditioning'], med: ['Medizinische Gase', 'Medical gases'], elec: ['Elektro und Automation', 'Electrical and controls'],
};

/** Group of DIN 2403 with its RAL colour. Screen colours can only approximate RAL. */
export type DinGroup = 0 | 1 | 2 | 3 | 4 | 5 | 6 | 7 | 8 | 9;
export const DIN: Record<DinGroup, { name: Pair; ral: string; colour: string; /** Second colour of the label. */ stripe?: string }> = {
  0: { name: ['Sauerstoff', 'Oxygen'], ral: 'RAL 5005', colour: '#005387' },
  1: { name: ['Wasser', 'Water'], ral: 'RAL 6032', colour: '#237f52' },
  2: { name: ['Wasserdampf', 'Steam'], ral: 'RAL 3001', colour: '#9b2423' },
  3: { name: ['Luft', 'Air'], ral: 'RAL 7004', colour: '#9b9b9b' },
  4: { name: ['Brennbare Gase', 'Flammable gases'], ral: 'RAL 1003', colour: '#f9a800', stripe: '#9b2423' },
  5: { name: ['Nichtbrennbare Gase', 'Non-flammable gases'], ral: 'RAL 1003', colour: '#f9a800', stripe: '#1c1c1e' },
  6: { name: ['Säuren', 'Acids'], ral: 'RAL 2010', colour: '#d05d28' },
  7: { name: ['Laugen', 'Alkalis'], ral: 'RAL 4008', colour: '#904684' },
  8: { name: ['Brennbare Flüssigkeiten', 'Flammable liquids'], ral: 'RAL 8002', colour: '#7b5141', stripe: '#9b2423' },
  9: { name: ['Nichtbrennbare Flüssigkeiten', 'Non-flammable liquids'], ral: 'RAL 8002', colour: '#7b5141', stripe: '#1c1c1e' },
};

export interface System {
  id: string;
  /** Short code for layers, lists and drawings. */
  code: string;
  name: Pair;
  trade: Trade;
  colour: string;
  /** Second colour, where the standard asks for two. */
  stripe?: string;
  /** AutoCAD colour number. */
  aci: number;
  dashed?: boolean;
  din?: DinGroup;
  /** IfcDistributionSystemEnum. */
  ifc: string;
}
const s = (id: string, trade: Trade, de: string, en: string, colour: string, aci: number, ifc: string, o: { din?: DinGroup; dashed?: boolean; stripe?: string; code?: string } = {}): System => ({ id, code: o.code ?? id, trade, name: [de, en], colour, aci, ifc, ...(o.din !== undefined && { din: o.din }), ...(o.dashed && { dashed: true }), ...(o.stripe && { stripe: o.stripe }) });

const [W, R] = [{ din: 1 as const }, { din: 1 as const, dashed: true }];
export const SYSTEMS: System[] = [
  s('WEV', 'heat', 'Wärmeerzeuger Vorlauf', 'Heat generator supply', '#b51d1d', 12, 'HEATING', W), s('WER', 'heat', 'Wärmeerzeuger Rücklauf', 'Heat generator return', '#1b3f94', 172, 'HEATING', R),
  s('HZV', 'heat', 'Heizkörper Vorlauf', 'Radiator heating supply', '#e02b20', 10, 'HEATING', W), s('HZR', 'heat', 'Heizkörper Rücklauf', 'Radiator heating return', '#1f5fd0', 170, 'HEATING', R),
  s('FBV', 'heat', 'Fußbodenheizung Vorlauf', 'Floor heating supply', '#f0603a', 20, 'HEATING', W), s('FBR', 'heat', 'Fußbodenheizung Rücklauf', 'Floor heating return', '#3f97e0', 150, 'HEATING', R),
  s('RLV', 'heat', 'Lufterhitzer Vorlauf', 'Air heater supply', '#d4183f', 240, 'HEATING', W), s('RLR', 'heat', 'Lufterhitzer Rücklauf', 'Air heater return', '#3b52c4', 180, 'HEATING', R),
  s('GKV', 'heat', 'Gebläsekonvektoren Vorlauf', 'Fan coil supply', '#c8391a', 22, 'HEATING', W), s('GKR', 'heat', 'Gebläsekonvektoren Rücklauf', 'Fan coil return', '#2a78b8', 152, 'HEATING', R),
  s('TLV', 'heat', 'Speicherladung Vorlauf', 'Hot water charging supply', '#c22a5c', 232, 'HEATING', W), s('TLR', 'heat', 'Speicherladung Rücklauf', 'Hot water charging return', '#28689c', 154, 'HEATING', R),
  s('FWV', 'heat', 'Fernwärme Vorlauf', 'District heating supply', '#8f1414', 14, 'HEATING', W), s('FWR', 'heat', 'Fernwärme Rücklauf', 'District heating return', '#14285e', 174, 'HEATING', R),
  s('SOV', 'heat', 'Solarkreis Vorlauf', 'Solar circuit supply', '#e58a00', 40, 'HEATING', { din: 9 }), s('SOR', 'heat', 'Solarkreis Rücklauf', 'Solar circuit return', '#2ba5b5', 132, 'HEATING', { din: 9, dashed: true }),
  s('EWV', 'heat', 'Erdwärme Sole Vorlauf', 'Geothermal brine supply', '#a86b1e', 34, 'HEATING', { din: 9 }), s('EWR', 'heat', 'Erdwärme Sole Rücklauf', 'Geothermal brine return', '#5d7f8f', 153, 'HEATING', { din: 9, dashed: true }),

  s('KLV', 'cool', 'Kaltwasser Kälte Vorlauf', 'Chilled water supply', '#00a3d6', 140, 'CHILLEDWATER', W), s('KLR', 'cool', 'Kaltwasser Kälte Rücklauf', 'Chilled water return', '#6a4fc4', 190, 'CHILLEDWATER', R),
  s('KUV', 'cool', 'Kühlwasser Vorlauf', 'Cooling water supply', '#14a08a', 122, 'CONDENSERWATER', W), s('KUR', 'cool', 'Kühlwasser Rücklauf', 'Cooling water return', '#8a6fb8', 193, 'CONDENSERWATER', R),
  s('GLV', 'cool', 'Glykolkreis Vorlauf', 'Glycol circuit supply', '#3f8f4f', 102, 'CHILLEDWATER', { din: 9 }), s('GLR', 'cool', 'Glykolkreis Rücklauf', 'Glycol circuit return', '#7d3f9e', 202, 'CHILLEDWATER', { din: 9, dashed: true }),
  s('KMF', 'cool', 'Kältemittel Flüssigkeit', 'Refrigerant liquid', '#1c8f5a', 112, 'REFRIGERATION'), s('KMS', 'cool', 'Kältemittel Sauggas', 'Refrigerant suction gas', '#2f6f9f', 161, 'REFRIGERATION', { dashed: true }),

  s('PWC', 'plumb', 'Trinkwasser kalt', 'Drinking water, cold', '#1f9e46', 90, 'DOMESTICCOLDWATER', W), s('PWH', 'plumb', 'Trinkwasser warm', 'Drinking water, hot', '#e3262e', 10, 'DOMESTICHOTWATER', W),
  s('PWHC', 'plumb', 'Trinkwasser warm, Zirkulation', 'Drinking water, hot, circulation', '#9238b0', 200, 'DOMESTICHOTWATER', { ...R, code: 'PWH-C' }), s('NPW', 'plumb', 'Nichttrinkwasser', 'Non-drinking water', '#7f9a2b', 62, 'WATERSUPPLY', W),
  s('VEW', 'plumb', 'Enthärtetes oder vollentsalztes Wasser', 'Softened or demineralised water', '#5fbf8f', 101, 'WATERSUPPLY', W), s('SW', 'plumb', 'Schmutzwasser', 'Waste water', '#7a4a21', 34, 'WASTEWATER', W),
  s('RW', 'plumb', 'Regenwasser', 'Rain water', '#6c80d8', 171, 'RAINWATER', W), s('LUE', 'plumb', 'Entwässerung, Lüftungsleitung', 'Drainage vent pipe', '#a98a68', 33, 'WASTEWATER', { dashed: true }),
  s('SPR', 'plumb', 'Feuerlöschwasser, Sprinkler', 'Fire-fighting water, sprinkler', '#c1121f', 242, 'FIREPROTECTION', W),

  s('GAS', 'gas', 'Erdgas', 'Natural gas', '#f7c600', 50, 'GAS', { din: 4 }), s('FLG', 'gas', 'Flüssiggas', 'Liquefied petroleum gas', '#e6a800', 42, 'GAS', { din: 4 }), s('OEL', 'gas', 'Heizöl', 'Heating oil', '#6b4423', 36, 'OIL', { din: 8 }),
  s('ABG', 'gas', 'Abgas', 'Flue gas', '#8a4b9a', 210, 'EXHAUST'), s('DAM', 'gas', 'Dampf', 'Steam', '#a3161a', 12, 'HEATING', { din: 2 }), s('KON', 'gas', 'Kondensat', 'Condensate', '#4d8f8a', 132, 'HEATING', { din: 1, dashed: true }),
  s('DL', 'gas', 'Druckluft, technisch', 'Compressed air, technical', '#7fa3bf', 151, 'COMPRESSEDAIR', { din: 3 }),

  s('AUL', 'air', 'Außenluft', 'Outdoor air', '#4fb035', 80, 'AIRCONDITIONING'), s('ZUL', 'air', 'Zuluft', 'Supply air', '#2f7de0', 150, 'AIRCONDITIONING'), s('ABL', 'air', 'Abluft', 'Extract air', '#f2c200', 42, 'VENTILATION'),
  s('FOL', 'air', 'Fortluft', 'Exhaust air', '#8a5a2b', 34, 'EXHAUST'), s('UML', 'air', 'Umluft', 'Recirculated air', '#f08a24', 30, 'AIRCONDITIONING'), s('MIL', 'air', 'Mischluft', 'Mixed air', '#e06a1a', 32, 'AIRCONDITIONING'),
  s('UEL', 'air', 'Überströmluft', 'Transfer air', '#9aa0a3', 9, 'VENTILATION'), s('RWA', 'air', 'Entrauchung', 'Smoke extract', '#b03a2e', 14, 'EXHAUST'),

  s('O2', 'med', 'Sauerstoff', 'Oxygen', '#f4f4f0', 7, 'USERDEFINED', { din: 0 }), s('N2O', 'med', 'Distickstoffmonoxid (Lachgas)', 'Nitrous oxide', '#0e518d', 162, 'USERDEFINED', { din: 5 }),
  s('AIR', 'med', 'Luft für medizinische Anwendung', 'Medical air', '#f4f4f0', 7, 'USERDEFINED', { din: 3, stripe: '#0e0e10' }), s('AIRM', 'med', 'Luft für chirurgische Werkzeuge', 'Air for surgical tools', '#f4f4f0', 7, 'USERDEFINED', { din: 3, stripe: '#0e0e10', code: 'AIR-M' }),
  s('VAC', 'med', 'Vakuum, medizinisch', 'Medical vacuum', '#f5d400', 50, 'VACUUM'), s('CO2', 'med', 'Kohlendioxid, medizinisch', 'Medical carbon dioxide', '#7a7b7a', 8, 'USERDEFINED', { din: 5 }),
  s('AGFS', 'med', 'Anästhesiegas-Fortleitung', 'Anaesthetic gas scavenging', '#a6569e', 220, 'EXHAUST'),

  s('ELT', 'elec', 'Kabeltrasse Starkstrom', 'Cable route, power', '#e8731a', 30, 'ELECTRICAL'), s('SV', 'elec', 'Kabeltrasse Sicherheitsstromversorgung', 'Cable route, safety power supply', '#d62f2f', 10, 'ELECTRICAL'),
  s('IT', 'elec', 'Kabeltrasse Daten und Kommunikation', 'Cable route, data and communication', '#5b7fd6', 161, 'DATA'), s('BMA', 'elec', 'Brandmeldeanlage', 'Fire alarm', '#e64a19', 20, 'SIGNAL'),
  s('LRA', 'elec', 'Lichtrufanlage', 'Nurse call', '#7fae2e', 82, 'COMMUNICATION'), s('GA', 'elec', 'Gebäudeautomation, Regelung', 'Building automation, controls', '#c23ec2', 6, 'CONTROL'),
  s('PE', 'elec', 'Schutz- und Potentialausgleichsleiter', 'Protective and bonding conductor', '#3fa535', 90, 'EARTHING', { stripe: '#f7d000' }),
];
const byId = new Map(SYSTEMS.map((x) => [x.id, x]));

/** drawing = usual drawing colours, plain = one red and one blue for all heating pipes, din = by medium. */
export type Scheme = 'drawing' | 'plain' | 'din';
export const SCHEMES: Record<Scheme, Pair> = {
  drawing: ['Zeichnung: Vorlauf rot, Rücklauf blau, Töne je Kreisart', 'Drawing: supply red, return blue, shades by circuit type'],
  plain: ['Einfach: ein Rot, ein Blau für alle Heizkreise', 'Plain: one red and one blue for all heating circuits'],
  din: ['DIN 2403: nach Durchflussstoff, Wasser grün', 'DIN 2403: by medium, water green'],
};

/** Changes of the project to the libraries. Only what differs is kept; nothing here enters a calculation. */
export interface Library {
  scheme?: Scheme;
  systems?: Record<string, { code?: string; colour?: string }>;
  objects?: Record<string, string>;
  materials?: Record<string, string>;
}

/** A system as the project shows it. */
export interface Shown extends System { own: boolean }
export const isSystem = (id: string): boolean => byId.has(id);
export function system(lib: Library | undefined, id: string): Shown {
  const x = byId.get(id)!;
  const own = lib?.systems?.[id];
  // Project files come from anywhere and colours end up in SVG and HTML, so only real ones pass.
  const mine = isColour(own?.colour) ? own.colour : undefined;
  const code = typeof own?.code === 'string' ? own.code.trim().slice(0, 12) : '';
  const scheme = lib?.scheme ?? 'drawing';
  let { colour, stripe, aci } = x;
  if (scheme === 'plain' && x.trade === 'heat') { const y = byId.get(x.dashed ? 'HZR' : 'HZV')!; colour = y.colour; aci = y.aci; }
  if (scheme === 'din' && x.din !== undefined) { const g = DIN[x.din]; colour = g.colour; stripe = g.stripe; aci = nearestAci(colour); }
  if (mine) { colour = mine; stripe = undefined; aci = nearestAci(colour); }
  const { stripe: _, ...rest } = x;
  return { ...rest, code: code || x.code, colour, aci, ...(stripe && { stripe }), own: !!(mine || code) };
}

const FAMILY: Record<Design['circuits'][number]['type'], [string, string]> = { radiator: ['HZV', 'HZR'], floor: ['FBV', 'FBR'], ahu: ['RLV', 'RLR'], fancoil: ['GKV', 'GKR'], dhw: ['TLV', 'TLR'] };
/** The system of a pipe follows from its circuit and its side; it is never entered by hand. */
export function systemId(d: Design, p: Pick<Pipe, 'circuit' | 'side'>): string {
  const c = p.circuit === null ? undefined : d.circuits.find((x) => x.id === p.circuit);
  return (c ? FAMILY[c.type] : ['WEV', 'WER'])[p.side === 's' ? 0 : 1]!;
}
export const systemOf = (d: Design, p: Pick<Pipe, 'circuit' | 'side'>): Shown => system(d.library, systemId(d, p));
/** Systems the design really has, in the order of the library. */
export function usedSystems(d: Design, pipes: Iterable<Pipe>): Shown[] {
  const ids = new Set([...pipes].map((p) => systemId(d, p)));
  return SYSTEMS.filter((x) => ids.has(x.id)).map((x) => system(d.library, x.id));
}

/** Library read from a file: unknown entries and damaged values are left out. Null = not a library. */
export function readLibrary(raw: unknown, known: { objects: string[]; materials: string[] }): Library | null {
  const o = raw as { format?: unknown; library?: Record<string, unknown> } | null;
  if (o?.format !== 'ved-library' || typeof o.library !== 'object' || !o.library) return null;
  const part = (k: string) => { const v = o.library![k]; return Object.entries(typeof v === 'object' && v ? (v as Record<string, unknown>) : {}); };
  const colours = (k: 'objects' | 'materials') => Object.fromEntries(part(k).filter((x): x is [string, string] => known[k].includes(x[0]) && isColour(x[1])));
  const systems = Object.fromEntries(part('systems').filter(([id]) => byId.has(id)).map(([id, v]) => { const y = v as { code?: unknown; colour?: unknown } | null; return [id, { ...(typeof y?.code === 'string' && y.code.trim() && { code: y.code.trim().slice(0, 12) }), ...(isColour(y?.colour) && { colour: y.colour }) }]; }));
  const scheme = o.library.scheme;
  return { ...(typeof scheme === 'string' && Object.hasOwn(SCHEMES, scheme) && { scheme: scheme as Scheme }), systems, objects: colours('objects'), materials: colours('materials') };
}

// ---- Colours ----
export const isColour = (v: unknown): v is string => typeof v === 'string' && /^#[0-9a-f]{6}$/i.test(v);
export const rgbOf = (hex: string): [number, number, number] => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16)) as [number, number, number];
export const intOf = (hex: string) => parseInt(hex.slice(1), 16);
/** Mixes `part` of white into a colour. */
export const lighter = (hex: string, part: number) => `#${rgbOf(hex).map((v) => Math.round(v + (255 - v) * part).toString(16).padStart(2, '0')).join('')}`;
/** Near-white lines would vanish on paper. */
export const onPaper = (hex: string): string => { const [r, g, b] = rgbOf(hex); return 0.3 * r + 0.59 * g + 0.11 * b > 215 ? '#8c9599' : hex; };

/** Colour of an AutoCAD colour number from 10 to 249, and the fixed ones from 1 to 9 and 250 to 255. */
export function aciRgb(n: number): [number, number, number] {
  const fixed: Record<number, [number, number, number]> = { 1: [255, 0, 0], 2: [255, 255, 0], 3: [0, 255, 0], 4: [0, 255, 255], 5: [0, 0, 255], 6: [255, 0, 255], 7: [0, 0, 0], 8: [128, 128, 128], 9: [192, 192, 192], 250: [51, 51, 51], 251: [80, 80, 80], 252: [105, 105, 105], 253: [130, 130, 130], 254: [190, 190, 190], 255: [255, 255, 255] };
  if (fixed[n]) return fixed[n];
  const hue = (Math.floor(n / 10) - 1) / 4;
  const value = [255, 189, 129, 104, 79][Math.floor((n % 10) / 2)]!;
  const low = n % 2 ? (value * 2) / 3 : 0;
  const f = (k: number) => { const h = (hue + k) % 6; const t = Math.max(0, Math.min(1, Math.abs(h - 3) - 1)); return Math.round(low + (value - low) * t); };
  return [f(0), f(4), f(2)];
}
export function nearestAci(hex: string): number {
  const [r, g, b] = rgbOf(hex);
  let best = [Infinity, 7];
  for (let n = 1; n <= 255; n++) { const [x, y, z] = aciRgb(n); const e = 2 * (r - x) ** 2 + 4 * (g - y) ** 2 + 3 * (b - z) ** 2; if (e < best[0]!) best = [e, n]; }
  return best[1]!;
}
/** Layer names of R12 allow letters, digits, hyphen and underscore. */
export const layerOf = (x: Pick<System, 'code' | 'trade'>) => `${x.trade === 'air' ? 'DUCT' : x.trade === 'elec' ? 'CABLE' : 'PIPE'}_${x.code.toUpperCase().replace(/Ä/g, 'AE').replace(/Ö/g, 'OE').replace(/Ü/g, 'UE').replace(/[^A-Z0-9_-]+/g, '_').slice(0, 24)}`;
