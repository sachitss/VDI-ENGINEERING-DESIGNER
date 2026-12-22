import { Buffer } from './buffer';
import MDBReader from 'mdb-reader/browser';
import { readKit } from './kit';
import { KitError, type KitErrorCode, type ProductDb } from './types';

export type Reply = { db: ProductDb } | { error: KitErrorCode };
const post = (r: Reply) => (self as unknown as { postMessage(r: Reply): void }).postMessage(r);

self.onmessage = async (e: MessageEvent<File>) => {
  try {
    const bytes = Buffer.from(await e.data.arrayBuffer());
    if (new TextDecoder('latin1').decode(bytes.subarray(4, 19)).replace(/\0.*$/, '').match(/^Standard (ACE|Jet) DB$/) === null) throw new KitError('notAccess');
    let db;
    try { db = new MDBReader(bytes as never); } catch (x) { throw /password/i.test(String(x)) ? new KitError('password') : x; }
    post({ db: readKit(db, e.data.name) });
  } catch (x) {
    post({ error: x instanceof KitError ? x.code : x instanceof RangeError || (x as Error)?.name === 'NotReadableError' ? 'memory' : 'notAccess' });
  }
};
