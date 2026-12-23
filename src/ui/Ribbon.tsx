import { useState } from 'react';
import { useApp } from './context';

/** Drawn on a 24 × 24 grid; `a` parts get the accent colour. */
const ICON: Record<string, [line: string, a?: string]> = {
  new: ['M6 3h8l4 4v14H6zM14 3v4h4', 'M12 11v6M9 14h6'], open: ['M3 19V5h6l2 3h9v3M3 19l3-8h15l-3 8z'], save: ['M4 4h13l3 3v13H4zM8 4v5h8V4M7 20v-7h10v7'],
  undo: ['M9 6L4 11l5 5M4 11h10a5 5 0 010 9h-3'], redo: ['M15 6l5 5-5 5M20 11H10a5 5 0 000 9h3'], del: ['M5 7h14M9 7V4h6v3M7 7l1 13h8l1-13M10 11v5M14 11v5'],
  schema: ['M3 8h5M16 8h5M8 4v8l8-8v8z', 'M3 18h7M14 18h7M12 16a2 2 0 100 4 2 2 0 000-4'], fit: ['M3 8V3h5M16 3h5v5M21 16v5h-5M8 21H3v-5', 'M8 8h8v8H8z'],
  front: ['M8 8l3-4h10v10l-4 3M17 8l4-4', 'M4 8h13v12H4z'], back: ['M4 8h13v12H4zM4 8l4-4M17 20l4-4M17 8l4-4', 'M8 4h13v12'], left: ['M8 4h13v12l-4 4M17 8l4-4M4 8h13v12H4', 'M4 8l4-4v12l-4 4z'],
  right: ['M4 8h13v12H4zM4 8l4-4h13', 'M17 8l4-4v12l-4 4z'], top: ['M4 8v12h13l4-4V4M17 8v12', 'M4 8l4-4h13l-4 4z'], bottom: ['M17 20V8H4v12M4 8l4-4h13v12M17 8l4-4', 'M4 20l4-4h13l-4 4z'],
  iso: ['M12 3l8 4.5v9L12 21l-8-4.5v-9zM4 7.5l8 4.5 8-4.5M12 12v9'], persp: ['M8 5h8l5 14H3zM6 12h12', 'M12 5v14'], section: ['M4 7h16v12H4z', 'M12 3v18M8 7l-4 5M12 12l-8 7M12 7l-6 7'],
  wire: ['M12 3l8 4.5v9L12 21l-8-4.5v-9zM4 7.5l8 4.5 8-4.5M12 12v9M8 5.3l8 4.5M16 5.3L8 9.800M8 10v9M16 10v9'], plain: ['', 'M12 3l8 4.5v9L12 21l-8-4.5v-9z'], edges: ['M12 3l8 4.5v9L12 21l-8-4.5v-9zM4 7.5l8 4.5 8-4.5M12 12v9', 'M12 12l8-4.5v9L12 21z'],
  glass: ['M4 9h11v11H4z', 'M9 4h11v11H9z'], symbol: ['M4 6v12l16-12v12z'], coarse: ['M3 9h12v11H3zM15 13h6v4h-6M7 9V5h4v4'], fine: ['M3 10h11v9H3zM14 12h4v5h-4M18 10.5h2.5v8H18M6 10V7h5v3M4.5 7h8M8.5 7V4M5.5 4h6', 'M5.5 12.5h6M5.5 14.5h6M5.5 16.5h6'],
  data: ['M4 6c0-3.5 16-3.5 16 0v12c0 3.5-16 3.5-16 0zM4 6c0 3.5 16 3.5 16 0M4 12c0 3.5 16 3.5 16 0'], search: ['M10 4a6 6 0 100 12 6 6 0 000-12M14.5 14.5L20 20'], product: ['M3 5h18v14H3z', 'M12 8l4 2v4l-4 2-4-2v-4z'],
  ports: ['M9 7h6v10H9z', 'M2 12h6M6 9.5L8.5 12 6 14.5M16 12h6M20 9.5l2 2.5-2 2.5'], colours: ['M12 3a9 9 0 100 18c2 0 1.5-2 1-3s0-2 2-2h3a3 3 0 003-3c0-5-4-10-9-10', 'M8 9h.1M12 7h.1M16 9h.1M7 13h.1'],
  export: ['M5 13v7h14v-7', 'M12 16V4M8 8l4-4 4 4'], import: ['M5 13v7h14v-7', 'M12 4v12M8 12l4 4 4-4'], measure: ['M3 16L16 3l5 5L8 21zM7 12l2 2M10 9l3 3M13 6l2 2'], clear: ['M6 6l12 12M18 6L6 18'],
  insulation: ['M4 9h16M4 15h16', 'M4 5h16M4 19h16M6 5l2 4M11 5l2 4M16 5l2 4M6 15l2 4M11 15l2 4M16 15l2 4'], structure: ['M3 20h18M4 20V5h16v15M4 9h16'], grid: ['M4 4h16v16H4zM4 9.3h16M4 14.7h16M9.3 4v16M14.7 4v16'],
  pleft: ['M3 5h18v14H3zM9 5v14', 'M5 8h2M5 11h2M5 14h2'], pright: ['M3 5h18v14H3zM15 5v14', 'M17 8h2M17 11h2M17 14h2'], pbottom: ['M3 5h18v14H3zM3 14h18', 'M6 16.5h12'],
  lang: ['M12 3a9 9 0 100 18 9 9 0 000-18M3 12h18M12 3c-6 5-6 13 0 18M12 3c6 5 6 13 0 18'], keys: ['M3 7h18v11H3zM6 10h1M10 10h1M14 10h1M18 10h.1M6 13h1M18 13h.1M9 15.5h6'], info: ['M12 3a9 9 0 100 18 9 9 0 000-18', 'M12 11v6M12 7.5v.1'],
};
export type IconName = keyof typeof ICON & string;
export const RibbonIcon = ({ name }: { name: string }) => { const [l, a] = ICON[name]!; return <svg viewBox="0 0 24 24" className="ri" aria-hidden><path d={l} />{a && <path d={a} className="a" />}</svg>; };

export interface Command {
  icon: string;
  label: string;
  run: () => void;
  /** Shown behind the label in the tooltip. */
  key?: string;
  big?: boolean;
  on?: boolean;
  /** Reason why the command is not available now. */
  off?: string | false;
}
export interface RibbonTab { id: string; label: string; groups: { label: string; items: Command[] }[] }

/** Groups of large buttons and columns of three small ones, in the order of the list. */
function Group({ label, items }: { label: string; items: Command[] }) {
  const blocks: Command[][] = [];
  for (const c of items) { const last = blocks[blocks.length - 1]; if (!c.big && last && !last[0]!.big && last.length < 3) last.push(c); else blocks.push([c]); }
  const button = (c: Command) => (
    <button key={c.label} className={c.big ? 'rb big' : 'rb'} aria-pressed={c.on} disabled={!!c.off} title={c.off || (c.key ? `${c.label} (${c.key})` : c.label)} onClick={c.run}><RibbonIcon name={c.icon} /><span>{c.label}</span></button>
  );
  return <div className="rgroup" role="group" aria-label={label}><div className="ritems">{blocks.map((b, i) => (b[0]!.big ? button(b[0]!) : <div className="rcol" key={i}>{b.map(button)}</div>))}</div><div className="rlabel">{label}</div></div>;
}

export function Ribbon({ tabs, quick, collapsed, setCollapsed }: { tabs: RibbonTab[]; quick: Command[]; collapsed: boolean; setCollapsed: (c: boolean) => void }) {
  const { t } = useApp();
  const [tab, setTab] = useState(tabs[0]!.id);
  const now = tabs.find((x) => x.id === tab) ?? tabs[0]!;
  const move = (e: React.KeyboardEvent) => {
    const d = e.key === 'ArrowRight' ? 1 : e.key === 'ArrowLeft' ? -1 : 0;
    if (!d) return;
    const i = (tabs.indexOf(now) + d + tabs.length) % tabs.length;
    setTab(tabs[i]!.id);
    (e.currentTarget.children[i] as HTMLElement).focus();
  };
  return (
    <div className="ribbon">
      <div className="rbar">
        <div className="quick">{quick.map((c) => <button key={c.label} disabled={!!c.off} title={c.key ? `${c.label} (${c.key})` : c.label} aria-label={c.label} onClick={c.run}><RibbonIcon name={c.icon} /></button>)}</div>
        <div className="rtabs" role="tablist" aria-label={t('Menüband', 'Ribbon')} onKeyDown={move}>
          {tabs.map((x) => <button key={x.id} role="tab" data-tab={x.id} tabIndex={x === now ? 0 : -1} aria-selected={x === now} onClick={() => { setTab(x.id); setCollapsed(false); }} onDoubleClick={() => setCollapsed(!collapsed)}>{x.label}</button>)}
        </div>
        <button className="rfold" title={t('Menüband ein- oder ausklappen (Strg+F1)', 'Show or hide the ribbon (Ctrl+F1)')} aria-label={t('Menüband ein- oder ausklappen', 'Show or hide the ribbon')} aria-expanded={!collapsed} onClick={() => setCollapsed(!collapsed)}><svg viewBox="0 0 24 24" className="ri" aria-hidden><path d={collapsed ? 'M6 9l6 6 6-6' : 'M6 15l6-6 6 6'} /></svg></button>
      </div>
      {!collapsed && <div className="rbody" role="tabpanel" aria-label={now.label}>{now.groups.map((g) => <Group key={g.label} {...g} />)}</div>}
    </div>
  );
}
