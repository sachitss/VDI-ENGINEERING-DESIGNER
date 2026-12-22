import type { ProductDb } from './types';
import { KitError } from './types';
import KitWorker from './worker?worker&inline';
import type { Reply } from './worker';

/** Reads the database file in a worker so that the interface stays usable. */
export function openKit(file: File): Promise<ProductDb> {
  return new Promise((res, rej) => {
    const w = new KitWorker();
    w.onmessage = (e: MessageEvent<Reply>) => { w.terminate(); if ('db' in e.data) res(e.data.db); else rej(new KitError(e.data.error)); };
    w.onerror = (e) => { console.error(e.message); w.terminate(); rej(new KitError('failed')); };
    w.postMessage(file);
  });
}
