import { useMemo, useRef, useState, type ReactNode } from 'react';
import german from '../help/manual.de.md?raw';
import english from '../help/manual.md?raw';
import { chapters, inline, NOTES, search, type Block } from '../help/parse';
import { useApp } from './context';
import { Dialog } from './Dialog';
import type { RibbonTab } from './Ribbon';
import { tipFor } from './tips';

/** Both languages have the same chapters with the same ids. */
const MANUAL = { de: chapters(german), en: chapters(english) };
/** Chapter for each tab of the ribbon. */
const OF_TAB: Record<string, string> = { start: 'home', settings: 'help' };
export const chapterOf = (tab: string) => { const id = OF_TAB[tab] ?? tab; return MANUAL.en.some((c) => c.id === id) ? id : 'start'; };

const Rich = ({ text }: { text: string }) => <>{inline(text).map(([x, bold], i) => (bold ? <b key={i}>{x}</b> : x))}</>;

/** The manual inside the program: chapters, search, and a table of all buttons in the language of the program. */
export function HelpDialog({ first, tabs, onClose }: { first: string; tabs: RibbonTab[]; onClose: () => void }) {
  const { t, lang } = useApp();
  const all = MANUAL[lang];
  const [id, setId] = useState(first);
  const [query, setQuery] = useState('');
  const page = useRef<HTMLDivElement>(null);
  const hits = useMemo(() => search(all, query), [all, query]);
  const now = all.find((c) => c.id === id);
  const go = (to: string, at = -1) => { setId(to); setTimeout(() => { const el = at < 0 ? null : page.current?.querySelector(`[data-i="${at}"]`); if (el) el.scrollIntoView({ block: 'start' }); else page.current?.scrollTo(0, 0); }, 0); };
  const draw = (b: Block, i: number): ReactNode => {
    switch (b.kind) {
      case 'head': return <h4 key={i} data-i={i}>{b.text}</h4>;
      case 'text': return <p key={i}><Rich text={b.text} /></p>;
      case 'picture': return null;
      case 'note': return <p key={i} className={`note ${NOTES[b.label]}`}><b>{b.label}</b><span><Rich text={b.text} /></span></p>;
      case 'list': { const items = b.items.map((x, k) => <li key={k}><Rich text={x} /></li>); return b.ordered ? <ol key={i}>{items}</ol> : <ul key={i}>{items}</ul>; }
      case 'table': return <table key={i}><thead><tr>{b.head.map((x) => <th key={x}>{x}</th>)}</tr></thead><tbody>{b.rows.map((r, k) => <tr key={k}>{r.map((x, n) => <td key={n}><Rich text={x} /></td>)}</tr>)}</tbody></table>;
    }
  };
  return (
    <Dialog id="manual" title={t('Handbuch', 'Manual')} cls="manual" free onClose={onClose}>
      <div className="mbody">
        <nav>
          <input data-first type="search" value={query} onChange={(e) => setQuery(e.target.value)} placeholder={t('Im Handbuch suchen', 'Search the manual')} aria-label={t('Im Handbuch suchen', 'Search the manual')} />
          {query.trim() ? <ul className="hits">{hits.map((h) => <li key={`${h.chapter} ${h.at}`}><button onClick={() => go(h.chapter, h.at)}><b>{h.section || h.title}</b><small>{h.section && `${h.title}. `}{h.text}</small></button></li>)}{!hits.length && <li className="muted">{t('Nichts gefunden', 'Nothing found')}</li>}</ul>
            : <ul>{all.map((c) => <li key={c.id}><button aria-current={c.id === id || undefined} onClick={() => go(c.id)}>{c.title}</button></li>)}<li><button aria-current={id === 'buttons' || undefined} onClick={() => go('buttons')}>{t('Alle Schaltflächen', 'All buttons')}</button></li></ul>}
        </nav>
        <div className="page scroll" ref={page} tabIndex={0}>
          {now ? <><h3>{now.title}</h3>{now.blocks.map(draw)}</> : <><h3>{t('Alle Schaltflächen', 'All buttons')}</h3>{tabs.map((x) => <section key={x.id}><h4>{x.label}</h4><table><tbody>{x.groups.flatMap((g) => g.items.map((c) => <tr key={`${g.label} ${c.label}`}><td><b>{c.label}</b>{c.key && <kbd>{c.key}</kbd>}</td><td>{c.hint ?? tipFor(x.id, c.label, lang)}</td></tr>))}</tbody></table></section>)}</>}
        </div>
      </div>
    </Dialog>
  );
}
