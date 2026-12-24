import { useEffect, useMemo, useRef, useState } from 'react';
import { shownLayers, drawingOf, matrixOf, toPlan } from '../core/drawing';
import type { TitleBlock } from '../core/model';
import { usedSystems } from '../core/systems';
import { CONTENT, partsOf, viewsOf, type Content3 } from '../io/model3';
import type { Look } from '../io/pdf';
import { planOf, type P2, type Plan } from '../io/plan';
import { AXES, cutRange, flatOf, SIDES, type Flat, type Side } from '../io/flat';
import { tables } from '../io/report';
import { BRANDING, flatScale, flatSheet, modelSheet, pictureSize, places, planFits, planSheet, SCALES, SHEET, sheetSvg, sizeFor, SIZES, TITLE, tableSheets, type About, type Backdrop, type Branding, type CutLine, type Sheet, type SheetSet, type SheetSize } from '../io/sheet';
import { u3d } from '../io/u3d';
import { Dialog } from './Dialog';
import { Check, Num, Pick, Text } from './fields';
import { useApp } from './context';
import { flatPicture, poster } from './poster';
import { keep, kept } from './print';

type Kind = 'model' | 'plan' | 'elevation' | 'section' | 'bom';
interface Plans {
  plans: boolean; roofPlan: boolean; model: boolean; scale: string; below: boolean; start: string;
  elevations: boolean; elevationScale: string;
  sections: boolean; sectionScale: string; /** Metres from the back wall and from the left wall. */ cutA: number; cutB: number; marks: boolean;
  bom: boolean; flatLook: Look;
  /** Own paper size of a kind of sheet; empty = the common one. */
  sizes: Partial<Record<Kind, SheetSize | ''>>;
}
const PLANS: Plans = { model: true, plans: true, roofPlan: false, scale: 'auto', below: false, start: '0', elevations: true, elevationScale: 'auto', sections: true, sectionScale: 'auto', cutA: -1, cutB: -1, marks: true, bom: true, flatLook: 'edges', sizes: {} };

/** Drawing sheets with frame, title block and branding, and the 3D PDF made from them. */
export function SheetsDialog({ onClose, onPrint, save }: { onClose: () => void; onPrint: (list: Sheet[]) => void; save: (name: string, data: Uint8Array) => void }) {
  const { t, lang, sol, project, setProject } = useApp();
  const [tab, setTab] = useState<'sheet' | 'title' | 'brand'>('sheet');
  const [set, setSet0] = useState<SheetSet>(() => kept('ved-sheet', SHEET));
  const [brand, setBrand0] = useState<Branding>(() => kept('ved-branding', BRANDING));
  const [content, setContent0] = useState<Content3>(() => kept('ved-sheet-3d', CONTENT));
  const [plans, setPlans0] = useState<Plans>(() => kept('ved-sheet-plans', PLANS));
  const [full, setFull] = useState(false);
  const [bad, setBad] = useState('');
  const [busy, setBusy] = useState(false);
  const [no, setNo] = useState(0);
  const logo = useRef<HTMLInputElement>(null);
  const which = useRef<'logo' | 'logo2'>('logo');
  const setSet = (x: Partial<SheetSet>) => { const n = { ...set, ...x }; setSet0(n); keep('ved-sheet', n); };
  const setContent = (x: Partial<Content3>) => { const n = { ...content, ...x }; setContent0(n); keep('ved-sheet-3d', n); };
  const setPlans = (x: Partial<Plans>) => { const n = { ...plans, ...x }; setPlans0(n); keep('ved-sheet-plans', n); };
  const setBrand = (x: Partial<Branding>) => { const n = { ...brand, ...x }; setBrand0(n); setFull(!keep('ved-branding', n)); };
  const today = useMemo(() => new Date().toLocaleDateString(lang === 'de' ? 'de-DE' : 'en-GB', { year: 'numeric', month: '2-digit', day: '2-digit' }), [lang]);
  const title: TitleBlock = { ...TITLE, kind: t('Entwurfsplan', 'Design drawing'), status: t('Vorentwurf, nicht geprüft', 'Preliminary, not verified'), creator: project.author, date: today, ...project.sheet };
  const setTitle = (x: Partial<TitleBlock>) => setProject({ ...project, sheet: { ...title, ...x } });

  const house = project.design.building;
  const about: About = {
    lang, project: project.name, brand, title, set,
    legend: { systems: usedSystems(sol.design, sol.net.pipes.values()).map((x) => ({ name: `${x.code}  ${x.name[lang === 'de' ? 0 : 1]}`, colour: x.colour })), notes: [t('Vorläufige Auslegung. Maße am Bau prüfen.', 'Preliminary design. Check all dimensions on site.')] },
  };

  const parts = useMemo(() => partsOf(sol, lang, content), [sol, lang, content]);
  const setOf = (k: Kind): SheetSet => ({ ...set, size: plans.sizes[k] || set.size });
  const of = (k: Kind): About => ({ ...about, set: setOf(k) });
  const place = places(setOf('model')).drawing;
  const wide = (place.w - 2) / (place.h - 2);
  /** Views and parts under the names of the 3D file; the start view comes first. */
  const viewsFor = (names: (string | null)[]) => { const v = viewsOf(parts, names, wide, content.look, lang); const i = Math.min(Number(plans.start) || 0, v.length - 1); return [v[i]!, ...v.filter((_, k) => k !== i)]; };
  const plain = useMemo(() => parts.map((_, i) => String(i)), [parts]);
  const numbered = useMemo(() => parts.map((p, i) => ({ ...p, name: String(i) })), [parts]);
  const offered = viewsOf(parts, plain, wide, content.look, lang);
  const start = viewsFor(plain)[0]!;
  /** Small picture for the window, sharp one for the file. */
  const small = useMemo(() => (plans.model ? poster(numbered, start, 1100, 1100 / wide) : null), [numbered, wide, content.look, plans.start, plans.model, lang]); // eslint-disable-line react-hooks/exhaustive-deps

  const storeys = useMemo(() => (!house ? [] : [
    ...(plans.plans ? house.storeys.flatMap((s, i) => (s.rooms.length ? [{ i, name: `${t('Grundriss', 'Floor plan')} ${s.name}` }] : [])) : []),
    ...(plans.roofPlan && house.roof ? [{ i: house.storeys.length, name: t('Dachaufsicht', 'Roof plan') }] : []),
  ].map((x) => ({ ...x, plan: planOf(sol, x.i, lang) }))), [sol, lang, house, plans.plans, plans.roofPlan]); // eslint-disable-line react-hooks/exhaustive-deps
  const backdrop = (i: number): Backdrop[] => (!plans.below ? [] : (project.design.underlays ?? []).filter((u) => !u.off && u.storey === house?.storeys[i]?.id).flatMap((u) => {
    const d = drawingOf(project, u);
    if (!d) return [];
    const m = matrixOf(u);
    return shownLayers(d, u).map((l): Backdrop => ({ colour: u.colours ? l.colour : '#78909c', alpha: u.opacity, lines: l.lines.map((p) => { const out: P2[] = []; for (let k = 0; k < p.length; k += 2) out.push(toPlan(m, p[k]!, p[k + 1]!)); return out; }) }));
  }));
  const scale = () => (plans.scale === 'auto' ? null : Number(plans.scale) || null);

  // ---- Elevations, sections and the bill of materials ----
  const bodies = useMemo(() => (plans.elevations || plans.sections ? partsOf(sol, lang, { ...CONTENT, clear: false, loops: content.loops, insulation: content.insulation }) : []), [sol, lang, plans.elevations, plans.sections, content.loops, content.insulation]);
  const [spanA, spanB] = [cutRange(sol, 'front'), cutRange(sol, 'left')];
  const inSpan = (v: number, span: number) => Math.round((v < 0 || v > span ? span * 0.5 : v) * 100) / 100;
  const [cutA, cutB] = [inSpan(plans.cutA, spanA), inSpan(plans.cutB, spanB)];
  const sideName: Record<Side, string> = { front: t('Ansicht vorne', 'Front elevation'), right: t('Ansicht rechts', 'Right elevation'), back: t('Ansicht hinten', 'Back elevation'), left: t('Ansicht links', 'Left elevation') };
  const flats = useMemo((): { name: string; kind: 'elevation' | 'section'; flat: Flat }[] => [
    ...(plans.elevations && bodies.length ? SIDES.map((x) => ({ name: sideName[x], kind: 'elevation' as const, flat: flatOf(sol, bodies, x, null) })) : []),
    ...(plans.sections && bodies.length ? [{ name: t('Schnitt A-A', 'Section A-A'), kind: 'section' as const, flat: flatOf(sol, bodies, 'front', cutA) }, { name: t('Schnitt B-B', 'Section B-B'), kind: 'section' as const, flat: flatOf(sol, bodies, 'left', cutB) }] : []),
  ], [bodies, plans.elevations, plans.sections, cutA, cutB]); // eslint-disable-line react-hooks/exhaustive-deps
  const flatImage = (x: Flat, px: number) => flatPicture(bodies, { ...AXES[x.side], min: x.min, max: x.max, at: x.at, look: plans.flatLook }, px);
  const flatScaleOf = (k: 'elevation' | 'section') => { const v = k === 'elevation' ? plans.elevationScale : plans.sectionScale; return v === 'auto' ? null : Number(v) || null; };
  /** Section lines in the plans. The front view looks to the back wall, the left view to the right. */
const marks = (p: Plan): CutLine[] => (plans.sections && plans.marks && house ? [{ name: 'A', dir: 0, at: cutA, from: p.min[0] - 0.2, to: p.max[0] + 0.2, see: -1 }, { name: 'B', dir: 1, at: cutB, from: p.min[1] - 0.2, to: p.max[1] + 0.2, see: 1 }] : []);
  const drawn = storeys.map((x) => ({ plan: x.plan, lines: x.i < (house?.storeys.length ?? 0) ? marks(x.plan) : [] }));
  const bom = useMemo(() => (plans.bom ? tables(sol, lang).bom : null), [sol, lang, plans.bom]);
  const before = (plans.model ? 1 : 0) + storeys.length + flats.length;
  const lists = useMemo(() => (bom?.rows.length ? tableSheets(of('bom'), bom, before + 1, (n) => before + n) : []), [bom, before, brand, project, set, plans.sizes, lang]); // eslint-disable-line react-hooks/exhaustive-deps
  const total = before + lists.length;
  const build: ((picture: string | null, px: number) => Sheet)[] = [
    ...(plans.model ? [(picture: string | null) => modelSheet(of('model'), t('3D-Modell', '3D model'), picture, 1, total)] : []),
    ...storeys.map((x, i) => () => planSheet(of('plan'), x.plan, x.name, scale(), i + 1 + (plans.model ? 1 : 0), total, backdrop(x.i), drawn[i]!.lines)),
    ...flats.map((x, i) => (_: string | null, px: number) => flatSheet(of(x.kind), x.flat, x.name, flatImage(x.flat, px), flatScaleOf(x.kind), i + 1 + (plans.model ? 1 : 0) + storeys.length, total)),
    ...lists.map((x) => () => x),
  ];
  const all = (picture: string | null) => build.map((f) => f(picture, 3400));
  const now = Math.min(no, Math.max(total - 1, 0));
  const shown = useMemo(() => build[now]?.(small, 1300), [small, now, brand, project, set, plans, lang, storeys, flats, lists]); // eslint-disable-line react-hooks/exhaustive-deps
  const svg = useMemo(() => shown && sheetSvg(shown), [shown]);
  const large = plans.scale !== 'auto' && drawn.some((x) => !planFits(x.plan, setOf('plan'), Number(plans.scale), x.lines));
  /** Paper on which the plans have room at the chosen scale. */
  const roomy = large ? sizeFor(drawn, setOf('plan'), Number(plans.scale)) : null;
  const flatLarge = (k: 'elevation' | 'section') => { const v = flatScaleOf(k); return !!v && flats.some((x) => x.kind === k && flatScale(x.flat, setOf(k)) > v); };

  /** 300 dots per inch up to A3, less on larger sheets, which are looked at from further away. */
  const sharp = (names: string[]) => { const px = Math.min(4000, ((place.w - 2) / 25.4) * 300); return poster(parts.map((p, i) => ({ ...p, name: names[i]! })), viewsFor(names)[0]!, px, px / wide); };
  const make = async () => {
    setBusy(true); setBad('');
    // Lets the window show that it works before the machine is busy.
    await new Promise((r) => setTimeout(r, 30));
    try {
      const { sheetsPdf } = await import('../io/pdf');
      const file = plans.model ? u3d(parts) : null;
      const names = file?.names.map((n) => n ?? '') ?? [];
      const picture = file ? sharp(names) : null;
      const data = await sheetsPdf(all(picture), {
        title: [project.name, title.title].filter(Boolean).join(', '), author: brand.company || title.creator, lang,
        ...(file && { model: { data: file.data, names: names.filter(Boolean), views: viewsFor(file.names), hint: t('3D-Modell. Zum Starten in Adobe Acrobat oder Acrobat Reader am Computer anklicken.', '3D model. Click to start it in Adobe Acrobat or Acrobat Reader on a computer.') } }),
      });
      save(plans.model ? '_3D.pdf' : t('_Plaene.pdf', '_drawings.pdf'), data);
    } catch (e) { setBad(`${t('Die PDF-Datei konnte nicht erstellt werden', 'The PDF file could not be made')}: ${e instanceof Error ? e.message : String(e)}`); }
    setBusy(false);
  };
  const print = () => onPrint(all(plans.model ? sharp(plain) : null));

  const take = async (f: File | undefined) => {
    if (!f) return;
    const url = await new Promise<string>((ok, no) => { const r = new FileReader(); r.onload = () => ok(String(r.result)); r.onerror = no; r.readAsDataURL(f); });
    // Any picture the browser can read becomes a PNG of a sensible size.
    const img = new Image();
    img.src = url;
    try { await img.decode(); } catch { setBad(t('Dieses Bild ist nicht lesbar. Möglich sind PNG, JPEG, SVG und WebP.', 'This picture is not readable. PNG, JPEG, SVG and WebP are possible.')); return; }
    const [w, h] = [img.naturalWidth || 800, img.naturalHeight || 300];
    const k = Math.min(1, 1200 / w, 600 / h);
    const c = document.createElement('canvas');
    [c.width, c.height] = [Math.max(1, Math.round(w * k)), Math.max(1, Math.round(h * k))];
    c.getContext('2d')!.drawImage(img, 0, 0, c.width, c.height);
    const png = c.toDataURL('image/png');
    if (!pictureSize(png)) return;
    setBad('');
    setBrand({ [which.current]: png });
  };
  useEffect(() => { setNo((n) => Math.min(n, Math.max(total - 1, 0))); }, [total]);

  const looks: [Look, string][] = [['solid', t('Flächen', 'Surfaces')], ['edges', t('Flächen mit Kanten', 'Surfaces with edges')], ['glass', t('Durchsichtig mit Kanten', 'See-through with edges')], ['drawing', t('Strichzeichnung', 'Line drawing')], ['wire', t('Drahtmodell', 'Wireframe')]];
  const scales = [['auto', t('passend zum Blatt', 'as large as fits')], ...SCALES.map((s) => [String(s), `1:${s}`] as const)] as [string, string][];
  const tooLarge = <div className="note warning">{t('Die Zeichnung ist in diesem Maßstab größer als ihr Platz. Ein größeres Format oder einen kleineren Maßstab wählen.', 'At this scale the drawing is larger than its place. Choose a larger sheet or a smaller scale.')}</div>;
  /** Own paper size for one kind of sheet, beside its heading. */
  const sizer = (k: Kind) => <select className="sizer" aria-label={t('Format dieser Blätter', 'Size of these sheets')} title={t('Format dieser Blätter', 'Size of these sheets')} value={plans.sizes[k] ?? ''} onChange={(e) => setPlans({ sizes: { ...plans.sizes, [k]: e.target.value as SheetSize | '' } })}><option value="">{set.size}</option>{(Object.keys(SIZES) as SheetSize[]).filter((x) => x !== set.size).map((x) => <option key={x}>{x}</option>)}</select>;
  const entry = (k: keyof TitleBlock, label: string) => <Text label={label} value={title[k]} onChange={(v) => setTitle({ [k]: v })} />;
  const picker = (k: 'logo' | 'logo2', label: string) => (
    <div className="logo-pick"><span>{label}</span>{brand[k] ? <img src={brand[k]!} alt={label} /> : <em>{t('kein Bild', 'no picture')}</em>}
      <button onClick={() => { which.current = k; logo.current!.click(); }}>{t('Bild wählen …', 'Choose picture …')}</button>
      {brand[k] && <button onClick={() => setBrand({ [k]: null })}>{t('Entfernen', 'Remove')}</button>}</div>);

  return (
    <Dialog id="sheets" title={t('3D-PDF und Zeichnungsblätter', '3D PDF and drawing sheets')} cls="sheets" free onClose={onClose}>
      <input ref={logo} type="file" accept="image/*" hidden onChange={(e) => { void take(e.target.files?.[0]); e.target.value = ''; }} />
      <div className="sheets-body">
        <div className="sheets-form">
          <nav className="tabs" role="tablist">{([['sheet', t('Blatt und Inhalt', 'Sheet and content')], ['title', t('Schriftfeld', 'Title block')], ['brand', t('Eigenes Aussehen', 'Your branding')]] as const).map(([k, l]) => <button key={k} role="tab" aria-selected={tab === k} className={tab === k ? 'on' : ''} onClick={() => setTab(k)}>{l}</button>)}</nav>
          {tab === 'sheet' && <>
            <h3>{t('Blatt', 'Sheet')}</h3>
            <Pick label={t('Format', 'Size')} value={set.size} options={(Object.keys(SIZES) as SheetSize[]).map((s) => [s, `${s} (${SIZES[s].join(' × ')} mm)`] as const)} onChange={(size) => setSet({ size })} />
            {set.size === 'A4' && <Check label={t('Querformat', 'Landscape')} checked={set.landscape} onChange={(landscape) => setSet({ landscape })} />}
            <Check label={t('Feldeinteilung am Rand', 'Reference fields along the frame')} checked={set.fields} onChange={(fields) => setSet({ fields })} />
            {set.size !== 'A4' && <Check label={t('Faltmarken auf A4', 'Marks for folding to A4')} checked={set.folds} onChange={(folds) => setSet({ folds })} />}
            <Check label={t('Legende der Systeme', 'Legend of the systems')} checked={set.legend} onChange={(legend) => setSet({ legend })} />
            <h3>{t('3D-Modell', '3D model')}{sizer('model')}</h3>
            <Check label={t('Blatt mit drehbarem 3D-Modell', 'Sheet with a 3D model to turn')} checked={plans.model} onChange={(model) => setPlans({ model })} />
            {plans.model && <>
              <Pick label={t('Darstellung', 'Display')} value={content.look} options={looks} onChange={(look) => setContent({ look })} />
              <Pick label={t('Startansicht', 'Start view')} value={String(Math.min(Number(plans.start) || 0, offered.length - 1))} options={offered.map((v, i) => [String(i), v.name] as const)} onChange={(x) => setPlans({ start: x })} />
              {house && <Check label={t('Gebäude', 'Building')} checked={content.shell} onChange={(shell) => setContent({ shell })} />}
              {house && content.shell && <Check label={t('Wände, Decken und Dach durchsichtig', 'Walls, slabs and roof see-through')} checked={content.clear} onChange={(clear) => setContent({ clear })} />}
              {house?.roof && content.shell && <Check label={t('Dach', 'Roof')} checked={content.roof} onChange={(roof) => setContent({ roof })} />}
              {house && <Check label={t('Rohre der Flächenheizung', 'Pipes of the floor heating')} checked={content.loops} onChange={(loops) => setContent({ loops })} />}
              <Check label={t('Dämmung', 'Insulation')} checked={content.insulation} onChange={(insulation) => setContent({ insulation })} />
            </>}
            {house && <>
              <h3>{t('Grundrisse', 'Floor plans')}{sizer('plan')}</h3>
              <Check label={t('Ein Blatt je Geschoss', 'One sheet per storey')} checked={plans.plans} onChange={(x) => setPlans({ plans: x })} />
              {house.roof && <Check label={t('Dachaufsicht', 'Roof plan')} checked={plans.roofPlan} onChange={(roofPlan) => setPlans({ roofPlan })} />}
              {storeys.length > 0 && <Pick label={t('Maßstab', 'Scale')} value={plans.scale} options={scales} onChange={(x) => setPlans({ scale: x })} />}
              {large && tooLarge}
              {roomy && <button onClick={() => setPlans({ sizes: { ...plans.sizes, plan: roomy === set.size ? '' : roomy } })}>{t(`Format ${roomy} für die Grundrisse nehmen`, `Use size ${roomy} for the floor plans`)}</button>}
              {!!project.design.underlays?.length && <Check label={t('Importierte Zeichnungen darunter', 'Imported drawings below')} checked={plans.below} onChange={(below) => setPlans({ below })} />}
            </>}
            <h3>{t('Ansichten', 'Elevations')}{sizer('elevation')}</h3>
            <Check label={t('Vier Ansichten, ein Blatt je Seite', 'Four elevations, one sheet per side')} checked={plans.elevations} onChange={(elevations) => setPlans({ elevations })} />
            {plans.elevations && <Pick label={t('Maßstab der Ansichten', 'Scale of the elevations')} value={plans.elevationScale} options={scales} onChange={(elevationScale) => setPlans({ elevationScale })} />}
            {plans.elevations && flatLarge('elevation') && tooLarge}
            <h3>{t('Schnitte', 'Sections')}{sizer('section')}</h3>
            <Check label={t('Schnitt A-A (längs) und B-B (quer)', 'Section A-A (along) and B-B (across)')} checked={plans.sections} onChange={(sections) => setPlans({ sections })} />
            {plans.sections && <>
              <Num label={t('A-A: Abstand von der Rückwand', 'A-A: distance from the back wall')} unit="m" min={0} max={spanA} value={cutA} onChange={(v) => setPlans({ cutA: v ?? -1 })} />
              <Num label={t('B-B: Abstand von der linken Wand', 'B-B: distance from the left wall')} unit="m" min={0} max={spanB} value={cutB} onChange={(v) => setPlans({ cutB: v ?? -1 })} />
              <Pick label={t('Maßstab der Schnitte', 'Scale of the sections')} value={plans.sectionScale} options={scales} onChange={(sectionScale) => setPlans({ sectionScale })} />
              {flatLarge('section') && tooLarge}
              {house && <Check label={t('Schnittlinien in den Grundrissen', 'Section lines in the floor plans')} checked={plans.marks} onChange={(marks) => setPlans({ marks })} />}
            </>}
            {(plans.elevations || plans.sections) && <Pick label={t('Darstellung der Ansichten und Schnitte', 'Display of elevations and sections')} value={plans.flatLook} options={looks.filter(([k]) => k !== 'wire' && k !== 'glass')} onChange={(flatLook) => setPlans({ flatLook })} />}
            <h3>{t('Stückliste', 'Bill of materials')}{sizer('bom')}</h3>
            <Check label={t('Stückliste als Tabelle auf Blättern', 'Bill of materials as a table on sheets')} checked={plans.bom} onChange={(bom) => setPlans({ bom })} />
          </>}
          {tab === 'title' && <>
            <p className="quiet">{t('Gehört zum Projekt. Leere Felder bleiben auf dem Blatt leer.', 'Belongs to the project. Empty fields stay empty on the sheet.')}</p>
            {entry('title', t('Titel (leer = Projektname)', 'Title (empty = project name)'))}{entry('subtitle', t('Zweiter Titel', 'Second title'))}{entry('client', t('Auftraggeber', 'Client'))}{entry('site', t('Adresse des Bauvorhabens', 'Address of the project'))}
            {entry('number', t('Zeichnungsnummer', 'Drawing number'))}{entry('revision', t('Änderung (Index)', 'Revision index'))}{entry('date', t('Datum', 'Date'))}
            {entry('kind', t('Dokumentart', 'Document type'))}{entry('status', t('Dokumentstatus', 'Document status'))}
            {entry('creator', t('Erstellt von', 'Created by'))}{entry('checker', t('Geprüft von', 'Checked by'))}{entry('approver', t('Freigegeben von', 'Approved by'))}
          </>}
          {tab === 'brand' && <>
            <p className="quiet">{t('Gilt auf diesem Computer für alle Projekte.', 'Applies to all projects on this computer.')}</p>
            {picker('logo', t('Firmenlogo', 'Company logo'))}{picker('logo2', t('Zweites Logo, rechts', 'Second logo, right'))}
            <Text label={t('Firma', 'Company')} value={brand.company} onChange={(company) => setBrand({ company })} />
            <div className="field"><label htmlFor="brand-address">{t('Anschrift und Kontakt, bis vier Zeilen', 'Address and contact, up to four lines')}</label><textarea id="brand-address" rows={4} value={brand.address} onChange={(e) => setBrand({ address: e.target.value })} /></div>
            <div className="field"><label htmlFor="brand-colour">{t('Farbe', 'Colour')}</label><input id="brand-colour" type="color" value={brand.colour} onChange={(e) => setBrand({ colour: e.target.value })} /></div>
            <div className="field"><label htmlFor="brand-notice">{t('Schutzvermerk oder Hinweis in der Legende', 'Copyright notice or remark in the legend')}</label><textarea id="brand-notice" rows={2} value={brand.notice} onChange={(e) => setBrand({ notice: e.target.value })} /></div>
            <Check label={t('Name des Programms klein am Rand', 'Name of the program, small in the margin')} checked={brand.program} onChange={(program) => setBrand({ program })} />
            {full && <div className="note warning">{t('Der Speicher des Browsers ist voll. Die Angaben gelten nur, bis das Programm geschlossen wird.', 'The storage of the browser is full. The entries last only until the program is closed.')}</div>}
          </>}
        </div>
        <div className="sheets-view">
          {svg ? <div className="sheet-paper" style={{ aspectRatio: `${shown!.w} / ${shown!.h}`, '--ratio': shown!.w / shown!.h } as React.CSSProperties} dangerouslySetInnerHTML={{ __html: svg }} /> : <p>{t('Kein Blatt gewählt.', 'No sheet chosen.')}</p>}
          {total > 1 && <div className="sheet-nav"><button disabled={now === 0} title={t('Voriges Blatt', 'Previous sheet')} onClick={() => setNo(now - 1)}>‹</button><span>{shown?.name}, {now + 1} / {total}</span><button disabled={now === total - 1} title={t('Nächstes Blatt', 'Next sheet')} onClick={() => setNo(now + 1)}>›</button></div>}
        </div>
      </div>
      {plans.model && !small && <div className="note warning">{t('Die Grafikkarte liefert kein Bild des Modells. Das Blatt bleibt auf Papier leer, das 3D-Modell in der PDF-Datei ist trotzdem enthalten.', 'The graphics card gives no picture of the model. The sheet stays empty on paper; the PDF file still contains the 3D model.')}</div>}
      {bad && <div className="note warning">{bad}</div>}
      <footer className="sheets-foot">
        <small>{plans.model && t('Das 3D-Modell lässt sich in Adobe Acrobat und Acrobat Reader am Computer drehen. Andere Programme und das Papier zeigen das Bild.', 'The 3D model can be turned in Adobe Acrobat and Acrobat Reader on a computer. Other programs and paper show the picture.')}</small>
        <button disabled={!total || busy} onClick={print}>{t('Drucken …', 'Print …')}</button>
        <button className="primary" disabled={!total || busy} onClick={() => void make()}>{busy ? t('Wird erstellt …', 'Working …') : plans.model ? t('3D-PDF speichern', 'Save 3D PDF') : t('PDF speichern', 'Save PDF')}</button>
      </footer>
    </Dialog>
  );
}
