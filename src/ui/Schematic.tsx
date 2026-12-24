import { useEffect, useMemo, useRef, useState } from 'react';
import { assignProduct, insertItem, moveItem, slotForPipe } from '../core/edit';
import { clickSelects, toggle } from '../core/arrange';
import { fullName, type Kind } from '../core/model';
import { onPaper, systemOf } from '../core/systems';
import { SystemLegend } from './Library';
import { layoutSchematic, type Placed, type Prim } from '../core/schematic';
import { fmt, nameOf } from '../i18n';
import { useApp } from './context';
import { useZoomSteps } from './zoom';

function Shape({ p, rot }: { p: Prim; rot: number }) {
  if (p.t === 'poly') {
    const points = p.pts.map((q) => q.join(',')).join(' ');
    const props = { points, className: p.fill ? 'sym-fill' : 'sym-line', strokeDasharray: p.dash ? '3 2' : undefined };
    return p.close ? <polygon {...props} /> : <polyline {...props} />;
  }
  if (p.t === 'circle') return <circle cx={p.c[0]} cy={p.c[1]} r={p.r} className={p.fill ? 'sym-fill' : 'sym-line'} />;
  return <text transform={`translate(${p.at[0]} ${p.at[1]}) rotate(${-rot})`} fontSize={p.size} textAnchor="middle" dominantBaseline="central" className="sym-text">{p.text}</text>;
}

export function SchematicView({ fit }: { fit: number }) {
  const { sol, lang, t, picked, pick, select, change, armed, arm, placing, tool, setTool, vis, menuAt, zoomStep } = useApp();
  const selected = picked.length === 1 ? picked[0]! : null;
  const [rubber, setRubber] = useState<{ x: number; y: number; w: number; h: number; touch: boolean } | null>(null);
  const frame = useRef<{ x: number; y: number } | null>(null);
  useEffect(() => { const h = (e: KeyboardEvent) => { if (e.key === 'Escape') { if (frame.current) e.preventDefault(); frame.current = null; setRubber(null); } }; addEventListener('keydown', h, true); return () => removeEventListener('keydown', h, true); }, []);
  /** Selects what the window encloses, or with a window drawn to the left also what it touches. */
  const release = (e: React.PointerEvent) => {
    const f = frame.current;
    if (!f) return false;
    frame.current = null;
    setRubber(null);
    const [l, r, o, u] = [Math.min(f.x, e.clientX), Math.max(f.x, e.clientX), Math.min(f.y, e.clientY), Math.max(f.y, e.clientY)];
    if (r - l < 4 && u - o < 4) return false;
    const touch = e.clientX < f.x;
    const ids = [...svg.current!.querySelectorAll<SVGGElement>('[data-comp]')].filter((g) => { const b = g.getBoundingClientRect(); return touch ? b.right >= l && b.left <= r && b.bottom >= o && b.top <= u : b.left >= l && b.right <= r && b.top >= o && b.bottom <= u; }).map((g) => g.dataset.comp!);
    pick([...new Set([...(e.ctrlKey || e.metaKey ? picked : []), ...ids.flatMap((id) => clickSelects(sol.design, id, []))])]);
    if (tool === 'window') setTool(null);
    return true;
  };
  const product = placing?.mode === 'pipe' ? placing.product : undefined;
  const sch = useMemo(() => layoutSchematic(sol), [sol]);
  const svg = useRef<SVGSVGElement>(null);
  const [view, setView] = useState<{ x: number; y: number; w: number; h: number } | null>(null);
  useEffect(() => setView(null), [fit]);
  const [over, setOver] = useState<string | null>(null);
  const [dragging, setDragging] = useState<string | null>(null);
  const pan = useRef<{ x: number; y: number; moved: boolean } | null>(null);
  const v = view ?? { x: 0, y: -16, w: sch.width, h: sch.height + 16 };

  const severity = useMemo(() => {
    const m = new Map<string, 'error' | 'warning'>();
    for (const i of sol.issues) if (i.severity !== 'info' && m.get(i.target) !== 'error') m.set(i.target, i.severity);
    return m;
  }, [sol]);

  const scale = () => { const r = svg.current!.getBoundingClientRect(); return Math.max(v.w / r.width, v.h / r.height); };
  const zoom = (x: number, y: number, by: number) => {
    const m = svg.current!.getScreenCTM()!.inverse();
    const [px, py] = [x * m.a + m.e, y * m.d + m.f];
    const k = Math.min(4 * sch.width / v.w, Math.max(0.12 * sch.width / v.w, by));
    setView({ x: px - (px - v.x) * k, y: py - (py - v.y) * k, w: v.w * k, h: v.h * k });
  };
  useZoomSteps(zoomStep, svg, zoom);
  // React attaches wheel listeners as passive, so zooming needs a native listener.
  useEffect(() => {
    const el = svg.current!;
    const wheel = (e: WheelEvent) => {
      e.preventDefault();
      zoom(e.clientX, e.clientY, Math.exp(e.deltaY * 0.0012));
    };
    el.addEventListener('wheel', wheel, { passive: false });
    return () => el.removeEventListener('wheel', wheel);
  });

  const placeOn = (pipeId: string) => {
    const pipe = sol.net.pipes.get(pipeId)!;
    const slot = slotForPipe(sol.design, sol.net, pipe);
    if (slot && dragging) { const d = moveItem(sol.design, sol.net, dragging, slot); if (d) change(d); }
    else if (slot && armed) { change(insertItem(sol.design, slot, armed, product)); if (!product) arm(null); }
    setOver(null); setDragging(null);
  };
  const canPlace = (pipeId: string) => {
    if (!armed && !dragging) return false;
    const slot = slotForPipe(sol.design, sol.net, sol.net.pipes.get(pipeId)!);
    if (!slot || !dragging) return !!slot;
    const c = sol.net.components.get(dragging)!;
    return c.circuit === slot.circuit && c.side === slot.side;
  };
  /** A product can also replace the data of a component of its kind. */
  const canTake = (comp: string) => !!product && sol.net.components.get(comp)!.kind === armed;
  /** The pipe under the pointer, found through the hit-test because pointer capture hides hover events. */
  const pipeAt = (x: number, y: number) => document.elementsFromPoint(x, y).map((e) => (e as SVGElement).dataset?.pipe).find((id) => id && canPlace(id)) ?? null;

  const label = (s: Placed) => {
    if (s.kind === 'consumer') {
      const r = sol.hyd.comps.get(s.comp)!;
      return <><text x={s.x} y={s.y - 21} className="lbl">{nameOf(sol, s.comp, lang)}</text><text x={s.x + 52} y={s.y + 3} className="lbl dim">{fmt(lang, r.volume, 2)}</text></>;
    }
    if (s.kind === 'generator' || s.kind === 'separator') return <text x={s.x} y={s.y - 8} className="lbl">{nameOf(sol, s.comp, lang)}</text>;
    if (s.kind === 'pump') { const p = sol.hyd.pumps.get(s.comp); return p && s.rot === -90 ? <text x={s.x - 16} y={s.y + 3} textAnchor="end" className="lbl dim">{p.dp.quality === 'missing' ? '>' : ''}{fmt(lang, p.headM)} m</text> : null; }
    if (s.kind === 'mix3') { const r = sol.hyd.comps.get(s.comp); return <text x={s.x - 24} y={s.y + 3} textAnchor="end" className="lbl dim">kvs {fmt(lang, r?.kvs?.value, r?.kvs?.value && r.kvs.value < 10 ? 1 : 0)}</text>; }
    return null;
  };

  return (
    <div className="canvas-wrap">
      <svg ref={svg} className={`schematic${armed || dragging ? ' placing' : ''}`} viewBox={`${v.x} ${v.y} ${v.w} ${v.h}`} role="img" aria-label={t('Anlagenschema', 'System schematic')}
        onDragOver={(e) => { const p = pipeAt(e.clientX, e.clientY); setOver(p); if (p) e.preventDefault(); }}
        onDrop={(e) => { e.preventDefault(); const p = pipeAt(e.clientX, e.clientY); if (p) placeOn(p); }}
        onPointerDownCapture={(e) => { if (e.button === 0 && !armed && (tool === 'window' || e.shiftKey)) { e.stopPropagation(); frame.current = { x: e.clientX, y: e.clientY }; pan.current = null; e.currentTarget.setPointerCapture(e.pointerId); } }}
        onPointerDown={(e) => { if (e.button === 0) pan.current = { x: e.clientX, y: e.clientY, moved: false }; }}
        onPointerMove={(e) => {
          const f = frame.current;
          if (f) { const b = svg.current!.getBoundingClientRect(); setRubber({ x: Math.min(f.x, e.clientX) - b.left, y: Math.min(f.y, e.clientY) - b.top, w: Math.abs(e.clientX - f.x), h: Math.abs(e.clientY - f.y), touch: e.clientX < f.x }); return; }
          if (dragging) { setOver(pipeAt(e.clientX, e.clientY)); return; }
          const p = pan.current;
          if (!p || !(e.buttons & 1)) return;
          if (!p.moved && Math.hypot(e.clientX - p.x, e.clientY - p.y) < 4) return;
          const k = scale();
          setView({ ...v, x: v.x - (e.clientX - p.x) * k, y: v.y - (e.clientY - p.y) * k });
          pan.current = { x: e.clientX, y: e.clientY, moved: true };
        }}
        onPointerUp={(e) => { if (frame.current) { if (release(e)) pan.current = { x: 0, y: 0, moved: true }; return; } if (dragging) { const p = pipeAt(e.clientX, e.clientY); if (p) placeOn(p); else { setDragging(null); setOver(null); } } }}
        onContextMenu={(e) => { e.preventDefault(); if (armed || dragging) { arm(null); setDragging(null); setOver(null); return; } const el = (e.target as Element).closest<SVGElement>('[data-comp],[data-pipe]') ?? (e.target as Element).closest('.sym')?.querySelector<SVGElement>('[data-comp]'); menuAt(e.clientX, e.clientY, el?.dataset.comp ?? el?.dataset.pipe ?? null, e.ctrlKey && e.button === 2); }}
        onClick={(e) => { if (e.target === svg.current && !pan.current?.moved) { select(null); arm(null); } }}>
        {sch.lines.map((l) => {
          const p = sol.net.pipes.get(l.pipe)!;
          const pts = l.pts.map((q) => q.join(',')).join(' ');
          const ok = canPlace(l.pipe);
          return (
            <g key={l.pipe} style={{ '--sys': onPaper(systemOf(sol.design, p).colour) } as React.CSSProperties} className={`pipe ${p.side}${p.side === 'r' ? ' dash' : ''}${picked.includes(l.pipe) ? ' sel' : ''}${over === l.pipe ? ' over' : ''}${ok ? ' ok' : ''}${severity.has(l.pipe) ? ' bad' : ''}`}
              onClick={() => { if (pan.current?.moved) return; if (armed && ok) placeOn(l.pipe); else select(l.pipe); }}>
              <polyline points={pts} className="line" />
              <polyline points={pts} className="hit" data-pipe={l.pipe}><title>{nameOf(sol, l.pipe, lang)}</title></polyline>
            </g>
          );
        })}
        {sch.symbols.map((s) => (
          <g key={s.comp} className={`sym${picked.includes(s.comp) ? ' sel' : ''}${canTake(s.comp) ? ' ok' : ''} ${severity.get(s.comp) ?? ''}`}
            onPointerDown={(e) => { if (e.button === 0 && sol.net.components.get(s.comp)!.chainItem && selected === s.comp && !armed) { e.stopPropagation(); pan.current = null; setDragging(s.comp); } }}
            onClick={(e) => { if (pan.current?.moved) return; if ((e.ctrlKey || e.metaKey) && !armed) { pick(toggle(sol.design, s.comp, picked)); return; } if (canTake(s.comp)) change(assignProduct(sol.design, s.comp, product!)); else pick(clickSelects(sol.design, s.comp, picked)); }}>
            <g data-comp={s.comp} transform={`translate(${s.x} ${s.y}) rotate(${s.rot})`}>
              {s.prims.map((p, i) => <Shape key={i} p={p} rot={s.rot} />)}
              {s.kind !== 'tee' && s.kind !== 'bypassTee' && !['generator', 'separator', 'headerS', 'headerR', 'consumer'].includes(s.kind) && <circle r={15} className="hitc" />}
              <title>{nameOf(sol, s.comp, lang)}</title>
            </g>
            {label(s)}
          </g>
        ))}
        {sch.titles.map((x) => {
          const c = sol.design.circuits.find((k) => k.id === x.circuit)!;
          const f = sol.flows.circuits.get(c.id)!;
          return (
            <g key={x.circuit}>
              <text x={x.x} y={x.y} className="lbl title">{c.name}</text>
              <text x={x.x} y={x.y + 14} className="lbl dim">{fmt(lang, c.consumers.reduce((a, u) => a + u.loadKw, 0))} kW · {c.supplyT}/{c.returnT} °C{f.mixed ? ` · ${fmt(lang, f.ratio * 100, 0)} % ${t('Verteilerwasser', 'header water')}` : ''}</text>
            </g>
          );
        })}
      </svg>
      {rubber && <div className={`rubber${rubber.touch ? ' touch' : ''}`} style={{ left: rubber.x, top: rubber.y, width: rubber.w, height: rubber.h }} />}
      {!armed && !dragging && (tool === 'window' ? <div className="hint" role="status">{t('Fenster aufziehen. Nach rechts: ganz Umschlossenes. Nach links: auch Berührtes.', 'Drag a window. To the right: what is fully inside. To the left: also what it touches.')}</div> : picked.length > 1 && <div className="hint">{t(`${picked.length} Objekte gewählt`, `${picked.length} objects selected`)}</div>)}
      {vis.legend && <SystemLegend />}
      <div className="canvas-tools">
        <button onClick={() => setView(null)}>{t('Einpassen', 'Fit')}</button>
      </div>
      {(armed || dragging) && <div className="hint">{product ? t(`${fullName(product)}: hervorgehobene Leitung oder gleichartiges Bauteil anklicken. Esc beendet.`, `${fullName(product)}: click a highlighted pipe or a component of the same kind. Esc ends.`) : t('Auf eine hervorgehobene Leitung setzen. Esc bricht ab.', 'Place it on a highlighted pipe. Esc cancels.')}</div>}
    </div>
  );
}

export const dragKind = (e: React.DragEvent, k: Kind, arm: (k: Kind) => void) => { e.dataTransfer.setData('text/plain', k); e.dataTransfer.effectAllowed = 'copy'; arm(k); };
