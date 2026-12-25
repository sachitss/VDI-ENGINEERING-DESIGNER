import { system } from '../core/systems';
import { lengthOf, RUN_SHAPE, serviceRules, sizeText } from '../core/services';
import { airOf } from '../core/servicesPlan';
import { acRooms } from '../core/roomAc';
import { trayLoads, trayOf, TRAYS, type TrayLoad } from '../core/trays';
import { escapeWays, fireRules, isApart, type EscapeWay } from '../core/fireSafety';
import { curveTables } from './curveReport';
import { scheduleOf } from '../core/doors';
import { OPENINGS, typeOf } from '../core/openings';
import { CABLE, electricPlan, pointsOf, SIGNALS } from '../core/electric';
import { FIXTURES } from '../core/fixtures';
import type { Solution } from '../core/engine';
import { billOfMaterials } from '../core/bom';
import { partName } from '../products/registry';
import type { Project, ServiceRun } from '../core/model';
import { PIPE_STANDARD } from '../core/pipes';
import { overview } from './overview';
import { DIN, onPaper, SCHEMES, systemId, systemOf, usedSystems, type Shown } from '../core/systems';
import { planSvg } from './plan';
import { APP_NAME, POWERED_BY, VERSION } from '../brand';
import { DEVICE, SIGNAL, fmt, issueText, KIND, nameOf, QUALITY, type Lang, ROOF_PART } from '../i18n';

const esc = (t: string) => t.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]!);

/** Table cells; strings are data, numbers are already formatted. */
type Row = string[];
export interface Table { title: string; head: string[]; rows: Row[]; numeric: number[] }

/** Runs in the order of the list. */
export const runsOf = (s: Solution) => s.design.building?.services?.runs ?? [];
/** Cable trays with their filling, in the order of the project. */
export const traysOf = (s: Solution): { x: ServiceRun; load: TrayLoad }[] => { const b = s.design.building; if (!b) return []; const all = trayLoads(b, electricPlan(s.design), serviceRules(b).trayFill); return runsOf(s).flatMap((x) => { const load = all.get(x.id); return load ? [{ x, load }] : []; }); };
export const escapesOf = (s: Solution): EscapeWay[] => (s.design.building?.fire ? s.design.building.storeys.flatMap((_, i) => escapeWays(s.design, i)) : []);
export function tables(s: Solution, lang: Lang): { pumps: Table; consumers: Table; sections: Table; valves: Table; bom: Table; controls: Table; openings: Table; runs: Table; hangers: Table; circuits: Table; points: Table; cables: Table; ac: Table; trays: Table; escape: Table; issues: Table } {
  const t = (de: string, en: string) => (lang === 'de' ? de : en);
  const f = (x: number | null | undefined, d = 1) => fmt(lang, x, d);
  const q = (k: keyof typeof QUALITY) => QUALITY[k][lang === 'de' ? 0 : 1];
  const nm = (id: string) => nameOf(s, id, lang);
  const { hyd, design } = s;
  const circuit = (id: string | null) => (id ? design.circuits.find((c) => c.id === id)!.name : t('Erzeugerkreis', 'Generator circuit'));
  return {
    pumps: {
      title: t('Pumpenkreise', 'Pump circuits'), numeric: [1, 2, 3],
      head: [t('Kreis', 'Circuit'), 'V̇ m³/h', 'Δp kPa', 'H m', t('Ungünstigster Verbraucher', 'Critical consumer'), 'Status', t('Produkt', 'Product')],
      rows: [...hyd.pumps.values()].map((p) => {
        const gap = p.dp.quality === 'missing' ? '> ' : '';
        return [circuit(p.circuit), f(p.volume, 2), gap + f(p.dp.value), gap + f(p.headM), p.critical ? nm(p.critical) : '', p.missing.length ? t(`${p.missing.length} Werte fehlen`, `${p.missing.length} values missing`) : q(p.dp.quality), design.overrides[p.id]?.product?.name ?? ''];
      }),
    },
    consumers: {
      title: t('Hydraulischer Abgleich', 'Hydraulic balancing'), numeric: [2, 3, 4, 5, 6],
      head: [t('Kreis', 'Circuit'), t('Verbraucher', 'Consumer'), 'ṁ kg/h', t('Δp Kreis kPa', 'Loop Δp kPa'), t('Überschuss kPa', 'Excess kPa'), t('Ventil Δp kPa', 'Valve Δp kPa'), 'kv m³/h', 'Status'],
      rows: [...hyd.consumers.values()].map((c) => [circuit(c.circuit), nm(c.id), f(c.mass, 0), f(c.loop.value), f(c.excess), f(c.balancingDp), f(c.balancingKv, 2), q(c.loop.quality)]),
    },
    valves: {
      title: t('Regelventile', 'Control valves'), numeric: [1, 2, 3, 4, 5],
      head: [t('Ventil', 'Valve'), 'DN', 'V̇ m³/h', 'kvs m³/h', 'Δp kPa', t('Autorität', 'Authority'), t('kvs-Herkunft', 'kvs source')],
      rows: [...hyd.comps.values()].filter((c) => c.authority !== undefined).map((c) => [nm(c.id), String(c.dn), f(c.volume, 2), f(c.kvs?.value, 2), f(c.dp.value), f(c.authority, 2), c.kvs ? q(c.kvs.quality) : '']),
    },
    sections: {
      title: t('Teilstrecken', 'Pipe sections'), numeric: [0, 3, 4, 5, 6, 7, 8, 9, 10],
      head: ['Nr.', t('Teilstrecke', 'Section'), 'System', 'DN', 'ṁ kg/h', '°C', 'l m', 'v m/s', 'R Pa/m', t('Bögen', 'Elbows'), 'Δp kPa', 'Status'],
      rows: [...hyd.sections.values()].map((x, i) => [String(i + 1), nm(x.id).replace(/ DN \d+$/, ''), systemOf(design, s.net.pipes.get(x.id)!).code, String(x.dn), f(x.mass, 0), f(x.t), f(x.length, 2), f(x.v, 2), f(x.gradient, 0), String(x.elbows), f(x.dp, 2), q(x.quality)]),
    },
    bom: {
      title: t('Stückliste', 'Bill of materials'), numeric: [1, 3],
      head: [t('Position', 'Item'), 'DN', t('Ausführung', 'Specification'), t('Menge', 'Quantity'), t('Einheit', 'Unit'), t('Hersteller', 'Manufacturer'), t('Artikelnummer', 'Article number'), t('Datenquelle', 'Data source')],
      rows: billOfMaterials(s).map((r) => [r.kind === 'device' ? DEVICE[r.device!][lang === 'de' ? 0 : 1] : r.kind === 'loop' ? t('Heizrohr im Boden', 'Floor heating pipe') : r.kind === 'cabinet' ? t('Heizkreisverteiler im Schrank', 'Manifold in cabinet') : r.kind === 'extra' ? r.name![lang === 'de' ? 0 : 1] : r.kind === 'free' ? partName(r.part!, lang) : r.kind === 'roof' ? ROOF_PART[r.roof!][lang === 'de' ? 0 : 1] : r.use === 'radiator' ? t('Heizkörper', 'Radiator') : r.use === 'dhw' ? t('Warmwasserspeicher', 'Hot water tank') : KIND[r.kind][lang === 'de' ? 0 : 1], r.dn2 ? `${r.dn}/${r.dn2}` : r.dn ? String(r.dn) : '', r.spec, f(r.qty, r.unit === 'pcs' ? 0 : 1), r.unit === 'pcs' ? t('St.', 'pcs') : r.unit, r.manufacturer, r.articleNo, r.source]),
    },
    controls: {
      title: t('Regelung', 'Controls'), numeric: [],
      head: [t('Kennz.', 'Tag'), t('Gerät', 'Device'), t('Raum', 'Room'), t('Gehört zu', 'Belongs to'), 'Signal', t('Regler', 'Controller'), t('Kabel, Vorschlag', 'Cable, proposal'), t('Produkt', 'Product')],
      rows: s.devices.map((v) => [v.tag, DEVICE[v.kind][lang === 'de' ? 0 : 1], v.room ? nm(v.room) : v.storey ? nm(v.storey) : v.kind === 'outdoorSensor' ? t('außen', 'outside') : '', v.on === 'gen' ? t('Anlage', 'System') : nm(v.on), SIGNAL[v.signal][lang === 'de' ? 0 : 1], v.to, v.cable, design.overrides[v.id]?.product ? `${design.overrides[v.id]!.product!.manufacturer} ${design.overrides[v.id]!.product!.name}` : '']),
    },
    openings: {
      title: t('Türen- und Fensterliste', 'Door and window list'), numeric: [4, 5, 6, 7],
      head: ['Nr.', t('Art', 'Type'), t('Geschoss', 'Storey'), t('Räume', 'Rooms'), t('Breite mm', 'Width mm'), t('Höhe mm', 'Height mm'), t('Brüstung mm', 'Sill mm'), t('Wand mm', 'Wall mm'), t('Brandschutz', 'Fire'), t('Einbruch', 'Security'), t('Sonnenschutz', 'Sun protection'), 'U W/(m²·K)'],
      rows: design.building ? scheduleOf(design.building).map((x) => [x.no, OPENINGS[typeOf(x.o)].name[lang === 'de' ? 0 : 1], x.storey.name, x.rooms.map((r) => r?.name ?? (x.outer ? t('außen', 'outside') : '?')).join(' / '), f(x.o.width * 1000, 0), f(x.height * 1000, 0), x.o.kind === 'door' ? '' : f(x.sill * 1000, 0), f(x.wall * 1000, 0), x.o.fire ?? '', x.o.rc ?? '', x.o.shade ? { roller: t('Rollladen', 'Roller shutter'), venetian: t('Raffstore', 'Venetian blind'), screen: 'Screen' }[x.o.shade] : '', x.o.u ? f(x.o.u, 2) : t('fehlt', 'missing')]) : [],
    },
    circuits: {
      title: t('Stromkreise', 'Circuits'), numeric: [3, 6, 7, 8, 9],
      head: [t('Kreis', 'Circuit'), t('Verteiler', 'Board'), t('Teile', 'Parts'), t('Sicherung A', 'Fuse A'), t('Leitung mm²', 'Cable mm²'), t('FI Nr.', 'RCD no.'), t('Last W', 'Load W'), t('weitester Punkt m', 'farthest point m'), t('Leitung m', 'Cable m'), t('Spannungsfall %', 'Voltage drop %'), 'Status'],
      rows: (electricPlan(design)?.circuits ?? []).map((c) => {
        const n = new Map<string, number>();
        for (const x of c.parts) { const k = FIXTURES[x.kind].name[lang === 'de' ? 0 : 1]; n.set(k, (n.get(k) ?? 0) + 1); }
        return [c.name, c.board.name, [...n].map(([k, v]) => `${v} × ${k}`).join(', '), `${c.phases === 3 ? '3 × ' : ''}${c.amps}`, c.cable, c.rcd ? String(c.rcd) : '', c.kind === 'socket' || c.kind === 'feeder' ? '' : `${c.unknown ? '> ' : ''}${f(c.watts, 0)}`, f(c.far), f(c.length), f(c.drop, 2), c.problems.length ? t('prüfen', 'check') : t('im Grenzwert', 'within limits')];
      }),
    },
    points: (() => {
      const list = pointsOf(design, s.devices);
      const sum = SIGNALS.map((k) => list.reduce((n, x) => n + (x.signals[k] ?? 0), 0));
      return {
        title: t('Datenpunkte der Gebäudeautomation', 'Data points of the building automation'), numeric: [2, 3, 4, 5, 6],
        head: [t('Kennz.', 'Tag'), t('Gerät', 'Device'), ...SIGNALS, t('Station, Regler', 'Station, controller')],
        rows: [...list.map((x) => { const v = s.devices.find((q) => q.id === x.id); return [x.tag, v ? DEVICE[v.kind][lang === 'de' ? 0 : 1] : x.name, ...SIGNALS.map((k) => (x.signals[k] ? String(x.signals[k]) : '')), x.to]; }), ...(list.length ? [['', t('Summe', 'Total'), ...sum.map(String), '']] : [])],
      };
    })(),
    cables: {
      title: t('Daten-, Steuer- und Meldeleitungen', 'Data, control and alarm cables'), numeric: [3],
      head: [t('Von', 'From'), t('Nach', 'To'), t('Leitung, Vorschlag', 'Cable, proposal'), t('Länge m', 'Length m'), 'PoE'],
      rows: (electricPlan(design)?.links ?? []).map((l) => [l.hub.name, l.part.name, CABLE[l.net], f(l.length), l.poe ? 'PoE' : '']),
    },
    ac: {
      title: t('Raumklima', 'Room AC'), numeric: [2, 3, 4, 5, 6, 7, 8],
      head: [t('Geschoss', 'Storey'), t('Raum', 'Room'), t('Fläche m²', 'Area m²'), t('Kühllast kW, Schätzung', 'Cooling load kW, estimate'), t('Geräte', 'Units'), t('Kühlleistung kW', 'Cooling kW'), t('Heizleistung kW, Schätzung', 'Heating kW, estimate'), t('Zuluft m³/h', 'Supply air m³/h'), t('Abluft m³/h', 'Extract air m³/h'), t('Raumregler', 'Room controller')],
      rows: (design.building ? acRooms(design.building) : []).map((x) => { const air = airOf(x.room, serviceRules(design.building)); return [x.storey.name, x.room.name, f(x.room.l * x.room.w), f(x.load), String(x.units), x.units ? f(x.cool) : '', x.units ? f(x.heat) : '', f(air.supply, 0), f(air.extract, 0), x.controller ? t('ja', 'yes') : t('fehlt', 'missing')]; }),
    },
    trays: {
      title: t('Kabeltrassen', 'Cable trays'), numeric: [5, 6, 7, 8],
      head: [t('Geschoss', 'Storey'), t('Bezeichnung', 'Name'), t('Bauart', 'Build'), t('System', 'System'), t('Größe mm', 'Size mm'), t('Länge m', 'Length m'), t('Kabel', 'Cables'), t('Füllgrad %, Schätzung', 'Filled %, estimate'), t('Breite nach Füllgrad mm', 'Width by filling mm')],
      rows: traysOf(s).map(({ x, load }) => [design.building!.storeys.find((y) => y.id === x.storey)?.name ?? '', x.name, TRAYS[trayOf(x)].name[lang === 'de' ? 0 : 1], system(design.library, x.sys).code, sizeText(x), f(lengthOf(x)), String(load.cables), f(load.percent, 0), load.width ? String(load.width) : t('mehrere Trassen', 'several trays')]),
    },
    escape: {
      title: t('Rettungswege', 'Escape routes'), numeric: [2, 3],
      head: [t('Geschoss', 'Storey'), t('Raum', 'Room'), t('Länge m', 'Length m'), t('Höchstens m', 'Limit m'), t('Ziel', 'Exit'), t('Eigener Abschnitt', 'Own compartment'), 'Status'],
      rows: escapesOf(s).map((x) => [design.building!.storeys[x.storey]!.name, x.room.name, x.exit ? f(x.length) : '', f(fireRules(design.building).route, 0), x.exit ? `${x.exit.kind === 'outside' ? `${t('ins Freie', 'outside')}, ` : ''}${x.exit.name}` : '', isApart(x.room) ? t('ja', 'yes') : '', !x.exit ? t('kein Weg', 'no way') : x.length > fireRules(design.building).route ? t('zu lang', 'too long') : 'ok']),
    },
    runs: {
      title: t('Trassen und Leitungen', 'Services'), numeric: [5, 6, 7],
      head: [t('Geschoss', 'Storey'), t('Bezeichnung', 'Name'), t('Art', 'Shape'), t('System', 'System'), t('Größe', 'Size'), t('Länge m', 'Length m'), t('Höhe m', 'Height m'), t('Durchfluss', 'Flow'), t('Einheit', 'Unit')],
      rows: runsOf(s).map((x) => { const q = system(design.library, x.sys); const k = lang === 'de' ? 0 : 1; return [design.building!.storeys.find((y) => y.id === x.storey)?.name ?? '', x.name || q.name[k], RUN_SHAPE[x.shape][k], q.code, sizeText(x), f(lengthOf(x)), f(Math.min(...x.pts.map((p) => p[2])), 2), x.flow === undefined ? '' : f(x.flow, 0), x.unit ?? '']; }),
    },
    hangers: {
      title: t('Abhängungen', 'Hangers'), numeric: [2, 3, 4, 5],
      head: [t('Geschoss', 'Storey'), t('Trägt', 'Carries'), t('Leitungen', 'Runs'), t('Traverse m', 'Trapeze m'), t('Stange m', 'Rod m'), t('Last je Stange kg', 'Load per rod kg'), t('Hinweis', 'Note')],
      rows: s.services.hangers.map((h) => [design.building!.storeys[h.storey]?.name ?? '', { pipe: t('Rohre', 'Pipes'), air: t('Luftkanäle', 'Air ducts'), tray: t('Kabelrinnen', 'Cable trays'), busway: t('Stromschiene', 'Busway'), mixed: t('Gemischt', 'Mixed') }[h.family], String(h.carries.length), h.rods.length > 1 ? f(h.width, 2) : '', f(h.rods[0]!.to - h.rods[0]!.from, 2), f(h.kg, 0), h.blocked ? t('kein freier Platz', 'no free place') : '']),
    },
    issues: {
      title: t('Prüfergebnisse', 'Check results'), numeric: [],
      head: [t('Stufe', 'Severity'), t('Befund', 'Finding'), t('Bauteil', 'Component'), t('Vorschlag', 'Suggestion')],
      rows: s.issues.map((i) => { const x = issueText(s, i, lang); return [i.severity === 'error' ? t('Fehler', 'Error') : i.severity === 'warning' ? t('Warnung', 'Warning') : 'Info', x.title, nm(i.target), x.fix]; }),
    },
  };
}

/** Excel-friendly CSV: semicolon and UTF-8 BOM for German, comma for English. */
export function csv(t: Table, lang: Lang): string {
  const sep = lang === 'de' ? ';' : ',';
  // A leading =, +, - or @ would be run as a formula by spreadsheet programs.
  const cell = (v: string) => { const x = /^[=+@\t]|^-(?![\d.,])/.test(v) ? `'${v}` : v; return /["\n;,]/.test(x) ? `"${x.replace(/"/g, '""')}"` : x; };
  return `\ufeff${[t.head, ...t.rows].map((r) => r.map(cell).join(sep)).join('\r\n')}\r\n`;
}

/** Systems of the design with the length of their pipes and the colours of its drawings. */
export function systemTable(s: Solution): { x: Shown; metres: number }[] {
  const metres = new Map<string, number>();
  for (const p of s.net.pipes.values()) { const k = systemId(s.design, p); metres.set(k, (metres.get(k) ?? 0) + (s.hyd.sections.get(p.id)?.length ?? 0)); }
  return usedSystems(s.design, s.net.pipes.values()).map((x) => ({ x, metres: metres.get(x.id)! }));
}

export function reportHtml(s: Solution, project: Project, lang: Lang, svg: string, logos: string[] = [], now = new Date()): string {
  const t = (de: string, en: string) => (lang === 'de' ? de : en);
  const T = tables(s, lang);
  const k = lang === 'de' ? 0 : 1;
  const f = (x: number | null | undefined, d = 1) => fmt(lang, x, d);
  const table = (x: Table) => `<h2>${esc(x.title)}</h2><table><thead><tr>${x.head.map((h, i) => `<th${x.numeric.includes(i) ? ' class=n' : ''}>${esc(h)}</th>`).join('')}</tr></thead><tbody>${x.rows.map((r) => `<tr>${r.map((c, i) => `<td${x.numeric.includes(i) ? ' class=n' : ''}>${esc(c)}</td>`).join('')}</tr>`).join('')}</tbody></table>`;
  const { flows, design } = s;
  const O = overview(s, project, lang);
  const list = (h: string, l: string[]) => `<h2>${esc(h)}</h2><ul>${l.map((x) => `<li>${esc(x)}</li>`).join('')}</ul>`;
  const missing = [...s.hyd.comps.values()].filter((c) => c.dp.value === null).length;
  const facts: [string, string][] = design.building ? O.facts : [
    [t('Gesamtleistung', 'Total load'), `${f(flows.totalKw)} kW`], [t('Erzeugerleistung', 'Generator output'), `${f(design.plant.generatorKw)} kW`],
    [t('Erzeuger Vorlauf / Rücklauf', 'Generator supply / return'), `${f(design.plant.generatorSupplyT)} / ${f(flows.generatorReturnT)} °C`],
    [t('Verteiler Vorlauf / Sammler', 'Header supply / return'), `${f(flows.headerSupplyT)} / ${f(flows.headerReturnT)} °C`],
    [t('Rohrwerkstoff', 'Pipe material'), PIPE_STANDARD[design.rules.material]], [t('Auslegungsgrenzen', 'Sizing limits'), `${design.rules.maxGradient} Pa/m, ${f(design.rules.maxVelocity)} m/s`],
  ];
  return `<!doctype html><html lang="${lang}"><meta charset="utf-8"><title>${esc(project.name)}, ${APP_NAME}</title><style>
@page{size:A4 landscape;margin:14mm}body{font:10.5pt/1.45 system-ui,sans-serif;color:#1b2529;margin:24px;max-width:1100px}h1{font-size:19pt;margin:0}h2{font-size:12.5pt;margin:24px 0 6px;break-after:avoid}
table{border-collapse:collapse;width:100%;font-size:8.8pt}th,td{border-bottom:1px solid #cfd8dc;padding:3px 7px;text-align:left;vertical-align:top}th{border-bottom:1.5px solid #37474f}thead{display:table-header-group}tr{break-inside:avoid}.n{text-align:right;font-variant-numeric:tabular-nums;white-space:nowrap}
footer{margin-top:26px;border-top:1px solid #cfd8dc;padding-top:10px;display:flex;align-items:center;gap:16px;break-inside:avoid}footer img{height:44px}footer img+img{height:64px}.note{border:1px solid #b0bec5;padding:8px 12px;margin:14px 0}svg{max-width:100%;height:auto;max-height:165mm}dl{display:grid;grid-template-columns:max-content 1fr;gap:2px 18px}dt{color:#546e7a}dd{margin:0}</style>
<h1>${esc(project.name)}</h1><p>${t('Berechnungsbericht Heizungsverteiler', 'Heating distributor calculation report')} · ${now.toLocaleString(lang === 'de' ? 'de-DE' : 'en-GB')} · ${t('Revision', 'Revision')} ${project.revisions.length ? project.revisions[project.revisions.length - 1]!.no : t('Arbeitsstand', 'working copy')}</p>
<div class="note">${t('Vorläufige Auslegung, nicht geprüft und nicht freigegeben.', 'Preliminary design, not verified or approved.')} ${missing ? t(`${missing} Druckverluste fehlen; betroffene Förderhöhen sind mit „>“ als Mindestwerte gekennzeichnet.`, `${missing} pressure losses are missing; affected pump heads are marked “>” as minimum values.`) : ''} ${t('Einzelwiderstände beruhen auf allgemeinen ζ-Werten.', 'Local losses use generic ζ values.')}</div>
<dl>${facts.map(([a, b]) => `<dt>${esc(a)}</dt><dd>${esc(b)}</dd>`).join('')}</dl>
${design.building ? design.building.storeys.map((x, i) => (x.rooms.length ? `<h2>${esc(x.name)}</h2>${planSvg(s, i, lang, x.name)}` : '')).join('') + (design.building.roof ? `<h2>${t('Dach', 'Roof')}</h2>${planSvg(s, design.building.storeys.length, lang, t('Dach', 'Roof'))}` : '') : ''}
<h2>${t('Anlagenschema', 'System schematic')}</h2>${svg}
<h2>${t('Systeme und Farben', 'Systems and colours')}</h2><table><thead><tr><th></th><th>Code</th><th>System</th><th>${t('Durchflussstoff nach DIN 2403', 'Medium after DIN 2403')}</th><th class=n>${t('Rohr m', 'Pipe m')}</th><th class=n>${t('AutoCAD-Farbe', 'AutoCAD colour')}</th></tr></thead><tbody>${systemTable(s).map(({ x, metres }) => `<tr><td><svg width="46" height="8"><line x1="0" x2="46" y1="4" y2="4" stroke="${onPaper(x.colour)}" stroke-width="4"${x.dashed ? ' stroke-dasharray="10 4"' : ''}/></svg></td><td>${esc(x.code)}</td><td>${esc(x.name[k])}</td><td>${x.din === undefined ? '' : esc(`${x.din} ${DIN[x.din].name[k]}, ${DIN[x.din].ral}`)}</td><td class=n>${f(metres)}</td><td class=n>${x.aci}</td></tr>`).join('')}</tbody></table><p>${esc(SCHEMES[design.library?.scheme ?? 'drawing'][k])}.</p>
${table(T.pumps)}${table(T.valves)}${curveTables(s, lang).map(table).join('')}${table(T.consumers)}${table(T.issues)}${table(T.sections)}${table(T.bom)}${[T.openings, T.controls, T.ac, T.escape, T.trays, T.runs, T.circuits, T.points, T.cables].map((x) => (x.rows.length ? table(x) : '')).join('')}
${list(t('Zu beachten', 'Points to remember'), O.remember)}${list(t('Mögliche Fehlerquellen', 'Potential error sources'), O.risks)}${list(t('Nächste Schritte', 'Next steps'), O.next)}
<h2>${t('Verfahren', 'Methods')}</h2><p>${t('Heizkurve: Wärmeabgabe proportional zur logarithmischen Übertemperatur hoch n, Heizlast linear über der Außentemperatur. Teillast: alle Verbraucher eines Kreises drosseln gleich. Norm-Außentemperatur, Exponent und Ventilform sind Startwerte, solange nichts eingetragen ist.', 'Heating curve: output proportional to the logarithmic excess temperature to the power of n, heat load linear over the outdoor temperature. Part load: all consumers of a circuit throttle alike. Design outdoor temperature, exponent and valve form are starting values until own values are entered.')} ${t('Rohrreibung: Darcy-Weisbach mit Reibungszahl nach Colebrook-White (laminar 64/Re, Übergang linear zwischen Re 2320 und 4000). Stoffwerte: reines Wasser, Dichte nach Kell, Viskosität nach Vogel, cp = 4,19 kJ/(kg·K). Ventile: Δp = 100 kPa · (V̇/kv)² · ρ/1000. Glykolgemische werden nicht berechnet.', 'Pipe friction: Darcy-Weisbach with the Colebrook-White friction factor (64/Re when laminar, linear transition between Re 2320 and 4000). Fluid: pure water, density after Kell, viscosity after Vogel, cp = 4.19 kJ/(kg·K). Valves: Δp = 100 kPa · (V̇/kv)² · ρ/1000. Glycol mixtures are not calculated.')}</p>
<footer><span>${APP_NAME} ${VERSION}<br>Powered by${logos.length ? '' : ` ${POWERED_BY}`}</span>${logos.map((x) => `<img src="${esc(x)}" alt="">`).join('')}</footer></html>`;
}
