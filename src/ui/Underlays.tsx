import { useMemo } from 'react';
import { drawingOf, gridOf, matrixOf, outline, shownLayers, type Grid } from '../core/drawing';
import type { Drawing, DrawingLayer, Underlay } from '../core/model';
import { useApp } from './context';

const paths = new WeakMap<DrawingLayer, string>();
/** All lines of a layer as one path; built once per layer, however often the drawing moves. */
const pathOf = (l: DrawingLayer): string => {
  let p = paths.get(l);
  if (p === undefined) { p = l.lines.map((q) => { let s = `M${q[0]} ${q[1]}`; for (let i = 2; i < q.length; i += 2) s += `L${q[i]} ${q[i + 1]}`; return s; }).join(''); paths.set(l, p); }
  return p;
};
/** White and very light lines are made for a black screen. */
const onPaper = (c: string) => { const [r, g, b] = [1, 3, 5].map((i) => parseInt(c.slice(i, i + 2), 16)) as [number, number, number]; const y = 0.3 * r + 0.59 * g + 0.11 * b; return y < 170 ? c : `#${[r, g, b].map((v) => Math.round((v * 110) / y).toString(16).padStart(2, '0')).join('')}`; };

export function useUnderlays(storeyId: string | undefined): { list: { drawing: Drawing; underlay: Underlay }[]; grid: Grid; box: { min: [number, number]; max: [number, number] } | null } {
  const { project } = useApp();
  const list = useMemo(() => (project.design.underlays ?? []).filter((u) => u.storey === storeyId && !u.off).flatMap((underlay) => { const drawing = drawingOf(project, underlay); return drawing ? [{ drawing, underlay }] : []; }), [project.design.underlays, project.drawings, storeyId]);
  const grid = useMemo(() => gridOf(list.filter((x) => !x.underlay.loose)), [list]);
  const box = useMemo(() => {
    if (!list.length) return null;
    const all = list.map((x) => outline({ ...x.drawing, walls: undefined } as unknown as Drawing, x.underlay));
    return { min: [0, 1].map((k) => Math.min(...all.map((o) => o.min[k as 0 | 1]))) as [number, number], max: [0, 1].map((k) => Math.max(...all.map((o) => o.max[k as 0 | 1]))) as [number, number] };
  }, [list]);
  return { list, grid, box };
}

/** Imported drawings in the floor plan, thin and without catching clicks. */
export function Underlays({ list }: { list: { drawing: Drawing; underlay: Underlay }[] }) {
  return <g className="underlay" pointerEvents="none">{list.map(({ drawing, underlay: u }) => (
    <g key={u.id} transform={`matrix(${matrixOf(u).join(' ')})`} opacity={u.opacity}>
      {shownLayers(drawing, u).map((l) => <g key={l.name} stroke={u.colours ? onPaper(l.colour) : '#33464e'} fill={u.colours ? onPaper(l.colour) : '#33464e'}>
        {l.lines.length > 0 && <path d={pathOf(l)} fill="none" vectorEffect="non-scaling-stroke" strokeWidth={1.1} />}
        {l.texts?.map((x, i) => <text key={i} transform={`translate(${x.x} ${x.y}) rotate(${x.turn}) scale(1 -1)`} fontSize={x.h * 1.35} stroke="none">{x.text}</text>)}
      </g>)}
    </g>))}</g>;
}
