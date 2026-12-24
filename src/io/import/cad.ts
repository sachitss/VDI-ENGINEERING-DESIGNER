import {
  Arc, AttributeDefinition, AttributeEntity, BlockTypeFlags, Circle, Dimension, DwgReader, DxfReader, DxfStreamReaderBase, Ellipse, Face3D, Hatch, HatchBoundaryPathArc, HatchBoundaryPathEllipse, HatchBoundaryPathLine, HatchBoundaryPathPolyline, HatchBoundaryPathSpline,
  Insert, LayerFlags, Leader, Line, LwPolyline, Mesh, MLine, MText, Point, Polyline, PolyfaceMesh, ProxyCircle, ProxyPolyline, Ray, Solid, Spline, TextEntity, UnitsType, Viewport, XLine, type BlockRecord, type CadDocument, type Entity,
} from '@node-projects/acad-ts';
import type { Drawing } from '../../core/model';
import { finish, LIMIT, type RawLayer } from './tidy';

/** Lines and letters of the model space of a DWG or DXF file. Blocks are resolved, every curve becomes short straight pieces. */
type M = [number, number, number, number, number, number];
type P3 = { x: number; y: number; z?: number };
const ONE: M = [1, 0, 0, 1, 0, 0];
const mul = (m: M, n: M): M => [m[0] * n[0] + m[2] * n[1], m[1] * n[0] + m[3] * n[1], m[0] * n[2] + m[2] * n[3], m[1] * n[2] + m[3] * n[3], m[0] * n[4] + m[2] * n[5] + m[4], m[1] * n[4] + m[3] * n[5] + m[5]];
/** Flat objects seen from below are stored mirrored. */
const facing = (n?: P3 | null): M => (n && (n.z ?? 1) < -0.5 ? [-1, 0, 0, 1, 0, 0] : ONE);
const METRES: Partial<Record<UnitsType, number>> = { [UnitsType.Inches]: 0.0254, [UnitsType.Feet]: 0.3048, [UnitsType.Millimeters]: 0.001, [UnitsType.Centimeters]: 0.01, [UnitsType.Meters]: 1, [UnitsType.Decimeters]: 0.1, [UnitsType.Kilometers]: 1000, [UnitsType.Yards]: 0.9144, [UnitsType.USSurveyFeet]: 0.3048006 };
const DEEP = 24;
const TEXTS = 20_000;

/** Points on an arc, one at least every 10 degrees. */
function arc(cx: number, cy: number, r: number, from: number, sweep: number): number[] {
  const n = Math.max(1, Math.ceil(Math.abs(sweep) / (Math.PI / 18)));
  const out: number[] = [];
  for (let i = 0; i <= n; i++) { const a = from + (sweep * i) / n; out.push(cx + r * Math.cos(a), cy + r * Math.sin(a)); }
  return out;
}
const TURN = 2 * Math.PI;
const around = (a: number) => { const s = ((a % TURN) + TURN) % TURN; return s < 1e-9 ? TURN : s; };
/** Corner points with bulges: the bulge is the tangent of a quarter of the angle. */
function bulged(v: { x: number; y: number; b: number }[], closed: boolean): number[] {
  const out: number[] = [];
  v.forEach((p, i) => {
    out.push(p.x, p.y);
    const q = v[i + 1] ?? (closed ? v[0] : undefined);
    if (!q) return;
    if (Math.abs(p.b) > 1e-6) {
      const sweep = 4 * Math.atan(p.b);
      const len = Math.hypot(q.x - p.x, q.y - p.y);
      if (len > 0) {
        const r = len / 2 / Math.sin(sweep / 2);
        const [mx, my] = [(p.x + q.x) / 2, (p.y + q.y) / 2];
        const h = r * Math.cos(sweep / 2);
        const [cx, cy] = [mx - ((q.y - p.y) / len) * h, my + ((q.x - p.x) / len) * h];
        out.push(...arc(cx, cy, Math.abs(r), Math.atan2(p.y - cy, p.x - cx), sweep).slice(2, -2));
      }
    }
    if (i === v.length - 1) out.push(q.x, q.y);
  });
  return out;
}
const flat = (p: readonly P3[]) => p.flatMap((q) => [q.x, q.y]);
/** The library keeps angles in radians for some curves and closed ones without their last point. */
const loop = (q: number[]) => (q.length >= 4 ? [...q, q[0]!, q[1]!] : q);

// The library loses the sign of short numbers (3.10.0), and with it the switched-off layers of DXF files.
Object.defineProperty(DxfStreamReaderBase.prototype, 'valueAsShort', { configurable: true, get(this: { value: unknown }) { return (Number(this.value) << 16) >> 16; } });

export function linesOf(doc: CadDocument, file: string, kind: 'dwg' | 'dxf'): Drawing | null {
  const layers = new Map<string, RawLayer>();
  const off = new Set<string>();
  const missing = new Map<'xref' | 'proxy' | 'solid', { n: number; names: Set<string> }>();
  const miss = (k: 'xref' | 'proxy' | 'solid', name?: string) => { const m = missing.get(k) ?? { n: 0, names: new Set<string>() }; m.n++; if (name) m.names.add(name); missing.set(k, m); };
  let count = 0;
  let letters = 0;
  const layerOf = (e: Entity, parent: string): string => { const n = e.layer?.name ?? '0'; if (!layers.has(n)) take(e); return parent && (n === '0' || off.has(parent)) ? parent : n; };
  // An object on layer 0 inside a block follows the block, and everything in a block on a switched-off layer is hidden with it.
  const take = (e: Entity) => {
    const l = e.layer;
    const name = l?.name ?? '0';
    const c = l?.color;
    const dark = !!l && (!l.isOn || (l.layerFlags & LayerFlags.Frozen) !== 0 || /defpoints$/i.test(name));
    if (dark) off.add(name);
    layers.set(name, { name, colour: c ? `#${[c.r, c.g, c.b].map((v) => Math.max(0, Math.min(255, v)).toString(16).padStart(2, '0')).join('')}` : '#000000', ...(dark && { off: true }), lines: [], texts: [] });
  };
  const walk = (list: Iterable<Entity>, m: M, parent: string, depth: number) => {
    for (const e of list) {
      if (!e || e.isInvisible || count > LIMIT * 1.2) continue;
      const layer = layerOf(e, parent);
      const put = (q: number[], n: M = m) => {
        if (q.length < 4) return;
        const out = new Array<number>(q.length);
        for (let i = 0; i < q.length; i += 2) { out[i] = n[0] * q[i]! + n[2] * q[i + 1]! + n[4]; out[i + 1] = n[1] * q[i]! + n[3] * q[i + 1]! + n[5]; }
        count += q.length / 2;
        layers.get(layer)!.lines.push(out);
      };
      const text = (at: P3, h: number, turn: number, s: string, n: M) => {
        if (!s.trim() || letters++ > TEXTS) return;
        const [x, y] = [n[0] * at.x + n[2] * at.y + n[4], n[1] * at.x + n[3] * at.y + n[5]];
        const [ux, uy] = [n[0] * Math.cos(turn) + n[2] * Math.sin(turn), n[1] * Math.cos(turn) + n[3] * Math.sin(turn)];
        layers.get(layer)!.texts!.push({ x, y, h: h * Math.sqrt(Math.abs(n[0] * n[3] - n[1] * n[2])), turn: (Math.atan2(uy, ux) * 180) / Math.PI, text: s.slice(0, 200) });
      };
      if (e instanceof Insert) {
        const b: BlockRecord | null = e.block;
        if (!b || depth > DEEP) continue;
        if (b.blockFlags & (BlockTypeFlags.XRef | BlockTypeFlags.XRefOverlay) && ![...b.entities].length) { miss('xref', b.blockEntity.xRefPath?.replace(/^.*[\\/]/, '') || b.name); continue; }
        const base = b.blockEntity?.basePoint ?? { x: 0, y: 0 };
        const [c, s] = [Math.cos(e.rotation), Math.sin(e.rotation)];
        const [cols, rows] = [Math.min(500, Math.max(1, e.columnCount || 1)), Math.min(500, Math.max(1, e.rowCount || 1))];
        for (let i = 0; i < cols; i++) for (let j = 0; j < rows; j++) {
          const [dx, dy] = [i * e.columnSpacing, j * e.rowSpacing];
          const place: M = [c * e.xScale, s * e.xScale, -s * e.yScale, c * e.yScale, e.insertPoint.x + c * dx - s * dy, e.insertPoint.y + s * dx + c * dy];
          walk(b.entities, mul(mul(mul(m, facing(e.normal)), place), [1, 0, 0, 1, -base.x, -base.y]), layer, depth + 1);
        }
        walk(e.attributes as Iterable<Entity>, m, layer, depth + 1);
      } else if (e instanceof AttributeDefinition || e instanceof Viewport || e instanceof Point || e instanceof Ray || e instanceof XLine) continue;
      else if (e instanceof Line) put([e.startPoint.x, e.startPoint.y, e.endPoint.x, e.endPoint.y]);
      else if (e instanceof LwPolyline) { const v = e.vertices.map((p) => ({ x: p.location.x, y: p.location.y, b: p.bulge })); put(bulged(v, e.isClosed), mul(m, facing(e.normal))); }
      else if (e instanceof PolyfaceMesh || e instanceof Mesh) miss('solid');
      else if (e instanceof Polyline) { const v = [...e.vertices].map((p) => { const q = p as unknown as { location: P3; bulge: number }; return { x: q.location.x, y: q.location.y, b: q.bulge || 0 }; }); put(bulged(v, e.isClosed), mul(m, facing(e.normal))); }
      else if (e instanceof Arc) put(arc(e.center.x, e.center.y, e.radius, e.startAngle, around(e.endAngle - e.startAngle)), mul(m, facing(e.normal)));
      else if (e instanceof Circle) put(arc(e.center.x, e.center.y, e.radius, 0, TURN), mul(m, facing(e.normal)));
      else if (e instanceof Ellipse) {
        // Ellipses are stored in world coordinates; only their direction of turn follows the normal.
        const [ax, ay] = [e.majorAxisEndPoint.x, e.majorAxisEndPoint.y];
        const k = e.radiusRatio * ((e.normal?.z ?? 1) < 0 ? -1 : 1);
        const n = Math.max(4, Math.ceil(around(e.endParameter - e.startParameter) / (Math.PI / 18)));
        const q: number[] = [];
        for (let i = 0; i <= n; i++) { const a = e.startParameter + (around(e.endParameter - e.startParameter) * i) / n; q.push(e.center.x + ax * Math.cos(a) - ay * k * Math.sin(a), e.center.y + ay * Math.cos(a) + ax * k * Math.sin(a)); }
        put(q);
      } else if (e instanceof Spline) { const r = e.tryPolygonalVertexes(Math.min(200, 8 * Math.max(e.controlPoints.length, e.fitPoints.length, 2))); put(flat(r.success && r.points.length > 1 ? r.points : e.fitPoints.length > 1 ? e.fitPoints : e.controlPoints)); }
      else if (e instanceof MText) text({ x: e.insertPoint.x, y: e.insertPoint.y - ([1, 2, 3].includes(e.attachmentPoint) ? e.height : 0) }, e.height, e.rotation, e.getPlainTextLines().map((s) => s.trim()).filter(Boolean).join(' '), m);
      else if (e instanceof AttributeEntity || e instanceof TextEntity) text(e.insertPoint, e.height, e.rotation, e.value, mul(m, facing(e.normal)));
      else if (e instanceof Hatch) {
        const n = mul(m, facing(e.normal));
        for (const p of e.paths) for (const x of p.edges) {
          if (x instanceof HatchBoundaryPathLine) put([x.start.x, x.start.y, x.end.x, x.end.y], n);
          // The third value of a corner is its bulge.
          else if (x instanceof HatchBoundaryPathPolyline) put(bulged(x.vertices.map((v) => ({ x: v.x, y: v.y, b: v.z })), true), n);
          else if (x instanceof HatchBoundaryPathArc) { const d = x.counterClockWise ? 1 : -1; put(arc(x.center.x, x.center.y, x.radius, d * x.startAngle, d * around(x.endAngle - x.startAngle)), n); }
          else if (x instanceof HatchBoundaryPathEllipse || x instanceof HatchBoundaryPathSpline) put(flat(x.polygonalVertexes(36)), n);
        }
      } else if (e instanceof Dimension) { if (e.block) walk(e.block.entities, m, layer, depth + 1); }
      else if (e instanceof Leader) put(flat(e.vertices));
      else if (e instanceof MLine) {
        const lines = e.style?.elements.length ?? 0;
        for (let k = 0; k < lines; k++) {
          const q = e.vertices.map((v) => { const o = v.segments[k]?.parameters[0] ?? 0; return { x: v.position.x + v.miter.x * o, y: v.position.y + v.miter.y * o }; });
          const f = flat(q);
          put(e.flags & 2 ? loop(f) : f);
        }
      } else if (e instanceof Solid) put(loop(flat([e.firstCorner, e.secondCorner, e.fourthCorner, e.thirdCorner])), mul(m, facing(e.normal)));
      else if (e instanceof Face3D) put(loop(flat([e.firstCorner, e.secondCorner, e.thirdCorner, e.fourthCorner])));
      else if (e.hasProxyGeometries) for (const g of e.proxyGeometries) {
        if (g instanceof ProxyPolyline) put(flat(g.points as P3[]));
        else if (g instanceof ProxyCircle) put(arc(g.center.x, g.center.y, g.radius, 0, TURN));
      }
      else if (/SOLID|BODY|SURFACE|REGION/i.test(e.objectName)) miss('solid');
      else if (!/OLE|IMAGE|WIPEOUT|UNDERLAY|TOLERANCE|SHAPE|MULTILEADER|VIEWPORT|TABLE/i.test(e.objectName)) miss('proxy', e.objectName);
    }
  };
  walk(doc.modelSpace?.entities ?? [], ONE, '', 0);
  const said = METRES[(doc.header?.insUnits ?? 0) as UnitsType] ?? null;
  return finish({ file, name: file.replace(/\.[^.]+$/, ''), kind, layers: [...layers.values()], said, notes: [...missing].map(([k, v]): Drawing['notes'][number] => (v.names.size ? [k, v.n, [...v.names].slice(0, 8)] : [k, v.n])) });
}

export function readCad(data: ArrayBuffer, file: string): Drawing[] {
  const head = String.fromCharCode(...new Uint8Array(data, 0, Math.min(6, data.byteLength)));
  const dwg = /^AC10\d\d/.test(head) || /^AC[12]\./.test(head);
  const doc = dwg ? DwgReader.readFromStream(data) : DxfReader.readFromStream(new Uint8Array(data));
  const d = linesOf(doc, file, dwg ? 'dwg' : 'dxf');
  return d ? [d] : [];
}
