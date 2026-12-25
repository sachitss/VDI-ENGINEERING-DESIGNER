import { useMemo, useState, type ReactNode } from 'react';
import { frameOf, ROOF_ID, roofLevel } from '../core/building';
import { unitsOf } from '../core/cascade';
import { ratingOf, roofOf } from '../core/roof';
import { ROOF_LEAST, roofPlant, type RoofLeft, type RoofParts } from '../core/roofPlant';
import type { Solution } from '../core/engine';
import type { AcLeft } from '../core/roomAc';
import { OFFICE, OFFICE_LIMITS, officeBuilding, type OfficeOptions, type OfficeResult } from '../core/office';
import type { P3, RunShape, ServiceRules, ServiceRun, Storey } from '../core/model';
import { PIPE_SIZES } from '../core/pipes';
import { editRuns, editServiceRules, lengthOf, massOf, removeRuns, removeTrade, RUN_SHAPE, RUN_SYSTEMS, serviceRules, shiftRuns, sizeText, steelSize, tradeOf } from '../core/services';
import { planRisers, planStorey, type Left, type ServicePart } from '../core/servicesPlan';
import { system } from '../core/systems';
import { fmt } from '../i18n';
import { TRAY_TYPES, trayOf, TRAYS } from '../core/trays';
import { ClimatePanel, FirePanel, TrayPanel } from './Planning';
import { useApp, type RunSpec } from './context';
import { Dialog } from './Dialog';
import { Badge, Check, Num, Pick, Row, Text } from './fields';
import { Fold } from './ProductData';

const SHAPES = Object.keys(RUN_SHAPE) as RunShape[];
/** Sizes that a new run starts with, own values. */
export const RUN_START: RunSpec = { shape: 'pipe', sys: 'PWC', size: [42.4, 42.4], dn: 32, z: 0 };
const FIRST: Record<RunShape, [number, number]> = { pipe: [42.4, 42.4], round: [160, 160], duct: [400, 250], tray: [300, 60], busway: [150, 100] };
/** Usual layer below the ceiling, m from the slab. */
const LAYER: Record<RunShape, number> = { pipe: 0.35, round: 0.3, duct: 0.3, tray: 0.65, busway: 0.65 };
export const heightFor = (s: Storey, x: RunSpec): number => x.z || Math.round((s.height - LAYER[x.shape]) * 100) / 100;
const sizeOptions = (shape: RunShape): readonly (readonly [string, string])[] => (shape === 'pipe' ? PIPE_SIZES.steel.map((p) => [`dn${p.dn}`, `DN ${p.dn}`] as const) : shape === 'round' ? [100, 125, 160, 200, 250, 315, 400].map((v) => [`${v}x${v}`, `Ø ${v} mm`] as const)
  : (shape === 'duct' ? [[200, 150], [250, 200], [300, 200], [400, 200], [400, 250], [500, 250], [600, 300], [800, 400], [1000, 500], [1200, 700]] : shape === 'tray' ? [[100, 60], [200, 60], [300, 60], [400, 60], [500, 110]] : [[150, 100], [200, 130]]).map(([w, h]) => [`${w}x${h}`, `${w} × ${h} mm`] as const));
const sizeFrom = (v: string): Partial<Pick<ServiceRun, 'size' | 'dn'>> => (v.startsWith('dn') ? { dn: Number(v.slice(2)), size: steelSize(Number(v.slice(2))) } : { dn: undefined, size: v.split('x').map(Number) as [number, number] });
const sizeKey = (x: Pick<ServiceRun, 'shape' | 'size' | 'dn'>) => (x.shape === 'pipe' ? `dn${x.dn}` : `${x.size[0]}x${x.size[1]}`);
const withOwn = (list: readonly (readonly [string, string])[], x: Pick<ServiceRun, 'shape' | 'size' | 'dn'>) => (list.some(([k]) => k === sizeKey(x)) ? list : [[sizeKey(x), sizeText(x)] as const, ...list]);

/** Shape, system and size of the run that is drawn next, in the ribbon. */
export function RunFields() {
  const { sol, lang, t, drawing, setDrawing } = useApp();
  const k = lang === 'de' ? 0 : 1;
  const x = drawing.run;
  const set = (p: Partial<RunSpec>) => setDrawing({ run: { ...x, ...p } });
  const shape = (s: RunShape) => set({ shape: s, sys: RUN_SYSTEMS[s][s === 'pipe' ? 1 : 0]!, size: FIRST[s], dn: s === 'pipe' ? 32 : 0 });
  const label = (id: string) => { const q = system(sol.design.library, id); return `${q.code}  ${q.name[k]}`; };
  return <div className="rfields two">
    <label>{t('Art', 'Shape')} <select aria-label={t('Art der Leitung', 'Shape of the run')} value={x.shape} onChange={(e) => shape(e.target.value as RunShape)}>{SHAPES.map((s) => <option key={s} value={s}>{RUN_SHAPE[s][k]}</option>)}</select> <select aria-label={t('Größe der Leitung', 'Size of the run')} value={sizeKey(x)} onChange={(e) => { const q = sizeFrom(e.target.value); set({ size: q.size!, dn: q.dn ?? 0 }); }}>{sizeOptions(x.shape).map(([v, l]) => <option key={v} value={v}>{l}</option>)}</select></label>
    <label>{t('System', 'System')} <select aria-label={t('System der Leitung', 'System of the run')} style={{ maxWidth: 170 }} value={x.sys} onChange={(e) => set({ sys: e.target.value })}>{RUN_SYSTEMS[x.shape].map((s) => <option key={s} value={s}>{label(s)}</option>)}</select> {t('Höhe', 'Height')} <input aria-label={t('Höhe der Achse über dem Fußboden, leer = unter der Decke', 'Height of the axis above the floor, empty = below the ceiling')} style={{ width: 52 }} inputMode="decimal" placeholder={t('Decke', 'ceiling')} defaultValue={x.z || ''} key={x.shape} onChange={(e) => { const v = Number(e.target.value.replace(',', '.')); set({ z: v > 0 && v < 20 ? v : 0 }); }} /> m</label>
  </div>;
}

const PART: Record<ServicePart, [string, string]> = { air: ['Lüftung: Kanäle, Anschlüsse, Auslässe', 'Air: ducts, branches, outlets'], fire: ['Sprinkler: Hauptleitung, Stränge, Köpfe', 'Sprinklers: main, branches, heads'], tray: ['Kabelrinnen: Starkstrom und Daten getrennt', 'Cable trays: power and data apart'], water: ['Wasser: Kaltwasser und Schmutzwasser der WCs', 'Water: cold water and waste of the restrooms'] };
const WHY: Record<Left | AcLeft | 'fireNoPlace', [string, string]> = {
  noCorridor: ['kein Flur: die Trassen folgen einem Raum mit der Nutzung Flur', 'no corridor: the runs follow a room used as hall'], narrow: ['Flur schmaler als 2,2 m', 'corridor narrower than 2.2 m'], low: ['Raum zu niedrig für die Schichten', 'room too low for the layers'],
  fireNoPlace: ['kein freier Platz für ein Teil des Brandschutzes', 'no free place for a fire safety part'], acNoRoute: ['Raumklimagerät ohne Leitungsweg im Flur', 'room AC unit without a pipe way in the corridor'], acNoPlace: ['kein freier Platz für das Raumklimagerät', 'no free place for the room AC unit'], acNoDrain: ['Kondensat ohne Anschluss an das Abwasser', 'condensate without connection to the waste water'], acNoRoof: ['Kältemittelleitungen auf das Dach fehlen', 'refrigerant pipes to the roof are missing'],
  noShaft: ['kein Schacht am Flur: Trassen enden im Flur', 'no shaft beside the corridor: runs end in the corridor'], dry: ['ohne Sprinkler, weil Wasser dort schadet', 'no sprinklers because water does harm there'], away: ['liegt nicht am Flur', 'is not beside the corridor'], noWall: ['keine freie Wand für die Leitung', 'no free wall for the pipe'],
};
/** What the automatic layout could not do, in words. */
export const leftText = (left: { why: string; room: string }[], lang: 'de' | 'en') => [...new Set(left.map((x) => x.why))].map((w) => `${[...new Set(left.filter((x) => x.why === w).map((x) => x.room))].slice(0, 4).join(', ')}: ${WHY[w as Left]?.[lang === 'de' ? 0 : 1] ?? ROOF_WHY[w as RoofLeft]?.[lang === 'de' ? 0 : 1] ?? w}`.replace(/^: /, '')).join('\n');

/** Properties of runs, hangers and passages, and the manager of all of them. Null for anything else. */
export function serviceProps(sol: Solution, id: string): (() => ReactNode) | null {
  if (!sol.design.building) return null;
  if (id === 'services') return () => <Manager />;
  if (id === 'roofplant') return () => <RoofPlantProps />;
  if (id === 'hvac') return () => <ClimatePanel />;
  if (id === 'trays') return () => <TrayPanel />;
  if (id === 'firesafe') return () => <FirePanel />;
  if (sol.design.building.services?.runs.some((x) => x.id === id)) return () => <RunProps ids={[id]} />;
  if (sol.services.hangers.some((x) => x.id === id)) return () => <HangerProps id={id} />;
  if (sol.services.seals.some((x) => x.id === id)) return () => <SealProps id={id} />;
  return null;
}

const ROOF_WHY: Record<RoofLeft, [string, string]> = {
  roofSmall: [`Automatisch erst ab ${ROOF_LEAST[0]} × ${ROOF_LEAST[1]} m Flachdach; auf kleineren Dächern einzeln platzieren`, `automatic only from a flat roof of ${ROOF_LEAST[0]} × ${ROOF_LEAST[1]} m; place the parts one by one on smaller roofs`],
  roofNoUnits: ['keine Außeneinheit im Projekt', 'no outdoor unit in the project'], roofNoDucts: ['Zuluft und Abluft im obersten Geschoss und Steigkanäle fehlen', 'supply and extract air on the top storey and risers are missing'],
  roofNoTank: ['Kollektoren brauchen einen Warmwasserspeicher', 'collectors need a hot water tank'], roofFull: ['nicht alles passt auf das Dach', 'not everything fits on the roof'],
  acNoRoute: ['Raumklimagerät ohne Leitungsweg im Flur', 'room AC unit without a pipe way in the corridor'], acNoPlace: ['kein freier Platz für das Raumklimagerät', 'no free place for the room AC unit'],
  acNoDrain: ['Kondensat ohne Anschluss an das Abwasser', 'condensate without connection to the waste water'], acNoRoof: ['Kältemittelleitungen auf das Dach fehlen', 'refrigerant pipes to the roof are missing'],
};
/** Heat pumps, air handling unit, collectors and PV on a flat roof. */
function RoofPlantProps() {
  const { sol, lang, t, change } = useApp();
  const k = lang === 'de' ? 0 : 1;
  const d = sol.design;
  const b = d.building!;
  const roof = roofOf(d);
  const [want, setWant] = useState<RoofParts>({ units: true, air: true, ac: true, pv: true, thermal: true });
  const [note, setNote] = useState('');
  const air = (b.fixtures ?? []).filter((x) => x.kind === 'airUnit' && x.storey === ROOF_ID);
  const of = (kind: 'pv' | 'thermal') => roof?.solar.filter((x) => x.field.kind === kind) ?? [];
  const has: Record<keyof RoofParts, boolean> = { units: !!b.outdoor?.roof, air: air.length > 0, ac: (b.fixtures ?? []).some((x) => x.kind === 'acOutdoor' && x.storey === ROOF_ID), pv: of('pv').length > 0, thermal: of('thermal').length > 0 };
  const label: Record<keyof RoofParts, [string, string]> = { units: ['Außeneinheiten der Wärmepumpen in einer Reihe', 'Outdoor units of the heat pumps in one row'], air: ['Lüftungsgerät am Schachtkopf mit Steigkanälen', 'Air handling unit at the shaft head with risers'], ac: ['Außeneinheiten der Raumklimageräte, je Geschoss eine', 'Outdoor units of the room AC, one for each storey'], pv: ['PV auf den freien Flächen', 'PV on the free areas'], thermal: ['Kollektoren mit Anschluss an den Speicher', 'Collectors connected to the tank'] };
  const parts = Object.keys(label) as (keyof RoofParts)[];
  const lay = () => {
    const r = roofPlant(d, lang, Object.fromEntries(parts.map((p) => [p, want[p] && !has[p]])) as unknown as RoofParts);
    if (r.design !== d) change(r.design);
    setNote(r.left.length ? r.left.map((x) => ROOF_WHY[x][k]).join('; ') : t('Dach belegt.', 'Roof laid out.'));
  };
  const flow = (sys: string) => (b.services?.runs ?? []).filter((x) => x.sys === sys && x.shape === 'duct' && air.length && x.pts.some((p) => p[2] > 1 && frameOf(b).levels[b.storeys.findIndex((s) => s.id === x.storey)]! + p[2] > (roofLevel(b) ?? Infinity))).reduce((m, x) => m + (x.flow ?? 0), 0);
  const kwp = of('pv').reduce((m, x) => m + (ratingOf(x) ?? 0), 0);
  const feet = sol.extras.filter((x) => x.tag === 'roof-foot').length;
  if (b.roof?.type !== 'flat') return <div className="scroll"><section><h2>{t('Technik auf dem Dach', 'Equipment on the roof')}</h2><p className="muted">{t('Dafür braucht das Gebäude ein Flachdach.', 'This needs a flat roof.')}</p></section></div>;
  return <div className="scroll"><section><h2>{t('Technik auf dem Dach', 'Equipment on the roof')}</h2>
    <Row label={t('Wärmepumpen', 'Heat pumps')}>{has.units ? `${unitsOf(d)} × ${fmt(lang, d.plant.generatorKw, 1)} kW` : '–'}</Row>
    <Row label={t('Dach-Lüftungsgerät', 'Roof air handling unit')}>{air.length ? `${fmt(lang, flow('ZUL'), 0)} / ${fmt(lang, flow('ABL'), 0)} m³/h` : '–'}</Row>
    <Row label={t('Photovoltaik', 'Photovoltaics')}>{has.pv ? `${of('pv').reduce((m, x) => m + x.count, 0)} ${t('Module', 'modules')}, ${fmt(lang, kwp, 1)} kWp` : '–'}</Row>
    <Row label={t('Kollektoren', 'Collectors')}>{has.thermal ? `${of('thermal').reduce((m, x) => m + x.count, 0)}, ${fmt(lang, of('thermal').reduce((m, x) => m + x.area, 0), 1)} m²` : '–'}</Row>
    <Row label={t('Dachstützen, Laufwege', 'Roof supports, walkways')}>{feet}, {b.roof.walks?.length ?? 0}</Row>
  </section>
  <section>{parts.map((p) => <Check key={p} label={`${label[p][k]}${has[p] ? ` · ${t('geplant', 'planned')}` : ''}`} checked={want[p] || has[p]} onChange={(v) => setWant({ ...want, [p]: v })} />)}
    <div className="addrow"><button className="primary" disabled={parts.every((p) => has[p] || !want[p])} onClick={lay}>{t('Dach belegen', 'Lay out the roof')}</button></div>
    {note && <div className="note" role="status">{note}</div>}
    <p className="muted">{t('Setzt einen Schachtkopf über die Steigleitungen, hält Laufwege frei und führt die Leitungen durch den Schacht in den Technikraum. Geräte und Felder lassen sich im Dachplan ziehen. Lasten, Wind, Schall und Absturzsicherung gehören in die Fachplanung.', 'Puts a shaft head over the risers, keeps walkways free and takes the pipes through the shaft to the plant room. Units and fields can be dragged in the roof plan. Loads, wind, noise and fall protection belong to the specialist planners.')}</p>
  </section></div>;
}

/** Automatic layout, rules and totals. */
function Manager() {
  const { sol, lang, t, change, storey, setStorey } = useApp();
  const k = lang === 'de' ? 0 : 1;
  const d = sol.design;
  const b = d.building!;
  const s = b.storeys[Math.min(storey, b.storeys.length - 1)]!;
  const runs = b.services?.runs ?? [];
  const has = (p: ServicePart) => runs.some((x) => x.storey === s.id && tradeOf(x) === p);
  const [want, setWant] = useState<Record<ServicePart, boolean>>({ air: true, fire: true, tray: true, water: true });
  const [note, setNote] = useState('');
  const rules = serviceRules(b);
  const rule = (p: Partial<ServiceRules>) => change(editServiceRules(d, p));
  const open = (Object.keys(PART) as ServicePart[]).filter((p) => want[p] && !has(p));
  const plan = () => {
    const r = planStorey(d, s.id, open, lang);
    if (!r) return;
    if (r.runs || r.parts) change(r.design);
    setNote([`${s.name}: ${t(`${r.runs} Leitungen und ${r.parts} Teile gesetzt`, `${r.runs} runs and ${r.parts} parts placed`)}${r.heads ? t(`, davon ${r.heads} Sprinkler`, `, ${r.heads} of them sprinklers`) : ''}${r.flow ? t(`, Luftstrom ${fmt(lang, r.flow, 0)} m³/h`, `, air flow ${fmt(lang, r.flow, 0)} m³/h`) : ''}.`, leftText(r.left, lang)].filter(Boolean).join('\n'));
  };
  const rise = () => { const r = planRisers(d, lang); if (r?.runs) change(r.design); setNote(r?.runs ? t(`${r.runs} Steigleitungen gesetzt.`, `${r.runs} risers placed.`) : t('Keine Steigleitung: Ein Schacht und Trassen auf mindestens zwei Geschossen sind nötig.', 'No riser: a shaft and runs on at least two storeys are needed.')); };
  const sum = useMemo(() => {
    const m = new Map<string, { name: string; length: number; n: number; ids: string[] }>();
    for (const x of runs) { const q = system(d.library, x.sys); const key = `${x.shape} ${x.sys}`; const e = m.get(key) ?? { name: `${RUN_SHAPE[x.shape][k]}, ${q.name[k]}`, length: 0, n: 0, ids: [] }; e.length += lengthOf(x); e.n++; e.ids.push(x.id); m.set(key, e); }
    return [...m.values()].sort((p, q) => q.length - p.length);
  }, [runs, d.library, k]);
  const { pick } = useApp();
  const { hangers, seals } = sol.services;
  return <div className="scroll"><section><h2>{t('Trassen und Lüftung', 'Services')}</h2>
    <Row label={t('Leitungen im Gebäude', 'Runs in the building')}>{runs.length}</Row>
    <Row label={t('Abhängungen', 'Hangers')}>{hangers.length}{hangers.some((x) => x.blocked) && ` (${hangers.filter((x) => x.blocked).length} ${t('ohne freien Platz', 'without a free place')})`}</Row>
    <Row label={t('Durchführungen', 'Passages')}>{seals.filter((x) => x.through === 'wall').length} {t('Wand', 'wall')}, {seals.filter((x) => x.through === 'floor').length} {t('Decke', 'slab')}</Row>
  </section>
  <Fold id="svauto" title={t('Automatisch verlegen', 'Automatic layout')} open>
    <Pick label={t('Geschoss', 'Storey')} value={s.id} options={b.storeys.map((x) => [x.id, x.name] as const)} onChange={(v) => setStorey(b.storeys.findIndex((x) => x.id === v))} />
    {(Object.keys(PART) as ServicePart[]).map((p) => <div key={p} className="row"><Check label={`${PART[p][k]}${has(p) ? ` · ${t('geplant', 'planned')}` : ''}`} checked={want[p] || has(p)} onChange={(v) => setWant({ ...want, [p]: v })} />{has(p) && <button className="link" onClick={() => change(removeTrade(d, s.id, p))}>{t('Entfernen', 'Remove')}</button>}</div>)}
    <div className="addrow"><button className="primary" disabled={!open.length} onClick={plan}>{t('Geschoss planen', 'Plan storey')}</button><button onClick={rise}>{t('Steigleitungen', 'Risers')}</button></div>
    {note && <div className="note" role="status" style={{ whiteSpace: 'pre-line' }}>{note}</div>}
    <p className="muted">{t('Die Trassen liegen im Flur in Schichten übereinander: Kanäle oben, Querungen darunter, Kabelrinnen unten. Jedes Gewerk hat eigene Traversen.', 'The runs lie in the corridor in layers: ducts on top, crossings below, cable trays at the bottom. Each trade has its own trapezes.')}</p>
  </Fold>
  <Fold id="svrules" title={t('Regeln', 'Rules')} open>
    <div className="grid2">
      <Num label={t('Abhängung Rohr höchstens', 'Pipe hanger every')} unit="m" value={rules.pipeSpan} min={0.5} max={6} onChange={(v) => rule({ pipeSpan: v! })} />
      <Num label={t('Abhängung Kanal höchstens', 'Duct hanger every')} unit="m" value={rules.ductSpan} min={0.5} max={6} onChange={(v) => rule({ ductSpan: v! })} />
      <Num label={t('Abhängung Rinne höchstens', 'Tray hanger every')} unit="m" value={rules.traySpan} min={0.5} max={6} onChange={(v) => rule({ traySpan: v! })} />
      <Num label={t('Traverse höchstens', 'Widest trapeze')} unit="m" value={rules.trapeze} min={0.3} max={3} onChange={(v) => rule({ trapeze: v! })} />
      <Num label={t('Last je Stange höchstens', 'Load per rod up to')} unit="kg" value={rules.rodKg} min={5} max={2000} onChange={(v) => rule({ rodKg: v! })} />
      <Num label={t('Fläche je Sprinkler', 'Area per sprinkler')} unit="m²" value={rules.headArea} min={4} max={25} onChange={(v) => rule({ headArea: v! })} />
      <Num label={t('Abstand der Sprinkler', 'Sprinkler distance')} unit="m" value={rules.headGap} min={2} max={6} onChange={(v) => rule({ headGap: v! })} />
      <Num label={t('Sprinkler zur Wand', 'Sprinkler to wall')} unit="m" value={rules.headWall} min={0.5} max={3} onChange={(v) => rule({ headWall: v! })} />
      <Num label={t('Luft im Hauptkanal', 'Air speed in mains')} unit="m/s" value={rules.mainSpeed} min={1} max={15} onChange={(v) => rule({ mainSpeed: v! })} />
      <Num label={t('Luft im Abzweig', 'Air speed in branches')} unit="m/s" value={rules.branchSpeed} min={1} max={10} onChange={(v) => rule({ branchSpeed: v! })} />
      <Num label={t('Außenluft je Person', 'Outdoor air per person')} unit="m³/h" value={rules.airPerson} min={10} max={100} onChange={(v) => rule({ airPerson: v! })} />
      <Num label={t('Rinne Starkstrom zu Daten', 'Power tray to data tray')} unit="m" value={rules.trayGap} min={0} max={1} onChange={(v) => rule({ trayGap: v! })} />
    </div>
    <Check label={t('Abhängungen planen', 'Plan hangers')} checked={rules.hangers} onChange={(hangers) => rule({ hangers })} />
    <Check label={t('Rohre beschriften, mit Fließrichtung', 'Label pipes, with flow direction')} checked={rules.labels} onChange={(labels) => rule({ labels })} />
    <Check label={t('Rohre und Rinnen gemeinsam an einer Traverse', 'Pipes and trays together on one trapeze')} checked={rules.mixed} onChange={(mixed) => rule({ mixed })} />
    <p className="muted">{t('Alle Werte sind eigene Startwerte des Programms, keine Normwerte. Die Fachplanung legt sie für das Projekt fest. Neue Werte für Luft und Sprinkler gelten ab der nächsten automatischen Planung.', 'All values are own starting values of the program, not values of a standard. The specialist sets them for the project. New values for air and sprinklers apply from the next automatic layout.')}</p>
  </Fold>
  <Fold id="svsum" title={t('Längen', 'Lengths')} open>{sum.map((x) => <Row key={x.name} label={x.name}><button className="link" title={t('Alle auswählen', 'Select all')} onClick={() => pick(x.ids)}>{fmt(lang, x.length, 0)} m</button></Row>)}{!sum.length && <p className="muted">{t('Noch keine Leitung.', 'No run yet.')}</p>}</Fold></div>;
}

/** One run, or several that take the same size, system and height. */
export function RunProps({ ids }: { ids: string[] }) {
  const { sol, lang, t, change, select, pick } = useApp();
  const k = lang === 'de' ? 0 : 1;
  const d = sol.design;
  const b = d.building!;
  const list = b.services!.runs.filter((x) => ids.includes(x.id));
  const [lift, setLift] = useState(0);
  const x = list[0];
  if (!x) return null;
  const set = (p: Partial<Omit<ServiceRun, 'id'>>) => change(editRuns(d, ids, p));
  const one = list.length === 1;
  const shift = (by: P3) => change(shiftRuns(d, ids, by));
  const point = (i: number, a: 0 | 1 | 2, v: number) => set({ pts: x.pts.map((p, n): P3 => (n === i ? [a === 0 ? v : p[0], a === 1 ? v : p[1], a === 2 ? v : p[2]] : p)) });
  const area = x.shape === 'round' ? Math.PI * (x.size[0] / 2000) ** 2 : (x.size[0] * x.size[1]) / 1e6;
  const s = b.storeys.find((q) => q.id === x.storey);
  const carried = sol.services.hangers.filter((h) => h.carries.some((c) => ids.includes(c)));
  return <div className="scroll"><section><h2>{one ? x.name || system(d.library, x.sys).name[k] : t(`${list.length} Leitungen`, `${list.length} runs`)}</h2>
    {one && <Text label={t('Name', 'Name')} value={x.name} onChange={(name) => set({ name: name.trim() })} />}
    <Row label={t('Art', 'Shape')}>{RUN_SHAPE[x.shape][k]}</Row>
    {s && one && <Row label={t('Geschoss', 'Storey')}><button className="link" onClick={() => select(s.id)}>{s.name}</button></Row>}
    {list.every((q) => q.shape === x.shape) && <>
      <Pick label={t('System', 'System')} value={x.sys} options={RUN_SYSTEMS[x.shape].map((q) => { const y = system(d.library, q); return [q, `${y.code}  ${y.name[k]}`] as const; })} onChange={(sys) => set({ sys })} />
      <Pick label={t('Größe', 'Size')} value={sizeKey(x)} options={withOwn(sizeOptions(x.shape), x)} onChange={(v) => set(sizeFrom(v))} />
      {x.shape === 'tray' && <Pick label={t('Bauart', 'Build')} value={trayOf(x)} options={TRAY_TYPES.map((q) => [q, TRAYS[q].name[k]] as const)} onChange={(tray) => set({ tray })} />}
      {(x.shape === 'duct' || x.shape === 'tray') && <div className="grid2"><Num label={t('Breite', 'Width')} unit="mm" value={x.size[0]} min={50} max={3000} onChange={(v) => set({ size: [v!, x.size[1]] })} /><Num label={t('Höhe', 'Height')} unit="mm" value={x.size[1]} min={30} max={2000} onChange={(v) => set({ size: [x.size[0], v!] })} /></div>}
      {x.shape !== 'tray' && x.shape !== 'busway' && <Num label={t('Dämmung', 'Insulation')} unit="mm" value={x.insulation ?? 0} max={200} onChange={(v) => set({ insulation: v || undefined })} />}
    </>}
    <Row label={t('Länge', 'Length')}>{fmt(lang, list.reduce((a, q) => a + lengthOf(q), 0), 1)} m</Row>
    <Row label={t('Masse mit Füllung', 'Mass with contents')}>{fmt(lang, list.reduce((a, q) => a + lengthOf(q) * massOf(q), 0), 0)} kg <Badge q="estimate" /></Row>
    {one && x.flow !== undefined && <Row label={t('Durchfluss', 'Flow')}>{fmt(lang, x.flow, 0)} {x.unit}</Row>}
    {one && x.flow !== undefined && (x.shape === 'duct' || x.shape === 'round') && <Row label={t('Luftgeschwindigkeit', 'Air speed')}>{fmt(lang, x.flow / 3600 / area, 1)} m/s <Badge q="calculated" /></Row>}
    <Row label={t('Abhängungen', 'Hangers')}>{carried.length > 0 ? <button className="link" onClick={() => pick(carried.map((h) => h.id))}>{carried.length}</button> : 0}</Row>
    <Check label={t('Abhängungen für diese Leitung', 'Hangers for this run')} checked={x.hang !== false} onChange={(v) => set({ hang: v ? undefined : false })} />
  </section>
  <Fold id="runmove" title={t('Verschieben', 'Move')} open>
    <div className="grid2"><Num label={t('Schritt', 'Step')} unit="m" value={lift || 0.1} min={0.01} max={20} onChange={(v) => setLift(v!)} /></div>
    <div className="addrow">{([['← ', -1, 0, 0], ['→ ', 1, 0, 0], ['↑ ', 0, -1, 0], ['↓ ', 0, 1, 0]] as const).map(([l, dx, dy]) => <button key={l} aria-label={{ '← ': t('Nach links', 'To the left'), '→ ': t('Nach rechts', 'To the right'), '↑ ': t('Im Plan nach oben', 'Up in the plan'), '↓ ': t('Im Plan nach unten', 'Down in the plan') }[l]} onClick={() => shift([dx * (lift || 0.1), dy * (lift || 0.1), 0])}>{l}</button>)}<button onClick={() => shift([0, 0, lift || 0.1])}>{t('Höher', 'Higher')}</button><button onClick={() => shift([0, 0, -(lift || 0.1)])}>{t('Tiefer', 'Lower')}</button></div>
    <p className="muted">{t('Im Grundriss lässt sich eine Leitung auch ziehen. Abhängungen, Beschriftung und Durchführungen folgen.', 'In the floor plan a run can also be dragged. Hangers, labels and passages follow.')}</p>
  </Fold>
  {one && <Fold id="runpts" title={t('Punkte', 'Points')} note={`${x.pts.length}`}><table className="pairs"><thead><tr><th>#</th><th>x</th><th>y</th><th>{t('Höhe', 'Height')}</th></tr></thead><tbody>{x.pts.map((p, i) => <tr key={i}><td>{i + 1}</td>{([0, 1, 2] as const).map((a) => <td key={a}><Num label={`${i + 1} ${'xyz'[a]}`} unit="m" value={p[a]} min={-20} max={200} onChange={(v) => point(i, a, v!)} /></td>)}</tr>)}</tbody></table></Fold>}
  <section><button className="danger" onClick={() => { change(removeRuns(d, ids)); select(null); }}>{t('Löschen', 'Delete')}</button></section></div>;
}

function HangerProps({ id }: { id: string }) {
  const { sol, lang, t, select } = useApp();
  const h = sol.services.hangers.find((x) => x.id === id)!;
  const rules = serviceRules(sol.design.building);
  const name = (q: string) => { const x = sol.design.building!.services!.runs.find((r) => r.id === q); return x ? `${x.name || system(sol.design.library, x.sys).code} ${sizeText(x)}` : t('Heizungsrohr', 'Heating pipe'); };
  return <div className="scroll"><section><h2>{sol.extras.find((x) => x.id === id)?.name[lang === 'de' ? 0 : 1]}</h2>
    {h.blocked && <div className="note error"><b>{t('Trifft auf ein anderes Teil', 'Meets another part')}</b>{t('Leitung verschieben oder die Traverse von Hand lösen.', 'Move the run or solve the trapeze by hand.')}</div>}
    <Row label={t('Gewindestangen', 'Threaded rods')}>{h.rods.length} × M10, {fmt(lang, h.rods[0]!.to - h.rods[0]!.from, 2)} m</Row>
    {h.rods.length > 1 && <Row label={t('Traverse', 'Trapeze')}>{fmt(lang, h.width, 2)} m</Row>}
    <Row label={t('Unterkante über dem Fußboden', 'Lower edge above the floor')}>{fmt(lang, h.at[2] - frameOf(sol.design.building!).levels[h.storey]!, 2)} m</Row>
    <Row label={t('Last je Stange', 'Load per rod')}>{fmt(lang, h.kg, 0)} kg {h.kg > rules.rodKg ? t('über dem Grenzwert', 'above the limit') : ''} <Badge q="estimate" /></Row>
  </section>
  <Fold id="carries" title={t('Trägt', 'Carries')} note={`${h.carries.length}`} open>{h.carries.map((q) => <Row key={q} label={name(q)}><button className="link" onClick={() => select(q)}>{t('zeigen', 'show')}</button></Row>)}</Fold>
  <section><p className="muted">{t('Vorschlag nach den Regeln des Projekts, kein statischer Nachweis. Stange M10, Schiene und Dübel sind Platzhalter ohne Produkt.', 'Proposal after the rules of the project, no structural proof. Rod M10, channel and anchors are placeholders without a product.')}</p></section></div>;
}

function SealProps({ id }: { id: string }) {
  const { sol, t, select } = useApp();
  const x = sol.services.seals.find((q) => q.id === id)!;
  return <div className="scroll"><section><h2>{x.through === 'wall' ? t('Wanddurchführung', 'Wall passage') : t('Deckendurchführung', 'Slab passage')}</h2><Row label={t('Größe', 'Size')}>{x.spec}</Row><button className="link" onClick={() => select(x.run)}>{t('Leitung zeigen', 'Show the run')}</button></section></div>;
}

/** Starts an office building as a new project. */
export function OfficeDialog({ onClose, onMake }: { onClose: () => void; onMake: (r: OfficeResult, name: string, keep: boolean) => void }) {
  const { lang, t, project } = useApp();
  const drawn = project.design.underlays?.length ?? 0;
  const [keep, setKeep] = useState(true);
  const [o, setO] = useState<OfficeOptions>(OFFICE);
  const [name, setName] = useState(() => t('Bürogebäude', 'Office building'));
  const [busy, setBusy] = useState(false);
  const set = (p: Partial<OfficeOptions>) => setO({ ...o, ...p });
  const L = OFFICE_LIMITS;
  const make = () => { setBusy(true); setTimeout(() => { try { onMake(officeBuilding(lang, o), name.trim() || t('Bürogebäude', 'Office building'), keep && drawn > 0); } finally { setBusy(false); } }, 60); };
  const top = 4.35 + (o.floors - 1) * 3.6;
  return <Dialog id="office" cls="backup" title={t('Neues Bürogebäude', 'New office building')} onClose={onClose}>
    <div className="scroll office">
      <Text label={t('Projektname', 'Project name')} value={name} onChange={setName} />
      <div className="grid3">
        <Num label={t('Obergeschosse', 'Upper floors')} value={o.floors} min={L.floors[0]} max={L.floors[1]} onChange={(v) => set({ floors: Math.round(v!) })} />
        <Num label={t('Raster der Büros', 'Office module')} unit="m" value={o.module} min={L.module[0]} max={L.module[1]} onChange={(v) => set({ module: v! })} />
        <Num label={t('Wärmepumpen in Kaskade', 'Heat pumps in cascade')} value={o.units} min={L.units[0]} max={L.units[1]} onChange={(v) => set({ units: Math.round(v!) })} />
      </div>
      <Check label={t('Heizung: 24 Zonen Fußbodenheizung im Erdgeschoss, Heizkörper in den WCs', 'Heating: 24 zones of floor heating on the ground floor, radiators in the restrooms')} checked={o.heating} onChange={(heating) => set({ heating })} />
      <Check label={t('Trassen: Lüftung, Sprinkler, Kabelrinnen, Wasser, mit Abhängungen', 'Services: air, sprinklers, cable trays, water, with hangers')} checked={o.services} onChange={(services) => set({ services })} />
      <Check label={t('Raumklima: Geräte und Raumregler nach Fläche und Nutzung der Räume', 'Room AC: units and room controllers sized by area and use of the rooms')} checked={o.cooling} onChange={(cooling) => set({ cooling })} />
      <Check label={t('Brandschutz: Abschnitte, Rettungswege, Brandschutzklappen, Zeichen und Sicherheitsleuchten', 'Fire safety: compartments, escape routes, fire dampers, signs and emergency lights')} checked={o.fire} onChange={(fire) => set({ fire })} />
      <Check label={t('Einrichtung: Tische, Stühle, Regale', 'Furniture: desks, chairs, racks')} checked={o.furniture} onChange={(furniture) => set({ furniture })} />
      <Check label={t('Dach: Wärmepumpen, zweites Lüftungsgerät, PV und Kollektoren mit Laufwegen', 'Roof: heat pumps, second air handling unit, PV and collectors with walkways')} checked={o.roof} onChange={(roof) => set({ roof })} />
      {drawn > 0 && <Check label={t('Importierte Zeichnung unter das Erdgeschoss übernehmen', 'Keep the imported drawing under the ground floor')} checked={keep} onChange={setKeep} />}
      <ul className="muted">
        <li>{t('Untergeschoss: Tiefgarage, Lager, Verpackung, Technikraum Heizung, Lüftungszentrale, Löschanlage, Elektro', 'Basement: underground parking, storage, packing area, heating plant, HVAC room, fire safety room, electrical room')}</li>
        <li>{t('Erdgeschoss: Konferenzsaal, Empfang, Büros, Technikraum, Serverraum, getrennte WCs', 'Ground floor: conference hall, reception, offices, technical room, server room, separate restrooms')}</li>
        <li>{t(`${o.floors} Obergeschosse mit je 24 Büros, Besprechung, Kopierraum, Technikraum und getrennten WCs`, `${o.floors} upper floors with 24 offices each, meeting room, copy room, technical room and separate restrooms`)}</li>
        <li>{t('Zwei Treppenräume und ein Aufzug', 'Two stairwells and one lift')}</li>
      </ul>
      {top > 22 && <div className="note">{t(`Der oberste Fußboden liegt etwa ${fmt(lang, top, 1)} m über dem Erdgeschoss. Ab 22 m gilt das Gebäude in Deutschland als Hochhaus.`, `The top floor lies about ${fmt(lang, top, 1)} m above the ground floor. From 22 m the building counts as a high-rise in Germany.`)}</div>}
      <p className="muted">{t('Ein Vorentwurf zum Weiterplanen: Alle Räume, Geräte und Leitungen lassen sich danach ändern. Das jetzige Projekt bleibt gespeichert.', 'A first draft to work on: all rooms, devices and runs can be changed afterwards. The present project stays saved.')}</p>
      <div className="addrow"><button className="primary" disabled={busy} onClick={make}>{busy ? t('Wird angelegt …', 'Creating …') : t('Gebäude anlegen', 'Create building')}</button><button onClick={onClose}>{t('Abbrechen', 'Cancel')}</button></div>
    </div>
  </Dialog>;
}
