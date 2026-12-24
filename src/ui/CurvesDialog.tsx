import { useMemo, type ReactNode } from 'react';
import {
  atBand, bandsOf, curveCircuits, curveOf, designSlope, EXPONENT, installed, kvsChoices, loadAt, operation, pumpAt, pumpHead, pumpSettings, reliefFlow, reliefsOf, supplyFor, valveCurve,
  type Shape, type ValveCurve,
} from '../core/curves';
import { insertItem, setOverride } from '../core/edit';
import { kvLoss } from '../core/hydraulics';
import type { CircuitInput, HeatingCurve, Kind, Override, PumpControl } from '../core/model';
import { KVS_SERIES } from '../core/pipes';
import { fmt, nameOf } from '../i18n';
import { csv } from '../io/report';
import { curveTable } from '../io/curveReport';
import { Chart, type Line } from './Chart';
import { useApp } from './context';
import { Dialog } from './Dialog';
import { Badge, Check, Num, Pick, Row } from './fields';

export type CurveTab = 'heating' | 'pump' | 'valve' | 'kvs' | 'relief';
export interface CurveView { tab: CurveTab; id?: string | null }

const range = (a: number, b: number, n: number) => Array.from({ length: n + 1 }, (_, i) => a + ((b - a) * i) / n);
const up = (x: number) => { const e = 10 ** Math.floor(Math.log10(Math.max(x, 1e-6))); return [1, 1.5, 2, 3, 4, 5, 6, 8, 10].map((k) => k * e).find((k) => k >= x * 1.05)!; };

function List({ head, rows, strong }: { head: ReactNode[]; rows: ReactNode[][]; strong?: number }) {
  return <div className="tablewrap"><table><thead><tr>{head.map((h, i) => <th key={i}>{h}</th>)}</tr></thead><tbody>{rows.map((r, i) => <tr key={i} className={i === strong ? 'on' : ''}>{r.map((c, j) => <td key={j}>{c}</td>)}</tr>)}</tbody></table></div>;
}

/** Heating curve, pump, valves and relief valve of the design, with their settings. */
export function CurvesDialog({ view, setView, download, onClose }: { view: CurveView; setView: (v: CurveView) => void; download: (name: string, text: string) => void; onClose: () => void }) {
  const { t, sol, lang } = useApp();
  const tabs: [CurveTab, string][] = [['heating', t('Heizkurve', 'Heating curve')], ['pump', t('Pumpe und Betrieb', 'Pump and operation')], ['valve', t('Durchflusskurve', 'Valve flow curve')], ['kvs', t('Kvs-Diagramm', 'Kvs diagram')], ['relief', t('Überströmventil', 'Relief valve')]];
  const c = view.id ? sol.net.components.get(view.id) : undefined;
  const circuits = curveCircuits(sol.design);
  const wanted = c?.circuit ?? view.id;
  const circuit = circuits.find((x) => x.id === wanted) ?? circuits[0];
  const pick = (tab: CurveTab) => setView({ tab, id: view.id ?? null });
  const tables = () => download('_curves.csv', curveCircuits(sol.design).map((x) => { const q = curveTable(sol, x, lang); return `${q.title}\r\n${csv(q, lang).replace(/^\uFEFF/, '')}`; }).join('\r\n'));
  return (
    <Dialog id="curves" title={t('Kennlinien und Betrieb', 'Curves and operation')} cls="curves" free onClose={onClose} header={<button disabled={!circuits.length} onClick={tables}>{t('Tabellen CSV', 'Tables CSV')}</button>}>
      <nav className="tabs" role="tablist">{tabs.map(([k, l]) => <button key={k} role="tab" aria-selected={view.tab === k} onClick={() => pick(k)}>{l}</button>)}</nav>
      <div className="scroll">
        {(view.tab === 'heating' || view.tab === 'pump') && (circuit
          ? <><Circuits list={circuits} now={circuit} set={(id) => setView({ ...view, id })} />{view.tab === 'heating' ? <Heating c={circuit} /> : <Pumping c={circuit} />}</>
          : <p className="muted">{t('Kein Heizkreis mit Heizkurve. Trinkwarmwasser läuft mit fester Temperatur.', 'No circuit with a heating curve. Hot water runs at a fixed temperature.')}</p>)}
        {(view.tab === 'valve' || view.tab === 'kvs') && <Valves view={view} setView={setView} />}
        {view.tab === 'relief' && <Reliefs view={view} setView={setView} />}
      </div>
    </Dialog>
  );
}

const Circuits = ({ list, now, set }: { list: CircuitInput[]; now: CircuitInput; set: (id: string) => void }) => { const { t } = useApp(); return <div className="curvepick"><Pick label={t('Heizkreis', 'Circuit')} value={now.id} options={list.map((x) => [x.id, x.name] as const)} onChange={set} /></div>; };

function useCurve(c: CircuitInput) {
  const { project: { design: d }, change } = useApp();
  return (p: { [K in keyof HeatingCurve]?: HeatingCurve[K] | undefined | null }) => {
    const next = Object.fromEntries(Object.entries({ ...c.curve, ...p }).filter(([, v]) => v !== undefined && v !== null)) as HeatingCurve;
    change({ ...d, circuits: d.circuits.map((x) => { if (x.id !== c.id) return x; const { curve: _, ...rest } = x; return Object.keys(next).length ? { ...rest, curve: next } : rest; }) });
  };
}
function useOwn(id: string) {
  const { project: { design: d }, change } = useApp();
  return (p: { [K in keyof Override]?: Override[K] | undefined }) => change(setOverride(d, id, p));
}
/** Merges a part of a setting; an emptied field goes, and an empty setting goes as a whole. */
function merged<T extends object>(old: T | undefined, p: { [K in keyof T]?: T[K] | null | undefined }): T | undefined {
  const x = Object.entries({ ...old, ...p }).filter(([, v]) => v !== undefined && v !== null);
  return x.length ? (Object.fromEntries(x) as T) : undefined;
}

function Heating({ c }: { c: CircuitInput }) {
  const { sol, lang, t } = useApp();
  const set = useCurve(c);
  const k = curveOf(c);
  const rows = useMemo(() => operation(sol, c), [sol, c]);
  const xs = range(k.outdoor, k.room, 48);
  const pts = (f: (x: number) => number) => xs.map((x): [number, number] => [x, f(x)]);
  const all = xs.map((x) => loadAt(sol, c, x));
  const ph = (v: number, d = 1) => fmt(lang, v, d);
  const top = Math.max(c.supplyT, supplyFor(c, k.outdoor), k.max ?? 0);
  const cold = rows[0]!;
  const warm = rows.reduce((a, b) => (Math.abs(b.room - k.room) > Math.abs(a.room - k.room) ? b : a));
  return <div className="curvegrid">
    <section>
      <h3>{t('Einstellung am Regler', 'Setting of the controller')}</h3>
      <div className="grid2">
        <Num label={t('Steigung', 'Slope')} unit="K/K" nullable min={0.05} max={5} value={c.curve?.slope ?? null} placeholder={ph(designSlope(c), 2)} onChange={(slope) => set({ slope })} />
        <Num label={t('Niveau (Parallelverschiebung)', 'Level (parallel shift)')} unit="K" nullable min={-20} max={20} value={c.curve?.level ?? null} placeholder="0" onChange={(level) => set({ level })} />
        <Num label={t('Vorlauf mindestens', 'Supply at least')} unit="°C" nullable min={10} max={100} value={c.curve?.min ?? null} placeholder={t('keine', 'none')} onChange={(min) => set({ min })} />
        <Num label={t('Vorlauf höchstens', 'Supply at most')} unit="°C" nullable min={15} max={105} value={c.curve?.max ?? null} placeholder={t('keine', 'none')} onChange={(max) => set({ max })} />
      </div>
      <h3>{t('Grundlagen', 'Basis')}</h3>
      <div className="grid2">
        <Num label={t('Norm-Außentemperatur', 'Design outdoor temperature')} unit="°C" nullable min={-50} max={15} value={c.curve?.outdoor ?? null} placeholder={ph(k.outdoor, 0)} onChange={(outdoor) => set({ outdoor })} />
        <Num label={t('Raumtemperatur', 'Room temperature')} unit="°C" nullable min={5} max={28} value={c.curve?.room ?? null} placeholder={ph(k.room, 0)} onChange={(room) => set({ room })} />
        <Num label={t('Heizgrenze außen', 'Heating limit outdoors')} unit="°C" nullable min={0} max={25} value={c.curve?.limit ?? null} placeholder={ph(k.limit, 0)} onChange={(limit) => set({ limit })} />
        <Num label={t('Heizkörperexponent n', 'Emitter exponent n')} nullable min={0.8} max={2} value={c.curve?.n ?? null} placeholder={ph(EXPONENT[c.type], 2)} onChange={(n) => set({ n })} />
      </div>
      <button disabled={!c.curve || !(['slope', 'level', 'min', 'max'] as const).some((x) => c.curve![x] !== undefined)} onClick={() => set({ slope: null, level: null, min: null, max: null })}>{t('Kurve aus der Auslegung', 'Curve from the design')}</button>
      <div className="note">{t('Orange Werte sind Startwerte des Programms. Norm-Außentemperatur des Ortes und Exponent aus dem Datenblatt bitte eintragen.', 'Orange values are starting values of the program. Please enter the design outdoor temperature of the site and the exponent from the data sheet.')}</div>
    </section>
    <section>
      <Chart title={t('Heizkurve', 'Heating curve')} x={{ name: t('Außentemperatur', 'Outdoor temperature'), unit: '°C', from: k.outdoor, to: k.room }} y={{ name: t('Temperatur', 'Temperature'), unit: '°C', from: Math.floor((k.room - 2) / 5) * 5, to: Math.ceil((top + 3) / 5) * 5, digits: 1 }}
        lines={[{ name: t('Vorlauf eingestellt', 'Supply set'), cls: 'c1', points: pts((x) => supplyFor(c, x)) }, { name: t('Vorlauf nötig', 'Supply needed'), cls: 'c2', dash: true, points: all.map((l) => [l.outdoor, l.need]) }, { name: t('Rücklauf', 'Return'), cls: 'c3', points: all.filter((l) => l.flow > 0).map((l) => [l.outdoor, l.ret]) }]}
        marks={[{ x: k.outdoor, y: c.supplyT, label: `${t('Auslegung', 'Design')} ${ph(c.supplyT, 0)} °C`, cls: 'c2' }]} />
      <List head={[t('Außen °C', 'Outdoor °C'), t('Last %', 'Load %'), t('nötig °C', 'needed °C'), t('Vorlauf °C', 'Supply °C'), t('Rücklauf °C', 'Return °C'), t('Raum ohne Regelung °C', 'Room, no control °C')]}
        rows={rows.map((l) => [ph(l.outdoor, 0), ph(l.load * 100, 0), ph(l.need), ph(l.supply), ph(l.ret), ph(l.room)])} />
      <div className={`note${cold.short ? ' warning' : ''}`}>
        {cold.short ? t(`Bei ${ph(cold.outdoor, 0)} °C reicht die Kurve nicht: Der Raum erreicht nur ${ph(cold.room)} °C.`, `At ${ph(cold.outdoor, 0)} °C the curve is too low: the room reaches only ${ph(cold.room)} °C.`)
          : Math.abs(warm.room - k.room) > 0.5 ? t(`Ohne Raumregelung würde der Raum bis ${ph(warm.room)} °C warm. Die Kurve kann tiefer liegen.`, `Without room control the room would reach ${ph(warm.room)} °C. The curve can be lower.`)
            : t('Die Kurve deckt den Bedarf bei jeder Außentemperatur.', 'The curve meets the need at every outdoor temperature.')}
      </div>
      {sol.flows.headerSupplyT + 0.05 < supplyFor(c, k.outdoor) && <div className="note warning">{t(`Der Verteiler liefert in der Auslegung nur ${ph(sol.flows.headerSupplyT)} °C.`, `In the design the header delivers only ${ph(sol.flows.headerSupplyT)} °C.`)}</div>}
    </section>
  </div>;
}

function Pumping({ c }: { c: CircuitInput }) {
  const { sol, lang, t, select } = useApp();
  const pump = [...sol.hyd.pumps.values()].find((p) => p.circuit === c.id);
  const set = useOwn(pump?.id ?? '');
  const curve = useCurve(c);
  const rows = useMemo(() => operation(sol, c), [sol, c]);
  if (!pump || pump.dp.value === null) return <p className="muted">{t('Dieser Kreis hat keine Pumpe.', 'This circuit has no pump.')}</p>;
  const o = sol.design.overrides[pump.id];
  const s = pumpSettings(o, pump.dp.value);
  const own = (p: { [K in keyof PumpControl]?: PumpControl[K] | null }) => set({ control: merged<PumpControl>({ ...o?.control, mode: s.mode }, p) });
  const duty = { volume: pump.volume, dp: pump.dp.value, headM: pump.headM };
  const head = (v: number) => pumpHead(s, duty, o?.product?.curve, v);
  const ok = pump.volume > 0 && pump.dp.value > 0;
  const vm = pump.volume * 1.25;
  const line = range(0, vm, 40).flatMap((v): [number, number][] => { const h = ok ? head(v) : null; return h === null ? [] : [[v, h]]; });
  const f = (x: number | null, d = 1) => (x === null ? '–' : fmt(lang, x, d));
  const ym = up(Math.max(duty.dp, ...line.map((p) => p[1])));
  const mid = rows.filter((l) => l.flow > 0 && l.volume && l.head !== null);
  const bypass = rows.some((l) => l.bypass !== null);
  const mixed = rows.some((l) => l.lift !== null);
  return <div className="curvegrid">
    <section>
      <h3>{t('Regelung der Pumpe', 'Pump control')}</h3>
      <Pick label={t('Regelart', 'Control mode')} value={s.mode} options={[['const', t('Konstantdruck Δp-c', 'Constant pressure Δp-c')], ['prop', t('Proportionaldruck Δp-v', 'Proportional pressure Δp-v')], ['fixed', t('Feste Drehzahl', 'Fixed speed')]]} onChange={(mode) => own({ mode })} />
      {s.mode !== 'fixed' ? <Num label={t('Sollwert Förderdruck', 'Set head')} unit="kPa" nullable min={0.5} max={1500} value={o?.control?.head ?? null} placeholder={f(duty.dp)} onChange={(v) => own({ head: v })} />
        : s.source === 'curve' ? <p className="muted">{t('Kennlinie aus dem Produkt.', 'Curve taken from the product.')}</p>
          : <Num label={t('Förderdruck bei Durchfluss null', 'Head at zero flow')} unit="kPa" nullable min={duty.dp} max={3000} value={o?.control?.zero ?? null} placeholder={t('aus Datenblatt', 'data sheet')} onChange={(v) => own({ zero: v })} />}
      <Check label={t('Thermostat- oder Zonenventile drosseln den Durchfluss', 'Thermostatic or zone valves throttle the flow')} checked={c.curve?.zoneControl !== false} onChange={(v) => curve({ zoneControl: v ? null : false })} />
      <Row label={t('Auslegung', 'Design')}>{f(pump.volume, 2)} m³/h, {f(duty.dp)} kPa <Badge q={pump.dp.quality} /></Row>
      <button className="link" onClick={() => select(pump.id)}>{t('Pumpe zeigen', 'Show the pump')}</button>
      {pump.missing.length > 0 && <div className="note warning">{t('Es fehlen Druckverluste. Der Förderdruck ist nur ein Mindestwert.', 'Pressure losses are missing. The head is only a minimum.')}</div>}
      {s.mode === 'fixed' && s.source === null && <div className="note warning">{t('Ohne Kennlinie oder Druck bei Durchfluss null rechnet das Programm die feste Drehzahl nicht.', 'Without a curve or the head at zero flow the program does not calculate a fixed speed.')}</div>}
      {s.mode === 'fixed' && s.source === 'input' && <div className="note">{t('Kennlinie als Parabel durch beide Punkte genähert.', 'Curve approximated by a parabola through both points.')}</div>}
    </section>
    <section>
      <Chart title={t('Pumpe und Anlage', 'Pump and system')} x={{ name: t('Durchfluss', 'Flow'), unit: 'm³/h', from: 0, to: vm || 1, digits: 2 }} y={{ name: t('Förderdruck', 'Head'), unit: 'kPa', from: 0, to: ym, digits: 1 }}
        lines={[{ name: t('Pumpe', 'Pump'), cls: 'c1', points: line }, ...(ok ? [{ name: t('Anlage, Ventile offen', 'System, valves open'), cls: 'c3', dash: true, points: range(0, vm, 40).map((v) => [v, duty.dp * (v / duty.volume) ** 2]) } satisfies Line] : []), { name: t('Betrieb über das Jahr', 'Operation over the season'), cls: 'c2', points: mid.map((l) => [l.volume!, l.head!]) }]}
        marks={[{ x: duty.volume, y: duty.dp, label: t('Auslegung', 'Design'), cls: 'c1' }, ...(mid.length ? [{ x: mid[mid.length - 1]!.volume!, y: mid[mid.length - 1]!.head!, label: `${f(mid[mid.length - 1]!.outdoor, 0)} °C`, cls: 'c2' as const }] : [])]} />
      <List head={[t('Außen °C', 'Outdoor °C'), t('Durchfluss %', 'Flow %'), t('Pumpe m³/h', 'Pump m³/h'), 'Δp kPa', t('Rest an Ventilen kPa', 'Left at valves kPa'), t('hydraulisch W', 'hydraulic W'), ...(mixed ? [t('Mischer Hub %', 'Mixer lift %')] : []), ...(bypass ? [t('Bypass m³/h', 'Bypass m³/h')] : [])]}
        rows={rows.map((l) => [f(l.outdoor, 0), f(l.flow * 100, 0), f(l.volume, 2), f(l.head), f(l.spare), f(l.hydraulicW, 1), ...(mixed ? [l.lift === null ? '–' : f(l.lift * 100, 0)] : []), ...(bypass ? [f(l.bypass, 2)] : [])])} />
      <div className="note">{t('Vereinfachung: Alle Verbraucher des Kreises drosseln gleich, der Verteiler behält seine Auslegungstemperatur. Hydraulische Leistung ist nicht die Stromaufnahme; dafür fehlt der Wirkungsgrad der Pumpe.', 'Simplification: all consumers of the circuit throttle alike, and the header keeps its design temperature. Hydraulic power is not the electric power; for that the pump efficiency is missing.')}</div>
      {rows.some((l) => l.spare !== null && l.spare > 20) && <div className="note warning">{t('An den Ventilen bleiben über 20 kPa übrig. Thermostatventile können dann rauschen: Proportionaldruck, kleineren Sollwert oder Differenzdruckregler prüfen.', 'More than 20 kPa is left at the valves. Thermostatic valves may then become noisy: consider proportional pressure, a lower set value or a differential pressure controller.')}</div>}
    </section>
  </div>;
}

const KINDS: Kind[] = ['mix3', 'zoneValve', 'balancing'];
function Valves({ view, setView }: { view: CurveView; setView: (v: CurveView) => void }) {
  const { sol, lang, t } = useApp();
  const list = [...sol.net.components.values()].filter((c) => KINDS.includes(c.kind)).sort((a, b) => KINDS.indexOf(a.kind) - KINDS.indexOf(b.kind));
  const label = (c: (typeof list)[number]) => { const u = sol.design.circuits.find((x) => x.id === c.circuit)?.consumers.find((x) => x.id === c.consumer); return `${nameOf(sol, c.id, lang)}${u ? `: ${u.name}` : ''}`; };
  const now = list.find((c) => c.id === view.id) ?? list.find((c) => c.circuit && c.circuit === view.id) ?? list[0];
  const v = now ? valveCurve(sol, now.id) : null;
  if (!now || !v) return <p className="muted">{t('Kein Mischventil, Zonenventil oder Strangregulierventil im Projekt.', 'No mixing valve, zone valve or balancing valve in the project.')}</p>;
  return <><div className="curvepick"><Pick label={t('Ventil', 'Valve')} value={now.id} options={list.map((c) => [c.id, label(c)] as const)} onChange={(id) => setView({ ...view, id })} /></div>{view.tab === 'valve' ? <Flow v={v} /> : <Kvs v={v} />}</>;
}

function Flow({ v }: { v: ValveCurve }) {
  const { sol, lang, t } = useApp();
  const set = useOwn(v.id);
  const o = sol.design.overrides[v.id];
  const own = (p: { [K in keyof NonNullable<Override['valve']>]?: NonNullable<Override['valve']>[K] | null }) => set({ valve: merged<NonNullable<Override['valve']>>(o?.valve, p) });
  const f = (x: number | null, d = 1) => (x === null ? '–' : fmt(lang, x, d));
  const hs = range(0, 1, 50);
  const a = v.authority;
  const rows = atBand(v.settings.rows, v.xp);
  const bands = bandsOf(v.settings.rows);
  const nums = rows.every((r) => r.at !== null) && new Set(rows.map((r) => r.at)).size === rows.length;
  const sorted = nums ? [...rows].sort((x, y) => x.at! - y.at!) : rows;
  const x = (i: number) => (nums ? sorted[i]!.at! : i + 1);
  const unit = v.settings.unit ? `, ${v.settings.unit}` : '';
  const kvTop = up(Math.max(v.need ?? 0, ...rows.map((r) => r.kv)));
  return <div className="curvegrid">
    <section>
      <Row label={t('Durchfluss in der Auslegung', 'Design flow')}>{f(v.volume, 3)} m³/h</Row>
      {v.kvs !== null && <Row label="kvs">{f(v.kvs, 2)} m³/h</Row>}
      <Row label="Δp">{f(v.dp, 2)} kPa</Row>
      <Row label={t('Ventilautorität', 'Valve authority')}>{f(a, 2)}</Row>
      {v.need !== null && <Row label={t('Nötiger kv', 'kv needed')}>{f(v.need, 3)} m³/h</Row>}
      {rows.length > 0 && v.kind !== 'mix3' && <>
        <h3>{t('Voreinstellung', 'Presetting')}</h3>
        {bands.length > 1 && <Pick label={t('Regeldifferenz Xp', 'Control difference Xp')} value={String(v.xp)} options={bands.map((b) => [String(b), `${f(b)} K`] as const)} onChange={(b) => own({ xp: Number(b), setting: null })} />}
        <Pick label={`${t('Einstellung', 'Setting')}${unit}`} value={v.chosen?.label ?? ''} options={[['', t('nicht gewählt', 'not chosen')], ...sorted.map((r) => [r.label, `${r.label}: kv ${f(r.kv, 3)}`] as const)]} onChange={(s) => own({ setting: s || null })} />
        {v.proposed ? v.proposed !== v.chosen && <button onClick={() => own({ setting: v.proposed!.label, ...(v.xp !== null && { xp: v.xp }) })}>{t(`Vorschlag ${v.proposed.label} übernehmen`, `Use proposed setting ${v.proposed.label}`)}</button> : v.need !== null && <div className="note warning">{t('Auch die größte Einstellung lässt zu wenig durch. Größeres Ventil wählen.', 'Even the largest setting lets too little through. Choose a larger valve.')}</div>}
        {v.share !== null && <Row label={t('Durchfluss mit dieser Einstellung', 'Flow with this setting')}>{f(v.share * 100, 0)} %</Row>}
        {v.settings.cut && <div className="note">{t('Die Tabelle des Herstellers ist im Projekt gekürzt.', 'The table of the manufacturer is shortened in the project.')}</div>}
      </>}
      <h3>{t('Kennlinie des Ventils', 'Valve characteristic')}</h3>
      <Pick label={t('Grundform', 'Basic form')} value={v.shape} options={[...(v.table ? [['table', t('Tabelle des Herstellers', 'Table of the manufacturer')] as const] : []), ['equal', t('gleichprozentig', 'equal percentage')] as const, ['linear', 'linear'] as const]} onChange={(shape: Shape | 'table') => own({ shape: shape === 'table' ? null : shape })} />
      {v.shape !== 'table' && <Num label={t('Stellverhältnis kvs/kvr', 'Rangeability kvs/kvr')} nullable min={5} max={1000} value={o?.valve?.r ?? null} placeholder={String(v.r)} onChange={(r) => own({ r })} />}
      {!v.own && <div className="note">{t('Gleichprozentig und 50 sind Startwerte. Der Katalog nennt die Form nicht eindeutig: bitte nach Datenblatt eintragen.', 'Equal percentage and 50 are starting values. The catalogue does not state the form clearly: please enter it from the data sheet.')}</div>}
    </section>
    <section>
      {rows.length > 1 && v.kind !== 'mix3' && <Chart title={t('Durchfluss nach Voreinstellung (Hersteller)', 'Flow by presetting (manufacturer)')} x={{ name: `${t('Einstellung', 'Setting')}${unit}`, unit: '', from: Math.min(0, x(0)), to: x(sorted.length - 1) }} y={{ name: 'kv', unit: 'm³/h', from: 0, to: kvTop, digits: 3 }}
        lines={[{ name: v.xp === null ? 'kv' : `kv, Xp ${f(v.xp)} K`, cls: 'c1', points: sorted.map((r, i) => [x(i), r.kv]) }, ...(v.need !== null ? [{ name: t('nötiger kv', 'kv needed'), cls: 'c2', dash: true, points: [[Math.min(0, x(0)), v.need], [x(sorted.length - 1), v.need]] } satisfies Line] : [])]}
        marks={(v.chosen ?? v.proposed) ? [{ x: x(sorted.indexOf((v.chosen ?? v.proposed)!)), y: (v.chosen ?? v.proposed)!.kv, label: `${v.chosen ? '' : `${t('Vorschlag', 'Proposed')} `}${(v.chosen ?? v.proposed)!.label}`, cls: 'c1' }] : []} />}
      <Chart title={t('Durchflusskurve über dem Hub', 'Flow over the valve lift')} x={{ name: t('Hub', 'Lift'), unit: '%', from: 0, to: 100, digits: 0 }} y={{ name: t('Durchfluss', 'Flow'), unit: '%', from: 0, to: 100, digits: 0 }}
        lines={[{ name: t('Grundkennlinie', 'Basic characteristic'), cls: 'c3', dash: true, points: hs.map((h) => [h * 100, v.basic(h) * 100]) }, ...(a !== null ? [{ name: `${t('Betriebskennlinie, Autorität', 'Installed characteristic, authority')} ${f(a, 2)}`, cls: 'c1', points: hs.map((h) => [h * 100, installed(v.basic(h), a) * 100]) } satisfies Line] : [])]} />
      <List head={[t('Hub %', 'Lift %'), 'kv/kvs %', ...(v.kvs ? ['kv m³/h'] : []), ...(a !== null ? [t('Durchfluss %', 'Flow %'), 'm³/h'] : [])]} rows={[0, 0.1, 0.25, 0.5, 0.75, 0.9, 1].map((h) => { const b = v.basic(h); return [f(h * 100, 0), f(b * 100, 0), ...(v.kvs ? [f(b * v.kvs, 3)] : []), ...(a !== null ? [f(installed(b, a) * 100, 0), f(installed(b, a) * v.volume, 3)] : [])]; })} />
      {a !== null && v.kind === 'mix3' && a < 0.3 && <div className="note warning">{t('Bei kleiner Autorität ändert sich der Durchfluss schon bei wenig Hub stark. Die Regelung kann schwingen.', 'With a low authority the flow changes strongly at little lift. The control may hunt.')}</div>}
    </section>
  </div>;
}

function Kvs({ v }: { v: ValveCurve }) {
  const { sol, lang, t } = useApp();
  const set = useOwn(v.id);
  const f = (x: number | null, d = 1) => (x === null ? '–' : fmt(lang, x, d));
  if (!(v.volume > 0)) return <p className="muted">{t('Durch dieses Ventil fließt in der Auslegung nichts.', 'No water flows through this valve in the design.')}</p>;
  const [y0, y1] = [0.1, 100];
  const x0 = 10 ** Math.floor(Math.log10(v.volume / 8));
  const x1 = x0 * 1000;
  const line = (kvs: number): [number, number][] => [[x0, kvLoss(x0, kvs, v.rho)], [x1, kvLoss(x1, kvs, v.rho)]];
  const flowAt = (kvs: number, dp: number) => kvs * Math.sqrt(dp / 100 / (v.rho / 1000));
  const series = KVS_SERIES.filter((k) => flowAt(k, y1) > x0 && flowAt(k, y0) < x1);
  const choices = kvsChoices(v);
  const o = sol.design.overrides[v.id];
  const locked = v.kind === 'balancing';
  const kv = v.kind === 'balancing' ? v.need : v.kvs;
  return <div className="curvegrid">
    <section>
      <Row label={t('Durchfluss', 'Flow')}>{f(v.volume, 3)} m³/h</Row><Row label="Δp">{f(v.dp, 2)} kPa</Row><Row label={v.kind === 'balancing' ? t('Nötiger kv', 'kv needed') : 'kvs'}>{f(kv, 2)} m³/h</Row><Row label={t('Ventilautorität', 'Valve authority')}>{f(v.authority, 2)}</Row>
      <h3>{t('Reihe zur Auswahl', 'Sizes to choose from')}</h3>
      <List head={['kvs m³/h', 'Δp kPa', t('Autorität', 'Authority'), '']} strong={choices.findIndex((x) => x.kvs === v.kvs)}
        rows={choices.map((x) => [f(x.kvs, 2), f(x.dp, 2), f(x.authority, 2), locked || o?.product?.props.kvs ? '' : x.kvs === v.kvs ? '✓' : <button className="link" onClick={() => set({ kvs: x.kvs })}>{t('wählen', 'choose')}</button>])} />
      {o?.kvs !== undefined && !locked && <button onClick={() => set({ kvs: undefined })}>{t('Automatisch wählen', 'Choose automatically')}</button>}
      <div className="note">{t('kv ist der Durchfluss in m³/h bei 1 bar Druckunterschied und Wasser mit 1000 kg/m³. Für Mischventile gilt eine Autorität um 0,5 als guter Wert; die Reihe ist die übliche Stufung, das Produkt entscheidet.', 'kv is the flow in m³/h at 1 bar pressure difference and water of 1000 kg/m³. For mixing valves an authority of about 0.5 is a good value; the series is the usual grading, the product decides.')}</div>
    </section>
    <section>
      <Chart log title={t('Kvs-Diagramm: Druckverlust über Durchfluss', 'Kvs diagram: pressure loss over flow')} x={{ name: t('Durchfluss', 'Flow'), unit: 'm³/h', from: x0, to: x1 }} y={{ name: 'Δp', unit: 'kPa', from: y0, to: y1 }}
        lines={[...series.map((k): Line => ({ name: `kvs ${k}`, cls: 'c4', points: line(k), quiet: true })), ...(kv ? [{ name: `${locked ? 'kv' : 'kvs'} ${f(kv, 2)}`, cls: 'c1', points: line(kv) } satisfies Line] : [])]}
        labels={series.flatMap((k) => { const at = [50, 20].map((dp) => ({ dp, x: flowAt(k, dp) })).find((p) => p.x > x0 * 1.2 && p.x < x1 / 1.2); return at ? [{ x: at.x, y: at.dp, text: fmt(lang, k, k === 0.63 ? 2 : k % 1 ? 1 : 0) }] : []; })}
        marks={v.dp !== null ? [{ x: v.volume, y: v.dp, label: t('Auslegung', 'Design'), cls: 'c2' }] : []} />
    </section>
  </div>;
}

function Reliefs({ view, setView }: { view: CurveView; setView: (v: CurveView) => void }) {
  const { sol, lang, t } = useApp();
  const list = reliefsOf(sol);
  const now = list.find((r) => r.id === view.id) ?? list.find((r) => sol.net.components.get(r.id)!.circuit === view.id) ?? list[0];
  return <>
    {now && <div className="curvepick"><Pick label={t('Ventil', 'Valve')} value={now.id} options={list.map((r) => [r.id, nameOf(sol, r.id, lang)] as const)} onChange={(id) => setView({ ...view, id })} /></div>}
    {now && <Relief id={now.id} />}
    <AddRelief done={(id) => setView({ ...view, id })} empty={!now} />
  </>;
}

/** Places the valve on the supply behind the pump of a circuit. */
function AddRelief({ done, empty }: { done: (id: string) => void; empty: boolean }) {
  const { project: { design: d }, sol, change, t } = useApp();
  const free = d.circuits.filter((c) => c.supply.some((x) => x.kind === 'pump') && ![...c.supply, ...c.ret].some((x) => x.kind === 'relief'));
  if (!free.length && !empty) return null;
  return <section className="addrelief"><h3>{t('Ventil einsetzen', 'Add a valve')}</h3>
    <p className="muted">{t('Das einstellbare Druckbegrenzungsventil öffnet, wenn Thermostatventile schließen und der Druck zwischen Vorlauf und Rücklauf steigt.', 'The adjustable pressure relief valve opens when thermostatic valves close and the pressure between supply and return rises.')}</p>
    <div className="addrow">{free.map((c) => <button key={c.id} onClick={() => { const i = c.supply.findIndex((x) => x.kind === 'check'); const p = c.supply.findIndex((x) => x.kind === 'pump'); const at = (i > p ? i : p) + 1; const next = insertItem(d, { circuit: c.id, side: 's', index: at }, 'relief'); change(next); done(`${c.id}.s.${next.circuits.find((x) => x.id === c.id)!.supply[at]!.id}`); }}>+ {c.name}</button>)}</div>
    {!free.length && <p className="muted">{sol.design.circuits.length ? t('Kein Heizkreis mit Pumpe im Vorlauf.', 'No circuit with a pump in the supply.') : t('Zuerst einen Heizkreis anlegen.', 'Add a circuit first.')}</p>}
  </section>;
}

function Relief({ id }: { id: string }) {
  const { sol, lang, t } = useApp();
  const set = useOwn(id);
  const r = reliefsOf(sol).find((x) => x.id === id)!;
  const o = sol.design.overrides[id];
  const own = (p: { [K in keyof NonNullable<Override['relief']>]?: number | null }) => set({ relief: merged<NonNullable<Override['relief']>>(o?.relief, p) });
  const f = (x: number | null, d = 1) => (x === null ? '–' : fmt(lang, x, d));
  const pump = sol.hyd.pumps.get(r.pump)!;
  const c = sol.net.components.get(id)!;
  const shares = [1, 0.8, 0.6, 0.4, 0.2, 0];
  const at = shares.map((m) => pumpAt(sol, c.circuit, m));
  const rho = pump.headM > 0 ? (pump.dp.value! * 1000) / (pump.headM * 9.81) : 990;
  const ym = up(Math.max(r.range?.[1] ?? 0, r.open + r.band * 1.5, ...at.map((x) => x.head ?? 0)));
  const flow = (open: number) => range(0, ym, 80).map((dp): [number, number] => [r.kvs ? reliefFlow({ open, band: r.band }, r.kvs, dp, rho) : 0, dp]);
  const xm = up(r.kvs ? reliefFlow(r, r.kvs, ym, rho) : 1);
  const labels = r.settings.filter((x) => x.label);
  const closed = at[at.length - 1]!;
  return <div className="curvegrid">
    <section>
      <h3>{t('Einstellung', 'Setting')}</h3>
      <Num label={t('Öffnungsdruck', 'Opening pressure')} unit="kPa" nullable min={1} max={1600} value={o?.relief?.open ?? null} placeholder={f(r.open, 0)} onChange={(open) => own({ open })} />
      {r.range && <input type="range" aria-label={t('Öffnungsdruck im Bereich des Produkts', 'Opening pressure within the range of the product')} min={r.range[0]} max={r.range[1]} step={(r.range[1] - r.range[0]) / 100} value={Math.max(r.range[0], Math.min(r.range[1], r.open))} onChange={(e) => own({ open: Number(Number(e.target.value).toFixed(1)) })} />}
      {labels.length > 1 && <Pick label={`${t('Skala des Herstellers', 'Scale of the manufacturer')}${r.unit ? `, ${r.unit}` : ''}`} value={String(labels.find((x) => Math.abs(x.kpa - r.open) < 0.05)?.kpa ?? '')} options={[['', '–'], ...labels.map((x) => [String(x.kpa), `${x.label}: ${f(x.kpa)} kPa`] as const)]} onChange={(x) => x && own({ open: Number(x) })} />}
      <Num label={t('Bereich bis ganz offen', 'Range up to fully open')} unit="kPa" nullable min={0.5} max={500} value={o?.relief?.band ?? null} placeholder={f(r.band, 0)} onChange={(band) => own({ band })} />
      <Num label="kvs" unit="m³/h" nullable min={0.05} max={1000} value={o?.kvs ?? null} placeholder={o?.product?.props.kvs ? f(o.product.props.kvs.value, 2) : t('fehlt', 'missing')} onChange={(v) => set({ kvs: v ?? undefined })} />
      {r.range && <Row label={t('Einstellbereich', 'Adjustable range')}>{f(r.range[0], 0)} – {f(r.range[1], 0)} kPa <Badge q="catalogue" /></Row>}
      <Row label={t('Pumpe in der Auslegung', 'Pump in the design')}>{f(pump.dp.value)} kPa</Row>
      {(!r.own.open || !r.own.band) && <div className="note">{t('Orange Werte sind Startwerte: Öffnungsdruck 5 kPa über der Auslegung, 10 kPa bis ganz offen. Das Datenblatt des Ventils zählt.', 'Orange values are starting values: opening 5 kPa above the design head, 10 kPa up to fully open. The data sheet of the valve counts.')}</div>}
    </section>
    <section>
      {r.kvs ? <Chart title={t('Kennlinie: Durchfluss durch das Ventil', 'Characteristic: flow through the valve')} x={{ name: t('Bypass', 'Bypass'), unit: 'm³/h', from: 0, to: xm, digits: 2 }} y={{ name: 'Δp', unit: 'kPa', from: 0, to: ym, digits: 1 }}
        band={r.range ? { from: r.range[0], to: r.range[1], name: t('Einstellbereich', 'Adjustable range') } : undefined}
        lines={[...(r.range ? r.range.map((p): Line => ({ name: `${p}`, cls: 'c4', points: flow(p), quiet: true })) : []), { name: `${t('eingestellt', 'set to')} ${f(r.open)} kPa`, cls: 'c1', points: flow(r.open) }]}
        marks={closed.bypass && closed.head !== null ? [{ x: closed.bypass, y: closed.head, label: t('alle Ventile zu', 'all valves closed'), cls: 'c2' }] : []} /> : <div className="note warning">{t('kvs-Wert fehlt: Produkt zuordnen oder eintragen, dann erscheint die Kennlinie.', 'The kvs value is missing: assign a product or enter it, then the characteristic appears.')}</div>}
      <List head={[t('Durchfluss Heizkreis %', 'Circuit flow %'), t('Pumpe kPa', 'Pump kPa'), t('Bypass m³/h', 'Bypass m³/h'), t('Pumpe m³/h', 'Pump m³/h'), t('Ventil', 'Valve')]}
        rows={at.map((x, i) => [f(shares[i]! * 100, 0), f(x.head), f(x.bypass, 2), f(x.volume, 2), x.head === null ? '–' : x.head <= r.open ? t('zu', 'closed') : x.head >= r.open + r.band ? t('ganz offen', 'fully open') : t('regelt', 'controls')])} />
      <div className="note">{t('Das Ventil sitzt am Vorlauf. Das Rohr zum Rücklauf legt das Programm selbst: in Schema, Grundriss, 3D, Kollisionsprüfung und Stückliste.', 'The valve sits on the supply. The program lays the pipe to the return by itself: in the schematic, floor plan, 3D, clash test and bill of materials.')}</div>
    </section>
  </div>;
}
export const curveTabFor = (kind: string | undefined): CurveTab => (kind === 'pump' ? 'pump' : kind === 'relief' ? 'relief' : kind && ['mix3', 'zoneValve', 'balancing'].includes(kind) ? 'valve' : 'heating');
