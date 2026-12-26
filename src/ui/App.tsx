import { ALL, choose, optionsFor, type Choice } from '../products/choice';
import { ChoiceFields } from './ChoiceFields';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { APP_NAME, VERSION } from '../brand';
import { solve } from '../core/engine';
import { buildNetwork } from '../core/network';
import { align, arranged, automatic, axisBoxes, canTilt, isMovable, tilt, clickSelects, toggle, commonParent, distribute, freeName, dissolve, makeGroup, moveBy, removeAll, turn, unitsOf, withBundles, withoutLost, type Axis, type Box, type Side } from '../core/arrange';
import { changeKind, INSERTABLE, kindLocked, removeItem, setOverride } from '../core/edit';
import { objectOf } from '../core/objects';
import { addDimension, removeDimensions } from '../core/measure';
import { clashRules, fullName } from '../core/model';
import type { Design, Drawing as CadDrawing, Kind, ProductSnapshot, Project } from '../core/model';
import { withoutUnused } from '../core/drawing';
import { DrawingsDialog } from './DrawingsDialog';
import { PrintDialog, type Printable } from './PrintDialog';
import { DeckDialog } from './DeckDialog';
import { FilmDialog } from './FilmDialog';
import type { Film } from './film';
import { bySize, sheetsHtml } from '../io/sheet';
import { SheetsDialog } from './SheetsDialog';
import { layoutSchematic } from '../core/schematic';
import { newProject } from '../core/template';
import { emptyHouse, frameOf, removeHouse } from '../core/building';
import { onRoofId, ROOF_TYPES, setRoof, topStorey } from '../core/roof';
import { ROOF_TYPE } from '../i18n';
import { SolarFields } from './RoofPanel';
import { completeDesign } from '../core/controls';
import { KIND, nameOf, type Lang } from '../i18n';
import { planDxf, schematicDxf } from '../io/dxf';
import { dwgOf } from '../io/import/open';
import { dxf3d, meshes, obj, stl } from '../io/mesh';
import { planSvg } from '../io/plan';
import { exportIfc } from '../io/ifc';
import { csv, reportHtml, tables } from '../io/report';
import { schematicSvg } from '../io/schematicSvg';
import { db } from '../store/db';
import { backups, folders } from '../store/backup';
import { AreasDialog } from './AreasDialog';
import { CurvesDialog, curveTabFor, type CurveTab, type CurveView } from './CurvesDialog';
import { isRoomAc } from '../core/roomAc';
import { showFire } from '../core/fireSafety';
import { serviceRules } from '../core/services';
import { leftText, OfficeDialog, RUN_START, RunFields } from './Services';
import { PurgeDialog } from './PurgeDialog';
import { BackupDialog, INTERVALS } from './BackupDialog';
import { groupOf, GROUPS, PARTS, PRODUCT_GROUPS } from '../products/registry';
import { openKit } from '../products/open';
import { distinct, FILE_END, pieces, withDbs, type Stored } from '../products/catalogue';
import { useCatalogue } from './useCatalogue';
import { mainStore } from '../store/catalogue';
import { CatalogueDialog } from './CatalogueDialog';
import { ContextMenu, type MenuItem } from './ContextMenu';
import { KitError, type KitErrorCode, type ProductDb } from '../products/types';
import { BottomPanel, type BottomTab } from './BottomPanel';
import { ClashFields, DimFields, GridFields } from './Measure';
import { switchSpaces, type SpaceKind } from '../core/space';
import { Ctx, DIM, VIS, type DimOptions, type Camera, type Placing, type Vis, type Form, type DrawTool, type Drawing, type PlanShow, type Snap, type Tool, type Trace, type ZoomStep } from './context';
import { FloorPlan } from './FloorPlan';
import { freeRoom, HeaterFields, ITEM_NAME, OpeningFields, RoomFields, USE } from './House';
import { Dialog } from './Dialog';
import { chapterOf, HelpDialog } from './HelpDialog';
import { InsertDialog } from './InsertDialog';
import { equip, FIXTURES } from '../core/fixtures';
import type { FixtureKind } from '../core/model';
import { FixturePick, GarageNew } from './Electric';
import { GARAGES, garageDesign } from '../core/garage';
import { LOOP_ID, newLoop, setLoop, tanksOf } from '../core/solarLoop';
import { STAIR, STAIR_TYPES } from '../core/stairs';
import { SHORT } from './Stairs';
import { connect, removeLinks } from '../core/links';
import { similar, traitsOf, whole } from '../core/similar';
import { LeftPanel, type LeftTab } from './LeftPanel';
import { ProductView } from './ProductView';
import { Powered, LOGOS } from './Powered';
import { Properties } from './Properties';
import { Ribbon, type Command, type RibbonTab } from './Ribbon';
import { SchematicView } from './Schematic';
import { View3D } from './View3D';
import { styles } from './ViewStyle';

type View = 'schematic' | 'floor' | Camera;
type Theme = 'light' | 'dark' | 'system';
/** Tools that work in the roof plan. */
const ON_ROOF: (DrawTool | null)[] = ['pv', 'thermal', 'roofWindow', 'chimney', 'vent'];
/** Narrowest and widest properties panel, px. */
const WIDE = [280, 640] as const;
/** Answered and opened by the Windows program, see desktop/main.cjs. */
const chm = (lang: string) => `designer://app/help.${lang}.chm`;
const THEMES: Theme[] = ['light', 'dark', 'system'];

export function App() {
  const [lang, setLang] = useState<Lang>(() => (navigator.language.startsWith('de') ? 'de' : 'en'));
  const [project, setProjectState] = useState<Project>(() => newProject(lang === 'de' ? 'Heizzentrale' : 'Plant room', lang));
  const [undo, setUndo] = useState<Design[]>([]);
  const [redo, setRedo] = useState<Design[]>([]);
  const [picks, pick] = useState<string[]>([]);
  const select = useCallback((id: string | null) => pick(id ? [id] : []), []);
  const [armed, setArmed] = useState<Kind | null>(null);
  const [placing, setPlacing] = useState<Placing | null>(null);
  const arm = useCallback((k: Kind | null) => { setArmed(k); setPlacing(null); }, []);
  /** Part shown in the insert dialog; `wanted` waits for a database. */
  const [insert, setInsert] = useState<number | null>(null);
  const wanted = useRef<number | null>(null);
  /** Objects that the insert dialog gives another product. */
  const [targets, setTargets] = useState<string[]>([]);
  const [menu, setMenu] = useState<{ x: number; y: number } | null>(null);
  const [zoomStep, setZoomStep] = useState<ZoomStep>({ n: 0, k: 1 });
  const [theme, setTheme] = useState<Theme>(() => { try { return THEMES.find((x) => x === localStorage.getItem('ved-theme')) ?? 'system'; } catch { return 'system'; } });
  const [view, setView] = useState<View>('schematic');
  /** The main database, and a database that was opened on its own and is used instead. */
  const inUse = [...new Set([...Object.values(project.design.overrides).map((o) => o.product?.part), ...(project.design.free ?? []).map((x) => x.product.part), ...(project.design.building?.roof?.solar ?? []).map((x) => x.product?.part)])].filter((x) => x !== undefined).sort((a, b) => a - b).join();
  const { dbs, setDbs: setDbsState, held, active, main, unpacking } = useCatalogue(project.groups, inUse, lang === 'de' ? 'Hauptdatenbank' : 'Main database', (e) => { wanted.current = null; setToast({ text: t(...why[e instanceof KitError ? e.code : 'failed']), bad: true }); });
  const dbsNow = useRef(dbs);
  const writing = useRef(false);
  const [single, setSingle] = useState<ProductDb | null>(null);
  const products = single ?? main;
  const [catalogue, setCatalogue] = useState(false);
  const [reading, setReading] = useState('');
  const readingNow = useRef(false);
  const [kept, setKept] = useState(true);
  const [choice, setChoice] = useState<Choice>(ALL);
  const choices = useMemo(() => optionsFor(products?.products ?? [], choice), [products, choice]);
  const pickChoice = useCallback((c: Partial<Choice>) => setChoice((old) => choose(products?.products ?? [], old, c)), [products]);
  const [toast, setToast] = useState<{ text: string; bad: boolean } | null>(null);
  const [stored, setStored] = useState<'yes' | 'no' | 'pending'>('pending');
  const [savedAt, setSavedAt] = useState<Date | null>(null);
  const [saving, setSaving] = useState(false);
  const [cleaning, setCleaning] = useState(false);
  const [office, setOffice] = useState(false);
  const [areaEntry, setAreaEntry] = useState(false);
  const [curveView, setCurveView] = useState<CurveView | null>(null);
  /** Drawing sheets and 3D PDF; the print window with what it starts with. */
  const [sheets, setSheets] = useState(false);
  const [printing, setPrinting] = useState<{ first?: string; extra?: Printable[] } | null>(null);
  const [filming, setFilming] = useState<'picture' | 'film' | null>(null);
  const [showing, setShowing] = useState(false);
  /** Last film of this session, for the presentation. */
  const [film, setFilm] = useState<Film | null>(null);
  const closeFilm = useCallback(() => setFilming(null), []);
  const closeDeck = useCallback(() => setShowing(false), []);
  const closeSheets = useCallback(() => setSheets(false), []);
  const closePrint = useCallback(() => setPrinting(null), []);
  const closeCurves = useCallback(() => setCurveView(null), []);
  const enterAreas = useCallback(() => setAreaEntry(true), []);
  const closeAreas = useCallback(() => setAreaEntry(false), []);
  const [folderOk, setFolderOk] = useState(true);
  const [every, setEveryState] = useState(() => { try { const v = localStorage.getItem('ved-backup-min'); return v !== null && INTERVALS.includes(Number(v)) ? Number(v) : 10; } catch { return 10; } });
  const setEvery = (m: number) => { setEveryState(m); try { localStorage.setItem('ved-backup-min', String(m)); } catch { /* storage is blocked */ } };
  const current = useRef(project);
  current.current = project;
  /** Last state that was backed up, and when. */
  const lastBackup = useRef({ project, at: Date.now() });
  const [vis, setVisState] = useState<Vis>(VIS);
  const setVis = useCallback((p: Partial<Vis>) => setVisState((v) => ({ ...v, ...p })), []);
  const [fit, setFit] = useState(0);
  const [focus, setFocus] = useState(0);
  /** Place to look at when the view goes to a clash; long runs would fill the view otherwise. */
  const focusAt = useRef<readonly number[] | null>(null);
  const [shown, show] = useState<ProductSnapshot | null>(null);
  const [leftTab, setLeftTab] = useState<LeftTab>('system');
  const [wide, setWide] = useState(() => { try { return Number(localStorage.getItem('ved-right')) || 360; } catch { return 360; } });
  const widen = (w: number) => { const v = Math.round(Math.max(WIDE[0], Math.min(WIDE[1], w))); setWide(v); try { localStorage.setItem('ved-right', String(v)); } catch { /* storage is blocked */ } };
  const [panels, setPanels] = useState(() => { const all = { left: true, right: true, bottom: true }; try { return { ...all, ...JSON.parse(localStorage.getItem('ved-panels') ?? '{}') as Partial<typeof all> }; } catch { return all; } });
  useEffect(() => { try { localStorage.setItem('ved-panels', JSON.stringify(panels)); } catch { /* storage is blocked */ } }, [panels]);
  const fold = (k: keyof typeof panels) => setPanels((p) => ({ ...p, [k]: !p[k] }));
  const [bottomTab, setBottomTab] = useState<BottomTab>('issues');
  const [dim, setDimState] = useState<DimOptions>(() => { try { return { ...DIM, ...JSON.parse(localStorage.getItem('ved-dims') ?? '{}') as Partial<DimOptions> }; } catch { return DIM; } });
  const setDim = useCallback((p: Partial<DimOptions>) => setDimState((o) => ({ ...o, ...p })), []);
  useEffect(() => { try { localStorage.setItem('ved-dims', JSON.stringify(dim)); } catch { /* storage is blocked */ } }, [dim]);
  const [folded, setFolded] = useState(false);
  const [help, setHelp] = useState<'keys' | 'about' | 'manual' | null>(null);
  const [chapter, setChapter] = useState('start');
  const openManual = (id: string) => { setChapter(id); setHelp('manual'); };
  /** The Windows program carries the help file with pictures; the single HTML file does not. */
  const [hasChm, setHasChm] = useState(false);
  useEffect(() => { if (location.protocol === 'designer:') void fetch(chm(lang)).then((r) => setHasChm(r.ok)).catch(() => undefined); }, [lang]);
  const file = useRef<HTMLInputElement>(null);
  const projectFile = useRef<HTMLInputElement>(null);
  const t = useCallback((de: string, en: string) => (lang === 'de' ? de : en), [lang]);
  const sol = useMemo(() => solve(project.design), [project.design]);
  const traits = useMemo(() => traitsOf(sol), [sol]);
  // Undo can remove objects that are still selected.
  const picked = useMemo(() => (picks.length > 1 ? picks.filter((id) => sol.net.components.has(id) || sol.net.pipes.has(id) || project.design.free?.some((x) => x.id === id) || id.startsWith('roof:') || onRoofId(project.design.building, id) || project.design.building?.items.some((x) => x.id === id) || sol.extras.some((x) => x.id === id) || traits.has(id)) : picks), [picks, sol, project.design, traits]);
  const selected = picked.length === 1 ? picked[0]! : null;
  const movable = useMemo(() => withBundles(project.design, picked.filter((id) => isMovable(project.design, sol.geo, id))), [picked, project.design, sol]);
  /** Free products of the selection: they can also be copied, mirrored and removed together. */
  const loners = useMemo(() => movable.filter((id) => project.design.free?.some((x) => x.id === id)), [movable, project.design]);
  const [tool, setToolState] = useState<Tool>(null);
  const [form, setFormState] = useState<Form>(null);
  const [snap, setSnap] = useState<Snap>({ objects: true, walls: true, grid: false, step: 0.1, drag: true });
  const [storey, setStorey] = useState(0);
  const [draw, setDrawState] = useState<DrawTool | null>(null);
  const [trace, setTraceState] = useState<Trace | null>(null);
  const setTrace = useCallback((x: Trace | null) => { setTraceState(x); if (x) setDrawState(null); }, []);
  /** Window with the imported drawings; `ask` counts the requests to choose a file. */
  const [layout, setLayout] = useState<{ id: string | null; ask: number } | null>(null);
  const [dropped, setDropped] = useState<File[]>([]);
  const openDrawings = useCallback((id?: string) => setLayout((x) => ({ id: id ?? x?.id ?? null, ask: 0 })), []);
  const closeDrawings = useCallback(() => { setLayout(null); setTraceState(null); setDropped([]); }, []);
  const [drawing, setDrawingState] = useState<Omit<Drawing, 'fallback'>>({ use: 'living', name: '', length: 1000, height: 600, spacing: 0, door: 0.9, window: 1.2, rows: 2, cols: 5, upright: true, run: RUN_START });
  const setDrawing = useCallback((p: Partial<Drawing>) => setDrawingState((x) => ({ ...x, ...p })), []);
  const [planShow, setPlanShow] = useState<PlanShow>({ loops: true, pipes: true, devices: true, dims: true, items: true, frame: true, trades: {} });
  const goPlan = useCallback(() => setView('floor'), []);
  const house = project.design.building;
  useEffect(() => { if (!house) { setDrawState(null); setView((v) => (v === 'floor' ? 'schematic' : v)); } else { setStorey((n) => Math.min(n, house.storeys.length - (house.roof ? 0 : 1))); if (!house.roof) setDrawState((x) => (ON_ROOF.includes(x) ? null : x)); } }, [house]);
  const [ghosts, setGhosts] = useState<Box[]>([]);
  useEffect(() => { if (!movable.length) { setFormState(null); setToolState((x) => (x === 'points' || x === 'mirror' ? null : x)); } }, [movable]);

  useEffect(() => { document.documentElement.lang = lang; }, [lang]);
  useEffect(() => { document.documentElement.dataset.theme = theme; try { localStorage.setItem('ved-theme', theme); } catch { /* storage is blocked */ } }, [theme]);
  useEffect(() => {
    (async () => {
      try {
        const ps = await db.projects();
        const last = localStorage.getItem('ved-project');
        // Left behind when the window was closed before the last change was stored. Drawings are too large for that place and come from the stored project.
        const rest = localStorage.getItem('ved-pending');
        localStorage.removeItem('ved-pending');
        const late = rest ? JSON.parse(rest) as Project : null;
        const drawings = late && ps.find((x) => x.id === late.id)?.drawings;
        const p = late ? { ...late, ...(drawings && { drawings }) } : ps.find((x) => x.id === last) ?? ps[0];
        if (p?.schema === 1) { setProjectState(p); lastBackup.current = { project: p, at: Date.now() }; void backups.take(p, 'auto').catch(() => undefined); }
        setStored('yes');
        // Asks the browser not to clear the projects when space runs low.
        void navigator.storage?.persist?.().catch(() => false);
      } catch { setStored('no'); }
    })();
  }, []);
  useEffect(() => {
    if (stored !== 'yes') return;
    let waiting = true;
    const save = () => {
      db.saveProject(project).then(() => { waiting = false; localStorage.setItem('ved-project', project.id); setSavedAt((x) => (current.current === project ? new Date() : x)); }).catch(() => setStored('no'));
    };
    setSavedAt(null);
    const h = setTimeout(save, 400);
    // The database is too slow for a window that is closing, so the last change is kept aside until the next start.
    const keep = () => { if (waiting) try { localStorage.setItem('ved-pending', JSON.stringify({ ...project, drawings: undefined })); } catch { /* larger than this storage; the state before the last change is safe */ } };
    addEventListener('pagehide', keep);
    return () => { clearTimeout(h); removeEventListener('pagehide', keep); };
  }, [project, stored]);

  // Where nothing can be stored, the browser asks before unsaved work is closed.
  useEffect(() => {
    if (stored !== 'no' || !undo.length) return;
    const h = (e: BeforeUnloadEvent) => e.preventDefault();
    addEventListener('beforeunload', h);
    return () => removeEventListener('beforeunload', h);
  }, [stored, undo.length]);
  const backUp = useCallback(async (reason: 'auto' | 'manual' | 'before') => {
    const p = current.current;
    const { folder } = await backups.take(p, reason);
    lastBackup.current = { project: p, at: Date.now() };
    setFolderOk(folder !== false);
  }, []);
  useEffect(() => {
    if (stored !== 'yes') return;
    void folders.state().then((f) => setFolderOk(!f || f.ready)).catch(() => undefined);
    if (!every) return;
    const h = setInterval(() => {
      const { project: p, at } = lastBackup.current;
      if (current.current !== p && Date.now() - at >= every * 60_000) void backUp('auto').catch(() => setFolderOk(false));
    }, 15_000);
    return () => clearInterval(h);
  }, [stored, every, backUp]);

  const change = useCallback((next: Design | null, drawings?: CadDrawing[]) => {
    if (!next) return;
    let d = next;
    if (d.places || d.groups?.some((g) => g.parts)) { const { components } = buildNetwork(d); d = withoutLost(d, (id) => components.has(id)); }
    setUndo((u) => [...u.slice(-99), project.design]);
    setRedo([]);
    setProjectState({ ...project, design: d, ...(drawings && { drawings: [...project.drawings ?? [], ...drawings] }) });
  }, [project]);
  const step = useCallback((from: Design[], setFrom: typeof setUndo, setTo: typeof setUndo) => {
    const d = from[from.length - 1];
    if (!d) return;
    setFrom(from.slice(0, -1));
    setTo((x) => [...x, project.design]);
    setProjectState({ ...project, design: d });
  }, [project]);
  /** Replaces the project by its cleaned copy. A backup comes first, because removed revisions have no undo. */
  const applyPurge = async (p: Project, n: number, saved: number) => {
    const lost = p.revisions.length < project.revisions.length;
    const kept = stored === 'yes' && await backUp('before').then(() => true).catch(() => false);
    if (lost && !kept) { setToast({ text: t('Nichts entfernt: Ohne Sicherung werden keine Revisionen gelöscht. Zuerst das Projekt als Datei speichern und die Revisionen abwählen.', 'Nothing removed: revisions are not deleted without a backup. Save the project as a file first and untick the revisions.'), bad: true }); return; }
    setUndo((u) => [...u.slice(-99), project.design]);
    setRedo([]);
    setProjectState(p);
    pick([]);
    setCleaning(false);
    setToast({ text: `${t(`${n} Einträge entfernt, ${Math.max(0, Math.round(saved / 1000))} kB weniger.`, `${n} entries removed, ${Math.max(0, Math.round(saved / 1000))} kB less.`)} ${kept ? t('Der Stand davor liegt in den Sicherungen.', 'The state before is in the backups.') : t('Rückgängig mit Strg+Z.', 'Undo with Ctrl+Z.')}`, bad: false });
  };
  const load = (p: Project) => { setProjectState(withoutUnused(p)); setUndo([]); setRedo([]); select(null); setTrace(null); };

  const why: Record<KitErrorCode, [string, string]> = {
    notAccess: ['Diese Datei ist keine lesbare Access-Datenbank.', 'This file is not a readable Access database.'],
    password: ['Die Datenbank ist mit einem Kennwort geschützt.', 'The database is protected by a password.'],
    frontend: ['Das ist das Frontend des VDI DMS Kit. Bitte VDI_Backend.accdb oder eine Projektdatenbank öffnen.', 'This is the VDI DMS Kit front end. Open VDI_Backend.accdb or a project database instead.'],
    notKit: ['Diese Access-Datenbank enthält nicht die Tabellen des VDI DMS Kit.', 'This Access database does not contain the VDI DMS Kit tables.'],
    empty: ['Die Datenbank enthält keine Produktvarianten.', 'The database contains no product variants.'],
    failed: ['Die Datenbank konnte nicht gelesen werden.', 'The database could not be read.'],
    damaged: ['Diese Hauptdatenbank-Datei ist unvollständig oder beschädigt.', 'This main database file is incomplete or damaged.'],
    memory: ['Die Datenbank ist zu groß für diesen Browser. Im Kit eine kleinere Projektdatenbank anlegen.', 'The database is too large for this browser. Create a smaller project database in the kit.'],
  };
  /** Changes the main database and keeps it in this browser. */
  const setDbs = async (next: Stored[]) => {
    dbsNow.current = next;
    setDbsState(next);
    try { await (next.length ? mainStore.write(new Blob(pieces(next.map((d) => d.part)))) : mainStore.clear()); setKept(true); } catch { setKept(false); }
  };
  /** Continues what waited for a database: opens the product browser. */
  const goOn = (d: ProductDb) => {
    const part = wanted.current;
    wanted.current = null;
    if (part !== null) setInsert(part >= 0 && d.products.some((x) => x.part === part) ? part : d.products[0]!.part);
  };
  /**
   * One Access database is used on its own. Several of them, or a main database file, become the main
   * database, which stays for the next start. `toMain` also adds a single one to it.
   */
  const openDatabases = async (files: File[], toMain = false) => {
    if (readingNow.current || !files.length) return;
    readingNow.current = true;
    const joined = toMain || files.length > 1 || files[0]!.name.toLowerCase().endsWith(FILE_END);
    const got: Stored[] = [];
    let alone: ProductDb | undefined;
    const failed: string[] = [];
    for (const [i, f] of files.entries()) {
      const text = `${files.length > 1 ? `${i + 1}/${files.length}: ` : ''}${t(`${f.name} wird gelesen …`, `Reading ${f.name} …`)}`;
      setReading(text);
      setToast({ text, bad: false });
      try { const x = await openKit({ file: f, name: f.name, mode: joined ? 'store' : 'alone' }); got.push(...x.stored); alone = x.dbs[0]; } catch (e) { failed.push(`${f.name}: ${t(...why[e instanceof KitError ? e.code : 'notAccess'])}`); }
    }
    let text = '';
    if (got.length) {
      setChoice(ALL);
      const { list, replaced } = withDbs(dbsNow.current, got);
      setSingle(null);
      await setDbs(list);
      const n = distinct(list).reduce((a, h) => a + h.n, 0);
      text = [t(`Hauptdatenbank: ${n.toLocaleString(lang)} Produktvarianten aus ${list.length} Kit-Datenbanken`, `Main database: ${n.toLocaleString(lang)} product variants from ${list.length} kit databases`),
        replaced.length && t(`Ersetzt, weil alle Kataloge auch in den neuen Datenbanken sind: ${replaced.join(', ')}`, `Replaced because the new databases hold all their catalogues: ${replaced.join(', ')}`)].filter(Boolean).join('\n');
    } else if (alone) {
      setChoice(ALL);
      setSingle(alone);
      goOn(alone);
      text = `${alone.file}: ${alone.products.length.toLocaleString(lang)} ${t('Produktvarianten', 'product variants')}`;
    }
    setToast({ text: [text, ...failed].filter(Boolean).join('\n'), bad: failed.length > 0 });
    if (!got.length) wanted.current = null;
    readingNow.current = false;
    setReading('');
  };
  // The main database of the last time comes back by itself, without holding up the start.
  useEffect(() => {
    let stop = false;
    void (async () => {
      try {
        const file = await mainStore.read();
        if (!file || stop || readingNow.current) return;
        readingNow.current = true;
        setReading('…');
        const { stored: list } = await openKit({ file, name: '', mode: 'store' });
        if (!stop) { if (list.some((x) => x.upgraded)) void setDbs(list); else { dbsNow.current = list; setDbsState(list); } }
      } catch (e) { if (e instanceof KitError) setToast({ text: t(...why[e.code]), bad: true }); }
      readingNow.current = false;
      setReading('');
    })();
    return () => { stop = true; };
  }, []);
  useEffect(() => { if (main && !single && !unpacking && !reading && wanted.current !== null) goOn(main); }, [main, single, unpacking, reading]);
  /** Product groups the project loads; all of them again if every one is chosen. */
  const setGroups = (ids: string[]) => { setChoice(ALL); setProjectState((p) => ({ ...p, groups: [...held.keys()].every((no) => ids.includes(groupOf(no))) ? undefined : ids })); };

  const download = (name: string, content: string | ArrayBuffer | Uint8Array<ArrayBuffer>, type: string) => save(`${project.name.replace(/[^\p{L}\p{N}_-]+/gu, '_')}${name}`, content, type);
  const save = (name: string, content: string | ArrayBuffer | Uint8Array<ArrayBuffer> | Blob, type = 'application/json') => {
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([content], { type }));
    a.download = name;
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 10_000);
  };
  const report = () => reportHtml(sol, project, lang, schematicSvg(sol, layoutSchematic(sol), lang), LOGOS);
  /** What the print window offers. Drawing sheets come from their own window. */
  const printables = (): Printable[] => [
    ...(printing?.extra ?? []),
    { id: 'report', name: t('Bericht', 'Report'), html: report, size: [297, 210], text: true },
    { id: 'schematic', name: t('Anlagenschema', 'System schematic'), size: [420, 297], html: () => `<!doctype html><html lang="${lang}"><meta charset="utf-8"><title>${t('Anlagenschema', 'System schematic')}</title><style>@page{size:420mm 297mm;margin:0}html,body{margin:0}body>div{width:420mm;height:296.9mm;box-sizing:border-box;padding:10mm;overflow:hidden}svg{display:block;width:100%;height:100%}</style><div>${schematicSvg(sol, layoutSchematic(sol), lang)}</div></html>` },
  ];
  const plansOf = () => planDxf(sol, lang, [...house!.storeys.map((_, i) => i).filter((i) => house!.storeys[i]!.rooms.length), ...(house!.roof ? [house!.storeys.length] : [])]);
  const solidDxf = () => dxf3d(sol, meshes(sol, (id) => nameOf(sol, id, lang)));
  /** The writer runs beside the page and needs some seconds for a whole house. */
  const dwg = async (name: string, dxf: () => string) => {
    if (writing.current) return;
    writing.current = true;
    setToast({ text: t('DWG wird geschrieben …', 'Writing DWG …'), bad: false });
    try { const data = await dwgOf(dxf()); download(name, data, 'image/vnd.dwg'); setToast({ text: t('DWG gespeichert, Format AutoCAD 2000.', 'DWG saved in the AutoCAD 2000 format.'), bad: false }); }
    catch (e) { setToast({ text: `${t('Die DWG-Datei konnte nicht geschrieben werden', 'The DWG file could not be written')}: ${e instanceof Error ? e.message : String(e)}`, bad: true }); }
    writing.current = false;
  };
  const exporters: [string, string, () => void][] = [
    [t('Bericht (HTML, druckbar als PDF)', 'Report (HTML, printable as PDF)'), 'report', () => download('_report.html', report(), 'text/html')],
    ['IFC4', 'ifc', () => download('.ifc', exportIfc(sol, project, lang), 'application/x-step')],
    [t('Schema DXF', 'Schematic DXF'), 'dxf', () => download('.dxf', schematicDxf(sol, layoutSchematic(sol), lang), 'image/vnd.dxf')],
    [t('Schema DWG', 'Schematic DWG'), 'dwg', () => void dwg('.dwg', () => schematicDxf(sol, layoutSchematic(sol), lang))],
    [t('Schema SVG', 'Schematic SVG'), 'svg', () => download('.svg', schematicSvg(sol, layoutSchematic(sol), lang), 'image/svg+xml')],
    [t('Stückliste CSV', 'Bill of materials CSV'), 'bom', () => download('_bom.csv', csv(tables(sol, lang).bom, lang), 'text/csv')],
    [t('Teilstrecken CSV', 'Sections CSV'), 'sections', () => download('_sections.csv', csv(tables(sol, lang).sections, lang), 'text/csv')],
    [t('Türen- und Fensterliste CSV', 'Door and window list CSV'), 'openings', () => download('_openings.csv', csv(tables(sol, lang).openings, lang), 'text/csv')],
    [t('Stromkreise CSV', 'Circuits CSV'), 'circuits', () => download('_circuits.csv', csv(tables(sol, lang).circuits, lang), 'text/csv')],
    [t('Trassen CSV', 'Services CSV'), 'runs', () => download('_services.csv', csv(tables(sol, lang).runs, lang), 'text/csv')],
    [t('Raumklima CSV', 'Room AC CSV'), 'ac', () => download('_room_ac.csv', csv(tables(sol, lang).ac, lang), 'text/csv')],
    [t('Kabeltrassen CSV', 'Cable trays CSV'), 'trays', () => download('_cable_trays.csv', csv(tables(sol, lang).trays, lang), 'text/csv')],
    [t('Rettungswege CSV', 'Escape routes CSV'), 'escape', () => download('_escape_routes.csv', csv(tables(sol, lang).escape, lang), 'text/csv')],
    [t('Abhängungen CSV', 'Hangers CSV'), 'hangers', () => download('_hangers.csv', csv(tables(sol, lang).hangers, lang), 'text/csv')],
    [t('Datenpunkte CSV', 'Data points CSV'), 'points', () => download('_points.csv', csv(tables(sol, lang).points, lang), 'text/csv')],
    [t('Regelung CSV', 'Controls CSV'), 'controls', () => download('_controls.csv', csv(tables(sol, lang).controls, lang), 'text/csv')],
    [t('Grundrisse DXF', 'Floor plans DXF'), 'plans', () => download('_plans.dxf', plansOf(), 'image/vnd.dxf')],
    [t('Grundrisse DWG', 'Floor plans DWG'), 'plansdwg', () => void dwg('_plans.dwg', plansOf)],
    [t('Grundriss SVG', 'Floor plan SVG'), 'plansvg', () => { const s = house!.storeys[storey] ?? { name: t('Dach', 'Roof') }; download(`_${s.name.replace(/[^\p{L}\p{N}]+/gu, '_')}.svg`, planSvg(sol, storey, lang, `${project.name}, ${s.name}`), 'image/svg+xml'); }],
    [t('3D DXF', '3D DXF'), 'dxf3d', () => download('_3d.dxf', solidDxf(), 'image/vnd.dxf')],
    [t('3D DWG', '3D DWG'), 'dwg3d', () => void dwg('_3d.dwg', solidDxf)],
    ['STL', 'stl', () => download('.stl', stl(meshes(sol, (id) => nameOf(sol, id, lang))), 'model/stl')],
    ['OBJ', 'obj', () => download('.obj', obj(meshes(sol, (id) => nameOf(sol, id, lang))), 'model/obj')],
    [t('Projektdatei', 'Project file'), 'project', () => download('.ved.json', project.drawings ? JSON.stringify(withoutUnused(project)) : JSON.stringify(project, null, 1), 'application/json')],
  ];
  const openProject = async (f: File) => {
    try {
      const p = JSON.parse(await f.text()) as Project;
      if (p.schema !== 1 || !Array.isArray(p.design?.circuits) || (!p.design.circuits.length && !p.design.building) || !p.design.plant || !p.design.room) throw new Error();
      solve(p.design);
      if (stored === 'yes') await backUp('before').catch(() => undefined);
      load(p);
    } catch { setToast({ text: t('Diese Datei ist kein lesbares Projekt.', 'This file is not a readable project.'), bad: true }); }
  };

  // ---- Commands: the ribbon, the quick access bar and the keyboard use the same list ----
  const to3d = () => setView((v) => (v === 'schematic' || v === 'floor' ? 'persp' : v));
  const detail = (d: Vis['detail']) => { setVis({ detail: d }); if (!shown) to3d(); };
  const cam = (id: Camera, icon: string, label: string, key?: string, big?: boolean): Command => ({ icon, label, key, big, on: view === id, run: () => { setView(id); setFit((n) => n + 1); } });
  const flag = (k: 'transparent' | 'colours' | 'ports' | 'insulation' | 'structure' | 'grid' | 'gridBack' | 'gridLeft' | 'envelopes' | 'orbit' | 'spin' | 'byMaterial' | 'cover', icon: string, label: string): Command => ({ icon, label, on: vis[k], run: () => { setVis({ [k]: !vis[k] }); to3d(); } });
  const shade = (k: Vis['shade'], icon: string, label: string): Command => ({ icon, label, on: vis.shade === k, run: () => { setVis({ shade: k }); to3d(); } });
  const panel = (k: keyof typeof panels, icon: string, label: string): Command => ({ icon, label, on: panels[k], run: () => setPanels({ ...panels, [k]: !panels[k] }) });
  const cleaner: Command = { icon: 'broom', label: t('Projekt bereinigen', 'Clean up project'), hint: t('Findet ungenutzte Daten, doppelte und verlorene Objekte und alte Stände. Entfernt nur, was angekreuzt ist.', 'Finds unused data, duplicate and lost objects and old states. Removes only what is ticked.'), run: () => setCleaning(true) };
  const exporter = (id: string, big?: boolean): Command => { const [label, , run] = exporters.find((x) => x[1] === id)!; return { icon: 'export', label, run, big }; };
  const product = selected ? project.design.overrides[selected]?.product : undefined;
  const inHouse = house && picked.length ? picked.reduce<Design | null>((d, id) => (d ? removeHouse(d, id) : null), project.design) : null;
  const cutPipes = picked.length ? removeLinks(project.design, picked) : null;
  const removable = loners.length > 0 || !!cutPipes || !!inHouse || (!!selected && !!sol.net.components.get(selected)?.chainItem);
  /** Tools of the 3D view: only one is active, and it needs a view of the room. */
  const setTool = (x: Tool) => { setToolState(x); if (x) { setPlacing(null); setArmed(null); setVis({ measure: false }); setDrawState(null); if (x !== 'window') to3d(); } };
  // Rows and columns the user has set stay while the same kind of field is drawn again.
  const solarKind = useRef<DrawTool | null>(null);
  const setDraw = (x: DrawTool | null) => { setDrawState(x); if (x) { setTraceState(null); setToolState(null); setPlacing(null); setArmed(null); setView('floor'); if (house) setStorey((n) => (ON_ROOF.includes(x) ? house.storeys.length : n === house.storeys.length ? topStorey(house) : n)); } if ((x === 'pv' || x === 'thermal') && solarKind.current !== x) { solarKind.current = x; setDrawing(x === 'pv' ? { rows: 2, cols: 5 } : { rows: 1, cols: 2 }); } };
  const setForm = (x: Form) => { setFormState(x); if (x) { setToolState(null); setPanels((p) => ({ ...p, right: true })); to3d(); } };
  /** Places in the schematic or in 3D, whichever fits the product. */
  const place = (p: Placing | null) => {
    setPlacing(p);
    setArmed(p?.mode === 'pipe' ? p.kind : null);
    if (p) { setVis({ measure: false }); show(null); setToolState(null); setFormState(null); }
    if (p?.mode === 'pipe') setView('schematic');
    // A place on the wall needs a view of the wall, all others are easiest to pick from above.
    if (p?.mode === 'room') setView((v) => (v === 'persp' || v === 'iso' ? v : p.mount === 'wall' ? 'persp' : 'plan'));
  };
  const inDb = useMemo(() => { const m = new Map<number, number>(); for (const x of products?.products ?? []) m.set(x.part, (m.get(x.part) ?? 0) + 1); return m; }, [products]);
  /** The main database holds this part, but the project does not load its product group. */
  const asleep = (no: number) => !single && held.has(no) && !active.has(no);
  /** Loads the product group of a part for this project, without opening the product browser. */
  const loadPart = (no: number) => setGroups([...new Set([...active].map(groupOf)), groupOf(no)]);
  /** Opens the product browser for a part; asks for the database first if none is open. -1 = any part. */
  const browse = (part: number, ids: string[] = []) => {
    setTargets(ids);
    if (asleep(part)) {
      const g = groupOf(part);
      wanted.current = part;
      setGroups([...new Set([...active].map(groupOf)), g]);
      const name = PRODUCT_GROUPS.find((x) => x.id === g);
      setToast({ text: t(`Produktgruppe „${name?.de ?? 'Weitere'}“ für dieses Projekt eingeschaltet`, `Product group “${name?.en ?? 'Other'}” switched on for this project`), bad: false });
      return;
    }
    if (products) { setInsert(part < 0 || (ids.length && !inDb.has(part)) ? insert ?? products.products[0]!.part : part); return; }
    if (dbs.length && !unpacking) { setCatalogue(true); return; } // no product group is chosen
    wanted.current = part;
    if (readingNow.current || unpacking) setToast({ text: t('Die Hauptdatenbank wird noch gelesen. Die Produktauswahl öffnet sich danach.', 'The main database is still being read. The product selection opens afterwards.'), bad: false }); else file.current!.click();
  };
  /** Opens the product browser with the manufacturer, catalogue and part chosen in the ribbon. */
  const browseChoice = () => browse(choice.part || (choices.parts[0]?.[0] ?? -1));
  const zoomBy = (k: number, at?: { x: number; y: number }) => setZoomStep((z) => ({ n: z.n + 1, k, at }));
  const c = {
    new: { icon: 'new', label: t('Neu', 'New'), big: true, run: () => load(newProject(t('Neues Projekt', 'New project'), lang)) },
    open: { icon: 'open', label: t('Öffnen', 'Open'), key: t('Strg+O', 'Ctrl+O'), big: true, run: () => projectFile.current!.click() },
    save: { icon: 'save', label: t('Projektdatei speichern', 'Save project file'), key: t('Strg+S', 'Ctrl+S'), run: exporters.find((x) => x[1] === 'project')![2] },
    undo: { icon: 'undo', label: t('Rückgängig', 'Undo'), key: t('Strg+Z', 'Ctrl+Z'), off: !undo.length && t('Nichts rückgängig zu machen', 'Nothing to undo'), run: () => step(undo, setUndo, setRedo) },
    redo: { icon: 'redo', label: t('Wiederholen', 'Redo'), key: t('Strg+Y', 'Ctrl+Y'), off: !redo.length && t('Nichts zu wiederholen', 'Nothing to redo'), run: () => step(redo, setRedo, setUndo) },
    del: { icon: 'del', label: t('Löschen', 'Delete'), key: t('Entf', 'Del'), off: !removable && t('Zuerst ein Bauteil auf einer Leitung oder ein freies Produkt wählen', 'Select a component on a pipe or a free-standing product first'), run: () => { const d = loners.length ? removeAll(cutPipes ?? project.design, loners) : cutPipes ?? inHouse ?? (selected && removeItem(project.design, sol.net, selected)); if (d) { change(d); select(null); } } },
    floor: { icon: 'floor', label: t('Grundriss', 'Floor plan'), big: true, on: view === 'floor', off: !house && t('Zuerst ein neues Haus anlegen', 'Start a new house first'), run: () => setView('floor') },
    schema: { icon: 'schema', label: t('Schema', 'Schematic'), big: true, on: view === 'schematic', run: () => setView('schematic') },
    fit: { icon: 'fit', label: t('Alles zeigen', 'Fit all'), key: 'F', big: true, run: () => setFit((n) => n + 1) },
    zoom: { icon: 'search', label: t('Auswahl zeigen', 'Zoom to selection'), key: 'Z', off: !picked.length && t('Zuerst ein Bauteil wählen', 'Select a component first'), run: () => { focusAt.current = null; to3d(); setTimeout(() => setFocus((n) => n + 1), view === 'schematic' || view === 'floor' ? 80 : 0); } },
    symbol: { icon: 'symbol', label: t('Symbol', 'Symbol'), big: true, on: vis.detail === 'envelope', run: () => detail('envelope') },
    coarse: { icon: 'coarse', label: t('Grob [970.02]', 'Coarse [970.02]'), key: 'G', big: true, on: vis.detail === 'coarse', run: () => detail('coarse') },
    fine: { icon: 'fine', label: t('Fein [970.03]', 'Fine [970.03]'), key: 'D', big: true, on: vis.detail === 'fine', run: () => detail('fine') },
    data: { icon: 'data', label: t('Produktdatenbank öffnen', 'Open product database'), big: true, hint: t('Eine Access-Datenbank des Kits für sich, mehrere auf einmal oder eine Hauptdatenbank-Datei (.vedcat)', 'One Access database of the kit on its own, several at once, or a main database file (.vedcat)'), run: () => { wanted.current = null; setTargets([]); file.current!.click(); } },
    main: { icon: 'maindb', label: t('Hauptdatenbank', 'Main database'), big: true, on: !!main && products === main, hint: main ? `${t('Produktgruppen für dieses Projekt wählen', 'Choose the product groups for this project')}. ${main.products.length.toLocaleString(lang)} ${t('Varianten geladen', 'variants loaded')}` : t('Mehrere Kit-Datenbanken zu einer verbinden', 'Join several kit databases into one'), run: () => setCatalogue(true) },
    zoomIn: { icon: 'zoomin', label: t('Vergrößern', 'Zoom in'), key: '+', run: () => zoomBy(1 / 1.4) },
    zoomOut: { icon: 'zoomout', label: t('Verkleinern', 'Zoom out'), key: '−', run: () => zoomBy(1.4) },
    measure: { icon: 'measure', label: t('Punkt–Punkt', 'Point to point'), key: 'M', big: true, on: vis.measure, run: () => { setToolState(null); setVis({ measure: !vis.measure }); to3d(); } },
    insert: { icon: 'insert', label: t('Produkt einfügen', 'Insert product'), key: 'I', big: true, run: () => browse(-1) },
    language: { icon: 'lang', label: lang === 'de' ? 'English' : 'Deutsch', big: true, run: () => setLang(lang === 'de' ? 'en' : 'de') },
  } satisfies Record<string, Command>;
  const cameras = [cam('front', 'front', t('Vorne', 'Front'), '1'), cam('back', 'back', t('Hinten', 'Back'), '2'), cam('left', 'left', t('Links', 'Left'), '3'), cam('right', 'right', t('Rechts', 'Right'), '4'), cam('plan', 'top', t('Oben', 'Top'), '5'), cam('bottom', 'bottom', t('Unten', 'Bottom'), '6'), cam('iso', 'iso', t('Isometrie', 'Isometric'), '7'), cam('section', 'section', t('Schnitt', 'Section')), c.zoom, cam('persp', 'persp', t('Perspektive', 'Perspective'), 'P', true)];
  const shades = [...styles(t).map(([k, label]) => shade(k, k, label)), flag('transparent', 'glass', t('Transparenz', 'Transparency'))];
  // ---- Clear spaces: one switch for each purpose ----
  const SPACE_SWITCHES: [string, string, SpaceKind[]][] = [
    ['areaservice', t('Bedienraum', 'Service area'), ['service']], ['areamount', t('Montageraum', 'Mounting area'), ['assembly']], ['areamaint', t('Wartungsraum', 'Maintenance area'), ['maintenance']],
    ['areabring', t('Einbringraum', 'Delivery area'), ['delivery']], ['areaproduct', t('Produktraum', 'Product area'), ['product']], ['areaown', t('Eigene Freiräume', 'Own clear spaces'), ['own']],
    ['areadoor', t('Türen und Fenster', 'Doors and windows'), ['door', 'window']], ['areahead', t('Kopfraum der Treppen', 'Headroom of stairs'), ['stair']]];
  const EVERY_SPACE = SPACE_SWITCHES.flatMap((x) => x[2]);
  const toSpaces = () => { if (view !== 'floor') to3d(); };
  const allSpaces: Command = { icon: 'space', label: t('Alle Freiräume', 'All areas'), big: true, on: vis.spaces && !vis.hideSpaces.length, hint: t('Blendet alle Freiräume ein oder aus, in 3D und im Grundriss', 'Shows or hides all clear areas, in 3D and in the floor plan'), run: () => { setVis({ spaces: !(vis.spaces && !vis.hideSpaces.length), hideSpaces: [] }); toSpaces(); } };
  const spaceItems: Command[] = [allSpaces, ...SPACE_SWITCHES.map(([icon, label, kinds]): Command => ({
    icon, label, on: vis.spaces && kinds.some((x) => !vis.hideSpaces.includes(x)),
    run: () => { setVis(switchSpaces(vis, kinds, EVERY_SPACE)); toSpaces(); },
  })), { icon: 'areapick', label: t('Nur gewählte Objekte', 'Only selected objects'), on: vis.spacesPicked, hint: t('Zeigt nur die Freiräume der gewählten Objekte. Ohne Auswahl erscheinen alle.', 'Shows only the clear areas of the selected objects. Without a selection all appear.'), run: () => { setVis(vis.spacesPicked ? { spacesPicked: false } : { spacesPicked: true, spaces: true }); toSpaces(); } },
  { icon: 'areamany', label: t('Freiräume für Geräte', 'Areas for devices'), hint: t('Gibt Bedien-, Montage- und Wartungsräume für viele Geräte auf einmal ein', 'Enters service, mounting and maintenance areas for many devices at once'), run: enterAreas }];
  const partButton = (no: number, name: string): Command => { const n = inDb.get(no); return {
    icon: `p${no}`, label: `${no}  ${name}`,
    hint: asleep(no) ? t(`Blatt ${no}: Produktgruppe ist für dieses Projekt aus. Ein Klick schaltet sie ein.`, `Part ${no}: product group is off for this project. A click switches it on.`) : products ? `${t('Blatt', 'Part')} ${no}: ${n?.toLocaleString(lang)} ${t('Varianten', 'variants')}` : t(`Blatt ${no}: fragt zuerst nach der Produktdatenbank`, `Part ${no}: asks for the product database first`),
    off: !!products && !n && !asleep(no) && t(`Blatt ${no} ist in dieser Datenbank nicht enthalten`, `Part ${no} is not in this database`), run: () => browse(no),
  }; };
  const other = [...inDb.keys()].filter((no) => !PARTS.some((x) => x.no === no)).sort((a, b) => a - b);
  const themes: Record<Theme, [string, string]> = { light: ['sun', t('Hell', 'Light')], dark: ['moon', t('Dunkel', 'Dark')], system: ['screen', t('Wie Windows', 'Like Windows')] };
  const themeGroup = { label: t('Farbschema', 'Colour theme'), items: THEMES.map((k): Command => ({ icon: themes[k][0], label: themes[k][1], big: true, on: theme === k, run: () => setTheme(k) })) };
  const library = { icon: 'library', label: t('Farb- und Systembibliothek', 'Colour and system library'), big: true, on: panels.bottom && bottomTab === 'library', run: () => { setBottomTab('library'); setPanels((p) => ({ ...p, bottom: true })); } };
  const colourGroup = { label: t('Systemfarben', 'System colours'), items: [library, { icon: 'legend', label: t('Legende', 'Legend'), on: vis.legend, run: () => setVis({ legend: !vis.legend }) }, flag('byMaterial', 'material', t('Nach Material', 'By material'))] };
  const levels = { label: 'VDI 3805', items: [c.symbol, c.coarse, c.fine] };
  // ---- Modify: works on free products and plant components; pipes follow ----
  const design = project.design;
  const units = useMemo(() => unitsOf(design, picked), [design, picked]);
  const none = !movable.length && t('Zuerst ein Bauteil oder freies Produkt wählen', 'Select a component or free product first');
  const noCopy = !loners.length && t('Nur frei aufgestellte Produkte. Bauteile der Anlage werden in ihre Leitung eingesetzt.', 'Free-standing products only. Plant components are inserted into their pipe.');
  const onBoth = (ids: string[], op: (d: Design) => Design) => change(arranged(design, sol.geo, ids, op));
  const tiltable = movable.filter((id) => canTilt(design, sol.geo, id));
  const own = movable.filter((id) => design.places?.[id]);
  const followers = units.slice(1).filter((u) => movable.includes(u.ids[0]!)).map((u) => u.ids);
  /** Objects that can be grouped: free products and plant components, no pipes. */
  const groupable = withBundles(design, picked.filter((id) => sol.net.components.has(id) || design.free?.some((x) => x.id === id)));
  const enterSpace: Command = { icon: 'pright', label: t('Freiraum eingeben', 'Enter clear space'), off: !groupable.length && t('Zuerst ein Objekt wählen', 'Select an object first'), run: () => { setPanels((p) => ({ ...p, right: true })); setVis({ spaces: true }); setTimeout(() => { const f = document.querySelector('.fold[data-id=clear]'); f?.querySelector<HTMLElement>('h3 button[aria-expanded=false]')?.click(); f?.scrollIntoView({ block: 'center' }); }, 60); } };
  const parts = unitsOf(design, groupable);
  const lone = !followers.length && t('Zwei oder mehr Objekte wählen. Das erste ist der Bezug.', 'Select two or more objects. The first is the reference.');
  const loose = units.filter((u) => movable.includes(u.ids[0]!)).map((u) => u.ids);
  const line = (k: Axis, side: Side, icon: string, label: string): Command => ({ icon, label, off: lone, hint: `${label}: ${t('am zuerst gewählten Objekt ausrichten', 'align with the object selected first')}`, run: () => { const all = axisBoxes(design, sol.geo); const ref = units[0]!.ids.map((x) => all.get(x)).filter((b): b is Box => !!b); if (ref.length) onBoth(followers.flat(), (d) => align(d, followers, { min: [0, 1, 2].map((i) => Math.min(...ref.map((b) => b.min[i]!))) as Box['min'], max: [0, 1, 2].map((i) => Math.max(...ref.map((b) => b.max[i]!))) as Box['max'] }, k, side)); } });
  const spread = (k: Axis, icon: string, label: string): Command => ({ icon, label, off: loose.length < 3 && t('Drei oder mehr Objekte wählen', 'Select three or more objects'), hint: `${label}: ${t('gleiche lichte Abstände', 'equal clear distances')}`, run: () => onBoth(loose.flat(), (d) => distribute(d, loose, k)) });
  const join = (kind: 'group' | 'bundle', word: string) => { const d = makeGroup(design, groupable, kind, freeName(design, word)); if (d) { change(d); pick(groupable); } };
  const apart = parts.length < 2 && t('Zwei oder mehr Objekte oder Gruppen wählen', 'Select two or more objects or groups');
  const around = parts.length ? commonParent(design, parts) : undefined;
  const group = units.length === 1 ? units[0]!.group : undefined;
  const catchTo = (k: 'objects' | 'walls' | 'grid', icon: string, label: string): Command => ({ icon, label, on: snap[k], run: () => setSnap({ ...snap, [k]: !snap[k] }) });
  const addDims = () => {
    let d: Design = design;
    const id = (u: typeof parts[number]) => u.group?.id ?? u.ids[0]!;
    parts.slice(1).forEach((u, i) => { d = addDimension(d, { a: id(parts[i]!), b: id(u), mode: dim.mode }); });
    if (d !== design) { change(d); setDim({ show: true }); to3d(); }
  };
  const look = (ids: string[], at?: readonly number[]) => {
    focusAt.current = at ?? null;
    // In a building the walls of the other storeys would hide the place.
    if (house && at) { const n = frameOf(house).levels.filter((z) => at[2]! >= z - 0.05).length - 1; if (n >= 0) setVis({ only: n }); }
    pick(ids.filter((id) => sol.net.components.has(id) || sol.net.pipes.has(id) || design.free?.some((x) => x.id === id) || (id.startsWith('roof:') && !id.startsWith('roof:edge')) || onRoofId(house, id) || sol.extras.some((x) => x.id === id))); to3d(); setTimeout(() => setFocus((n) => n + 1), 80); };
  const clash = clashRules(design.rules);
  const test = (k: 'hard' | 'soft' | 'space' | 'openings' | 'roof', icon: string, label: string, hint: string): Command => ({ icon, label, hint, on: clash[k], run: () => change({ ...design, rules: { ...design.rules, clash: { ...design.rules.clash, [k]: !clash[k] } } }) });
  const everything = () => whole(traits);
  const spaced: Command = { icon: 'gap', label: t('Fester Abstand', 'Fixed distance'), on: form === 'distance', off: none, hint: t('Auswahl in vorgegebenem Abstand zum ersten Objekt oder zur Wand anordnen', 'Place the selection at a given distance from the first object or a wall'), run: () => setForm(form === 'distance' ? null : 'distance') };
  const twin = (selected && design.free?.find((x) => x.id === selected)?.product) || undefined;
  // ---- Building: everything here works on the floor plan ----
  const noHouse = !house && t('Zuerst ein neues Haus anlegen', 'Start a new house first');
  const draws = (k: DrawTool, icon: string, label: string, hint: string, big?: boolean, off?: string | false): Command => ({ icon, label, hint, big, on: draw === k, off: noHouse || off, run: () => setDraw(draw === k ? null : k) });
  const anyRoom = !house?.storeys.some((s) => s.rooms.length) && t('Zuerst Räume zeichnen', 'Draw rooms first');
  const complete = () => {
    const { design: d, added } = completeDesign(design);
    const list = Object.entries(added).map(([k, n]) => `${n} × ${k === 'controls' ? t('Regelung mit Fühlern und Antrieben', 'control with sensors and actuators') : KIND[k as Kind][lang === 'de' ? 0 : 1]}`);
    if (!list.length) { setToast({ text: t('Es fehlt nichts aus der üblichen Ausstattung.', 'Nothing of the usual equipment is missing.'), bad: false }); return; }
    change(d);
    setToast({ text: `${t('Ergänzt', 'Added')}:\n${list.join('\n')}\n${t('Vorhandenes blieb unverändert. Rückgängig mit Strg+Z.', 'Nothing existing was changed. Undo with Ctrl+Z.')}`, bad: false });
  };
  const fallback = freeRoom(house, USE[drawing.use][lang === 'de' ? 0 : 1]);
  const equipHouse = () => { const r = equip(design, house!.storeys.flatMap((s) => s.rooms.map((q) => q.id)), ['power', 'data', 'safe'], (k) => FIXTURES[k].name[lang === 'de' ? 0 : 1]); if (r.added) change(r.design); setToast({ text: r.added ? t(`${r.added} Teile gesetzt. Anzahl und Lage sind eigene Planungswerte. Rückgängig mit Strg+Z.`, `${r.added} parts placed. Number and place are own planning values. Undo with Ctrl+Z.`) : t('Alle Räume haben schon Teile.', 'All rooms already have parts.'), bad: false }); if (r.added) setView('floor'); };
  const quick = (k: FixtureKind, icon: string, big?: boolean) => draws(k, icon, FIXTURES[k].name[lang === 'de' ? 0 : 1], FIXTURES[k].mount === 'wall' ? t('Neben eine Wand klicken', 'Click next to a wall') : t('Platz im Raum anklicken', 'Click a place in the room'), big, anyRoom);
  const sheet = (icon: string, label: string, tab: BottomTab): Command => ({ icon, label, off: !house?.fixtures?.length && t('Zuerst Teile setzen', 'Place parts first'), on: panels.bottom && bottomTab === tab, run: () => { setBottomTab(tab); setPanels((p) => ({ ...p, bottom: true })); } });
  const electrical: RibbonTab = { id: 'electric', label: t('Elektro und Automation', 'Electrical and automation'), groups: [
    { label: t('Planung', 'Planning'), items: [
      { icon: 'eplan', label: t('Elektroplanung', 'Electrical planning'), big: true, off: noHouse || anyRoom, on: selected === 'electric', hint: t('Regeln, Funktionen der Automation, Datennetz und Video', 'Rules, automation functions, data network and video'), run: () => { select('electric'); setPanels((p) => ({ ...p, right: true })); } },
      { icon: 'equip', label: t('Räume ausstatten', 'Equip rooms'), big: true, off: noHouse || anyRoom, hint: t('Setzt Steckdosen, Schalter, Leuchten, Datendosen und Rauchwarnmelder nach Nutzung der Räume', 'Places sockets, switches, lights, data outlets and smoke alarms by the use of the rooms'), run: equipHouse }] },
    { label: t('Häufige Teile', 'Common parts'), items: [quick('board', 'eboard', true), quick('socket2', 'esocket'), quick('switch', 'eswitch'), quick('light', 'elight'), quick('rack', 'erack'), quick('station', 'estation'), quick('camera', 'ecamera')] },
    { label: t('Alle Teile', 'All parts'), fields: house && <FixturePick trades={['power', 'auto']} />, items: [] },
    { label: t('Sicherheit und Daten', 'Security and data'), fields: house && <FixturePick trades={['safe', 'data']} />, items: [] },
    { label: t('Auswertung', 'Lists'), items: [sheet('efuse', t('Stromkreise', 'Circuits'), 'circuits'), sheet('epoints', t('Datenpunkte', 'Data points'), 'points'), sheet('enet', t('Leitungen', 'Cables'), 'cables')] },
  ] };
  const noRuns = !house?.services?.runs.length && t('Noch keine Leitung im Projekt', 'No run in the project yet');
  const services: RibbonTab = { id: 'services', label: t('Trassen und Lüftung', 'Services'), groups: [
    { label: t('Planung', 'Planning'), items: [
      { icon: 'tower', label: t('Bürogebäude', 'Office building'), big: true, hint: t('Neues Projekt: Tiefgarage, Erdgeschoss, bis zu zwölf Obergeschosse mit je 24 Räumen, Heizung und Trassen', 'New project: underground parking, ground floor, up to twelve upper floors with 24 rooms each, heating and services'), run: () => setOffice(true) },
      { icon: 'ducts', label: t('Trassen planen', 'Plan services'), big: true, off: noHouse || anyRoom, on: selected === 'services', hint: t('Lüftung, Sprinkler, Kabelrinnen und Wasser automatisch verlegen, Regeln und Längen', 'Lay air ducts, sprinklers, cable trays and water automatically, rules and lengths'), run: () => { select('services'); setPanels((p) => ({ ...p, right: true })); } }] },
    { label: t('Von Hand zeichnen', 'Draw by hand'), fields: house && <RunFields />, items: [draws('run', 'runline', t('Leitung zeichnen', 'Draw run'), t('Punkte im Grundriss anklicken, Doppelklick beendet', 'Click points in the floor plan, double click ends'), true, anyRoom)] },
    { label: t('Teile', 'Parts'), fields: house && <FixturePick trades={['air', 'fire']} />, items: [] },
    { label: t('Sanitär und Einrichtung', 'Plumbing and furniture'), fields: house && <FixturePick trades={['water', 'office']} />, items: [] },
    { label: t('Prüfung und Listen', 'Test and lists'), items: [
      { icon: 'params', label: t('Kollisionen', 'Clashes'), on: panels.bottom && bottomTab === 'clashes', run: () => { setBottomTab('clashes'); setPanels((p) => ({ ...p, bottom: true })); } },
      { ...sheet('schedule', t('Trassen', 'Services'), 'runs'), off: noRuns }, { ...sheet('schedule', t('Abhängungen', 'Hangers'), 'hangers'), off: noRuns }] },
  ] };
  const plans = (id: string, icon: string, label: string, hint: string): Command => ({ icon, label, big: true, off: noHouse || anyRoom, on: selected === id, hint, run: () => { select(id); setPanels((p) => ({ ...p, right: true })); } });
  const clashList: Command = { icon: 'params', label: t('Kollisionen', 'Clashes'), on: panels.bottom && bottomTab === 'clashes', run: () => { setBottomTab('clashes'); setPanels((p) => ({ ...p, bottom: true })); } };
  const climate: RibbonTab = { id: 'hvac', label: t('Lüftung und Klima', 'HVAC and AC'), groups: [
    { label: t('Planung', 'Planning'), items: [
      plans('hvac', 'climate', t('Lüftung und Klima planen', 'Plan HVAC and AC'), t('Kühllast je Raum, Raumklimageräte, Raumregler, Außeneinheiten und Leitungen', 'Cooling load by room, room AC units, room controllers, outdoor units and pipes')),
      plans('services', 'ducts', t('Kanäle planen', 'Plan ducts'), t('Zuluft und Abluft mit Hauptkanälen, Abzweigen und Auslässen', 'Supply and extract air with mains, branches and outlets')),
      { ...plans('roofplant', 'p22', t('Technik auf dem Dach', 'Equipment on the roof'), t('Lüftungsgerät und Außeneinheiten auf dem Flachdach', 'Air handling unit and outdoor units on the flat roof')), off: noHouse || (house!.roof?.type !== 'flat' && t('Dafür braucht das Gebäude ein Flachdach', 'This needs a flat roof')) }] },
    { label: t('Raumklima', 'Room AC'), items: [quick('acCassette', 'accassette', true), quick('acWall', 'climate', true), quick('acOutdoor', 'acout'), quick('roomController', 'estation'), quick('co2', 'epoints')] },
    { label: t('Lüftung', 'Ventilation'), fields: house && <FixturePick trades={['air', 'auto']} />, items: [quick('airSupply', 'accassette'), quick('airExtract', 'p23'), quick('airUnit', 'p22')] },
    { label: t('Kanal und Rohr zeichnen', 'Draw duct and pipe'), fields: house && <RunFields />, items: [draws('run', 'runline', t('Leitung zeichnen', 'Draw run'), t('Punkte im Grundriss anklicken, Doppelklick beendet', 'Click points in the floor plan, double click ends'), true, anyRoom)] },
    { label: t('Prüfung und Listen', 'Test and lists'), items: [clashList, { ...sheet('schedule', t('Raumklima', 'Room AC'), 'ac'), off: noHouse }] },
  ] };
  const traying: RibbonTab = { id: 'trays', label: t('Kabeltrassen', 'Cable trays'), groups: [
    { label: t('Planung', 'Planning'), items: [plans('trays', 'traysys', t('Kabeltrassen planen', 'Plan cable trays'), t('Bauart, Breite, Füllgrad, Einbau je Geschoss und Steigtrassen', 'Build, width, filling, installation by storey and risers'))] },
    { label: t('Von Hand zeichnen', 'Draw by hand'), items: ([['ELT', t('Starkstrom', 'Power')], ['IT', t('Daten', 'Data')], ['GA', t('Automation', 'Automation')]] as const).map(([sys, name]) => {
      const mine = draw === 'run' && drawing.run.shape === 'tray' && drawing.run.sys === sys;
      return { icon: 'runline', label: name, big: true, off: noHouse || anyRoom, on: mine, hint: t('Punkte im Grundriss anklicken, Doppelklick beendet. Bauart und Breite stehen im Fenster „Kabeltrassen“.', 'Click points in the floor plan, double click ends. Build and width are set in the panel “Cable trays”.'), run: () => { if (mine) { setDraw(null); return; } const r = serviceRules(house); setDrawing({ run: { ...drawing.run, shape: 'tray', sys, size: [sys === 'ELT' ? r.trayPower : r.trayData, r.trayHeight], dn: 0 } }); setDraw('run'); } };
    }) },
    { label: t('Verteiler und Schränke', 'Boards and cabinets'), items: [quick('board', 'eboard'), quick('subBoard', 'eboard'), quick('rack', 'erack')] },
    { label: t('Prüfung und Listen', 'Test and lists'), items: [clashList, { ...sheet('schedule', t('Füllgrad', 'Filling'), 'trays'), off: noRuns }, { ...sheet('schedule', t('Abhängungen', 'Hangers'), 'hangers'), off: noRuns }] },
  ] };
  const safety: RibbonTab = { id: 'firesafe', label: t('Brandschutz', 'Fire safety'), groups: [
    { label: t('Planung', 'Planning'), items: [
      plans('firesafe', 'firesafe', t('Brandschutz planen', 'Plan fire safety'), t('Brandabschnitte, Rettungswege, Brandschutzklappen, Melder und Feuerlöscher', 'Fire compartments, escape routes, fire dampers, detectors and extinguishers')),
      { icon: 'exitway', label: t('Rettungswege zeigen', 'Show escape routes'), big: true, off: noHouse || anyRoom, on: !!house?.fire, hint: t('Brandabschnitte, längste Rettungswege und Brandschutzklappen im Grundriss', 'Compartments, longest escape routes and fire dampers in the floor plan'), run: () => { change(showFire(design, !house?.fire)); setView('floor'); } },
      plans('services', 'ducts', t('Sprinkler planen', 'Plan sprinklers'), t('Hauptleitung, Stränge und Köpfe je Geschoss', 'Main, branches and heads by storey'))] },
    { label: t('Rettungsweg', 'Escape route'), items: [quick('exitSign', 'exitway'), quick('exitSignHang', 'exitway'), quick('escapeLight', 'elight'), quick('escapePlan', 'eplan')] },
    { label: t('Löschen', 'Extinguishing'), items: [quick('extinguisher', 'extinguisher'), quick('hoseCabinet', 'extinguisher'), quick('sprinkler', 'p38')] },
    { label: t('Brandmeldeanlage', 'Fire alarm system'), items: [quick('fireDetector', 'epoints'), quick('callPoint', 'eswitch'), quick('siren', 'epoints'), quick('firePanel', 'estation')] },
    { label: t('Alle Teile', 'All parts'), fields: house && <FixturePick trades={['fire', 'safe']} />, items: [] },
    { label: t('Prüfung und Listen', 'Test and lists'), items: [clashList, { ...sheet('schedule', t('Rettungswege', 'Escape routes'), 'escape'), off: noHouse || (!house?.fire && t('Zuerst Rettungswege zeigen', 'Show escape routes first')) }] },
  ] };
  const curveOpen = (tab: CurveTab, icon: string, label: string, kinds?: string[]): Command => ({
    icon, label, big: true, on: curveView?.tab === tab, off: kinds && ![...sol.net.components.values()].some((x) => kinds.includes(x.kind)) && t('Kein passendes Bauteil im Projekt', 'No matching component in the project'),
    run: () => setCurveView({ tab, id: selected?.replace(/^circuit:/, '') ?? null }),
  });
  const curves: RibbonTab = { id: 'curves', label: t('Kennlinien', 'Curves'), groups: [
    { label: t('Heizkreis', 'Circuit'), items: [curveOpen('heating', 'hcurve', t('Heizkurve', 'Heating curve')), curveOpen('pump', 'hpump', t('Pumpe und Betrieb', 'Pump and operation'), ['pump'])] },
    { label: t('Armaturen', 'Valves'), items: [curveOpen('valve', 'hflow', t('Durchflusskurve', 'Valve flow curve'), ['mix3', 'zoneValve', 'balancing']), curveOpen('kvs', 'hkvs', t('Kvs-Diagramm', 'Kvs diagram'), ['mix3', 'zoneValve', 'balancing'])] },
    { label: t('Druckbegrenzung', 'Pressure limiting'), items: [curveOpen('relief', 'hrelief', t('Überströmventil', 'Relief valve'))] },
    { label: t('Listen', 'Lists'), items: [{ ...sheet('info', t('Pumpen und Ventile', 'Pumps and valves'), 'pumps'), off: undefined }] },
  ] };
  const importDrawing: Command = { icon: 'underlay', label: t('Zeichnung importieren', 'Import drawing'), big: true, hint: t('DWG, DXF oder IFC als Layout unter den Grundriss legen. Einheit, Lage, Geschoss und Layer lassen sich danach einstellen.', 'Puts DWG, DXF or IFC as a layout under the floor plan. Unit, position, storey and layers can be set afterwards.'), run: () => setLayout((x) => ({ id: x?.id ?? null, ask: (x?.ask ?? 0) + 1 })) };
  const makeSheets: Command = { icon: 'pdf3d', label: t('3D-PDF, Blätter', '3D PDF, sheets'), big: true, hint: t('Zeichnungsblätter nach DIN mit Schriftfeld und eigenem Logo: das 3D-Modell zum Drehen und die Grundrisse im Maßstab, in einer PDF-Datei.', 'Drawing sheets after DIN with title block and your own logo: the 3D model to turn and the floor plans to scale, in one PDF file.'), run: () => setSheets(true) };
  const render: Command = { icon: 'photo', label: t('Rendering', 'Rendering'), big: true, hint: t('Bilder des Hauses und der Räume mit Licht und Schatten, bis 4K', 'Pictures of the house and its rooms with light and shadow, up to 4K'), run: () => setFilming('picture') };
  const walker: Command = { icon: 'film', label: t('Rundgang, Film', 'Walk-through film'), big: true, hint: t('Kamerafahrt um das Haus, durch alle Räume und durch die Technik. Als Film speichern oder selbst gehen.', 'Camera way round the house, through all rooms and through the services. Save it as a film or walk yourself.'), run: () => setFilming('film') };
  const slides: Command = { icon: 'slides', label: 'PowerPoint', big: true, hint: t('Präsentation für den Auftraggeber: Renderings, Grundrisse, Kennzahlen, Prüfergebnisse, wichtige Punkte und Fehlerquellen', 'Presentation for the client: renderings, floor plans, key figures, check results, points to remember and error sources'), run: () => setShowing(true) };
  const printer: Command = { icon: 'print', label: t('Drucken', 'Print'), key: t('Strg+P', 'Ctrl+P'), big: true, hint: t('Druckt Bericht und Schema und legt Standarddrucker und PDF-Drucker fest.', 'Prints report and schematic and sets the default printer and the PDF printer.'), run: () => setPrinting({}) };
  const manageDrawings: Command = { icon: 'params', label: t('Zeichnungen einstellen', 'Adjust drawings'), off: !design.underlays?.length && t('Zuerst eine Zeichnung importieren', 'Import a drawing first'), hint: t('Maßstab, Nullpunkt, Drehung, Geschoss, Layer und Darstellung der importierten Zeichnungen', 'Scale, zero point, rotation, storey, layers and appearance of the imported drawings'), run: () => openDrawings() };
  const building: RibbonTab = { id: 'building', label: t('Gebäude', 'Building'), groups: [
    { label: t('Haus', 'House'), items: [
      { icon: 'house', label: t('Neues Haus', 'New house'), big: true, hint: t('Neues Projekt mit Keller, Erdgeschoss und zwei Obergeschossen, noch ohne Räume', 'New project with a cellar, a ground floor and two upper floors, still without rooms'), run: () => { load({ ...newProject(t('Neues Haus', 'New house'), lang), design: emptyHouse(lang) }); setStorey(0); setVis({ only: 'house' }); setLeftTab('house'); setView('floor'); } }, c.floor] },
    { label: t('Layout aus Zeichnung', 'Layout from drawing'), items: [importDrawing, manageDrawings] },
    { label: t('Räume', 'Rooms'), fields: house && <RoomFields />, items: [draws('room', 'room', t('Raum zeichnen', 'Draw room'), t('Nutzung wählen, dann im Grundriss ein Rechteck aufziehen', 'Choose the use, then drag a rectangle in the floor plan'), true),
      draws('door', 'door', t('Tür', 'Door'), t('Neben eine Wand klicken', 'Click next to a wall'), false, anyRoom), draws('window', 'pane', t('Fenster', 'Window'), t('Neben eine Außenwand klicken', 'Click next to an outer wall'), false, anyRoom)] },
    { label: t('Modulare Türen und Fenster', 'Modular doors and windows'), fields: house && <OpeningFields />, items: [{ icon: 'schedule', label: t('Türen- und Fensterliste', 'Door and window list'), off: !house?.storeys.some((s) => s.openings.length) && t('Zuerst Türen oder Fenster setzen', 'Place doors or windows first'), on: panels.bottom && bottomTab === 'openings', run: () => { setBottomTab('openings'); setPanels((p) => ({ ...p, bottom: true })); } }] },
    { label: t('Garage', 'Garage'), fields: <div style={{ display: 'grid', gap: 4 }}>{house && <FixturePick trades={['garage']} />}<GarageNew onPick={(g) => { load({ ...newProject(GARAGES[g].name[lang === 'de' ? 0 : 1], lang), design: garageDesign(g, 'sectional', lang) }); setStorey(0); setVis({ only: 'house' }); setLeftTab('house'); setView('floor'); }} /></div>, items: [] },
    { label: t('Treppen', 'Stairs'), items: [{ icon: 'stairs', label: t('Treppenplanung', 'Stair manager'), big: true, off: noHouse || anyRoom, on: selected === 'stairs', hint: t('Alle Treppen des Hauses, Maße und Prüfung', 'All stairs of the house, sizes and checks'), run: () => { select('stairs'); setPanels((p) => ({ ...p, right: true })); } },
      ...STAIR_TYPES.map((k) => draws(`stair:${k}`, `stair-${k}`, SHORT[k][lang === 'de' ? 0 : 1], `${STAIR[k][lang === 'de' ? 0 : 1]}: ${t('in den Raum klicken, in dem sie beginnt', 'click in the room where it starts')}`, false, anyRoom))] },
    { label: t('Heizung', 'Heating'), fields: house && <HeaterFields />, items: [
      draws('radiator', 'p6', t('Heizkörper', 'Radiator'), t('Neben eine Wand klicken', 'Click next to a wall'), true, anyRoom), draws('floor', 'floorheat', t('Fußboden-Zone', 'Floor zone'), t('Räume anklicken, eine Zone je Raum', 'Click rooms, one zone per room'), true, anyRoom),
      draws('manifold', 'manifold', t('Heizkreisverteiler', 'Manifold'), t('Verteiler der Fußbodenheizung an eine Wand', 'Floor heating manifold on a wall'), false, !design.circuits.some((x) => x.type === 'floor') && t('Zuerst Fußbodenzonen setzen', 'Set floor zones first')),
      draws('dhw', 'p20', t('Warmwasserspeicher', 'Hot water tank'), t('Platz im Raum anklicken', 'Click a place in the room'), false, anyRoom), draws('shaft', 'shaft', t('Steigeschacht', 'Riser shaft'), t('Stelle der Steigleitungen, gleich auf allen Geschossen', 'Place of the risers, the same on all storeys'), false, anyRoom),
      draws('outdoor', 'p22', t('Außeneinheit', 'Outdoor unit'), t('Wärmepumpe als Splitgerät: Außeneinheit neben das Haus, Inneneinheit in den Technikraum', 'Heat pump as split unit: outdoor unit beside the house, indoor unit in the plant room'), true, anyRoom)] },
    { label: t('Geräte', 'Appliances'), items: (['washer', 'dryer', 'sink', 'freezer', 'shelf'] as const).map((k) => draws(k, k, ITEM_NAME[k][lang === 'de' ? 0 : 1], t('Neben eine Wand klicken', 'Click next to a wall'), false, anyRoom)) },
    { label: t('Armaturen und Regelung', 'Valves and controls'), items: [{ icon: 'complete', label: t('Fehlendes ergänzen', 'Add what is missing'), big: true, off: (!design.circuits.length && t('Zuerst Heizflächen setzen', 'Set heaters first')), hint: t('Ergänzt übliche Armaturen, Sicherheitsteile, Antriebe, Fühler und Regler. Vorhandenes bleibt.', 'Adds the usual valves, safety parts, actuators, sensors and controllers. Nothing existing changes.'), run: complete }] },
  ] };
  const noRoof = noHouse || (!house?.roof && t('Zuerst eine Dachform wählen', 'Choose a roof type first'));
  const onTop = (k: DrawTool, icon: string, label: string, hint: string, big?: boolean) => ({ ...draws(k, icon, label, hint, big), off: noRoof });
  const solarPlan = (part: string) => { setStorey(house!.storeys.length); setView('floor'); select('solar'); setPanels((p) => ({ ...p, right: true })); setTimeout(() => { const el = document.querySelector<HTMLElement>(`.fold[data-id="${part}"]`); el?.querySelector<HTMLButtonElement>('h3 button[aria-expanded="false"]')?.click(); el?.scrollIntoView({ block: 'start' }); }, 150); };
  const roofing: RibbonTab = { id: 'roof', label: t('Dach und Solar', 'Roof and solar'), groups: [
    { label: t('Dachform', 'Roof type'), items: ROOF_TYPES.map((x): Command => ({ icon: `roof-${x}`, label: ROOF_TYPE[x][lang === 'de' ? 0 : 1].replace(/ roof$/, ''), big: true, on: house?.roof?.type === x, off: noHouse || anyRoom, hint: t('Setzt diese Dachform mit üblichen Startwerten. Maße rechts ändern.', 'Sets this roof type with usual starting values. Change the sizes on the right.'), run: () => { change(setRoof(design, x)); setStorey(house!.storeys.length); select('roof'); setPanels((p) => ({ ...p, right: true })); } })) },
    { label: t('Dachansicht', 'Roof view'), items: [
      { icon: 'floor', label: t('Dachplan', 'Roof plan'), off: noRoof, on: view === 'floor' && storey === house?.storeys.length, run: () => { setStorey(house!.storeys.length); setView('floor'); } },
      { icon: 'house', label: t('Dach in 3D', 'Roof in 3D'), off: noRoof, on: vis.only === house?.storeys.length && view !== 'floor', run: () => { setVis({ only: house!.storeys.length }); to3d(); } },
      { icon: 'params', label: t('Maße, Tragwerk', 'Sizes, structure'), off: noRoof, run: () => { select('roof'); setPanels((p) => ({ ...p, right: true })); } },
      { ...flag('cover', 'glass', t('Deckung geschlossen', 'Solid covering')), hint: t('Dachdeckung in 3D deckend statt durchsichtig', 'Roof covering solid in 3D instead of see-through') }] },
    { label: t('Dacheinbauten', 'Roof fittings'), items: [onTop('roofWindow', 'pane', t('Dachfenster', 'Roof window'), t('In den Dachplan klicken', 'Click in the roof plan')), onTop('chimney', 'chimney', t('Schornstein', 'Chimney'), t('In den Dachplan klicken', 'Click in the roof plan')), onTop('vent', 'shaft', t('Dunstrohr', 'Vent pipe'), t('In den Dachplan klicken', 'Click in the roof plan'))] },
    { label: t('Technik auf dem Dach', 'Equipment on the roof'), items: [{ icon: 'p22', label: t('Dach belegen', 'Lay out the roof'), big: true, on: selected === 'roofplant', off: noRoof || (house?.roof?.type !== 'flat' && t('Braucht ein Flachdach', 'Needs a flat roof')), hint: t('Wärmepumpen, Lüftungsgerät, PV und Kollektoren auf das Flachdach setzen, mit Laufwegen und Leitungen durch den Schacht', 'Put heat pumps, air handling unit, PV and collectors on the flat roof, with walkways and pipes through the shaft'), run: () => { setStorey(house!.storeys.length); setView('floor'); select('roofplant'); setPanels((p) => ({ ...p, right: true })); } }] },
    { label: t('Solarfelder', 'Solar fields'), fields: house?.roof && <SolarFields />, items: [onTop('pv', 'pv', t('Photovoltaik', 'Photovoltaics'), t('Reihen und Spalten wählen, dann in den Dachplan klicken', 'Choose rows and columns, then click in the roof plan'), true), onTop('thermal', 'p19', t('Solarthermie', 'Solar thermal'), t('Reihen und Spalten wählen, dann in den Dachplan klicken', 'Choose rows and columns, then click in the roof plan'), true)] },
    { label: t('Solarplanung', 'Solar planning'), items: [
      { icon: 'sunpath', label: t('Standort und Sonne', 'Location and sun'), big: true, off: noRoof, on: selected === 'solar', hint: t('Breite und Länge, Sonnenlauf, beste Neigung und Richtung auf beiden Halbkugeln', 'Latitude and longitude, path of the sun, best tilt and direction in both hemispheres'), run: () => solarPlan('site') },
      { icon: 'laying', label: t('Automatisch verlegen', 'Automatic layout'), big: true, off: noRoof, hint: t('Belegt eine Dachfläche oder alle geeigneten mit Modulen oder Kollektoren', 'Lays modules or collectors on one slope or on all suitable ones'), run: () => solarPlan('laying') },
      { icon: 'pvstring', label: t('PV-Stränge', 'PV strings'), off: noRoof || (!house?.roof?.solar.some((x) => x.kind === 'pv') && t('Zuerst PV-Module verlegen', 'Lay PV modules first')), hint: t('Module je Strang aus den Spannungen von Modul und Wechselrichter', 'Modules per string from the voltages of module and inverter'), run: () => solarPlan('strings') }] },
    { label: t('Solarkreis', 'Solar circuit'), items: [
      { icon: 'solarloop', label: t('Mit Speicher verbinden', 'Connect to tank'), big: true, on: selected === LOOP_ID, off: noRoof || (!house?.solarLoop && ((!house?.roof?.solar.some((x) => x.kind === 'thermal') && t('Zuerst Solarthermie auf das Dach setzen', 'Place solar thermal on the roof first')) || (!tanksOf(design).length && t('Zuerst einen Speicher in einen Raum setzen', 'Place a hot water tank in a room first')) || (!house?.shaft && t('Zuerst einen Schacht setzen', 'Place a shaft first')))), hint: t('Leitungen vom Kollektor durch den Schacht zum Trinkwarmwasser-Speicher, mit Solarstation, Nennweite und Druckverlust', 'Pipes from the collectors through the shaft to the hot water tank, with solar station, nominal size and pressure loss'), run: () => { if (!house!.solarLoop) change(setLoop(design, newLoop(tanksOf(design)[0]!.id))); select(LOOP_ID); setPanels((p) => ({ ...p, right: true })); } }] },
    { label: t('Kollisionsprüfung', 'Clash test'), items: [test('roof', 'roof-gable', t('Dach prüfen', 'Test the roof'), t('Rohre, Bauteile und Geräte gegen Sparren, Pfetten und Deckung; Solarfelder gegen Rand, Dachfenster und einander', 'Pipes, components and appliances against rafters, purlins and covering; solar fields against edge, roof windows and each other')),
      { icon: 'params', label: t('Ergebnis', 'Results'), run: () => { setBottomTab('clashes'); setPanels((p) => ({ ...p, bottom: true })); } }] },
  ] };
  // ---- Selecting and moving: on the start tab, on the tab Modify and in the right-click menu ----
  const selectAll: Command = { icon: 'all', label: t('Alles auswählen', 'Select all'), key: t('Strg+A', 'Ctrl+A'), hint: t('Alle Bauteile, Produkte und Objekte des Gebäudes', 'All components, products and objects of the building'), run: () => pick(everything()) };
  const deselect: Command = { icon: 'clear', label: t('Aufheben', 'Deselect'), off: !picked.length && t('Nichts gewählt', 'Nothing selected'), run: () => pick([]) };
  const byWindow: Command = { icon: 'window', label: t('Fenster', 'Window'), on: tool === 'window', hint: t('Mehrere Objekte: Fenster nach rechts nimmt ganz Umschlossenes, nach links auch Berührtes', 'Several objects: a window to the right takes what is fully inside, to the left also what it touches'), run: () => setTool(tool === 'window' ? null : 'window') };
  const lines = new Set(picked.map((id) => sol.net.components.get(id)).filter((x) => x).map((x) => x!.circuit));
  const alike = (by: 'type' | 'product' | 'size', icon: string, label: string, hint: string): Command => {
    const l = picked.length ? similar(traits, picked, by) : [];
    const known = picked.some((id) => traits.get(id)?.[by]);
    return { icon, label: l.length > picked.length ? `${label} (${l.length})` : label, hint, off: !picked.length ? t('Zuerst ein Objekt wählen', 'Select an object first') : !known ? t('Die Auswahl hat dazu keine Angabe', 'The selection states none') : l.length === picked.length && t('Es gibt keine weiteren', 'There are no others'), run: () => pick(l) };
  };
  const likeType = alike('type', 'same', t('Ähnliche auswählen', 'Select similar'), t('Alle Objekte derselben Art, z. B. alle Pumpen oder alle Fenster, in allen Geschossen', 'All objects of the same type, e.g. all pumps or all windows, on all storeys'));
  const likeProduct = alike('product', 'product', t('Gleiches Produkt', 'Same product'), t('Alle Objekte mit demselben Produkt', 'All objects with the same product'));
  const likeSize = alike('size', 'grid', t('Gleiche Art und Größe', 'Same type and size'), t('Gleiche Art mit derselben Nennweite oder denselben Maßen', 'Same type with the same nominal size or dimensions'));
  const wholeCircuit: Command = { icon: 'group', label: t('Ganzer Kreis', 'Whole circuit'), off: !lines.size && t('Zuerst ein Bauteil des Kreises wählen', 'Select a component of the circuit first'), hint: t('Alle Bauteile im selben Heizkreis oder Erzeugerkreis', 'All components in the same heating or generator circuit'), run: () => pick([...picked, ...[...sol.net.components.values()].filter((x) => lines.has(x.circuit) && sol.geo.spots.has(x.id) && !x.kind.startsWith('header') && !picked.includes(x.id)).map((x) => x.id)]) };
  const dragging: Command = { icon: 'move', label: t('Ziehen verschiebt', 'Drag moves'), big: true, on: snap.drag, hint: t('Objekt in 3D ziehen und ablegen. Mit Umschalt nur hoch und runter. Aus: Ziehen dreht die Ansicht.', 'Drag an object in 3D and drop it. With Shift only up and down. Off: dragging turns the view.'), run: () => setSnap({ ...snap, drag: !snap.drag }) };
  const quarter: Command = { icon: 'turn', label: t('90° rechts drehen', 'Turn 90° right'), key: 'R', off: none, hint: t('Im Uhrzeigersinn, von oben gesehen, um die Mitte der Auswahl', 'Clockwise, seen from above, around the centre of the selection'), run: () => onBoth(movable, (d) => turn(d, movable)) };
  const quarterBack: Command = { icon: 'turnback', label: t('90° links drehen', 'Turn 90° left'), key: '⇧R', off: none, hint: t('Gegen den Uhrzeigersinn, von oben gesehen, um die Mitte der Auswahl', 'Anticlockwise, seen from above, around the centre of the selection'), run: () => onBoth(movable, (d) => turn(d, movable, -90)) };
  const byAngle: Command = { icon: 'angle', label: t('Um Winkel drehen …', 'Rotate by angle …'), on: form === 'turn', off: none, hint: t('Rechts oder links herum, mit eigenem Wert', 'Clockwise or anticlockwise, with your own value'), run: () => setForm(form === 'turn' ? null : 'turn') };
  const tipping: Command = { icon: 'tilt', label: t('90° kippen', 'Tilt 90°'), key: 'K', off: !tiltable.length && t('Nur Bauteile auf einer Leitung', 'Components on a pipe only'), hint: t('Zwischen waagerechtem und senkrechtem Einbau', 'Between level and upright installation'), run: () => change(tilt(design, sol.geo, tiltable)) };
  const joining: Command = { icon: 'connect', label: t('Verbinden', 'Connect'), off: picked.length < 2 && t('Zuerst zwei oder mehr Bauteile wählen, zum Beispiel mit Strg und rechter Maustaste', 'Select two or more components first, for example with Ctrl and the right mouse button'),
    hint: t('Legt Rohre zwischen passende Anschlüsse der gewählten Bauteile, in der Reihenfolge der Auswahl', 'Lays pipes between matching connections of the selected components, in the order of selection'), run: () => {
      const r = connect(design, sol.net, sol.geo, sol.sizes, picked, (n) => `${t('Verbindung', 'Connection')} ${n}`);
      if ('why' in r) { setToast({ bad: true, text: r.why === 'circuit' ? t('Diese Bauteile verbindet schon ihr Heizkreis.', 'Their circuit already connects these components.') : r.why === 'few' ? t('Nur Bauteile, Produkte und Leitungen im Raum lassen sich verbinden.', 'Only components, products and pipes in the room can be connected.') : t('Kein freier passender Anschluss, oder die Bauteile sind schon verbunden.', 'No suitable free connection, or the components are already connected.') }); return; }
      change(r.design); pick(r.ids);
      setToast({ bad: false, text: `${t(`${r.ids.length} ${r.ids.length === 1 ? 'Rohr' : 'Rohre'} verlegt.`, `${r.ids.length} ${r.ids.length === 1 ? 'pipe' : 'pipes'} laid.`)}${r.assumed ? ` ${t('Mindestens ein Anschlusspunkt ist angenommen, weil die Produktdaten ihn nicht nennen.', 'At least one connection point is assumed because the product data do not state it.')}` : ''} ${t('Anschluss, System und Nennweite rechts prüfen. Rückgängig mit Strg+Z.', 'Check connection, system and size on the right. Undo with Ctrl+Z.')}` });
    } };
  const back: Command = { icon: 'auto', label: t('Automatische Lage', 'Automatic position'), off: !own.length && t('In der Auswahl ist nichts von Hand gesetzt', 'Nothing in the selection was placed by hand'), run: () => change(automatic(design, own)) };
  const byValue: Command = { icon: 'move', label: t('Um Wert verschieben …', 'Move by distance …'), off: none, run: () => setForm('move') };
  const steps = [0.01, 0.05, 0.1, 0.25, 0.5, 1];
  const modify: RibbonTab = { id: 'modify', label: t('Ändern', 'Modify'), groups: [
    { label: t('Auswahl', 'Selection'), items: [
      { icon: 'pointer', label: t('Klicken', 'Click'), big: true, on: !tool && !placing && !vis.measure, hint: t('Anklicken wählt, Strg+Klick oder Strg+Rechtsklick nimmt dazu', 'Click selects, Ctrl+click or Ctrl+right-click adds'), run: () => { place(null); setToolState(null); setVis({ measure: false }); } },
      byWindow,
      { icon: 'all', label: t('Alle freien', 'All free'), off: !design.free?.length && t('Noch keine freien Produkte im Raum', 'No free products in the room yet'), run: () => pick(design.free!.map((x) => x.id)) },
      likeType, likeProduct,
      selectAll, wholeCircuit,
      deselect] },
    { label: t('Ziehen und Ablegen', 'Drag and drop'), items: [dragging] },
    { label: t('Fang', 'Snap'), items: [catchTo('objects', 'magnet', t('Objekte', 'Objects')), catchTo('walls', 'wall', t('Wände', 'Walls')), catchTo('grid', 'grid', t('Raster', 'Grid'))], fields:
      <label className="snapstep">{t('Weite', 'Step')} <select aria-label={t('Rasterweite', 'Grid step')} value={snap.step} onChange={(e) => setSnap({ ...snap, grid: true, step: Number(e.target.value) })}>{steps.map((s) => <option key={s} value={s}>{s.toLocaleString(lang)} m</option>)}</select></label> },
    { label: t('Position', 'Position'), items: [
      { icon: 'points', label: t('Punkt auf Punkt', 'Point to point'), big: true, on: tool === 'points', off: none, hint: t('Zwei Punkte wählen: Ecken, Kantenmitten und Flächenmitten werden gefangen', 'Pick two points: corners, edge centres and face centres snap'), run: () => setTool(tool === 'points' ? null : 'points') },
      { icon: 'move', label: t('Um Wert', 'By distance'), on: form === 'move', off: none, run: () => setForm(form === 'move' ? null : 'move') },
      quarter, quarterBack, byAngle, tipping, spaced, back] },
    { label: t('Ausrichten am ersten Objekt', 'Align with the first object'), items: [
      line(0, 'min', 'aleft', t('Links', 'Left')), line(0, 'mid', 'amidx', t('Mitte längs', 'Centre x')), line(0, 'max', 'aright', t('Rechts', 'Right')),
      line(1, 'min', 'aback', t('Hinten', 'Back')), line(1, 'mid', 'amidy', t('Mitte quer', 'Centre y')), line(1, 'max', 'afront', t('Vorne', 'Front')),
      line(2, 'max', 'aback', t('Oben', 'Top')), line(2, 'mid', 'amidy', t('Mitte hoch', 'Centre z')), line(2, 'min', 'afront', t('Unten', 'Bottom')),
      spread(0, 'spreadx', t('Verteilen längs', 'Spread x')), spread(1, 'spready', t('Verteilen quer', 'Spread y')), spread(2, 'spreadz', t('Verteilen hoch', 'Spread z'))] },
    { label: t('Vervielfältigen', 'Repeat'), items: [
      { icon: 'array', label: t('Array', 'Array'), on: form === 'array', off: noCopy, hint: t('Reihen, Spalten, Ebenen oder Kreis', 'Rows, columns, layers or circle'), run: () => setForm(form === 'array' ? null : 'array') },
      { icon: 'mirror', label: t('Symmetrie', 'Symmetry'), on: form === 'mirror', off: noCopy, hint: t('An einer Ebene spiegeln', 'Mirror at a plane'), run: () => setForm(form === 'mirror' ? null : 'mirror') },
      { icon: 'mirrorline', label: t('Spiegeln', 'Mirror'), on: tool === 'mirror', off: noCopy, hint: t('Spiegellinie mit zwei Klicks zeichnen. Mit Strg beim zweiten Klick bleibt kein Original.', 'Draw the mirror line with two clicks. Hold Ctrl on the second click to move the original.'), run: () => setTool(tool === 'mirror' ? null : 'mirror') }] },
    { label: t('Verbinden', 'Connect'), items: [{ ...joining, big: true }] },
    { label: t('Gruppen', 'Groups'), items: [
      { icon: 'group', label: t('Gruppe', 'Group'), off: apart || (!!around && t('Die Auswahl liegt schon in einer Gruppe: Untergruppe verwenden', 'The selection is inside a group: use Subgroup')), hint: t('Zusammen auswählen und verschieben', 'Select and move together'), run: () => join('group', t('Gruppe', 'Group')) },
      { icon: 'subgroup', label: t('Untergruppe', 'Subgroup'), off: apart || (!around && t('Zuerst Teile innerhalb einer Gruppe wählen', 'Select parts inside a group first')), run: () => join('group', t('Untergruppe', 'Subgroup')) },
      { icon: 'bundle', label: t('Bündel', 'Bundle'), off: apart || (groupable.some((x) => !loners.includes(x)) && t('Ein Bündel nimmt nur freie Produkte auf: Gruppe verwenden', 'A bundle holds free products only: use Group')), hint: t('Feste Einheit: die Teile lassen sich nicht einzeln verschieben', 'Fixed unit: its parts cannot be moved one by one'), run: () => join('bundle', t('Bündel', 'Bundle')) },
      { icon: 'ungroup', label: t('Auflösen', 'Dissolve'), off: !group && t('Zuerst eine Gruppe oder ein Bündel wählen', 'Select a group or bundle first'), run: () => group && change(dissolve(design, group.id)) },
      { icon: 'pleft', label: t('Liste', 'List'), hint: t('Alle Gruppen und freien Produkte links zeigen', 'Show all groups and free products on the left'), run: () => { setLeftTab('groups'); setPanels((p) => ({ ...p, left: true })); } }] },
  ] };
  const ribbon: RibbonTab[] = [
    { id: 'start', label: t('Start', 'Home'), groups: [
      { label: t('Datei', 'File'), items: [c.new, c.open, c.save,
        { icon: 'backup', label: t('Jetzt sichern', 'Back up now'), off: stored !== 'yes' && t('Hier kann nichts gespeichert werden', 'Nothing can be stored here'), run: () => { backUp('manual').then(() => setToast({ text: t('Sicherung angelegt.', 'Backup made.'), bad: false })).catch(() => setToast({ text: t('Die Sicherung hat nicht geklappt. Der Speicher ist voll oder gesperrt.', 'The backup failed. The storage is full or blocked.'), bad: true })); } },
        { icon: 'data', label: t('Sicherungen, Projekte', 'Backups, projects'), run: () => setSaving(true) }, cleaner] }, { label: t('Bearbeiten', 'Edit'), items: [c.undo, c.redo, c.del] },
      { label: t('Auswahl und Lage', 'Selection and position'), items: [selectAll, byWindow, deselect, { ...dragging, big: false }, quarter, byValue, byAngle] }, levels,
      { label: t('Ansicht', 'View'), items: [c.schema, ...(house ? [c.floor] : []), c.fit, ...cameras] }, { label: t('Darstellung', 'Display'), items: shades },
    ] },
    { id: 'insert', label: t('Einfügen', 'Insert'), groups: [
      { label: t('Produkt', 'Product'), items: [c.main, c.data, c.insert] },
      ...GROUPS.map(([g, de, en]) => ({ label: `${t(de, en)}, VDI 3805 ${t('Blatt', 'part')}`, items: PARTS.filter((x) => x.group === g && (!x.rare || inDb.has(x.no))).map((x) => partButton(x.no, x[lang])) })),
      ...(other.length ? [{ label: t('Weitere Blätter', 'Other parts'), items: other.map((no) => ({ ...partButton(no, ''), icon: 'product' })) }] : []),
    ] },
    building,
    roofing, services, climate, traying, safety, electrical, curves,
    modify,
    { id: 'vdi', label: 'VDI 3805', groups: [
      { label: t('Daten', 'Data'), items: [c.main, c.data,
        { icon: 'search', label: t('Produkte suchen', 'Find products'), big: true, run: () => { setLeftTab('products'); setPanels((p) => ({ ...p, left: true })); } },
        { icon: 'product', label: t('Produktansicht', 'Product view'), big: true, off: !product?.shape && t('Zuerst ein Bauteil mit Produktgeometrie wählen', 'Select a component with product geometry first'), run: () => product && show(product) }] },
      { label: t('Katalog- und Produktauswahl', 'Catalogue and product selection'), fields: <ChoiceFields />, items: [
        { icon: 'insert', label: t('Produkt auswählen', 'Select product'), big: true, hint: products ? `${choices.count.toLocaleString(lang)} ${t('Varianten in dieser Auswahl', 'variants in this selection')}` : t('Fragt zuerst nach der Produktdatenbank', 'Asks for the product database first'), run: browseChoice },
        { icon: 'clear', label: t('Auswahl aufheben', 'Clear selection'), big: true, off: !(choice.maker || choice.file || choice.part) && t('Keine Auswahl gesetzt', 'Nothing is selected'), run: () => setChoice(ALL) }] },
      { label: t('Darstellung', 'Level of detail'), items: levels.items },
      { label: t('Anzeigen', 'Show'), items: [flag('ports', 'ports', t('Anschlüsse [970.01]', 'Connections [970.01]')), flag('colours', 'colours', t('Herstellerfarben', 'Manufacturer colours'))] },
    ] },
    { id: 'io', label: t('Import / Export', 'Import / Export'), groups: [
      { label: t('Öffnen', 'Open'), items: [c.data, { ...c.open, label: t('Projekt öffnen', 'Open project') }] },
      { label: t('Zeichnung als Layout', 'Drawing as layout'), items: [importDrawing, manageDrawings, { ...importDrawing, icon: 'revit', big: false, label: t('Aus Revit', 'From Revit'), hint: t('RVT-Datei wählen: zeigt ihre Version und den Weg über IFC oder DWG', 'Choose an RVT file: shows its version and the way through IFC or DWG') }] },
      { label: t('Austausch', 'Exchange'), items: [{ ...cleaner, big: true }, exporter('ifc', true), exporter('dxf'), exporter('dwg'), exporter('svg'), exporter('project')] },
      { label: t('PDF und Druck', 'PDF and print'), items: [makeSheets, printer] },
      { label: t('Präsentation', 'Presentation'), items: [render, walker, slides] },
      { label: t('CAD, 3D-Modell', 'CAD, 3D model'), items: [exporter('dxf3d', true), exporter('dwg3d'), exporter('stl'), exporter('obj')] },
      ...(house ? [{ label: t('CAD, Grundrisse', 'CAD, floor plans'), items: [exporter('plansdwg', true), exporter('plans'), exporter('plansvg')] }] : []),
      { label: t('Auswertung', 'Reports'), items: [{ ...exporter('report', true), label: t('Bericht', 'Report') }, exporter('bom'), exporter('sections'), ...(sol.devices.length ? [exporter('controls')] : []), ...(house?.services?.runs.length ? [exporter('runs'), exporter('hangers'), exporter('trays')] : []), ...(house?.fixtures?.some((x) => isRoomAc(x.kind)) ? [exporter('ac')] : []), ...(house?.fire ? [exporter('escape')] : []), ...(house?.storeys.some((s) => s.openings.length) ? [exporter('openings')] : []), ...(house?.fixtures?.length ? [exporter('circuits'), exporter('points')] : []),
        { icon: 'info', label: t('Zusammenfassung', 'Summary'), big: true, run: () => { setBottomTab('summary'); setPanels((p) => ({ ...p, bottom: true })); } }] },
    ] },
    { id: 'measure', label: t('Messen', 'Measure'), groups: [
      { label: t('Abstand', 'Distance'), items: [c.measure,
        { icon: 'between', label: t('Objekt–Objekt', 'Object to object'), big: true, on: tool === 'objects', hint: t('Zwei Objekte anklicken, auch Wand oder Boden', 'Click two objects, also a wall or the floor'), run: () => setTool(tool === 'objects' ? null : 'objects') },
        { icon: 'dims', label: t('Auswahl bemaßen', 'Dimension selection'), off: apart, hint: t('Maße zwischen den gewählten Objekten, in der Reihenfolge der Auswahl', 'Dimensions between the selected objects, in the order of selection'), run: addDims },
        { icon: 'pin', label: t('Maße behalten', 'Keep dimensions'), on: dim.keep, hint: t('Gemessene Abstände bleiben als Maß im Projekt', 'Measured distances stay in the project as dimensions'), run: () => setDim({ keep: !dim.keep }) },
        spaced] },
      { label: t('Maße', 'Dimensions'), fields: <DimFields />, items: [
        { icon: 'dims', label: t('Anzeigen', 'Show'), on: dim.show, run: () => setDim({ show: !dim.show }) },
        { icon: 'text', label: t('Große Schrift', 'Large text'), on: dim.large, run: () => setDim({ large: !dim.large }) },
        { icon: 'del', label: t('Alle löschen', 'Delete all'), off: !design.dimensions?.length && t('Keine Maße im Projekt', 'No dimensions in the project'), run: () => change(removeDimensions(design)) }] },
      { label: t('Messraster', 'Measuring grid'), fields: <GridFields />, items: [flag('grid', 'grid', t('Boden', 'Floor')), flag('gridBack', 'grid', t('Rückwand', 'Back wall')), flag('gridLeft', 'grid', t('Linke Wand', 'Left wall'))] },
      { label: t('Räume', 'Spaces'), items: [
        { ...flag('envelopes', 'glass', t('Hüllkörper', 'Envelopes')), hint: t('Hüllkörper, mit denen Abstände und Kollisionen gerechnet werden', 'Envelopes used for distances and clashes') },
        { ...allSpaces, label: t('Freiräume', 'Clear spaces'), on: vis.spaces, hint: t('Bedien-, Montage-, Einbring- und Produkträume nach VDI 3805 und eigene Freiräume', 'Service, mounting, delivery and product spaces of VDI 3805, and own clear spaces') },
        enterSpace] },
      { label: t('Kollisionsprüfung', 'Clash test'), fields: <ClashFields />, items: [
        test('openings', 'door', t('Türen und Fenster', 'Doors and windows'), t('Die Öffnung und der Bereich davor bleiben frei. Tiefe unten im Register Kollisionen, gezeichnet mit „Freiräume“.', 'The opening and the area in front of it stay free. Depth in the tab Clashes below, drawn with “Clear spaces”.')), test('hard', 'hard', t('Hart', 'Hard'), t('Körper, die sich überschneiden', 'Bodies that overlap')), test('soft', 'soft', t('Weich', 'Soft'), t('Körper, die näher als der Mindestabstand sind', 'Bodies closer than the minimum distance')), test('space', 'space', t('Freiraum', 'Space'), t('Körper im Freiraum eines anderen Objekts', 'Bodies in the clear space of another object')),
        test('roof', 'roof-gable', t('Dach', 'Roof'), t('Dachtragwerk, Deckung, Solarfelder und Dacheinbauten', 'Roof structure, covering, solar fields and roof fittings')),
        { icon: 'params', label: t('Parameter, Ergebnis', 'Parameters, results'), big: true, on: panels.bottom && bottomTab === 'clashes', run: () => { setBottomTab('clashes'); setPanels((p) => ({ ...p, bottom: true })); } }] },
    ] },
    { id: 'view', label: t('Ansicht', 'View'), groups: [
      { label: t('Kamera', 'Camera'), items: [c.fit, ...cameras, c.zoomIn, c.zoomOut] }, { label: t('Visualisierung', 'Visual style'), items: shades },
      { label: t('Drehen', 'Turn'), items: [flag('orbit', 'orbit', 'Orbit'), flag('spin', 'spin', t('Automatisch', 'Automatic'))] },
      { label: t('Anzeigen', 'Show'), items: [flag('insulation', 'insulation', t('Dämmung', 'Insulation')), flag('structure', 'structure', t('Baukörper', 'Structure')), flag('grid', 'grid', t('Messraster', 'Measuring grid'))] },
      { label: t('Bedien-, Montage- und Wartungsräume', 'Service, mounting and maintenance areas'), items: spaceItems },
      colourGroup,
      { label: t('Fenster', 'Panels'), items: [panel('left', 'pleft', t('Anlage und Produkte', 'System and products')), panel('right', 'pright', t('Eigenschaften', 'Properties')), panel('bottom', 'pbottom', t('Unteres Fenster', 'Bottom panel'))] },
      themeGroup,
    ] },
    { id: 'settings', label: t('Einstellungen', 'Settings'), groups: [{ label: t('Sprache', 'Language'), items: [c.language] }, themeGroup, colourGroup] },
    { id: 'help', label: t('Hilfe', 'Help'), groups: [{ label: t('Hilfe', 'Help'), items: [{ icon: 'manual', label: t('Handbuch', 'Manual'), key: 'F1', big: true, on: help === 'manual', run: () => openManual('start') }, ...(hasChm ? [{ icon: 'chm', label: t('Hilfedatei (.chm)', 'Help file (.chm)'), big: true, run: () => { window.open(chm(lang)); } }] : []), { icon: 'keys', label: t('Tastenkürzel', 'Shortcuts'), big: true, run: () => setHelp('keys') }, { icon: 'info', label: t('Über', 'About'), big: true, run: () => setHelp('about') }] }] },
  ];
  // ---- Right mouse button ----
  /** Opens the menu. An object under the pointer that is not selected yet becomes the selection. */
  const menuAt = (x: number, y: number, id: string | null, add = false) => {
    // With Ctrl the right button collects objects and the menu stays closed; the next right click opens it for all of them.
    if (add) { if (id) pick(toggle(design, id, picked)); return; }
    if (id && !picked.includes(id)) pick(clickSelects(design, id, []));
    setMenu({ x, y });
  };
  const comp = selected ? sol.net.components.get(selected) : undefined;
  const k2 = lang === 'de' ? 0 : 1;
  /** Selected objects that can take the same product: one, or several of a kind. */
  const same = picked.map((id) => sol.net.components.get(id) ?? design.free?.find((x) => x.id === id));
  const kinOf = (x: typeof same[number]) => (!x ? '' : 'product' in x ? `part ${x.product.part}` : x.kind === 'consumer' ? design.circuits.find((q) => q.id === x.circuit)?.type : x.kind);
  const takes = same.length > 0 && same.every((x) => x) && new Set(same.map(kinOf)).size === 1 && !['tee', 'bypassTee'].includes(String(kinOf(same[0])));
  const fields = picked.map((id) => sol.devices.find((x) => x.id === id));
  /** A field device, or the first of several of the same kind. */
  const device = fields.length && fields.every((x) => x && x.kind === fields[0]!.kind) ? fields[0] : undefined;
  const hasProduct = picked.some((id) => design.overrides[id]?.product);
  const oldPart = product?.part ?? twin?.part;
  const replace: Command = {
    icon: 'swap', key: 'T', label: hasProduct || twin ? t('Produkt tauschen …', 'Replace product …') : t('Produkt zuordnen …', 'Assign product …'),
    off: !takes && !device && (picked.length > 1 ? t('Die gewählten Objekte sind nicht gleichartig', 'The selected objects are not of the same kind') : t('Zuerst ein Bauteil oder Produkt wählen', 'Select a component or product first')),
    run: () => browse(oldPart ?? (device ? (/actuator|head|motor/i.test(device.kind) ? 24 : 99) : (() => { const x = same[0]!; return 'product' in x ? x.product.part : objectOf(design, x).part ?? -1; })()), picked),
  };
  const locked = !!selected && kindLocked(design, selected) && t('Zuerst das zugeordnete Produkt entfernen, es gehört zum jetzigen Typ', 'Remove the assigned product first, it belongs to the present type');
  const GEN = { heatpump: t('Wärmepumpe', 'Heat pump'), boiler: t('Heizkessel', 'Boiler'), districtHx: t('Fernwärmeübergabe', 'District heating') };
  const types: Command[] = comp?.kind === 'generator' ? (Object.keys(GEN) as (keyof typeof GEN)[]).map((g) => ({ icon: g === 'heatpump' ? 'p22' : g === 'boiler' ? 'p3' : 'p11', label: GEN[g], on: design.plant.generatorType === g, run: () => { if (design.plant.generatorType !== g) change({ ...design, plant: { ...design.plant, generatorType: g, generatorName: GEN[g] } }); } }))
    : comp?.chainItem ? INSERTABLE.map((x) => ({ icon: x === 'pump' ? 'p4' : 'p2', label: KIND[x][k2], on: comp.kind === x, run: () => { const r = changeKind(design, sol.net, comp.id, x); if (r) { change(r.design); if (r.dropped.length) setToast({ text: t(`Typ geändert. Eigene Werte des alten Typs entfernt: ${r.dropped.join(', ')}. Rückgängig mit Strg+Z.`, `Type changed. Own values of the old type removed: ${r.dropped.join(', ')}. Undo with Ctrl+Z.`), bad: false }); } } })) : [];
  const menuTitle = picked.length > 1 ? t(`${picked.length} Objekte gewählt`, `${picked.length} objects selected`) : selected ? (twin ? fullName(twin) : selected && device ? device.tag : nameOf(sol, selected, lang)) : '';
  const menuItems: MenuItem[] = [
    ...(picked.length > 1 ? [joining, null] : []),
    ...(picked.length ? [replace,
      ...(types.length ? [{ icon: 'types', label: t('Typ ändern', 'Change type'), items: types, off: locked }] : []),
      ...(hasProduct ? [{ icon: 'clear', label: t('Produktzuordnung entfernen', 'Remove assigned product'), run: () => change(picked.reduce((d, id) => (d.overrides[id]?.product ? setOverride(d, id, { product: undefined }) : d), design)) }] : []),
      ...((twin ?? product)?.shape ? [{ icon: 'product', label: t('Produktansicht', 'Product view'), run: () => show((twin ?? product)!) }] : []),
      { icon: 'pright', label: t('Eigenschaften', 'Properties'), run: () => setPanels((p) => ({ ...p, right: true })) },
      { ...c.del, on: undefined }, null,
      ...(movable.length ? [{ icon: 'move', label: t('Verschieben und drehen', 'Move and rotate'), items: [byValue, { icon: 'points', label: t('Punkt auf Punkt', 'Point to point'), run: () => setTool('points') }, quarter, quarterBack, byAngle, tipping, back] }] : [])] satisfies MenuItem[] : []),
    ...(picked.length ? [likeType] : []), selectAll,
    { icon: 'window', label: t('Weitere Auswahl', 'More selection'), items: [...(picked.length ? [likeProduct, likeSize, wholeCircuit] : []), byWindow, deselect] },
    null,
    ...(comp && (['pump', 'mix3', 'zoneValve', 'balancing', 'relief'].includes(comp.kind) || (comp.circuit && comp.kind === 'consumer')) ? [{ icon: 'hcurve', label: t('Kennlinien und Einstellung', 'Curves and settings'), run: () => setCurveView({ tab: curveTabFor(comp.kind), id: comp.id }) }] : []),
    { icon: 'fine', label: t('Detailstufe', 'Level of detail'), items: [c.symbol, c.coarse, c.fine] },
    { icon: 'iso', label: t('Ansicht', 'View'), items: [cameras[cameras.length - 1]!, ...cameras.filter((x) => x !== c.zoom).slice(0, -1), c.schema, c.floor] },
    { icon: 'edges', label: t('Darstellung', 'Visual style'), items: shades },
    { icon: 'space', label: t('Freiräume', 'Clear areas'), items: picked.length ? [...spaceItems, enterSpace] : spaceItems },
    null,
    { ...c.zoomIn, run: () => zoomBy(1 / 1.4, menu ?? undefined) }, { ...c.zoomOut, run: () => zoomBy(1.4, menu ?? undefined) }, c.fit, c.zoom,
  ];
  const run = (x: Command) => { if (!x.off) x.run(); };
  const onKey = (e: KeyboardEvent) => {
    const mod = e.ctrlKey || e.metaKey;
    const k = e.key.toLowerCase();
    if (mod && e.key === 'F1') { e.preventDefault(); setFolded(!folded); return; }
    if (e.key === 'F1') { e.preventDefault(); openManual(chapterOf(document.querySelector<HTMLElement>('.rtabs [aria-selected=true]')?.dataset.tab ?? '')); return; }
    if (mod && k === 'p') { e.preventDefault(); if (!printing) run(printer); return; }
    if (mod && (k === 's' || k === 'o')) { e.preventDefault(); run(k === 's' ? c.save : c.open); return; }
    const beside = !!(e.target as Element).closest?.('.floating');
    if (e.key === 'Escape') {
      if (beside) return;
      // The first Escape ends a tool, a dialog or a drag, the next one clears the selection.
      const busy = armed || placing || draw || trace || tool || form || (help && help !== 'manual') || menu || vis.measure || e.defaultPrevented || (e.target as Element).closest?.('input, select, textarea') || document.querySelector('.modal');
      if (!busy && picked.length) pick([]);
      arm(null); setDrawState(null); setTraceState(null); setVis({ measure: false }); if (help !== 'manual') setHelp(null); setToolState(null); setFormState(null);
    }
    // A field without unsaved typing leaves undo to the design; the browser would only change the text of some field.
    if (mod && (k === 'z' || k === 'y') && !beside && (!help || help === 'manual') && !saving && !cleaning && !catalogue && (e.target as HTMLElement).closest('input[data-clean=true],select')) { e.preventDefault(); run(k === 'y' || e.shiftKey ? c.redo : c.undo); return; }
    if (e.altKey || (e.target as HTMLElement).closest('input:not([type=checkbox]):not([type=range]),select,textarea')) return;
    if (!mod && (k === 'g' || k === 'd')) { run(k === 'g' ? c.coarse : c.fine); return; }
    if (beside || (help && help !== 'manual') || saving || cleaning || office || catalogue) return;
    if (!mod && (k === '+' || k === '-')) { e.preventDefault(); run(k === '+' ? c.zoomIn : c.zoomOut); return; }
    if (menu) setMenu(null);
    if (!mod && k === 'r' && placing?.mode === 'room') { setPlacing({ ...placing, turns: ((placing.turns + (e.shiftKey ? 3 : 1)) % 4) as 0 | 1 | 2 | 3 }); return; }
    if (mod && k === 'a') { e.preventDefault(); (document.activeElement as HTMLElement | null)?.blur(); selectAll.run(); return; }
    if (mod) { if (k === 'z' || k === 'y') { e.preventDefault(); run(k === 'y' || e.shiftKey ? c.redo : c.undo); } return; }
    if (e.key === 'Delete') run(c.del);
    // Arrow keys move the selection by the grid step, with Shift by 1 cm.
    const upright = view === 'front' || view === 'back' || view === 'section' || view === 'left' || view === 'right';
    const side: Axis = view === 'left' || view === 'right' ? 1 : 0;
    const nudge = ({ ArrowLeft: [side, -1], ArrowRight: [side, 1], ArrowUp: upright ? [2, 1] : [1, -1], ArrowDown: upright ? [2, -1] : [1, 1], PageUp: [2, 1], PageDown: [2, -1] } as Record<string, [Axis, number]>)[e.key];
    if (nudge && movable.length && view !== 'schematic' && view !== 'floor' && !(e.target as HTMLElement).closest('[role=tablist],[role=separator],.scroll')) {
      e.preventDefault();
      const by: Box['min'] = [0, 0, 0];
      by[nudge[0]] = nudge[1] * (nudge[0] === side && (view === 'back' || view === 'right') ? -1 : 1) * (e.shiftKey ? 0.01 : snap.step);
      onBoth(movable, (d) => moveBy(d, movable, by));
      return;
    }
    if (k === 'r' && e.shiftKey) { run(quarterBack); return; }
    const hit = [c.fit, c.zoom, c.measure, c.insert, replace, quarter, tipping, ...cameras].find((x) => x.key?.toLowerCase() === k);
    // The key must not reach the search field of a window that opens.
    if (hit) { e.preventDefault(); run(hit); }
  };
  const keyRef = useRef(onKey);
  keyRef.current = onKey;
  useEffect(() => { const h = (e: KeyboardEvent) => keyRef.current(e); addEventListener('keydown', h); return () => removeEventListener('keydown', h); }, []);
  const closeOffice = useCallback(() => setOffice(false), []);
  const closeCleaning = useCallback(() => setCleaning(false), []);
  const closeSaving = useCallback(() => { setSaving(false); void folders.state().then((f) => setFolderOk(!f || f.ready)).catch(() => undefined); }, []);
  const closeInsert = useCallback(() => { setInsert(null); setTargets([]); }, []);
  // The project can change while the window is open; it closes when its objects are gone.
  const gone = insert !== null && targets.length > 0 && !targets.every((id) => sol.net.components.has(id) || sol.devices.some((x) => x.id === id) || project.design.free?.some((x) => x.id === id));
  useEffect(() => { if (gone) closeInsert(); }, [gone, closeInsert]);
  const closeCatalogue = useCallback(() => setCatalogue(false), []);
  const closeMenu = useCallback(() => setMenu(null), []);
  const closeProduct = useCallback(() => show(null), []);
  const shortcuts = [c.open, c.save, printer, c.undo, c.redo, c.del, selectAll, quarter, quarterBack, tipping, c.insert, { ...replace, label: t('Produkt tauschen oder zuordnen', 'Replace or assign product') }, c.coarse, c.fine, c.fit, c.zoomIn, c.zoomOut, ...cameras, c.measure].filter((x) => x.key);

  return (
    <Ctx.Provider value={{ trace, setTrace, drawings: openDrawings, curves: (id) => setCurveView({ tab: curveTabFor(sol.net.components.get(id)?.kind), id }), lang, t, project, sol, selected, select, picked, pick, movable, tool, setTool, form, setForm, snap, ghosts, setGhosts, change, setProject: setProjectState, armed, arm: (k) => { arm(k); if (k) setView('schematic'); }, products, asleep, loadPart, choice, choices, pickChoice, menuAt, zoomStep, reading: reading || (unpacking ? '…' : ''), vis, setVis, show, placing, place, dim, setDim, addDims, enterAreas, look, storey, setStorey, goPlan, draw, setDraw, drawing: { ...drawing, fallback }, setDrawing, plan: planShow, setPlan: setPlanShow }}>
      <div className="app" style={{ '--left': panels.left ? '290px' : '26px', '--right': panels.right ? `${wide}px` : '26px', '--bottom': panels.bottom ? (bottomTab === 'library' ? 'max(230px, 42vh)' : '230px') : '28px' } as React.CSSProperties} onDragOver={(e) => { if (e.dataTransfer.types.includes('Files')) e.preventDefault(); }} onDrop={(e) => { if (e.dataTransfer.files.length) { e.preventDefault(); const l = [...e.dataTransfer.files]; if (l.some((f) => /\.(dwg|dxf|ifc|rvt)$/i.test(f.name))) { setDropped(l); openDrawings(); } else void openDatabases(l); } }}>
        <header className="top">
          <strong className="brand">{APP_NAME}<small>powered by BIMDAS</small></strong>
          <input className="pname" aria-label={t('Projektname', 'Project name')} value={project.name} onChange={(e) => setProjectState({ ...project, name: e.target.value })} />
          <span className="spacer" />
          <button className={`saved${stored === 'no' || !folderOk ? ' bad' : ''}`} onClick={() => setSaving(true)} title={t('Sicherungen und Projekte öffnen', 'Open backups and projects')}>{stored === 'no' ? t('Wird hier nicht gespeichert', 'Not saved here') : !folderOk ? t('Gespeichert, aber Sicherungsordner nicht erreichbar', 'Saved, but backup folder not available') : savedAt ? `✓ ${t('Gespeichert', 'Saved')} ${savedAt.toLocaleTimeString(lang === 'de' ? 'de-DE' : 'en-GB', { hour: '2-digit', minute: '2-digit' })}` : t('Speichert …', 'Saving …')}</button>
        </header>
        <Ribbon tabs={ribbon} quick={[c.open, c.save, c.undo, c.redo]} collapsed={folded} setCollapsed={setFolded} />
        {panels.left ? <LeftPanel onHide={() => fold('left')} onOpen={() => file.current!.click()} onMain={() => setCatalogue(true)} tab={leftTab} setTab={setLeftTab} /> : <button className="strip left" aria-label={t('Linkes Fenster ausklappen', 'Expand the left panel')} onClick={() => fold('left')}><i>»</i><span>{t('Anlage und Produkte', 'System and products')}</span></button>}
        <main>
          <nav className="tabs" role="tablist">
            {([['schematic', t('Schema', 'Schematic')], ...(house ? [['floor', t('Grundriss', 'Floor plan')]] : []), ['persp', '3D'], ['iso', t('Isometrie', 'Isometric')], ['plan', house ? t('Von oben', 'From above') : t('Aufstellplan', 'Plan')], ['section', t('Schnitt', 'Section')]] as [View, string][]).map(([k, l]) => <button key={k} role="tab" aria-selected={view === k || (k === 'persp' && ['front', 'back', 'left', 'right', 'bottom'].includes(view))} onClick={() => setView(k)}>{l}</button>)}
          </nav>
          {view === 'schematic' && !sol.net.components.size ? <p className="muted" style={{ padding: 24 }}>{t('Dieses Gebäude hat keine Heizung. Ein Raum mit der Nutzung Technikraum oder ein Heizkreis bringt die Anlage und das Schema.', 'This building has no heating. A room used as plant room or a heating circuit adds the plant and the schematic.')}</p> : view === 'schematic' ? <SchematicView key={project.id} fit={fit} /> : view === 'floor' ? (house && <FloorPlan key={project.id} fit={fit} />) : <View3D preset={view} fit={fit} focus={focus} focusAt={focusAt} />}
        </main>
        {panels.right && <div className="grip" role="separator" aria-orientation="vertical" tabIndex={0} aria-label={t('Breite der Eigenschaften', 'Width of the properties')} aria-valuenow={wide} aria-valuemin={WIDE[0]} aria-valuemax={WIDE[1]}
          onPointerDown={(e) => e.currentTarget.setPointerCapture(e.pointerId)} onPointerMove={(e) => { if (e.currentTarget.hasPointerCapture(e.pointerId)) widen(innerWidth - e.clientX); }}
          onKeyDown={(e) => { const d = { ArrowLeft: 20, ArrowRight: -20 }[e.key]; if (d) { e.preventDefault(); widen(wide + d); } }} />}
        {panels.right ? <Properties onHide={() => fold('right')}>{!panels.bottom && <Powered />}</Properties> : <button className="strip right" aria-label={t('Rechtes Fenster ausklappen', 'Expand the right panel')} onClick={() => fold('right')}><i>«</i><span>{t('Eigenschaften', 'Properties')}</span></button>}
        {panels.bottom ? <div className="foot"><BottomPanel tab={bottomTab} setTab={setBottomTab} onHide={() => fold('bottom')} /><Powered /></div> : <button className="strip bottom" aria-label={t('Unteres Fenster ausklappen', 'Expand the bottom panel')} onClick={() => fold('bottom')}><i>▴</i><span>{t('Prüfung', 'Checks')}: {sol.issues.filter((x) => x.severity === 'error').length} {t('Fehler', 'errors')}, {sol.issues.filter((x) => x.severity === 'warning').length} {t('Warnungen', 'warnings')}</span></button>}
        {insert !== null && !gone && products && <InsertDialog part={insert} setPart={setInsert} targets={targets} onClose={closeInsert} />}
        {catalogue && <CatalogueDialog dbs={dbs} parts={active} inUse={inUse} setGroups={setGroups} single={single} kept={kept} busy={reading} unpacking={unpacking} add={(f) => void openDatabases(f, true)} remove={(f) => { setChoice(ALL); void setDbs(dbs.filter((d) => d.file !== f)); }} back={() => { setSingle(null); setChoice(ALL); }}
          save={(list) => save(`${list.length < dbs.length ? `${project.name.replace(/[^\p{L}\p{N}_-]+/gu, '_')}_${t('Produktgruppen', 'product-groups')}` : t('Hauptdatenbank', 'Main-database')}_${new Date().toISOString().slice(0, 10)}${FILE_END}`, new Blob(pieces(list.map((d) => d.part))), 'application/octet-stream')} onClose={closeCatalogue} />}
        {menu && <ContextMenu x={menu.x} y={menu.y} title={menuTitle} items={menuItems} onClose={closeMenu} />}
        {areaEntry && <AreasDialog apply={(d, uses) => { change(d); setVis({ spaces: true, spacesPicked: false, hideSpaces: vis.spaces ? vis.hideSpaces.filter((x) => !(uses as SpaceKind[]).includes(x)) : [] }); closeAreas(); toSpaces(); }} onClose={closeAreas} />}
        {layout && <DrawingsDialog first={layout.id} setFirst={(id) => setLayout((x) => x && { ...x, id })} ask={layout.ask} dropped={dropped} onClose={closeDrawings} />}
        {curveView && <CurvesDialog view={curveView} setView={setCurveView} download={(name, text) => download(name, text, 'text/csv')} onClose={closeCurves} />}
        {filming && <FilmDialog key={filming} start={filming} onClose={closeFilm} keepFilm={setFilm} save={(name, data, type) => (data instanceof Blob ? save(`${project.name.replace(/[^\p{L}\p{N}_-]+/gu, '_')}${name}`, data, type) : download(name, data, type))} />}
        {showing && <DeckDialog film={film} onClose={closeDeck} onFilm={() => { setShowing(false); setFilming('film'); }} save={(name, data) => download(name, data, 'application/vnd.openxmlformats-officedocument.presentationml.presentation')} />}
        {sheets && <SheetsDialog onClose={closeSheets} save={(name, data) => download(name, data as Uint8Array<ArrayBuffer>, 'application/pdf')} onPrint={(list) => setPrinting({ first: 'sheets0', extra: bySize(list).map((x, i) => ({ id: `sheets${i}`, name: `${t('Zeichnungsblätter', 'Drawing sheets')} ${x.size} (${x.list.length})`, html: () => sheetsHtml(x.list, project.name, lang), size: [x.list[0]!.w, x.list[0]!.h] })) })} />}
        {printing && <PrintDialog key={printing.first ?? ''} list={printables()} first={printing.first} onClose={closePrint} save={(name, data) => download(name.replace(/ /g, '_'), data as Uint8Array<ArrayBuffer>, 'application/pdf')} />}
        {office && <OfficeDialog onClose={closeOffice} onMake={(r, name, keep) => {
          const ground = r.design.building!.storeys[1]!.id;
          const own = keep ? design.underlays?.filter((u) => !u.off).map((u) => ({ ...u, storey: ground })) : undefined;
          load({ ...newProject(name, lang), design: { ...r.design, ...(own?.length && { underlays: own }) }, ...(own?.length && { drawings: project.drawings?.filter((x) => own.some((u) => u.drawing === x.id)) }) }); setStorey(1); setVis({ only: 'house' }); setLeftTab('house'); setView('floor'); setOffice(false);
          setToast({ text: `${t('Bürogebäude angelegt.', 'Office building created.')}${r.left.length ? ` ${t('Nicht verlegt:', 'Not laid:')} ${leftText(r.left, lang)}` : ''}`, bad: false });
        }} />}
        {cleaning && <PurgeDialog apply={applyPurge} onClose={closeCleaning} />}
        {saving && <BackupDialog stored={stored === 'yes'} every={every} setEvery={setEvery} backUp={backUp} load={load} download={save} onClose={closeSaving} />}
        {shown && <ProductView product={shown} onClose={closeProduct} />}
        {help === 'manual' && <HelpDialog key={chapter} first={chapter} tabs={ribbon} onClose={() => setHelp(null)} />}
        {(help === 'keys' || help === 'about') && <Dialog id="help" title={help === 'keys' ? t('Tastenkürzel', 'Shortcuts') : APP_NAME} cls="small" onClose={() => setHelp(null)}>
          <div className="scroll"><section>{help === 'keys' ? <dl>{shortcuts.map((x) => [<dt key={`${x.label}k`}>{x.key}</dt>, <dd key={x.label}>{x.label}</dd>])}<dt>{t('Strg+Klick, Strg+Rechtsklick', 'Ctrl+click, Ctrl+right-click')}</dt><dd>{t('Zur Auswahl dazunehmen oder herausnehmen', 'Add to or take out of the selection')}</dd><dt>{t('Pfeiltasten, Bild auf/ab', 'Arrow keys, Page up/down')}</dt><dd>{t('Auswahl um die Rasterweite verschieben, mit Umschalt um 1 cm', 'Move the selection by the grid step, with Shift by 1 cm')}</dd><dt>{t('Ziehen in 3D', 'Drag in 3D')}</dt><dd>{t('Objekt verschieben, mit Umschalt nur hoch und runter', 'Move an object, with Shift only up and down')}</dd><dt>{t('Strg+F1', 'Ctrl+F1')}</dt><dd>{t('Menüband ein- oder ausklappen', 'Show or hide the ribbon')}</dd></dl>
            : <><p>{t(`Version ${VERSION}. Produktdaten kommen aus der Access-Datenbank des VDI DMS Kit. Ergebnisse sind nicht zertifiziert und vor der Ausführung fachlich zu prüfen.`, `Version ${VERSION}. Product data come from the Access database of the VDI DMS Kit. Results are not certified and need professional review before construction.`)}</p><p className="quiet">{t('Enthält unter anderem', 'Contains among others')} three.js, React, pdf-lib, PptxGenJS, mp4-muxer, webm-muxer, acad-ts (MIT) {t('und', 'and')} web-ifc (<a href="https://github.com/ThatOpen/engine_web-ifc" target="_blank" rel="noreferrer">MPL 2.0</a>).</p><Powered /></>}</section></div>
        </Dialog>}
        {toast && <div className={`toast${toast.bad ? ' bad' : ''}`} role="status"><pre>{toast.text}</pre><button onClick={() => setToast(null)}>OK</button></div>}
        <input ref={file} type="file" hidden multiple accept=".accdb,.mdb,.vedcat" onChange={(e) => { const f = [...e.target.files ?? []]; e.target.value = ''; void openDatabases(f); }} />
        <input ref={projectFile} type="file" hidden accept=".json" onChange={(e) => { const f = e.target.files?.[0]; if (f) void openProject(f); e.target.value = ''; }} />
      </div>
    </Ctx.Provider>
  );
}
