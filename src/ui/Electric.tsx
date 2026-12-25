import { AC_OUT, AC_SIZES, acHousing, isRoomAc } from '../core/roomAc';
import { GARAGES, type GarageSize } from '../core/garage';
import type { ReactNode } from 'react';
import { roomAt } from '../core/building';
import { capacityOf, electricPlan, FUNCTIONS, missingFor, poeOf, storageOf, type Circuit } from '../core/electric';
import { editElectric, editFixtures, electricOf, equip, FIXTURE_KINDS, FIXTURES, removeFixtures, sizeOf, type EquipPart, type FixtureType } from '../core/fixtures';
import type { Design, Electric, Fixture, FixtureKind, LayMethod } from '../core/model';
import { fmt } from '../i18n';
import { useApp } from './context';
import { Check, Num, Pick, Row, Text } from './fields';
import { Fold } from './ProductData';

/** Choice of a part for the ribbon: choose it, then click in the floor plan. */
export function FixturePick({ trades }: { trades: FixtureType['trade'][] }) {
  const { t, lang, draw, setDraw } = useApp();
  const k = lang === 'de' ? 0 : 1;
  return <div className="rfields two">{trades.map((tr) => {
    const title = { power: t('Elektro', 'Electrical'), auto: t('Automation', 'Automation'), safe: t('Sicherheit', 'Security'), data: t('Daten', 'Data'), garage: t('Garage', 'Garage'), fire: t('Brandschutz', 'Fire protection'), air: t('Lüftung', 'Ventilation'), water: t('Sanitär', 'Plumbing'), office: t('Einrichtung', 'Furniture') }[tr];
    const list = FIXTURE_KINDS.filter((x) => FIXTURES[x].trade === tr);
    return <label key={tr}><span style={{ minWidth: 72 }}>{title}</span><select aria-label={title} style={{ width: 210 }} value={list.includes(draw as FixtureKind) ? (draw as string) : ''} onChange={(e) => setDraw((e.target.value || null) as FixtureKind | null)}>
      <option value="">{t('Teil wählen, dann klicken', 'Choose a part, then click')}</option>{list.map((x) => <option key={x} value={x}>{FIXTURES[x].name[k]}</option>)}
    </select></label>;
  })}</div>;
}

/** Starts a garage as a project of its own. */
export function GarageNew({ onPick }: { onPick: (g: GarageSize) => void }) {
  const { t, lang } = useApp();
  const label = t('Neue Garage', 'New garage');
  return <div className="rfields two"><label title={t('Neues Projekt: Garage mit Tor, Tür, Stellplatz, Licht und Strom. Das jetzige Projekt bleibt gespeichert.', 'New project: garage with gate, door, parking space, light and power. The present project stays saved.')}><span style={{ minWidth: 72 }}>{label}</span><select aria-label={label} style={{ width: 210 }} value="" onChange={(e) => { if (e.target.value) onPick(e.target.value as GarageSize); }}>
    <option value="">{t('Größe wählen, neues Projekt', 'Choose a size, new project')}</option>{(Object.keys(GARAGES) as GarageSize[]).map((g) => <option key={g} value={g}>{`${GARAGES[g].name[lang === 'de' ? 0 : 1]}, ${GARAGES[g].length} × ${GARAGES[g].width} m`}</option>)}
  </select></label></div>;
}

export function electricProps(d: Design, id: string): (() => ReactNode) | null {
  if (id === 'electric') return () => <ElectricPlan />;
  if (d.building?.fixtures?.some((x) => x.id === id)) return () => <FixtureProps id={id} />;
  if (id.startsWith('elt:') && electricPlan(d)?.circuits.some((c) => `elt:${c.key}` === id)) return () => <CircuitView id={id} />;
  if (id.startsWith('net:') && electricPlan(d)?.links.some((l) => `net:${l.part.id}` === id)) return () => <LinkView id={id} />;
  return null;
}

function CircuitRows({ c }: { c: Circuit }) {
  const { t, lang } = useApp();
  return <>
    <Row label={t('Verteiler', 'Board')}>{c.board.name}</Row>
    <Row label={t('Sicherung', 'Fuse')}>{c.phases === 3 ? '3 × ' : ''}{c.kind === 'feeder' ? '' : 'B '}{c.amps} A</Row>
    <Row label={t('Leitung', 'Cable')}>{c.cable} mm²</Row>
    <Row label={t('Strombelastbarkeit', 'Ampacity')}>{fmt(lang, c.capacity, 1)} A</Row>
    {c.kind !== 'feeder' && <Row label={t('FI-Schutzschalter, Vorschlag', 'RCD, proposal')}>{t('Nr.', 'No.')} {c.rcd}, 30 mA</Row>}
    <Row label={t('Bekannte Last', 'Known load')}>{fmt(lang, c.watts, 0)} W{c.unknown ? `, ${c.unknown} ${t('ohne Wert', 'without value')}` : ''}</Row>
    <Row label={t('Länge bis zum weitesten Punkt', 'Length to the farthest point')}>{fmt(lang, c.far, 1)} m</Row>
    <Row label={t('Leitung gesamt', 'Cable in total')}>{fmt(lang, c.length, 1)} m</Row>
    <Row label={t(`Spannungsfall bei ${fmt(lang, c.current, 1)} A`, `Voltage drop at ${fmt(lang, c.current, 1)} A`)}>{fmt(lang, c.drop, 2)} % {t('von', 'of')} {fmt(lang, c.limit, 1)} %</Row>
    {c.byFuse && <p className="muted">{t('Gerechnet mit dem vollen Sicherungsstrom am weitesten Punkt. Das ist der ungünstigste Fall.', 'Calculated with the full fuse current at the farthest point. This is the worst case.')}</p>}
  </>;
}

function CircuitView({ id }: { id: string }) {
  const { sol, t, select, change, pick } = useApp();
  const d = sol.design;
  const c = electricPlan(d)!.circuits.find((x) => `elt:${x.key}` === id)!;
  const ids = c.parts.map((x) => x.id);
  const amps = [10, 13, 16, 20, 25, 32, 35, 40, 50, 63];
  return <div className="scroll"><section><h2>{t('Stromkreis', 'Circuit')} {c.name}</h2>
    <CircuitRows c={c} />
    <Pick label={t('Sicherung', 'Fuse')} value={String(c.parts.find((x) => x.amps)?.amps ?? '')} options={[['', t('automatisch', 'automatic')], ...amps.map((a) => [String(a), `${a} A`] as const)]} onChange={(v) => change(editFixtures(d, ids, { amps: v ? Number(v) : undefined }))} />
    <Pick label={t('Querschnitt', 'Conductor')} value={String(c.parts.find((x) => x.mm2)?.mm2 ?? '')} options={[['', t('automatisch', 'automatic')], ...[1.5, 2.5, 4, 6, 10, 16, 25].map((a) => [String(a), `${a} mm²`] as const)]} onChange={(v) => change(editFixtures(d, ids, { mm2: v ? Number(v) : undefined }))} />
    {c.kind !== 'feeder' && <Text label={t('Fester Name des Stromkreises', 'Fixed name of the circuit')} value={c.parts[0]!.circuit ?? ''} onChange={(v) => { change(editFixtures(d, ids, { circuit: v.trim() || undefined })); select(ids[0]!); }} />}
    <h3>{t('Teile', 'Parts')}</h3>
    <ul className="tree">{c.parts.map((x) => <li key={x.id}><button onClick={() => select(x.id)}><b>{x.name}</b></button></li>)}</ul>
    <div className="addrow"><button onClick={() => pick(ids)}>{t('Alle Teile wählen', 'Select all parts')}</button></div>
  </section></div>;
}

function LinkView({ id }: { id: string }) {
  const { sol, t, lang, select } = useApp();
  const l = electricPlan(sol.design)!.links.find((x) => `net:${x.part.id}` === id)!;
  return <div className="scroll"><section><h2>{l.net === 'data' ? t('Datenleitung', 'Data cable') : l.net === 'auto' ? t('Steuerleitung', 'Control cable') : t('Meldeleitung', 'Alarm cable')}</h2>
    <Row label={t('Von', 'From')}><button className="link" onClick={() => select(l.hub.id)}>{l.hub.name}</button></Row>
    <Row label={t('Nach', 'To')}><button className="link" onClick={() => select(l.part.id)}>{l.part.name}</button></Row>
    <Row label={t('Länge', 'Length')}>{fmt(lang, l.length, 1)} m</Row>
  </section></div>;
}

function FixtureProps({ id }: { id: string }) {
  const { sol, t, lang, change, select } = useApp();
  const k = lang === 'de' ? 0 : 1;
  const d = sol.design;
  const b = d.building!;
  const x = b.fixtures!.find((q) => q.id === id)!;
  const type = FIXTURES[x.kind];
  const s = b.storeys.find((q) => q.id === x.storey);
  const room = s && roomAt(s, x.x, x.y);
  const r = electricPlan(d)!;
  const c = r.circuits.find((q) => q.parts.some((p) => p.id === id));
  const link = r.links.find((l) => l.part.id === id);
  const set = (p: Partial<Fixture>) => change(editFixtures(d, [id], p));
  const size = sizeOf(x);
  const cap = x.kind === 'station' ? capacityOf(d).find((q) => q.station.id === id) : null;
  const swaps = FIXTURE_KINDS.filter((q) => FIXTURES[q].trade === type.trade && FIXTURES[q].mount === type.mount);
  return <div className="scroll"><section><h2>{x.name}</h2>
    <Row label={t('Raum', 'Room')}>{room ? <button className="link" onClick={() => select(room.id)}>{room.name}</button> : t('außen', 'outside')}</Row>
    <Text label={t('Name', 'Name')} value={x.name} onChange={(name) => name.trim() && set({ name: name.trim() })} />
    <Pick label={t('Art', 'Kind')} value={x.kind} options={swaps.map((q) => [q, FIXTURES[q].name[k]] as const)} onChange={(kind) => set({ kind, name: x.name === type.name[k] ? FIXTURES[kind].name[k] : x.name, size: undefined, z: undefined })} />
    {type.mount === 'wall' && <Num label={t('Höhe der Mitte über dem Boden', 'Height of the middle above the floor')} unit="m" value={x.z ?? type.z} min={0} max={s?.height ?? 5} onChange={(z) => set({ z: z ?? undefined })} />}
    {(isRoomAc(x.kind) || x.kind === 'acOutdoor') && <Pick label={t('Kühlleistung', 'Cooling capacity')} value={String(x.cool ?? '')} options={[...(x.cool ? [] : [['', '–'] as const]), ...[...new Set([...(x.kind === 'acOutdoor' ? AC_OUT : AC_SIZES), ...(x.cool ? [x.cool] : [])])].sort((p, q) => p - q).map((v) => [String(v), `${fmt(lang, v, 1)} kW`] as const)]} onChange={(v) => v && set({ cool: Number(v), size: acHousing(x.kind, Number(v)) })} />}
    <div className="grid3">{[t('Breite', 'Width'), t('Tiefe', 'Depth'), t('Höhe', 'Height')].map((l, i) => <Num key={i} label={l} unit="mm" value={size[i]} min={5} max={8000} onChange={(v) => { const q: [number, number, number] = [...size]; q[i] = v!; set({ size: q }); }} />)}</div>
    <p className="muted">{t('Eigene Startgröße, kein Produkt.', 'Own starting size, not a product.')}</p>
    {type.mount !== 'wall' && <div className="addrow"><button onClick={() => set({ turns: ((x.turns + 3) % 4) as Fixture['turns'] })}>↺ {t('90° links', '90° left')}</button><button onClick={() => set({ turns: ((x.turns + 1) % 4) as Fixture['turns'] })}>↻ {t('90° rechts', '90° right')}</button></div>}
    {(type.mains || type.poe) && type.mains !== 'switch' && type.mains !== 'board' && <Num label={t('Leistung aus dem Datenblatt', 'Power from the data sheet')} unit="W" nullable value={x.watts} max={50000} onChange={(watts) => set({ watts })} />}
    {type.mains === 'board' && x.kind !== 'meter' && <Num label={t('Sicherung der Zuleitung', 'Fuse of the feeder')} unit="A" value={x.amps ?? type.amps} min={6} max={125} onChange={(amps) => set({ amps: amps ?? undefined })} />}
    {x.kind === 'camera' && <><div className="grid2">
      <Num label={t('Datenrate', 'Data rate')} unit="Mbit/s" nullable value={x.mbit} max={200} onChange={(mbit) => set({ mbit })} />
      <Num label={t('Blickwinkel', 'Angle of view')} unit="°" nullable value={x.angle} min={1} max={360} onChange={(angle) => set({ angle })} />
      <Num label={t('Reichweite', 'Range')} unit="m" nullable value={x.range} max={200} onChange={(range) => set({ range })} />
      <Num label={t('Drehung', 'Turn')} unit="°" value={x.aim ?? 0} min={-90} max={90} onChange={(v) => set({ aim: v ?? undefined })} /></div>
      <p className="muted">{t('Mit Blickwinkel und Reichweite zeigt der Grundriss das Sichtfeld. Wände werden dabei nicht berücksichtigt.', 'With angle and range the floor plan shows the field of view. Walls are not considered.')}</p></>}
    {cap && <><h3>{t('Ein- und Ausgänge', 'Inputs and outputs')}</h3><div className="grid2">{(['AI', 'AO', 'DI', 'DO'] as const).map((q) => <Num key={q} label={`${q}, ${t('nötig', 'needed')} ${cap.need[q]}`} nullable value={x.io?.[q]} max={500} onChange={(v) => set({ io: { ...x.io, [q]: v } })} />)}</div></>}
    {c && <><h3><button className="link" onClick={() => select(`elt:${c.key}`)}>{t('Stromkreis', 'Circuit')} {c.name}</button></h3><CircuitRows c={c} />
      {type.mains !== 'board' && <Text label={t('Eigener Name des Stromkreises', 'Own name of the circuit')} value={x.circuit ?? ''} onChange={(v) => set({ circuit: v.trim() || undefined })} />}</>}
    {link && <Row label={t('Leitung zu', 'Cable to')}><button className="link" onClick={() => select(`net:${id}`)}>{link.hub.name}, {fmt(lang, link.length, 1)} m</button></Row>}
    <button className="danger" onClick={() => { change(removeFixtures(d, [id])); select(null); }}>{t('Entfernen', 'Remove')}</button>
  </section></div>;
}

/** Gives one room or the whole house the usual equipment. */
export function EquipButtons({ rooms }: { rooms: string[] }) {
  const { sol, t, lang, change } = useApp();
  const run = (parts: EquipPart[]) => { const r = equip(sol.design, rooms, parts, (q) => FIXTURES[q].name[lang === 'de' ? 0 : 1]); if (r.added) change(r.design); };
  return <div className="addrow">
    <button className="primary" onClick={() => run(['power', 'data', 'safe'])}>{t('Alles', 'Everything')}</button>
    <button onClick={() => run(['power'])}>{t('Steckdosen, Schalter, Licht', 'Sockets, switches, light')}</button>
    <button onClick={() => run(['data'])}>{t('Datendosen', 'Data outlets')}</button>
    <button onClick={() => run(['safe'])}>{t('Rauchwarnmelder', 'Smoke alarms')}</button>
  </div>;
}

function ElectricPlan() {
  const { sol, t, lang, change } = useApp();
  const k = lang === 'de' ? 0 : 1;
  const d = sol.design;
  const b = d.building!;
  const e = electricOf(b);
  const r = electricPlan(d);
  const set = (p: Partial<Electric>) => change(editElectric(d, p));
  const s = storageOf(d);
  const p = poeOf(d);
  const n = b.fixtures?.length ?? 0;
  return <div className="scroll"><section><h2>{t('Elektro und Automation', 'Electrical and automation')}</h2>
    <Row label={t('Teile im Haus', 'Parts in the house')}>{n}</Row>
    {r && <><Row label={t('Stromkreise', 'Circuits')}>{r.circuits.filter((c) => c.kind !== 'feeder').length}</Row>
      <Row label={t('Leitung Starkstrom', 'Power cable')}>{fmt(lang, r.circuits.reduce((m, c) => m + c.length, 0), 0)} m</Row>
      <Row label={t('Leitung Daten und Steuerung', 'Data and control cable')}>{fmt(lang, r.links.reduce((m, l) => m + l.length, 0), 0)} m</Row></>}
    </section>
    <Fold id="equip" title={t('Alle Räume ausstatten', 'Equip all rooms')} open>
      <p className="muted">{t('Setzt übliche Teile nach Nutzung des Raums. Was ein Raum schon hat, bleibt. Anzahl und Lage sind eigene Planungswerte, keine Norm.', 'Places usual parts by the use of the room. What a room already has stays. Number and place are own planning values, not a standard.')}</p>
      <EquipButtons rooms={b.storeys.flatMap((q) => q.rooms.map((x) => x.id))} />
    </Fold>
    <Fold id="elrules" title={t('Regeln für Stromkreise', 'Rules for circuits')} open>
      <Pick label={t('Verlegeart', 'Installation method')} value={e.method} options={([['A2', t('A2, Rohr in gedämmter Wand', 'A2, conduit in an insulated wall')], ['B2', t('B2, Rohr oder Kanal auf der Wand', 'B2, conduit or trunking on the wall')], ['C', t('C, direkt auf oder in der Wand', 'C, directly on or in the wall')]] as [LayMethod, string][])} onChange={(method) => set({ method })} />
      <div className="grid2">
        <Num label={t('Minderung Häufung, Wärme', 'Reduction for bundles, heat')} value={e.factor} min={0.3} max={1} onChange={(v) => set({ factor: v! })} />
        <Num label={t('Steckdosen je Kreis', 'Sockets per circuit')} value={e.sockets} min={1} max={30} onChange={(v) => set({ sockets: v! })} />
        <Num label={t('Leuchten je Kreis', 'Lights per circuit')} value={e.lights} min={1} max={60} onChange={(v) => set({ lights: v! })} />
        <Num label={t('Spannungsfall Licht', 'Voltage drop, light')} unit="%" value={e.dropLight} min={0.5} max={10} onChange={(v) => set({ dropLight: v! })} />
        <Num label={t('Spannungsfall sonst', 'Voltage drop, other')} unit="%" value={e.dropOther} min={0.5} max={10} onChange={(v) => set({ dropOther: v! })} />
      </div>
      <p className="muted">{t('Strombelastbarkeit: Kupfer mit PVC bei 25 °C, Tabelle von ABB.', 'Ampacity: copper with PVC at 25 °C, table by ABB.')}</p>
    </Fold>
    <Fold id="functions" title={t('Funktionen der Automation', 'Automation functions')} open>
      {FUNCTIONS.map((f) => { const on = e.functions.includes(f.id); const miss = on ? missingFor(d, f.id) : []; return <div key={f.id}><Check label={f.name[k]} checked={on} onChange={(v) => set({ functions: v ? [...e.functions, f.id] : e.functions.filter((q) => q !== f.id) })} />
        {miss.length > 0 && <p className="muted">{t('Fehlt', 'Missing')}: {miss.map((or) => or.map((q) => FIXTURES[q].name[k]).join(t(' oder ', ' or '))).join(', ')}</p>}</div>; })}
      <p className="muted">{t('Die Liste plant Teile und Datenpunkte. Das Programm der Regelung schreibt der Systemintegrator.', 'The list plans parts and data points. The system integrator writes the control program.')}</p>
    </Fold>
    <Fold id="network" title={t('Datennetz und Video', 'Data network and video')} open>
      <Num label={t('PoE-Leistung des Switches', 'PoE power of the switch')} unit="W" nullable value={e.poe} max={5000} onChange={(poe) => set({ poe })} />
      <Row label={t('Bedarf über Datenleitung', 'Demand through data cables')}>{fmt(lang, p.watts, 0)} W{p.unknown ? `, ${p.unknown} ${t('ohne Wert', 'without value')}` : ''}</Row>
      <Num label={t('Aufzeichnung', 'Recording')} unit={t('Tage', 'days')} value={e.days} min={1} max={365} onChange={(v) => set({ days: v! })} />
      <Row label={t('Speicher für Kameras', 'Storage for cameras')}>{s.unknown ? '> ' : ''}{fmt(lang, s.tb, 2)} TB</Row>
      {s.unknown > 0 && <p className="muted">{t(`${s.unknown} Kameras ohne Datenrate.`, `${s.unknown} cameras without a data rate.`)}</p>}
      {s.cameras > 0 && <p className="muted">{t('Kameras dürfen öffentliche Wege und Nachbarn nicht erfassen. Zweck, Hinweis und Löschfrist vorher klären.', 'Cameras must not cover public ways or neighbours. Settle purpose, notice and deletion period first.')}</p>}
    </Fold>
  </div>;
}
