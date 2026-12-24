import { useMemo, useState } from 'react';
import { setClear } from '../core/arrange';
import type { Clear, ClearUse, Design, Kind } from '../core/model';
import { anyClear, DEVICE_SPACES, NO_CLEAR, spaces } from '../core/space';
import { CONSUMER, KIND } from '../i18n';
import { useApp } from './context';
import { Dialog } from './Dialog';
import { Num } from './fields';
import { SPACE_COLOUR } from './Measure';

/** Kinds that are offered, and whether they are ticked at first. In-line parts are left to the single entry. */
const OFFERED: Partial<Record<Kind, boolean>> = { generator: true, indoor: true, separator: true, expansion: true, consumer: true, pump: false };
const SMALL = ['radiator', 'floor', 'fancoil'];
type Sizes = Record<ClearUse, { front: number; sides: number; top: number }>;
/** Starting values of the program. They come from no manufacturer and no standard, and the window says so. */
const START: Sizes = { service: { front: 700, sides: 0, top: 0 }, assembly: { front: 300, sides: 200, top: 200 }, maintenance: { front: 900, sides: 100, top: 0 } };
const clear = (v: Sizes[ClearUse], use: ClearUse): Clear => ({ ...NO_CLEAR, front: v.front, left: v.sides, right: v.sides, top: v.top, use });

interface Row { key: string; name: string; ids: string[]; on: boolean }

/** Enters own service, mounting and maintenance areas for many devices at once. */
export function AreasDialog({ apply, onClose }: { apply: (d: Design, uses: ClearUse[]) => void; onClose: () => void }) {
  const { project: { design: d }, sol, lang, t } = useApp();
  const k = lang === 'de' ? 0 : 1;
  const [rows, without] = useMemo(() => {
    const has = new Set(spaces(d, sol.net, sol.geo).filter((s) => DEVICE_SPACES.includes(s.kind)).map((s) => s.owner));
    const drawn = new Set(sol.geo.bodies.filter((b) => !b.detail).map((b) => b.comp));
    const list = new Map<string, Row>();
    const add = (key: string, name: string, id: string, on: boolean) => { const r = list.get(key) ?? { key, name, ids: [], on }; r.ids.push(id); list.set(key, r); };
    let skipped = 0;
    const use = (id: string) => { if (!has.has(id)) return true; skipped++; return false; };
    for (const c of sol.net.components.values()) {
      const on = OFFERED[c.kind];
      if (on === undefined || !drawn.has(c.id) || !use(c.id)) continue;
      const type = c.kind === 'consumer' ? d.circuits.find((x) => x.id === c.circuit)?.type : undefined;
      if (type) add(type, CONSUMER[type][k], c.id, !SMALL.includes(type)); else add(c.kind, KIND[c.kind][k], c.id, on);
    }
    for (const x of d.free ?? []) if (use(x.id)) add('free', t('Frei aufgestellte Produkte', 'Free-standing products'), x.id, true);
    return [[...list.values()].sort((a, b) => Number(b.on) - Number(a.on)), skipped];
  }, [d, sol, k, t]);
  const [off, setOff] = useState<Record<string, boolean>>({});
  const [uses, setUses] = useState<ClearUse[]>(['service', 'assembly', 'maintenance']);
  const [sizes, setSizes] = useState(START);
  const ticked = (r: Row) => !(off[r.key] ?? !r.on);
  const ids = rows.filter(ticked).flatMap((r) => r.ids);
  const wanted = uses.filter((u) => anyClear(clear(sizes[u], u)));
  const names: Record<ClearUse, string> = { service: t('Bedienraum', 'Service area'), assembly: t('Montageraum', 'Mounting area'), maintenance: t('Wartungsraum', 'Maintenance area') };
  const run = () => apply(wanted.reduce((x, u) => setClear(x, ids, clear(sizes[u], u)), d), wanted);
  return (
    <Dialog id="areas" title={t('Freiräume für Geräte eingeben', 'Enter areas for devices')} cls="backup" onClose={onClose}>
      <div className="scroll">
        <section>
          <h3>{t('Abstände in mm', 'Distances in mm')}</h3>
          {(Object.keys(names) as ClearUse[]).map((u) => <div key={u} className="areas" role="group" aria-label={names[u]}>
            <label className="check"><input type="checkbox" checked={uses.includes(u)} onChange={(e) => setUses((l) => (e.target.checked ? [...l, u] : l.filter((x) => x !== u)))} /> <i style={{ background: SPACE_COLOUR[u] }} /> {names[u]}</label>
            <div className="grid3">{([['front', t('Vorne', 'Front')], ['sides', t('Seiten, je', 'Each side')], ['top', t('Oben', 'Top')]] as const).map(([f, label]) => <Num key={f} label={label} unit="mm" max={5000} value={sizes[u][f]} onChange={(v) => setSizes((s) => ({ ...s, [u]: { ...s[u], [f]: v ?? 0 } }))} />)}</div>
          </div>)}
          <div className="note warning">{t('Die Zahlen sind Startwerte des Programms, keine Angaben des Herstellers und keiner Norm entnommen. Bitte durch die Werte aus der Montageanleitung ersetzen.', 'These numbers are starting values of the program. They come from no manufacturer and no standard. Please replace them with the values of the installation manual.')}</div>
        </section>
        <section>
          <h3>{t('Geräte', 'Devices')}</h3>
          {rows.length ? rows.map((r) => <label key={r.key} className="check"><input type="checkbox" checked={ticked(r)} onChange={(e) => { const on = e.target.checked; setOff((o) => ({ ...o, [r.key]: !on })); }} /> {r.name} ({r.ids.length})</label>) : <p className="empty">{t('Alle Geräte haben schon Freiräume.', 'All devices already have areas.')}</p>}
          <p className="muted">{without > 0 && `${t(`${without} Geräte haben schon Freiräume und bleiben unverändert.`, `${without} devices already have areas and stay as they are.`)} `}{t('Die Kollisionsprüfung prüft die neuen Freiräume mit. Rückgängig machen geht mit Strg+Z.', 'The clash test also checks the new areas. Ctrl+Z takes the entry back.')}</p>
        </section>
      </div>
      <footer className="purgebar"><span>{t(`${ids.length} Geräte, ${wanted.length} Freiräume je Gerät`, `${ids.length} devices, ${wanted.length} areas each`)}</span><button className="primary" disabled={!ids.length || !wanted.length} onClick={run}>{t('Eingeben und zeigen', 'Enter and show')}</button></footer>
    </Dialog>
  );
}
