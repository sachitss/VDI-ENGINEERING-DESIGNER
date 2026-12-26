import { useMemo, useState } from 'react';
import { electricPlan } from '../core/electric';
import { bareRooms, editFire, escapeWays, farFrom, FIRE_PARTS, fireRules, isApart, planFire, setCell, showFire, waysOut, type FirePart } from '../core/fireSafety';
import { editFixtures } from '../core/fixtures';
import type { Design, FireRules, RoomUse, ServiceRules, Storey } from '../core/model';
import { AC_SIZES, acHousing, acRooms, acSystems, isRoomAc, planAc, removeAc, unitsIn } from '../core/roomAc';
import { roofPlant } from '../core/roofPlant';
import { editRuns, editServiceRules, lengthOf, removeTrade, serviceRules, sizeText, tradeOf } from '../core/services';
import { airOf, planRisers, planStorey } from '../core/servicesPlan';
import { TRAY_HEIGHTS, TRAY_TYPES, TRAY_WIDTHS, trayLoads, TRAYS } from '../core/trays';
import { fmt } from '../i18n';
import { useApp } from './context';
import { Check, Num, Pick, Row } from './fields';
import { USE } from './House';
import { Fold } from './ProductData';
import { leftText } from './Services';

/** What the three planning panels share: the storey they work on and a note about the last step. */
function useStorey() {
  const app = useApp();
  const b = app.sol.design.building!;
  const no = Math.min(app.storey, b.storeys.length - 1);
  const [note, setNote] = useState('');
  return { ...app, k: app.lang === 'de' ? 0 as const : 1 as const, d: app.sol.design, b, no, s: b.storeys[no]!, note, setNote };
}
function StoreyPick() {
  const { b, s, setStorey, t } = useStorey();
  return <Pick label={t('Geschoss', 'Storey')} value={s.id} options={b.storeys.map((x) => [x.id, x.name] as const)} onChange={(v) => setStorey(b.storeys.findIndex((x) => x.id === v))} />;
}
const Note = ({ text }: { text: string }) => (text ? <div className="note" role="status" style={{ whiteSpace: 'pre-line' }}>{text}</div> : null);
/** Runs one step for several storeys on the result of the one before. */
function chain<T extends { design: Design }>(d: Design, storeys: Storey[], step: (d: Design, s: Storey) => T | null): { design: Design; all: T[] } {
  const all: T[] = [];
  for (const s of storeys) { const r = step(d, s); if (r) { d = r.design; all.push(r); } }
  return { design: d, all };
}

/** Ventilation and room AC: loads, units, controllers, outdoor units. */
export function ClimatePanel() {
  const { d, b, s, k, lang, t, change, select, pick, note, setNote } = useStorey();
  const rules = serviceRules(b);
  const rule = (p: Partial<ServiceRules>) => change(editServiceRules(d, p));
  const rooms = useMemo(() => acRooms(b), [b]);
  const here = rooms.filter((x) => x.storey.id === s.id);
  const systems = useMemo(() => acSystems(b), [b]);
  const outdoor = (b.fixtures ?? []).filter((x) => x.kind === 'acOutdoor');
  const sum = (v: (x: (typeof rooms)[number]) => number) => rooms.reduce((m, x) => m + v(x), 0);
  const plan = (list: Storey[]) => {
    const r = chain(d, list, (q, x) => planAc(q, x.id, lang));
    const [units, ctrl, kw] = [r.all.reduce((m, x) => m + x.units, 0), r.all.reduce((m, x) => m + x.controllers, 0), r.all.reduce((m, x) => m + x.kw, 0)];
    if (r.all.length) change(r.design);
    const left = r.all.flatMap((x) => x.left);
    setNote(`${t(`${units} Geräte und ${ctrl} Raumregler gesetzt, zusammen ${fmt(lang, kw, 1)} kW.`, `${units} units and ${ctrl} room controllers placed, ${fmt(lang, kw, 1)} kW together.`)}${left.length ? `\n${leftText(left, lang)}` : ''}`);
  };
  const roof = () => {
    const r = roofPlant(d, lang, { units: false, air: false, ac: true, pv: false, thermal: false });
    if (r.design !== d) change(r.design);
    setNote(r.left.length ? leftText(r.left.map((why) => ({ why, room: t('Dach', 'Roof') })), lang) : t('Außeneinheiten auf dem Dach gesetzt, Kältemittelleitungen durch den Schacht geführt.', 'Outdoor units placed on the roof, refrigerant pipes run through the shaft.'));
  };
  const uses = Object.keys(rules.coolLoad) as RoomUse[];
  return <div className="scroll"><section><h2>{t('Lüftung und Klima', 'HVAC and AC')}</h2>
    <Row label={t('Räume mit Kühllast', 'Rooms with cooling load')}>{rooms.length}</Row>
    <Row label={t('Kühllast, Schätzung', 'Cooling load, estimate')}>{fmt(lang, sum((x) => x.load), 1)} kW</Row>
    <Row label={t('Raumklimageräte', 'Room AC units')}><button className="link" onClick={() => pick((b.fixtures ?? []).filter((x) => isRoomAc(x.kind)).map((x) => x.id))}>{sum((x) => x.units)}</button>, {fmt(lang, sum((x) => x.cool), 1)} kW</Row>
    <Row label={t('Außeneinheiten', 'Outdoor units')}>{outdoor.length}, {fmt(lang, outdoor.reduce((m, x) => m + (x.cool ?? 0), 0), 1)} kW</Row>
    <Row label={t('Räume mit Raumregler', 'Rooms with a controller')}>{rooms.filter((x) => x.controller).length}</Row>
  </section>
  <Fold id="acauto" title={t('Automatisch planen', 'Automatic planning')} open>
    <StoreyPick />
    <div className="addrow"><button className="primary" onClick={() => plan([s])}>{t('Geschoss planen', 'Plan storey')}</button><button onClick={() => plan(b.storeys)}>{t('Alle Geschosse', 'All storeys')}</button><button disabled={!systems.length || b.roof?.type !== 'flat'} title={b.roof?.type !== 'flat' ? t('Dafür braucht das Gebäude ein Flachdach. Sonst Außeneinheiten einzeln neben das Haus setzen.', 'This needs a flat roof. Otherwise place outdoor units one by one beside the house.') : undefined} onClick={roof}>{t('Außeneinheiten aufs Dach', 'Outdoor units on the roof')}</button></div>
    <div className="addrow"><button disabled={!here.some((x) => x.units)} onClick={() => { const r = removeAc(d, s.id); if (r) change(r); }}>{t('Klima des Geschosses entfernen', 'Remove AC of the storey')}</button><button onClick={() => select('services')}>{t('Lüftungskanäle planen', 'Plan air ducts')}</button></div>
    <Note text={note} />
    <p className="muted">{t('Jeder Raum bekommt Geräte nach Fläche und Nutzung und einen Raumregler neben der Tür. Räume mit Gerät bleiben, wie sie sind. Kältemittel- und Kondensatleitungen liegen im Flur neben den Kanälen.', 'Each room gets units by area and use, and a room controller beside the door. Rooms that have a unit stay as they are. Refrigerant and condensate pipes lie in the corridor beside the ducts.')}</p>
  </Fold>
  <Fold id="acrooms" title={t('Räume', 'Rooms')} note={s.name} open>
    <table className="pairs"><thead><tr><th>{t('Raum', 'Room')}</th><th className="n">m²</th><th className="n">{t('Last kW', 'Load kW')}</th><th>{t('Gerät', 'Unit')}</th><th className="n" title={t('Außenluft in m³/h', 'Outdoor air in m³/h')}>{t('Luft', 'Air')}</th><th title={t('Raumregler', 'Room controller')}>{t('Reg.', 'Ctrl.')}</th></tr></thead><tbody>{here.map((x) => {
      const units = unitsIn(b, s, x.room);
      const size = units[0]?.cool;
      return <tr key={x.room.id}><td><button className="link" onClick={() => select(x.room.id)}>{x.room.name}</button></td><td className="n">{fmt(lang, x.room.l * x.room.w, 0)}</td><td className="n">{fmt(lang, x.load, 1)}</td>
        <td>{units.length ? <label style={{ whiteSpace: 'nowrap' }}>{units.length} × <select style={{ width: 58, padding: '3px 2px' }} aria-label={`${t('Gerätegröße', 'Unit size')} ${x.room.name}`} value={String(size ?? '')} onChange={(e) => { const cool = Number(e.target.value); change(editFixtures(d, units.map((u) => u.id), { cool, size: acHousing(units[0]!.kind, cool) })); }}>{[...new Set([...AC_SIZES, ...(size ? [size] : [])])].sort((p, q) => p - q).map((v) => <option key={v} value={v}>{fmt(lang, v, 1)}</option>)}</select>{x.cool < x.load - 0.05 ? ' ⚠' : ''}</label> : '–'}</td>
        <td className="n">{fmt(lang, airOf(x.room, rules).supply, 0)}</td><td>{x.controller ? '✓' : '–'}</td></tr>;
    })}</tbody></table>
    {!here.length && <p className="muted">{t('Kein Raum mit Kühllast auf diesem Geschoss.', 'No room with a cooling load on this storey.')}</p>}
  </Fold>
  <Fold id="acrules" title={t('Kühllast je Nutzung', 'Cooling load by use')}>
    <div className="grid2">{uses.map((u) => <Num key={u} label={USE[u][k]} unit="W/m²" value={rules.coolLoad[u]} min={0} max={3000} onChange={(v) => rule({ coolLoad: { ...rules.coolLoad, [u]: v! } })} />)}
      <Num label={t('Gleichzeitig in Betrieb', 'Running at the same time')} unit="%" value={Math.round(rules.coolShare * 100)} min={30} max={130} onChange={(v) => rule({ coolShare: v! / 100 })} />
      <Num label={t('Außenluft je Person', 'Outdoor air per person')} unit="m³/h" value={rules.airPerson} min={10} max={100} onChange={(v) => rule({ airPerson: v! })} /></div>
    <p className="muted">{t('Eigene Startwerte für den Vorentwurf. Eine Kühllastberechnung nach VDI 2078 und die Auslegung des Herstellers ersetzen sie.', 'Own starting values for the preliminary design. A cooling load calculation after VDI 2078 and the selection of the manufacturer replace them.')}</p>
  </Fold>
  {systems.length > 0 && <Fold id="acsys" title={t('Systeme', 'Systems')} note={`${systems.length}`} open><table className="pairs"><thead><tr><th>{t('Geschoss', 'Storey')}</th><th className="n">{t('Innen kW', 'Indoor kW')}</th><th className="n">{t('Außeneinheit kW', 'Outdoor unit kW')}</th></tr></thead><tbody>{systems.map((x) => <tr key={x.storey.id}><td>{x.storey.name}</td><td className="n">{fmt(lang, x.kw, 1)}</td><td className="n">{fmt(lang, x.size, 1)}</td></tr>)}</tbody></table></Fold>}
  </div>;
}

/** Cable tray systems: build, sizes, installation by storey, filling. */
export function TrayPanel() {
  const { d, b, s, k, lang, t, change, select, setDraw, setDrawing, drawing, note, setNote } = useStorey();
  const rules = serviceRules(b);
  const rule = (p: Partial<ServiceRules>) => change(editServiceRules(d, p));
  const loads = useMemo(() => trayLoads(b, electricPlan(d), rules.trayFill), [b, d, rules.trayFill]);
  const trays = (b.services?.runs ?? []).filter((x) => x.shape === 'tray');
  const here = trays.filter((x) => x.storey === s.id);
  const lay = (list: Storey[]) => {
    const open = list.filter((x) => !b.services?.runs.some((r) => r.storey === x.id && tradeOf(r) === 'tray'));
    const r = chain(d, open, (q, x) => planStorey(q, x.id, ['tray'], lang));
    const n = r.all.reduce((m, x) => m + x.runs, 0);
    if (n) change(r.design);
    const left = r.all.flatMap((x) => x.left);
    setNote(`${n ? t(`${n} Trassen gesetzt.`, `${n} trays placed.`) : open.length ? '' : t('Hier liegen schon Trassen.', 'There are trays here already.')}${left.length ? `${n ? '\n' : ''}${leftText(left, lang)}` : ''}`);
  };
  const rise = () => { const r = planRisers(d, lang); if (r?.runs) change(r.design); setNote(r?.runs ? t(`${r.runs} Steigleitungen gesetzt.`, `${r.runs} risers placed.`) : t('Keine Steigtrasse: Ein Schacht und Trassen auf mindestens zwei Geschossen sind nötig.', 'No riser: a shaft and trays on at least two storeys are needed.')); };
  const wide = TRAY_WIDTHS.map((v) => [String(v), `${v} mm`] as const);
  return <div className="scroll"><section><h2>{t('Kabeltrassen', 'Cable trays')}</h2>
    <Row label={t('Trassen im Gebäude', 'Trays in the building')}>{trays.length}, {fmt(lang, trays.reduce((m, x) => m + lengthOf(x), 0), 0)} m</Row>
  </section>
  <Fold id="trset" title={t('System', 'System')} open>
    <Pick label={t('Bauart', 'Build')} value={rules.trayType} options={TRAY_TYPES.map((q) => [q, TRAYS[q].name[k]] as const)} onChange={(trayType) => rule({ trayType })} />
    <div className="grid2">
      <Pick label={t('Breite Starkstrom', 'Width for power')} value={String(rules.trayPower)} options={wide} onChange={(v) => rule({ trayPower: Number(v) })} />
      <Pick label={t('Breite Daten', 'Width for data')} value={String(rules.trayData)} options={wide} onChange={(v) => rule({ trayData: Number(v) })} />
      <Pick label={t('Seitenhöhe', 'Side height')} value={String(rules.trayHeight)} options={TRAY_HEIGHTS.map((v) => [String(v), `${v} mm`] as const)} onChange={(v) => rule({ trayHeight: Number(v) })} />
      <Num label={t('Füllgrad höchstens', 'Filled at most')} unit="%" value={rules.trayFill} min={10} max={100} onChange={(v) => rule({ trayFill: v! })} />
      <Num label={t('Starkstrom zu Daten', 'Power to data')} unit="m" value={rules.trayGap} min={0} max={1} onChange={(v) => rule({ trayGap: v! })} />
      <Num label={t('Abhängung höchstens', 'Hanger every')} unit="m" value={rules.traySpan} min={0.5} max={6} onChange={(v) => rule({ traySpan: v! })} />
    </div>
    <div className="addrow"><button disabled={!trays.length} onClick={() => change(editRuns(d, trays.map((x) => x.id), { tray: rules.trayType }))}>{t('Bauart für alle Trassen übernehmen', 'Use this build for all trays')}</button></div>
  </Fold>
  <Fold id="trlay" title={t('Einbauen', 'Install')} open>
    <StoreyPick />
    <div className="addrow"><button className="primary" onClick={() => lay([s])}>{t('Geschoss planen', 'Plan storey')}</button><button onClick={() => lay(b.storeys)}>{t('Alle Geschosse', 'All storeys')}</button><button onClick={rise}>{t('Steigtrassen', 'Risers')}</button></div>
    <div className="addrow"><button onClick={() => { setDrawing({ run: { ...drawing.run, shape: 'tray', sys: 'ELT', size: [rules.trayPower, rules.trayHeight], dn: 0 } }); setDraw('run'); }}>{t('Von Hand zeichnen', 'Draw by hand')}</button><button disabled={!here.length} onClick={() => change(removeTrade(d, s.id, 'tray'))}>{t('Trassen des Geschosses entfernen', 'Remove trays of the storey')}</button></div>
    <Note text={note} />
    <p className="muted">{t('Starkstrom und Daten liegen getrennt im Flur unter den Kanälen, mit Abhängungen. Die automatische Planung braucht einen Flur ab 2,2 m Breite.', 'Power and data lie apart in the corridor below the ducts, with hangers. The automatic layout needs a corridor from 2.2 m width.')}</p>
  </Fold>
  <Fold id="trfill" title={t('Füllgrad', 'Filling')} note={s.name} open>
    <table className="pairs"><thead><tr><th>{t('Trasse', 'Tray')}</th><th>mm</th><th className="n">{t('Kabel', 'Cables')}</th><th className="n">%</th><th>{t('Vorschlag', 'Proposal')}</th></tr></thead><tbody>{here.map((x) => { const l = loads.get(x.id)!; return <tr key={x.id}><td><button className="link" onClick={() => select(x.id)}>{x.name || TRAYS[x.tray ?? 'perforated'].name[k]}</button></td><td>{sizeText(x)}</td><td className="n">{l.cables}</td><td className="n">{fmt(lang, l.percent, 0)}{l.percent > rules.trayFill ? ' ⚠' : ''}</td><td>{!l.cables ? '–' : l.width === null ? t('mehrere Trassen', 'several trays') : l.width === x.size[0] ? '✓' : <button className="link" title={t('Breite übernehmen', 'Use this width')} onClick={() => change(editRuns(d, [x.id], { size: [l.width!, x.size[1]] }))}>{l.width} mm</button>}</td></tr>; })}</tbody></table>
    <p className="muted">{t('Gezählt sind die Stromkreise und Leitungen des Projekts am vollsten Querschnitt, mit üblichen Kabeldurchmessern als eigenen Annahmen. Reserve, Wärme der Kabel und Brandlast prüft die Elektroplanung.', 'Counted are the circuits and lines of the project at the fullest section, with usual cable diameters as own assumptions. The electrical engineer checks reserve, heat of the cables and fire load.')}</p>
  </Fold></div>;
}

const PARTS: Record<FirePart, [string, string]> = {
  signs: ['Rettungszeichen, Flucht- und Rettungspläne', 'Exit signs, escape plans'], lights: ['Sicherheitsleuchten', 'Emergency lights'], alarm: ['Brandmelder, Handmelder, Sirenen', 'Detectors, call points, sirens'],
  extinguishers: ['Feuerlöscher nach Laufweg', 'Extinguishers by walking distance'], doors: ['Feuerwiderstand der Türen zwischen Abschnitten', 'Fire rating of doors between compartments'],
};
/** Fire safety layout: compartments, escape routes, equipment. */
export function FirePanel() {
  const { d, b, s, no, k, lang, t, change, select, note, setNote } = useStorey();
  const rules = fireRules(b);
  const rule = (p: Partial<FireRules>) => change(editFire(d, p));
  const [want, setWant] = useState<Record<FirePart, boolean>>({ signs: true, lights: true, alarm: true, extinguishers: true, doors: true });
  const rows = useMemo(() => b.storeys.map((x, i) => { const w = escapeWays(d, i); return { x, i, long: w.filter((q) => q.exit).sort((p, q) => q.length - p.length)[0], none: w.filter((q) => !q.exit).length, out: waysOut(d, i), ext: farFrom(d, i, 'extinguisher').far, bare: bareRooms(b, x).length }; }).filter((q) => q.x.rooms.length), [d, b]);
  const parts = FIRE_PARTS.filter((p) => want[p]);
  const lay = (list: Storey[]) => {
    const r = chain(d, list, (q, x) => planFire(q, x.id, parts, lang));
    const [n, doors] = [r.all.reduce((m, x) => m + x.added, 0), r.all.reduce((m, x) => m + x.doors, 0)];
    if (r.all.length) change(r.design);
    const left = [...new Set(r.all.flatMap((x) => x.left))];
    setNote(`${t(`${n} Teile gesetzt, ${doors} Türen mit Feuerwiderstand versehen.`, `${n} parts placed, ${doors} doors given a fire rating.`)}${left.length ? `\n${t('Kein freier Platz in', 'No free place in')}: ${left.slice(0, 5).join(', ')}` : ''}`);
  };
  const seen = !!b.fire;
  return <div className="scroll"><section><h2>{t('Brandschutz', 'Fire safety')}</h2>
    <Check label={t('Brandabschnitte, Rettungswege und Brandschutzklappen im Modell', 'Compartments, escape routes and fire dampers in the model')} checked={seen} onChange={(v) => change(showFire(d, v))} />
    <table className="pairs"><thead><tr><th>{t('Geschoss', 'Storey')}</th><th className="n">{t('Wege', 'Ways')}</th><th className="n">{t('längster m', 'longest m')}</th><th className="n">{t('Löscher m', 'Extinguisher m')}</th><th className="n">{t('ohne Melder', 'no detector')}</th></tr></thead><tbody>{rows.map((q) => <tr key={q.x.id}><td>{q.x.name.replaceAll(' ', '\u00a0')}</td><td className="n">{q.out}{q.out < 2 ? ' ⚠' : ''}</td><td className="n">{q.long ? <button className="link" onClick={() => select(q.long!.room.id)}>{fmt(lang, q.long.length, 1)}</button> : '–'}{q.none || (q.long && q.long.length > rules.route) ? ' ⚠' : ''}</td><td className="n">{Number.isFinite(q.ext) && q.ext >= 0 ? fmt(lang, q.ext, 1) : '–'}{!(q.ext >= 0 && q.ext <= rules.extinguisher) ? ' ⚠' : ''}</td><td className="n">{q.bare || '✓'}</td></tr>)}</tbody></table>
  </section>
  <Fold id="fsauto" title={t('Automatisch planen', 'Automatic planning')} open>
    <StoreyPick />
    {FIRE_PARTS.map((p) => <Check key={p} label={PARTS[p][k]} checked={want[p]} onChange={(v) => setWant({ ...want, [p]: v })} />)}
    <div className="addrow"><button className="primary" disabled={!parts.length} onClick={() => lay([s])}>{t('Geschoss planen', 'Plan storey')}</button><button disabled={!parts.length} onClick={() => lay(b.storeys)}>{t('Alle Geschosse', 'All storeys')}</button><button onClick={() => select('services')}>{t('Sprinkler planen', 'Plan sprinklers')}</button></div>
    <Note text={note} />
    <p className="muted">{t('Ergänzt nur, was fehlt. Vorhandene Teile und Türangaben bleiben.', 'Adds only what is missing. Existing parts and door ratings stay.')}</p>
  </Fold>
  <Fold id="fsrules" title={t('Grenzwerte', 'Limits')} open>
    <div className="grid2">
      <Num label={t('Rettungsweg höchstens', 'Escape route up to')} unit="m" value={rules.route} min={5} max={100} onChange={(v) => rule({ route: v! })} />
      <Num label={t('Weg zum Feuerlöscher', 'Way to an extinguisher')} unit="m" value={rules.extinguisher} min={5} max={60} onChange={(v) => rule({ extinguisher: v! })} />
      <Num label={t('Fläche je Brandmelder', 'Area per detector')} unit="m²" value={rules.detector} min={10} max={120} onChange={(v) => rule({ detector: v! })} />
      <Num label={t('Abstand der Sicherheitsleuchten', 'Distance of emergency lights')} unit="m" value={rules.lights} min={3} max={25} onChange={(v) => rule({ lights: v! })} />
      <Num label={t('Feuerwiderstand der Wände', 'Fire resistance of walls')} unit="min" value={rules.minutes} min={30} max={180} onChange={(v) => rule({ minutes: v! })} />
    </div>
    <p className="muted">{t('35 m und 20 m sind in Deutschland üblich, die übrigen Werte sind eigene Startwerte. Was für das Projekt gilt, legen Brandschutzkonzept und Behörde fest.', '35 m and 20 m are usual in Germany, the other values are own starting values. The fire protection concept and the authority decide what applies to the project.')}</p>
  </Fold>
  <Fold id="fscells" title={t('Eigene Brandabschnitte', 'Own fire compartments')} note={b.storeys[no]!.name}>
    {s.rooms.map((r) => <Check key={r.id} label={`${r.name}, ${fmt(lang, r.l * r.w, 0)} m²`} checked={isApart(r)} onChange={(v) => change(setCell(d, r.id, v))} />)}
    <p className="muted">{t('Vorschlag nach der Nutzung: Treppenräume, Aufzüge, Technik, Lager und Garage. Kanäle bekommen in diesen Wänden Brandschutzklappen, Rohre und Trassen Abschottungen.', 'Proposal by use: stairwells, lifts, technical rooms, storage and garage. Ducts get fire dampers in these walls, pipes and trays get fire stops.')}</p>
  </Fold></div>;
}
