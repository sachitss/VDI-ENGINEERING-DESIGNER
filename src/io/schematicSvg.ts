import type { Solution } from '../core/engine';
import { onPaper, systemOf } from '../core/systems';
import type { Prim, Schematic } from '../core/schematic';
import { fmt, nameOf, type Lang } from '../i18n';

const esc = (t: string) => t.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]!);

/** Standalone drawing for the report and the SVG export. */
export function schematicSvg(s: Solution, sch: Schematic, lang: Lang): string {
  const prim = (p: Prim, rot: number): string => p.t === 'poly'
    ? `<${p.close ? 'polygon' : 'polyline'} points="${p.pts.map((q) => q.join(',')).join(' ')}" fill="${p.fill ? '#fff' : 'none'}"${p.dash ? ' stroke-dasharray="3 2"' : ''}/>`
    : p.t === 'circle' ? `<circle cx="${p.c[0]}" cy="${p.c[1]}" r="${p.r}" fill="${p.fill ? '#fff' : 'none'}"/>`
      : `<text transform="translate(${p.at[0]} ${p.at[1]}) rotate(${-rot})" font-size="${p.size}" text-anchor="middle" dominant-baseline="central" fill="#1b2529" stroke="none">${esc(p.text)}</text>`;
  const lines = sch.lines.map((l) => { const p = s.net.pipes.get(l.pipe)!; return `<polyline points="${l.pts.map((q) => q.join(',')).join(' ')}" fill="none" stroke="${onPaper(systemOf(s.design, p).colour)}" stroke-width="1.8"${p.side === 'r' ? ' stroke-dasharray="9 3"' : ''}/>`; }).join('');
  const symbols = sch.symbols.map((y) => `<g transform="translate(${y.x} ${y.y}) rotate(${y.rot})" stroke="#1b2529" stroke-width="1.2">${y.prims.map((p) => prim(p, y.rot)).join('')}</g>`).join('');
  const text = (x: number, y: number, t: string, size = 9, bold = false) => `<text x="${x}" y="${y}" font-size="${size}"${bold ? ' font-weight="600"' : ''}>${esc(t)}</text>`;
  const labels = sch.symbols.filter((y) => ['generator', 'separator', 'consumer'].includes(y.kind)).map((y) => text(y.x, y.kind === 'consumer' ? y.y - 20 : y.y - 8, nameOf(s, y.comp, lang))).join('');
  const titles = sch.titles.map((t) => {
    const c = s.design.circuits.find((x) => x.id === t.circuit)!;
    return text(t.x, t.y, c.name, 12, true) + text(t.x, t.y + 13, `${fmt(lang, c.consumers.reduce((a, u) => a + u.loadKw, 0))} kW, ${c.supplyT}/${c.returnT} °C`);
  }).join('');
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${sch.width} ${sch.height}" width="${sch.width}" height="${sch.height}" font-family="system-ui,sans-serif" fill="#1b2529">${lines}${symbols}${labels}${titles}</svg>`;
}
