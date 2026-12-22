import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { solve } from '../core/engine';
import { removeItem } from '../core/edit';
import type { Design, Kind, Project } from '../core/model';
import { layoutSchematic } from '../core/schematic';
import { newProject } from '../core/template';
import type { Lang } from '../i18n';
import { schematicDxf } from '../io/dxf';
import { exportIfc } from '../io/ifc';
import { csv, reportHtml, tables } from '../io/report';
import { schematicSvg } from '../io/schematicSvg';
import { db } from '../store/db';
import { openKit } from '../products/open';
import { KitError, type KitErrorCode, type ProductDb } from '../products/types';
import { BottomPanel } from './BottomPanel';
import { Ctx } from './context';
import { LeftPanel } from './LeftPanel';
import { Properties } from './Properties';
import { SchematicView } from './Schematic';
import { View3D, type Preset } from './View3D';

type View = 'schematic' | Preset;

export function App() {
  const [lang, setLang] = useState<Lang>(() => (navigator.language.startsWith('de') ? 'de' : 'en'));
  const [project, setProjectState] = useState<Project>(() => newProject(lang === 'de' ? 'Heizzentrale' : 'Plant room', lang));
  const [undo, setUndo] = useState<Design[]>([]);
  const [redo, setRedo] = useState<Design[]>([]);
  const [selected, select] = useState<string | null>(null);
  const [armed, arm] = useState<Kind | null>(null);
  const [view, setView] = useState<View>('schematic');
  const [products, setProducts] = useState<ProductDb | null>(null);
  const [toast, setToast] = useState<{ text: string; bad: boolean } | null>(null);
  const [stored, setStored] = useState<'yes' | 'no' | 'pending'>('pending');
  const file = useRef<HTMLInputElement>(null);
  const projectFile = useRef<HTMLInputElement>(null);
  const t = useCallback((de: string, en: string) => (lang === 'de' ? de : en), [lang]);
  const sol = useMemo(() => solve(project.design), [project.design]);

  useEffect(() => { document.documentElement.lang = lang; }, [lang]);
  useEffect(() => {
    (async () => {
      try {
        const ps = await db.projects();
        const last = localStorage.getItem('ved-project');
        const p = ps.find((x) => x.id === last) ?? ps[0];
        if (p?.schema === 1) setProjectState(p);
        setStored('yes');
      } catch { setStored('no'); }
    })();
  }, []);
  useEffect(() => {
    if (stored !== 'yes') return;
    const h = setTimeout(() => { db.saveProject(project).then(() => localStorage.setItem('ved-project', project.id)).catch(() => setStored('no')); }, 400);
    return () => clearTimeout(h);
  }, [project, stored]);

  const change = useCallback((d: Design | null) => {
    if (!d) return;
    setUndo((u) => [...u.slice(-99), project.design]);
    setRedo([]);
    setProjectState({ ...project, design: d });
  }, [project]);
  const step = useCallback((from: Design[], setFrom: typeof setUndo, setTo: typeof setUndo) => {
    const d = from[from.length - 1];
    if (!d) return;
    setFrom(from.slice(0, -1));
    setTo((x) => [...x, project.design]);
    setProjectState({ ...project, design: d });
  }, [project]);
  const load = (p: Project) => { setProjectState(p); setUndo([]); setRedo([]); select(null); };

  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      if (e.key === 'Escape') { arm(null); }
      if ((e.target as HTMLElement).closest('input,select,textarea')) return;
      const mod = e.ctrlKey || e.metaKey;
      if (mod && e.key.toLowerCase() === 'z') { e.preventDefault(); if (e.shiftKey) step(redo, setRedo, setUndo); else step(undo, setUndo, setRedo); }
      if (mod && e.key.toLowerCase() === 'y') { e.preventDefault(); step(redo, setRedo, setUndo); }
      if (e.key === 'Delete' && selected) { const d = removeItem(project.design, sol.net, selected); if (d) { change(d); select(null); } }
    };
    addEventListener('keydown', key);
    return () => removeEventListener('keydown', key);
  }, [undo, redo, selected, sol, project, change, step]);

  const openDatabase = async (f: File) => {
    const why: Record<KitErrorCode, [string, string]> = {
      notAccess: ['Diese Datei ist keine lesbare Access-Datenbank.', 'This file is not a readable Access database.'],
      password: ['Die Datenbank ist mit einem Kennwort geschützt.', 'The database is protected by a password.'],
      frontend: ['Das ist das Frontend des VDI DMS Kit. Bitte VDI_Backend.accdb oder eine Projektdatenbank öffnen.', 'This is the VDI DMS Kit front end. Open VDI_Backend.accdb or a project database instead.'],
      notKit: ['Diese Access-Datenbank enthält nicht die Tabellen des VDI DMS Kit.', 'This Access database does not contain the VDI DMS Kit tables.'],
      empty: ['Die Datenbank enthält keine Produktvarianten.', 'The database contains no product variants.'],
      failed: ['Die Datenbank konnte nicht gelesen werden.', 'The database could not be read.'],
      memory: ['Die Datenbank ist zu groß für diesen Browser. Im Kit eine kleinere Projektdatenbank anlegen.', 'The database is too large for this browser. Create a smaller project database in the kit.'],
    };
    setToast({ text: t(`${f.name} wird gelesen …`, `Reading ${f.name} …`), bad: false });
    try {
      const d = await openKit(f);
      setProducts(d);
      setToast({ text: `${d.file}: ${d.products.length.toLocaleString(lang)} ${t('Produktvarianten', 'product variants')}`, bad: false });
    } catch (e) { setToast({ text: t(...why[e instanceof KitError ? e.code : 'notAccess']), bad: true }); }
  };

  const download = (name: string, content: string, type: string) => {
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([content], { type }));
    a.download = `${project.name.replace(/[^\p{L}\p{N}_-]+/gu, '_')}${name}`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 10_000);
  };
  const exporters: [string, string, () => void][] = [
    [t('Bericht (HTML, druckbar als PDF)', 'Report (HTML, printable as PDF)'), 'report', () => download('_report.html', reportHtml(sol, project, lang, schematicSvg(sol, layoutSchematic(sol), lang)), 'text/html')],
    ['IFC4', 'ifc', () => download('.ifc', exportIfc(sol, project, lang), 'application/x-step')],
    [t('Schema DXF', 'Schematic DXF'), 'dxf', () => download('.dxf', schematicDxf(sol, layoutSchematic(sol), lang), 'image/vnd.dxf')],
    [t('Schema SVG', 'Schematic SVG'), 'svg', () => download('.svg', schematicSvg(sol, layoutSchematic(sol), lang), 'image/svg+xml')],
    [t('Stückliste CSV', 'Bill of materials CSV'), 'bom', () => download('_bom.csv', csv(tables(sol, lang).bom, lang), 'text/csv')],
    [t('Teilstrecken CSV', 'Sections CSV'), 'sections', () => download('_sections.csv', csv(tables(sol, lang).sections, lang), 'text/csv')],
    [t('Projektdatei', 'Project file'), 'project', () => download('.ved.json', JSON.stringify(project, null, 1), 'application/json')],
  ];
  const openProject = async (f: File) => {
    try {
      const p = JSON.parse(await f.text()) as Project;
      if (p.schema !== 1 || !p.design?.circuits?.length || !p.design.plant || !p.design.room) throw new Error();
      solve(p.design);
      load(p);
    } catch { setToast({ text: t('Diese Datei ist kein lesbares Projekt.', 'This file is not a readable project.'), bad: true }); }
  };

  return (
    <Ctx.Provider value={{ lang, t, project, sol, selected, select, change, setProject: setProjectState, armed, arm: (k) => { arm(k); if (k) setView('schematic'); }, products }}>
      <div className="app" onDragOver={(e) => { if (e.dataTransfer.types.includes('Files')) e.preventDefault(); }} onDrop={(e) => { if (e.dataTransfer.files.length) { e.preventDefault(); void openDatabase(e.dataTransfer.files[0]!); } }}>
        <header className="top">
          <strong className="brand">VDI Engineering Designer</strong>
          <input className="pname" aria-label={t('Projektname', 'Project name')} value={project.name} onChange={(e) => setProjectState({ ...project, name: e.target.value })} />
          <button onClick={() => load(newProject(t('Neues Projekt', 'New project'), lang))}>{t('Neu', 'New')}</button>
          <button onClick={() => projectFile.current!.click()}>{t('Öffnen', 'Open')}</button>
          <button disabled={!undo.length} onClick={() => step(undo, setUndo, setRedo)}>{t('Rückgängig', 'Undo')}</button>
          <button disabled={!redo.length} onClick={() => step(redo, setRedo, setUndo)}>{t('Wiederholen', 'Redo')}</button>
          <span className="spacer" />
          {stored === 'no' && <span className="muted">{t('Wird hier nicht gespeichert; Projektdatei exportieren', 'Not saved here; export the project file')}</span>}
          <details className="menu"><summary>{t('Exportieren', 'Export')}</summary><div>{exporters.map(([l, k, f]) => <button key={k} onClick={(e) => { f(); (e.currentTarget.closest('details') as HTMLDetailsElement).open = false; }}>{l}</button>)}</div></details>
          <button onClick={() => setLang(lang === 'de' ? 'en' : 'de')} aria-label={t('Switch to English', 'Auf Deutsch umschalten')}>{lang === 'de' ? 'EN' : 'DE'}</button>
        </header>
        <LeftPanel onOpen={() => file.current!.click()} />
        <main>
          <nav className="tabs" role="tablist">
            {([['schematic', t('Schema', 'Schematic')], ['persp', '3D'], ['iso', t('Isometrie', 'Isometric')], ['plan', t('Aufstellplan', 'Plan')], ['section', t('Schnitt', 'Section')]] as [View, string][]).map(([k, l]) => <button key={k} role="tab" aria-selected={view === k} onClick={() => setView(k)}>{l}</button>)}
          </nav>
          {view === 'schematic' ? <SchematicView key={project.id} /> : <View3D preset={view} />}
        </main>
        <Properties />
        <BottomPanel />
        {toast && <div className={`toast${toast.bad ? ' bad' : ''}`} role="status"><pre>{toast.text}</pre><button onClick={() => setToast(null)}>OK</button></div>}
        <input ref={file} type="file" hidden accept=".accdb,.mdb" onChange={(e) => { const f = e.target.files?.[0]; if (f) void openDatabase(f); e.target.value = ''; }} />
        <input ref={projectFile} type="file" hidden accept=".json" onChange={(e) => { const f = e.target.files?.[0]; if (f) void openProject(f); e.target.value = ''; }} />
      </div>
    </Ctx.Provider>
  );
}
