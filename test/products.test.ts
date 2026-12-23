import { existsSync, readFileSync } from 'node:fs';
import MDBReader from 'mdb-reader';
import { describe, expect, it } from 'vitest';
import { solve } from '../src/core/engine';
import { newProject } from '../src/core/template';
import { affectedComponents } from '../src/products/changes';
import { readKit, sizeOf, snapshotOf, type AccessDb } from '../src/products/kit';
import { kindsOf, num } from '../src/products/map';
import { KitError } from '../src/products/types';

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
    p.design.overrides[comp] = { product: snapshotOf(by('K1-20')) };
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
    p.design.overrides[comp]!.product = snapshotOf(by('S1-20'));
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
