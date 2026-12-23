import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { useApp } from './context';
import { RibbonIcon, type Command } from './Ribbon';

export interface SubMenu { icon: string; label: string; items: Command[]; off?: string | false }
export type MenuItem = Command | SubMenu | null;
const isSub = (x: NonNullable<MenuItem>): x is SubMenu => 'items' in x;

function List({ items, title, onDone, onBack, side }: { items: MenuItem[]; title?: string; onDone: () => void; onBack?: () => void; side?: DOMRect }) {
  const box = useRef<HTMLDivElement>(null);
  const [open, setOpen] = useState<{ i: number; at: DOMRect; keys: boolean } | null>(null);
  // A submenu goes to the other side, or up, where the window ends.
  useLayoutEffect(() => {
    const el = box.current!;
    if (!side) return;
    const r = el.getBoundingClientRect();
    el.style.left = `${side.right + r.width > innerWidth - 4 ? Math.max(4, side.left - r.width) : side.right}px`;
    el.style.top = `${Math.max(4, Math.min(side.top - 5, innerHeight - r.height - 4))}px`;
  }, [side]);
  const buttons = () => [...box.current!.querySelectorAll<HTMLButtonElement>(':scope > button')];
  const openSub = (i: number, b: HTMLElement, keys: boolean) => setOpen({ i, at: b.getBoundingClientRect(), keys });
  const key = (e: React.KeyboardEvent) => {
    const list = buttons();
    const at = list.indexOf(document.activeElement as HTMLButtonElement);
    const go = (n: number) => list[(n + list.length) % list.length]?.focus();
    const sub = at >= 0 && list[at]!.getAttribute('aria-haspopup') && list[at]!.getAttribute('aria-disabled') !== 'true';
    if (e.key === 'ArrowDown') go(at + 1); else if (e.key === 'ArrowUp') go(at < 0 ? -1 : at - 1);
    else if (e.key === 'Home') go(0); else if (e.key === 'End') go(-1);
    else if (e.key === 'ArrowRight' && sub) openSub(Number(list[at]!.dataset.i), list[at]!, true);
    else if ((e.key === 'ArrowLeft' || e.key === 'Escape') && onBack) onBack();
    else if (e.key === 'Escape' || e.key === 'Tab') onDone();
    else if (e.key !== 'Enter' && e.key !== ' ') return;
    if (e.key !== 'Enter' && e.key !== ' ') e.preventDefault();
    e.stopPropagation();
  };
  const now = open && items[open.i];
  return (
    <>
      <div ref={box} className={`cmenu${side ? ' sub' : ''}`} role="menu" aria-label={title} onKeyDown={key}>
        {title && !side && <div className="ctitle">{title}</div>}
        {items.map((x, i) => x === null ? <hr key={i} /> : (
          <button key={i} data-i={i} role={!isSub(x) && x.on !== undefined ? 'menuitemradio' : 'menuitem'} tabIndex={-1} aria-disabled={!!x.off} aria-checked={isSub(x) ? undefined : x.on} aria-haspopup={isSub(x) ? 'menu' : undefined} aria-expanded={isSub(x) ? open?.i === i : undefined}
            title={x.off || (!isSub(x) && x.hint) || undefined}
            onPointerMove={(e) => { if (!e.movementX && !e.movementY) return; if (document.activeElement !== e.currentTarget) e.currentTarget.focus(); if (isSub(x) && open?.i === i) return; if (isSub(x) && !x.off) openSub(i, e.currentTarget, false); else if (open) setOpen(null); }}
            onClick={(e) => { if (x.off) return; if (isSub(x)) openSub(i, e.currentTarget, e.detail === 0); else { onDone(); x.run(); } }}>
            <RibbonIcon name={x.icon} /><span>{x.label}</span>{isSub(x) ? <i aria-hidden>▸</i> : <kbd aria-hidden>{x.on ? '✓' : ''}{x.key && ` ${x.key}`}</kbd>}
          </button>
        ))}
      </div>
      {open && now && isSub(now) && <SubList key={open.i} items={now.items} title={now.label} at={open.at} keys={open.keys} onDone={onDone} onBack={() => { setOpen(null); buttons().find((b) => Number(b.dataset.i) === open.i)?.focus(); }} />}
    </>
  );
}

function SubList({ at, keys, ...p }: { items: Command[]; title: string; at: DOMRect; keys: boolean; onDone: () => void; onBack: () => void }) {
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => { if (keys) box.current?.querySelector<HTMLElement>('.cmenu > button')?.focus(); }, [keys]);
  return <div ref={box} className="cwrap"><List {...p} side={at} /></div>;
}

/** Menu of the right mouse button in the schematic, the floor plan and the 3D view. */
export function ContextMenu({ x, y, title, items, onClose }: { x: number; y: number; title: string; items: MenuItem[]; onClose: () => void }) {
  const { t } = useApp();
  const root = useRef<HTMLDivElement>(null);
  const close = useRef(onClose);
  close.current = onClose;
  useLayoutEffect(() => {
    const el = root.current!.querySelector<HTMLElement>('.cmenu')!;
    const r = el.getBoundingClientRect();
    // Where the menu does not fit it opens to the other side, so that no entry lies under the pointer.
    const place = (at: number, size: number, end: number) => (at + size <= end - 4 ? at : at - size >= 4 ? at - size : Math.max(4, end - size - 4));
    el.style.left = `${place(x, r.width, innerWidth)}px`;
    el.style.top = `${place(y, r.height, innerHeight)}px`;
    const before = document.activeElement as HTMLElement | null;
    el.tabIndex = -1;
    el.focus();
    return () => { if (root.current?.contains(document.activeElement) || document.activeElement === document.body) before?.focus?.(); };
  }, [x, y]);
  useEffect(() => {
    const away = (e: Event) => { if (!(e.target instanceof Node && root.current?.contains(e.target))) close.current(); };
    const end = () => close.current();
    addEventListener('pointerdown', away, true);
    addEventListener('wheel', away, true);
    addEventListener('resize', end);
    addEventListener('blur', end);
    return () => { removeEventListener('pointerdown', away, true); removeEventListener('wheel', away, true); removeEventListener('resize', end); removeEventListener('blur', end); };
  }, []);
  return <div ref={root} onContextMenu={(e) => e.preventDefault()}><List items={items} title={title || t('Ansicht', 'View')} onDone={onClose} /></div>;
}
