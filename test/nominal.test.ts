import { describe, expect, it } from 'vitest';
import { complete, dnIn, pnIn, valuesOf } from '../src/products/nominal';
import type { DbProduct, ProductDb } from '../src/products/types';

const STRIDE = 25;
/** A drawn connection of record 970.01: level, type, ..., second parameter = size. */
const port = (size: number) => { const r = new Array<number>(STRIDE).fill(0); r[0] = 1; r[15] = size; return r; };
const codes = ['700-F03', '700-F04', '700-F07', '700-F08', '700-F10', '700-F19'];
function db(part: number, edition: string, name: string, fields: Record<string, string>, ports: number[] = [], props = {}): ProductDb {
  const list = Object.entries(fields);
  const p = { part, name, src: 0, props, geometry: '1|1', source: { edition }, packed: JSON.stringify([['700', list.map(([c]) => codes.indexOf(`700-F${c}`)), [list.map(([, v]) => v)], 0]]) } as unknown as DbProduct;
  const geometry = { ids: new Map([['1|1', 1]]), rows: new Map([[1, new Float64Array(ports.flatMap(port))]]) };
  return complete({ products: [p], sources: [{ dataFields: codes.map((code) => ({ code, de: '' })), geometry }] } as unknown as ProductDb, (_, x) => x.packed);
}
const of = (d: ProductDb) => ({ dn: valuesOf(d.products[0]!, 'dn'), pn: valuesOf(d.products[0]!, 'pn') });

describe('nominal sizes that the kit does not name', () => {
  it('reads sizes and pressures from names, and nothing that only looks like one', () => {
    expect(dnIn('T-Stück, DN=12x15x12, L=80')).toEqual([12, 15]);
    expect(dnIn('PE Reduktion, DN56/40, d=56/40mm')).toEqual([40, 56]);
    expect(dnIn('DN 15 - 12 - 12')).toEqual([12, 15]);
    expect(dnIn('Ventil DN: 15, Rp ½, kvs 2,5')).toEqual([15]);
    expect(dnIn('AX 12 2"x170mm')).toEqual([]);
    expect(dnIn('RDN 12')).toEqual([]);
    expect(pnIn('Flansch PN10/16, DN 50')).toEqual([10, 16]);
    expect(pnIn('PN 7')).toEqual([]);
  });
  it('finds pumps of edition 2005 by their field, not by the placeholder connection', () => {
    const d = db(4, '200504', 'AX 12-3 1 1/2"x130mm', { '07': '40', '08': '40', '19': '10' }, [50]);
    expect(of(d)).toEqual({ dn: [40], pn: [10] });
    expect(d.products[0]!.props.dn).toEqual({ value: 40, field: '700-F08' });
  });
  it('leaves an edition alone whose fields are arranged differently', () => {
    expect(of(db(4, '209901', 'Pumpe', { '08': '40', '19': '10' }))).toEqual({ dn: [], pn: [] });
  });
  it('does not take the width of a rectangular damper for a size', () => {
    expect(of(db(16, '200307', 'FK', { '03': '200' })).dn).toEqual([200]);
    expect(of(db(16, '200307', 'FK', { '03': '200', '04': '300' })).dn).toEqual([]);
  });
  it('lists all drawn connections of a tank, without outside diameters, and never for pipes', () => {
    expect(of(db(20, '201702', 'Speicher', {}, [25, 20, 25, 22, 26.44])).dn).toEqual([20, 25]);
    expect(of(db(29, '201308', 'Bogen', {}, [15])).dn).toEqual([]);
  });
  it('keeps what the kit names', () => {
    expect(of(db(20, '201702', 'Speicher DN 50', {}, [25], { dn: { value: 32, field: 'x' } })).dn).toEqual([32]);
  });
});
