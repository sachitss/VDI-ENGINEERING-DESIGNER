import {
  beginText, closePath, concatTransformationMatrix, drawObject, endText, fill, fillAndStroke, lineTo, moveTo, PDFArray, PDFDocument, PDFHexString, PDFName, PDFNumber, popGraphicsState,
  pushGraphicsState, setDashPattern, setFillingRgbColor, setFontAndSize, setGraphicsState, setLineCap, setLineJoin, setLineWidth, setStrokingRgbColor, setTextMatrix, setTextRenderingMode, showText,
  StandardFonts, stroke, appendBezierCurve, LineCapStyle, LineJoinStyle, TextRenderingMode, type PDFImage, type PDFOperator, type PDFRef,
} from 'pdf-lib';
import { APP_NAME, POWERED_BY } from '../brand';
import type { Vec3 } from '../core/geometry';
import { FONT, widthOf, type Sheet } from './sheet';

/** Points per millimetre. */
const PT = 72 / 25.4;

export type Look = 'solid' | 'edges' | 'glass' | 'wire' | 'drawing';
/** Render modes of PDF 1.7 behind the names in the window. */
const MODE: Record<Look, string> = { solid: 'Solid', edges: 'SolidOutline', glass: 'TransparentWireframe', wire: 'Wireframe', drawing: 'HiddenWireframe' };
/** Camera: where it stands, what it looks at. Coordinates of the model. */
export interface View3 { name: string; eye: Vec3; target: Vec3; up: Vec3; /** Opening angle across the shorter side of the picture, degrees. */ angle: number; look: Look; /** Parts that this view hides. */ hidden?: string[] }
export interface Model3 { data: Uint8Array; names: string[]; views: View3[]; hint: string }

const minus = (a: Vec3, b: Vec3): Vec3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const cross = (a: Vec3, b: Vec3): Vec3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const dot = (a: Vec3, b: Vec3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const unit = (a: Vec3): Vec3 => { const l = Math.hypot(...a) || 1; return [a[0] / l, a[1] / l, a[2] / l]; };

/** Camera of a PDF: x points to the left, y up, z along the line of sight. */
export function matrixOf(v: View3): number[] {
  const see = unit(minus(v.target, v.eye));
  const left = unit(cross(v.up, see));
  return [...left, ...cross(see, left), ...see, ...v.eye].map((x) => Math.round(x * 1e6) / 1e6 + 0);
}

/** Camera in a direction, far enough that the box fills the picture. `wide` = width to height of the picture. */
export function viewOf(name: string, box: [Vec3, Vec3], from: Vec3, up: Vec3, wide: number, look: Look, angle = 30): View3 {
  const [a, b] = box;
  const target: Vec3 = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2, (a[2] + b[2]) / 2];
  const see = unit([-from[0], -from[1], -from[2]]);
  const side = unit(cross(see, up));
  const top = cross(side, see);
  const t = Math.tan((angle * Math.PI) / 360) * 0.94;
  const [tx, ty] = wide >= 1 ? [t * wide, t] : [t, t / wide];
  let far = 1;
  for (const x of [a[0], b[0]]) for (const y of [a[1], b[1]]) for (const z of [a[2], b[2]]) {
    const p = minus([x, y, z], target);
    far = Math.max(far, Math.abs(dot(p, side)) / tx - dot(p, see), Math.abs(dot(p, top)) / ty - dot(p, see));
  }
  return { name, target, up, angle, look, eye: [target[0] - see[0] * far, target[1] - see[1] * far, target[2] - see[2] * far] };
}

const rgb = (hex: string): [number, number, number] => {
  const m = /^#([0-9a-f]{3}|[0-9a-f]{6})$/i.exec(hex);
  const h = !m ? '000000' : m[1]!.length === 3 ? [...m[1]!].map((c) => c + c).join('') : m[1]!;
  return [0, 2, 4].map((i) => parseInt(h.slice(i, i + 2), 16) / 255) as [number, number, number];
};

/** Writes sheets, and into the first place for a model the 3D model itself. */
export async function sheetsPdf(list: Sheet[], o: { title: string; author: string; lang: string; model?: Model3 }): Promise<Uint8Array> {
  const doc = await PDFDocument.create();
  doc.setTitle(o.title, { showInWindowTitleBar: true });
  if (o.author) doc.setAuthor(o.author);
  doc.setLanguage(o.lang);
  doc.setCreator(APP_NAME);
  doc.setProducer(`${APP_NAME}, ${POWERED_BY}`);
  const { context: c } = doc;
  const fonts = [await doc.embedFont(StandardFonts.Helvetica), await doc.embedFont(StandardFonts.HelveticaBold)];
  const pictures = new Map<string, PDFImage>();
  const pages: PDFRef[] = [];

  for (const s of list) {
    const page = doc.addPage([s.w * PT, s.h * PT]);
    pages.push(page.ref);
    const names = fonts.map((f, i) => { const n = PDFName.of(`F${i}`); page.node.setFontDictionary(n, f.ref); return n; });
    const clear = new Map<number, PDFName>();
    const see = (a: number) => { let n = clear.get(a); if (!n) { n = PDFName.of(`G${clear.size}`); page.node.setExtGState(n, c.obj({ Type: 'ExtGState', CA: a, ca: a })); clear.set(a, n); } return n; };
    // Millimetres from the upper left corner, as in the list.
    const ops: PDFOperator[] = [pushGraphicsState(), concatTransformationMatrix(PT, 0, 0, -PT, 0, s.h * PT), setLineJoin(LineJoinStyle.Round), setLineCap(LineCapStyle.Butt)];
    for (const x of s.items) {
      if (x.t === 'image') {
        let p = pictures.get(x.src);
        if (!p) { p = x.src.startsWith('data:image/png') ? await doc.embedPng(x.src) : await doc.embedJpg(x.src); pictures.set(x.src, p); }
        // Sheets with only one model picture name it by its number.
        const n = PDFName.of(`I${[...pictures.keys()].indexOf(x.src)}`);
        page.node.setXObject(n, p.ref);
        ops.push(pushGraphicsState(), concatTransformationMatrix(x.w, 0, 0, -x.h, x.at[0], x.at[1] + x.h), drawObject(n), popGraphicsState());
        continue;
      }
      const alpha = 'alpha' in x && x.alpha !== undefined && x.alpha < 1 ? x.alpha : null;
      if (x.t === 'text') {
        const i = x.bold ? 1 : 0;
        const turn = ((x.turn ?? 0) * Math.PI) / 180;
        const [cos, sin] = [Math.cos(turn), Math.sin(turn)];
        const back = x.align ? widthOf(x.text, x.size, x.bold) * (x.align === 'c' ? 0.5 : 1) : 0;
        const text = fonts[i]!.encodeText(x.text);
        ops.push(pushGraphicsState(), ...(alpha === null ? [] : [setGraphicsState(see(alpha))]));
        // Letters stand upright again in the mirrored axes.
        const write = () => ops.push(beginText(), setFontAndSize(names[i]!, x.size * FONT), setTextMatrix(cos, -sin, -sin, -cos, x.at[0] - back * cos, x.at[1] + back * sin), showText(text), endText());
        if (x.halo) { ops.push(setTextRenderingMode(TextRenderingMode.Outline), setStrokingRgbColor(1, 1, 1), setLineWidth(x.size * 0.3)); write(); ops.push(setTextRenderingMode(TextRenderingMode.Fill)); }
        ops.push(setFillingRgbColor(...rgb(x.colour ?? '#1b2529')));
        write();
        ops.push(popGraphicsState());
        continue;
      }
      if (!x.fill && !x.stroke) continue;
      ops.push(pushGraphicsState(), ...(alpha === null ? [] : [setGraphicsState(see(alpha))]));
      if (x.fill) ops.push(setFillingRgbColor(...rgb(x.fill)));
      if (x.stroke) ops.push(setStrokingRgbColor(...rgb(x.stroke)), setLineWidth(x.w ?? 0.25));
      if (x.t === 'circle') {
        const [[a, b], r, k] = [x.c, x.r, x.r * 0.5523];
        ops.push(moveTo(a + r, b), appendBezierCurve(a + r, b + k, a + k, b + r, a, b + r), appendBezierCurve(a - k, b + r, a - r, b + k, a - r, b), appendBezierCurve(a - r, b - k, a - k, b - r, a, b - r), appendBezierCurve(a + k, b - r, a + r, b - k, a + r, b), closePath());
      } else {
        if (x.dash) ops.push(setDashPattern(x.dash, 0));
        x.pts.forEach((p, i) => ops.push(i ? lineTo(p[0], p[1]) : moveTo(p[0], p[1])));
        if (x.close) ops.push(closePath());
      }
      ops.push(x.fill && x.stroke ? fillAndStroke() : x.fill ? fill() : stroke(), popGraphicsState());
    }
    ops.push(popGraphicsState());
    for (let i = 0; i < ops.length; i += 5000) page.pushOperators(...ops.slice(i, i + 5000));

    if (s.model && o.model) {
      const m = o.model;
      const at = s.model;
      const place = [at.x, s.h - at.y - at.h, at.x + at.w, s.h - at.y].map((v) => v * PT);
      const views = m.views.map((v) => {
        const hide = new Set(v.hidden ?? []);
        return c.register(c.obj({
          Type: '3DView', XN: PDFHexString.fromText(v.name), IN: PDFHexString.fromText(v.name), MS: 'M', C2W: matrixOf(v), CO: Math.hypot(...minus(v.target, v.eye)),
          P: { Subtype: 'P', FOV: v.angle, PS: 'Min' }, BG: { Type: '3DBG', Subtype: 'SC', CS: 'DeviceRGB', C: [1, 1, 1] },
          RM: { Type: '3DRenderMode', Subtype: MODE[v.look] }, LS: { Type: '3DLightingScheme', Subtype: 'CAD' },
          // Every view says which parts it shows, otherwise the choice of the last one stays.
          NR: true, NA: m.names.filter((n) => hide.has(n)).map((n) => ({ Type: '3DNode', N: PDFHexString.fromText(n), V: false })),
        }));
      });
      const stream = c.register(c.flateStream(m.data, { Type: '3D', Subtype: 'U3D', VA: views, DV: 0 }));
      // Shown until the model is started, and by programs that know no 3D: the picture that already lies on the sheet.
      const image = s.items.find((x) => x.t === 'image' && x.at[0] === at.x && x.at[1] === at.y);
      const p = image?.t === 'image' ? pictures.get(image.src) : undefined;
      const [w, h] = [at.w * PT, at.h * PT];
      const look = c.register(c.flateStream(p ? `q ${w} 0 0 ${h} 0 0 cm /P Do Q` : '', { Type: 'XObject', Subtype: 'Form', BBox: [0, 0, w, h], Resources: p ? { XObject: { P: p.ref } } : {} }));
      const annot = c.register(c.obj({
        Type: 'Annot', Subtype: '3D', Rect: place, P: page.ref, F: 4, NM: PDFHexString.fromText('Model'), Contents: PDFHexString.fromText(m.hint), Border: [0, 0, 0],
        '3DD': stream, '3DV': views[0]!, '3DI': true, '3DA': { A: 'XA', DIS: 'U', TB: true, NP: false }, AP: { N: look },
      }));
      const annots = page.node.lookupMaybe(PDFName.of('Annots'), PDFArray);
      if (annots) annots.push(annot); else page.node.set(PDFName.of('Annots'), c.obj([annot]));
    }
  }
  // One bookmark per sheet.
  if (list.length > 1) {
    const [root, ...items] = Array.from({ length: list.length + 1 }, () => c.nextRef());
    list.forEach((s, i) => c.assign(items[i]!, c.obj({ Title: PDFHexString.fromText(s.name), Parent: root!, Dest: [pages[i]!, 'Fit'], ...(i && { Prev: items[i - 1]! }), ...(i < list.length - 1 && { Next: items[i + 1]! }) })));
    c.assign(root!, c.obj({ Type: 'Outlines', First: items[0]!, Last: items.at(-1)!, Count: PDFNumber.of(list.length) }));
    doc.catalog.set(PDFName.of('Outlines'), root!);
  }
  return doc.save({ useObjectStreams: false });
}
