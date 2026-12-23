import { Buffer } from './buffer';
import MDBReader from 'mdb-reader/browser';
import { decode, encode, glance, isCatalogue, split, type Stored } from './catalogue';
import { readKit } from './kit';
import { KitError, type KitErrorCode, type ProductDb } from './types';

/**
 * `alone`: a database that is used on its own. `store`: one or a catalogue file that becomes part of the main
 * catalogue; it comes back compressed. `load`: unpacks the products of stored databases.
 */
export interface Order { file: Blob; name: string; mode: 'alone' | 'store' | 'load' }
export type Reply = { dbs: ProductDb[]; stored: Stored[] } | { error: KitErrorCode };

/** Reads a kit database or a main catalogue. Runs in the worker, or in the page where workers are blocked. */
export async function readFile({ file, name, mode }: Order): Promise<Reply> {
  try {
    const raw = new Uint8Array(await file.arrayBuffer());
    if (isCatalogue(raw)) {
      let dbs: ProductDb[] = [], stored: Stored[] = [];
      try { if (mode === 'load') dbs = split(raw).map(decode); else stored = split(raw).map(glance); } catch (x) { console.error(x); throw new KitError('damaged'); }
      if (!dbs.length && !stored.length) throw new KitError('empty');
      return { dbs, stored };
    }
    const bytes = Buffer.from(raw.buffer);
    if (new TextDecoder('latin1').decode(bytes.subarray(4, 19)).replace(/\0.*$/, '').match(/^Standard (ACE|Jet) DB$/) === null) throw new KitError('notAccess');
    let db;
    try { db = new MDBReader(bytes as never); } catch (x) { throw /password/i.test(String(x)) ? new KitError('password') : x; }
    const d = readKit(db, name);
    return mode === 'store' ? { dbs: [], stored: [glance(encode(d))] } : { dbs: [d], stored: [] };
  } catch (x) {
    return { error: x instanceof KitError ? x.code : x instanceof RangeError || (x as Error)?.name === 'NotReadableError' ? 'memory' : 'notAccess' };
  }
}
