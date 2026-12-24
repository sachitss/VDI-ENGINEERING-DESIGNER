import { describe, expect, it } from 'vitest';
import { basic, curveOf, designSlope, excess, installed, kvsChoices, liftFor, loadAt, measured, operation, output, pressuresOf, reliefFlow, reliefsOf, settingFor, settingsOf, supplyFor, valveCurve } from '../src/core/curves';
import { changeKind, insertItem, setOverride } from '../src/core/edit';
import { solve } from '../src/core/engine';
import type { CircuitInput, DataGroup, Design, HeatingCurve, ProductSnapshot } from '../src/core/model';
import { newProject } from '../src/core/template';
import { layoutSchematic } from '../src/core/schematic';
import { issueText, nameOf } from '../src/i18n';
import { kindsOf } from '../src/products/map';

const base = newProject('T', 'de').design;
const radiators = base.circuits[0]!;
const withCurve = (curve: HeatingCurve, d: Design = base): Design => ({ ...d, circuits: d.circuits.map((c, i) => (i ? c : { ...c, curve })) });
const circuit = (d: Design): CircuitInput => d.circuits[0]!;
const f = (de: string, unit = '') => ({ code: '', de, unit });
const product = (...data: DataGroup[]): ProductSnapshot => ({ name: 'V', series: '', manufacturer: 'M', articleNo: '', part: 2, props: {}, data, source: { file: '', edition: '', dataDate: '', database: '', productId: 1, variant: '', status: '', qa: '' } }) as unknown as ProductSnapshot;
const flowTable: DataGroup = { record: '710.01', fields: [f('Regeldifferenz (Xp)', 'K'), f('Einstellung A (alphanumerisch)'), f('Einstellung A (numerisch)'), f('kv-Wert', 'm³/h')], rows: [['1', '1', '1', '0.05'], ['1', '2', '2', '0.10'], ['2', '1', '1', '0.10'], ['2', '2', '2', '0,25'], ['2', '3', '3', '0.45'], ['2', 'N', '', '0.80']] };

describe('heating curve', () => {
  const e = { spread: 10, mean: 10 / Math.log(30 / 20), n: 1.3 };
  it('meets the design point and is the inverse of the output', () => {
    expect(excess(e, 1)).toBeCloseTo(30, 9);
    for (const [x, m] of [[0.2, 1], [0.7, 1], [1.2, 1], [0.5, 0.4]] as const) expect(output(e, excess(e, x, m), m)).toBeCloseTo(x, 6);
    expect(supplyFor(radiators, -12)).toBeCloseTo(50, 6); expect(supplyFor(radiators, 20)).toBeCloseTo(20, 6);
    expect(designSlope(radiators)).toBeCloseTo(30 / 32, 9);
  });
  it('agrees with the logarithmic mean at part load', () => {
    const above = excess(e, 0.5); const back = above - 5;
    expect(5 / Math.log(above / back)).toBeCloseTo(e.mean * 0.5 ** (1 / 1.3), 9);
  });
  it('bends upwards for radiators: at half load more than half of the excess temperature', () => expect(supplyFor(radiators, 4)).toBeGreaterThan(35));
  it('follows slope, level and limits', () => {
    expect(supplyFor(circuit(withCurve({ slope: 1.25 })), -12)).toBeCloseTo(60, 6);
    expect(supplyFor(circuit(withCurve({ level: 3 })), 4)).toBeCloseTo(supplyFor(radiators, 4) + 3, 9);
    expect(supplyFor(circuit(withCurve({ max: 45, min: 30 })), -12)).toBe(45); expect(supplyFor(circuit(withCurve({ max: 45, min: 30 })), 18)).toBe(30);
  });
  it('gives the room temperature without room control', () => {
    const s = solve(base);
    expect(loadAt(s, radiators, 0).room).toBeCloseTo(20, 3);
    const warm = withCurve({ level: 5 });
    expect(loadAt(solve(warm), circuit(warm), 0).room).toBeGreaterThan(21);
  });
});

describe('pump at part load', () => {
  it('runs at the design flow with the matching curve and throttles with a higher one', () => {
    const s = solve(base);
    const p = [...s.hyd.pumps.values()].find((x) => x.circuit === radiators.id)!;
    const l = loadAt(s, radiators, -12);
    expect(l.flow).toBeCloseTo(1, 3); expect(l.volume).toBeCloseTo(p.volume, 3); expect(l.spare).toBeCloseTo(0, 2); expect(l.lift).toBeCloseTo(1, 2);
    const high = withCurve({ level: 6 });
    const m = loadAt(solve(high), circuit(high), 0);
    expect(m.flow).toBeLessThan(0.8); expect(m.spare).toBeGreaterThan(0); expect(m.ret).toBeLessThan(m.supply);
    const open = withCurve({ level: 6, zoneControl: false });
    expect(loadAt(solve(open), circuit(open), 0).flow).toBe(1);
  });
  it('uses the control mode, and does not guess a fixed-speed curve', () => {
    const pump = [...solve(base).hyd.pumps.values()].find((x) => x.circuit === radiators.id)!;
    const at = (control: NonNullable<Design['overrides'][string]['control']>) => { const d = setOverride(withCurve({ level: 6 }), pump.id, { control }); return loadAt(solve(d), circuit(d), 5); };
    expect(at({ mode: 'const' }).head).toBeCloseTo(pump.dp.value!, 6);
    const prop = at({ mode: 'prop' });
    expect(prop.head).toBeCloseTo(pump.dp.value! * (0.5 + 0.5 * prop.flow), 6);
    expect(at({ mode: 'fixed' }).head).toBeNull();
    expect(at({ mode: 'fixed', zero: pump.dp.value! * 2 }).head).toBeGreaterThan(pump.dp.value!);
  });
  it('lists from the design temperature to the heating limit', () => expect(operation(solve(base), radiators).map((x) => x.outdoor)).toEqual([-12, -10, -5, 0, 5, 10, 15]));
});

describe('valves', () => {
  it('has the basic characteristics', () => {
    for (const s of ['linear', 'equal'] as const) { expect(basic(s, 50, 1)).toBeCloseTo(1); expect(basic(s, 50, 0)).toBeCloseTo(0.02); }
    expect(basic('equal', 50, 0.5)).toBeCloseTo(Math.sqrt(0.02)); expect(basic('linear', 50, 0.5)).toBeCloseTo(0.51);
  });
  it('distorts the curve by the authority, and finds the lift again', () => {
    expect(installed(0.3, 1)).toBeCloseTo(0.3); expect(installed(0.3, 0.2)).toBeGreaterThan(0.5); expect(installed(1, 0.2)).toBeCloseTo(1);
    for (const q of [0.1, 0.5, 0.9]) expect(installed(basic('equal', 50, liftFor((h) => basic('equal', 50, h), 0.5, q)), 0.5)).toBeCloseTo(q, 6);
    expect(liftFor((h) => basic('equal', 50, h), 0.5, 0.001)).toBe(0);
  });
  it('offers kvs values around the present one: smaller gives more authority', () => {
    const s = solve(base);
    const v = valveCurve(s, `${radiators.id}.s.mix31`) ?? valveCurve(s, [...s.net.components.values()].find((c) => c.kind === 'mix3')!.id)!;
    const l = kvsChoices(v);
    expect(l.find((x) => x.kvs === v.kvs)!.authority).toBeCloseTo(v.authority!, 6);
    expect(l.every((x, i) => !i || x.authority! < l[i - 1]!.authority!)).toBe(true);
  });
  it('reads the settings of the manufacturer', () => {
    const { rows } = settingsOf(product(flowTable));
    expect(rows).toHaveLength(6); expect(rows[3]).toEqual({ xp: 2, label: '2', at: 2, kv: 0.25 });
    const two = rows.filter((r) => r.xp === 2);
    expect(settingFor(two, 0.3)!.label).toBe('3'); expect(settingFor(two, 0.9)).toBeNull();
    expect(settingsOf(undefined).rows).toEqual([]);
  });
  it('takes the characteristic of the manufacturer if the table goes over the lift', () => {
    const lift: DataGroup = { ...flowTable, rows: [['', 'Hub 0 %', '0', '0.1'], ['', 'Hub 50 %', '50', '1'], ['', 'Hub 80 %', '80', '3'], ['', 'Hub 100 %', '100', '4']] };
    const id = [...solve(base).net.components.values()].find((c) => c.kind === 'mix3')!.id;
    const v = valveCurve(solve(setOverride(base, id, { product: product(lift) })), id)!;
    expect(v.shape).toBe('table'); expect(v.basic(0.5)).toBeCloseTo(0.25); expect(v.basic(0.9)).toBeCloseTo(0.875); expect(v.basic(1)).toBe(1);
    expect(measured(settingsOf(product(flowTable)).rows, '')).toBeNull();
  });
  it('names settings by number if the text repeats, and drops a table in the wrong unit', () => {
    const same: DataGroup = { ...flowTable, rows: [['2', 'offen', '1', '0.1'], ['2', 'offen', '2', '0.2']] };
    expect(settingsOf(product(same)).rows.map((r) => r.label)).toEqual(['1', '2']);
    expect(settingsOf({ ...product({ ...flowTable, rows: [['2', 'a', '1', '1043']] }), props: { kvs: { value: 2, field: '' } } }).rows).toEqual([]);
  });
  it('warns when the chosen setting starves the branch', () => {
    const id = [...solve(base).net.components.values()].find((c) => c.kind === 'balancing')!.id;
    const d = setOverride(base, id, { product: product(flowTable), valve: { setting: '1' } });
    const s = solve(d);
    const v = valveCurve(s, id)!;
    expect(v.xp).toBe(2); expect(v.share).toBeLessThan(0.5);
    const i = s.issues.find((x) => x.code === 'settingLow')!;
    expect(i.target).toBe(id); expect(issueText(s, i, 'de').title).toContain('Voreinstellung 1');
  });
  it('accepts a chosen presetting in place of a balancing valve', () => {
    const d: Design = { ...base, circuits: base.circuits.map((c) => ({ ...c, consumers: c.consumers.map((u) => ({ ...u, valve: true, balancing: false })) })) };
    const open = solve(d).issues.filter((x) => x.code === 'unbalanced');
    expect(open.length).toBeGreaterThan(0);
    const id = `${open[0]!.target}.cv`;
    const left = (o: Parameters<typeof setOverride>[2]) => solve(setOverride(d, id, o)).issues.filter((x) => x.code === 'unbalanced').map((x) => x.target);
    expect(left({ product: product(flowTable) })).toContain(open[0]!.target);
    expect(left({ product: product(flowTable), valve: { setting: '1' } })).toEqual(open.slice(1).map((x) => x.target));
  });
});

describe('differential pressure relief valve', () => {
  const s0 = solve(base);
  const pump = [...s0.hyd.pumps.values()].find((x) => x.circuit === radiators.id)!;
  const placed = insertItem(base, { circuit: radiators.id, side: 's', index: 3 }, 'relief');
  const id = [...solve(placed).net.components.values()].find((c) => c.kind === 'relief')!.id;
  it('does not change the design point, also with a kvs value', () => {
    const p = solve(setOverride(placed, id, { kvs: 2.5 })).hyd.pumps.get(pump.id)!;
    expect(Math.abs(p.dp.value! - pump.dp.value!)).toBeLessThan(0.05);
  });
  it('is closed below its opening pressure and follows kv above it', () => {
    const r = { open: 20, band: 10 };
    expect(reliefFlow(r, 4, 20, 1000)).toBe(0); expect(reliefFlow(r, 4, 100, 1000)).toBeCloseTo(4); expect(reliefFlow(r, 4, 25, 1000)).toBeCloseTo(4 * 0.5 * 0.5);
  });
  it('balances pump and bypass at part load', () => {
    const zero = pump.dp.value! * 3;
    const d = setOverride(setOverride(withCurve({ level: 8 }, placed), id, { kvs: 2.5, relief: { open: Math.ceil(pump.dp.value! * 1.3), band: 5 } }), pump.id, { control: { mode: 'fixed', zero } });
    const s = solve(d);
    const l = loadAt(s, circuit(d), 8);
    expect(l.bypass).toBeGreaterThan(0); expect(l.volume).toBeCloseTo(pump.volume * l.flow + l.bypass!, 2);
    const r = reliefsOf(s)[0]!;
    expect(reliefFlow(r, 2.5, l.head!, 988)).toBeCloseTo(l.bypass!, 1);
    expect(loadAt(s, circuit(d), -12).bypass).toBeLessThan(l.bypass!);
  });
  it('reports a setting that is too low, never reached, out of range or without kvs', () => {
    const codes = (o: Parameters<typeof setOverride>[2]) => solve(setOverride(placed, id, o)).issues.filter((i) => i.target === id).map((i) => i.code);
    expect(codes({ kvs: 2.5, relief: { open: 1 } })).toContain('reliefEarly');
    expect(codes({ kvs: 2.5, relief: { open: 400 } })).toContain('reliefNever');
    expect(codes({})).toContain('reliefNoKvs');
    expect(codes({ kvs: 2.5, relief: { open: 400 }, product: product({ record: '700', fields: [f('Regelbereich des Differenzdruck (von … bis)', '10³ Pa')], rows: [['20...60']] }) })).toContain('reliefRange');
  });
  it('reads range and set pressures of the manufacturer', () => {
    expect(pressuresOf(product({ record: '700', fields: [f('Regelbereich des Differenzdruck (von … bis)', '10³ Pa')], rows: [['30…60']] })).range).toEqual([30, 60]);
    const p = pressuresOf(product({ record: '710.02', fields: [f('Sollwert Δp', '10² Pa'), f('Einstellung B (alphanumerisch)')], rows: [['100', 'A'], ['500', 'B']] }));
    expect(p.range).toEqual([10, 50]); expect(p.settings[1]).toEqual({ kpa: 50, label: 'B' });
  });
  it('gets a pipe to the return, in every view and list, that follows the valve', () => {
    for (const side of ['s', 'r'] as const) {
      const d = insertItem(base, { circuit: radiators.id, side, index: 1 }, 'relief');
      const s = solve(d);
      const v = [...s.net.components.values()].find((c) => c.kind === 'relief')!.id;
      const pipe = s.extras.filter((x) => x.id === `${v}|byp`);
      const line = pipe[0]!.line!.pts;
      const on = s.net.pipes.get(pipe[0]!.near![1]!)!;
      expect(on).toMatchObject({ circuit: radiators.id, side: side === 's' ? 'r' : 's' });
      // Every piece runs along one axis, and the way touches nothing.
      for (let i = 1; i < line.length; i++) expect(line[i]!.filter((x, k) => Math.abs(x - line[i - 1]![k]!) > 1e-6)).toHaveLength(1);
      expect(s.clashes.filter((c) => c.kind === 'hard' && (c.a === `${v}|byp` || c.b === `${v}|byp`))).toEqual([]);
      expect(pipe[0]!.list!.qty).toBeGreaterThan(0.1);
      expect(nameOf(s, `${v}|byp`, 'en')).toBe('Pipe from the relief valve');
      expect(layoutSchematic(s).symbols.find((x) => x.comp === v)!.prims.some((q) => q.t === 'poly' && q.pts.length === 4)).toBe(true);
      expect(solve(d).design.links).toBeUndefined();
    }
    expect(solve(base).extras.some((x) => x.id.endsWith('|byp'))).toBe(false);
  });
  it('is found in the catalogue by its name, and settings go when the type changes', () => {
    expect(kindsOf(2, 'Differenzdruck-Überströmventil DÜ', '', '')).toEqual(['relief']); expect(kindsOf(2, 'Differenzdruckregler ASV', '', '')).toEqual([]);
    const d = setOverride(placed, id, { relief: { open: 30 } });
    expect(changeKind(d, solve(d).net, id, 'gauge')!.design.overrides[id]).toBeUndefined();
  });
});

it('leaves projects without own settings as they were', () => {
  expect(solve(base).issues.some((i) => /^(curve|relief|setting)/.test(i.code))).toBe(false);
  expect(curveOf(radiators)).toMatchObject({ outdoor: -12, room: 20, n: 1.3 });
});
