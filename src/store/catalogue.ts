/** The main catalogue, kept in this browser so that it is there at every start. */
const run = <T>(mode: IDBTransactionMode, f: (s: IDBObjectStore) => IDBRequest<T>): Promise<T> => new Promise((res, rej) => {
  const r = indexedDB.open('ved-catalogue', 1);
  r.onupgradeneeded = () => { r.result.createObjectStore('main'); };
  r.onerror = () => rej(r.error);
  r.onsuccess = () => {
    const tx = r.result.transaction('main', mode);
    const q = f(tx.objectStore('main'));
    tx.oncomplete = () => { r.result.close(); res(q.result); };
    tx.onerror = tx.onabort = () => { r.result.close(); rej(tx.error); };
  };
});

export const mainStore = {
  read: () => run<Blob | undefined>('readonly', (s) => s.get('file')),
  write: (b: Blob) => run('readwrite', (s) => s.put(b, 'file')),
  clear: () => run('readwrite', (s) => s.delete('file')),
};
