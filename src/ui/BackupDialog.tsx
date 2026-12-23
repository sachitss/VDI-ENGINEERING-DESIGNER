import { useCallback, useEffect, useRef, useState } from 'react';
import type { Project } from '../core/model';
import { uid } from '../core/template';
import { backups, folders, newFrom, type Archive, type Backup, type FolderState } from '../store/backup';
import { db } from '../store/db';
import { useApp } from './context';
import { Pick } from './fields';

export const INTERVALS = [0, 5, 10, 15, 30, 60];

/** Backup copies, saved projects and the backup folder. */
export function BackupDialog({ stored, every, setEvery, backUp, load, download, onClose }: {
  stored: boolean; every: number; setEvery: (min: number) => void;
  /** Copies the open project now. */
  backUp: (reason: 'manual' | 'before') => Promise<void>;
  load: (p: Project) => void; download: (name: string, content: string) => void; onClose: () => void;
}) {
  const { project, lang, t } = useApp();
  const [list, setList] = useState<Backup[]>([]);
  const [projects, setProjects] = useState<Project[]>([]);
  const [folder, setFolder] = useState<FolderState>(null);
  const [all, setAll] = useState(false);
  const [sure, setSure] = useState<string | null>(null);
  const [note, setNote] = useState<{ text: string; bad?: boolean } | null>(null);
  const input = useRef<HTMLInputElement>(null);
  const refresh = useCallback(async () => {
    if (!stored) return;
    setList(await backups.list());
    setProjects((await db.projects()).sort((a, b) => a.name.localeCompare(b.name)));
    setFolder(await folders.state());
  }, [stored]);
  useEffect(() => { void refresh().catch(() => undefined); }, [refresh]);
  useEffect(() => { const h = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose(); }; addEventListener('keydown', h); return () => removeEventListener('keydown', h); }, [onClose]);
  /** Runs an action, then shows the new state or the error. */
  const act = (f: () => Promise<unknown>) => () => {
    setSure(null);
    setNote(null);
    f().then(refresh).catch(() => setNote({ text: t('Das hat nicht geklappt. Der Speicher ist voll oder gesperrt.', 'This did not work. The storage is full or blocked.'), bad: true }));
  };
  const when = (at: string) => new Date(at).toLocaleString(lang === 'de' ? 'de-DE' : 'en-GB', { dateStyle: 'short', timeStyle: 'medium' });
  const size = (n: number) => (n > 1e6 ? `${(n / 1e6).toLocaleString(lang, { maximumFractionDigits: 1 })} MB` : `${Math.max(1, Math.round(n / 1000))} kB`);
  const why = { auto: t('automatisch', 'automatic'), manual: t('von Hand', 'by hand'), before: t('vor dem Wechsel', 'before a switch') };
  const clean = (s: string) => s.replace(/[^\p{L}\p{N}_-]+/gu, '_');
  const open = (p: Project) => act(async () => { await backUp('before'); load(p); onClose(); });
  const restore = (b: Backup) => act(async () => {
    const p = JSON.parse((await backups.read(b.id)) ?? 'null') as Project | null;
    if (!p) throw new Error('missing');
    await backUp('before');
    // The state that is replaced may belong to a project that is not open.
    const other = b.project !== project.id && projects.find((x) => x.id === b.project);
    if (other) await backups.take(other, 'before');
    load(p);
    onClose();
  });
  const remove = (p: Project) => act(async () => { await backups.take(p, 'before'); await db.removeProject(p.id); });
  const archive = act(async () => {
    const a: Archive = { format: 'ved-archive', version: 1, at: new Date().toISOString(), projects: [...(await db.projects()).filter((p) => p.id !== project.id), project] };
    download(`VDI-Engineering-Designer_${a.at.slice(0, 10)}.ved-archive.json`, JSON.stringify(a));
  });
  const read = (f: File) => act(async () => {
    let added: Project[];
    try { added = newFrom(JSON.parse(await f.text()), await db.projects(), (n) => `${n} (${t('Archiv', 'archive')})`, () => uid('p')); }
    catch { setNote({ text: t('Diese Datei ist kein lesbares Archiv.', 'This file is not a readable archive.'), bad: true }); return; }
    for (const p of added) await db.saveProject(p);
    setNote({ text: added.length ? t(`${added.length} ${added.length === 1 ? 'Projekt' : 'Projekte'} übernommen. Vorhandene wurden nicht überschrieben.`, `${added.length} ${added.length === 1 ? 'project' : 'projects'} added. Existing ones were not overwritten.`) : t('Alle Projekte des Archivs sind schon vorhanden.', 'All projects of the archive are already here.') });
  })();
  const shown = list.filter((b) => all || b.project === project.id);
  const twice = (key: string, label: string, run: () => void) => <button className="danger" onClick={sure === key ? run : () => setSure(key)}>{sure === key ? t('Wirklich löschen?', 'Really delete?') : label}</button>;

  return (
    <div className="modal" onMouseDown={(e) => { if (e.target === e.currentTarget) onClose(); }}>
      <div className="dialog backup" role="dialog" aria-modal aria-label={t('Sicherung', 'Backup')}>
        <header><h2>{t('Sicherung', 'Backup')}</h2><button autoFocus onClick={onClose}>{t('Schließen', 'Close')}</button></header>
        <div className="scroll">
          {!stored ? <section>
            <div className="note warning"><b>{t('Automatisches Speichern ist hier nicht möglich', 'Auto save is not possible here')}</b>{t('Diese Vorschau oder dieser Browser sperrt den Speicher. Die Datei in Edge oder Chrome öffnen, oder das Projekt als Datei sichern.', 'This preview or browser blocks the storage. Open the file in Edge or Chrome, or save the project as a file.')}</div>
            <button className="primary" onClick={() => download(`${clean(project.name)}.ved.json`, JSON.stringify(project, null, 1))}>{t('Projekt als Datei sichern', 'Save project as a file')}</button>
          </section> : <>
            <section>
              <p className="muted">{t('Jede Änderung wird sofort in diesem Browser gespeichert. Zusätzlich entstehen Sicherungen, zu denen Sie zurückkehren können.', 'Every change is saved in this browser at once. Backups are made in addition, and you can return to them.')}</p>
              <div className="grid2">
                <Pick label={t('Automatische Sicherung, wenn sich etwas geändert hat', 'Automatic backup when something has changed')} value={String(every)} options={INTERVALS.map((m) => [String(m), m ? t(`alle ${m} Minuten`, `every ${m} minutes`) : t('aus', 'off')] as const)} onChange={(v) => setEvery(Number(v))} />
                <div className="field"><label>{t('Sicherungsordner auf diesem Rechner', 'Backup folder on this computer')}</label>
                  <div className="addrow">{folder && <b className="fname">{folder.name}</b>}
                    {folder && !folder.ready && <button className="primary" onClick={act(folders.allow)}>{t('Zugriff wieder erlauben', 'Allow access again')}</button>}
                    {folders.possible ? <button onClick={act(folders.choose)}>{folder ? t('Ändern', 'Change') : t('Ordner wählen', 'Choose folder')}</button> : <span className="muted">{t('nur in Edge und Chrome', 'only in Edge and Chrome')}</span>}
                    {folder && <button onClick={act(folders.forget)}>{t('Nicht mehr verwenden', 'Stop using')}</button>}</div></div>
              </div>
              {!folder && folders.possible && <p className="muted">{t('Ohne Ordner liegen die Sicherungen nur in diesem Browser und verschwinden, wenn dessen Websitedaten gelöscht werden.', 'Without a folder the backups exist only in this browser and disappear when its site data are cleared.')}</p>}
              <div className="addrow">
                <button className="primary" onClick={act(() => backUp('manual'))}>{t('Jetzt sichern', 'Back up now')}</button>
                <button onClick={archive}>{t('Alle Projekte in eine Datei', 'All projects to one file')}</button>
                <button onClick={() => input.current!.click()}>{t('Archiv einlesen', 'Read archive')}</button>
                <input ref={input} type="file" hidden accept=".json" data-archive onChange={(e) => { const f = e.target.files?.[0]; if (f) read(f); e.target.value = ''; }} />
              </div>
              {note && <div className={`note${note.bad ? ' error' : ''}`} role="status">{note.text}</div>}
            </section>
            <section>
              <h3>{t('Sicherungen', 'Backups')}</h3>
              <label className="check"><input type="checkbox" checked={all} onChange={(e) => setAll(e.target.checked)} /> {t('Auch von anderen und gelöschten Projekten', 'Also of other and deleted projects')}</label>
              {shown.length ? <table className="blist"><tbody>{shown.map((b) => <tr key={b.id}><td>{when(b.at)}</td>{all && <td>{b.name}</td>}<td>{why[b.reason]}</td><td className="n">{size(b.bytes)}</td>
                <td><div className="addrow"><button onClick={restore(b)}>{t('Wiederherstellen', 'Restore')}</button><button onClick={act(async () => download(`${clean(b.name)}_${b.at.slice(0, 16).replace(/[:T]/g, '-')}.ved.json`, (await backups.read(b.id))!))}>{t('Als Datei', 'As file')}</button>{twice(`b${b.id}`, t('Löschen', 'Delete'), act(() => backups.remove([b.id])))}</div></td></tr>)}</tbody></table>
                : <p className="empty">{t('Noch keine Sicherung.', 'No backup yet.')}</p>}
              <p className="muted">{t('Es bleiben die letzten 20 automatischen Sicherungen je Projekt und die letzte jedes Tages für 14 Tage. Sicherungen von Hand bleiben, bis Sie sie löschen. Vor dem Wiederherstellen wird der jetzige Stand gesichert.', 'The last 20 automatic backups of each project are kept, and the last one of each day for 14 days. Backups made by hand stay until you delete them. The current state is backed up before restoring.')}</p>
            </section>
            <section>
              <h3>{t('Projekte in diesem Browser', 'Projects in this browser')}</h3>
              <table className="blist"><tbody>{projects.map((p) => <tr key={p.id}><td><b>{p.name}</b></td><td>{p.revisions.length} {t('Revisionen', 'revisions')}</td>
                <td>{p.id === project.id ? <span className="muted">{t('geöffnet', 'open')}</span> : <div className="addrow"><button onClick={open(p)}>{t('Öffnen', 'Open')}</button>{twice(p.id, t('Löschen', 'Delete'), remove(p))}</div>}</td></tr>)}</tbody></table>
              <p className="muted">{t('Beim Löschen eines Projekts bleibt eine Sicherung.', 'Deleting a project keeps one backup.')}</p>
            </section>
          </>}
        </div>
      </div>
    </div>
  );
}
