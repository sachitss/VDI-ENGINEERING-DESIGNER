import type { Solution } from '../core/engine';
import { useEffect, useMemo, useRef, useState } from 'react';
import { materialType, MATERIALS, OBJECT_GROUP, objectColour, objectOf, objectOfPart, OBJECTS } from '../core/objects';
import { DIN, layerOf, readLibrary, SCHEMES, system, SYSTEMS, TRADE, usedSystems, type Library, type Scheme, type Shown, type Trade } from '../core/systems';
import { useApp } from './context';
import { Fold } from './ProductData';

/** Colour of a system; a second colour is shown as rings, as on a pipe label. */
export function Swatch({ x }: { x: Pick<Shown, 'colour' | 'stripe'> }) {
  return <i className="swatch" style={{ background: x.stripe ? `repeating-linear-gradient(90deg, ${x.colour} 0 6px, ${x.stripe} 6px 9px)` : x.colour }} />;
}

/** Systems of the heating plant, then those of all other pipes, ducts and cables. */
export function systemsIn(sol: Solution): Shown[] {
  const d = sol.design;
  const own = usedSystems(d, sol.net.pipes.values());
  return [...own, ...[...new Set(sol.extras.flatMap((x) => x.line?.sys ?? []))].filter((id) => !own.some((x) => x.id === id)).map((id) => system(d.library, id))];
}

/** The systems of the project with their colours, in a corner of the drawing. */
export function SystemLegend({ solid }: { /** In the 3D view, which can show materials instead. */ solid?: boolean }) {
  const { sol, lang, vis } = useApp();
  const k = lang === 'de' ? 0 : 1;
  const d = sol.design;
  const list = systemsIn(sol);
  if (!list.length) return null;
  if (vis.byMaterial && solid) { const m = materialType(d.library, d.rules.material); return <ul className="legend systems"><li><Swatch x={m} />{m.name[k]}</li></ul>; }
  return <ul className="legend systems">{list.map((x) => <li key={x.id}><Swatch x={x} /><b>{x.code}</b>{x.name[k]}</li>)}</ul>;
}

/** Commits when the picker closes: every step in between would be one undo step and one calculation. */
function Colour({ label, value, onChange }: { label: string; value: string; onChange: (v: string) => void }) {
  const ref = useRef<HTMLInputElement>(null);
  const latest = useRef(onChange);
  latest.current = onChange;
  useEffect(() => { ref.current!.value = value; }, [value]);
  useEffect(() => { const el = ref.current!; const h = () => latest.current(el.value); el.addEventListener('change', h); return () => el.removeEventListener('change', h); }, []);
  return <input ref={ref} type="color" aria-label={label} title={label} defaultValue={value} />;
}

function Code({ label, value, onChange }: { label: string; value: string; onChange: (v: string) => void }) {
  const [text, setText] = useState(value);
  useEffect(() => setText(value), [value]);
  const commit = () => { if (text.trim() !== value) onChange(text.trim()); };
  return <input className="code" aria-label={label} maxLength={12} data-clean={text === value} value={text} onChange={(e) => setText(e.target.value)} onBlur={commit} onKeyDown={(e) => e.key === 'Enter' && commit()} />;
}

export function LibraryTab() {
  const { sol, lang, t, project, change } = useApp();
  const k = lang === 'de' ? 0 : 1;
  const d = project.design;
  const lib = d.library;
  const [only, setOnly] = useState(false);
  const [bad, setBad] = useState(false);
  const file = useRef<HTMLInputElement>(null);
  const used = useMemo(() => new Set(usedSystems(d, sol.net.pipes.values()).map((x) => x.id)), [d, sol]);
  const parts = useMemo(() => new Set([...[...sol.net.components.values()].map((c) => objectOf(d, c).id), ...(d.free ?? []).map((x) => objectOfPart(x.product.part).id)]), [d, sol]);
  const set = (p: Partial<Library>) => {
    const next = Object.fromEntries(Object.entries({ ...lib, ...p }).filter(([, v]) => v !== undefined && (typeof v !== 'object' || Object.keys(v).length))) as Library;
    const { library: _, ...rest } = d;
    change(Object.keys(next).length ? { ...rest, library: next } : rest);
  };
  /** Values equal to the delivered ones are not kept. */
  const setSystem = (id: string, p: { code?: string; colour?: string } | null) => {
    const { [id]: old, ...rest } = lib?.systems ?? {};
    const own = Object.fromEntries(Object.entries({ ...old, ...p }).filter(([, v]) => v));
    if (own.code === SYSTEMS.find((x) => x.id === id)!.code) delete own.code;
    set({ systems: p && Object.keys(own).length ? { ...rest, [id]: own } : rest });
  };
  const setColour = (kind: 'objects' | 'materials', id: string, v: string | null) => { const { [id]: _, ...rest } = lib?.[kind] ?? {}; set({ [kind]: v ? { ...rest, [id]: v } : rest }); };
  const reset = (name: string, run: () => void) => <button className="reset" title={t('Auslieferungswert', 'Delivered value')} aria-label={`${name}: ${t('Auslieferungswert', 'delivered value')}`} onClick={run}>↺</button>;
  const store = () => {
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([JSON.stringify({ format: 'ved-library', version: 1, library: lib ?? {} }, null, 1)], { type: 'application/json' }));
    a.download = t('Farbbibliothek.json', 'Colour_library.json');
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 10_000);
  };
  const open = async (f: File) => {
    let next: Library | null = null;
    try { next = readLibrary(JSON.parse(await f.text()), { objects: OBJECTS.map((x) => x.id), materials: MATERIALS.map((x) => x.id) }); } catch { /* reported below */ }
    setBad(!next);
    if (next) set({ scheme: undefined, ...next });
  };
  const all = SYSTEMS.map((x) => system(lib, x.id)).filter((x) => !only || used.has(x.id));
  return (
    <div className="libs">
      <div className="libbar">
        <label>{t('Farben', 'Colours')} <select value={lib?.scheme ?? 'drawing'} onChange={(e) => set({ scheme: e.target.value === 'drawing' ? undefined : (e.target.value as Scheme) })}>{(Object.keys(SCHEMES) as Scheme[]).map((x) => <option key={x} value={x}>{SCHEMES[x][k]}</option>)}</select></label>
        <label><input type="checkbox" checked={only} onChange={(e) => setOnly(e.target.checked)} /> {t('Nur im Projekt verwendete', 'Only those used in the project')}</label>
        <button onClick={store}>{t('Bibliothek speichern', 'Save library')}</button>
        <button onClick={() => file.current!.click()}>{t('Bibliothek laden', 'Load library')}</button>
        <button disabled={!lib} onClick={() => set({ scheme: undefined, systems: undefined, objects: undefined, materials: undefined })}>{t('Alles zurücksetzen', 'Reset everything')}</button>
        <input ref={file} type="file" accept=".json" hidden data-lib onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ''; if (f) void open(f); }} />
        {bad && <span className="err" role="alert">{t('Diese Datei ist keine Farbbibliothek.', 'This file is not a colour library.')}</span>}
        <p className="muted">{t('Farben und Codes gelten für dieses Projekt, in allen Ansichten und Exporten. Sie ändern keine Berechnung. Geplant und berechnet werden nur die Heizungssysteme; die übrigen stehen für die Koordination bereit.', 'Colours and codes apply to this project, in all views and exports. They change no calculation. Only the heating systems are planned and calculated; the others are ready for coordination.')}</p>
      </div>
      <Fold id="libsystems" title={t('Systeme', 'Systems')} note={`${all.length}`} open>
        <table><thead><tr><th>{t('Farbe', 'Colour')}</th><th>Code</th><th>{t('System', 'System')}</th><th>{t('Durchflussstoff nach DIN 2403', 'Medium after DIN 2403')}</th><th className="n">{t('AutoCAD-Farbe', 'AutoCAD colour')}</th><th>{t('Linie', 'Line')}</th><th>{t('Layer', 'Layer')}</th><th>IFC</th><th /></tr></thead>
          {(Object.keys(TRADE) as Trade[]).map((g) => { const list = all.filter((x) => x.trade === g); return list.length > 0 && <tbody key={g}><tr><td className="group" colSpan={9}>{TRADE[g][k]}</td></tr>
            {list.map((x) => <tr key={x.id} data-sys={x.id} className={used.has(x.id) ? 'used' : ''}>
              <td><Colour label={`${t('Farbe', 'Colour')} ${x.name[k]}`} value={x.colour} onChange={(colour) => setSystem(x.id, { colour })} /> {x.stripe && <Swatch x={x} />}</td>
              <td><Code label={`Code ${x.name[k]}`} value={x.code} onChange={(code) => setSystem(x.id, { code })} /></td>
              <td>{x.name[k]}</td><td>{x.din === undefined ? '' : <><Swatch x={DIN[x.din]} /> {x.din} {DIN[x.din].name[k]}, {DIN[x.din].ral}</>}</td>
              <td className="n">{x.aci}</td><td>{x.dashed ? t('gestrichelt', 'dashed') : t('durchgezogen', 'solid')}</td><td>{layerOf(x)}</td><td>{x.ifc}</td><td>{x.own && reset(x.name[k], () => setSystem(x.id, null))}</td></tr>)}</tbody>; })}
        </table>
      </Fold>
      <Fold id="libobjects" title={t('Objekte und Bauteilarten', 'Objects and part types')} note={`${OBJECTS.filter((x) => !only || parts.has(x.id)).length}`} open>
        <table><thead><tr><th>{t('Farbe', 'Colour')}</th><th>{t('Gruppe', 'Group')}</th><th>{t('Bauteilart', 'Part type')}</th><th>IFC</th><th>{t('Typ', 'Type')}</th><th>VDI 3805 {t('Blatt', 'part')}</th><th>{t('Material im Bild', 'Material in the picture')}</th><th /></tr></thead>
          <tbody>{OBJECTS.filter((x) => !only || parts.has(x.id)).map((x) => <tr key={x.id} data-obj={x.id} className={parts.has(x.id) ? 'used' : ''}>
            <td><Colour label={`${t('Farbe', 'Colour')} ${x.name[k]}`} value={objectColour(lib, x)} onChange={(v) => setColour('objects', x.id, v)} /></td>
            <td>{OBJECT_GROUP[x.group][k]}</td><td>{x.name[k]}</td><td>{x.ifc[0]}</td><td>{x.ifc[1].replace(/\./g, '')}</td><td>{x.part ?? ''}</td><td>{materialType(lib, x.look).name[k]}</td><td>{lib?.objects?.[x.id] && reset(x.name[k], () => setColour('objects', x.id, null))}</td></tr>)}</tbody></table>
      </Fold>
      <Fold id="libmaterials" title={t('Material', 'Materials')} note={`${MATERIALS.length}`} open>
        <table><thead><tr><th>{t('Farbe', 'Colour')}</th><th>{t('Material', 'Material')}</th><th>{t('Maßnorm im Programm', 'Dimension standard in the program')}</th><th /></tr></thead>
          <tbody>{MATERIALS.map((x) => <tr key={x.id} data-mat={x.id}><td><Colour label={`${t('Farbe', 'Colour')} ${x.name[k]}`} value={materialType(lib, x.id).colour} onChange={(v) => setColour('materials', x.id, v)} /></td><td>{x.name[k]}</td><td>{x.note?.[k] ?? ''}</td><td>{lib?.materials?.[x.id] && reset(x.name[k], () => setColour('materials', x.id, null))}</td></tr>)}</tbody></table>
      </Fold>
    </div>
  );
}
