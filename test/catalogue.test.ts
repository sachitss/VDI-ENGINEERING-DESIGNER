import { describe, expect, it } from 'vitest';
import { addFree, assignProduct, changeKind, INSERTABLE, replaceFree, setOverride } from '../src/core/edit';
import { solve } from '../src/core/engine';
import { freeBox, supportOf } from '../src/core/geometry';
import type { ProductSnapshot } from '../src/core/model';
import { newProject } from '../src/core/template';
import { decode, encode, isCatalogue, join, pieces, split, withDbs } from '../src/products/catalogue';
import { readKit, snapshotOf, type AccessDb } from '../src/products/kit';

type Row = Record<string, unknown>;
const fake = (tables: Record<string, Row[]>): AccessDb => ({
  getTableNames: () => Object.keys(tables),
  getTable: (n) => ({ rowCount: tables[n]!.length, getColumnNames: () => [...new Set(tables[n]!.flatMap((r) => Object.keys(r)))], getData: (o) => tables[n]!.slice(o?.rowOffset ?? 0, (o?.rowOffset ?? 0) + (o?.rowLimit ?? 1e9)) }),
});

/** Invented valves: more than one block of technical data, each with its own cuboid. */
const kit = (maker: string, file: string, n: number, date = '2025-05-01') => {
  let id = 0;
  const each = <T,>(f: (i: number) => T) => Array.from({ length: n }, (_, i) => f(i + 1));
  return fake({
    T_Hersteller: [{ Hersteller_ID: 1, Herstellername: maker }],
    T_Import: [{ Import_ID: 1, Dateiname: file, VDI_Blatt: '2', VDI_Version: '200302', Revisionsdatum: new Date(date), Importstatus: 'OK', QA_Status: 'GREEN' }],
    T_Produkt: [{ Produkt_ID: 1, Hersteller_ID: 1, Produktnummer: 'K', Datensatz_Version: 1, Produktbezeichnung: 'Kugelhahn', VDI_Blatt: '2', VDI_Version: '200302', Status: 'Importiert', QA_Status: 'GREEN', Import_ID: 1 }],
    T_Variante: each((i) => ({ Variante_ID: i, Produkt_ID: 1, Variante_Index: String(i), Artikelnummer: `${maker}-${i}`, Geometrie_Index: String(i) })),
    T_VDI_Daten: each((i) => ({ VDI_Daten_ID: ++id, Produkt_ID: 1, Variante_ID: i, Satzart: '700', Satz_Index: String(i), Feld_Nr: 6, Parameter_Name: 'kvs-Wert', Parameter_Wert: String(i), Einheit: 'm³/h', VDI_Parameter_Code: '700-F06' })),
    T_VDI_Satzart: [{ VDI_Blatt: '2', Satzart: '700', Bezeichnung: `Daten ${maker}` }],
    T_Geometry: each((i) => ({ Geometry_ID: i, Import_ID: 1, VDI_Index: i, Env_Form: 'QUAD', Env_X: 0, Env_Y: 0, Env_Z: 0, Env_XX: 1, Env_XY: 0, Env_XZ: 0, Env_YX: 0, Env_YY: 1, Env_YZ: 0, Env_P1: 50 + i, Env_P2: 40, Env_P3: 90 })),
    T_Geometry_Object: each((i) => ({ Geometry_ID: i, Satzart: '970.02', VDI_Index: 1, Kennung: 'G', Object_Type: 'QUAD', Position_X: 0, Position_Y: 0, Position_Z: 0, XAchse_X: 1, XAchse_Y: 0, XAchse_Z: 0, YAchse_X: 0, YAchse_Y: 1, YAchse_Z: 0, P1: 50 + i, P2: 40.123456789, P3: 90, Material_Index: 1 })),
    T_Geometry_Material: each((i) => ({ Geometry_ID: i, Material_Index: 1, Farbe_R: 0, Farbe_G: 0, Farbe_B: 0, Spec_R: 1, Spec_G: 0, Spec_B: 0 })),
  });
};
const packed = (db: AccessDb, file: string) => decode(encode(readKit(db, file)));

describe('main catalogue', () => {
  it('gives every product back unchanged after compression', () => {
    const [plain, small] = [readKit(kit('A', 'a.vdi', 1000), 'a.accdb'), packed(kit('A', 'a.vdi', 1000), 'a.accdb')];
    expect(small.products).toHaveLength(1000);
    for (const i of [0, 399, 400, 733, 999]) {
      const s = snapshotOf(small.products[i]!, small);
      expect(s).toEqual(snapshotOf(plain.products[i]!, plain));
      expect(s.shape?.coarse?.solids[0]).toMatchObject({ t: 'QUAD', rgb: 0xff0000 });
      expect(s.data?.[0]?.rows[0]).toEqual([String(i + 1)]);
      expect(s).not.toHaveProperty('src');
      expect(s).not.toHaveProperty('at');
    }
  });

  it('joins databases and keeps their data apart', () => {
    const all = join([packed(kit('A', 'a.vdi', 3), 'a.accdb'), packed(kit('B', 'b.vdi', 2), 'b.accdb')], 'main');
    expect(all.products.map((p) => p.src)).toEqual([0, 0, 0, 1, 1]);
    const last = snapshotOf(all.products[4]!, all);
    expect(last).toMatchObject({ manufacturer: 'B', source: { database: 'b.accdb' } });
    expect(last.data![0]!.title).toBe('Daten B');
    expect(last.shape!.box!.max[0]).toBe(52);
    expect(all.imports).toHaveLength(2);
  });

  it('counts a catalogue once, but keeps other editions', () => {
    const all = join([packed(kit('A', 'a.vdi', 3), 'a.accdb'), packed(kit('A', 'a.vdi', 3), 'copy.accdb'), packed(kit('A', 'a.vdi', 3, '2026-05-01'), 'new.accdb')], 'main');
    expect(all.products).toHaveLength(6);
    expect(all.twice).toEqual(['a.vdi']);
    expect(all.imports).toHaveLength(2);
  });

  it('replaces a database that is added again', () => {
    const [a, b, a2] = [packed(kit('A', 'a.vdi', 3), 'a.accdb'), packed(kit('B', 'b.vdi', 2), 'b.accdb'), packed(kit('A', 'a.vdi', 5), 'a.accdb')];
    expect(withDbs([a, b], [a2]).map((d) => [d.file, d.products.length])).toEqual([['a.accdb', 5], ['b.accdb', 2]]);
  });

  it('writes and reads a file, and notices a damaged one', async () => {
    const parts = [encode(readKit(kit('A', 'a.vdi', 3), 'a.accdb')), encode(readKit(kit('B', 'b.vdi', 2), 'b.accdb'))];
    const file = new Uint8Array(await new Blob(pieces(parts)).arrayBuffer());
    expect(isCatalogue(file)).toBe(true);
    expect(split(file).map((p) => decode(p).file)).toEqual(['a.accdb', 'b.accdb']);
    expect(() => split(file.slice(0, -5))).toThrow();
  });
});

describe('replacing from the menu', () => {
  const d = newProject('x', 'de').design;
  const product = { key: 'k', manufacturer: 'A', part: 2, series: 's', name: 'n', articleNo: '1', props: {}, source: { database: 'a', productId: 1, variant: '1', file: 'f', edition: '', dataDate: '', version: 1, changedAt: '', status: '', qa: '' } } as ProductSnapshot;

  it('changes the type at the same place and names the dropped values', () => {
    const { net } = solve(d);
    const c = [...net.components.values()].find((x) => x.chainItem && x.kind === 'shutoff')!;
    const own = setOverride(d, c.id, { kvs: 5, dn: 32, label: 'V1' });
    const r = changeKind(own, net, c.id, 'strainer')!;
    expect(solve(r.design).net.components.get(c.id)).toMatchObject({ kind: 'strainer', circuit: c.circuit, side: c.side });
    expect(r.design.overrides[c.id]).toEqual({ dn: 32, label: 'V1' });
    expect(r.dropped).toEqual(['kvs']);
    expect(changeKind(assignProduct(d, c.id, product), net, c.id, 'strainer')).toBeNull();
    expect(changeKind(d, net, c.id, 'shutoff')).toBeNull();
    for (const kind of INSERTABLE) { const x = changeKind(d, net, c.id, kind); if (x) expect(() => solve(x.design)).not.toThrow(); }
  });

  it('keeps free products below the ceiling and on the wall', () => {
    const box = (l: number, w: number, h: number) => ({ box: { min: [-l / 2, -w, 0] as [number, number, number], max: [l / 2, 0, h] as [number, number, number] }, basis: 'dimensions' as const });
    const h = d.room.height;
    const hung = addFree(d, { product, x: 2, y: 2, z: h - 0.3, turns: 0, ...box(400, 400, 300) });
    const a = replaceFree(hung, hung.free![0]!.id, { ...product, key: 'big' }, box(600, 600, 500)).free![0]!;
    expect([a.product.key, a.x, a.y, supportOf(d.room, a)]).toEqual(['big', 2, 2, 'ceiling']);
    const wall = addFree(d, { product, x: 2, y: 0.05, z: 0.5, turns: 0, ...box(1000, 100, 600) });
    const b = replaceFree(wall, wall.free![0]!.id, product, box(1200, 160, 400)).free![0]!;
    expect(supportOf(d.room, b)).toBe('wall');
    expect(freeBox(b).min[1]).toBeCloseTo(0);
    expect(b.z).toBe(0.5);
  });
});
