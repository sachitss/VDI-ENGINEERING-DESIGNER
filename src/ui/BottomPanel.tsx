import { acRooms } from '../core/roomAc';
import { scheduleOf } from '../core/doors';
import { electricPlan, pointsOf } from '../core/electric';
import { useMemo, useRef, useState, type MouseEvent } from 'react';
import { assignProduct, cloneDesign } from '../core/edit';
import { issueText } from '../i18n';
import { overview } from '../io/overview';
import { runsOf, traysOf, escapesOf, tables, type Table } from '../io/report';
import { affectedComponents } from '../products/changes';
import { snapshotOf } from '../products/kit';
import { nameOf } from '../i18n';
import { fixOf } from '../core/fixes';
import { useApp } from './context';
import { FixButton } from './FixButton';
import { LibraryTab } from './Library';
import { ClashTab } from './Measure';
import { Fold } from './ProductData';
import { placementBox } from './solids';
import { PROP } from './Properties';

export type BottomTab = 'library' | 'issues' | 'clashes' | 'pumps' | 'consumers' | 'sections' | 'bom' | 'controls' | 'circuits' | 'points' | 'cables' | 'runs' | 'hangers' | 'ac' | 'trays' | 'escape' | 'openings' | 'summary' | 'updates' | 'revisions';

type Tab = BottomTab;

function Grid({ table, ids }: { table: Table; ids?: string[] }) {
  const { select, picked, pick, menuAt } = useApp();
  /** Row from which Shift extends the selection. */
  const first = useRef<string | null>(null);
  const click = (id: string, e: MouseEvent) => {
    if (e.shiftKey && first.current && ids!.includes(first.current)) {
      const [a, b] = [ids!.indexOf(first.current), ids!.indexOf(id)];
      const row = ids!.slice(Math.min(a, b), Math.max(a, b) + 1);
      pick([...new Set(e.ctrlKey || e.metaKey ? [...picked, ...row] : row)]);
      getSelection()?.removeAllRanges();
      return;
    }
    first.current = id;
    if (e.ctrlKey || e.metaKey) pick(picked.includes(id) ? picked.filter((x) => x !== id) : [...picked, id]); else select(id);
  };
  const menu = (id: string, e: MouseEvent) => { e.preventDefault(); menuAt(e.clientX, e.clientY, id, e.ctrlKey); };
  return (
    <table><thead><tr>{table.head.map((h, i) => <th key={i} className={table.numeric.includes(i) ? 'n' : ''}>{h}</th>)}</tr></thead>
      <tbody>{table.rows.map((r, i) => <tr key={i} className={ids ? `click${picked.includes(ids[i]!) ? ' on' : ''}` : ''} onClick={ids && ((e) => click(ids[i]!, e))} onContextMenu={ids && ((e) => menu(ids[i]!, e))}>{r.map((c, j) => <td key={j} className={table.numeric.includes(j) ? 'n' : ''}>{j === 0 && ids ? <button className="cell">{c}</button> : c}</td>)}</tr>)}</tbody></table>
  );
}

/** Findings by severity; each block folds. */
function IssueList() {
  const { sol, lang, t, select } = useApp();
  const names = { error: t('Fehler', 'Errors'), warning: t('Warnungen', 'Warnings'), info: t('Hinweise', 'Notes') };
  return <>{(['error', 'warning', 'info'] as const).map((s) => { const list = sol.issues.filter((i) => i.severity === s); return list.length > 0 && <Fold key={s} id={`issues-${s}`} title={names[s]} note={`${list.length}`} open>
    <ul className="issues">{list.map((i, k) => { const x = issueText(sol, i, lang); return <li key={k} className={fixOf(sol, i) ? 'fixable' : ''}><button onClick={() => select(i.target)}><i className={`dot ${s}`} aria-label={names[s]} /><b>{x.title}</b><span>{x.fix}</span></button><FixButton issue={i} /></li>; })}</ul>
  </Fold>; })}</>;
}

/** Overview, points to remember and error sources, all from the current design. */
function Summary() {
  const { sol, project, lang, t } = useApp();
  const o = useMemo(() => overview(sol, project, lang), [sol, project, lang]);
  const list = (id: string, title: string, items: string[]) => <Fold id={id} title={title} note={`${items.length}`} open><ul className="points">{items.map((x) => <li key={x}>{x}</li>)}</ul></Fold>;
  return <div className="summary">
    <div><Fold id="sumfacts" title={t('Projekt', 'Project')} open><dl>{o.facts.map(([k, v]) => [<dt key={`${k}k`}>{k}</dt>, <dd key={k}>{v}</dd>])}</dl></Fold>
      {o.storeys && <Fold id="sumstoreys" title={o.storeys.title} open><Grid table={o.storeys} /></Fold>}</div>
    <div>{list('sumremember', t('Zu beachten', 'Points to remember'), o.remember)}{list('sumnext', t('Nächste Schritte', 'Next steps'), o.next)}</div>
    <div>{list('sumrisks', t('Mögliche Fehlerquellen', 'Potential error sources'), o.risks)}</div>
  </div>;
}

export function BottomPanel({ tab, setTab, onHide }: { tab: Tab; setTab: (t: Tab) => void; onHide: () => void }) {
  const { sol, lang, t, select, project, setProject, products, change } = useApp();
  const [note, setNote] = useState('');
  const T = useMemo(() => tables(sol, lang), [sol, lang]);
  const updates = useMemo(() => affectedComponents(project, products), [project, products]);
  const n = (s: string) => sol.issues.filter((i) => i.severity === s).length;
  const tabs: [Tab, string][] = [
    ['issues', t('Prüfung', 'Checks')], ['clashes', `${t('Kollisionen', 'Clashes')}${sol.clashes.length ? ` (${sol.clashes.length})` : ''}`], ['pumps', t('Pumpen und Ventile', 'Pumps and valves')], ['consumers', t('Abgleich', 'Balancing')], ['sections', t('Teilstrecken', 'Sections')], ['bom', t('Stückliste', 'Bill of materials')], ...(sol.design.building ? [['controls', t('Regelung', 'Controls')] as [Tab, string]] : []), ...(sol.design.building?.storeys.some((s) => s.openings.length) ? ([['openings', t('Türen und Fenster', 'Doors and windows')]] as [Tab, string][]) : []), ...(sol.design.building?.fixtures?.length ? ([['circuits', t('Stromkreise', 'Circuits')], ['points', t('Datenpunkte', 'Data points')], ['cables', t('Daten- und Steuerleitungen', 'Data and control cables')]] as [Tab, string][]) : []), ['summary', t('Zusammenfassung', 'Summary')],
    ...(sol.design.building?.services?.runs.length ? ([['runs', t('Trassen', 'Services')], ['hangers', t('Abhängungen', 'Hangers')]] as [Tab, string][]) : []),
    ...(T.ac.rows.length && sol.design.building?.fixtures?.length ? ([['ac', t('Raumklima', 'Room AC')]] as [Tab, string][]) : []), ...(T.trays.rows.length ? ([['trays', t('Kabeltrassen', 'Cable trays')]] as [Tab, string][]) : []), ...(T.escape.rows.length ? ([['escape', t('Rettungswege', 'Escape routes')]] as [Tab, string][]) : []),
    ['library', t('Systeme und Farben', 'Systems and colours')], ['updates', `${t('Produktänderungen', 'Product changes')}${updates.length ? ` (${updates.length})` : ''}`], ['revisions', `${t('Revisionen', 'Revisions')}${project.revisions.length ? ` (${project.revisions.length})` : ''}`],
  ];
  const save = (approved: boolean) => {
    const no = (project.revisions[project.revisions.length - 1]?.no ?? 0) + 1;
    setProject({ ...project, revisions: [...project.revisions, { no, at: new Date().toISOString(), note: note.trim(), approved, design: cloneDesign(project.design) }] });
    setNote('');
  };
  return (
    <section className="bottom">
      <nav className="tabs" role="tablist">
        {tabs.map(([k, l]) => <button key={k} role="tab" aria-selected={tab === k} onClick={() => setTab(k)}>{l}{k === 'issues' && <span className="counts"><i className="error">{n('error')}</i><i className="warning">{n('warning')}</i><i className="info">{n('info')}</i></span>}</button>)}
        <button className="hide" title={t('Fenster einklappen', 'Collapse panel')} aria-label={t('Unteres Fenster einklappen', 'Collapse the bottom panel')} onClick={onHide}>▾</button>
      </nav>
      <div className="scroll">
        {tab === 'issues' && (sol.issues.length ? <IssueList /> : <p className="empty">{t('Keine Befunde. Das ersetzt keine fachliche Prüfung.', 'No findings. This does not replace an engineering review.')}</p>)}
        {tab === 'library' && <LibraryTab />}
        {tab === 'clashes' && <ClashTab />}
        {tab === 'pumps' && <><Grid table={T.pumps} ids={[...sol.hyd.pumps.keys()]} /><Grid table={T.valves} ids={[...sol.hyd.comps.values()].filter((c) => c.authority !== undefined).map((c) => c.id)} /></>}
        {tab === 'consumers' && <Grid table={T.consumers} ids={[...sol.hyd.consumers.keys()]} />}
        {tab === 'sections' && <Grid table={T.sections} ids={[...sol.hyd.sections.keys()]} />}
        {tab === 'bom' && <Grid table={T.bom} />}
        {tab === 'controls' && (T.controls.rows.length ? <Grid table={T.controls} ids={sol.devices.map((v) => v.id)} /> : <p className="empty">{t('Noch keine Regelung geplant: „Gebäude“, „Fehlendes ergänzen“.', 'No control planned yet: “Building”, “Add what is missing”.')}</p>)}
        {(tab === 'circuits' || tab === 'points' || tab === 'cables') && (T[tab].rows.length ? <Grid table={T[tab]} ids={tab === 'circuits' ? electricPlan(sol.design)!.circuits.map((c) => `elt:${c.key}`) : tab === 'points' ? pointsOf(sol.design, sol.devices).map((x) => x.id) : electricPlan(sol.design)!.links.map((l) => `net:${l.part.id}`)} /> : <p className="empty">{t('Noch nichts geplant: Reiter „Elektro und Automation“.', 'Nothing planned yet: tab “Electrical and automation”.')}</p>)}
        {tab === 'runs' && <Grid table={T.runs} ids={runsOf(sol).map((x) => x.id)} />}
        {tab === 'ac' && <Grid table={T.ac} ids={sol.design.building ? acRooms(sol.design.building).map((x) => x.room.id) : []} />}
        {tab === 'trays' && <Grid table={T.trays} ids={traysOf(sol).map((q) => q.x.id)} />}
        {tab === 'escape' && <Grid table={T.escape} ids={escapesOf(sol).map((x) => x.room.id)} />}
        {tab === 'hangers' && <Grid table={T.hangers} ids={sol.services.hangers.map((x) => x.id)} />}
        {tab === 'openings' && sol.design.building && <Grid table={T.openings} ids={scheduleOf(sol.design.building).map((x) => x.o.id)} />}
        {tab === 'summary' && <Summary />}
        {tab === 'updates' && (updates.length ? <table><thead><tr><th>{t('Bauteil', 'Component')}</th><th>{t('Produkt', 'Product')}</th><th>{t('Änderung', 'Change')}</th><th>{t('Neuer Datenstand', 'New data date')}</th><th /></tr></thead><tbody>{updates.map((u) => (
          <tr key={u.comp}><td><button className="cell" onClick={() => select(u.comp)}>{nameOf(sol, u.comp, lang)}</button></td><td>{u.product.name}</td>
            <td>{u.state === 'missing' ? t('nicht mehr in der Datenbank', 'no longer in the database') : u.changes.map((c) => `${c.prop === 'name' ? t('Bezeichnung', 'Name') : c.prop === 'status' ? 'Status' : PROP[c.prop][lang === 'de' ? 0 : 1]}: ${c.from} → ${c.to}`).join('; ')}</td><td>{u.dataDate}</td>
            <td>{u.replacement && <button onClick={() => { const product = snapshotOf(u.replacement!, products!, u.product.props.length?.value); change(assignProduct(project.design, u.comp, product, placementBox(product))); }}>{t('Übernehmen', 'Accept')}</button>}</td></tr>
        ))}</tbody></table> : <p className="empty">{products ? t('Alle zugeordneten Produkte stimmen mit der geöffneten Datenbank überein.', 'All assigned products match the opened database.') : t('Produktdatenbank öffnen, um zugeordnete Produkte zu vergleichen. Änderungen werden erst nach Ihrer Zustimmung übernommen.', 'Open the product database to compare assigned products. Changes are only applied after you accept them.')}</p>)}
        {tab === 'revisions' && <div className="revs">
          <div className="revnew"><input value={note} onChange={(e) => setNote(e.target.value)} placeholder={t('Anmerkung zur Revision', 'Revision note')} aria-label={t('Anmerkung', 'Note')} /><button onClick={() => save(false)}>{t('Stand sichern', 'Save revision')}</button><button onClick={() => save(true)}>{t('Als freigegeben sichern', 'Save as approved')}</button></div>
          {project.revisions.length > 0 && <table><tbody>{[...project.revisions].reverse().map((r) => <tr key={r.no}><td className="n">{r.no}</td><td>{new Date(r.at).toLocaleString(lang === 'de' ? 'de-DE' : 'en-GB')}</td><td>{r.approved ? t('freigegeben', 'approved') : ''}</td><td>{r.note}</td><td><button onClick={() => change(cloneDesign(r.design))}>{t('Wiederherstellen', 'Restore')}</button></td></tr>)}</tbody></table>}
        </div>}
      </div>
    </section>
  );
}
