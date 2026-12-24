import { deflateSync, inflateSync, strFromU8, strToU8 } from 'fflate';
import type { ProductShape } from '../core/model';
import { complete } from './nominal';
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

/** Goes up when more is read from the same data, so that stored catalogues are completed once. */
const READING = 2;

type Span = [at: number, length: number];
interface Header { file: string; count: number; products: Span[]; meta: Span; shapes: Span[]; texts: Span[]; /** Missing in files of version 0.9.0. */ catalogues?: Holding[]; /** How far the sizes were read; see READING. */ reading?: number }
/** One catalogue in a database: identity, VDI 3805 part, manufacturer and number of variants. */
export interface Holding { key: string; part: number; maker: string; file: string; n: number }
/** A database of the main catalogue as it is stored, before any product is unpacked. */
export interface Stored { file: string; part: Uint8Array<ArrayBuffer>; catalogues: Holding[]; /** The contents had to be counted or completed; storing the new `part` saves that next time. */ upgraded?: true }
interface Meta {
  imports: DbImport[]; skipped: ProductDb['skipped']; dataFields: Source['dataFields']; titles: Source['titles'];
  ids: [string, number][]; importOf: [number, number][]; at: [number, [number, number, number]][]; links: [string, number[]][];
  unknown: [string, Record<string, number>][]; envelopes: [number, number[]][]; colours: [number, Record<number, number>][]; rooms: [number, NonNullable<ProductShape['rooms']>][];
}

const packJson = (x: unknown) => deflateSync(strToU8(JSON.stringify(x)), { level: 6 });
const readJson = <T>(b: Uint8Array): T => JSON.parse(strFromU8(inflateSync(b))) as T;

/** Header, then the blocks. Positions of blocks count from the end of the header, so it can be replaced. */
function assemble(h: Header, blocks: Uint8Array[]): Uint8Array<ArrayBuffer> {
  const header = strToU8(JSON.stringify(h));
  const out = new Uint8Array(4 + header.length + blocks.reduce((a, b) => a + b.length, 0));
  new DataView(out.buffer).setUint32(0, header.length, true);
  out.set(header, 4);
  let p = 4 + header.length;
  for (const b of blocks) { out.set(b, p); p += b.length; }
  return out;
}

const packProducts = (l: DbProduct[]) => { const out: Uint8Array[] = []; for (let i = 0; i < l.length; i += 4000) out.push(packJson(l.slice(i, i + 4000).map(({ at: _, ...p }) => ({ ...p, packed: '', choices: '' })))); return out; };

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

  const texts: Span[] = [];
  for (let i = 0; i < db.products.length; i += BLOCK_PRODUCTS) texts.push(add(packJson(db.products.slice(i, i + BLOCK_PRODUCTS).map((p) => [p.packed, p.choices]))));
  const products = packProducts(db.products).map(add);
  const meta: Meta = {
    imports: db.imports, skipped: db.skipped, dataFields: s.dataFields, titles: s.titles, at,
    ids: [...g.ids], importOf: [...g.importOf], links: [...g.links], unknown: [...g.unknown], envelopes: [...g.envelopes].map(([k, v]) => [k, [...v]]), colours: [...g.colours], rooms: [...g.rooms],
  };
  return assemble({ file: db.file, count: db.products.length, products, meta: add(packJson(meta)), shapes, texts, catalogues: holdings(db.products), reading: READING }, blocks);
}

function headerOf(part: Uint8Array): [Header, start: number] {
  const start = 4 + new DataView(part.buffer, part.byteOffset).getUint32(0, true);
  return [JSON.parse(strFromU8(part.subarray(4, start))) as Header, start];
}

/** What a database holds, without unpacking its products. */
export function glance(part: Uint8Array<ArrayBuffer>): Stored {
  const [h, start] = headerOf(part);
  if (h.catalogues && (h.reading ?? 0) >= READING) return { file: h.file, part, catalogues: h.catalogues };
  const { products } = complete(decode(part), (s, p) => textsOf(s, p)[0]);
  const catalogues = holdings(products);
  // The new product blocks go to the end; shapes and texts keep their place, the old product blocks go.
  const cut = [...h.products].sort((a, b) => a[0] - b[0]);
  const moved = ([at, length]: Span): Span => [at - cut.filter((c) => c[0] < at).reduce((a, c) => a + c[1], 0), length];
  const kept: Uint8Array[] = [];
  let from = start;
  for (const [at, length] of cut) { kept.push(part.subarray(from, start + at)); from = start + at + length; }
  kept.push(part.subarray(from));
  let size = kept.reduce((a, b) => a + b.length, 0);
  const fresh = packProducts(products);
  const spans = fresh.map((b): Span => { const at = size; size += b.length; return [at, b.length]; });
  return { file: h.file, part: assemble({ ...h, products: spans, meta: moved(h.meta), shapes: h.shapes.map(moved), texts: h.texts.map(moved), catalogues, reading: READING }, [...kept, ...fresh]), catalogues, upgraded: true };
}

export function decode(part: Uint8Array<ArrayBuffer>): ProductDb {
  const [h, start] = headerOf(part);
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

/** The same catalogue file, maker, part and data date. The kit writes a maker as its first catalogue does, so capitals differ between databases. */
const catalogueOf = (p: DbProduct) => [p.manufacturer.toLowerCase(), p.part, p.source.file, p.source.edition, p.source.dataDate].join('|');
function holdings(products: DbProduct[]): Holding[] {
  const by = new Map<string, Holding>();
  for (const p of products) {
    const key = catalogueOf(p);
    const h = by.get(key);
    if (h) h.n++; else by.set(key, { key, part: p.part, maker: p.manufacturer, file: p.source.file, n: 1 });
  }
  return [...by.values()];
}
/** Every catalogue once, also if several databases hold it. */
export const distinct = (list: Stored[]): Holding[] => { const by = new Map<string, Holding>(); for (const s of list) for (const h of s.catalogues) if (!by.has(h.key)) by.set(h.key, h); return [...by.values()]; };
/** Files of catalogues that more than one database holds. */
export const repeated = (list: Stored[]): string[] => { const seen = new Set<string>(), out = new Set<string>(); for (const s of list) for (const h of s.catalogues) { if (seen.has(h.key)) out.add(h.file); seen.add(h.key); } return [...out].sort(); };

/**
 * Joins databases. A catalogue that several of them hold is taken from the first one only; different
 * editions all stay and can be told apart by their catalogue file and data date. `parts` limits the
 * result to these VDI 3805 parts.
 */
export function join(dbs: ProductDb[], file: string, parts?: ReadonlySet<number>): ProductDb {
  const home = new Map<string, string>();
  const products: DbProduct[] = [];
  const skipped = new Map<ProductDb['skipped'][number]['reason'], number>();
  dbs.forEach((d, src) => {
    for (const p of d.products) {
      if (parts && !parts.has(p.part)) continue;
      const key = catalogueOf(p);
      const first = home.get(key);
      if (first === undefined) home.set(key, d.file);
      else if (first !== d.file) continue;
      products.push(p.src === src ? p : { ...p, src });
    }
    for (const s of d.skipped) skipped.set(s.reason, (skipped.get(s.reason) ?? 0) + s.n);
  });
  const seen = new Set<string>();
  const imports = dbs.flatMap((d) => d.imports).filter((i) => { if (parts && !parts.has(Number(i.part))) return false; const k = `${i.file}|${i.part}|${i.edition}|${i.dataDate}`; return !seen.has(k) && !!seen.add(k); });
  return { file, products, imports, sources: dbs.map((d) => d.sources[0]!), skipped: [...skipped].map(([reason, n]) => ({ reason, n })) };
}

/**
 * Adds databases to a catalogue. One with the same file name is replaced, so an updated project database
 * can simply be added again. An older one whose catalogues are all in the new ones is taken out, so that
 * databases sorted in another way do not double everything.
 */
export function withDbs(old: Stored[], more: Stored[]): { list: Stored[]; replaced: string[] } {
  const by = new Map(more.map((d) => [d.file, d]));
  const now = new Set(more.flatMap((d) => d.catalogues.map((h) => h.key)));
  const replaced = old.filter((d) => !by.has(d.file) && d.catalogues.every((h) => now.has(h.key))).map((d) => d.file);
  const stay = old.filter((d) => !replaced.includes(d.file)).map((d) => { const x = by.get(d.file); by.delete(d.file); return x ?? d; });
  return { list: [...stay, ...by.values()], replaced };
}
