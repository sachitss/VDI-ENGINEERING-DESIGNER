import { readFile, type Order, type Reply } from './read';
import type { ProductDb } from './types';
import { KitError } from './types';
import KitWorker from './worker?worker&inline';

/** Null if this page may not start workers, as in the preview of some apps. */
function inWorker(order: Order): Promise<Reply | null> {
  return new Promise((res) => {
    let w: Worker;
    try { w = new KitWorker(); } catch { res(null); return; }
    let ready = false;
    const end = (r: Reply | null) => { w.terminate(); res(r); };
    w.onmessage = (e: MessageEvent<Reply | 'ready'>) => { if (e.data === 'ready') { ready = true; w.postMessage(order); } else end(e.data); };
    w.onerror = (e) => { if (ready) { console.error(e.message || 'worker stopped'); end({ error: 'failed' }); } else end(null); };
  });
}

/** Reads a database or a main catalogue in a worker so that the interface stays usable. Without workers it is read in the page, which stands still meanwhile. */
export async function openKit(order: Order): Promise<ProductDb[]> {
  let r = await inWorker(order);
  if (!r) {
    // Lets the page show its message first.
    await new Promise((res) => setTimeout(res, 100));
    r = await readFile(order);
  }
  if ('error' in r) throw new KitError(r.error);
  return r.dbs;
}
