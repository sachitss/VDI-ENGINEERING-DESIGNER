import { Buffer } from './buffer';
import MDBReader from 'mdb-reader/browser';
import { readKit } from './kit';
import { KitError, type KitErrorCode, type ProductDb } from './types';

export type Reply = { db: ProductDb } | { error: KitErrorCode };

/** Reads a kit database. Runs in the worker, or in the page where workers are blocked. */
export async function readFile(file: File): Promise<Reply> {
  try {
    const bytes = Buffer.from(await file.arrayBuffer());
    if (new TextDecoder('latin1').decode(bytes.subarray(4, 19)).replace(/\0.*$/, '').match(/^Standard (ACE|Jet) DB$/) === null) throw new KitError('notAccess');
    let db;
    try { db = new MDBReader(bytes as never); } catch (x) { throw /password/i.test(String(x)) ? new KitError('password') : x; }
    return { db: readKit(db, file.name) };
  } catch (x) {
    return { error: x instanceof KitError ? x.code : x instanceof RangeError || (x as Error)?.name === 'NotReadableError' ? 'memory' : 'notAccess' };
  }
}
