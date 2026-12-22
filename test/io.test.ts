import { mkdirSync, writeFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { insertItem, moveItem, removeItem, slotForPipe } from '../src/core/edit';
import { solve } from '../src/core/engine';
import { layoutSchematic } from '../src/core/schematic';
import { heatingDistributor, newProject } from '../src/core/template';
import { ISSUES } from '../src/i18n';
import { schematicDxf } from '../src/io/dxf';
import { exportIfc, ifcGuid } from '../src/io/ifc';
import { csv, reportHtml, tables } from '../src/io/report';
import { schematicSvg } from '../src/io/schematicSvg';

const p = newProject('Prüf & Test', 'de');
const s = solve(p.design);
const sch = layoutSchematic(s);
mkdirSync('dist/test', { recursive: true });

describe('exports', () => {
  it('IFC: references resolve and GUIDs are unique and stable', () => {
    const ifc = exportIfc(s, p, 'de');
    writeFileSync('dist/test/sample.ifc', ifc);
    const defined = new Set([...ifc.matchAll(/^#(\d+)=/gm)].map((m) => m[1]));
    for (const m of ifc.replace(/'[^']*'/g, '').matchAll(/#(\d+)/g)) expect(defined.has(m[1]!)).toBe(true);
    const guids = [...ifc.matchAll(/^#\d+=IFC\w+\('([0-9A-Za-z_$]{22})'/gm)].map((m) => m[1]);
    expect(new Set(guids).size).toBe(guids.length);
    expect(ifcGuid('a')).toBe(ifcGuid('a'));
  });
  it('DXF, SVG, CSV and report are produced from the same solution', () => {
    writeFileSync('dist/test/sample.dxf', schematicDxf(s, sch, 'de'));
    const html = reportHtml(s, p, 'de', schematicSvg(s, sch, 'de'));
    writeFileSync('dist/test/report.html', html);
    expect(html).toContain('Prüf &amp; Test');
    expect(csv(tables(s, 'de').bom, 'de').split('\r\n').length).toBe(tables(s, 'de').bom.rows.length + 2);
    expect(csv({ title: '', head: ['a'], rows: [['=1+1'], ['-5,2']], numeric: [] }, 'de')).toContain("'=1+1");
  });
  it('schematic draws every pipe and every component', () => {
    expect(sch.lines.length).toBe(s.net.pipes.size);
    expect(new Set(sch.symbols.map((x) => x.comp)).size).toBe(s.net.components.size);
    for (const l of sch.lines) for (let i = 1; i < l.pts.length; i++) expect(l.pts[i]![0] === l.pts[i - 1]![0] || l.pts[i]![1] === l.pts[i - 1]![1], l.pipe).toBe(true);
  });
  it('every reported issue has a text', () => s.issues.forEach((i) => expect(ISSUES[i.code], i.code).toBeDefined()));
});

describe('editing', () => {
  it('inserts, moves and removes components on a chain', () => {
    const d = heatingDistributor('en');
    const c = d.circuits[0]!;
    const a = solve(d);
    const slot = slotForPipe(d, a.net, a.net.pipes.get(`${c.id}.s.pump2.out>${c.id}.s.check3.in`)!)!;
    const d2 = insertItem(d, slot, 'flowmeter');
    expect(d2.circuits[0]!.supply.map((x) => x.kind)).toEqual(['shutoff', 'mix3', 'pump', 'flowmeter', 'check', 'sensor', 'shutoff']);
    const b = solve(d2);
    expect(b.issues.some((i) => i.code === 'missingKvs')).toBe(true);
    const id = `${c.id}.s.${d2.circuits[0]!.supply[3]!.id}`;
    const d3 = moveItem(d2, b.net, id, { circuit: c.id, side: 's', index: 6 })!;
    expect(d3.circuits[0]!.supply[5]!.kind).toBe('flowmeter');
    expect(moveItem(d2, b.net, id, { circuit: c.id, side: 'r', index: 0 })).toBeNull();
    expect(removeItem(d2, b.net, id)!.circuits[0]!.supply).toEqual(c.supply);
  });
});
