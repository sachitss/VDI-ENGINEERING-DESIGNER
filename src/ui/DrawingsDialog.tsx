import { useEffect, useRef, useState, type DragEvent } from 'react';
import { adjust, clearOf, drawingOf, fitted, houseFrom, outline, placeAll, pointsOf, removeUnderlay, roomsFrom, size, storeyFor, turned, UNITS, isWall, type P2 } from '../core/drawing';
import type { Design, Drawing, DrawingNote, Underlay } from '../core/model';
import { newProject, uid } from '../core/template';
import { fmt } from '../i18n';
import { DrawingError, openDrawing, type ImportError } from '../io/import/open';
import { isRevit, revitVersion } from '../io/import/rvt';
import { useApp, type Trace } from './context';
import { Dialog } from './Dialog';
import { Check, Num, Pick, Row } from './fields';

type Two = readonly [string, string];
const WHY: Record<ImportError, Two> = {
  kind: ['Dieses Format wird nicht gelesen. Möglich sind DWG, DXF und IFC.', 'This format is not read. DWG, DXF and IFC are possible.'],
  zip: ['Bitte die IFC-Datei zuerst aus dem ZIP-Archiv entpacken.', 'Please take the IFC file out of the ZIP archive first.'],
  damaged: ['Die Datei konnte nicht gelesen werden. Oft hilft es, sie im CAD-Programm als DXF 2018 neu zu speichern.', 'The file could not be read. It often helps to save it again as DXF 2018 in the CAD program.'],
  empty: ['Im Modellbereich dieser Datei sind keine Linien.', 'There are no lines in the model space of this file.'],
  worker: ['Diese Vorschau erlaubt keinen Import. Bitte die Datei des Programms direkt im Browser oder das Windows-Programm öffnen.', 'This preview does not allow an import. Please open the program file directly in the browser or use the Windows program.'],
};
const NOTE: Record<DrawingNote, (n: number) => Two> = {
  xref: (n) => [`${n} externe Referenzen fehlen, weil sie in eigenen Dateien liegen`, `${n} external references are missing because they are in files of their own`],
  proxy: (n) => [`${n} Objekte anderer Programme (z. B. AutoCAD Architecture) ohne lesbare Linien ausgelassen`, `${n} objects of other programs (e.g. AutoCAD Architecture) without readable lines left out`],
  solid: (n) => [`${n} 3D-Körper ausgelassen`, `${n} 3D solids left out`],
  cut: (n) => [`${n} Linien ausgelassen, weil die Zeichnung sehr groß ist`, `${n} lines left out because the drawing is very large`],
  failed: (n) => [`${n} Bauteile ohne lesbare Form`, `${n} parts without a readable shape`],
  noStorey: () => ['Die Datei hat keine Geschosse, daher ein Plan für das ganze Modell', 'The file has no storeys, so there is one plan for the whole model'],
};

/** Imports CAD and BIM files as a layout under the floor plans, and changes how they lie there. */
export function DrawingsDialog({ first, setFirst, ask, dropped, onClose }: { first: string | null; setFirst: (id: string | null) => void; /** Asks for a file at once when above 0 or raised. */ ask: number; /** Files dropped on the program. */ dropped: File[]; onClose: () => void }) {
  const { t, lang, project, change, setProject, storey, setStorey, goPlan, sol } = useApp();
  const input = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState('');
  const [bad, setBad] = useState<string[]>([]);
  const [found, setFound] = useState<Drawing[] | null>(null);
  const [revit, setRevit] = useState<{ name: string; version: number | null } | null>(null);
  const d = project.design;
  const list = d.underlays ?? [];
  const u = list.find((x) => x.id === first) ?? list.find((x) => x.storey === d.building?.storeys[storey]?.id) ?? list[0];

  useEffect(() => { if (ask) input.current!.click(); }, [ask]);

  const read = async (files: File[]) => {
    if (!files.length || busy) return;
    setBad([]); setRevit(null);
    const got: Drawing[] = [];
    const failed: string[] = [];
    for (const f of files) {
      setBusy(t(`${f.name} wird gelesen …`, `Reading ${f.name} …`));
      try {
        if (isRevit(f.name)) { setRevit({ name: f.name, version: await revitVersion(f) }); continue; }
        got.push(...await openDrawing(f));
      } catch (e) { failed.push(`${f.name}: ${t(...WHY[e instanceof DrawingError ? e.code : 'damaged'])}`); }
    }
    setBusy(''); setBad(failed);
    if (got.length) setFound(got);
  };
  useEffect(() => { if (dropped.length) void read(dropped); }, [dropped]);
  const drop = (e: DragEvent) => { if (e.dataTransfer.files.length) { e.preventDefault(); e.stopPropagation(); void read([...e.dataTransfer.files]); } };
  const go = (design: Design, us: Underlay[]) => { const n = design.building!.storeys.findIndex((s) => s.id === us[0]!.storey); if (n >= 0) setStorey(n); setFirst(us[0]!.id); setFound(null); goPlan(); };
  /** Puts the drawings under the storeys of this house, or of a new one. */
  const place = (picks: { drawing: Drawing; storey: string }[], fresh: boolean) => {
    if (fresh) {
      const design = houseFrom(picks.map((x) => x.drawing), lang);
      const levels = design.building!.storeys;
      const us = placeAll(picks.map((x, i) => ({ drawing: x.drawing, storey: levels[Math.min(i, levels.length - 1)]!.id })), design.building!);
      const name = picks[0]!.drawing.file.replace(/\.[^.]+$/, '');
      setProject({ ...newProject(name, lang), id: uid('p'), design: { ...design, underlays: us }, drawings: picks.map((x) => x.drawing) });
      const ground = us.find((x) => levels.findIndex((s) => s.id === x.storey && /erdgesch|^\s*eg\b|ground/i.test(s.name)) >= 0);
      go(design, ground ? [ground] : us);
      return;
    }
    const us = placeAll(picks, d.building!);
    change({ ...d, underlays: [...list, ...us] }, picks.map((x) => x.drawing));
    go(d, us);
  };

  return (
    <Dialog id="drawings" title={t('Zeichnungen als Layout', 'Drawings as layout')} cls="drawings" free onClose={onClose} header={<button className="primary" disabled={!!busy} onClick={() => input.current!.click()}>{t('Datei wählen …', 'Choose file …')}</button>}>
      <input ref={input} type="file" hidden multiple accept=".dwg,.dxf,.ifc,.rvt,.rfa" aria-label={t('Zeichnung', 'Drawing')} onChange={(e) => { const f = [...e.target.files ?? []]; e.target.value = ''; void read(f); }} />
      <div className="scroll" onDragOver={(e) => e.preventDefault()} onDrop={drop}>
        {busy && <p className="note" role="status">{busy}</p>}
        {bad.map((x) => <p key={x} className="note error" role="alert">{x}</p>)}
        {revit && <Revit {...revit} />}
        {found ? <Assign found={found} place={place} cancel={() => setFound(null)} />
          : u && drawingOf(project, u) ? <Settings key={u.id} u={u} drawing={drawingOf(project, u)!} pick={(id) => { setFirst(id); const n = sol.design.building!.storeys.findIndex((s) => s.id === list.find((x) => x.id === id)!.storey); if (n >= 0) setStorey(n); goPlan(); }} />
            : !busy && <button className="droparea" onClick={() => input.current!.click()}><b>{t('DWG, DXF oder IFC hierher ziehen oder klicken', 'Drag a DWG, DXF or IFC file here, or click')}</b><span>{t('Die Zeichnung liegt danach unter dem Grundriss. Räume, Wände und Geräte rasten an ihren Linien ein.', 'The drawing then lies under the floor plan. Rooms, walls and appliances snap to its lines.')}</span><span>{t('Aus Revit: dort als IFC oder DWG exportieren. Eine RVT-Datei zeigt hier, wie das geht.', 'From Revit: export as IFC or DWG there. An RVT file shows how to do that here.')}</span></button>}
      </div>
    </Dialog>
  );
}

function Revit({ name, version }: { name: string; version: number | null }) {
  const { t } = useApp();
  return <section className="revit">
    <h3>{version ? t(`${name} stammt aus Revit ${version}`, `${name} comes from Revit ${version}`) : name}</h3>
    <p>{t('Revit-Dateien haben ein geschlossenes Format. Nur Revit selbst kann das Gebäude daraus lesen. Der Weg über IFC bringt Geschosse, Höhen und Räume mit:', 'Revit files have a closed format. Only Revit itself can read the building from them. The way through IFC brings storeys, heights and rooms along:')}</p>
    <ol>
      <li>{version ? t(`Die Datei in Revit ${version} oder neuer öffnen.`, `Open the file in Revit ${version} or later.`) : t('Die Datei in Revit öffnen.', 'Open the file in Revit.')}</li>
      <li>{t('Datei > Exportieren > IFC wählen, Version „IFC4 Reference View“ oder „IFC2x3 Coordination View 2.0“.', 'Choose File > Export > IFC, version “IFC4 Reference View” or “IFC2x3 Coordination View 2.0”.')}</li>
      <li>{t('Unter „Setup ändern“ die Räume mit ausgeben, damit sie hier als Räume übernommen werden können.', 'Under “Modify setup” also export the rooms, so that they can be taken over as rooms here.')}</li>
      <li>{t('Die IFC-Datei hier öffnen. Nur ein Grundriss nötig? Dann Datei > Exportieren > CAD-Formate > DWG.', 'Open the IFC file here. Only one floor plan needed? Then File > Export > CAD Formats > DWG.')}</li>
    </ol>
  </section>;
}

/** Which storey gets which plan of the file. */
function Assign({ found, place, cancel }: { found: Drawing[]; place: (p: { drawing: Drawing; storey: string }[], fresh: boolean) => void; cancel: () => void }) {
  const { t, lang, project, storey } = useApp();
  const b = project.design.building;
  const [to, setTo] = useState<Record<string, string>>(() => Object.fromEntries(found.map((x) => [x.id, (b && (storeyFor(x, found.filter((q) => q.file === x.file), b) ?? (x.level ? '' : b.storeys[Math.min(storey, b.storeys.length - 1)]!.id))) || ''])));
  const [use, setUse] = useState<Record<string, boolean>>(() => Object.fromEntries(found.map((x) => [x.id, true])));
  const [fresh, setFresh] = useState(!b);
  const taken = found.filter((x) => use[x.id] && (fresh || to[x.id]));
  const sizeOf = (x: Drawing) => { const [l, w] = size(x); return `${fmt(lang, l, 1)} × ${fmt(lang, w, 1)} m`; };
  return <section>
    <h3>{t('Gefundene Pläne', 'Plans found')}</h3>
    {b && <div className="choice2">
      <label className="check"><input type="radio" checked={!fresh} onChange={() => setFresh(false)} /> {t('In dieses Haus legen', 'Put into this house')}</label>
      <label className="check"><input type="radio" checked={fresh} onChange={() => setFresh(true)} /> {t('Neues Projekt mit den Maßen und Geschossen der Datei', 'New project with the size and storeys of the file')}</label>
    </div>}
    {!b && <p className="muted">{t('Dieses Projekt hat noch kein Haus. Es entsteht ein neues Projekt mit den Geschossen und Maßen der Datei. Das jetzige bleibt gespeichert.', 'This project has no house yet. A new project is made with the storeys and size of the file. The present one stays stored.')}</p>}
    <div className="tablewrap"><table><thead><tr><th>{t('Plan', 'Plan')}</th><th>{t('Größe', 'Size')}</th><th>{fresh ? t('Lichte Höhe', 'Clear height') : t('Geschoss im Haus', 'Storey of the house')}</th></tr></thead><tbody>
      {found.map((x) => <tr key={x.id}>
        <td><label className="check"><input type="checkbox" checked={!!use[x.id]} onChange={(e) => setUse({ ...use, [x.id]: e.target.checked })} /> {x.name}{found.length > 1 && x.name !== x.file ? <span className="muted"> {x.file}</span> : null}</label></td>
        <td>{sizeOf(x)}</td>
        <td>{fresh ? (x.level ? `${fmt(lang, clearOf(x), 2)} m` : t('Startwert 2,60 m', 'Starting value 2.60 m')) : <select aria-label={t(`Geschoss für ${x.name}`, `Storey for ${x.name}`)} value={to[x.id]} onChange={(e) => setTo({ ...to, [x.id]: e.target.value })}><option value="">{t('nicht verwenden', 'do not use')}</option>{b!.storeys.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}</select>}</td>
      </tr>)}
    </tbody></table></div>
    {fresh && found.some((x) => x.level) && <p className="muted">{t('Die lichte Höhe ist der Abstand der Geschosse in der Datei, weniger 0,42 m für Decke und Fußboden. Bitte prüfen.', 'The clear height is the distance of the storeys in the file, less 0.42 m for slab and floor. Please check.')}</p>}
    <p className="actions"><button className="primary" disabled={!taken.length} onClick={() => place(taken.map((drawing) => ({ drawing, storey: to[drawing.id]! })), fresh)}>{t('Übernehmen', 'Apply')}</button> <button onClick={cancel}>{t('Abbrechen', 'Cancel')}</button></p>
  </section>;
}

function Settings({ u, drawing, pick }: { u: Underlay; drawing: Drawing; pick: (id: string) => void }) {
  const { t, lang, project, change, trace, setTrace, goPlan, setStorey } = useApp();
  const k = lang === 'de' ? 0 : 1;
  const d = project.design;
  const b = d.building!;
  const [said, setSaid] = useState<string | null>(null);
  const [fade, setFade] = useState<number | null>(null);
  const put = (patch: Partial<Underlay>) => change(adjust(project, d, u.id, patch));
  const o = outline(drawing, u);
  const [w, h] = [o.max[0] - o.min[0], o.max[1] - o.min[1]];
  const mid: P2 = [(o.min[0] + o.max[0]) / 2, (o.min[1] + o.max[1]) / 2];
  const corner: P2 = [-b.outerWall, -b.outerWall];
  const known = UNITS.find(([, m]) => Math.abs(m / u.unit - 1) < 1e-6)?.[0] ?? 'm';
  const tool = (x: Trace['tool'], label: string, hint: string) => <button className={trace?.id === u.id && trace.tool === x ? 'on' : ''} aria-pressed={trace?.id === u.id && trace.tool === x} title={hint} onClick={() => { const n = b.storeys.findIndex((s) => s.id === u.storey); if (n >= 0) setStorey(n); goPlan(); setTrace(trace?.id === u.id && trace.tool === x ? null : { id: u.id, tool: x }); }}>{label}</button>;
  const layers = drawing.layers.map((l) => l.name);
  const rooms = () => {
    const r = roomsFrom(d, drawing, u);
    if (r.added) change(r.design);
    const names = (w: 'shape' | 'place') => r.left.filter((x) => x.why === w).map((x) => x.name).join(', ');
    setSaid([t(`Übernommene Räume: ${r.added}.`, `Rooms taken over: ${r.added}.`), names('shape') && t(`Nicht rechteckig, bitte selbst zeichnen: ${names('shape')}.`, `Not rectangular, please draw yourself: ${names('shape')}.`), names('place') && t(`Kein Platz, zu klein oder außerhalb des Hauses: ${names('place')}.`, `No space, too small or outside the house: ${names('place')}.`)].filter(Boolean).join(' '));
  };
  return <>
    <section>
      <h3>{t('Zeichnungen', 'Drawings')}</h3>
      <ul className="dlist">{d.underlays!.map((x) => { const q = drawingOf(project, x); return <li key={x.id} className={x.id === u.id ? 'on' : ''}>
        <input type="checkbox" checked={!x.off} aria-label={t(`${q?.file} zeigen`, `Show ${q?.file}`)} onChange={(e) => change({ ...d, underlays: d.underlays!.map((y) => (y.id === x.id ? { ...y, off: !e.target.checked } : y)) })} />
        <button className="plain" onClick={() => pick(x.id)}>{q?.file ?? '?'}<span className="muted"> {q && q.kind === 'ifc' ? `${q.name}, ` : ''}{b.storeys.find((s) => s.id === x.storey)?.name}</span></button>
        <button aria-label={t(`${q?.file} entfernen`, `Remove ${q?.file}`)} onClick={() => { if (trace?.id === x.id) setTrace(null); change(removeUnderlay(d, x.id)); }}>×</button>
      </li>; })}</ul>
      {drawing.notes.map(([n, count, names]) => <p key={n} className="note warning">{t(...NOTE[n](count))}{names?.length ? `: ${(names as string[]).join(', ')}` : ''}.</p>)}
    </section>
    <section>
      <h3>{t('Maßstab', 'Scale')}</h3>
      <Pick label={t('Einheit der Zeichnung', 'Unit of the drawing')} value={known} options={UNITS.map(([n]) => [n, { mm: 'mm', cm: 'cm', dm: 'dm', m: 'm', inch: t('Zoll', 'inch'), foot: t('Fuß', 'foot') }[n]])} onChange={(v) => { const unit = UNITS.find(([n]) => n === v)![1]; const next = { ...u, unit, scale: 1 }; put({ unit, scale: 1, ...fitted(drawing, next, corner) }); }} />
      <Row label={drawing.walls ? t('Wände, Länge × Breite', 'Walls, length × width') : t('Zeichnung, Länge × Breite', 'Drawing, length × width')}>{fmt(lang, w, 2)} × {fmt(lang, h, 2)} m</Row>
      {!drawing.sure && drawing.unit === u.unit && u.scale === 1 && <p className="note warning">{t('Die Datei nennt keine passende Einheit. Diese ist aus der Größe geschätzt. Bitte mit einer bekannten Länge prüfen.', 'The file names no unit that fits. This one is estimated from the size. Please check it with a known length.')}</p>}
      <div className="btns">{tool('measure', t('Bekannte Länge messen', 'Measure a known length'), t('Zwei Punkte anklicken und ihren wahren Abstand eingeben', 'Click two points and enter their true distance'))}</div>
      <Num label={t('Korrektur', 'Correction')} unit="×" value={Math.round(u.scale * 1e6) / 1e6} min={0.0001} max={10000} onChange={(v) => { const n = { ...u, scale: v! }; put({ scale: v!, ...fitted(drawing, n, o.min) }); }} />
    </section>
    <section>
      <h3>{t('Lage', 'Position')}</h3>
      {drawing.kind !== 'ifc' && <Pick label={t('Geschoss', 'Storey')} value={u.storey} options={b.storeys.map((s) => [s.id, s.name])} onChange={(storey) => { put({ storey }); setStorey(b.storeys.findIndex((s) => s.id === storey)); }} />}
      <div className="btns">
        {tool('zero', t('Nullpunkt setzen', 'Set zero point'), t('Innere Ecke der Außenwand hinten links anklicken. Sie wird die Ecke des Hauses.', 'Click the inner corner of the outer wall at the back left. It becomes the corner of the house.'))}
        {tool('move', t('Verschieben', 'Move'), t('Einen Punkt der Zeichnung und dann sein Ziel anklicken', 'Click a point of the drawing and then its target'))}
        {tool('level', t('Ausrichten', 'Level'), t('Zwei Punkte einer Wand anklicken. Sie liegt danach waagerecht oder senkrecht.', 'Click two points of a wall. It then runs level or upright.'))}
        <button onClick={() => put(fitted(drawing, u, corner))} title={t('Legt die Ecke der Wände an die Ecke des Hauses', 'Puts the corner of the walls at the corner of the house')}>{t('An Hausecke', 'To house corner')}</button>
      </div>
      <div className="btns">
        {tool('size', t('Hausmaße abgreifen', 'Take house size'), t('Zwei gegenüberliegende innere Ecken der Außenwände anklicken. Länge und Breite des Hauses folgen.', 'Click two opposite inner corners of the outer walls. Length and width of the house follow.'))}
        {!!drawing.spaces?.length && <button onClick={rooms} title={t('Rechteckige Räume der IFC-Datei werden Räume des Hauses', 'Rectangular rooms of the IFC file become rooms of the house')}>{t(`Räume übernehmen (${drawing.spaces.length})`, `Take over rooms (${drawing.spaces.length})`)}</button>}
      </div>
      {said && <p className="note" role="status">{said}</p>}
      <div className="grid3">
        <Num label={t('Links', 'Left')} unit="m" value={cm(o.min[0])} min={-1000} max={1000} onChange={(v) => put(fitted(drawing, u, [v!, o.min[1]]))} />
        <Num label={t('Oben', 'Top')} unit="m" value={cm(o.min[1])} min={-1000} max={1000} onChange={(v) => put(fitted(drawing, u, [o.min[0], v!]))} />
        <Num label={t('Drehung', 'Rotation')} unit="°" value={Math.round(u.turn * 1000) / 1000} min={-360} max={360} onChange={(v) => put(turned(u, v! - u.turn, mid))} />
      </div>
      <div className="btns"><button onClick={() => put(turned(u, 90, mid))}>{t('90° links', '90° left')}</button><button onClick={() => put(turned(u, -90, mid))}>{t('90° rechts', '90° right')}</button></div>
    </section>
    <section>
      <h3>{t('Darstellung', 'Appearance')}</h3>
      <label className="field"><span>{t('Deckkraft', 'Opacity')}</span><input type="range" min={0.1} max={1} step={0.05} value={fade ?? u.opacity} onChange={(e) => setFade(Number(e.target.value))} onPointerUp={() => { if (fade !== null) put({ opacity: fade }); setFade(null); }} onKeyUp={() => { if (fade !== null) put({ opacity: fade }); setFade(null); }} /></label>
      <Check label={t('Farben der Datei', 'Colours of the file')} checked={!!u.colours} onChange={(colours) => put({ colours })} />
      <Check label={t('Zeiger rastet an den Linien ein', 'Pointer snaps to the lines')} checked={!u.loose} onChange={(v) => put({ loose: !v })} />
      <Check label={t('Auch in 3D auf dem Boden zeigen', 'Also show on the floor in 3D')} checked={!!u.in3d} onChange={(in3d) => put({ in3d })} />
    </section>
    <section>
      <h3>{t('Layer', 'Layers')} <span className="muted">{layers.length - u.hidden.length}/{layers.length}, {pointsOf(drawing).toLocaleString(lang)} {t('Punkte', 'points')}</span></h3>
      <div className="btns"><button onClick={() => put({ hidden: [] })}>{t('Alle', 'All')}</button><button onClick={() => put({ hidden: layers })}>{t('Keine', 'None')}</button>{drawing.layers.some(isWall) && <button onClick={() => put({ hidden: drawing.layers.filter((l) => !isWall(l)).map((l) => l.name) })}>{t('Nur Wände', 'Only walls')}</button>}</div>
      <ul className="dlist layers">{drawing.layers.map((l) => <li key={l.name}><label className="check"><input type="checkbox" checked={!u.hidden.includes(l.name)} onChange={(e) => put({ hidden: e.target.checked ? u.hidden.filter((x) => x !== l.name) : [...u.hidden, l.name] })} /> <i style={{ background: l.colour }} /> {IFC[l.name]?.[k] ?? l.name}</label></li>)}</ul>
    </section>
  </>;
}
const cm = (v: number) => Math.round(v * 1000) / 1000;
const IFC: Record<string, Two> = { IfcWall: ['Wände', 'Walls'], IfcColumn: ['Stützen, Träger', 'Columns, beams'], IfcDoor: ['Türen', 'Doors'], IfcWindow: ['Fenster', 'Windows'], IfcStair: ['Treppen, Geländer', 'Stairs, railings'], IfcFurniture: ['Möbel', 'Furniture'], IfcFlowTerminal: ['Sanitärobjekte', 'Sanitary fixtures'], IfcSlab: ['Decken', 'Slabs'], IfcSpace: ['Räume', 'Rooms'], IfcOther: ['Übrige Bauteile', 'Other parts'] };
