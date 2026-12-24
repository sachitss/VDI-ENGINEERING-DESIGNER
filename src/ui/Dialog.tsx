import { createContext, useEffect, useLayoutEffect, useRef, useState, type PointerEvent as Press, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { APP_NAME } from '../brand';
import { useApp } from './context';

/** The browser window a part of the page is shown in. */
export const WindowCtx = createContext<Window>(window);

interface Kept { x?: number; y?: number; w?: number; h?: number; /** Shown in an own window, with its place on the screens. */ out?: { x: number; y: number; w: number; h: number } | null }
const keyOf = (id: string) => `ved-window-${id}`;
const kept = (id: string): Kept => { try { return JSON.parse(localStorage.getItem(keyOf(id)) ?? '{}') as Kept; } catch { return {}; } };
const keep = (id: string, k: Kept) => { try { localStorage.setItem(keyOf(id), JSON.stringify({ ...kept(id), ...k })); } catch { /* storage is blocked */ } };
/** Part of the title bar that always stays in reach. */
const GRIP = 120;
const inside = (x: number, y: number, width: number) => ({ x: Math.min(Math.max(x, GRIP - width), innerWidth - GRIP), y: Math.min(Math.max(y, 0), innerHeight - 44) });

/** Opens an empty window with the look of the program. Null when the browser blocks it. */
function openWindow(id: string, title: string, at: { x: number; y: number; w: number; h: number }): Window | null {
  const w = window.open('', `ved-${id}`, `popup,left=${Math.round(at.x)},top=${Math.round(at.y)},width=${Math.round(at.w)},height=${Math.round(at.h)}`);
  if (!w) return null;
  const d = w.document;
  d.head.replaceChildren(...[...document.querySelectorAll('style, link[rel=stylesheet]')].map((x) => d.importNode(x, true)));
  d.body.replaceChildren();
  d.title = `${title} | ${APP_NAME}`;
  return w;
}

/**
 * A window of the program, moved by its title bar.
 * `free` leaves the project behind it usable and can also stand in a window of its own, for example on the next monitor.
 * The content lives in one element that changes places, so filters and pictures survive the change.
 */
export function Dialog({ id, title, cls, free, header, onClose, children }: { id: string; title: string; cls: string; free?: boolean; header?: ReactNode; onClose: () => void; children: ReactNode }) {
  const { t } = useApp();
  const [host] = useState(() => document.createElement('div'));
  const box = useRef<HTMLDivElement>(null);
  const [out, setOut] = useState<Window | null>(null);
  const [at, setAt] = useState<{ x: number; y: number } | null>(null);
  const [blocked, setBlocked] = useState(false);
  const drag = useRef<{ dx: number; dy: number } | null>(null);
  const end = useRef(onClose);
  end.current = onClose;

  /** Remembers size and place inside the program. */
  const note = () => { const r = box.current?.getBoundingClientRect(); if (free && r?.width) keep(id, { x: r.left, y: r.top, w: r.width, h: r.height }); };
  const leave = (place?: { x: number; y: number }) => {
    const r = box.current!.getBoundingClientRect();
    const old = kept(id).out;
    note();
    const w = openWindow(id, title, { x: place?.x ?? old?.x ?? screenX + r.left, y: place?.y ?? old?.y ?? screenY + r.top, w: old?.w ?? r.width, h: old?.h ?? r.height });
    setBlocked(!w);
    if (w) setOut(w);
    return !!w;
  };

  useLayoutEffect(() => {
    host.className = out ? 'apart' : free ? 'floating' : 'modal';
    (out ?? window).document.body.appendChild(host);
    if (!out) return;
    const root = out.document.documentElement;
    const look = () => { root.lang = document.documentElement.lang; root.dataset.theme = document.documentElement.dataset.theme; };
    look();
    const watch = new MutationObserver(look);
    watch.observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme', 'lang'] });
    const key = (e: KeyboardEvent) => { if (e.key === 'Escape') end.current(); };
    const place = () => ({ x: out.screenX, y: out.screenY, w: out.innerWidth, h: out.innerHeight });
    // The cross of the window closes the dialog, and it does not outlive the program.
    const gone = () => { keep(id, { out: place() }); end.current(); };
    const quit = () => { keep(id, { out: place() }); out.close(); };
    out.addEventListener('keydown', key);
    out.addEventListener('pagehide', gone);
    addEventListener('pagehide', quit);
    out.focus();
    return () => {
      watch.disconnect();
      out.removeEventListener('keydown', key);
      out.removeEventListener('pagehide', gone);
      removeEventListener('pagehide', quit);
      if (!out.closed) keep(id, { out: place() });
      document.body.appendChild(host);
      out.close();
    };
  }, [out]);

  useLayoutEffect(() => {
    const el = box.current!;
    if (free) {
      const k = kept(id);
      if (k.w && k.h) { el.style.width = `${Math.min(k.w, innerWidth)}px`; el.style.height = `${Math.min(k.h, innerHeight)}px`; }
      const r = el.getBoundingClientRect();
      setAt(inside(k.x ?? r.left, k.y ?? r.top, r.width));
      if (k.out) { leave(); setBlocked(false); }
    }
    el.querySelector<HTMLElement>('[data-first]')?.focus();
    return () => { if (host.className === 'floating') note(); host.remove(); };
  }, []);

  useEffect(() => {
    if (out) return;
    // A window beside the work closes only when the key is pressed in it; elsewhere Escape belongs to the project.
    const key = (e: KeyboardEvent) => { if (e.key === 'Escape' && (!free || host.contains(e.target as Node))) end.current(); };
    const fit = () => setAt((p) => p && inside(p.x, p.y, box.current!.offsetWidth));
    addEventListener('keydown', key);
    addEventListener('resize', fit);
    return () => { removeEventListener('keydown', key); removeEventListener('resize', fit); };
  }, [out, free]);

  const press = (e: Press<HTMLElement>) => {
    if (out || e.button !== 0 || (e.target as Element).closest('button:not(.mover), select, input, label')) return;
    const r = box.current!.getBoundingClientRect();
    drag.current = { dx: e.clientX - r.left, dy: e.clientY - r.top };
    e.currentTarget.setPointerCapture(e.pointerId);
  };
  const move = (e: Press<HTMLElement>) => { const d = drag.current; if (d) setAt({ x: e.clientX - d.dx, y: e.clientY - d.dy }); };
  const drop = (e: Press<HTMLElement>) => {
    const d = drag.current;
    if (!d) return;
    drag.current = null;
    const beyond = e.screenX < screenX || e.screenX > screenX + outerWidth || e.screenY < screenY || e.screenY > screenY + outerHeight;
    if (free && beyond && leave({ x: e.screenX - d.dx, y: e.screenY - d.dy })) return;
    setAt((p) => p && inside(p.x, p.y, box.current!.offsetWidth));
    note();
  };
  const centre = () => { const el = box.current!; el.style.width = el.style.height = ''; setAt({ x: Math.max(0, (innerWidth - el.offsetWidth) / 2), y: Math.max(0, (innerHeight - el.offsetHeight) / 2) }); note(); };
  const back = () => { setOut(null); keep(id, { out: null }); };

  return createPortal(
    <WindowCtx.Provider value={out ?? window}>
      <div ref={box} className={`dialog ${cls}${at && !out ? ' placed' : ''}`} role="dialog" aria-modal={!free} aria-label={title} style={at && !out ? { left: at.x, top: at.y } : undefined}>
        <header onPointerDown={press} onPointerMove={move} onPointerUp={drop} onPointerCancel={() => { drag.current = null; }}>
          {!out && <button className="mover" title={t('Fenster ziehen, mit Doppelklick zurück in die Mitte', 'Drag the window, double-click to centre it')} aria-label={t('Fenster verschieben, auch mit den Pfeiltasten', 'Move the window, also with the arrow keys')} onDoubleClick={centre}
            onKeyDown={(e) => { const s = ({ ArrowLeft: [-20, 0], ArrowRight: [20, 0], ArrowUp: [0, -20], ArrowDown: [0, 20] } as Record<string, [number, number]>)[e.key]; if (s) { e.preventDefault(); const r = box.current!.getBoundingClientRect(); setAt(inside(r.left + s[0], r.top + s[1], r.width)); } }}>⠿</button>}
          <h2>{title}</h2>
          {header}
          {free && (out ? <button onClick={back}>{t('Zurück ins Programm', 'Back into the program')}</button> : <button onClick={() => leave()} title={t('Als eigenes Fenster, zum Beispiel auf dem Nachbarmonitor', 'As a window of its own, for example on the next monitor')}>{t('Eigenes Fenster', 'Own window')}</button>)}
          <button data-first={header ? undefined : true} onClick={onClose}>{t('Schließen', 'Close')}</button>
        </header>
        {blocked && !out && <p className="blocked" role="alert">{t('Der Browser hat das eigene Fenster gesperrt. Pop-ups für diese Datei erlauben und noch einmal versuchen.', 'The browser blocked the window. Allow pop-ups for this file and try again.')}</p>}
        {children}
      </div>
    </WindowCtx.Provider>, host);
}
