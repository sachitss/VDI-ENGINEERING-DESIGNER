import type { Stair, StairType } from '../core/model';
import { addStair, canStair, editStair, LIMITS, PACE, removeStair, STAIR, STAIR_TYPES, stairsOf, stepsFor, type Stairway } from '../core/stairs';
import { fmt, stairFault } from '../i18n';
import { useApp } from './context';
import { Check, Num, Pick, Row, Text } from './fields';
import { Fold } from './ProductData';

/** Names for the ribbon. */
export const SHORT: Record<StairType, [string, string]> = { straight: ['Gerade', 'Straight'], straightLanding: ['Mit Podest', 'With landing'], quarterLanding: ['L, Podest', 'L, landing'], halfLanding: ['U, Podest', 'U, landing'], quarterWinder: ['¼ gewendelt', '¼ winders'], halfWinder: ['½ gewendelt', '½ winders'], spiral: ['Spindel', 'Spiral'] };
const mm = (x: number) => Math.round(x * 1000);

/** Going that fits the step rule at this rise, within the limits. */
const goodGoing = (x: Stairway) => { const [lo, hi] = LIMITS[x.stair.use].going; return Math.round(Math.max(lo, Math.min(hi, 0.63 - 2 * x.rise)) * 200) / 200; };

function Faults({ x }: { x: Stairway }) {
  const { lang, t } = useApp();
  if (!x.problems.length) return <div className="note"><b>{t('Alle geprüften Werte sind eingehalten', 'All checked values are kept')}</b>{t('Geprüft sind nur die Werte unten und die Kollisionen im Modell.', 'Only the values below and the clashes in the model are checked.')}</div>;
  return <>{x.problems.map((p) => { const [title, fix] = stairFault(p, lang); return <div key={p.code} className="note error"><b>{title}</b>{fix}</div>; })}</>;
}

/** All stairs of the house: what connects which storeys, and what is missing. */
export function StairManager() {
  const { sol, lang, t, change, select, setStorey, goPlan, setVis } = useApp();
  const k = lang === 'de' ? 0 : 1;
  const d = sol.design;
  const b = d.building!;
  const list = stairsOf(d);
  const roofName = t('Dachraum', 'Attic');
  const show = (x: Stairway) => { setStorey(x.from); select(x.stair.id); goPlan(); };
  const add = (i: number) => {
    // Above an existing stair the next one takes the same place and shape.
    const below = [...list].reverse().find((x) => x.to === i);
    const room = below ? null : b.storeys[i]!.rooms.find((r) => r.use === 'hall') ?? [...b.storeys[i]!.rooms].sort((p, q) => q.l * q.w - p.l * p.w)[0];
    const at = below ? [below.stair.x, below.stair.y] : [room!.x + room!.l / 2, room!.y + room!.w / 2];
    const made = addStair(d, b.storeys[i]!.id, below?.stair.type ?? 'halfWinder', `${t('Treppe', 'Stair')} ${list.length + 1}`, at[0]!, at[1]!);
    if (!made) return;
    const like = below && editStair(made.design, made.id, { ...below.stair, id: made.id, storey: b.storeys[i]!.id, name: `${t('Treppe', 'Stair')} ${list.length + 1}`, steps: null });
    change(like || made.design); setStorey(i); select(made.id); goPlan();
  };
  return <div className="scroll"><section><h2>{t('Treppenplanung', 'Stair manager')}</h2>
    <p className="muted">{t('Eine Treppe führt von einem Geschoss zum nächsten. Die Deckenöffnung entsteht aus der Durchgangshöhe.', 'A stair leads from one storey to the next. The slab opening follows from the headroom.')}</p></section>
    {b.storeys.map((s, i) => {
      if (!canStair(d, i) || !s.rooms.length) return null;
      const own = list.filter((x) => x.from === i);
      return <Fold key={s.id} id={`stair-${i}`} title={`${s.name} → ${b.storeys[i + 1]?.rooms.length ? b.storeys[i + 1]!.name : roofName}`} note={own.length ? `${own.length}` : t('keine', 'none')} open>
        <ul className="tree">{own.map((x) => <li key={x.stair.id}><button onClick={() => show(x)}><b>{x.stair.name}{x.problems.length > 0 && ` (${x.problems.length} ${t('Hinweise', 'findings')})`}</b><span>{STAIR[x.stair.type][k]} · {x.steps} × {fmt(lang, mm(x.rise), 0)} / {mm(x.stair.going)}</span></button></li>)}</ul>
        <div className="addrow"><button onClick={() => add(i)}>+ {list.some((x) => x.to === i) ? t('Treppe wie darunter', 'Stair like the one below') : t('Treppe', 'Stair')}</button></div>
      </Fold>;
    })}
    <section><div className="addrow"><button onClick={() => { setVis({ only: 'house', structure: true }); }}>{t('Ganzes Haus in 3D zeigen', 'Show the whole house in 3D')}</button></div>
      <p className="muted">{t('Verglichen wird mit üblichen Planungswerten für Wohngebäude und andere Gebäude. Maßgebend sind DIN 18065 und die Landesbauordnung. Statik, Brandschutz und Schallschutz sind nicht gerechnet.', 'Compared with usual planning values for homes and other buildings. DIN 18065 and the building code decide. Structure, fire and sound protection are not calculated.')}</p></section>
  </div>;
}

export function StairProps({ id }: { id: string }) {
  const { sol, lang, t, change, select } = useApp();
  const k = lang === 'de' ? 0 : 1;
  const d = sol.design;
  const s = d.building!.stairs!.find((x) => x.id === id)!;
  const x = stairsOf(d).find((q) => q.stair.id === id);
  const set = (p: Partial<Stair>) => change(editStair(d, id, p));
  const L = LIMITS[s.use];
  const f = (v: number, n = 0) => fmt(lang, v, n);
  const winds = s.type !== 'straight' && s.type !== 'spiral';
  return <div className="scroll"><section><h2>{s.name}</h2>
    {!x && <div className="note error"><b>{t('Über diesem Geschoss ist kein Ziel', 'Nothing lies above this storey')}</b>{t('Räume im nächsten Geschoss zeichnen oder ein geneigtes Dach mit geschlossener Decke wählen.', 'Draw rooms on the next storey or choose a pitched roof with a closed ceiling.')}</div>}
    {x && <Faults x={x} />}
    <Text label={t('Name', 'Name')} value={s.name} onChange={(name) => name.trim() && set({ name })} />
    <Pick label={t('Treppenart', 'Stair type')} value={s.type} options={STAIR_TYPES.map((v) => [v, STAIR[v][k]] as const)} onChange={(type: StairType) => set({ type, first: null, ...(type === 'spiral' && !s.gap && { gap: 0.12 }) })} />
    <div className="grid2">
      <Num label={t('Laufbreite', 'Width')} unit="mm" value={mm(s.width)} min={400} max={4000} onChange={(v) => set({ width: v! / 1000 })} />
      <Num label={t('Auftritt', 'Going')} unit="mm" value={mm(s.going)} min={150} max={500} onChange={(v) => set({ going: v! / 1000 })} />
      <Num label={t('Steigungen', 'Risers')} value={s.steps} min={3} max={60} nullable placeholder={x ? `${x.steps} (${t('automatisch', 'automatic')})` : ''} onChange={(v) => set({ steps: v === null ? null : Math.round(v) })} />
      {winds && <Num label={t('Stufen vor der Wendung', 'Treads before the turn')} value={s.first} min={0} max={40} nullable placeholder={t('Hälfte', 'half')} onChange={(v) => set({ first: v === null ? null : Math.round(v) })} />}
      {(s.type === 'halfLanding' || s.type === 'spiral') && <Num label={s.type === 'spiral' ? t('Durchmesser der Spindel', 'Diameter of the post') : t('Treppenauge', 'Gap between the flights')} unit="mm" value={mm(s.gap)} min={s.type === 'spiral' ? 60 : 0} max={2000} onChange={(v) => set({ gap: v! / 1000 })} />}
      <Num label={t('Durchgangshöhe', 'Headroom')} unit="mm" value={mm(s.headroom)} min={1500} max={3000} onChange={(v) => set({ headroom: v! / 1000 })} />
    </div>
    <div className="addrow">
      <button onClick={() => set({ turns: ((s.turns + 3) % 4) as Stair['turns'] })}>↺ {t('90° links', '90° left')}</button>
      <button onClick={() => set({ turns: ((s.turns + 1) % 4) as Stair['turns'] })}>↻ {t('90° rechts', '90° right')}</button>
      {s.type !== 'straight' && s.type !== 'straightLanding' && <button onClick={() => set({ hand: s.hand === 'left' ? 'right' : 'left' })}>{t('Andere Drehrichtung', 'Turn the other way')}</button>}
      {x && <button title={t('Steigungen automatisch, Auftritt nach der Schrittmaßregel', 'Automatic risers, going by the step rule')} onClick={() => { const n = stepsFor(x.height, s.use); set({ steps: null, going: goodGoing({ ...x, rise: x.height / n }) }); }}>{t('Bequem auslegen', 'Set comfortable steps')}</button>}
    </div>
    <Pick label={t('Bauart', 'Construction')} value={s.build} options={[['concrete', t('Stahlbeton', 'Reinforced concrete')], ['timber', t('Holz', 'Timber')], ['steel', t('Stahl', 'Steel')]] as const} onChange={(build) => set({ build })} />
    <Pick label={t('Grenzwerte', 'Limits')} value={s.use} options={[['home', t('Wohngebäude bis zwei Wohnungen', 'Home with up to two flats')], ['other', t('Andere Gebäude', 'Other buildings')]] as const} onChange={(use) => set({ use })} />
    <Check label={t('Geländer', 'Railing')} checked={s.rail} onChange={(rail) => set({ rail })} />
  </section>
  {x && <Fold id="stairdata" title={t('Berechnet', 'Calculated')} open>
    <Row label={t('Geschosshöhe', 'Height between floors')}>{f(x.height, 3)} m</Row>
    <Row label={t('Steigung', 'Rise')}>{x.steps} × {f(x.rise * 1000, 1)} mm ({mm(L.rise[0])}–{mm(L.rise[1])})</Row>
    <Row label={t('Auftritt', 'Going')}>{mm(s.going)} mm ({mm(L.going[0])}–{mm(L.going[1])})</Row>
    <Row label={t('Schrittmaß 2 s + a', 'Step rule 2 r + g')}>{f(x.pace * 1000)} mm ({mm(PACE[0])}–{mm(PACE[1])})</Row>
    <Row label={t('Neigung', 'Pitch')}>{f((Math.atan2(x.rise, s.going) * 180) / Math.PI, 1)}°</Row>
    <Row label={t('Lauflänge auf der Lauflinie', 'Length on the walking line')}>{f(x.walk.slice(1).reduce((a, p, i) => a + Math.hypot(p[0] - x.walk[i]![0], p[1] - x.walk[i]![1]), 0), 2)} m</Row>
    <Row label={t('Grundfläche', 'Floor space')}>{f(x.max[0] - x.min[0], 2)} × {f(x.max[1] - x.min[1], 2)} m</Row>
    <Row label={t('Deckenöffnung', 'Slab opening')}>{x.hole ? `${f(x.hole.max[0] - x.hole.min[0], 2)} × ${f(x.hole.max[1] - x.hole.min[1], 2)} m` : t('keine nötig', 'not needed')}</Row>
  </Fold>}
  <section><button className="link" onClick={() => select('stairs')}>{t('Alle Treppen', 'All stairs')}</button>
    <button className="danger" onClick={() => { change(removeStair(d, id)); select(null); }}>{t('Treppe löschen', 'Delete stair')}</button></section></div>;
}
