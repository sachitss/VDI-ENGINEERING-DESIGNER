import { useMemo, useState } from 'react';
import type { Vec3 } from '../core/geometry';
import { layoutSchematic } from '../core/schematic';
import { outsidePose, poseAt, WALK, walkOf } from '../core/walk';
import { deck, slidesFor, type Picture, type Pictures, type SlideId } from '../io/deck';
import { AXES, cutRange, flatOf } from '../io/flat';
import { CONTENT, partsOf } from '../io/model3';
import { planSvg } from '../io/plan';
import { schematicSvg } from '../io/schematicSvg';
import { BRANDING, flatSheet, sheetSvg, SHEET, TITLE, type Branding } from '../io/sheet';
import { Dialog } from './Dialog';
import { Check, Text } from './fields';
import { useApp } from './context';
import type { Film } from './film';
import { flatPicture } from './poster';
import { kept, keep } from './print';
import { Stage, STAGE } from './stage';

/** Turns a drawing into a picture for the slides, without white margins. */
async function pixels(svg: string, long: number, crop?: { x: number; y: number; w: number; h: number; of: [number, number] }): Promise<Picture | undefined> {
  const img = new Image();
  const url = URL.createObjectURL(new Blob([svg], { type: 'image/svg+xml' }));
  try {
    img.src = url;
    await img.decode();
    const [w, h] = [img.naturalWidth || 1000, img.naturalHeight || 700];
    const k = long / Math.max(w, h);
    const c = document.createElement('canvas');
    const part = crop ? { x: (crop.x / crop.of[0]) * w * k, y: (crop.y / crop.of[1]) * h * k, w: (crop.w / crop.of[0]) * w * k, h: (crop.h / crop.of[1]) * h * k } : { x: 0, y: 0, w: w * k, h: h * k };
    [c.width, c.height] = [Math.round(part.w), Math.round(part.h)];
    const g = c.getContext('2d')!;
    g.fillStyle = '#fff'; g.fillRect(0, 0, c.width, c.height);
    g.drawImage(img, -part.x, -part.y, w * k, h * k);
    return { src: c.toDataURL('image/png'), w: c.width, h: c.height };
  } catch { return undefined; } finally { URL.revokeObjectURL(url); }
}
const base64 = (b: ArrayBuffer): Promise<string> => new Promise((ok, no) => { const r = new FileReader(); r.onload = () => ok(String(r.result).split(',')[1]!); r.onerror = no; r.readAsDataURL(new Blob([b])); });

interface DeckSet { off: SlideId[]; notes: boolean }
const DECK: DeckSet = { off: [], notes: true };

/** Makes a PowerPoint file of the project. */
export function DeckDialog({ film, onClose, onFilm, save }: { film: Film | null; onClose: () => void; /** Opens the window for the walk-through. */ onFilm: () => void; save: (name: string, data: ArrayBuffer) => void }) {
  const { t, lang, sol, project, setProject, vis } = useApp();
  const [set, setSet0] = useState<DeckSet>(() => kept('ved-deck', DECK));
  const change = (x: Partial<DeckSet>) => { const n = { ...set, ...x }; setSet0(n); keep('ved-deck', n); };
  const brand = useMemo(() => kept<Branding>('ved-branding', BRANDING), []);
  const [busy, setBusy] = useState('');
  const [note, setNote] = useState<{ text: string; bad?: boolean } | null>(null);
  const date = new Date().toLocaleDateString(lang === 'de' ? 'de-DE' : 'en-GB', { year: 'numeric', month: '2-digit', day: '2-digit' });
  const plays = film?.type === 'mp4';
  const slides = slidesFor(sol, plays);
  const NAME: Record<SlideId, string> = {
    title: t('Titel mit Rendering', 'Title with rendering'), facts: t('Projekt auf einen Blick', 'Project at a glance'), outside: t('Haus und Technik', 'House and services'), storeys: t('Ein Blatt je Geschoss mit Raumliste', 'One slide per storey with room list'),
    plant: t('Technikraum und Hauptkomponenten', 'Technical room and main components'), schematic: t('Anlagenschema', 'System schematic'), section: t('Schnitt durch das Haus', 'Section through the house'), film: t('Rundgang als Film', 'Walk-through film'),
    checks: t('Kollisionsprüfung und Prüfliste', 'Clash test and checks'), bom: t('Stückliste, Summen je Bauteilart', 'Bill of materials, totals per kind of part'), remember: t('Wichtige Punkte', 'Points to remember'), risks: t('Mögliche Fehlerquellen', 'Potential error sources'), next: t('Nächste Schritte', 'Next steps'),
  };
  const chosen = slides.filter((x) => !set.off.includes(x));
  const say = async (x: string) => { setBusy(x); await new Promise((r) => setTimeout(r, 30)); };

  const make = async () => {
    setNote(null);
    const need = (...x: SlideId[]) => x.some((k) => chosen.includes(k));
    const p: Pictures = { plans: [] };
    let dark = false;
    let cover = '';
    try {
      if (need('title', 'outside', 'plant', 'film')) {
        await say(t('Bilder des Modells …', 'Pictures of the model …'));
        try {
          const s = new Stage(sol, vis, STAGE);
          s.resize(1920, 1080);
          const around = (a: number, up: number, kind: 'outside' | 'services') => { s.draw(outsidePose(s.box, a, up), { kind, doors: [] }); return s.canvas.toDataURL('image/jpeg', 0.9); };
          p.outside = around(Math.PI * 0.32, 0.3, 'outside');
          // The library names every film cover .png, so it has to be one.
          cover = s.canvas.toDataURL('image/png');
          p.back = around(-Math.PI * 0.68, 0.3, 'outside');
          p.services = around(Math.PI * 0.32, 0.3, 'services');
          const room = sol.design.building?.storeys.flatMap((x) => x.rooms).find((x) => x.use === 'plant');
          const walk = walkOf(sol, s.box, { ...WALK, short: true });
          const take = room && walk.takes.find((x) => x.rooms.some((q) => q.room === room.id));
          if (take) { const i = take.rooms.findIndex((q) => q.room === room.id); const [a, b] = [take.rooms[i]!.from, take.rooms[i + 1]?.from ?? take.seconds]; s.draw(best(sol, take, a, b), take); p.plant = s.canvas.toDataURL('image/jpeg', 0.9); }
          else p.plant = p.services;
          s.dispose();
        } catch { dark = true; }
      }
      await say(t('Zeichnungen …', 'Drawings …'));
      const b = sol.design.building;
      if (need('storeys') && b) for (const [i, x] of b.storeys.entries()) p.plans[i] = x.rooms.length ? await pixels(planSvg(sol, i, lang, ''), 1900) : undefined;
      if (need('schematic')) p.schematic = await pixels(schematicSvg(sol, layoutSchematic(sol), lang), 2400);
      if (need('section') && b) {
        const parts = partsOf(sol, lang, { ...CONTENT, clear: false });
        const flat = flatOf(sol, parts, 'front', cutRange(sol, 'front') / 2);
        const set3 = { ...SHEET, legend: false };
        const pic = flatPicture(parts, { ...AXES.front, min: flat.min, max: flat.max, at: flat.at, look: 'edges' }, 2200);
        const x = flatSheet({ lang, project: project.name, brand, title: TITLE, set: set3, legend: { systems: [], notes: [] } }, flat, '', pic, null, 1, 1);
        // Only the drawing itself, without frame and title block.
        p.section = await pixels(sheetSvg(x), 3000, { x: 26, y: 16, w: x.w - 42, h: x.h - 96, of: [x.w, x.h] });
      }
      if (need('film') && film && cover) p.film = { data: `video/mp4;base64,${await base64(film.data)}`, cover };
      await say(t('PowerPoint-Datei …', 'PowerPoint file …'));
      const data = await deck(sol, project, p, { slides: chosen, notes: set.notes, lang, brand, date: project.sheet?.date || date });
      save(t('_Praesentation.pptx', '_presentation.pptx'), data);
      setNote(dark ? { bad: true, text: t('Gespeichert, aber ohne Renderings: Die Grafikkarte liefert kein Bild.', 'Saved, but without renderings: the graphics card gives no picture.') } : { text: t(`Gespeichert, ${chosen.length} Themen, ${Math.round(data.byteLength / 1e5) / 10} MB.`, `Saved, ${chosen.length} topics, ${Math.round(data.byteLength / 1e5) / 10} MB.`) });
    } catch (e) { setNote({ bad: true, text: `${t('Die Präsentation konnte nicht erstellt werden', 'The presentation could not be made')}: ${e instanceof Error ? e.message : String(e)}` }); }
    setBusy('');
  };
  const sheet = { ...TITLE, ...project.sheet };
  const field = (k: 'title' | 'subtitle' | 'client' | 'site', label: string) => <Text label={label} value={sheet[k]} onChange={(v) => setProject({ ...project, sheet: { ...sheet, [k]: v } })} />;
  return (
    <Dialog id="deck" title={t('PowerPoint-Präsentation', 'PowerPoint presentation')} cls="print deck" free onClose={onClose}>
      <h3>{t('Titelfolie', 'Title slide')}</h3>
      {field('title', t('Titel (leer = Projektname)', 'Title (empty = project name)'))}{field('subtitle', t('Zweiter Titel', 'Second title'))}{field('client', t('Auftraggeber', 'Client'))}{field('site', t('Adresse des Bauvorhabens', 'Address of the project'))}
      <h3>{t('Folien', 'Slides')}</h3>
      {slides.map((x) => <Check key={x} label={NAME[x]} checked={!set.off.includes(x)} onChange={(on) => change({ off: on ? set.off.filter((k) => k !== x) : [...set.off, x] })} />)}
      {!plays && <p className="quiet deck-film">{film ? t('Der aufgenommene Film ist eine WebM-Datei. PowerPoint kann nur MP4 einbetten.', 'The recorded film is a WebM file. PowerPoint can only embed MP4.') : t('Für eine Folie mit Film zuerst den Rundgang aufnehmen.', 'For a slide with a film, record the walk-through first.')} <button className="link" onClick={onFilm}>{t('Rundgang öffnen', 'Open the walk-through')}</button></p>}
      <Check label={t('Notizen für den Vortrag', 'Notes for the speaker')} checked={set.notes} onChange={(notes) => change({ notes })} />
      <p className="quiet">{t('Logo, Firma und Farbe kommen aus „3D-PDF, Blätter“, Register „Eigenes Aussehen“. Texte und Tabellen bleiben in PowerPoint änderbar.', 'Logo, company and colour come from “3D PDF, sheets”, tab “Your branding”. Texts and tables stay editable in PowerPoint.')}</p>
      {note && <div className={`note${note.bad ? ' warning' : ''}`} role="status">{note.text}</div>}
      <footer className="sheets-foot"><small>{busy}</small><button className="primary" disabled={!!busy || !chosen.length} onClick={() => void make()}>{busy ? t('Wird erstellt …', 'Working …') : t('PowerPoint speichern', 'Save PowerPoint')}</button></footer>
    </Dialog>
  );
}

/** The moment of a visit in which most plant components lie ahead. */
function best(sol: Parameters<typeof walkOf>[0], take: Parameters<typeof poseAt>[0], from: number, to: number) {
  const at = sol.geo.bodies.map((b) => (b.shape.type === 'box' ? b.shape.min.map((v, k) => (v + (b.shape as { max: Vec3 }).max[k]!) / 2) : b.shape.type === 'cyl' ? b.shape.a.map((v, k) => (v + (b.shape as { b: Vec3 }).b[k]!) / 2) : null)).filter((x): x is Vec3 => !!x);
  let [most, when] = [-1, from];
  for (let s = from; s <= to; s += 0.25) {
    const p = poseAt(take, s);
    const n = at.filter((q) => { const [dx, dy] = [q[0] - p.eye[0], q[1] - p.eye[1]]; const d = Math.hypot(dx, dy); return d < 6 && d > 0.6 && (dx * Math.cos(p.yaw) + dy * Math.sin(p.yaw)) / d > 0.8 && Math.abs(q[2] - p.eye[2]) < 2; }).length;
    if (n > most) { most = n; when = s; }
  }
  return poseAt(take, when);
}
