import type { Solution } from './engine';
import { curveHead, kvFor, kvLoss } from './hydraulics';
import type { CircuitInput, ConsumerType, Design, HeatingCurve, Override, ProductSnapshot, PumpControl } from './model';
import { KVS_SERIES } from './pipes';

/**
 * Characteristic curves and part-load operation: heating curve, valves, pump and differential pressure relief valve.
 * Everything here reads the finished solution. It never changes a size, a flow or a pressure of the design point.
 */

/** Starting values of the program. The window marks them as such until the user enters own values. */
export const CURVE_START = { outdoor: -12, room: 20, limit: 15, level: 0 };
/** Usual exponents of the heat output over the excess temperature. The data sheet of the product counts. */
export const EXPONENT: Record<ConsumerType, number> = { radiator: 1.3, floor: 1.1, ahu: 1, fancoil: 1, dhw: 1 };
/** Range between closed and open for the settable valve, kPa. A starting value: the data sheet counts. */
export const RELIEF_BAND = 10;
export const RELIEF_ABOVE = 5;
export const RANGEABILITY = 50;

const clamp = (x: number, a: number, b: number) => Math.max(a, Math.min(b, x));
/** Root of a rising function between a and b. */
function root(f: (x: number) => number, a: number, b: number): number {
  for (let i = 0; i < 60; i++) { const m = (a + b) / 2; if (f(m) < 0) a = m; else b = m; }
  return (a + b) / 2;
}

// ---- Heating curve ----

export interface Curve { outdoor: number; room: number; limit: number; n: number; slope: number; level: number; min: number | null; max: number | null }
/** What the heat emitters give in the design point: excess temperatures and logarithmic mean. */
interface Emitter { spread: number; mean: number; n: number }

export const hasCurve = (c: CircuitInput): boolean => c.type !== 'dhw' && c.supplyT > c.returnT && c.returnT > roomOf(c) && outdoorOf(c) < roomOf(c);
const roomOf = (c: CircuitInput) => c.curve?.room ?? CURVE_START.room;
const outdoorOf = (c: CircuitInput) => c.curve?.outdoor ?? CURVE_START.outdoor;

export function curveOf(c: CircuitInput): Curve {
  const o: HeatingCurve = c.curve ?? {};
  const [outdoor, room] = [outdoorOf(c), roomOf(c)];
  return {
    outdoor, room, limit: o.limit ?? CURVE_START.limit, n: o.n ?? EXPONENT[c.type],
    slope: o.slope ?? designSlope(c), level: o.level ?? CURVE_START.level, min: o.min ?? null, max: o.max ?? null,
  };
}
/** Mean slope between the design outdoor temperature and the room temperature: the setting that meets the design supply temperature. */
export const designSlope = (c: CircuitInput): number => (c.supplyT - roomOf(c)) / (roomOf(c) - outdoorOf(c));

const emitterOf = (c: CircuitInput, k: Curve): Emitter => ({ spread: c.supplyT - c.returnT, mean: (c.supplyT - c.returnT) / Math.log((c.supplyT - k.room) / (c.returnT - k.room)), n: k.n });

/** Supply temperature above the room for the heat share `load` at the flow share `flow`: spread and logarithmic mean give it directly. */
export function excess(e: Emitter, load: number, flow = 1): number {
  if (load <= 0) return 0;
  const s = (e.spread * load) / flow;
  return s / (1 - Math.exp(-s / (e.mean * load ** (1 / e.n))));
}
/** Share of the design output that the emitters give at a supply temperature `above` the room. */
export const output = (e: Emitter, above: number, flow = 1): number => (above <= 0 ? 0 : root((x) => excess(e, x, flow) - above, 0, 5));

/** Supply temperature the controller sets for an outdoor temperature. The curve bends like the emitters need it. */
export function supplyFor(c: CircuitInput, outdoor: number, k = curveOf(c)): number {
  const e = emitterOf(c, k);
  const load = clamp((k.room - outdoor) / (k.room - k.outdoor), 0, 2);
  const t = k.room + k.level + k.slope * (k.room - k.outdoor) * (excess(e, load) / excess(e, 1));
  return clamp(t, k.min ?? -Infinity, k.max ?? Infinity);
}

// ---- Pump ----

export interface PumpSettings { mode: PumpControl['mode']; /** Set head, kPa. */ head: number; /** Head at zero flow for a fixed speed, kPa; null = not known. */ zero: number | null; source: 'curve' | 'input' | null }
/** Head of the pump over the flow. `null` where neither a curve nor an own value tells it. */
export function pumpHead(p: PumpSettings, design: { volume: number; dp: number; headM: number }, curve: [number, number][] | undefined, v: number): number | null {
  if (p.mode === 'const') return p.head;
  // Proportional pressure: half the set head at zero flow, the usual setting of circulating pumps.
  if (p.mode === 'prop') return p.head * (0.5 + 0.5 * Math.min(1, v / design.volume));
  if (p.source === 'curve') {
    const xs = curve!.map((q) => q[0]);
    const h = curveHead(curve!, clamp(v, Math.min(...xs), Math.max(...xs)));
    return h === null ? null : (h * design.dp) / design.headM;
  }
  return p.zero === null ? null : Math.max(0, p.zero - (p.zero - design.dp) * (v / design.volume) ** 2);
}
export function pumpSettings(o: Override | undefined, dp: number): PumpSettings {
  const c = o?.control;
  const curve = !!o?.product?.curve?.length;
  return { mode: c?.mode ?? 'const', head: c?.head ?? dp, zero: c?.zero ?? null, source: curve ? 'curve' : c?.zero ? 'input' : null };
}

// ---- Valves ----

export interface SettingRow { xp: number | null; label: string; at: number | null; kv: number }
const numeric = (s: string | undefined): number | null => (s && /^\s*[-+]?\d+([.,]\d+)?\s*$/.test(s) ? Number(s.replace(',', '.')) : null);
/** Reads one table of the manufacturer; columns are found by their names in VDI 3805 part 2. */
function columns(p: ProductSnapshot | undefined, record: string, names: RegExp[]): (string | undefined)[][] {
  const g = p?.part === 2 ? p.data?.find((x) => x.record === record) : undefined;
  if (!g) return [];
  const at = names.map((n) => g.fields.findIndex((f) => n.test(f.de)));
  return g.rows.map((r) => at.map((i) => (i < 0 ? undefined : r[i])));
}
const mainValue = (p: ProductSnapshot | undefined, name: RegExp): string => columns(p, '700', [name])[0]?.[0] ?? '';

/** Flow values over the setting, record 710.01 of the manufacturer. */
export function settingsOf(p: ProductSnapshot | undefined): { rows: SettingRow[]; unit: string; cut: boolean } {
  const seen = new Set<string>();
  const rows = columns(p, '710.01', [/^Regeldifferenz \(Xp\)/, /^Einstellung A \(alpha/, /^Einstellung A \(num/, /^kv-Wert/]).flatMap(([xp, label, at, kv]): SettingRow[] => {
    const v = numeric(kv);
    const key = `${xp}|${label}|${at}|${kv}`;
    if (!v || v <= 0 || (!label && !at) || seen.has(key)) return [];
    seen.add(key);
    return [{ xp: numeric(xp), label: label || at!, at: numeric(label) ?? numeric(at), kv: v }];
  });
  const kvs = p?.props.kvs?.value;
  // Some catalogues write l/h into a column in m³/h. Such a table is not used.
  if (kvs && rows.some((r) => r.kv > kvs * 5)) rows.length = 0;
  // Others repeat one word for all settings; then the number names the setting.
  const times = new Map<string, number>();
  for (const r of rows) times.set(`${r.xp}|${r.label}`, (times.get(`${r.xp}|${r.label}`) ?? 0) + 1);
  for (const r of rows) if (r.at !== null && times.get(`${r.xp}|${r.label}`)! > 1) r.label = String(r.at);
  return { rows, unit: mainValue(p, /^Einheit A der Einstellung/), cut: !!p?.data?.find((x) => x.record === '710.01')?.more };
}
/** Control differences the table holds. A thermostatic valve is usually designed for 1 to 2 K. */
export const bandsOf = (rows: SettingRow[]): number[] => [...new Set(rows.flatMap((r) => (r.xp === null ? [] : [r.xp])))].sort((a, b) => a - b);
export const usualBand = (l: number[]): number | null => l.find((x) => x === 2) ?? l.find((x) => x === 1) ?? l[l.length - 1] ?? null;
export const atBand = (rows: SettingRow[], xp: number | null): SettingRow[] => rows.filter((r) => r.xp === xp).sort((a, b) => a.kv - b.kv);
/** Smallest setting that lets the needed flow through; null if even the largest is too small. */
export const settingFor = (rows: SettingRow[], kv: number): SettingRow | null => rows.find((r) => r.kv >= kv * 0.999) ?? null;

export type Shape = 'linear' | 'equal';
/** kv/kvs over the lift 0 … 1 (basic characteristic). */
export const basic = (s: Shape, r: number, lift: number): number => (s === 'linear' ? 1 / r + (1 - 1 / r) * lift : r ** (lift - 1));
/** Characteristic of the manufacturer: a table over the lift in percent, as control valves have it. Lift and flow from 0 to 1. */
export function measured(rows: SettingRow[], unit: string): [number, number][] | null {
  const l = rows.filter((r) => r.at !== null).sort((a, b) => a.at! - b.at!);
  const top = l[l.length - 1];
  if (l.length < 4 || !top || top.at !== 100 || !(l.every((r) => /%|hub/i.test(r.label)) || /%|hub|prozent/i.test(unit)) || new Set(l.map((r) => r.at)).size < l.length) return null;
  const p = l.map((r): [number, number] => [r.at! / 100, r.kv / top.kv]);
  return p.every((x, i) => !i || x[1] >= p[i - 1]![1]) ? (p[0]![0] > 0 ? [[0, 0], ...p] : p) : null;
}
const between = (p: [number, number][], x: number): number => { const i = Math.max(1, p.findIndex((q) => q[0] >= x)); const [a, b] = [p[i - 1]!, p[i]!]; return a[1] + ((b[1] - a[1]) * (x - a[0])) / (b[0] - a[0]); };
/** Flow share in the installed valve: the rest of the circuit takes a growing part of the pressure. */
export const installed = (kv: number, authority: number): number => (kv <= 0 ? 0 : 1 / Math.sqrt(1 - authority + authority / kv ** 2));
/** Lift that gives a flow share; 0 = below the smallest controllable flow. */
export function liftFor(at: (lift: number) => number, authority: number, flow: number): number {
  if (flow >= 1) return 1;
  if (flow <= installed(at(0), authority)) return 0;
  return root((h) => installed(at(h), authority) - flow, 0, 1);
}

export interface ValveCurve {
  id: string; kind: 'mix3' | 'balancing' | 'zoneValve'; volume: number; rho: number; kvs: number | null; dp: number | null; authority: number | null;
  shape: Shape | 'table'; /** kv/kvs over the lift in the chosen form. */ basic: (lift: number) => number; table: boolean; r: number; /** Both are the user's entry, not a starting value. */ own: boolean;
  settings: ReturnType<typeof settingsOf>; xp: number | null; /** The flow value the design needs. */ need: number | null; proposed: SettingRow | null; chosen: SettingRow | null;
  /** Flow share of the branch with the chosen setting while the pump keeps its pressure. */ share: number | null;
}
const rhoOf = (volume: number, mass: number) => (volume > 0 ? mass / volume : 990);

export function valveCurve(s: Solution, id: string): ValveCurve | null {
  const c = s.net.components.get(id);
  const r = s.hyd.comps.get(id);
  if (!c || !r || (c.kind !== 'mix3' && c.kind !== 'balancing' && c.kind !== 'zoneValve')) return null;
  const o = s.design.overrides[id];
  const near = [...s.net.pipes.values()].filter((p) => p.from.c === id || p.to.c === id).map((p) => s.hyd.sections.get(p.id)!).sort((a, b) => b.mass - a.mass)[0];
  const rho = near ? near.rho : 990;
  const dp = r.dp.value;
  const consumer = c.consumer ? s.hyd.consumers.get(`${c.circuit}.${c.consumer}`) : undefined;
  const whole = consumer?.loop.value ? consumer.loop.value + consumer.excess : null;
  const settings = settingsOf(o?.product);
  const bands = bandsOf(settings.rows);
  const xp = o?.valve?.xp !== undefined && bands.includes(o.valve.xp) ? o.valve.xp : usualBand(bands);
  const rows = atBand(settings.rows, xp);
  // A presettable valve may take what the branch has too much; one that only opens keeps its design loss.
  const balanced = c.kind === 'zoneValve' && !s.net.components.has(`${c.circuit}.${c.consumer}.bal`);
  const spare = balanced && consumer && dp !== null ? dp + consumer.excess : dp;
  const table = measured(rows, settings.unit);
  const shape = o?.valve?.shape ?? (table ? 'table' : 'equal');
  const r0 = o?.valve?.r ?? RANGEABILITY;
  const need = c.kind === 'mix3' || spare === null || !(r.volume > 0) || spare <= 0 ? null : kvFor(r.volume, spare, rho);
  const chosen = rows.find((x) => x.label === o?.valve?.setting) ?? null;
  const rest = whole !== null && spare !== null ? whole - spare : null;
  return {
    id, kind: c.kind, volume: r.volume, rho, dp,
    kvs: c.kind === 'balancing' ? o?.product?.props.kvs?.value ?? null : r.kvs?.value ?? null,
    authority: r.authority ?? (whole && dp !== null ? Math.min(1, dp / whole) : null),
    shape, table: !!table, r: r0, own: shape === 'table' || (!!o?.valve?.shape && !!o.valve.r),
    basic: shape === 'table' && table ? (h) => between(table, h) : (h) => basic(shape === 'linear' ? 'linear' : 'equal', r0, h),
    settings, xp, need, proposed: need === null ? null : settingFor(rows, need), chosen,
    share: chosen && rest !== null && whole ? Math.sqrt(whole / (Math.max(0, rest) + kvLoss(r.volume, chosen.kv, rho))) : null,
  };
}

/** Sizes of the usual kvs series around the present one, with loss and authority. */
export function kvsChoices(v: ValveCurve): { kvs: number; dp: number; authority: number | null }[] {
  const rest = v.authority && v.dp !== null ? v.dp / v.authority - v.dp : null;
  const all = KVS_SERIES.map((kvs) => { const dp = kvLoss(v.volume, kvs, v.rho); return { kvs, dp, authority: rest === null ? null : dp / (dp + rest || 1) }; });
  const near = v.kvs ?? v.need ?? 1;
  const at = all.reduce((b, x, i) => (Math.abs(Math.log(x.kvs / near)) < Math.abs(Math.log(all[b]!.kvs / near)) ? i : b), 0);
  return all.slice(Math.max(0, at - 2), at + 3);
}

// ---- Differential pressure relief valve ----

export interface Relief {
  id: string; pump: string; kvs: number | null; open: number; band: number; own: { open: boolean; band: boolean };
  /** Adjustable range of the product, kPa. */ range: [number, number] | null; settings: { kpa: number; label: string }[]; unit: string;
}
/** Adjustable set pressures of the product: record 710.02 in hPa, otherwise the range stated in record 700 in kPa. */
export function pressuresOf(p: ProductSnapshot | undefined): Pick<Relief, 'range' | 'settings' | 'unit'> {
  const settings = columns(p, '710.02', [/^Sollwert Δp/, /^Einstellung B \(alpha/, /^Einstellung B \(num/])
    .flatMap(([dp, a, b]) => { const x = numeric(dp); return x && x > 0 ? [{ kpa: x / 10, label: a || b || '' }] : []; }).sort((a, b) => a.kpa - b.kpa);
  const m = /^\s*(\d+(?:[.,]\d+)?)\s*(?:\.{2,3}|…|-|–|bis)\s*(\d+(?:[.,]\d+)?)\s*$/.exec(mainValue(p, /^Regelbereich des Differenzdruck/));
  const range: [number, number] | null = settings.length > 1 ? [settings[0]!.kpa, settings[settings.length - 1]!.kpa] : m ? [numeric(m[1])!, numeric(m[2])!] : null;
  return { range: range && range[0] < range[1] ? range : null, settings, unit: mainValue(p, /^Einheit B der Einstellung/) };
}

/** Relief valves of a circuit (null = generator circuit). They work across the pump of that circuit. */
export function reliefsOf(s: Pick<Solution, 'design' | 'net' | 'hyd'>): Relief[] {
  const out: Relief[] = [];
  for (const c of s.net.components.values()) {
    if (c.kind !== 'relief') continue;
    const pump = [...s.hyd.pumps.values()].find((p) => p.circuit === c.circuit);
    if (!pump) continue;
    const o = s.design.overrides[c.id];
    const start = Math.ceil((pump.dp.value ?? 0) + RELIEF_ABOVE);
    out.push({
      id: c.id, pump: pump.id, kvs: o?.kvs ?? o?.product?.props.kvs?.value ?? null, open: o?.relief?.open ?? start, band: o?.relief?.band ?? RELIEF_BAND,
      own: { open: o?.relief?.open !== undefined, band: o?.relief?.band !== undefined }, ...pressuresOf(o?.product),
    });
  }
  return out;
}
/** Flow through the valve in m³/h at a pressure difference. Closed below the opening pressure, fully open one band above. */
export const reliefFlow = (r: Pick<Relief, 'open' | 'band'>, kvs: number, dp: number, rho: number): number =>
  (dp <= r.open ? 0 : kvs * Math.min(1, (dp - r.open) / Math.max(0.1, r.band)) * Math.sqrt((dp / 100) / (rho / 1000)));

// ---- Operation over the outdoor temperature ----

export interface Load {
  outdoor: number; load: number; /** Needed at full flow, set by the controller, and what reaches the emitters. */ need: number; set: number; supply: number; ret: number;
  /** Room temperature without room control at full flow. */ room: number;
  /** Flow share with thermostatic or zone valves; 1 = open. */ flow: number;
  /** Output with open valves is below the need. */ short: boolean;
  /** Share of the design flow the mixing valve takes from the header, and its lift. */ share: number | null; lift: number | null;
  volume: number | null; head: number | null; /** Pressure the zone valves have to take in addition. */ spare: number | null; hydraulicW: number | null;
  bypass: number | null;
}

export function pumpAt(s: Solution, circuit: string | null, flow: number): Pick<Load, 'volume' | 'head' | 'spare' | 'hydraulicW' | 'bypass'> {
  const p = [...s.hyd.pumps.values()].find((x) => x.circuit === circuit);
  if (!p || p.dp.value === null || !(p.volume > 0) || !(p.dp.value > 0)) return { volume: null, head: null, spare: null, hydraulicW: null, bypass: null };
  const o = s.design.overrides[p.id];
  const set = pumpSettings(o, p.dp.value);
  const duty = { volume: p.volume, dp: p.dp.value, headM: p.headM };
  const head = (v: number) => pumpHead(set, duty, o?.product?.curve, v);
  const own = p.volume * flow;
  const rho = rhoOf(1, (p.dp.value * 1000) / (p.headM * 9.81));
  const valves = reliefsOf(s).filter((r) => r.pump === p.id);
  let bypass: number | null = valves.length ? 0 : null;
  if (valves.length && valves.every((r) => r.kvs !== null) && head(own) !== null) {
    const through = (q: number) => valves.reduce((a, r) => a + reliefFlow(r, r.kvs!, head(own + q)!, rho), 0);
    const most = through(0) + valves.reduce((a, r) => a + reliefFlow(r, r.kvs!, Math.max(set.zero ?? 0, set.head, head(0) ?? 0), rho), 0);
    bypass = most > 0 ? root((q) => q - through(q), 0, most) : 0;
  } else if (valves.length) bypass = null;
  const volume = own + (bypass ?? 0);
  const h = head(volume);
  return { volume, head: h, spare: h === null ? null : h - p.dp.value * flow ** 2, hydraulicW: h === null ? null : (volume * h) / 3.6, bypass };
}

/** Operation of a circuit at one outdoor temperature. */
export function loadAt(s: Solution, c: CircuitInput, outdoor: number): Load {
  const k = curveOf(c);
  const e = emitterOf(c, k);
  const load = clamp((k.room - outdoor) / (k.room - k.outdoor), 0, 2);
  const need = k.room + excess(e, load);
  const set = supplyFor(c, outdoor, k);
  // The header cannot deliver more than it has; an unmixed circuit follows the header, taken as weather-led too.
  const supply = Math.min(set, Math.max(s.flows.headerSupplyT, c.supplyT));
  const full = output(e, supply - k.room);
  const short = full < load - 0.005;
  const controlled = c.curve?.zoneControl !== false;
  const flow = load <= 0 ? 0 : !controlled || full <= load ? 1 : root((m) => output(e, supply - k.room, m) - load, 0.001, 1);
  const given = controlled ? Math.min(load, full) : full;
  const ret = flow > 0 ? Math.max(k.room, supply - (e.spread * given) / flow) : k.room;
  // Room without control: the output at this supply temperature equals the loss of the room.
  const room = root((t) => (t - outdoor) / (k.room - k.outdoor) - output(e, supply - t), Math.min(outdoor, k.room) - 1, 60);
  const at = c.supply.find((x) => x.kind === 'mix3');
  const v = at ? valveCurve(s, `${c.id}.s.${at.id}`) : null;
  const design = s.flows.circuits.get(c.id)?.ratio ?? 1;
  const head = s.flows.headerSupplyT;
  const share = v && head > ret + 0.1 && design > 0 ? (clamp((supply - ret) / (head - ret), 0, 1) * flow) / design : null;
  return {
    outdoor, load, need, set, supply, ret, room, flow, short, share, lift: share !== null && v?.authority ? liftFor(v.basic, v.authority, share) : null,
    ...pumpAt(s, c.id, flow),
  };
}

/** From the design outdoor temperature to the heating limit, every `step` K. */
export function operation(s: Solution, c: CircuitInput, step = 5): Load[] {
  const k = curveOf(c);
  const at = new Set([k.outdoor, Math.min(k.limit, k.room)]);
  for (let t = Math.ceil(k.outdoor / step) * step; t < k.limit; t += step) at.add(t);
  return [...at].sort((a, b) => a - b).map((t) => loadAt(s, c, t));
}

export interface Finding { code: 'curveLow' | 'curveMax' | 'curveHigh' | 'reliefEarly' | 'reliefNever' | 'reliefRange' | 'reliefNoKvs' | 'reliefNoPump' | 'settingLow' | 'settingFlow'; severity: 'warning' | 'info'; target: string; args: Record<string, string | number> }
const r1 = (x: number, d = 1) => Number(x.toFixed(d));

/** Findings on settings the user has made or that a placed valve needs. Defaults alone never raise one. */
export function curveFindings(s: Pick<Solution, 'design' | 'net' | 'hyd' | 'flows'>): Finding[] {
  const out: Finding[] = [];
  const add = (code: Finding['code'], severity: Finding['severity'], target: string, args: Finding['args'] = {}) => out.push({ code, severity, target, args });
  for (const c of s.design.circuits) {
    if (!c.curve || !hasCurve(c)) continue;
    const k = curveOf(c);
    const have = supplyFor(c, k.outdoor, k);
    const args = { name: c.name, t: k.outdoor, need: r1(c.supplyT), have: r1(have) };
    if (k.max !== null && k.max < c.supplyT - 0.05) add('curveMax', 'warning', `circuit:${c.id}`, args);
    else if (have < c.supplyT - 1) add('curveLow', 'warning', `circuit:${c.id}`, args);
    else if (have > c.supplyT + 5) add('curveHigh', 'info', `circuit:${c.id}`, args);
  }
  const reliefs = reliefsOf(s);
  for (const c of s.net.components.values()) {
    if (c.kind === 'relief') {
      const r = reliefs.find((x) => x.id === c.id);
      if (!r) { add('reliefNoPump', 'warning', c.id); continue; }
      const p = s.hyd.pumps.get(r.pump)!;
      const o = s.design.overrides[r.pump];
      const dp = p.dp.value ?? 0;
      const set = pumpSettings(o, dp);
      const duty = { volume: p.volume, dp, headM: p.headM };
      const head = (v: number) => (p.volume > 0 && p.headM > 0 ? pumpHead(set, duty, o?.product?.curve, v) : null);
      const [full, zero] = [head(p.volume), head(0)];
      if (r.kvs === null) add('reliefNoKvs', 'warning', c.id);
      if (r.range && (r.open < r.range[0] || r.open > r.range[1])) add('reliefRange', 'warning', c.id, { open: r1(r.open), from: r.range[0], to: r.range[1] });
      if (full !== null && r.open < full - 0.05) add('reliefEarly', 'warning', c.id, { open: r1(r.open), dp: r1(full) });
      else if (zero !== null && r.open >= Math.max(zero, full ?? 0)) add('reliefNever', 'info', c.id, { open: r1(r.open), dp: r1(Math.max(zero, full ?? 0)) });
    }
    if (s.design.overrides[c.id]?.valve?.setting) {
      const v = valveCurve(s as Solution, c.id);
      if (v?.chosen && v.share !== null && Math.abs(v.share - 1) > 0.1) add(v.share < 1 ? 'settingLow' : 'settingFlow', 'warning', c.id, { set: v.chosen.label, share: Math.round(v.share * 100), better: v.proposed?.label ?? '' });
    }
  }
  return out;
}

/** Circuits with a heating curve, for lists. */
export const curveCircuits = (d: Design): CircuitInput[] => d.circuits.filter((c) => c.consumers.length > 0 && hasCurve(c));
