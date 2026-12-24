import { useEffect, useMemo, useState } from 'react';
import { exchangeHints, findings, purge, type Finding, type Hint } from '../core/purge';
import type { Project } from '../core/model';
import { useApp } from './context';

type Two = readonly [string, string];
const KIND: Record<Finding['kind'], Two> = {
  override: ['Werte und Produkte von Bauteilen, die es nicht mehr gibt', 'Values and products of components that no longer exist'],
  place: ['Lagen von Bauteilen, die es nicht mehr gibt', 'Positions of components that no longer exist'],
  group: ['Leere Gruppen', 'Empty groups'],
  dimension: ['Maße ohne Objekt', 'Dimensions without an object'],
  deviceOff: ['Ausgeblendete Feldgeräte, die es nicht mehr gibt', 'Left-out field devices that no longer exist'],
  colour: ['Farbeinträge ohne Wirkung', 'Colour entries without effect'],
  skip: ['Lücken außerhalb eines Solarfelds', 'Gaps outside a solar field'],
  link: ['Verbindungen, denen ein Ende fehlt', 'Connections with one end missing'],
  twin: ['Doppelte Produkte an derselben Stelle', 'Duplicate products at the same place'],
  circuit: ['Heizkreise ohne Verbraucher', 'Circuits without a consumer'],
  consumer: ['Heizflächen ohne Raum', 'Heaters without a room'],
  opening: ['Türen und Fenster ohne Wand oder doppelt', 'Doors and windows without a wall or duplicated'],
  item: ['Geräte außerhalb der Räume oder doppelt', 'Appliances outside the rooms or duplicated'],
  storey: ['Leere Geschosse über dem Haus', 'Empty storeys above the house'],
  revision: ['Ältere Revisionen ohne Freigabe', 'Older revisions without approval'],
};
const HINT: Record<Hint, (n: number, names: string[]) => Two> = {
  errors: (n) => [`${n} offene Fehler in der Prüfung`, `${n} open errors in the checks`],
  clashes: (n) => [`${n} harte Kollisionen`, `${n} hard clashes`],
  roomName: (_, l) => [`Mehrfach vergebene Raumnamen: ${l.join(', ')}`, `Room names used more than once: ${l.join(', ')}`],
  roomEmpty: (n) => [`${n} Räume ohne Namen`, `${n} rooms without a name`],
  placeholder: (n) => [`${n} Bauteile ohne Produkt, mit Platzhaltermaßen`, `${n} components without a product, with placeholder sizes`],
  revision: () => ['Noch keine Revision gesichert', 'No revision saved yet'],
};

/** Shows what the project carries without using it, and removes only what is ticked. */
export function PurgeDialog({ apply, onClose }: { /** Makes a backup first; the text says whether it worked. */ apply: (p: Project, removed: number, saved: number) => void; onClose: () => void }) {
  const { project, sol, lang, t } = useApp();
  const k = lang === 'de' ? 0 : 1;
  const list = useMemo(() => findings(project, sol), [project, sol]);
  const hints = useMemo(() => exchangeHints(project, sol), [project, sol]);
  const [picked, setPicked] = useState(() => new Set(list.filter((x) => x.sure).map((x) => x.key)));
  useEffect(() => { const h = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose(); }; addEventListener('keydown', h); return () => removeEventListener('keydown', h); }, [onClose]);
  const put = (keys: string[], on: boolean) => setPicked((old) => { const next = new Set(old); for (const x of keys) if (on) next.add(x); else next.delete(x); return next; });
  const total = new TextEncoder().encode(JSON.stringify(project)).length;
  const kb = (n: number) => (n > 1e6 ? `${(n / 1e6).toLocaleString(lang, { maximumFractionDigits: 1 })} MB` : n >= 1000 ? `${Math.round(n / 1000)} kB` : `${n} Byte`);
  const bytes = list.filter((x) => picked.has(x.key)).reduce((a, x) => a + x.bytes, 0);
  const run = () => {
    const r = purge(project, sol, picked, true);
    apply(r.project, r.removed.length, total - new TextEncoder().encode(JSON.stringify(r.project)).length);
  };
  const part = (sure: boolean) => {
    const own = list.filter((x) => x.sure === sure);
    return [...new Set(own.map((x) => x.kind))].map((kind) => {
      const rows = own.filter((x) => x.kind === kind);
      const n = rows.filter((x) => picked.has(x.key)).length;
      return <div key={kind} className="purge">
        <label className="check"><input type="checkbox" checked={n === rows.length} ref={(e) => { if (e) e.indeterminate = n > 0 && n < rows.length; }} onChange={(e) => put(rows.map((x) => x.key), e.target.checked)} /> <b>{KIND[kind][k]}</b> <span className="muted">{rows.length}, {kb(rows.reduce((a, x) => a + x.bytes, 0))}</span></label>
        <ul>{rows.map((x) => <li key={x.key}><label className="check"><input type="checkbox" checked={picked.has(x.key)} onChange={(e) => put([x.key], e.target.checked)} /> {kind === 'revision' ? `${t('Revision', 'Revision')} ` : ''}{x.name || x.id}</label></li>)}</ul>
      </div>;
    });
  };
  const some = (sure: boolean) => list.some((x) => x.sure === sure);
  return (
    <div className="modal" onMouseDown={(e) => { if (e.target === e.currentTarget) onClose(); }}>
      <div className="dialog backup" role="dialog" aria-modal aria-label={t('Projekt bereinigen', 'Clean up project')}>
        <header><h2>{t('Projekt bereinigen', 'Clean up project')}</h2><button autoFocus onClick={onClose}>{t('Schließen', 'Close')}</button></header>
        <div className="scroll">
          <section>
            <h3>{t('Ungenutzte Daten', 'Unused data')}</h3>
            {some(true) ? <><p className="muted">{t('Diese Einträge gehören zu nichts mehr. Berechnung und Zeichnung bleiben gleich.', 'These entries belong to nothing any more. Calculation and drawing stay the same.')}</p>{part(true)}</> : <p className="empty">{t('Keine gefunden.', 'None found.')}</p>}
          </section>
          <section>
            <h3>{t('Objekte und alte Stände', 'Objects and old states')}</h3>
            {some(false) ? <><p className="muted">{t('Wahrscheinlich nicht mehr gebraucht. Bitte selbst ankreuzen. Freigegebene Revisionen und die letzte stehen nie in dieser Liste.', 'Probably no longer needed. Please tick them yourself. Approved revisions and the latest one are never in this list.')}</p>{part(false)}</> : <p className="empty">{t('Keine gefunden.', 'None found.')}</p>}
          </section>
          <section>
            <h3>{t('Vor dem Datenaustausch klären', 'To settle before exchanging data')}</h3>
            {hints.length ? <ul>{hints.map((h) => <li key={h.kind}>{HINT[h.kind](h.n, h.names)[k]}</li>)}</ul> : <p className="empty">{t('Nichts offen.', 'Nothing open.')}</p>}
            {hints.length > 0 && <p className="muted">{t('Das Bereinigen ändert daran nichts.', 'The clean-up does not change these.')}</p>}
          </section>
        </div>
        <footer className="purgebar"><span>{t('Projektdatei', 'Project file')}: {kb(total)}{picked.size > 0 && `, ${t('davon gewählt', 'of which selected')}: ${kb(bytes)}`}</span><button className="primary" disabled={!picked.size} onClick={run}>{t(`${picked.size} Einträge entfernen`, `Remove ${picked.size} entries`)}</button></footer>
      </div>
    </div>
  );
}
