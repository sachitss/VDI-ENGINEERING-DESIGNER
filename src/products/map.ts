import type { Kind, PropKey } from '../core/model';

/**
 * Which kit field feeds which engineering value. The kit names every field from its own
 * field definitions (T_VDI_Felddefinition), so the rule tests that name and the unit
 * instead of trusting a field number. A field that does not match is never used.
 */
interface Rule { prop: PropKey; name: RegExp; unit: RegExp; record: RegExp; min: number; max: number }
const main = /^700$/;
export const RULES: Rule[] = [
  { prop: 'dn', name: /^(Nennweite( DN)?|(Anschluss)?nennweite druckseitig)$/i, unit: /^$/, record: main, min: 4, max: 2000 },
  { prop: 'kvs', name: /^kvs-Wert$/i, unit: /^m³\/h$/, record: main, min: 0.001, max: 100000 },
  { prop: 'tMax', name: /^Maximale (Betriebstemperatur( TB)?|Mediumstemperatur|Fördermedientemperatur)$/i, unit: /^°C$/, record: main, min: 1, max: 1000 },
  { prop: 'tMin', name: /^(Mindest-Betriebstemperatur( TB)?|Minimale (Mediumstemperatur|Fördermedientemperatur))$/i, unit: /^°C$/, record: main, min: -273, max: 500 },
  { prop: 'weight', name: /^Masse( \(netto\))?$/i, unit: /^kg$/, record: main, min: 0.001, max: 100000 },
  { prop: 'zeta', name: /^Zeta-Wert \(ζ\)$/i, unit: /^$/, record: main, min: 0.001, max: 100000 },
  { prop: 'power', name: /^(Heizleistung|Nennleistung)$/i, unit: /^kW$/, record: main, min: 0.01, max: 100000 },
];

/** Reads a number with decimal point or comma. Anything else, e.g. a range, is not a number. */
export function num(s: string | null | undefined): number | null {
  if (!s || !/^\s*[-+]?\d+([.,]\d+)?\s*$/.test(s)) return null;
  return Number(s.replace(',', '.'));
}

const text: [Kind, RegExp][] = [
  ['mix3', /(3|drei)[- ]?wege.*misch|misch.*(3|drei)[- ]?wege|(3|three)[- ]?way.*mix|mix.*(3|three)[- ]?way/i],
  ['strainer', /schmutzfänger|strainer/i],
  ['safety', /sicherheitsventil|safety (relief )?valve/i],
  ['flowmeter', /wärme(mengen)?zähler|wasserzähler|heat meter|flow ?meter/i],
  ['check', /rückschlag|rückflussverhinderer|check valve|non-return/i],
  ['balancing', /strangregulier|abgleichventil|balancing valve/i],
  ['shutoff', /absperr|(?<!regel)kugelhahn|freistromventil|shut-?off|ball valve|gate valve|butterfly valve/i],
];

/** Opens on rising pressure difference between supply and return. */
export const isRelief = (s: string): boolean => /überström|(differential pressure|dp) relief|overflow valve/i.test(s) && !/zubehör|accessor|sicherheits/i.test(s);

/** Derives the component kind from the part and the manufacturer's own product texts, name first. */
export function kindsOf(part: number, name: string, type: string, family: string): Kind[] {
  if (/zubehör|erweiterungsstück|accessor/i.test(`${name} ${type} ${family}`)) return [];
  if (part === 2 && isRelief(`${name} ${type}`)) return ['relief'];
  // Self-acting regulators are listed with balancing valves but are calculated differently.
  if (/\bDDR\b|differenzdruck|durchflussregler|\d\s*-\s*\d+\s*kPa|regelkugelhahn/i.test(name)) return [];
  // Change-over, multi-way and control ball valves are not shut-off valves.
  if (/umschaltkugelhahn|\b[2-6]-w(eg)?\b.*kugelhahn|kugelhahn.*\b[2-6]-w(eg)?\b|kugelhahn.*\bkvs/i.test(name)) return [];
  if (part === 4) return ['pump'];
  if (part === 3 || part === 22) return ['generator'];
  if (part !== 2 && part !== 17) return [];
  for (const s of [name, type]) {
    const k = text.find(([, r]) => r.test(s));
    if (k) return [k[0]];
  }
  return [];
}
