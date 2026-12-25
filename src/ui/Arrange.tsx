import { useEffect, useMemo, useState } from 'react';
import { arranged, automatic, boxes, canTilt, circleArray, copies, dissolve, editGroup, gridArray, groupsOf, MAX_COPIES, membersOf, mirror, mirrored, moveBy, putAt, removeAll, tilt, toggle, turn, union, unitsOf, type Box } from '../core/arrange';
import { degrees, freeBox, heading, type Vec3 } from '../core/geometry';
import { fullName, type Group } from '../core/model';
import type { Solution } from '../core/engine';
import { editFree } from '../core/edit';
import { fmt, nameOf } from '../i18n';
import { useApp } from './context';
import { FitLengths } from './House';
import { BetweenRows, ClearFold, DistanceForm } from './Measure';
import { Fold } from './ProductData';
import { Check, Num, Pick, Row, Text } from './fields';

/** Values for moving, repeating or mirroring the selection. The result is shown in the 3D view before it is applied. */
export function ArrangeForm() {
  const { form } = useApp();
  return form === 'move' ? <MoveForm /> : form === 'array' ? <ArrayForm /> : form === 'mirror' ? <MirrorForm /> : form === 'distance' ? <DistanceForm /> : form === 'turn' ? <TurnForm /> : null;
}

type Result = { design: Parameters<typeof moveBy>[0]; ids: string[]; added: string[]; placed: Box[] } | null;

export function Frame({ title, result, children }: { title: string; result: Result; children: React.ReactNode }) {
  const { change, pick, movable, setForm, setGhosts, project, t } = useApp();
  const placed = useMemo(() => result?.placed ?? [], [result]);
  const { room } = project.design;
  const outside = placed.filter((b) => [room.length, room.width, room.height].some((size, k) => b.min[k]! < -1e-4 || b.max[k]! > size + 1e-4)).length;
  useEffect(() => { setGhosts(placed); return () => setGhosts([]); }, [placed, setGhosts]);
  return (
    <section className="arrange">
      <h3>{title}</h3>
      {children}
      {outside > 0 && <div className="note warning">{outside === 1 ? t('Ein Objekt liegt dann außerhalb des Raums.', 'One object would be outside the room.') : t(`${outside} Objekte liegen dann außerhalb des Raums.`, `${outside} objects would be outside the room.`)}</div>}
      <div className="addrow">
        <button className="primary" disabled={!result} onClick={() => { change(result!.design); pick([...movable, ...result!.added]); setForm(null); }}>{t('Anwenden', 'Apply')}</button>
        <button onClick={() => setForm(null)}>{t('Abbrechen', 'Cancel')}</button>
      </div>
    </section>
  );
}

const freeOf = (d: NonNullable<Result>['design'], ids: string[]) => (d.free ?? []).filter((x) => ids.includes(x.id)).map(freeBox);
/** Result of an operation on free products and plant components, with the boxes for the preview. */
export function preview(d: NonNullable<Result>['design'], geo: Solution['geo'], ids: string[], op: (d: NonNullable<Result>['design']) => NonNullable<Result>['design'], whole = false): Result {
  let placed: Box[] = [];
  const design = arranged(d, geo, ids, (x) => { const next = op(x); placed = freeOf(next, ids); return next; }, whole);
  return { design, ids, added: [], placed };
}

/** Free products of the selection. Only these can be copied; a component of the plant is inserted into its pipe instead. */
const useFree = () => { const { project, movable } = useApp(); return useMemo(() => movable.filter((id) => project.design.free?.some((x) => x.id === id)), [project.design, movable]); };
const useBox = (): Box => { const { project } = useApp(); const movable = useFree(); return useMemo(() => union(project.design.free!.filter((x) => movable.includes(x.id)).map(freeBox)), [project.design, movable]); };
const r3 = (v: number) => Math.round(v * 1000) / 1000;

function MoveForm() {
  const { project, sol, movable: all, t } = useApp();
  const [by, setBy] = useState<Vec3>([0, 0, 0]);
  const [copy, setCopy] = useState(false);
  const movable = useFree();
  const result = useMemo<Result>(() => {
    if (!by.some(Boolean)) return null;
    if (!copy) return preview(project.design, sol.geo, all, (x) => moveBy(x, all, by));
    const { design, added } = copies(project.design, movable, gridArray([2, 1, 1], [0, 0, 0]).map(() => (x) => ({ x: r3(x.x + by[0]), y: r3(x.y + by[1]), z: r3(x.z + by[2]) })));
    return { design, ids: added, added, placed: freeOf(design, added) };
  }, [project.design, sol, movable, all, by, copy]);
  return (
    <Frame title={t('Um einen Wert verschieben', 'Move by a distance')} result={result}>
      <div className="grid3">{(['Δx', 'Δy', 'Δz'] as const).map((l, k) => <Num key={l} label={l} unit="m" min={-100} max={100} value={by[k]} onChange={(v) => setBy(by.map((o, i) => (i === k ? v! : o)) as Vec3)} />)}</div>
      {movable.length === all.length && <Check label={t('Kopie verschieben, Original bleibt', 'Move a copy, keep the original')} checked={copy} onChange={setCopy} />}
    </Frame>
  );
}

/** Last angle that was typed; the next object usually needs the same one. */
let lastAngle = 90;
/** Components on a pipe stand at right angles because their pipes run along the walls. */
const upright = (d: NonNullable<Result>['design'], ids: string[], deg: number) => deg % 90 === 0 || ids.every((id) => d.free?.some((x) => x.id === id));

function OnlyRight() {
  const { t } = useApp();
  return <div className="note warning">{t('Bauteile auf einer Leitung drehen sich nur in Schritten von 90°, weil ihre Rohre rechtwinklig laufen. Freie Produkte drehen sich um jeden Winkel.', 'Components on a pipe turn only in steps of 90° because their pipes run at right angles. Free products turn by any angle.')}</div>;
}

/** Turns objects by a typed angle to either side; a single free product also shows its direction. */
export function TurnRow({ ids }: { ids: string[] }) {
  const { project: { design: d }, sol, change, t } = useApp();
  const [by, setBy] = useState(lastAngle);
  const x = ids.length === 1 ? d.free?.find((f) => f.id === ids[0]) : undefined;
  const ok = upright(d, ids, by);
  const go = (s: 1 | -1) => change(arranged(d, sol.geo, ids, (q) => turn(q, ids, s * by)));
  return <>
    <div className="turnrow">
      <button disabled={!ok || !by} onClick={() => go(-1)} aria-label={t('Gegen den Uhrzeigersinn drehen', 'Rotate anticlockwise')} title={t('Gegen den Uhrzeigersinn, von oben gesehen', 'Anticlockwise, seen from above')}>↺ {t('Links', 'Left')}</button>
      <Num label={t('Winkel', 'Angle')} unit="°" min={0} max={360} value={by} onChange={(v) => { lastAngle = v!; setBy(v!); }} />
      <button disabled={!ok || !by} onClick={() => go(1)} aria-label={t('Im Uhrzeigersinn drehen', 'Rotate clockwise')} title={t('Im Uhrzeigersinn, von oben gesehen', 'Clockwise, seen from above')}>↻ {t('Rechts', 'Right')}</button>
      {x && <Num label={t('Richtung', 'Direction')} unit="°" min={-360} max={360} value={degrees(x)} onChange={(v) => change(editFree(d, x.id, heading(v!)))} />}
    </div>
    {!ok && <OnlyRight />}
  </>;
}

function TurnForm() {
  const { project, sol, movable, t } = useApp();
  const [by, setBy] = useState(lastAngle);
  const [side, setSide] = useState<'cw' | 'ccw'>('cw');
  const ok = upright(project.design, movable, by);
  const deg = side === 'cw' ? by : -by;
  const result = useMemo<Result>(() => (ok && deg % 360 ? preview(project.design, sol.geo, movable, (x) => turn(x, movable, deg)) : null), [project.design, sol, movable, deg, ok]);
  return (
    <Frame title={t('Um einen Winkel drehen', 'Rotate by an angle')} result={result}>
      <Pick label={t('Drehsinn, von oben gesehen', 'Direction, seen from above')} value={side} options={[['cw', t('Im Uhrzeigersinn', 'Clockwise')], ['ccw', t('Gegen den Uhrzeigersinn', 'Anticlockwise')]]} onChange={setSide} />
      <Num label={t('Winkel', 'Angle')} unit="°" min={0} max={360} value={by} onChange={(v) => { lastAngle = v!; setBy(v!); }} />
      <div className="addrow">{[15, 30, 45, 90, 180].map((v) => <button key={v} onClick={() => { lastAngle = v; setBy(v); }}>{v}°</button>)}</div>
      <p className="muted">{t('Mehrere Objekte drehen sich gemeinsam um die Mitte der Auswahl.', 'Several objects turn together around the centre of the selection.')}</p>
      {!ok && <OnlyRight />}
    </Frame>
  );
}

function ArrayForm() {
  const { project, t } = useApp();
  const movable = useFree();
  const box = useBox();
  const { room } = project.design;
  const [type, setType] = useState<'grid' | 'circle'>('grid');
  const [count, setCount] = useState<Vec3>([3, 1, 1]);
  // Starts with a clear distance of 0.5 m, 0 m above each other.
  const [step, setStep] = useState<Vec3>(() => [0, 1, 2].map((k) => r3(box.max[k]! - box.min[k]! + (k < 2 ? 0.5 : 0))) as Vec3);
  const [n, setN] = useState(4);
  const [angle, setAngle] = useState(90);
  const [centre, setCentre] = useState<[number, number]>([r3(room.length / 2), r3(room.width / 2)]);
  const whole = (v: number | null) => Math.round(v!);
  const total = (type === 'grid' ? count[0] * count[1] * count[2] : n) - 1;
  const over = total * movable.length > MAX_COPIES;
  const result = useMemo<Result>(() => {
    if (total < 1 || over) return null;
    const { design, added } = copies(project.design, movable, type === 'grid' ? gridArray(count, step) : circleArray(project.design, movable, n, centre, angle));
    return { design, ids: added, added, placed: freeOf(design, added) };
  }, [project.design, movable, type, count, step, n, angle, centre, total, over]);
  const set3 = (v: Vec3, k: number, x: number) => v.map((o, i) => (i === k ? x : o)) as Vec3;
  return (
    <Frame title={t('Reihe oder Kreis (Array)', 'Row or circle (array)')} result={result}>
      <Pick label={t('Art', 'Type')} value={type} options={[['grid', t('Reihen, Spalten und Ebenen', 'Rows, columns and layers')], ['circle', t('Im Kreis, von oben gesehen', 'In a circle, seen from above')]]} onChange={setType} />
      {type === 'grid' ? <>
        <div className="grid3">{([t('Anzahl x', 'Count x'), t('Anzahl y', 'Count y'), t('Anzahl z', 'Count z')]).map((l, k) => <Num key={l} label={l} min={1} max={MAX_COPIES} value={count[k]} onChange={(v) => setCount(set3(count, k, whole(v)))} />)}</div>
        <div className="grid3">{([t('Abstand x', 'Spacing x'), t('Abstand y', 'Spacing y'), t('Abstand z', 'Spacing z')]).map((l, k) => <Num key={l} label={l} unit="m" min={-100} max={100} value={step[k]} onChange={(v) => setStep(set3(step, k, v!))} />)}</div>
        <p className="muted">{t('Anzahl mit Original, Abstand von Mitte zu Mitte.', 'Count includes the original, spacing from centre to centre.')}</p>
      </> : <>
        <div className="grid2">
          <Num label={t('Anzahl mit Original', 'Count with original')} min={2} max={MAX_COPIES} value={n} onChange={(v) => setN(whole(v))} />
          <Num label={t('Winkel je Schritt', 'Angle per step')} unit="°" min={-360} max={360} value={angle} onChange={(v) => setAngle(v!)} />
          <Num label={t('Mittelpunkt x', 'Centre x')} unit="m" min={-100} max={100} value={centre[0]} onChange={(v) => setCentre([v!, centre[1]])} />
          <Num label={t('Mittelpunkt y', 'Centre y')} unit="m" min={-100} max={100} value={centre[1]} onChange={(v) => setCentre([centre[0], v!])} />
        </div>
        <button onClick={() => setAngle(r3(360 / n))}>{t('Auf den ganzen Kreis verteilen', 'Spread over the full circle')}</button>
        <p className="muted">{angle % 90 ? t('Die Produkte behalten ihre Richtung. Bei Schritten von 90° drehen sie sich mit.', 'The products keep their direction. In steps of 90° they turn along.') : t('Die Produkte drehen sich mit.', 'The products turn along.')}</p>
      </>}
      {over && <div className="note warning">{t(`Höchstens ${MAX_COPIES} Kopien in einem Schritt.`, `At most ${MAX_COPIES} copies in one step.`)}</div>}
    </Frame>
  );
}

function MirrorForm() {
  const { project, t } = useApp();
  const movable = useFree();
  const box = useBox();
  const { room } = project.design;
  const [axis, setAxis] = useState<'x' | 'y'>('x');
  const [plane, setPlane] = useState(r3(room.length / 2));
  const [copy, setCopy] = useState(true);
  const k = axis === 'x' ? 0 : 1;
  const size = k ? room.width : room.length;
  const result = useMemo<Result>(() => {
    if (!copy) { const design = mirror(project.design, movable, k, plane); return { design, ids: movable, added: [], placed: freeOf(design, movable) }; }
    const { design, added } = copies(project.design, movable, [mirrored(k, plane)]);
    return { design, ids: added, added, placed: freeOf(design, added) };
  }, [project.design, movable, k, plane, copy]);
  return (
    <Frame title={t('Spiegeln (Symmetrie)', 'Mirror (symmetry)')} result={result}>
      <Pick label={t('Richtung', 'Direction')} value={axis} options={[['x', t('Links und rechts tauschen', 'Swap left and right')], ['y', t('Hinten und vorne tauschen', 'Swap back and front')]]} onChange={(a) => { setAxis(a); setPlane(r3((a === 'x' ? room.length : room.width) / 2)); }} />
      <Num label={t(`Spiegelebene bei ${axis}`, `Mirror plane at ${axis}`)} unit="m" min={-100} max={100} value={plane} onChange={(v) => setPlane(v!)} />
      <div className="addrow">
        <button onClick={() => setPlane(r3(size / 2))}>{t('Raummitte', 'Room centre')}</button>
        <button onClick={() => setPlane(r3((box.min[k] + box.max[k]) / 2))}>{t('Mitte der Auswahl', 'Centre of selection')}</button>
        <button onClick={() => setPlane(r3(box.min[k]))}>{k ? t('Hintere Kante', 'Back edge') : t('Linke Kante', 'Left edge')}</button>
        <button onClick={() => setPlane(r3(box.max[k]))}>{k ? t('Vordere Kante', 'Front edge') : t('Rechte Kante', 'Right edge')}</button>
      </div>
      <Check label={t('Kopie spiegeln, Original bleibt', 'Mirror a copy, keep the original')} checked={copy} onChange={setCopy} />
      <p className="muted">{t('Gespiegelt werden Platz und Richtung, nicht das Produkt selbst. Links- und Rechtsausführungen sind eigene Artikel und müssen getrennt gewählt werden.', 'Place and direction are mirrored, not the product itself. Left and right versions are separate articles and must be chosen separately.')}</p>
    </Frame>
  );
}

const kindName = (g: Group, t: (de: string, en: string) => string) => (g.kind === 'bundle' ? t('Bündel', 'Bundle') : g.parent ? t('Untergruppe', 'Subgroup') : t('Gruppe', 'Group'));

/** Properties of several selected objects. */
export function SelectionProps() {
  const { project, sol, picked, movable, pick, change, lang, t } = useApp();
  const d = project.design;
  const all = useMemo(() => boxes(d, sol.geo), [d, sol]);
  const units = unitsOf(d, picked);
  const group = units.length === 1 ? units[0]!.group : undefined;
  const list = picked.map((id) => all.get(id)).filter((b): b is Box => !!b);
  const b = list.length ? union(list) : null;
  const free = useFree();
  const fixed = picked.length - picked.filter((x) => movable.includes(x)).length;
  return (
    <div className="scroll">
      <section>
        <h2>{group ? group.name : t(`${picked.length} Objekte gewählt`, `${picked.length} objects selected`)}</h2>
        {group && <>
          <p className="muted">{kindName(group, t)}, {membersOf(d, group.id).length} {t('Objekte', 'objects')}{group.kind === 'bundle' && t('. Die Teile bleiben fest zusammen.', '. The parts stay fixed together.')}</p>
          <Text label={t('Name', 'Name')} value={group.name} onChange={(name) => name.trim() && change(editGroup(d, group.id, { name: name.trim() }))} />
        </>}
        {b && <Row label={t('Hüllmaß', 'Envelope')}>{b.max.map((v, k) => fmt(lang, (v - b.min[k]!) * 1000, 0)).join(' × ')} mm</Row>}
        {b && <Row label={t('Von', 'From')}>{b.min.map((v) => fmt(lang, v, 2)).join(' / ')} m</Row>}
        {fixed > 0 && <div className="note">{t(`${fixed} Objekte lassen sich hier nicht verschieben: Rohre folgen den Bauteilen, Heizkörper und Geräte eines Hauses stehen im Grundriss.`, `${fixed} objects cannot be moved here: pipes follow the components, heaters and appliances of a house are placed in the floor plan.`)}</div>}
        <FitLengths ids={picked} />
      </section>
      <ArrangeForm />
      <BetweenRows />
      {(movable.length > 0 || group) && <section>
        {movable.length > 0 && <TurnRow ids={movable} />}
        <div className="addrow">
          {movable.some((x) => d.places?.[x]) && <button onClick={() => change(automatic(d, movable))}>{t('Automatische Lage', 'Automatic position')}</button>}
          {group && !fixed && free.length === movable.length && <button onClick={() => change(editGroup(d, group.id, { kind: group.kind === 'bundle' ? 'group' : 'bundle' }))}>{group.kind === 'bundle' ? t('In Gruppe umwandeln', 'Change to group') : t('In Bündel umwandeln', 'Change to bundle')}</button>}
          {group && <button onClick={() => change(dissolve(d, group.id))}>{t('Auflösen', 'Dissolve')}</button>}
          {free.length > 0 && <button className="danger" onClick={() => { change(removeAll(d, free)); pick([]); }}>{t('Entfernen', 'Remove')}</button>}
        </div>
      </section>}
      <ClearFold ids={picked.filter((x) => all.has(x))} />
      <Fold id="picked" title={t('Auswahl', 'Selection')} note={`${picked.length}`} open>
        {units.length > 1 && <p className="muted">{t('Das erste Objekt ist der Bezug zum Ausrichten. Anklicken macht ein anderes zum Bezug.', 'The first object is the reference for aligning. Click another one to make it the reference.')}</p>}
        <ul className="tree">{units.slice(0, 200).map((u, i) => <li key={u.ids[0]}><button className={!i && units.length > 1 ? 'on ref' : ''} onClick={() => pick([...u.ids, ...picked.filter((x) => !u.ids.includes(x))])}><b>{u.group ? u.group.name : nameOf(sol, u.ids[0]!, lang)}</b>{!i && units.length > 1 && <span>{t('Bezug', 'Reference')}</span>}</button></li>)}</ul>
      </Fold>
    </div>
  );
}

/** Own position of one plant component. */
export function PlaceRows({ id }: { id: string }) {
  const { project: { design: d }, sol, change, setForm, t } = useApp();
  const s = sol.geo.spots.get(id);
  if (!s) return null;
  return <>
    <div className="grid3">{([t('Mitte x', 'Centre x'), t('Mitte y', 'Centre y'), t('Höhe z', 'Height z')]).map((l, k) => <Num key={l} label={l} unit="m" min={-100} max={100} value={r3(s.at[k]!)} onChange={(v) => change(putAt(d, sol.geo, id, { [k]: v! }))} />)}</div>
    <p className="muted">{s.own ? t('Von Hand gesetzt. Die Rohre folgen, Länge und Bögen gehen in die Berechnung ein.', 'Set by hand. The pipes follow; their length and elbows enter the calculation.') : t('Automatisch gesetzt. In der 3D-Ansicht ziehen oder hier Werte eingeben.', 'Placed automatically. Drag it in the 3D view or enter values here.')}</p>
    <TurnRow ids={[id]} />
    <div className="addrow">
      <button onClick={() => setForm('move')}>{t('Um Wert', 'By distance')}</button>
      {canTilt(d, sol.geo, id) && <button onClick={() => change(tilt(d, sol.geo, [id]))}>{t('90° kippen', 'Tilt 90°')}</button>}
      {s.own && <button onClick={() => change(automatic(d, [id]))}>{t('Automatische Lage', 'Automatic position')}</button>}
    </div>
  </>;
}

/** All free products of the room with their groups. */
export function GroupsTab() {
  const { project, sol, picked, pick, lang, t } = useApp();
  const d = project.design;
  const [closed, setClosed] = useState<string[]>([]);
  const free = d.free ?? [];
  const same = (ids: string[]) => ids.length > 0 && ids.every((x) => picked.includes(x));
  const click = (e: React.MouseEvent, ids: string[]) => {
    if (!(e.ctrlKey || e.metaKey || e.shiftKey)) pick(ids);
    else if (ids.length === 1) pick(toggle(d, ids[0]!, picked));
    else pick(same(ids) ? picked.filter((x) => !ids.includes(x)) : [...picked, ...ids.filter((x) => !picked.includes(x))]);
  };
  const branch = (parent: string | undefined, depth: number, bundle: string[] | null): React.ReactNode => <>
    {(d.groups ?? []).filter((g) => g.parent === parent).map((g) => {
      const ids = membersOf(d, g.id);
      const shut = closed.includes(g.id);
      const unit = bundle ?? (g.kind === 'bundle' ? ids : null);
      return <li key={g.id}><div className="gline" style={{ paddingLeft: depth * 14 }}>
        <button className="gfold" aria-expanded={!shut} aria-label={`${g.name}: ${t('auf- oder zuklappen', 'expand or collapse')}`} onClick={() => setClosed(shut ? closed.filter((x) => x !== g.id) : [...closed, g.id])}>{shut ? '▸' : '▾'}</button>
        <button className={same(ids) ? 'on' : ''} onClick={(e) => click(e, bundle ?? ids)} onContextMenu={(e) => { if (e.ctrlKey) { e.preventDefault(); click(e, bundle ?? ids); } }}><b>{g.name}</b><span>{kindName(g, t)}, {ids.length} {t('Objekte', 'objects')}</span></button>
      </div>{!shut && <ul>{branch(g.id, depth + 1, unit)}</ul>}</li>;
    })}
    {(d.groups?.find((g) => g.id === parent)?.parts ?? []).map((id) => <li key={id}><div className="gline" style={{ paddingLeft: depth * 14 + 22 }}><button className={picked.includes(id) ? 'on' : ''} onClick={(e) => click(e, [id])} onContextMenu={(e) => { if (e.ctrlKey) { e.preventDefault(); click(e, [id]); } }}>{nameOf(sol, id, lang)}<span>{t('Bauteil der Anlage', 'Plant component')}</span></button></div></li>)}
    {free.filter((x) => (parent ? x.group === parent : !groupsOf(d, x.id).length)).map((x) => <li key={x.id}><div className="gline" style={{ paddingLeft: depth * 14 + (depth ? 22 : 0) }}><button className={picked.includes(x.id) ? 'on' : ''} onClick={(e) => click(e, bundle ?? [x.id])} onContextMenu={(e) => { if (e.ctrlKey) { e.preventDefault(); click(e, bundle ?? [x.id]); } }}>{fullName(x.product)}<span>x {x.x} · y {x.y} · z {x.z} m</span></button></div></li>)}
  </>;
  return (
    <section>
      <p className="muted">{free.length || d.groups?.length ? t('Anklicken wählt aus, Strg+Klick nimmt dazu. Gruppen und Bündel entstehen im Menüband unter Ändern.', 'Click to select, Ctrl+click to add. Groups and bundles are made in the ribbon under Modify.') : t('Noch keine freien Produkte und keine Gruppen. Bauteile im Schema mit Strg+Klick zusammen wählen und im Menüband unter Ändern gruppieren.', 'No free products and no groups yet. Select components in the schematic with Ctrl+click and group them in the ribbon under Modify.')}</p>
      <ul className="tree gtree">{branch(undefined, 0, null)}</ul>
    </section>
  );
}
