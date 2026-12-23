import { useEffect, useState } from 'react';
import type { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { useApp, type Vis } from './context';
import { RibbonIcon } from './Ribbon';

type T = (de: string, en: string) => string;
export const styles = (t: T): [Vis['shade'], string, string][] => [
  ['plain', t('Schattiert', 'Shaded'), t('Flächen ohne Kanten', 'Surfaces without edges')],
  ['edges', t('Schattiert + Kanten', 'Shaded + edges'), t('Flächen mit Kanten', 'Surfaces with edges')],
  ['wire', t('Drahtgitter', 'Wireframe'), t('Alle Kanten und Umrisse, durchsichtig', 'All edges and contours, see-through')],
  ['facets', t('Drahtgitter, Facetten', 'Wireframe, facets'), t('Alle Dreiecke der Oberfläche', 'All triangles of the surface')],
  ['outline', t('Drahtgitter, Umrisse', 'Wireframe, outlines'), t('Nur die Umrisse der Körper', 'Only the contours of the bodies')],
  ['hidden', t('Verdeckte Linien', 'Hidden line'), t('Kanten und Umrisse, Verdecktes ausgeblendet', 'Edges and contours, covered ones hidden')],
];

/** Small icons for the display style and for turning the view. */
export function ViewStyle({ orbit, setOrbit, spin, setSpin, className = '' }: { orbit: boolean; setOrbit: (v: boolean) => void; spin: boolean; setSpin: (v: boolean) => void; className?: string }) {
  const { t, vis, setVis } = useApp();
  const button = (icon: string, label: string, on: boolean, run: () => void, hint?: string) => <button key={icon} aria-label={label} aria-pressed={on} title={hint ? `${label}: ${hint}` : label} onClick={run}><RibbonIcon name={icon} /></button>;
  return (
    <div className={`vstyle ${className}`} role="toolbar" aria-label={t('3D-Darstellung', '3D display')}>
      {styles(t).map(([k, label, hint]) => button(k, label, vis.shade === k, () => setVis({ shade: k }), hint))}
      {button('glass', t('Transparenz', 'Transparency'), vis.transparent, () => setVis({ transparent: !vis.transparent }), t('für schattierte Darstellung', 'for shaded display'))}
      <i />
      {button('orbit', t('Orbit', 'Orbit'), orbit, () => setOrbit(!orbit), t('Ziehen dreht die Ansicht, rechte Maustaste verschiebt, Mausrad zoomt', 'Drag turns the view, right button pans, wheel zooms'))}
      {button('spin', t('Automatisch drehen', 'Turn automatically'), spin, () => setSpin(!spin))}
    </div>
  );
}

/** Turns the view slowly until the returned function is called. */
export function turning(controls: Pick<OrbitControls, 'autoRotate' | 'autoRotateSpeed' | 'update'>): () => void {
  let frame = 0;
  let last = performance.now();
  controls.autoRotate = true;
  controls.autoRotateSpeed = 3;
  const step = (now: number) => { controls.update(Math.min(0.1, (now - last) / 1000)); last = now; frame = requestAnimationFrame(step); };
  frame = requestAnimationFrame(step);
  return () => { cancelAnimationFrame(frame); controls.autoRotate = false; };
}

/** Line colour of the current theme for the line styles. Follows a change of the theme. */
export function useInk(): string {
  const read = () => getComputedStyle(document.documentElement).getPropertyValue('--ink').trim() || '#17252b';
  const [ink, setInk] = useState(read);
  useEffect(() => {
    const update = () => setInk(read());
    update();
    const o = new MutationObserver(update);
    o.observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme'] });
    const m = matchMedia('(prefers-color-scheme: dark)');
    m.addEventListener('change', update);
    return () => { o.disconnect(); m.removeEventListener('change', update); };
  }, []);
  return ink;
}
