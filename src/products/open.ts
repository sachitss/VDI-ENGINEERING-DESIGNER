import { readFile, type Reply } from './read';
import type { ProductDb } from './types';
import { KitError } from './types';
import KitWorker from './worker?worker&inline';

/** Null if this page may not start workers, as in the preview of some apps. */
function inWorker(file: File): Promise<Reply | null> {
  return new Promise((res) => {
    let w: Worker;
    try { w = new KitWorker(); } catch { res(null); return; }
    let ready = false;
    const end = (r: Reply | null) => { w.terminate(); res(r); };
    w.onmessage = (e: MessageEvent<Reply | 'ready'>) => { if (e.data === 'ready') { ready = true; w.postMessage(file); } else end(e.data); };
    w.onerror = (e) => { if (ready) { console.error(e.message || 'worker stopped'); end({ error: 'failed' }); } else end(null); };
  });
}

/** Reads the database file in a worker so that the interface stays usable. Without workers it is read in the page, which stands still meanwhile. */
export async function openKit(file: File): Promise<ProductDb> {
  let r = await inWorker(file);
  if (!r) {
    // Lets the page show its message first.
    await new Promise((res) => setTimeout(res, 100));
    r = await readFile(file);
  }
  if ('error' in r) throw new KitError(r.error);
  return r.db;
}
