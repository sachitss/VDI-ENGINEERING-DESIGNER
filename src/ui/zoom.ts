import { useEffect, useRef, type RefObject } from 'react';
import type { ZoomStep } from './context';

/** Carries out the zoom steps of the menu and the keyboard in a drawing that is an SVG. */
export function useZoomSteps(step: ZoomStep, svg: RefObject<SVGSVGElement | null>, zoom: (x: number, y: number, k: number) => void) {
  const done = useRef(step.n);
  useEffect(() => {
    if (step.n === done.current) return;
    done.current = step.n;
    const r = svg.current!.getBoundingClientRect();
    zoom(step.at?.x ?? r.left + r.width / 2, step.at?.y ?? r.top + r.height / 2, step.k);
  });
}
