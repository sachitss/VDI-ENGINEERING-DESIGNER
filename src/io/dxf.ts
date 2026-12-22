import type { Prim, Schematic } from '../core/schematic';
import type { Solution } from '../core/engine';
import { nameOf, type Lang } from '../i18n';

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
  const layers: [string, number][] = [['VORLAUF', 1], ['RUECKLAUF', 5], ['BAUTEILE', 7], ['TEXT', 8]];
  g(0, 'SECTION'); g(2, 'HEADER'); g(9, '$ACADVER'); g(1, 'AC1009'); g(0, 'ENDSEC');
  g(0, 'SECTION'); g(2, 'TABLES'); g(0, 'TABLE'); g(2, 'LAYER'); g(70, layers.length);
  for (const [name, colour] of layers) { g(0, 'LAYER'); g(2, name); g(70, 0); g(62, colour); g(6, 'CONTINUOUS'); }
  g(0, 'ENDTAB'); g(0, 'ENDSEC'); g(0, 'SECTION'); g(2, 'ENTITIES');
  for (const l of sch.lines) {
    const p = s.net.pipes.get(l.pipe)!;
    const layer = p.side === 's' ? 'VORLAUF' : 'RUECKLAUF';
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
