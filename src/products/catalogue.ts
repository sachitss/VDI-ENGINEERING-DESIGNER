import { deflateSync, inflateSync, strFromU8, strToU8 } from 'fflate';
import type { ProductShape } from '../core/model';
import type { DbImport, DbProduct, ProductDb, Source } from './types';

/**
 * Main catalogue: many kit databases joined into one. Access stops at 2 GB per file, so the kit keeps
 * large catalogues in several databases. Here each database becomes a compressed part, and shapes and
 * technical data are unpacked only for the product that is looked at. The kit databases are not changed.
 *
 * File: MAGIC, then for each part its length (uint32, little endian) and the part itself.
 * Part: length of the header (uint32), header (JSON), blocks (deflate).
 */
const MAGIC = 'VEDCAT01';
export const FILE_END = '.vedcat';
/** Rows per block of shapes (25 numbers each), and products per block of technical data. */
const BLOCK_NUMBERS = 250_000;
const BLOCK_PRODUCTS = 400;

type Span = [at: number, length: number];
interface Header { file: string; count: number; products: Span[]; meta: Span; shapes: Span[]; texts: Span[] }
interface Meta {
  imports: DbImport[]; skipped: ProductDb['skipped']; dataFields: Source['dataFields']; titles: Source['titles'];
  ids: [string, number][]; importOf: [number, number][]; at: [number, [number, number, number]][]; links: [string, number[]][];
  unknown: [string, Record<string, number>][]; envelopes: [number, number[]][]; colours: [number, Record<number, number>][]; rooms: [number, NonNullable<ProductShape['rooms']>][];
}

const packJson = (x: unknown) => deflateSync(strToU8(JSON.stringify(x)), { level: 6 });
const readJson = <T>(b: Uint8Array): T => JSON.parse(strFromU8(inflateSync(b))) as T;

/** Compresses a database that was just read from the kit. */
export function encode(db: ProductDb): Uint8Array<ArrayBuffer> {
  const [s] = db.sources;
  if (!s || db.sources.length > 1) throw new Error('one database at a time');
  const blocks: Uint8Array[] = [];
  let size = 0;
  const add = (b: Uint8Array): Span => { const at = size; blocks.push(b); size += b.length; return [at, b.length]; };
  const g = s.geometry;

  const shapes: Span[] = [], at: Meta['at'] = [];
  let list: Float64Array[] = [], n = 0;
  const close = () => {
    if (!n) return;
    const all = new Float64Array(n);
    let i = 0;
    for (const r of list) { all.set(r, i); i += r.length; }
    shapes.push(add(deflateSync(new Uint8Array(all.buffer), { level: 6 })));
    list = []; n = 0;
  };
  for (const [id, r] of g.rows) {
    if (n + r.length > BLOCK_NUMBERS) close();
    at.push([id, [shapes.length, n, r.length]]);
    list.push(r); n += r.length;
  }
  close();

  const texts: Span[] = [], products: Span[] = [];
  for (let i = 0; i < db.products.length; i += BLOCK_PRODUCTS) texts.push(add(packJson(db.products.slice(i, i + BLOCK_PRODUCTS).map((p) => [p.packed, p.choices]))));
  for (let i = 0; i < db.products.length; i += 4000) products.push(add(packJson(db.products.slice(i, i + 4000).map((p) => ({ ...p, packed: '', choices: '' })))));
  const meta: Meta = {
    imports: db.imports, skipped: db.skipped, dataFields: s.dataFields, titles: s.titles, at,
    ids: [...g.ids], importOf: [...g.importOf], links: [...g.links], unknown: [...g.unknown], envelopes: [...g.envelopes].map(([k, v]) => [k, [...v]]), colours: [...g.colours], rooms: [...g.rooms],
  };
  const header = strToU8(JSON.stringify({ file: db.file, count: db.products.length, products, meta: add(packJson(meta)), shapes, texts } satisfies Header));
  const out = new Uint8Array(4 + header.length + size);
  new DataView(out.buffer).setUint32(0, header.length, true);
  out.set(header, 4);
  let p = 4 + header.length;
  for (const b of blocks) { out.set(b, p); p += b.length; }
  return out;
}

export function decode(part: Uint8Array<ArrayBuffer>): ProductDb {
  const start = 4 + new DataView(part.buffer, part.byteOffset).getUint32(0, true);
  const h = JSON.parse(strFromU8(part.subarray(4, start))) as Header;
  const block = ([at, length]: Span) => part.subarray(start + at, start + at + length);
  const m = readJson<Meta>(block(h.meta));
  const products = h.products.flatMap((x) => readJson<DbProduct[]>(block(x)));
  products.forEach((p, i) => { p.at = i; });
  return {
    file: h.file, products, imports: m.imports, skipped: m.skipped,
    sources: [{
      file: h.file, count: h.count, dataFields: m.dataFields, titles: m.titles, part, texts: h.texts.map(block),
      geometry: {
        ids: new Map(m.ids), importOf: new Map(m.importOf), rows: new Map(), packed: { at: new Map(m.at), blocks: h.shapes.map(block) }, links: new Map(m.links), unknown: new Map(m.unknown),
        envelopes: new Map(m.envelopes.map(([k, v]) => [k, new Float64Array(v)])), colours: new Map(m.colours), rooms: new Map(m.rooms),
      },
    }],
  };
}

const lastTexts = new WeakMap<Source, { block: number; list: [string, string][] }>();
/** Technical data and choices of a product, unpacked if they are compressed. */
export function textsOf(s: Source, p: DbProduct): [packed: string, choices: string] {
  if (!s.texts || p.at === undefined) return [p.packed, p.choices];
  const block = Math.floor(p.at / BLOCK_PRODUCTS);
  let x = lastTexts.get(s);
  if (x?.block !== block) lastTexts.set(s, x = { block, list: readJson(s.texts[block]!) });
  return x.list[p.at % BLOCK_PRODUCTS]!;
}

export const isCatalogue = (b: Uint8Array) => strFromU8(b.subarray(0, MAGIC.length), true) === MAGIC;

/** Parts of a catalogue file. Throws if the file was cut off. */
export function split(file: Uint8Array<ArrayBuffer>): Uint8Array<ArrayBuffer>[] {
  const out: Uint8Array<ArrayBuffer>[] = [];
  const view = new DataView(file.buffer, file.byteOffset, file.length);
  for (let i = MAGIC.length; i < file.length;) {
    const n = view.getUint32(i, true);
    if (i + 4 + n > file.length) throw new Error('cut off');
    out.push(file.subarray(i + 4, i + 4 + n));
    i += 4 + n;
  }
  return out;
}

/** Pieces of a catalogue file for a Blob. */
export function pieces(parts: Uint8Array<ArrayBuffer>[]): Uint8Array<ArrayBuffer>[] {
  return [strToU8(MAGIC) as Uint8Array<ArrayBuffer>, ...parts.flatMap((p) => { const n = new Uint8Array(4); new DataView(n.buffer).setUint32(0, p.length, true); return [n, p]; })];
}

/** The same catalogue file, maker, part and data date. */
const catalogueOf = (p: DbProduct) => [p.manufacturer, p.part, p.source.file, p.source.edition, p.source.dataDate].join('|');

/**
 * Joins databases. A catalogue that several of them hold is taken from the first one only; different
 * editions all stay and can be told apart by their catalogue file and data date.
 */
export function join(dbs: ProductDb[], file: string): ProductDb & { twice: string[] } {
  const home = new Map<string, string>();
  const twice = new Set<string>();
  const products: DbProduct[] = [];
  const skipped = new Map<ProductDb['skipped'][number]['reason'], number>();
  dbs.forEach((d, src) => {
    for (const p of d.products) {
      const key = catalogueOf(p);
      const first = home.get(key);
      if (first === undefined) home.set(key, d.file);
      else if (first !== d.file) { twice.add(p.source.file); continue; }
      products.push(p.src === src ? p : { ...p, src });
    }
    for (const s of d.skipped) skipped.set(s.reason, (skipped.get(s.reason) ?? 0) + s.n);
  });
  const seen = new Set<string>();
  const imports = dbs.flatMap((d) => d.imports).filter((i) => { const k = `${i.file}|${i.part}|${i.edition}|${i.dataDate}`; return !seen.has(k) && !!seen.add(k); });
  return { file, products, imports, sources: dbs.map((d) => d.sources[0]!), skipped: [...skipped].map(([reason, n]) => ({ reason, n })), twice: [...twice].sort() };
}

/** Adds databases to a catalogue. One with the same file name is replaced, so an updated project database can simply be added again. */
export const withDbs = (old: ProductDb[], more: ProductDb[]): ProductDb[] => {
  const by = new Map(more.map((d) => [d.file, d]));
  return [...old.map((d) => { const x = by.get(d.file); by.delete(d.file); return x ?? d; }), ...by.values()];
};
