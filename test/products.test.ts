import { existsSync, readFileSync } from 'node:fs';
import MDBReader from 'mdb-reader';
import { describe, expect, it } from 'vitest';
import { Vector3 } from 'three';
import { addFree, cloneDesign, editFree, insertItem, slotForPipe } from '../src/core/edit';
import { removeAll } from '../src/core/arrange';
import { solve } from '../src/core/engine';
import type { ProductSnapshot, Solid } from '../src/core/model';
import { onWall, supportOf } from '../src/core/geometry';
import { fullName } from '../src/core/model';
import { ALL, choose, chosen, optionsFor } from '../src/products/choice';
import { choicesOf, FieldList, MAX_ROWS, packData, pointersFor, tgaChoices, type DataRecord } from '../src/products/data';
import { exportIfc } from '../src/io/ifc';
import { tables as reportTables } from '../src/io/report';
import { newProject } from '../src/core/template';
import { affectedComponents } from '../src/products/changes';
import { readKit, sizeOf, snapshotOf, type AccessDb } from '../src/products/kit';
import { kindsOf, num } from '../src/products/map';
import { KitError } from '../src/products/types';
import { inlineMatrix, levelGeometry, placementBox } from '../src/ui/solids';

type Row = Record<string, unknown>;
const fake = (tables: Record<string, Row[]>, linked: string[] = []): AccessDb => ({
  getTableNames: (o) => (o?.linkedTables ? [...Object.keys(tables), ...linked] : Object.keys(tables)),
  getTable: (n) => ({
    rowCount: tables[n]!.length,
    getColumnNames: () => [...new Set(tables[n]!.flatMap((r) => Object.keys(r)))],
    getData: (o) => tables[n]!.map((r) => (o?.columns ? Object.fromEntries(o.columns.map((c) => [c, r[c] ?? null])) : r)),
  }),
});

let id = 0;
const field = (Produkt_ID: number, Variante_ID: number | null, Satzart: string, Satz_Index: string, Feld_Nr: number, Parameter_Name: string, Parameter_Wert: string, Einheit: string | null = null): Row =>
  ({ VDI_Daten_ID: ++id, Produkt_ID, Variante_ID, Satzart, Satz_Index, Feld_Nr, Parameter_Name, Parameter_Wert, Einheit, VDI_Parameter_Code: `${Satzart}-F${String(Feld_Nr).padStart(2, '0')}` });

/** Invented products in the table layout of the VDI DMS Kit. */
const tables = (kvs = '6.3', changed = '2026-01-01'): Record<string, Row[]> => ({
  T_Hersteller: [{ Hersteller_ID: 1, Herstellername: 'Muster' }],
  T_Import: [{ Import_ID: 1, Dateiname: 'muster.vdi', VDI_Blatt: '2', VDI_Version: '200302', Revisionsdatum: new Date('2025-05-01'), Importstatus: 'OK', QA_Status: 'GREEN' }],
  T_Produkt: [
    { Produkt_ID: 1, Hersteller_ID: 1, Produktnummer: 'K1', Datensatz_Version: 1, Produktbezeichnung: 'Kugelhahn', VDI_Blatt: '2', VDI_Version: '200302', Status: 'Importiert', QA_Status: 'GREEN', Import_ID: 1, Aenderungsdatum: new Date(changed) },
    { Produkt_ID: 2, Hersteller_ID: 1, Produktnummer: 'S1', Datensatz_Version: 1, Produktbezeichnung: 'Schmutzfänger', VDI_Blatt: '17', VDI_Version: '200311', Status: 'Gesperrt', QA_Status: 'RED', Import_ID: 1, Aenderungsdatum: new Date(changed) },
  ],
  T_Variante: [{ Variante_ID: 7, Produkt_ID: 1, Variante_Index: '1', Artikelnummer: 'K1-20', EAN: '123', Geometrie_Index: '5' }],
  T_VDI_Daten: [
    field(1, 7, '700', '1', 5, 'Nennweite DN', '20'), field(1, 7, '700', '1', 6, 'kvs-Wert', kvs, 'm³/h'), field(1, 7, '700', '1', 7, 'Maximale Betriebstemperatur TB', '0', '°C'),
    // Part 17: the kit does not link these to variants.
    field(2, null, '700', '1', 5, 'Nennweite DN', '15'), field(2, null, '700', '1', 6, 'kvs-Wert', '3,8', 'm³/h'),
    field(2, null, '710.07', '1', 5, 'Außendurchmesser Rohr', '18', 'mm'),
    field(2, null, '700', '2', 5, 'Nennweite DN', '20'), field(2, null, '700', '2', 6, 'kvs-Wert', 'ca. 8', 'm³/h'),
    field(2, null, '800', '1', 3, 'TGA', `${'0'.repeat(45)}00002???`), field(2, null, '810', '1', 3, 'Artikelnummer', 'S1-20'), field(2, null, '810', '1', 8, 'Text', 'Schmutzfänger DN 20'),
  ],
  T_Geometry: [{ Geometry_ID: 3, Import_ID: 1, VDI_Index: 5, Env_Form: 'QUAD', Env_X: 0, Env_Y: -20, Env_Z: -20, Env_XX: 1, Env_XY: 0, Env_XZ: 0, Env_YX: 0, Env_YY: 1, Env_YZ: 0, Env_P1: 80, Env_P2: 40, Env_P3: 90 }],
  T_Geometry_Object: [
    { Geometry_ID: 3, Satzart: '970.01', Position_X: 0, Position_Y: 0, Position_Z: 0, XAchse_X: -1, XAchse_Y: 0, XAchse_Z: 0 },
    { Geometry_ID: 3, Satzart: '970.01', Position_X: 80, Position_Y: 0, Position_Z: 0, XAchse_X: 1, XAchse_Y: 0, XAchse_Z: 0 },
  ],
});

describe('VDI DMS Kit database', () => {
  const db = readKit(fake(tables()), 'test.accdb');
  const by = (key: string) => db.products.find((p) => p.key === key)!;

  it('reads a linked variant with values, units and geometry', () => {
    const p = by('K1-20');
    expect(p.kinds).toEqual(['shutoff']);
    expect(p.props).toEqual({ dn: { value: 20, field: '700-F05' }, kvs: { value: 6.3, field: '700-F06' }, length: { value: 80, field: '970/5' }, width: { value: 40, field: '970/5' }, reach: { value: 70, field: '970/5' } });
    expect(p.source).toMatchObject({ database: 'test.accdb', productId: 1, file: 'muster.vdi', dataDate: '2025-05-01', status: 'Importiert' });
  });
  it('splits unlinked records into variants and finds their article number', () => {
    expect(db.products.filter((p) => p.part === 17).map((p) => [p.source.variant, p.articleNo, p.props.dn?.value, p.props.kvs?.value])).toEqual([['1', '', 15, 3.8], ['2', 'S1-20', 20, undefined]]);
  });
  it('reads the type from the number field, the variant text and sizes such as G1 (DN25)', () => {
    expect(kindsOf(2, 'Muster (Strangregulierventil) PN16, DN15', '', '')).toEqual(['balancing']);
    expect(kindsOf(2, 'X61.15 Kugelhahn 3-W DN15', '', '')).toEqual([]);
    expect(kindsOf(2, 'X61 Kugelhahn DN15', '', '')).toEqual(['shutoff']);
    const t = tables();
    for (const r of t.T_VDI_Daten!) if (r.Parameter_Name === 'Nennweite DN' && r.Parameter_Wert === '20') r.Parameter_Wert = 'G1 (DN25)';
    expect(readKit(fake(t), 'x').products.some((p) => p.props.dn?.value === 25)).toBe(true);
  });
  it('reports unreadable values and never replaces them', () => expect(db.skipped).toEqual([{ reason: 'kvs', n: 1 }]));
  it('explains why a database cannot be used', () => {
    const code = (d: AccessDb) => { try { readKit(d, 'x'); } catch (e) { return (e as KitError).code; } return ''; };
    expect(code(fake({ Kunden: [] }))).toBe('notKit');
    expect(code(fake({}, ['T_Produkt']))).toBe('frontend');
    expect(code(fake({ ...tables(), T_Produkt: [] }))).toBe('empty');
  });

  const assigned = () => {
    const p = newProject('x', 'de');
    const comp = `${p.design.circuits[0]!.id}.s.${p.design.circuits[0]!.supply.find((x) => x.kind === 'shutoff')!.id}`;
    p.design.overrides[comp] = { product: snapshotOf(by('K1-20'), db) };
    return { p, comp };
  };
  it('drives hydraulics, geometry and the bill of materials', () => {
    const { p, comp } = assigned();
    const s = solve(p.design);
    expect(s.hyd.comps.get(comp)!.kvs).toMatchObject({ value: 6.3, quality: 'catalogue' });
    const bodies = s.geo.bodies.filter((b) => b.comp === comp);
    expect(bodies.map((b) => b.basis)).toEqual(['catalogue', 'catalogue']);
    const [a, b] = [s.geo.ports.get(`${comp}|in`)!, s.geo.ports.get(`${comp}|out`)!];
    expect(Math.abs(a[2] - b[2])).toBeCloseTo(0.08, 6);
  });
  it('shows database changes without touching the project', () => {
    const { p, comp } = assigned();
    const before = JSON.stringify(p);
    expect(affectedComponents(p, db)).toEqual([]);
    const [u] = affectedComponents(p, readKit(fake(tables('5.9', '2026-06-01')), 'test.accdb'));
    expect(u).toMatchObject({ comp, state: 'changed', changes: [{ prop: 'kvs', from: '6.3', to: '5.9' }] });
    expect(JSON.stringify(p)).toBe(before);
  });
  it('warns about blocked, failed and drinking water products', () => {
    const { p, comp } = assigned();
    p.design.overrides[comp]!.product = snapshotOf(by('S1-20'), db);
    const codes = solve(p.design).issues.filter((i) => i.target === comp).map((i) => i.code);
    expect(codes).toEqual(expect.arrayContaining(['productStatus', 'productQa', 'drinkingWater']));
  });
});

describe('field mapping', () => {
  it('accepts numbers only', () => expect(['1,5', '1.5', ' -7 ', '5-25', '', 'ca. 3', null].map(num)).toEqual([1.5, 1.5, -7, null, null, null, null]));
  it('takes the kind from the manufacturer text and leaves doubtful ones open', () => {
    expect(kindsOf(2, 'Strangregulierventil', "Rohrleitungsarmatur 'Strangregulier- u. Absperrventil'", '')).toEqual(['balancing']);
    expect(kindsOf(2, 'DDR, 5-25kPa', "Rohrleitungsarmatur 'Strangregulier- u. Absperrventil'", '')).toEqual([]);
    expect(kindsOf(2, '3-Wege Mischer, PN6', '', '')).toEqual(['mix3']);
    expect(kindsOf(2, 'Kleinventil 3-Wege', '', '')).toEqual([]);
    expect(kindsOf(4, 'Inline', '', '')).toEqual(['pump']);
  });
  it('gives no installed length to an angle valve', () => {
    const end = (x: number, z: number, dx: number, dz: number) => ({ Position_X: x, Position_Y: 0, Position_Z: z, XAchse_X: dx, XAchse_Y: 0, XAchse_Z: dz });
    expect(sizeOf({}, [end(0, -22, 0, -1), end(42, 0, 1, 0)])).toEqual({});
  });
});

// Optional check against a real kit database: KIT_DB=/path/VDI_Backend.accdb npm test
const real = process.env.KIT_DB;
describe.skipIf(!real || !existsSync(real))('real kit database', () => {
  it('agrees with the nominal sizes and article numbers the kit stored', () => {
    const access = new MDBReader(readFileSync(real!));
    const db = readKit(access as unknown as AccessDb, 'real');
    for (const v of access.getTable('T_Variante').getData() as Row[]) {
      const p = db.products.find((x) => x.source.productId === v.Produkt_ID && x.source.variant === String(v.Variante_Index))!;
      expect(p, `variant ${v.Variante_ID}`).toBeDefined();
      expect(String(p.props.dn?.value ?? '')).toBe(String(v.Nennweite ?? ''));
      if (v.Artikelnummer) expect(p.articleNo).toBe(v.Artikelnummer);
    }
  }, 120_000);
});

describe('manufacturer geometry', () => {
  const near = (a: readonly number[], b: readonly number[]) => a.forEach((x, i) => expect(x).toBeCloseTo(b[i]!, 3));
  const obj = (Satzart: string, VDI_Index: number, Object_Type: string, pos: number[], P: (number | null)[], more: Row = {}): Row => ({
    Geometry_ID: 3, Satzart, VDI_Index, Object_Type, Kennung: 'G', Position_X: pos[0], Position_Y: pos[1], Position_Z: pos[2], XAchse_X: 1, XAchse_Y: 0, XAchse_Z: 0, YAchse_X: 0, YAchse_Y: 1, YAchse_Z: 0,
    ...Object.fromEntries(P.map((v, i) => [`P${i + 1}`, v])), ...more,
  });
  const read = (objects: Row[], extra: Row[] = []) => {
    const t = tables();
    t.T_Geometry!.push(...extra);
    t.T_Geometry_Object = [...t.T_Geometry_Object!.map((o) => ({ ...o, Object_Type: 'ANSC', VDI_Index: 1, YAchse_X: 0, YAchse_Y: 1, YAchse_Z: 0 })), ...objects];
    const d = readKit(fake(t), 'x');
    const p = d.products.find((x) => x.key === 'K1-20')!;
    return { p, shape: snapshotOf(p, d).shape! };
  };

  it('keeps record 970.02 and 970.03 apart and says which one exists', () => {
    const both = read([obj('970.02', 1, 'QUAD', [0, -20, -20], [80, 40, 40]), obj('970.03', 1, 'ZYLI', [0, 0, 0], [80, 20]), obj('970.03', 2, 'KUGL', [40, 0, 0], [25])]);
    expect(both.p.levels).toEqual({ coarse: true, fine: true });
    expect(both.shape.coarse!.solids.map((s) => s.t)).toEqual(['QUAD']);
    expect(both.shape.fine!.solids.map((s) => s.t)).toEqual(['ZYLI', 'KUGL']);
    const one = read([obj('970.02', 1, 'QUAD', [0, 0, 0], [80, 40, 40])]);
    expect(one.p.levels).toEqual({ coarse: true, fine: false });
    expect(one.shape.fine).toBeUndefined();
  });
  it('takes the product space as the body when the envelope includes service space', () => {
    const raw = (no: string, y: number, depth: number): Row => ({ ...obj(no, 1, 'UNKNOWN', [0, 0, 0], []), Extra: `${no};1;G;QUAD;-300;${y};0;1;0;0;0;1;0;600;${depth};900;;;;;;;;1;` });
    const { shape } = read([obj('970.02', 1, 'QUAD', [0, 0, 0], [80, 40, 40]), raw('970.11', -300, 300), raw('970.12', -1000, 700)]);
    expect(shape.rooms!.map((r) => r.kind)).toEqual(['product', 'service']);
    expect(shape.box).toEqual({ min: [-300, -300, 0], max: [300, 0, 900] });
  });
  it('finds the pipe axis and the side of the handle', () => {
    const { axis } = read([obj('970.02', 1, 'QUAD', [0, 0, 0], [80, 40, 40])]).shape;
    expect(axis).toEqual({ a: [0, 0, 0], b: [80, 0, 0], side: [0, 0, 1] });
  });
  it('resolves references to large geometry numbers, repetitions and auxiliary blocks', () => {
    const { shape } = read([
      obj('970.03', 1, 'RFER', [10, 0, 0], [null, null, null, 934012801]), { ...obj('970.03', 1, 'ZYLI', [5, 0, 0], [1, 2]), Geometry_ID: 9 },
      obj('970.03', 2, 'ZYLI', [0, 0, 0], [3, 1], { Kennung: 'D' }), obj('970.03', 3, 'WIED', [0, 0, 0], [3, 10, 0, 0, 1, 0, 0, 0, 1, 0], { Extra: '2' }),
      obj('970.03', 4, 'QUAD', [0, 0, 0], [9, 9, 9], { Kennung: 'H' }), obj('970.03', 5, 'QUAD', [0, 0, 0], [1, 1, 1], { Extra: '4' }),
    ], [{ Geometry_ID: 9, Import_ID: 1, VDI_Index: 934012801 }, { Geometry_ID: 10, Import_ID: 1, VDI_Index: 934012800 }]);
    expect(shape.fine!.solids.map((s) => [s.t, s.o[0]])).toEqual([['ZYLI', 15], ['ZYLI', 0], ['ZYLI', 10], ['ZYLI', 20], ['QUAD', 0]]);
    expect(shape.fine!.untrimmed).toBe(1);
  });
  it('builds a contour from lines and arcs, also against the direction of the chain', () => {
    const line = (i: number, next: number, a: number[], b: number[]) => obj('970.03', i, 'STRE', [0, 0, 0], [next, ...a, ...b], { Kennung: 'D' });
    const { shape } = read([obj('970.03', 1, 'TRAN', [0, 0, 0], [0, 0, 1, 5, 11]), line(11, 12, [0, 0], [10, 0]), line(12, 13, [10, 10], [10, 0]), obj('970.03', 13, 'BOGN', [0, 0, 0], [11, 10, 10, 0, 0, 10, 10, 0], { Kennung: 'D' })]);
    const pts = shape.fine!.solids[0]!.loops![0]!;
    near(pts.slice(0, 6), [0, 0, 10, 0, 10, 10]);
    for (let i = 6; i < pts.length; i += 2) expect(Math.hypot(pts[i]! - 10, pts[i + 1]!)).toBeCloseTo(10, 2);
  });
  it('reports what it does not draw and never guesses sizes', () => {
    const { shape } = read([obj('970.03', 1, 'ZYLI', [0, 0, 0], [null, 5], { Terme: '16=L' }), obj('970.03', 2, 'RURR', [0, 0, 0], [], { Extra: '970.03;2;G;RURR;0' }), obj('970.03', 3, 'TRAN', [0, 0, 0], [0, 0, 1, 5, 99])]);
    expect(shape.fine).toEqual({ solids: [], omitted: { RURR: 1 }, formulas: 2, untrimmed: 0 });
  });
  it('shares geometry between copies of a design', () => {
    const { shape } = read([obj('970.02', 1, 'QUAD', [0, 0, 0], [80, 40, 40])]);
    const d = newProject('x', 'de').design;
    d.overrides.gen = { product: { shape } as never };
    const copy = cloneDesign(d);
    expect(copy.overrides.gen!.product!.shape).toBe(shape);
    expect(copy.overrides.gen).not.toBe(d.overrides.gen);
  });
});

describe('solids', () => {
  const box = (s: Partial<Solid> & Pick<Solid, 't' | 'p'>) => {
    const [g] = [...levelGeometry({ solids: [{ o: [0, 0, 0], x: [1, 0, 0], y: [0, 1, 0], ...s }], omitted: {}, formulas: 0, untrimmed: 0 }).values()];
    g!.computeBoundingBox();
    return [...g!.boundingBox!.min.toArray(), ...g!.boundingBox!.max.toArray()].map((x) => Math.round(x * 100) / 100 + 0);
  };
  it('puts every block where VDI 3805 places it', () => {
    expect(box({ t: 'QUAD', p: [3, 4, 5] })).toEqual([0, 0, 0, 3, 4, 5]);
    expect(box({ t: 'ZYLI', p: [10, 2] })).toEqual([0, -2, -2, 10, 2, 2]);
    expect(box({ t: 'KEGL', p: [10, 2, 6] })).toEqual([0, -6, -6, 10, 6, 6]);
    expect(box({ t: 'RURO', p: [1, 10, 4] })).toEqual([0, -4, -4, 10, 4, 4]);
    expect(box({ t: 'REKA', p: [1, 10, 6, 8] })).toEqual([0, 0, 0, 10, 6, 8]);
    expect(box({ t: 'DREI', p: [10, 6, 8] })).toEqual([0, 0, 0, 10, 6, 8]);
    expect(box({ t: 'TOBO', p: [90, 10, 2] })).toEqual([0, -2, -2, 12, 10, 2]);
    expect(box({ t: 'TRAN', p: [0, 0, -1, 5], loops: [[0, 0, 4, 0, 4, 3]] })).toEqual([0, 0, -5, 4, 3, 0]);
    expect(box({ t: 'ROTA', p: [1, 0, 0, 0, 0, 0, 360, 1], loops: [[0, 1, 5, 1, 5, 3, 0, 3]] })).toEqual([0, -3, -3, 5, 3, 3]);
    expect(box({ t: 'ZYLI', p: [10, 2], x: [0, 0, 1], o: [1, 1, 1] })).toEqual([-1, -1, 1, 3, 3, 11]);
  });
  it('installs a product without mirroring it', () => {
    const m = inlineMatrix({ a: [0, 0, 0], b: [80, 0, 0], side: [0, 0, 1] }, new Vector3(1, 1, 1), new Vector3(1, 1.08, 1), new Vector3(0, 0, 1), false);
    expect(m.determinant()).toBeGreaterThan(0);
    const at = (x: number, y: number, z: number) => new Vector3(x, y, z).applyMatrix4(m).toArray().map((v) => Math.round(v * 1e4) / 1e4);
    expect(at(80, 0, 0)).toEqual([1, 1.08, 1]);
    expect(at(0, 0, 50)).toEqual([1, 1, 1.05]);
  });
});

describe('inserting products', () => {
  const product = (part: number): ProductSnapshot => ({
    key: 'k', manufacturer: 'M', part, series: 's', name: 'Teil', articleNo: '1', props: {}, source: { database: 'd', productId: 1, variant: '1', file: 'f', edition: '', dataDate: '2020-01-01', version: 1, changedAt: '', status: '', qa: '' },
    shape: { geometry: '1', ports: [], box: { min: [-500, -50, 0], max: [500, 50, 600] } },
  });
  const item = (part: number, x: number, y: number) => ({ product: product(part), x, y, z: 0, turns: 0 as const, box: { min: [-500, -50, 0] as [number, number, number], max: [500, 50, 600] as [number, number, number] }, basis: 'catalogue' as const });

  it('puts component and product on a pipe in one step', () => {
    const d = newProject('x', 'de').design;
    const s = solve(d);
    const pipe = [...s.net.pipes.values()].find((x) => slotForPipe(d, s.net, x)?.circuit)!;
    const next = insertItem(d, slotForPipe(d, s.net, pipe)!, 'shutoff', product(2));
    const [id] = Object.keys(next.overrides);
    expect(solve(next).net.components.get(id!)?.kind).toBe('shutoff');
    expect(d.overrides).toEqual({});
  });
  it('keeps free products out of the calculation but in clash check, list and IFC', () => {
    const p = newProject('x', 'de');
    const before = solve(p.design);
    const design = addFree(addFree(p.design, item(6, 7, 3.5)), item(77, 1, 0.5));
    const s = solve(design);
    expect(s.hyd.sections).toEqual(before.hyd.sections);
    expect(s.flows.totalKw).toBe(before.flows.totalKw);
    const [far, near] = design.free!.map((x) => x.id);
    expect(s.clashes.some((c) => c.a === near || c.b === near)).toBe(true);
    expect(s.clashes.some((c) => c.a === far || c.b === far)).toBe(false);
    expect(reportTables(s, 'de').bom.rows.map((r) => r[0])).toEqual(expect.arrayContaining(['Heizkörper, Konvektoren', 'Blatt 77']));
    const ifc = exportIfc(s, p, 'de');
    expect(ifc).toContain('IFCSPACEHEATER(');
    expect(ifc).toContain('IFCBUILDINGELEMENTPROXY(');
  });
  it('uses stated dimensions of a radiator whose shape is only a formula', () => {
    const p: ProductSnapshot = { ...product(6), props: { length: { value: 1000, field: '' }, width: { value: 100, field: '' }, height: { value: 600, field: '' } } };
    p.shape = { geometry: '1', ports: [], coarse: { solids: [], omitted: {}, formulas: 1, untrimmed: 0 } };
    expect(placementBox(p)).toEqual({ basis: 'dimensions', box: { min: [-500, -100, 0], max: [500, 0, 600] } });
    expect(placementBox({ ...p, props: {} }).basis).toBe('placeholder');
    expect(fullName(p)).toBe('s, Teil, 600 × 100 × 1000 mm');
  });
  it('sets products on the nearest wall with their back to it and reports those that hang free', () => {
    const room = { length: 6, width: 4, height: 3, beams: [] };
    const x = (px: number, py: number, z: number) => ({ ...item(23, px, py), id: 'f', z });
    expect(onWall(room, x(3, 0.4, 1))).toEqual({ x: 3, y: 0.05, z: 1, turns: 0 });
    expect(onWall(room, x(5.8, 2, 1))).toEqual({ x: 5.95, y: 2, z: 1, turns: 1 });
    expect(onWall(room, x(3, 3.9, 1))).toEqual({ x: 3, y: 3.95, z: 1, turns: 2 });
    expect(onWall(room, x(0.1, 0.2, 5))).toEqual({ x: 0.05, y: 0.5, z: 2.4, turns: 3 });
    expect([x(3, 2, 0), x(3, 2, 2.4), x(3, 2, 1), { ...x(3, 2, 1), ...onWall(room, x(3, 2.5, 1)) }].map((f) => supportOf(room, f))).toEqual(['floor', 'ceiling', null, 'wall']);
    const d = addFree(newProject('x', 'de').design, { ...item(23, 6, 3), z: 1 });
    expect(solve(d).issues.some((k) => k.code === 'unsupported' && k.target === d.free![0]!.id)).toBe(true);
  });
  it('turns the footprint and reports products outside the room', () => {
    const d = addFree(newProject('x', 'de').design, item(6, 0.3, 3.5));
    const id = d.free![0]!.id;
    const outside = (x: typeof d) => solve(x).issues.some((i) => i.code === 'outsideRoom' && i.target === id);
    expect(outside(d)).toBe(true);
    expect(outside(editFree(d, id, { turns: 1 }))).toBe(false);
    expect(removeAll(d, [id]).free).toEqual([]);
    expect(cloneDesign(d).free![0]!.product.shape).toBe(d.free![0]!.product.shape);
  });
});

describe('technical data of a variant', () => {
  const rec = (type: string, index: string, values: Record<number, [string, string, string?]>): DataRecord => {
    const no = new Map(Object.entries(values).map(([n, [name, value, unit]]) => [Number(n), { code: `${type}-F${n}`, name, value, unit: unit ?? '' }]));
    return { type, index, fields: [...no.values()], no };
  };
  const text = (type: string, index: string, value: string) => rec(type, index, { 3: ['Variante', value] });
  const pack = (variant: DataRecord[]) => { const f = new FieldList(new Map([['2|700|13|Voreinstellbar', { en: 'Presettable', yesNo: true }]])); return { g: JSON.parse(packData(2, variant, f)) as [string, number[], string[][], number][], list: f.list }; };

  it('lists a choice only if it is certain for this variant', () => {
    const product = [text('200', '1', 'Durchgang'), text('200', '2', 'Eck'), text('250', '1', 'kurz'), text('300', '1', 'Messing'), text('400', '1', 'rot'), text('400', '2', 'blau')];
    const to = (n: number, values: Record<number, [string, string]>) => rec('720', String(n), values);
    const one = to(1, { 5: ['Indexzeiger', '1'] });
    expect(choicesOf(product, [one], {})).toEqual([['200', 'Durchgang'], ['300', 'Messing']]);
    const two = to(2, { 5: ['Indexzeiger', '2'], 11: ['Indexzeiger', '2'] });
    expect(choicesOf(product, [two], {})).toEqual([['200', 'Eck'], ['250', 'kurz'], ['300', 'Messing'], ['400', 'blau']]);
    // Two geometries with different choices: only the TGA number can decide.
    expect(choicesOf(product, [one, two], {})).toEqual([['250', 'kurz'], ['300', 'Messing']]);
    const tga = tgaChoices('002001000002000000001000000002000000000000000' + '00020' + '000');
    expect(tga).toMatchObject({ 110: '1', 200: '2', 250: '0', 300: '1', 400: '2' });
    expect(tgaChoices('003001???000')).toEqual({ 110: '1', 200: '0' });
    expect(choicesOf(product, [one, two], tga)).toEqual([['200', 'Eck'], ['300', 'Messing'], ['400', 'blau']]);
    expect(pointersFor([one, two], tga)).toBe(two);
    expect(pointersFor([one], tga)).toBeUndefined();
  });
  it('keeps values unchanged, leaves out pointers and says how many rows are cut', () => {
    const rows = Array.from({ length: MAX_ROWS + 5 }, (_, i) => rec('710.01', String(i), { 2: ['Index', String(i)], 3: ['kv-Wert', `0.${i}`, 'm³/h'] }));
    const p = pack([rec('700', '1', { 3: ['Sortiernummer für Anzeigenreihenfolge', '4'], 13: ['Voreinstellbar', '1'], 14: ['Feld 14', '7.50'] }), ...rows, rec('760', '1', { 3: ['Zubehör', 'x'] })]);
    expect(p.g.map(([type, f, r, more]) => [type, f.length, r.length, more])).toEqual([['700', 2, 1, 0], ['710.01', 1, MAX_ROWS, 5]]);
    expect(p.g[0]![2]).toEqual([['1', '7.50']]);
    expect(p.list[0]).toEqual({ code: '700-F13', de: 'Voreinstellbar', en: 'Presettable', yesNo: true });
  });
});

describe('catalogue selection', () => {
  const item = (manufacturer: string, file: string, part: number) => ({ manufacturer, part, source: { file } }) as Parameters<typeof optionsFor>[0][number];
  const all = [item('A', 'a4.zip', 4), item('A', 'a4.zip', 4), item('A', 'a2.zip', 2), item('B', 'b2.zip', 2)];
  it('narrows each list by the other fields and counts variants', () => {
    const o = optionsFor(all, { ...ALL, maker: 'A' });
    expect(o).toEqual({ makers: [['A', 3], ['B', 1]], files: [['a2.zip', 1], ['a4.zip', 2]], parts: [[2, 1], [4, 2]], count: 3 });
    expect(optionsFor(all, { ...ALL, part: 4 }).makers).toEqual([['A', 2]]);
  });
  it('drops only what no longer fits and never leaves an empty selection', () => {
    expect(choose(all, ALL, { file: 'b2.zip' })).toEqual({ maker: 'B', file: 'b2.zip', part: 0 });
    expect(choose(all, { maker: 'A', file: 'a2.zip', part: 2 }, { maker: 'B' })).toEqual({ maker: 'B', file: '', part: 2 });
    expect(choose(all, { maker: 'A', file: 'a4.zip', part: 4 }, { maker: 'B' })).toEqual({ maker: 'B', file: '', part: 0 });
    expect(chosen(all, choose(all, { maker: 'B', file: 'b2.zip', part: 2 }, { part: 4 }))).toHaveLength(2);
  });
});
