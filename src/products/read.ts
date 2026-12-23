import { Buffer } from './buffer';
import MDBReader from 'mdb-reader/browser';
import { decode, encode, isCatalogue, split } from './catalogue';
import { readKit } from './kit';
import { KitError, type KitErrorCode, type ProductDb } from './types';

/** `join`: the database is to become part of a main catalogue, so it is compressed right away. */
export interface Order { file: Blob; name: string; join: boolean }
export type Reply = { dbs: ProductDb[] } | { error: KitErrorCode };

/** Reads a kit database or a main catalogue. Runs in the worker, or in the page where workers are blocked. */
export async function readFile({ file, name, join }: Order): Promise<Reply> {
  try {
    const raw = new Uint8Array(await file.arrayBuffer());
    if (isCatalogue(raw)) {
      let dbs: ProductDb[];
      try { dbs = split(raw).map(decode); } catch (x) { console.error(x); throw new KitError('damaged'); }
      if (!dbs.length) throw new KitError('empty');
      return { dbs };
    }
    const bytes = Buffer.from(raw.buffer);
    if (new TextDecoder('latin1').decode(bytes.subarray(4, 19)).replace(/\0.*$/, '').match(/^Standard (ACE|Jet) DB$/) === null) throw new KitError('notAccess');
    let db;
    try { db = new MDBReader(bytes as never); } catch (x) { throw /password/i.test(String(x)) ? new KitError('password') : x; }
    const d = readKit(db, name);
    return { dbs: [join ? decode(encode(d)) : d] };
  } catch (x) {
    return { error: x instanceof KitError ? x.code : x instanceof RangeError || (x as Error)?.name === 'NotReadableError' ? 'memory' : 'notAccess' };
  }
}
