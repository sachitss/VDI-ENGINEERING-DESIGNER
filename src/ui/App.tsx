import { ALL, choose, optionsFor, type Choice } from '../products/choice';
import { ChoiceFields } from './ChoiceFields';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { VERSION } from '../brand';
import { solve } from '../core/engine';
import { removeFree, removeItem } from '../core/edit';
import type { Design, Kind, ProductSnapshot, Project } from '../core/model';
import { layoutSchematic } from '../core/schematic';
import { newProject } from '../core/template';
import type { Lang } from '../i18n';
import { schematicDxf } from '../io/dxf';
import { exportIfc } from '../io/ifc';
import { csv, reportHtml, tables } from '../io/report';
import { schematicSvg } from '../io/schematicSvg';
import { db } from '../store/db';
import { GROUPS, PARTS } from '../products/registry';
import { openKit } from '../products/open';
import { KitError, type KitErrorCode, type ProductDb } from '../products/types';
import { BottomPanel } from './BottomPanel';
import { Ctx, VIS, type Camera, type Placing, type Vis } from './context';
import { InsertDialog } from './InsertDialog';
import { LeftPanel, type LeftTab } from './LeftPanel';
import { ProductView } from './ProductView';
import { Powered, LOGOS } from './Powered';
import { Properties } from './Properties';
import { Ribbon, type Command, type RibbonTab } from './Ribbon';
import { SchematicView } from './Schematic';
import { View3D } from './View3D';

type View = 'schematic' | Camera;
type Theme = 'light' | 'dark' | 'system';
/** Narrowest and widest properties panel, px. */
const WIDE = [280, 640] as const;
const THEMES: Theme[] = ['light', 'dark', 'system'];

export function App() {
  const [lang, setLang] = useState<Lang>(() => (navigator.language.startsWith('de') ? 'de' : 'en'));
  const [project, setProjectState] = useState<Project>(() => newProject(lang === 'de' ? 'Heizzentrale' : 'Plant room', lang));
  const [undo, setUndo] = useState<Design[]>([]);
  const [redo, setRedo] = useState<Design[]>([]);
  const [selected, select] = useState<string | null>(null);
  const [armed, setArmed] = useState<Kind | null>(null);
  const [placing, setPlacing] = useState<Placing | null>(null);
  const arm = useCallback((k: Kind | null) => { setArmed(k); setPlacing(null); }, []);
  /** Part shown in the insert dialog; `wanted` waits for a database. */
  const [insert, setInsert] = useState<number | null>(null);
  const wanted = useRef<number | null>(null);
  const [theme, setTheme] = useState<Theme>(() => { try { return THEMES.find((x) => x === localStorage.getItem('ved-theme')) ?? 'system'; } catch { return 'system'; } });
  const [view, setView] = useState<View>('schematic');
  const [products, setProducts] = useState<ProductDb | null>(null);
  const [choice, setChoice] = useState<Choice>(ALL);
  const choices = useMemo(() => optionsFor(products?.products ?? [], choice), [products, choice]);
  const pickChoice = useCallback((c: Partial<Choice>) => setChoice((old) => choose(products?.products ?? [], old, c)), [products]);
  const [toast, setToast] = useState<{ text: string; bad: boolean } | null>(null);
  const [stored, setStored] = useState<'yes' | 'no' | 'pending'>('pending');
  const [vis, setVisState] = useState<Vis>(VIS);
  const setVis = useCallback((p: Partial<Vis>) => setVisState((v) => ({ ...v, ...p })), []);
  const [fit, setFit] = useState(0);
  const [focus, setFocus] = useState(0);
  const [shown, show] = useState<ProductSnapshot | null>(null);
  const [leftTab, setLeftTab] = useState<LeftTab>('system');
  const [wide, setWide] = useState(() => { try { return Number(localStorage.getItem('ved-right')) || 360; } catch { return 360; } });
  const widen = (w: number) => { const v = Math.round(Math.max(WIDE[0], Math.min(WIDE[1], w))); setWide(v); try { localStorage.setItem('ved-right', String(v)); } catch { /* storage is blocked */ } };
  const [panels, setPanels] = useState({ left: true, right: true, bottom: true });
  const [folded, setFolded] = useState(false);
  const [help, setHelp] = useState<'keys' | 'about' | null>(null);
  const file = useRef<HTMLInputElement>(null);
  const projectFile = useRef<HTMLInputElement>(null);
  const t = useCallback((de: string, en: string) => (lang === 'de' ? de : en), [lang]);
  const sol = useMemo(() => solve(project.design), [project.design]);

  useEffect(() => { document.documentElement.lang = lang; }, [lang]);
  useEffect(() => { document.documentElement.dataset.theme = theme; try { localStorage.setItem('ved-theme', theme); } catch { /* storage is blocked */ } }, [theme]);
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
      setChoice(ALL);
      const part = wanted.current;
      if (part !== null && d.products.some((x) => part < 0 || x.part === part)) setInsert(part < 0 ? d.products[0]!.part : part);
      setToast({ text: `${d.file}: ${d.products.length.toLocaleString(lang)} ${t('Produktvarianten', 'product variants')}`, bad: false });
    } catch (e) { setToast({ text: t(...why[e instanceof KitError ? e.code : 'notAccess']), bad: true }); }
    wanted.current = null;
  };

  const download = (name: string, content: string, type: string) => {
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([content], { type }));
    a.download = `${project.name.replace(/[^\p{L}\p{N}_-]+/gu, '_')}${name}`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 10_000);
  };
  const exporters: [string, string, () => void][] = [
    [t('Bericht (HTML, druckbar als PDF)', 'Report (HTML, printable as PDF)'), 'report', () => download('_report.html', reportHtml(sol, project, lang, schematicSvg(sol, layoutSchematic(sol), lang), LOGOS), 'text/html')],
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

  // ---- Commands: the ribbon, the quick access bar and the keyboard use the same list ----
  const to3d = () => setView((v) => (v === 'schematic' ? 'persp' : v));
  const detail = (d: Vis['detail']) => { setVis({ detail: d }); if (!shown) to3d(); };
  const cam = (id: Camera, icon: string, label: string, key?: string, big?: boolean): Command => ({ icon, label, key, big, on: view === id, run: () => { setView(id); setFit((n) => n + 1); } });
  const flag = (k: 'transparent' | 'colours' | 'ports' | 'insulation' | 'structure' | 'grid', icon: string, label: string): Command => ({ icon, label, on: vis[k], run: () => { setVis({ [k]: !vis[k] }); to3d(); } });
  const shade = (k: Vis['shade'], icon: string, label: string): Command => ({ icon, label, on: vis.shade === k, run: () => { setVis({ shade: k }); to3d(); } });
  const panel = (k: keyof typeof panels, icon: string, label: string): Command => ({ icon, label, on: panels[k], run: () => setPanels({ ...panels, [k]: !panels[k] }) });
  const exporter = (id: string, big?: boolean): Command => { const [label, , run] = exporters.find((x) => x[1] === id)!; return { icon: 'export', label, run, big }; };
  const product = selected ? project.design.overrides[selected]?.product : undefined;
  const isFree = !!project.design.free?.some((x) => x.id === selected);
  const removable = isFree || (!!selected && !!sol.net.components.get(selected)?.chainItem);
  /** Places in the schematic or in 3D, whichever fits the product. */
  const place = (p: Placing | null) => {
    setPlacing(p);
    setArmed(p?.mode === 'pipe' ? p.kind : null);
    if (p) { setVis({ measure: false }); show(null); }
    if (p?.mode === 'pipe') setView('schematic');
    // A place on the wall needs a view of the wall, all others are easiest to pick from above.
    if (p?.mode === 'room') setView((v) => (v === 'persp' || v === 'iso' ? v : p.mount === 'wall' ? 'persp' : 'plan'));
  };
  /** Opens the product browser for a part; asks for the database first if none is open. -1 = any part. */
  const browse = (part: number) => { if (products) setInsert(part < 0 ? insert ?? products.products[0]!.part : part); else { wanted.current = part; file.current!.click(); } };
  /** Opens the product browser with the manufacturer, catalogue and part chosen in the ribbon. */
  const browseChoice = () => browse(choice.part || (choices.parts[0]?.[0] ?? -1));
  const c = {
    new: { icon: 'new', label: t('Neu', 'New'), big: true, run: () => load(newProject(t('Neues Projekt', 'New project'), lang)) },
    open: { icon: 'open', label: t('Öffnen', 'Open'), key: t('Strg+O', 'Ctrl+O'), big: true, run: () => projectFile.current!.click() },
    save: { icon: 'save', label: t('Projektdatei speichern', 'Save project file'), key: t('Strg+S', 'Ctrl+S'), run: exporters.find((x) => x[1] === 'project')![2] },
    undo: { icon: 'undo', label: t('Rückgängig', 'Undo'), key: t('Strg+Z', 'Ctrl+Z'), off: !undo.length && t('Nichts rückgängig zu machen', 'Nothing to undo'), run: () => step(undo, setUndo, setRedo) },
    redo: { icon: 'redo', label: t('Wiederholen', 'Redo'), key: t('Strg+Y', 'Ctrl+Y'), off: !redo.length && t('Nichts zu wiederholen', 'Nothing to redo'), run: () => step(redo, setRedo, setUndo) },
    del: { icon: 'del', label: t('Löschen', 'Delete'), key: t('Entf', 'Del'), off: !removable && t('Zuerst ein Bauteil auf einer Leitung oder ein freies Produkt wählen', 'Select a component on a pipe or a free-standing product first'), run: () => { const d = selected && (isFree ? removeFree(project.design, selected) : removeItem(project.design, sol.net, selected)); if (d) { change(d); select(null); } } },
    schema: { icon: 'schema', label: t('Schema', 'Schematic'), big: true, on: view === 'schematic', run: () => setView('schematic') },
    fit: { icon: 'fit', label: t('Alles zeigen', 'Fit all'), key: 'F', big: true, run: () => setFit((n) => n + 1) },
    zoom: { icon: 'search', label: t('Auswahl zeigen', 'Zoom to selection'), key: 'Z', off: !selected && t('Zuerst ein Bauteil wählen', 'Select a component first'), run: () => { to3d(); setTimeout(() => setFocus((n) => n + 1), view === 'schematic' ? 80 : 0); } },
    symbol: { icon: 'symbol', label: t('Symbol', 'Symbol'), big: true, on: vis.detail === 'envelope', run: () => detail('envelope') },
    coarse: { icon: 'coarse', label: t('Grob [970.02]', 'Coarse [970.02]'), key: 'G', big: true, on: vis.detail === 'coarse', run: () => detail('coarse') },
    fine: { icon: 'fine', label: t('Fein [970.03]', 'Fine [970.03]'), key: 'D', big: true, on: vis.detail === 'fine', run: () => detail('fine') },
    data: { icon: 'data', label: t('Produktdatenbank öffnen', 'Open product database'), big: true, run: () => file.current!.click() },
    measure: { icon: 'measure', label: t('Punkt–Punkt', 'Point to point'), key: 'M', big: true, on: vis.measure, run: () => { setVis({ measure: !vis.measure }); to3d(); } },
    insert: { icon: 'insert', label: t('Produkt einfügen', 'Insert product'), key: 'I', big: true, run: () => browse(-1) },
    language: { icon: 'lang', label: lang === 'de' ? 'English' : 'Deutsch', big: true, run: () => setLang(lang === 'de' ? 'en' : 'de') },
  } satisfies Record<string, Command>;
  const cameras = [cam('front', 'front', t('Vorne', 'Front'), '1'), cam('back', 'back', t('Hinten', 'Back'), '2'), cam('left', 'left', t('Links', 'Left'), '3'), cam('right', 'right', t('Rechts', 'Right'), '4'), cam('plan', 'top', t('Oben', 'Top'), '5'), cam('bottom', 'bottom', t('Unten', 'Bottom'), '6'), cam('iso', 'iso', t('Isometrie', 'Isometric'), '7'), cam('section', 'section', t('Schnitt', 'Section')), c.zoom, cam('persp', 'persp', t('Perspektive', 'Perspective'), 'P', true)];
  const shades = [shade('wire', 'wire', t('Drahtgitter', 'Wireframe')), shade('plain', 'plain', t('Schattiert', 'Shaded')), shade('edges', 'edges', t('Schattiert + Kanten', 'Shaded + edges')), flag('transparent', 'glass', t('Transparenz', 'Transparency'))];
  const inDb = useMemo(() => { const m = new Map<number, number>(); for (const x of products?.products ?? []) m.set(x.part, (m.get(x.part) ?? 0) + 1); return m; }, [products]);
  const partButton = (no: number, name: string): Command => { const n = inDb.get(no); return {
    icon: `p${no}`, label: `${no}  ${name}`,
    hint: products ? `${t('Blatt', 'Part')} ${no}: ${n?.toLocaleString(lang)} ${t('Varianten', 'variants')}` : t(`Blatt ${no}: fragt zuerst nach der Produktdatenbank`, `Part ${no}: asks for the product database first`),
    off: !!products && !n && t(`Blatt ${no} ist in dieser Datenbank nicht enthalten`, `Part ${no} is not in this database`), run: () => browse(no),
  }; };
  const other = [...inDb.keys()].filter((no) => !PARTS.some((x) => x.no === no)).sort((a, b) => a - b);
  const themes: Record<Theme, [string, string]> = { light: ['sun', t('Hell', 'Light')], dark: ['moon', t('Dunkel', 'Dark')], system: ['screen', t('Wie Windows', 'Like Windows')] };
  const themeGroup = { label: t('Farbschema', 'Colour theme'), items: THEMES.map((k): Command => ({ icon: themes[k][0], label: themes[k][1], big: true, on: theme === k, run: () => setTheme(k) })) };
  const levels = { label: 'VDI 3805', items: [c.symbol, c.coarse, c.fine] };
  const ribbon: RibbonTab[] = [
    { id: 'start', label: t('Start', 'Home'), groups: [
      { label: t('Datei', 'File'), items: [c.new, c.open, c.save] }, { label: t('Bearbeiten', 'Edit'), items: [c.undo, c.redo, c.del] }, levels,
      { label: t('Ansicht', 'View'), items: [c.schema, c.fit, ...cameras] }, { label: t('Darstellung', 'Display'), items: shades },
    ] },
    { id: 'insert', label: t('Einfügen', 'Insert'), groups: [
      { label: t('Produkt', 'Product'), items: [c.data, c.insert] },
      ...GROUPS.map(([g, de, en]) => ({ label: `${t(de, en)}, VDI 3805 ${t('Blatt', 'part')}`, items: PARTS.filter((x) => x.group === g && (!x.rare || inDb.has(x.no))).map((x) => partButton(x.no, x[lang])) })),
      ...(other.length ? [{ label: t('Weitere Blätter', 'Other parts'), items: other.map((no) => ({ ...partButton(no, ''), icon: 'product' })) }] : []),
    ] },
    { id: 'vdi', label: 'VDI 3805', groups: [
      { label: t('Daten', 'Data'), items: [c.data,
        { icon: 'search', label: t('Produkte suchen', 'Find products'), big: true, run: () => { setLeftTab('products'); setPanels((p) => ({ ...p, left: true })); } },
        { icon: 'product', label: t('Produktansicht', 'Product view'), big: true, off: !product?.shape && t('Zuerst ein Bauteil mit Produktgeometrie wählen', 'Select a component with product geometry first'), run: () => product && show(product) }] },
      { label: t('Katalog- und Produktauswahl', 'Catalogue and product selection'), fields: <ChoiceFields />, items: [
        { icon: 'insert', label: t('Produkt auswählen', 'Select product'), big: true, hint: products ? `${choices.count.toLocaleString(lang)} ${t('Varianten in dieser Auswahl', 'variants in this selection')}` : t('Fragt zuerst nach der Produktdatenbank', 'Asks for the product database first'), run: browseChoice },
        { icon: 'clear', label: t('Auswahl aufheben', 'Clear selection'), big: true, off: !(choice.maker || choice.file || choice.part) && t('Keine Auswahl gesetzt', 'Nothing is selected'), run: () => setChoice(ALL) }] },
      { label: t('Darstellung', 'Level of detail'), items: levels.items },
      { label: t('Anzeigen', 'Show'), items: [flag('ports', 'ports', t('Anschlüsse [970.01]', 'Connections [970.01]')), flag('colours', 'colours', t('Herstellerfarben', 'Manufacturer colours'))] },
    ] },
    { id: 'io', label: t('Import / Export', 'Import / Export'), groups: [
      { label: t('Öffnen', 'Open'), items: [c.data, { ...c.open, label: t('Projektdatei', 'Project file') }] },
      { label: t('Austausch', 'Exchange'), items: [exporter('ifc', true), exporter('dxf'), exporter('svg'), exporter('project')] },
      { label: t('Auswertung', 'Reports'), items: [{ ...exporter('report', true), label: t('Bericht', 'Report') }, exporter('bom'), exporter('sections')] },
    ] },
    { id: 'measure', label: t('Messen', 'Measure'), groups: [{ label: t('Abstand', 'Distance'), items: [c.measure, { icon: 'clear', label: t('Beenden', 'Stop'), key: 'Esc', off: !vis.measure && t('Messen ist nicht aktiv', 'Measuring is not active'), run: () => setVis({ measure: false }) }] }] },
    { id: 'view', label: t('Ansicht', 'View'), groups: [
      { label: t('Kamera', 'Camera'), items: [c.fit, ...cameras] }, { label: t('Visualisierung', 'Visual style'), items: shades },
      { label: t('Anzeigen', 'Show'), items: [flag('insulation', 'insulation', t('Dämmung', 'Insulation')), flag('structure', 'structure', t('Baukörper', 'Structure')), flag('grid', 'grid', t('Raster 0,5 m', 'Grid 0.5 m'))] },
      { label: t('Fenster', 'Panels'), items: [panel('left', 'pleft', t('Anlage und Produkte', 'System and products')), panel('right', 'pright', t('Eigenschaften', 'Properties')), panel('bottom', 'pbottom', t('Unteres Fenster', 'Bottom panel'))] },
      themeGroup,
    ] },
    { id: 'settings', label: t('Einstellungen', 'Settings'), groups: [{ label: t('Sprache', 'Language'), items: [c.language] }, themeGroup] },
    { id: 'help', label: t('Hilfe', 'Help'), groups: [{ label: t('Hilfe', 'Help'), items: [{ icon: 'keys', label: t('Tastenkürzel', 'Shortcuts'), big: true, run: () => setHelp('keys') }, { icon: 'info', label: t('Über', 'About'), big: true, run: () => setHelp('about') }] }] },
  ];
  const run = (x: Command) => { if (!x.off) x.run(); };
  const onKey = (e: KeyboardEvent) => {
    const mod = e.ctrlKey || e.metaKey;
    const k = e.key.toLowerCase();
    if (mod && e.key === 'F1') { e.preventDefault(); setFolded(!folded); return; }
    if (mod && (k === 's' || k === 'o')) { e.preventDefault(); run(k === 's' ? c.save : c.open); return; }
    if (e.key === 'Escape') { arm(null); setVis({ measure: false }); setHelp(null); }
    if (e.altKey || (e.target as HTMLElement).closest('input:not([type=checkbox]):not([type=range]),select,textarea')) return;
    if (!mod && (k === 'g' || k === 'd')) { run(k === 'g' ? c.coarse : c.fine); return; }
    if (shown || help || insert !== null) return;
    if (!mod && k === 'r' && placing?.mode === 'room') { setPlacing({ ...placing, turns: ((placing.turns + 1) % 4) as 0 | 1 | 2 | 3 }); return; }
    if (mod) { if (k === 'z' || k === 'y') { e.preventDefault(); run(k === 'y' || e.shiftKey ? c.redo : c.undo); } return; }
    if (e.key === 'Delete') run(c.del);
    const hit = [c.fit, c.zoom, c.measure, c.insert, ...cameras].find((x) => x.key?.toLowerCase() === k);
    if (hit) run(hit);
  };
  const keyRef = useRef(onKey);
  keyRef.current = onKey;
  useEffect(() => { const h = (e: KeyboardEvent) => keyRef.current(e); addEventListener('keydown', h); return () => removeEventListener('keydown', h); }, []);
  const closeInsert = useCallback(() => setInsert(null), []);
  const closeProduct = useCallback(() => show(null), []);
  const shortcuts = [c.open, c.save, c.undo, c.redo, c.del, c.insert, c.coarse, c.fine, c.fit, ...cameras, c.measure].filter((x) => x.key);

  return (
    <Ctx.Provider value={{ lang, t, project, sol, selected, select, change, setProject: setProjectState, armed, arm: (k) => { arm(k); if (k) setView('schematic'); }, products, choice, choices, pickChoice, vis, setVis, show, placing, place }}>
      <div className="app" style={{ '--left': panels.left ? '290px' : '0px', '--right': panels.right ? `${wide}px` : '0px', '--bottom': panels.bottom ? '230px' : '0px' } as React.CSSProperties} onDragOver={(e) => { if (e.dataTransfer.types.includes('Files')) e.preventDefault(); }} onDrop={(e) => { if (e.dataTransfer.files.length) { e.preventDefault(); void openDatabase(e.dataTransfer.files[0]!); } }}>
        <header className="top">
          <strong className="brand">VDI Engineering Designer</strong>
          <input className="pname" aria-label={t('Projektname', 'Project name')} value={project.name} onChange={(e) => setProjectState({ ...project, name: e.target.value })} />
          <span className="spacer" />
          {stored === 'no' && <span className="muted">{t('Wird hier nicht gespeichert; Projektdatei exportieren', 'Not saved here; export the project file')}</span>}
        </header>
        <Ribbon tabs={ribbon} quick={[c.open, c.save, c.undo, c.redo]} collapsed={folded} setCollapsed={setFolded} />
        {panels.left && <LeftPanel onOpen={() => file.current!.click()} tab={leftTab} setTab={setLeftTab} />}
        <main>
          <nav className="tabs" role="tablist">
            {([['schematic', t('Schema', 'Schematic')], ['persp', '3D'], ['iso', t('Isometrie', 'Isometric')], ['plan', t('Aufstellplan', 'Plan')], ['section', t('Schnitt', 'Section')]] as [View, string][]).map(([k, l]) => <button key={k} role="tab" aria-selected={view === k || (k === 'persp' && ['front', 'back', 'left', 'right', 'bottom'].includes(view))} onClick={() => setView(k)}>{l}</button>)}
          </nav>
          {view === 'schematic' ? <SchematicView key={project.id} fit={fit} /> : <View3D preset={view} fit={fit} focus={focus} />}
        </main>
        {panels.right && <div className="grip" role="separator" aria-orientation="vertical" tabIndex={0} aria-label={t('Breite der Eigenschaften', 'Width of the properties')} aria-valuenow={wide} aria-valuemin={WIDE[0]} aria-valuemax={WIDE[1]}
          onPointerDown={(e) => e.currentTarget.setPointerCapture(e.pointerId)} onPointerMove={(e) => { if (e.currentTarget.hasPointerCapture(e.pointerId)) widen(innerWidth - e.clientX); }}
          onKeyDown={(e) => { const d = { ArrowLeft: 20, ArrowRight: -20 }[e.key]; if (d) { e.preventDefault(); widen(wide + d); } }} />}
        {panels.right && <Properties>{!panels.bottom && <Powered />}</Properties>}
        {panels.bottom && <div className="foot"><BottomPanel /><Powered /></div>}
        {insert !== null && products && <InsertDialog part={insert} setPart={setInsert} onClose={closeInsert} />}
        {shown && <ProductView product={shown} onClose={closeProduct} />}
        {help && <div className="modal" onMouseDown={(e) => { if (e.target === e.currentTarget) setHelp(null); }}><div className="dialog small" role="dialog" aria-modal aria-label={help === 'keys' ? t('Tastenkürzel', 'Shortcuts') : t('Über', 'About')}>
          <header><h2>{help === 'keys' ? t('Tastenkürzel', 'Shortcuts') : 'VDI Engineering Designer'}</h2><button autoFocus onClick={() => setHelp(null)}>{t('Schließen', 'Close')}</button></header>
          <div className="scroll"><section>{help === 'keys' ? <dl>{shortcuts.map((x) => [<dt key={`${x.label}k`}>{x.key}</dt>, <dd key={x.label}>{x.label}</dd>])}<dt>{t('Strg+F1', 'Ctrl+F1')}</dt><dd>{t('Menüband ein- oder ausklappen', 'Show or hide the ribbon')}</dd></dl>
            : <><p>{t(`Version ${VERSION}. Produktdaten kommen aus der Access-Datenbank des VDI DMS Kit. Ergebnisse sind nicht zertifiziert und vor der Ausführung fachlich zu prüfen.`, `Version ${VERSION}. Product data come from the Access database of the VDI DMS Kit. Results are not certified and need professional review before construction.`)}</p><Powered /></>}</section></div>
        </div></div>}
        {toast && <div className={`toast${toast.bad ? ' bad' : ''}`} role="status"><pre>{toast.text}</pre><button onClick={() => setToast(null)}>OK</button></div>}
        <input ref={file} type="file" hidden accept=".accdb,.mdb" onChange={(e) => { const f = e.target.files?.[0]; if (f) void openDatabase(f); e.target.value = ''; }} />
        <input ref={projectFile} type="file" hidden accept=".json" onChange={(e) => { const f = e.target.files?.[0]; if (f) void openProject(f); e.target.value = ''; }} />
      </div>
    </Ctx.Provider>
  );
}
