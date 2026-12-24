import { PDFArray, PDFDict, PDFDocument, PDFName, PDFNumber, PDFRawStream, decodePDFRawStream } from 'pdf-lib';
import { beforeAll, describe, expect, it } from 'vitest';
import { solve, type Solution } from '../src/core/engine';
import type { Vec3 } from '../src/core/geometry';
import { boxOf, CONTENT, partsOf, viewsOf } from '../src/io/model3';
import { matrixOf, sheetsPdf, viewOf } from '../src/io/pdf';
import { planOf, type P2 } from '../src/io/plan';
import { BLOCK, BRANDING, inside, modelSheet, paper, pictureSize, places, plain, planSheet, planFits, scaleFor, SHEET, sheetsHtml, sheetSvg, sizeFor, SIZES, TITLE, widthOf, type About, type SheetSize } from '../src/io/sheet';
import { Bits, meshBlocks, netOf, u3d, type Solid } from '../src/io/u3d';
import { sampleHouse } from './house';

/** Reads the bit stream of the format, written after its description and not after the writer. */
class Reader {
  private bit = 0; private low = 0; private high = 0xffff; private code = 0; private h: number[] = [1];
  constructor(private b: Uint8Array) { for (let i = 0; i < 16; i++) this.code = (this.code << 1) | this.get(); }
  private get() { const v = ((this.b[this.bit >> 3] ?? 0) >> (this.bit & 7)) & 1; this.bit++; return v; }
  private step(total: number, find: (c: number) => [number, number]) {
    const r = this.high + 1 - this.low;
    const [before, freq] = find(Math.floor((total * (1 + this.code - this.low) - 1) / r));
    this.high = this.low - 1 + Math.floor((r * (before + freq)) / total);
    this.low += Math.floor((r * before) / total);
    while ((this.high & 0x8000) === (this.low & 0x8000)) { this.high = ((this.high & 0x7fff) << 1) | 1; this.low = (this.low & 0x7fff) << 1; this.code = ((this.code << 1) & 0xffff) | this.get(); }
    while (!(this.high & 0x4000) && this.low & 0x4000) { this.high = ((this.high & 0x7fff) << 1) | 0x8001; this.low = (this.low << 1) & 0x7fff; this.code = (((this.code ^ 0x4000) << 1) & 0xffff) | this.get(); }
    return before;
  }
  fixed(n: number) { return this.step(n, (c) => [c, 1]); }
  u8() { const s = this.fixed(256); let r = 0; for (let i = 0; i < 8; i++) r |= ((s >> i) & 1) << (7 - i); return r; }
  u16() { return this.u8() | (this.u8() << 8); }
  u32() { return (this.u16() | (this.u16() << 16)) >>> 0; }
  f32() { const v = new DataView(new ArrayBuffer(4)); v.setUint32(0, this.u32()); return v.getFloat32(0); }
  text() { return new TextDecoder().decode(Uint8Array.from({ length: this.u16() }, () => this.u8())); }
  learned() {
    const add = (s: number) => {
      if (this.h.reduce((a, c) => a + c, 0) >= 0x1fff) { this.h = this.h.map((c) => c >> 1); this.h[0]!++; }
      while (this.h.length <= s) this.h.push(0);
      this.h[s]!++;
    };
    let s = 0;
    this.step(this.h.reduce((a, c) => a + c, 0), (c) => { let a = 0; for (s = 0; a + this.h[s]! <= c; s++) a += this.h[s]!; return [a, this.h[s]!]; });
    add(s);
    if (s) return s - 1;
    const v = this.u32();
    add(v + 1);
    return v;
  }
}
const vec = (r: Reader): Vec3 => [r.f32(), r.f32(), r.f32()];
function readMesh(data: Uint8Array) {
  const r = new Reader(data);
  const name = r.text();
  r.u32();
  const [F, P, N] = [r.u32(), r.u32(), r.u32()];
  r.u32(); r.u32(); r.u32();
  const positions = Array.from({ length: P }, () => vec(r));
  const normals = Array.from({ length: N }, () => vec(r));
  const index = (n: number) => (0x400 + n >= 0x400 + 0x3fff ? r.u32() : r.fixed(n));
  const faces = Array.from({ length: F }, () => { expect(r.learned()).toBe(0); const q = [0, 1, 2].map(() => [index(P), index(N)] as const); return { p: q.map((x) => x[0]), n: q.map((x) => x[1]) }; });
  return { name, positions, normals, faces };
}
function blocksOf(d: Uint8Array, from = 0, to = d.length) {
  const v = new DataView(d.buffer, d.byteOffset, d.length);
  const out: { type: number; data: Uint8Array }[] = [];
  for (let p = from; p + 12 <= to;) { const [t, n, m] = [v.getUint32(p, true), v.getUint32(p + 4, true), v.getUint32(p + 8, true)]; out.push({ type: t, data: d.slice(p + 12, p + 12 + n) }); p += 12 + ((n + 3) & ~3) + ((m + 3) & ~3); }
  return out;
}
const cube = (x: number): Solid => ({ points: [[x, 0, 0], [x + 1, 0, 0], [x + 1, 1, 0], [x, 1, 0], [x, 0, 1], [x + 1, 0, 1], [x + 1, 1, 1], [x, 1, 1]], faces: [[3, 2, 1, 0], [4, 5, 6, 7], [0, 1, 5, 4], [1, 2, 6, 5], [2, 3, 7, 6], [3, 0, 4, 7]] });

describe('Universal 3D', () => {
  it('writes numbers of all kinds so that an own reader gets them back', () => {
    const b = new Bits();
    const list = [0, 1, 5, 5, 5, 300, 5, 0];
    b.text('Größe'); b.u32(0xdeadbeef); b.f32(-1234.5);
    for (const v of list) b.num(1, v);
    b.num(0x400 + 1000, 999); b.num(0x400 + 7, 3); b.f32(0.25);
    const r = new Reader(b.done());
    expect([r.text(), r.u32(), r.f32()]).toEqual(['Größe', 0xdeadbeef, -1234.5]);
    expect(list.map(() => r.learned())).toEqual(list);
    expect([r.fixed(1000), r.fixed(7), r.f32()]).toEqual([999, 3, 0.25]);
  });
  it('gives the mesh back as it was', () => {
    const net = netOf([cube(-0.5)]);
    expect(readMesh(meshBlocks('Mesh2', net).data.slice(12))).toMatchObject({ name: 'Mesh2', faces: net.faces, positions: net.positions });
  });
  it('keeps the edges of a box and rounds a pipe', () => {
    const box = netOf([cube(0)]);
    expect(box.faces).toHaveLength(12);
    expect(new Set(box.normals.map(String)).size).toBe(6);
    const ring = (z: number): Vec3[] => Array.from({ length: 12 }, (_, i) => [Math.cos((i * Math.PI) / 6), Math.sin((i * Math.PI) / 6), z]);
    const pipe = netOf([{ points: [...ring(0), ...ring(5)], faces: [Array.from({ length: 12 }, (_, i) => 11 - i), Array.from({ length: 12 }, (_, i) => 12 + i), ...Array.from({ length: 12 }, (_, i) => [i, (i + 1) % 12, 12 + ((i + 1) % 12), 12 + i])] }]);
    // One normal per corner of the ring, and the two ends.
    expect(pipe.normals).toHaveLength(14);
    for (const n of pipe.normals) expect(Math.hypot(...n)).toBeCloseTo(1, 2);
  });
  it('writes a file with groups, colours and all meshes, and gives every part its own name', () => {
    const { data, names } = u3d([
      { group: 'Wände', name: 'EG', rgb: [1, 0, 0], opacity: 0.3, solids: [cube(0)] }, { group: 'Rohre', name: 'EG', rgb: [1, 0, 0], opacity: 1, solids: [cube(2), cube(4)] },
      { group: 'Rohre', name: 'leer', rgb: [0, 0, 0], opacity: 1, solids: [] },
    ]);
    expect(names).toEqual(['EG', 'EG (2)', null]);
    const v = new DataView(data.buffer);
    expect([v.getUint32(0, true), v.getUint32(24, true), v.getUint32(32, true)]).toEqual([0x00443355, data.length, 106]);
    const all = blocksOf(data);
    const count = (t: number) => all.filter((b) => b.type === t).length;
    expect([count(0xffffff14), count(0xffffff53), count(0xffffff54), count(0xffffff3b)]).toEqual([6, 2, 2, 2]);
    const last = readMesh(all.at(-1)!.data);
    expect([last.faces.length, last.positions.length]).toEqual([24, 16]);
  });
  it('writes the numbers of large meshes in full', () => {
    const many = netOf(Array.from({ length: 2100 }, (_, i) => cube(i)));
    const m = readMesh(meshBlocks('x', many).data.slice(12));
    expect(m.positions.length).toBe(16800);
    expect(m.faces.at(-1)).toEqual(many.faces.at(-1));
  });
});

let s: Solution;
const about = (o: Partial<About> = {}): About => ({ lang: 'de', project: 'Haus Süd', brand: BRANDING, title: TITLE, set: SHEET, legend: { systems: [], notes: [] }, ...o });
const PNG = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAIAAAABCAIAAAB7QOjdAAAADElEQVR4nGP4z8AAAAMBAQDJ/pLvAAAAAElFTkSuQmCC';
beforeAll(() => { s = solve(sampleHouse()); });

describe('drawing sheets', () => {
  it('leaves 20 mm for filing and keeps everything on the paper', () => {
    for (const size of Object.keys(SIZES) as SheetSize[]) for (const landscape of [true, false]) {
      const set = { ...SHEET, size, landscape };
      const [w, h] = paper(set);
      expect(size === 'A4' || w > h).toBe(true);
      const p = places(set);
      expect(p.drawing.x).toBe(20);
      expect(p.drawing.x + p.drawing.w).toBe(w - 10);
      expect(p.drawing.y + p.drawing.h).toBeLessThanOrEqual(h - 10 - BLOCK[1] + 0.001);
      const sheet = modelSheet(about({ set }), 'x', null, 1, 1);
      for (const i of sheet.items) for (const [x, y] of i.t === 'path' ? i.pts : i.t === 'text' ? [i.at] : []) { expect(x).toBeGreaterThanOrEqual(0); expect(x).toBeLessThanOrEqual(w); expect(y).toBeGreaterThanOrEqual(0); expect(y).toBeLessThanOrEqual(h); }
    }
  });
  it('folds every size to 210 or 190 mm with the title block in front', () => {
    for (const [size, w] of [['A3', 420], ['A2', 594], ['A1', 841], ['A0', 1189]] as const) {
      const marks = modelSheet(about({ set: { ...SHEET, size } }), 'x', null, 1, 1).items.flatMap((i) => (i.t === 'path' && i.w === 0.25 && i.pts[0]![1] === 0 && i.pts[1]![1] === 4 ? [i.pts[0]![0]] : []));
      expect(w - marks.at(-1)!).toBe(190);
      expect(marks[0]).toBeLessThanOrEqual(210);
      [0, ...marks].forEach((x, i) => expect((marks[i] ?? w) - x).toBeLessThanOrEqual(210));
    }
  });
  it('draws the floor plan in true scale and picks the largest one that fits', () => {
    const p = planOf(s, 1, 'de');
    const b = s.design.building!;
    for (const size of ['A4', 'A3', 'A1', 'A0'] as const) {
      const set = { ...SHEET, size };
      const k = scaleFor(p, set);
      const sheet = planSheet(about({ set }), p, 'EG', null, 1, 1);
      const walls = sheet.items.filter((i) => i.t === 'path' && i.fill === '#5f7078').flatMap((i) => (i.t === 'path' ? i.pts : []));
      const wide = Math.max(...walls.map((q) => q[0])) - Math.min(...walls.map((q) => q[0]));
      expect((wide * k) / 1000).toBeCloseTo(b.length + 2 * b.outerWall, 3);
      expect(sheet.items.some((i) => i.t === 'text' && i.text === `1:${k}`)).toBe(true);
    }
    expect(scaleFor(p, { ...SHEET, size: 'A0' })).toBeLessThan(scaleFor(p, { ...SHEET, size: 'A4' }));
  });
  it('keeps dimensions and section marks inside the place of the drawing', () => {
    const p = planOf(s, 1, 'de');
    const lines = ([0, 1] as const).map((dir) => ({ name: dir ? 'B' : 'A', dir, at: 4, from: p.min[dir] - 0.2, to: p.max[dir] + 0.2, see: 1 as const }));
    const size = sizeFor([{ plan: p, lines }], SHEET, 50)!;
    expect(planFits(p, { ...SHEET, size }, 50, lines)).toBe(true);
    const set = { ...SHEET, size };
    const d = places(set).drawing;
    const bare = planSheet(about({ set }), p, 'EG', 50, 1, 1, [], lines);
    const own = bare.items.slice(0, bare.items.length - modelSheet(about({ set }), 'EG', null, 1, 1).items.length);
    for (const i of own) for (const q of i.t === 'path' ? i.pts : i.t === 'text' ? [i.at] : i.t === 'circle' ? [i.c] : []) { expect(q[0]).toBeGreaterThanOrEqual(d.x); expect(q[0]).toBeLessThanOrEqual(d.x + d.w); expect(q[1]).toBeGreaterThanOrEqual(d.y); expect(q[1]).toBeLessThanOrEqual(d.y + d.h); }
    expect(sizeFor([{ plan: p, lines }], SHEET, 10)).toBeNull();
  });
  it('shows the entries of the title block and shortens what is too long', () => {
    const texts = (o: Partial<About>) => modelSheet(about(o), 'Blatt', null, 2, 7).items.flatMap((i) => (i.t === 'text' ? [i] : []));
    const t = texts({ title: { ...TITLE, number: 'H-1', client: 'Müller GmbH', status: 'Vorentwurf' }, brand: { ...BRANDING, company: 'W'.repeat(200), address: 'a\nb\nc\nd\ne' } });
    for (const x of ['Haus Süd', 'H-1', 'Müller GmbH', 'Vorentwurf', '2 / 7', 'A3', 'd']) expect(t.some((i) => i.text === x), x).toBe(true);
    expect(t.some((i) => i.text === 'e')).toBe(false);
    const long = t.find((i) => i.text.startsWith('WWW'))!;
    expect(long.text.endsWith('...')).toBe(true);
    expect(widthOf(long.text, long.size, true)).toBeLessThanOrEqual(BLOCK[0]);
  });
  it('puts logos into their place without changing their proportions', () => {
    expect(pictureSize(PNG)).toEqual([2, 1]);
    expect(pictureSize('data:image/svg+xml;base64,AAAA')).toBeNull();
    const i = modelSheet(about({ brand: { ...BRANDING, logo: PNG, logo2: 'nothing' } }), 'x', null, 1, 1).items.filter((x) => x.t === 'image');
    expect(i).toHaveLength(1);
    expect(i[0]!.t === 'image' && i[0]!.w / i[0]!.h).toBeCloseTo(2, 6);
  });
  it('replaces letters that the PDF does not know', () => { expect(plain('Größe ≤ 5 м² ✓ ł')).toBe('Größe <= 5 ?² ? ?'); });
  it('cuts lines at the edge of the place', () => {
    const l: P2[] = [[-5, 5], [5, 5], [5, 15], [8, 15], [8, 5]];
    expect(inside(l, 0, 0, 10, 10)).toEqual([[[0, 5], [5, 5], [5, 10]], [[8, 10], [8, 5]]]);
    expect(inside([[-5, -5], [-1, 20]], 0, 0, 10, 10)).toEqual([]);
  });
  it('escapes text for the preview and the printer', () => {
    const svg = sheetSvg(modelSheet(about({ project: '<b onload="x">&' }), 'x', null, 1, 1));
    expect(svg).toContain('&lt;b onload=&quot;x&quot;&gt;&amp;');
    const html = sheetsHtml([modelSheet(about(), 'a', null, 1, 2), { ...modelSheet(about(), 'b', null, 2, 2) }], 'T', 'de');
    expect(html.match(/@page/g)).toHaveLength(2);
    expect(html).toContain('size:420mm 297mm');
  });
});

describe('3D PDF', () => {
  it('groups the model by system and trade and leaves out what is switched off', () => {
    const all = partsOf(s, 'de', CONTENT);
    expect(all.some((p) => p.group === 'Wände' && p.opacity < 1)).toBe(true);
    expect(all.some((p) => p.group === 'Heizflächen und Verbraucher' && p.opacity === 1)).toBe(true);
    expect(partsOf(s, 'de', { ...CONTENT, shell: false }).some((p) => p.layer === 'WALL')).toBe(false);
    expect(partsOf(s, 'en', { ...CONTENT, clear: false }).find((p) => p.group === 'Walls')!.opacity).toBe(1);
  });
  it('has right-handed cameras that show the whole box', () => {
    const box: [Vec3, Vec3] = [[0, -9000, 0], [12000, 0, 8000]];
    for (const [from, up] of [[[0.5, -1, 0.7], [0, 0, 1]], [[0, 0, 1], [0, 1, 0]], [[1, 0, 0], [0, 0, 1]]] as [Vec3, Vec3][]) for (const wide of [0.6, 1.9]) {
      const v = viewOf('x', box, from, up, wide, 'solid');
      const m = matrixOf(v);
      const [l, u, z, e] = [m.slice(0, 3), m.slice(3, 6), m.slice(6, 9), m.slice(9)];
      const det = l[0]! * (u[1]! * z[2]! - u[2]! * z[1]!) - l[1]! * (u[0]! * z[2]! - u[2]! * z[0]!) + l[2]! * (u[0]! * z[1]! - u[1]! * z[0]!);
      expect(det).toBeCloseTo(1, 4);
      const t = Math.tan((v.angle * Math.PI) / 360);
      let most = 0;
      for (const x of [0, 12000]) for (const y of [-9000, 0]) for (const h of [0, 8000]) {
        const p = [x - e[0]!, y - e[1]!, h - e[2]!];
        const [a, b, deep] = [l, u, z].map((q) => q[0]! * p[0]! + q[1]! * p[1]! + q[2]! * p[2]!) as [number, number, number];
        expect(deep).toBeGreaterThan(0);
        most = Math.max(most, Math.abs(a / deep) / (t * Math.max(wide, 1)), Math.abs(b / deep) / (t * Math.max(1 / wide, 1)));
      }
      expect(most).toBeLessThan(1);
      expect(most).toBeGreaterThan(0.85);
    }
    // From the front, left on the picture is left in the house.
    expect(matrixOf(viewOf('x', box, [0, -1, 0], [0, 0, 1], 1, 'solid')).slice(0, 9)).toEqual([-1, 0, 0, 0, 0, 1, 0, 1, 0]);
  });
  it('carries the model with its views on the first sheet, and the plans behind it', async () => {
    const parts = partsOf(s, 'de', CONTENT);
    const file = u3d(parts);
    const views = viewsOf(parts, file.names, 1.9, 'edges', 'de');
    const names = file.names.filter((n): n is string => !!n);
    const a = about({ brand: { ...BRANDING, logo: PNG } });
    const pdf = await sheetsPdf([modelSheet(a, '3D', PNG, 1, 2), planSheet(a, planOf(s, 1, 'de'), 'EG', 50, 2, 2)], { title: 'T', author: 'A', lang: 'de', model: { data: file.data, names, views, hint: 'h' } });
    const doc = await PDFDocument.load(pdf);
    expect(doc.getPages().map((p) => [p.getWidth(), p.getHeight()].map((v) => Math.round((v / 72) * 25.4)))).toEqual([[420, 297], [420, 297]]);
    const note = doc.getPage(0).node.lookup(PDFName.of('Annots'), PDFArray).lookup(0, PDFDict);
    expect(note.get(PDFName.of('Subtype'))).toBe(PDFName.of('3D'));
    const model = note.lookup(PDFName.of('3DD')) as PDFRawStream;
    expect(Buffer.compare(decodePDFRawStream(model).decode(), file.data)).toBe(0);
    const list = model.dict.lookup(PDFName.of('VA'), PDFArray);
    expect(list.size()).toBe(views.length);
    const services = list.lookup(1, PDFDict);
    expect(services.lookup(PDFName.of('C2W'), PDFArray).asArray().every((n) => n instanceof PDFNumber)).toBe(true);
    expect(services.lookup(PDFName.of('NA'), PDFArray).size()).toBe(views[1]!.hidden!.length);
    expect(doc.getPage(1).node.lookupMaybe(PDFName.of('Annots'), PDFArray)?.size() ?? 0).toBe(0);
    const [low, high] = boxOf(parts);
    expect(high[0] - low[0]).toBeGreaterThan(10000);
  });
});
