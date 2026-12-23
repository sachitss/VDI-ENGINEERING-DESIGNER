import type { Prim, Schematic } from '../core/schematic';
import type { Solution } from '../core/engine';
import { nameOf, type Lang } from '../i18n';
import { layerOf, systemOf, usedSystems } from '../core/systems';
import { colourOf, LAYERS, planOf, type P2 } from './plan';

export type LayerRow = [name: string, aci: number, dashed?: boolean];
/** Line types and layers. Layers whose names meet, e.g. by equal codes, are written once. */
export function layerTables(g: (code: number, v: string | number) => void, layers: LayerRow[], dash: number, gap: number): void {
  const list = [...new Map(layers.map((x) => [x[0], x])).values()];
  g(0, 'TABLE'); g(2, 'LTYPE'); g(70, 2);
  g(0, 'LTYPE'); g(2, 'CONTINUOUS'); g(70, 0); g(3, 'Solid line'); g(72, 65); g(73, 0); g(40, 0);
  g(0, 'LTYPE'); g(2, 'DASHED'); g(70, 0); g(3, '__ __ __'); g(72, 65); g(73, 2); g(40, dash + gap); g(49, dash); g(49, -gap);
  g(0, 'ENDTAB'); g(0, 'TABLE'); g(2, 'LAYER'); g(70, list.length);
  for (const [name, colour, dashed] of list) { g(0, 'LAYER'); g(2, name); g(70, 0); g(62, colour); g(6, dashed ? 'DASHED' : 'CONTINUOUS'); }
  g(0, 'ENDTAB');
}

/** ASCII DXF R12 of the schematic; 1 unit = 1 mm at a symbol grid of 46 units. */
export function schematicDxf(s: Solution, sch: Schematic, lang: Lang): string {
  const out: (string | number)[] = [];
  const g = (code: number, v: string | number) => out.push(code, typeof v === 'number' ? Number(v.toFixed(4)) : v);
  const y = (v: number) => sch.height - v;
  const line = (layer: string, a: readonly number[], b: readonly number[]) => { g(0, 'LINE'); g(8, layer); g(10, a[0]!); g(20, y(a[1]!)); g(11, b[0]!); g(21, y(b[1]!)); };
  const text = (layer: string, x: number, yy: number, h: number, t: string, centre: boolean) => {
    g(0, 'TEXT'); g(8, layer); g(10, x); g(20, y(yy)); g(40, h); g(1, esc(t));
    if (centre) { g(72, 1); g(73, 2); g(11, x); g(21, y(yy)); }
  };
  const layers: LayerRow[] = [...usedSystems(s.design, s.net.pipes.values()).map((x): LayerRow => [layerOf(x), x.aci, x.dashed]), ['BAUTEILE', 7], ['TEXT', 8]];
  g(0, 'SECTION'); g(2, 'HEADER'); g(9, '$ACADVER'); g(1, 'AC1009'); g(0, 'ENDSEC');
  g(0, 'SECTION'); g(2, 'TABLES'); layerTables(g, layers, 9, 3); g(0, 'ENDSEC'); g(0, 'SECTION'); g(2, 'ENTITIES');
  for (const l of sch.lines) {
    const p = s.net.pipes.get(l.pipe)!;
    const layer = layerOf(systemOf(s.design, p));
    for (let i = 1; i < l.pts.length; i++) line(layer, l.pts[i - 1]!, l.pts[i]!);
  }
  for (const sy of sch.symbols) {
    const a = (sy.rot * Math.PI) / 180;
    const tr = ([px, py]: readonly [number, number]) => [sy.x + px * Math.cos(a) - py * Math.sin(a), sy.y + px * Math.sin(a) + py * Math.cos(a)] as const;
    for (const p of sy.prims) prim(p, tr);
    if (['generator', 'separator', 'consumer', 'headerS', 'headerR'].includes(sy.kind)) text('TEXT', sy.x + 2, sy.y - 20, 7, nameOf(s, sy.comp, lang), false);
  }
  function prim(p: Prim, tr: (q: readonly [number, number]) => readonly [number, number]) {
    if (p.t === 'poly') {
      const pts = p.pts.map(tr);
      for (let i = 1; i < pts.length; i++) line('BAUTEILE', pts[i - 1]!, pts[i]!);
      if (p.close) line('BAUTEILE', pts[pts.length - 1]!, pts[0]!);
    } else if (p.t === 'circle') { const c = tr(p.c); g(0, 'CIRCLE'); g(8, 'BAUTEILE'); g(10, c[0]); g(20, y(c[1])); g(40, p.r); }
    else { const c = tr(p.at); text('BAUTEILE', c[0], c[1], p.size, p.text, true); }
  }
  for (const t of sch.titles) text('TEXT', t.x, t.y, 10, s.design.circuits.find((c) => c.id === t.circuit)!.name, false);
  g(0, 'ENDSEC'); g(0, 'EOF');
  return `${out.join('\r\n')}\r\n`;
}

/** R12 has no Unicode; AutoCAD's \U+XXXX notation is understood by all common readers. */
const esc = (t: string) => t.replace(/[^\x20-\x7e]/g, (c) => `\\U+${c.charCodeAt(0).toString(16).toUpperCase().padStart(4, '0')}`);

/** ASCII DXF R12 of the floor plans side by side, 1 unit = 1 mm. */
export function planDxf(s: Solution, lang: Lang, storeys: number[]): string {
  const out: (string | number)[] = [];
  const g = (code: number, v: string | number) => out.push(code, typeof v === 'number' ? Number(v.toFixed(2)) : v);
  g(0, 'SECTION'); g(2, 'HEADER'); g(9, '$ACADVER'); g(1, 'AC1009'); g(9, '$INSUNITS'); g(70, 4); g(0, 'ENDSEC');
  g(0, 'SECTION'); g(2, 'TABLES'); layerTables(g, [...LAYERS.filter((l) => l !== 'SUPPLY' && l !== 'RETURN').map((l): LayerRow => [l, colourOf(l)]), ...usedSystems(s.design, s.net.pipes.values()).map((x): LayerRow => [layerOf(x), x.aci, x.dashed]), ['TITLE', 7]], 150, 60); g(0, 'ENDSEC'); g(0, 'SECTION'); g(2, 'ENTITIES');
  let x0 = 0;
  for (const n of storeys) {
    const p = planOf(s, n, lang);
    const X = (v: number) => (v - p.min[0] + x0) * 1000;
    const Y = (v: number) => -v * 1000;
    const text = (layer: string, at: P2, size: number, t: string, centre = true) => { g(0, 'TEXT'); g(8, layer); g(10, X(at[0])); g(20, Y(at[1])); g(40, size * 800); g(1, esc(t)); if (centre) { g(72, 1); g(73, 2); g(11, X(at[0])); g(21, Y(at[1])); } };
    for (const q of p.shapes) {
      const layer = q.sys && q.layer !== 'LOOP' ? layerOf(q.sys) : q.layer;
      if (q.t === 'text') text(layer, q.at, q.size, q.text);
      else if (q.t === 'circle') { g(0, 'CIRCLE'); g(8, layer); g(10, X(q.c[0])); g(20, Y(q.c[1])); g(40, q.r * 1000); }
      else if (q.t === 'arc') {
        const deg = (v: P2) => ((Math.atan2(-(v[1] - q.c[1]), v[0] - q.c[0]) * 180) / Math.PI + 360) % 360;
        let [a, b] = [deg(q.from), deg(q.to)];
        // DXF draws counterclockwise; a door opens by a quarter turn.
        if ((b - a + 360) % 360 > 180) [a, b] = [b, a];
        g(0, 'ARC'); g(8, layer); g(10, X(q.c[0])); g(20, Y(q.c[1])); g(40, q.r * 1000); g(50, a); g(51, b);
      } else {
        const pts = q.close ? [...q.pts, q.pts[0]!] : q.pts;
        for (let i = 1; i < pts.length; i++) { g(0, 'LINE'); g(8, layer); g(10, X(pts[i - 1]![0])); g(20, Y(pts[i - 1]![1])); g(11, X(pts[i]![0])); g(21, Y(pts[i]![1])); }
      }
    }
    text('TITLE', [p.min[0] + 0.5, p.min[1] - 0.4], 0.5, s.design.building!.storeys[n]?.name ?? (lang === 'de' ? 'Dach' : 'Roof'), false);
    x0 += p.max[0] - p.min[0] + 1;
  }
  g(0, 'ENDSEC'); g(0, 'EOF');
  return `${out.join('\r\n')}\r\n`;
}
