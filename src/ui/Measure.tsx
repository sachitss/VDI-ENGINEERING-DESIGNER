import { useMemo, useState } from 'react';
import { boxes, setClear, union, unitsOf, type Axis, type Box } from '../core/arrange';
import { findClashes, PAIRS } from '../core/clash';
import { between, dimensionOf, layAt, removeDimensions, withRoom, type DimMode, type Measured } from '../core/measure';
import { CLASH, clashRules, type ClashGroup, type ClashPair, type ClashRules, type Clear, type ClearUse, type Design } from '../core/model';
import { anyClear, clearsOf, DEVICE_SPACES, NO_CLEAR, spaces, type Space, type SpaceKind } from '../core/space';
import { fmt, nameOf, type Lang } from '../i18n';
import { useApp, type DimOptions } from './context';
import { Check, Num, Pick, Row } from './fields';
import { Frame, preview } from './Arrange';
import { Fold } from './ProductData';

/** Distances offered for placing objects, mm. */
export const PRESETS = [0, 50, 100, 150, 200, 300, 500, 600, 800, 1000];
/** Colours of the clear spaces in 3D and in the legend. */
export const SPACE_COLOUR: Record<SpaceKind, string> = { product: '#3f7fd0', service: '#2e9d57', delivery: '#d98a1f', assembly: '#9a56c4', maintenance: '#0f8f9c', own: '#c24b7a', door: '#c8a21a', window: '#35a7b5', stair: '#7a8a3c' };
type T = (de: string, en: string) => string;
export const spaceName = (k: SpaceKind | 'edge', t: T) => ({ product: t('Produktraum [970.11]', 'Product space [970.11]'), service: t('Bedienraum [970.12]', 'Service space [970.12]'), delivery: t('Einbringraum [970.13]', 'Delivery space [970.13]'), assembly: t('Montageraum [970.14]', 'Mounting space [970.14]'), maintenance: t('Wartungsraum', 'Maintenance space'), own: t('Eigener Freiraum', 'Own clear space'), door: t('Freier Bereich an Türen', 'Free area at doors'), window: t('Freier Bereich an Fenstern', 'Free area at windows'), stair: t('Durchgangshöhe der Treppe', 'Headroom of the stair'), edge: t('Randabstand', 'edge distance') })[k];

/** Colours of the clear spaces that are drawn now, or why none are. `all` = every space of the project. */
export function SpaceLegend({ areas, all }: { areas: Space[]; all: Space[] }) {
  const { vis, setVis, enterAreas, t } = useApp();
  const kinds = [...new Set(areas.map((s) => s.kind))];
  /** The record number belongs to spaces of the manufacturer only. */
  const label = (k: SpaceKind) => { const [own, given] = [areas.some((s) => s.kind === k && s.own), areas.some((s) => s.kind === k && !s.own)]; const name = spaceName(k, t); return !own || k === 'own' ? name : given ? `${name} ${t('und eigene', 'and own')}` : `${name.replace(/ \[.*/, '')}, ${t('eigene Angabe', 'own entry')}`; };
  const device = (s: Space) => DEVICE_SPACES.includes(s.kind);
  const wanted = DEVICE_SPACES.some((k) => !vis.hideSpaces.includes(k)) && !areas.some(device);
  const hidden = all.filter(device).length;
  return <ul className="legend">
    {kinds.map((k) => <li key={k}><i style={{ background: SPACE_COLOUR[k] }} />{label(k)}</li>)}
    {wanted ? <li className="none">{hidden
      ? <>{t(`${hidden} Freiräume von Geräten sind ausgeblendet: durch die Schalter, das Geschoss oder die Auswahl.`, `${hidden} areas of devices are hidden by the switches, the storey or the selection.`)}<button onClick={() => setVis({ spaces: true, hideSpaces: [], spacesPicked: false, only: 'house' })}>{t('Alle zeigen', 'Show all')}</button></>
      : <>{t('Kein Gerät in diesem Projekt hat Angaben zu Bedien-, Montage- oder Wartungsraum. Viele Kataloge liefern keine.', 'No device in this project has data for a service, mounting or maintenance area. Many catalogues supply none.')}<button className="primary" onClick={enterAreas}>{t('Freiräume für Geräte eingeben', 'Enter areas for devices')}</button></>}</li>
      : !kinds.length && <li>{t('Hier sind keine Freiräume dieser Art.', 'There are no clear areas of this kind here.')}</li>}
  </ul>;
}

const FACTOR = { mm: 1000, cm: 100, m: 1 };
/** Text of a dimension. `v` in m. */
export const dimText = (lang: Lang, o: DimOptions, v: number) => `${fmt(lang, v * FACTOR[o.unit], o.decimals)} ${o.unit}`;
/** Lines that are drawn for a dimension with these options. */
export const dimLines = (m: Measured, o: DimOptions) => [...(o.lines !== 'direct' ? m.lines : []), ...(o.lines !== 'axes' && (o.lines === 'direct' || m.lines.length > 1) ? [{ axis: null, ...m.direct }] : [])];

/** Dimension settings in the ribbon. */
export function DimFields() {
  const { dim, setDim, t } = useApp();
  return (
    <div className="choice rfields">
      <Pick label={t('Einheit', 'Unit')} value={`${dim.unit} ${dim.decimals}`} options={[['mm 0', 'mm'], ['mm 1', 'mm, 0,1'], ['cm 1', 'cm, 0,1'], ['m 2', 'm, 0,01'], ['m 3', 'm, 0,001']]} onChange={(v) => { const [unit, n] = v.split(' ') as [DimOptions['unit'], string]; setDim({ unit, decimals: Number(n) }); }} />
      <Pick label={t('Bezug', 'Between')} value={dim.mode} options={[['clear', t('Lichter Abstand', 'Clear distance')], ['centre', t('Mitte zu Mitte', 'Centre to centre')]]} onChange={(mode) => setDim({ mode })} />
      <Pick label={t('Maßlinien', 'Lines')} value={dim.lines} options={[['axes', t('Je Achse', 'Per axis')], ['direct', t('Direkt', 'Straight')], ['both', t('Beides', 'Both')]]} onChange={(lines) => setDim({ lines })} />
    </div>
  );
}

export function GridFields() {
  const { vis, setVis, lang, t } = useApp();
  return <label className="snapstep">{t('Weite', 'Step')} <select aria-label={t('Weite des Messrasters', 'Step of the measuring grid')} value={vis.gridStep} onChange={(e) => setVis({ gridStep: Number(e.target.value) })}>{[0.1, 0.25, 0.5, 1].map((s) => <option key={s} value={s}>{s.toLocaleString(lang)} m</option>)}</select></label>;
}

const useRules = () => {
  const { project: { design: d }, change } = useApp();
  return { d, r: clashRules(d.rules), set: (p: Partial<ClashRules>) => change({ ...d, rules: { ...d.rules, clash: { ...d.rules.clash, ...p } } }) };
};

/** The two most used values of the clash test in the ribbon. */
export function ClashFields() {
  const { t } = useApp();
  const { d, r, set } = useRules();
  return (
    <div className="choice rfields wide">
      <Num label={t('Hart: Toleranz', 'Hard: tolerance')} unit="mm" value={r.toleranceMm} max={100} onChange={(v) => set({ toleranceMm: v! })} />
      <Num label={t('Weich: Mindestabstand', 'Soft: min. distance')} unit="mm" nullable placeholder={String(d.rules.clearanceMm)} value={r.distanceMm} max={1000} onChange={(distanceMm) => set({ distanceMm })} />
    </div>
  );
}

/** Settings and results of the clash test. */
/** How many hard clashes remain at which tolerance. One run without tolerance gives all counts. */
function Tolerance() {
  const { sol, lang, t } = useApp();
  const { d, r, set } = useRules();
  const [all, setAll] = useState<{ d: Design; depth: number[] } | null>(null);
  const [busy, setBusy] = useState(false);
  const count = () => { setBusy(true); setTimeout(() => { setAll({ d, depth: findClashes({ ...d, rules: { ...d.rules, clash: { ...r, hard: true, soft: false, space: false, toleranceMm: 0 } } }, sol.net, sol.geo, sol.sizes, sol.extras).filter((c) => c.kind === 'hard').map((c) => -c.distance * 1000) }); setBusy(false); }, 30); };
  const steps = [...new Set([0, 5, 10, 25, 50, r.toleranceMm])].sort((x, y) => x - y);
  return <div className="note" style={{ marginTop: 8 }}><b>{t('Wirkung der Toleranz', 'Effect of the tolerance')}</b>
    {all && all.d === d ? <table className="pairs"><thead><tr><th>{t('Toleranz', 'Tolerance')}</th><th>{t('Harte Befunde', 'Hard findings')}</th><th /></tr></thead><tbody>{steps.map((mm) => <tr key={mm}><td>{fmt(lang, mm, 0)} mm</td><td>{all.depth.filter((x) => x > mm + 1e-6).length}</td><td>{mm === r.toleranceMm ? t('eingestellt', 'in use') : <button className="link" onClick={() => set({ toleranceMm: mm })}>{t('Übernehmen', 'Use')}</button>}</td></tr>)}</tbody></table>
      : <button disabled={busy} onClick={count}>{busy ? t('Wird geprüft …', 'Testing …') : t('Befunde je Toleranz zählen', 'Count findings per tolerance')}</button>}
    <p className="muted">{t('Zu klein: Berührungen und Rundungsfehler erscheinen als Kollision. Zu groß: Echte Überschneidungen verschwinden aus der Liste, bleiben aber im Modell.', 'Too small: contacts and rounding errors appear as clashes. Too large: real overlaps vanish from the list but stay in the model.')}</p>
  </div>;
}

export function ClashTab() {
  const { sol, lang, t, look } = useApp();
  const { d, r, set } = useRules();
  const group: Record<ClashGroup, string> = { pipe: t('Rohr', 'Pipe'), comp: t('Bauteil', 'Component'), free: t('Freies Produkt', 'Free product'), beam: t('Unterzug', 'Beam'), roof: t('Dachtragwerk', 'Roof structure'), top: t('Solar, Dachfenster, Schornstein', 'Solar, roof window, chimney'), duct: t('Luftkanal', 'Air duct'), tray: t('Kabeltrasse', 'Cable tray'), hanger: t('Halterung', 'Hanger') };
  const pair = (p: ClashPair, v: { off?: boolean; mm?: number }) => {
    const pairs = { ...r.pairs };
    const next = { ...pairs[p], ...v };
    if (!next.off) delete next.off;
    if (next.mm === undefined) delete next.mm;
    if (Object.keys(next).length) pairs[p] = next; else delete pairs[p];
    set({ pairs });
  };
  const kinds = { hard: t('Hart', 'Hard'), clearance: t('Weich', 'Soft'), space: t('Freiraum', 'Clear space') };
  const count = (k: keyof typeof kinds) => sol.clashes.filter((c) => c.kind === k).length;
  return (
    <div className="clash">
      <div className="cset">
        <Check label={t('Harte Kollisionen: Körper überschneiden sich', 'Hard clashes: bodies overlap')} checked={r.hard} onChange={(hard) => set({ hard })} />
        <Check label={t('Weiche Kollisionen: Mindestabstand unterschritten', 'Soft clashes: closer than the minimum distance')} checked={r.soft} onChange={(soft) => set({ soft })} />
        <Check label={t('Freiräume: Körper im Bedien-, Montage-, Wartungs- oder eigenen Freiraum', 'Clear spaces: bodies in a service, mounting, maintenance or own clear space')} checked={r.space} onChange={(space) => set({ space })} />
        <Check label={t('Türen und Fenster: Körper in der Öffnung oder im freien Bereich davor', 'Doors and windows: bodies in the opening or in the free area in front of it')} checked={r.openings} onChange={(openings) => set({ openings })} />
        <Check label={t('Dach: Körper im Tragwerk oder in der Dachdeckung, Solarfelder am Rand oder übereinander', 'Roof: bodies in the structure or the covering, solar fields at the edge or on each other')} checked={r.roof} onChange={(roof) => set({ roof })} />
        <Check label={t('Teile desselben Bündels nicht gegeneinander prüfen', 'Do not test parts of the same bundle against each other')} checked={r.skipBundles} onChange={(skipBundles) => set({ skipBundles })} />
        <div className="grid2">
          <Num label={t('Toleranz hart', 'Hard tolerance')} unit="mm" value={r.toleranceMm} max={100} onChange={(v) => set({ toleranceMm: v! })} />
          <Num label={t('Mindestabstand weich', 'Soft minimum distance')} unit="mm" nullable placeholder={String(d.rules.clearanceMm)} value={r.distanceMm} max={1000} onChange={(distanceMm) => set({ distanceMm })} />
        </div>
        {r.openings && <><div className="grid2">
          <Num label={t('Frei vor Türen', 'Free at doors')} unit="mm" value={r.doorMm} max={3000} onChange={(v) => set({ doorMm: v! })} />
          <Num label={t('Frei vor Fenstern', 'Free at windows')} unit="mm" value={r.windowMm} max={3000} onChange={(v) => set({ windowMm: v! })} />
        </div><p className="muted">{t('Auf der Seite, zu der eine Tür öffnet, zählt mindestens ihre Breite. Die Voreinstellungen sind Planungswerte, keine Normwerte.', 'On the side to which a door opens, at least its width counts. The defaults are planning values, not values of a standard.')}</p></>}
        <p className="muted">{t(`Leer: ${d.rules.clearanceMm} mm wie in der Auslegung. Diese Werte ändern nur die Prüfung, nicht die Rohrführung.`, `Empty: ${d.rules.clearanceMm} mm as in the sizing rules. These values change only the test, not the pipe routing.`)}</p>
        <Pick label={t(`Dämmung (${d.rules.insulationMm} mm)`, `Insulation (${d.rules.insulationMm} mm)`)} value={r.insulation} options={[['soft', t('zählt beim Mindestabstand', 'counts for the minimum distance')], ['both', t('zählt auch als harter Körper', 'also counts as a hard body')], ['none', t('nicht berücksichtigen', 'ignore')]]} onChange={(insulation) => set({ insulation })} />
        <table className="pairs"><thead><tr><th>{t('Prüfpaar', 'Pair')}</th><th>{t('Prüfen', 'Test')}</th><th>{t('Eigener Abstand', 'Own distance')}</th></tr></thead><tbody>{PAIRS.map((p) => {
          const [a, b] = p.split('-') as [ClashGroup, ClashGroup];
          const name = `${group[a]} – ${group[b]}`;
          return <tr key={p}><td>{name}</td><td><input type="checkbox" aria-label={`${name}: ${t('prüfen', 'test')}`} checked={!r.pairs[p]?.off} onChange={(e) => pair(p, { off: !e.target.checked })} /></td><td><Num label={`${name}: mm`} unit="mm" nullable placeholder={String(r.distanceMm ?? d.rules.clearanceMm)} value={r.pairs[p]?.mm ?? null} max={1000} onChange={(v) => pair(p, { mm: v ?? undefined })} /></td></tr>;
        })}</tbody></table>
        <button onClick={() => set(CLASH)}>{t('Voreinstellung', 'Defaults')}</button>
        <Tolerance />
      </div>
      <div className="cres">
        <p className="muted">{(Object.keys(kinds) as (keyof typeof kinds)[]).map((k) => `${kinds[k]}: ${count(k)}`).join(' · ')}. {t('Anklicken zeigt die Stelle in 3D. Stehende Produkte werden mit ihren gezeichneten Teilen geprüft, alles andere mit dem Hüllkörper; Sparren und Pfetten mit ihrer schrägen Form.', 'Click a row to see it in 3D. Standing products are tested with their drawn parts, everything else with its envelope; rafters and purlins with their sloped shape.')}</p>
        {sol.clashes.length > 0 ? <table><thead><tr><th>{t('Art', 'Type')}</th><th>{t('Objekt', 'Object')}</th><th>{t('gegen', 'against')}</th><th className="n">{t('Maß', 'Size')}</th></tr></thead><tbody>{sol.clashes.slice(0, 300).map((c, i) => (
          <tr key={i} className="click" onClick={() => look([c.a, c.b], c.at)}><td><button className="cell"><i className={`dot ${c.kind === 'hard' ? 'error' : 'warning'}`} /> {kinds[c.kind]}</button></td><td>{nameOf(sol, c.a, lang)}</td><td>{c.b === 'room' ? t('Raumgrenze', 'Room boundary') : nameOf(sol, c.b, lang)}{c.space && c.space !== 'edge' && `, ${spaceName(c.space, t)}`}</td>
            <td className="n">{c.distance < 0 ? `${fmt(lang, -c.distance * 1000, 0)} mm ${c.space === 'edge' ? (c.kind === 'hard' ? t('über den Rand', 'beyond the edge') : t('zu nah', 'too close')) : c.kind === 'space' ? (c.b === 'room' ? t('fehlen', 'short') : t('im Freiraum', 'inside')) : t('Überschneidung', 'overlap')}` : `${fmt(lang, c.distance * 1000, 0)} mm ${t('Abstand', 'distance')}`}</td></tr>
        ))}</tbody></table> : <p className="empty">{t('Keine Kollision mit diesen Einstellungen.', 'No clash with these settings.')}</p>}
      </div>
    </div>
  );
}

/** Clear distances entered by the engineer, and the spaces the manufacturer supplies. */
export function ClearFold({ ids }: { ids: string[] }) {
  const { project: { design: d }, sol, change, vis, setVis, lang, t } = useApp();
  const lists = ids.map((id) => clearsOf(d.free?.find((x) => x.id === id) ?? d.overrides[id]));
  const [chosen, setUse] = useState<ClearUse | '' | null>(null);
  const use = chosen ?? lists[0]?.[0]?.use ?? '';
  const now = lists.map((l) => l.find((x) => (x.use ?? '') === use));
  const c: Clear = now[0] ?? { ...NO_CLEAR, ...(use && { use }) };
  const mixed = now.some((x) => JSON.stringify(x) !== JSON.stringify(now[0]));
  const given = useMemo(() => (ids.length === 1 ? spaces(d, sol.net, sol.geo).filter((s) => s.owner === ids[0] && !s.own) : []), [ids, d, sol]);
  const names: [Exclude<keyof Clear, 'use'>, string][] = [['front', t('Vorne', 'Front')], ['back', t('Hinten', 'Back')], ['left', t('Links', 'Left')], ['right', t('Rechts', 'Right')], ['top', t('Oben', 'Top')], ['bottom', t('Unten', 'Bottom')]];
  const set = (v: Clear) => { change(setClear(d, ids, anyClear(v) ? v : undefined, v.use)); setVis({ spaces: true, hideSpaces: vis.hideSpaces.filter((k) => k !== (v.use ?? 'own')) }); };
  return (
    <Fold id="clear" title={t('Freiraum', 'Clear space')} note={lists.some((l) => l.length) || given.length ? '●' : undefined}>
      {given.map((s, i) => <Row key={i} label={spaceName(s.kind, t)}>{s.max.map((v, k) => fmt(lang, (v - s.min[k]!) * 1000, 0)).join(' × ')} mm</Row>)}
      <p className="muted">{given.length ? t('Oben die Angaben des Herstellers, hier eigene Abstände dazu:', 'Above is what the manufacturer supplies. Own distances in addition:') : t('Eigene Abstände um den Hüllkörper, in mm.', 'Own distances around the envelope, in mm.')}</p>
      {mixed && <p className="muted">{t('Die gewählten Objekte haben verschiedene Werte. Eine Eingabe gilt für alle.', 'The selected objects have different values. An entry applies to all.')}</p>}
      <Pick<ClearUse | ''> label={t('Der Freiraum ist für', 'The space is for')} value={use} options={(['service', 'assembly', 'maintenance', ''] as const).map((k) => [k, `${k === '' ? t('nicht angegeben', 'not stated') : k === 'service' ? t('Bedienung', 'Service') : k === 'assembly' ? t('Montage', 'Mounting') : t('Wartung', 'Maintenance')}${lists.some((l) => l.some((x) => (x.use ?? '') === k)) ? ' ●' : ''}`])} onChange={setUse} />
      <div className="grid3">{names.map(([k, l]) => <Num key={k} label={l} unit="mm" max={5000} value={c[k]} onChange={(v) => set({ ...c, [k]: v! })} />)}</div>
      {now.some(Boolean) && <button onClick={() => set({ ...NO_CLEAR, use: c.use })}>{t('Diese Abstände entfernen', 'Remove these distances')}</button>}
    </Fold>
  );
}

/** Distances of two selected objects. */
export function BetweenRows() {
  const { project: { design: d }, sol, picked, dim, addDims, lang, t } = useApp();
  const units = unitsOf(d, picked);
  const all = useMemo(() => boxes(d, sol.geo), [d, sol]);
  if (units.length !== 2) return null;
  const [a, b] = units.map((u) => u.ids.map((x) => all.get(x)).filter((x): x is Box => !!x)) as [Box[], Box[]];
  if (!a.length || !b.length) return null;
  const m = between(union(a), union(b), dim.mode);
  return (
    <Fold id="between" title={dim.mode === 'clear' ? t('Lichter Abstand', 'Clear distance') : t('Abstand der Mitten', 'Distance between centres')} open>
      {m.lines.map((l) => <Row key={l.axis} label={[t('Längs, x', 'Along x'), t('Quer, y', 'Along y'), t('Hoch, z', 'Along z')][l.axis]!}>{dimText(lang, dim, l.value)}</Row>)}
      <Row label={t('Kürzeste Verbindung', 'Shortest')}>{m.direct.value ? dimText(lang, dim, m.direct.value) : t('berühren oder überschneiden sich', 'touch or overlap')}</Row>
      <div className="addrow"><button onClick={addDims}>{t('Als Maß behalten', 'Keep as dimension')}</button></div>
    </Fold>
  );
}

/** Places the selection at a fixed distance from the first object or from a wall. */
export function DistanceForm() {
  const { project: { design: d }, sol, picked, movable, dim, t } = useApp();
  const units = useMemo(() => unitsOf(d, picked), [d, picked]);
  const rest = units.slice(1).filter((u) => movable.includes(u.ids[0]!)).map((u) => u.ids);
  const [to, setTo] = useState<'first' | 'wall'>(rest.length ? 'first' : 'wall');
  const [way, setWay] = useState('0+');
  const [mode, setMode] = useState<DimMode>(dim.mode);
  const [mm, setMm] = useState(100);
  const axis = Number(way[0]) as Axis;
  const dir = way[1] === '+' ? 1 : -1;
  const first = to === 'first' && rest.length > 0;
  const result = useMemo(() => {
    const walls = [['room:left', 'room:right'], ['room:back', 'room:front'], ['room:floor', 'room:ceiling']] as const;
    const row = first ? [units[0]!.ids, ...rest] : [[walls[axis][dir > 0 ? 0 : 1]], ...units.filter((u) => movable.includes(u.ids[0]!)).map((u) => u.ids)];
    return preview(d, sol.geo, movable, (x) => layAt(x, sol.geo, row, axis, dir, mm / 1000, first ? mode : 'clear'), true);
  }, [d, sol, units, movable, first, axis, dir, mm, mode]);
  const ways: [string, string][] = first
    ? [['0+', t('nach rechts', 'to the right')], ['0-', t('nach links', 'to the left')], ['1+', t('nach vorne', 'to the front')], ['1-', t('nach hinten', 'to the back')], ['2+', t('nach oben', 'upwards')], ['2-', t('nach unten', 'downwards')]]
    : [['0+', t('von der linken Wand', 'from the left wall')], ['0-', t('von der rechten Wand', 'from the right wall')], ['1+', t('von der Rückwand', 'from the back wall')], ['1-', t('von der Vorderwand', 'from the front wall')], ['2+', t('vom Boden', 'from the floor')], ['2-', t('von der Decke', 'from the ceiling')]];
  return (
    <Frame title={t('Im festen Abstand anordnen', 'Place at a fixed distance')} result={result}>
      {rest.length > 0 && <Pick label={t('Beginnt bei', 'Starts at')} value={to} options={[['first', t('zuerst gewähltem Objekt', 'the object selected first')], ['wall', t('Wand, Boden oder Decke', 'a wall, the floor or the ceiling')]]} onChange={setTo} />}
      <Pick label={t('Richtung', 'Direction')} value={way} options={ways} onChange={setWay} />
      <Num label={first && mode === 'centre' ? t('Abstand Mitte zu Mitte', 'Distance centre to centre') : t('Lichter Abstand', 'Clear distance')} unit="mm" max={50000} value={mm} onChange={(v) => setMm(v!)} />
      <div className="addrow presets" role="group" aria-label={t('Vorgegebene Abstände in mm', 'Predefined distances in mm')}>{PRESETS.map((v) => <button key={v} aria-pressed={v === mm} onClick={() => setMm(v)}>{v}</button>)}</div>
      {first && <Pick label={t('Gemessen', 'Measured')} value={mode} options={[['clear', t('zwischen den Hüllkörpern', 'between the envelopes')], ['centre', t('von Mitte zu Mitte', 'from centre to centre')]]} onChange={setMode} />}
      {units.length > 2 && <p className="muted">{t('Jedes weitere Objekt steht im selben Abstand zum vorigen, in der Reihenfolge der Auswahl.', 'Each further object has the same distance to the one before, in the order of selection.')}</p>}
    </Frame>
  );
}

/** Kept dimensions of the project. */
export function DimList() {
  const { project: { design: d }, sol, dim, change, lang, t } = useApp();
  const all = useMemo(() => withRoom(d, boxes(d, sol.geo)), [d, sol]);
  const list = (d.dimensions ?? []).map((x) => ({ x, m: dimensionOf(x, all) }));
  if (!list.length) return null;
  const name = (id: string) => roomName(id, t) ?? d.groups?.find((g) => g.id === id)?.name ?? nameOf(sol, id, lang);
  return (
    <Fold id="dims" title={t('Maße', 'Dimensions')} note={`${list.length}`} open>
      <ul className="dims">{list.map(({ x, m }) => <li key={x.id}><span>{x.points ? t('Punkt – Punkt', 'Point – point') : `${name(x.a!)} – ${name(x.b!)}`}<b>{m ? dimLines(m, dim).map((l) => `${l.axis === null ? '' : 'xyz'[l.axis]} ${dimText(lang, dim, l.value)}`).join(', ') || t('kein Abstand', 'no distance') : t('Objekt fehlt', 'object is missing')}</b></span><button aria-label={t('Maß entfernen', 'Remove dimension')} onClick={() => change(removeDimensions(d, [x.id]))}>×</button></li>)}</ul>
    </Fold>
  );
}
export const roomName = (id: string, t: T): string | null => (({ 'room:left': t('linke Wand', 'left wall'), 'room:right': t('rechte Wand', 'right wall'), 'room:back': t('Rückwand', 'back wall'), 'room:front': t('Vorderwand', 'front wall'), 'room:floor': t('Boden', 'floor'), 'room:ceiling': t('Decke', 'ceiling') }) as Record<string, string>)[id] ?? null;
