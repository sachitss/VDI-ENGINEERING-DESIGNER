import type { Project } from '../core/model';

/**
 * Copies of projects in this browser and, if the user chose one, in a folder of the computer. They live
 * in a database of their own, so that older versions of the application can still open the projects.
 */
export type Reason = 'auto' | 'manual' | 'before';
export interface Backup { id: number; project: string; name: string; at: string; reason: Reason; bytes: number }

const KEEP_AUTO = 20;
const KEEP_DAYS = 14;

/** Automatic copies that may go: beyond the newest 20 per project, except the last one of each of the past 14 days. Copies made by hand are never removed. */
export function expired(list: Backup[], now: Date): number[] {
  const out: number[] = [];
  const auto = [...list].filter((b) => b.reason !== 'manual').sort((a, b) => b.at.localeCompare(a.at) || b.id - a.id);
  const count = new Map<string, number>();
  const days = new Set<string>();
  for (const b of auto) {
    const n = (count.get(b.project) ?? 0) + 1;
    count.set(b.project, n);
    const day = `${b.project}|${new Date(b.at).toDateString()}`;
    const last = !days.has(day);
    days.add(day);
    if (n > KEEP_AUTO && !(last && now.getTime() - Date.parse(b.at) < KEEP_DAYS * 86_400_000)) out.push(b.id);
  }
  return out;
}

/** File name in the backup folder. Automatic copies of one day share a file, so the folder does not fill up. */
export function fileName(p: Pick<Project, 'id' | 'name'>, at: Date, reason: Reason): string {
  const two = (n: number) => String(n).padStart(2, '0');
  const day = `${at.getFullYear()}-${two(at.getMonth() + 1)}-${two(at.getDate())}`;
  const time = reason === 'auto' ? '' : `_${two(at.getHours())}${two(at.getMinutes())}${two(at.getSeconds())}`;
  return `${p.name.replace(/[^\p{L}\p{N}_-]+/gu, '_').slice(0, 60)}_${p.id.slice(-5)}_${day}${time}.ved.json`;
}

export interface Archive { format: 'ved-archive'; version: 1; at: string; projects: Project[] }

/** Projects of an archive that are missing here. One that exists with other contents comes in as a copy and replaces nothing. */
export function newFrom(a: unknown, here: Project[], copyName: (name: string) => string, id: () => string): Project[] {
  const list = (a as Archive)?.format === 'ved-archive' && Array.isArray((a as Archive).projects) ? (a as Archive).projects : null;
  if (!list || !list.every((p) => p?.schema === 1 && p.id && p.design?.circuits?.length)) throw new Error('no archive');
  return list.flatMap((p) => {
    const old = here.find((x) => x.id === p.id);
    return !old ? [p] : JSON.stringify(old) === JSON.stringify(p) ? [] : [{ ...p, id: id(), name: copyName(p.name) }];
  });
}

const open = (): Promise<IDBDatabase> => new Promise((res, rej) => {
  const r = indexedDB.open('ved-backup', 1);
  r.onupgradeneeded = () => {
    r.result.createObjectStore('list', { keyPath: 'id', autoIncrement: true });
    r.result.createObjectStore('data');
    r.result.createObjectStore('settings');
  };
  r.onsuccess = () => res(r.result);
  r.onerror = () => rej(r.error);
});

async function run<T>(mode: IDBTransactionMode, f: (tx: IDBTransaction, done: (v: T) => void) => void): Promise<T> {
  const d = await open();
  try {
    return await new Promise<T>((res, rej) => {
      const tx = d.transaction(['list', 'data', 'settings'], mode);
      let out: T;
      tx.oncomplete = () => res(out);
      tx.onerror = tx.onabort = () => rej(tx.error);
      f(tx, (v) => { out = v; });
    });
  } finally { d.close(); }
}

type Dir = FileSystemDirectoryHandle & { queryPermission?(o: { mode: 'readwrite' }): Promise<PermissionState>; requestPermission?(o: { mode: 'readwrite' }): Promise<PermissionState> };
const get = <T>(key: string) => run<T | undefined>('readonly', (tx, done) => { const r = tx.objectStore('settings').get(key); r.onsuccess = () => done(r.result as T | undefined); });
const put = (key: string, v: unknown) => run<void>('readwrite', (tx) => { if (v === null) tx.objectStore('settings').delete(key); else tx.objectStore('settings').put(v, key); });

export type FolderState = { name: string; ready: boolean } | null;
export const folders = {
  possible: 'showDirectoryPicker' in globalThis,
  async state(): Promise<FolderState> {
    const d = await get<Dir>('folder');
    return d ? { name: d.name, ready: (await d.queryPermission?.({ mode: 'readwrite' }) ?? 'granted') === 'granted' } : null;
  },
  /** Needs a click of the user. False if the user cancelled. */
  async choose(): Promise<boolean> {
    try {
      const d = await (globalThis as unknown as { showDirectoryPicker(o: object): Promise<Dir> }).showDirectoryPicker({ id: 'ved-backup', mode: 'readwrite' });
      await put('folder', d);
      return true;
    } catch (e) { if ((e as Error).name === 'AbortError') return false; throw e; }
  },
  /** Browsers ask again after a restart; this needs a click too. */
  async allow(): Promise<void> { const d = await get<Dir>('folder'); await d?.requestPermission?.({ mode: 'readwrite' }); },
  forget: () => put('folder', null),
  /** Null without a folder, otherwise whether the file was written. */
  async write(name: string, text: string): Promise<boolean | null> {
    const d = await get<Dir>('folder');
    if (!d) return null;
    try {
      if ((await d.queryPermission?.({ mode: 'readwrite' }) ?? 'granted') !== 'granted') return false;
      const w = await (await d.getFileHandle(name, { create: true })).createWritable();
      await w.write(text);
      await w.close();
      return true;
    } catch { return false; }
  },
};

export const backups = {
  list: () => run<Backup[]>('readonly', (tx, done) => { const r = tx.objectStore('list').getAll(); r.onsuccess = () => done((r.result as Backup[]).sort((a, b) => b.at.localeCompare(a.at) || b.id - a.id)); }),
  read: (id: number) => run<string | undefined>('readonly', (tx, done) => { const r = tx.objectStore('data').get(id); r.onsuccess = () => done(r.result as string | undefined); }),
  remove: (ids: number[]) => run<void>('readwrite', (tx) => { for (const id of ids) { tx.objectStore('list').delete(id); tx.objectStore('data').delete(id); } }),
  /** Stores a copy unless the newest one of this project is the same. `folder`: null = none chosen. */
  async take(p: Project, reason: Reason, now = new Date()): Promise<{ made: boolean; folder: boolean | null }> {
    const text = JSON.stringify(p);
    const list = await backups.list();
    const newest = list.find((b) => b.project === p.id);
    const made = reason === 'manual' || !newest || newest.bytes !== text.length || (await backups.read(newest.id)) !== text;
    if (made) {
      const row = { project: p.id, name: p.name, at: now.toISOString(), reason, bytes: text.length };
      await run<void>('readwrite', (tx) => { const r = tx.objectStore('list').add(row); r.onsuccess = () => tx.objectStore('data').put(text, r.result); });
      await backups.remove(expired(await backups.list(), now));
    }
    return { made, folder: made ? await folders.write(fileName(p, now, reason), text) : null };
  },
};
