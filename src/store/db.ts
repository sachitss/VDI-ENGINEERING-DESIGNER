import type { Project } from '../core/model';

/** Local persistence. Projects stay in this browser; nothing is uploaded. */
const open = (): Promise<IDBDatabase> => new Promise((res, rej) => {
  const r = indexedDB.open('vdi-engineering-designer', 1);
  r.onupgradeneeded = () => { r.result.createObjectStore('projects', { keyPath: 'id' }); };
  r.onsuccess = () => res(r.result);
  r.onerror = () => rej(r.error);
});

async function run<T>(mode: IDBTransactionMode, f: (s: IDBObjectStore) => IDBRequest<T>): Promise<T> {
  const db = await open();
  try {
    return await new Promise<T>((res, rej) => {
      const tx = db.transaction('projects', mode);
      const r = f(tx.objectStore('projects'));
      tx.oncomplete = () => res(r.result);
      tx.onerror = tx.onabort = () => rej(tx.error);
    });
  } finally { db.close(); }
}

export const db = {
  projects: () => run<Project[]>('readonly', (s) => s.getAll()),
  removeProject: (id: string) => run('readwrite', (s) => s.delete(id)),
  saveProject: (p: Project) => run('readwrite', (s) => s.put(p)),
};
