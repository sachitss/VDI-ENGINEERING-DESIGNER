import * as W from 'web-ifc';
import type { Drawing } from '../../core/model';
import { chain, finish, type RawLayer } from './tidy';

/** Every storey of an IFC file as a plan: walls cut one metre above the floor, stairs and furniture seen from above. */
const CUT = 1;
const EPS = 0.0005;
const COLOURS: [test: RegExp, layer: string, colour: string][] = [
  [/^IFCWALL|^IFCCURTAINWALL|^IFCPLATE|^IFCMEMBER/, 'IfcWall', '#404040'], [/^IFCCOLUMN|^IFCBEAM/, 'IfcColumn', '#7a3b00'], [/^IFCDOOR/, 'IfcDoor', '#a05a00'], [/^IFCWINDOW/, 'IfcWindow', '#0072b2'],
  [/^IFCSTAIR|^IFCRAMP|^IFCRAILING/, 'IfcStair', '#6a3d9a'], [/^IFCFURN|^IFCSYSTEMFURN/, 'IfcFurniture', '#8a8a8a'], [/^IFCSANITARY|^IFCFLOWTERMINAL/, 'IfcFlowTerminal', '#009e73'], [/^IFCSLAB|^IFCROOF|^IFCCOVERING|^IFCFOOTING/, 'IfcSlab', '#b0b0b0'],
];
/** Drawn from above; everything else is cut. */
const SEEN = new Set(['IfcStair', 'IfcFurniture', 'IfcFlowTerminal']);
type Tri = Float64Array;
type Seg = [number, number, number, number];

const valueOf = (v: unknown): unknown => (v && typeof v === 'object' && 'value' in v ? (v as { value: unknown }).value : v);
const textOf = (v: unknown): string => { const x = valueOf(v); return typeof x === 'string' ? x.trim() : ''; };
const idOf = (v: unknown): number | null => { const x = v as { type?: number; value?: number } | null; return x && x.type === W.REF && typeof x.value === 'number' ? x.value : null; };

/** Lines where triangles pass through a level. */
export function section(t: Tri, z: number): Seg[] {
  const out: Seg[] = [];
  for (let i = 0; i < t.length; i += 9) {
    const p: number[] = [];
    for (let k = 0; k < 3; k++) {
      const [a, b] = [i + 3 * k, i + 3 * ((k + 1) % 3)];
      const [za, zb] = [t[a + 2]! - z, t[b + 2]! - z];
      if ((za < 0) !== (zb < 0)) { const f = za / (za - zb); p.push(t[a]! + f * (t[b]! - t[a]!), t[a + 1]! + f * (t[b + 1]! - t[a + 1]!)); }
    }
    if (p.length === 4 && Math.hypot(p[0]! - p[2]!, p[1]! - p[3]!) > EPS) out.push(p as Seg);
  }
  return out;
}
/** Edges seen from above: where the surface ends or bends. */
export function edges(t: Tri, from: number, to: number): Seg[] {
  const key = (i: number) => `${Math.round(t[i]! * 1000)},${Math.round(t[i + 1]! * 1000)},${Math.round(t[i + 2]! * 1000)}`;
  const found = new Map<string, { a: number; b: number; n: number[][] }>();
  for (let i = 0; i < t.length; i += 9) {
    if (Math.min(t[i + 2]!, t[i + 5]!, t[i + 8]!) > to || Math.max(t[i + 2]!, t[i + 5]!, t[i + 8]!) < from) continue;
    const u = [0, 1, 2].map((k) => t[i + 3 + k]! - t[i + k]!), v = [0, 1, 2].map((k) => t[i + 6 + k]! - t[i + k]!);
    const n = [u[1]! * v[2]! - u[2]! * v[1]!, u[2]! * v[0]! - u[0]! * v[2]!, u[0]! * v[1]! - u[1]! * v[0]!];
    const l = Math.hypot(...n);
    if (l < 1e-9) continue;
    for (let k = 0; k < 3; k++) {
      const [a, b] = [i + 3 * k, i + 3 * ((k + 1) % 3)];
      const [p, q] = [key(a), key(b)];
      const id = p < q ? `${p}|${q}` : `${q}|${p}`;
      const e = found.get(id);
      if (e) e.n.push(n.map((x) => x / l)); else found.set(id, { a, b, n: [n.map((x) => x / l)] });
    }
  }
  const out: Seg[] = [];
  const seen = new Set<string>();
  for (const e of found.values()) {
    const [m, n] = [e.n[0]!, e.n[1]];
    if (n && m[0]! * n[0]! + m[1]! * n[1]! + m[2]! * n[2]! > 0.94) continue;
    // Seen only if one of its faces looks up.
    if (!e.n.some((x) => x[2]! > 0.1)) continue;
    const s: Seg = [t[e.a]!, t[e.a + 1]!, t[e.b]!, t[e.b + 1]!];
    if (Math.hypot(s[0] - s[2], s[1] - s[3]) < 0.005) continue;
    const r = s.map((x) => Math.round(x * 1000));
    const id = [`${r[0]},${r[1]}`, `${r[2]},${r[3]}`].sort().join('|');
    if (!seen.has(id)) { seen.add(id); out.push(s); }
  }
  return out;
}

export async function readIfc(data: ArrayBuffer, file: string, wasm?: string): Promise<Drawing[]> {
  const api = new W.IfcAPI();
  await api.Init(wasm ? () => wasm : undefined, true);
  api.SetLogLevel(W.LogLevel.LOG_LEVEL_OFF);
  const model = api.OpenModel(new Uint8Array(data), { COORDINATE_TO_ORIGIN: false, CIRCLE_SEGMENTS: 24 });
  if (model < 0) throw new Error('ifc');
  try {
    const ids = (type: number) => { const v = api.GetLineIDsWithType(model, type, true); return Array.from({ length: v.size() }, (_, i) => v.get(i)); };
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const line = (id: number | null): any => { if (id === null) return null; try { return api.GetLine(model, id); } catch { return null; } };

    // Lengths of attributes are in the unit of the file; the shapes come in metres.
    let metre = 1;
    for (const id of ids(W.IFCUNITASSIGNMENT)) for (const u of (line(id)?.Units ?? []) as unknown[]) {
      const x = line(idOf(u));
      if (textOf(x?.UnitType) !== 'LENGTHUNIT') continue;
      const prefix = ({ MILLI: 0.001, CENTI: 0.01, DECI: 0.1, KILO: 1000 } as Record<string, number>)[textOf(x.Prefix)] ?? 1;
      if (x.ConversionFactor) { const f = line(idOf(x.ConversionFactor)); metre = Number(valueOf(f?.ValueComponent)) || (/foot|feet/i.test(textOf(x.Name)) ? 0.3048 : 0.0254); const base = line(idOf(f?.UnitComponent)); if (textOf(base?.Prefix) === 'MILLI') metre *= 0.001; } else metre = prefix;
    }
    /** Height of a placement above zero, m. Storeys stand upright, so the heights simply add up. */
    const height = (placement: unknown, depth = 0): number | null => {
      const p = line(idOf(placement));
      if (!p || depth > 40) return depth ? 0 : null;
      const at = line(idOf(line(idOf(p.RelativePlacement))?.Location));
      const z = Number(valueOf(at?.Coordinates?.[2])) || 0;
      return z * metre + (p.PlacementRelTo ? height(p.PlacementRelTo, depth + 1) ?? 0 : 0);
    };
    const storeys = ids(W.IFCBUILDINGSTOREY).map((id) => { const s = line(id); return { name: textOf(s?.LongName) && !textOf(s?.Name) ? textOf(s.LongName) : textOf(s?.Name) || textOf(s?.LongName), z: height(s?.ObjectPlacement) ?? (Number(valueOf(s?.Elevation)) || 0) * metre }; }).sort((a, b) => a.z - b.z);
    const notes: Drawing['notes'] = [];

    const parts: { layer: string; colour: string; tri: Tri; lo: number; hi: number }[] = [];
    let lost = 0;
    const each = (mesh: W.FlatMesh, put: (tri: Tri, lo: number, hi: number) => void) => {
      const list: number[] = [];
      let [lo, hi] = [Infinity, -Infinity];
      for (let g = 0; g < mesh.geometries.size(); g++) {
        const p = mesh.geometries.get(g);
        const geo = api.GetGeometry(model, p.geometryExpressID);
        const v = api.GetVertexArray(geo.GetVertexData(), geo.GetVertexDataSize());
        const ix = api.GetIndexArray(geo.GetIndexData(), geo.GetIndexDataSize());
        const m = p.flatTransformation as number[];
        for (const i of ix) {
          const [x, y, z] = [v[6 * i]!, v[6 * i + 1]!, v[6 * i + 2]!];
          // The library turns the model so that y points up.
          const [px, py, pz] = [m[0]! * x + m[4]! * y + m[8]! * z + m[12]!, m[1]! * x + m[5]! * y + m[9]! * z + m[13]!, m[2]! * x + m[6]! * y + m[10]! * z + m[14]!];
          list.push(px, -pz, py);
          if (py < lo) lo = py;
          if (py > hi) hi = py;
        }
        geo.delete();
      }
      if (list.length) put(Float64Array.from(list), lo, hi); else lost++;
    };
    api.StreamAllMeshes(model, (mesh) => {
      const type = api.GetNameFromTypeCode(api.GetLineType(model, mesh.expressID) as number).toUpperCase();
      const kind = COLOURS.find(([r]) => r.test(type));
      if (/^IFC(SPACE|OPENING|SITE|ANNOTATION|GRID)/.test(type)) return;
      each(mesh, (tri, lo, hi) => parts.push({ layer: kind?.[1] ?? 'IfcOther', colour: kind?.[2] ?? '#9a9a9a', tri, lo, hi }));
    });
    const rooms: { name: string; tri: Tri; lo: number; hi: number }[] = [];
    api.StreamAllMeshesWithTypes(model, [W.IFCSPACE], (mesh) => {
      const s = line(mesh.expressID);
      const [no, long] = [textOf(s?.Name), textOf(s?.LongName)];
      each(mesh, (tri, lo, hi) => rooms.push({ name: long || no || '?', tri, lo, hi }));
    });
    if (lost) notes.push(['failed', lost]);
    // Without storeys the whole file is one plan at the lowest level.
    const levels = storeys.length ? storeys : [{ name: file.replace(/\.[^.]+$/, ''), z: parts.reduce((a, p) => Math.min(a, p.lo), Infinity) }];
    if (!storeys.length) notes.push(['noStorey', 1]);

    // All storeys share one zero point, so they stay above each other.
    const zero: [number, number] = [Infinity, Infinity];
    for (const p of parts) for (let i = 0; i < p.tri.length; i += 3) { if (p.tri[i]! < zero[0]) zero[0] = p.tri[i]!; if (p.tri[i + 1]! < zero[1]) zero[1] = p.tri[i + 1]!; }
    const origin: [number, number] = Number.isFinite(zero[0]) ? [Math.floor(zero[0]), Math.floor(zero[1])] : [0, 0];
    const out: Drawing[] = [];
    levels.forEach((s, i) => {
      const next = levels[i + 1]?.z ?? null;
      // Two storeys can share a level, for example for groups of parts.
      const above = levels.slice(i + 1).find((x) => x.z > s.z + 1)?.z ?? null;
      const z = s.z + Math.min(CUT, above === null ? CUT : (above - s.z) / 2);
      const layers = new Map<string, RawLayer>();
      for (const p of parts) {
        const seen = SEEN.has(p.layer);
        // The floor itself is left out, only its outline would show.
        if (seen ? p.lo > z + 0.5 || p.hi < s.z + 0.02 || p.lo < s.z - 0.6 : p.lo >= z || p.hi <= z) continue;
        const l = layers.get(p.layer) ?? { name: p.layer, colour: p.colour, lines: [] };
        l.lines.push(...chain(seen ? edges(p.tri, s.z - 0.05, z + 1.5) : section(p.tri, z), EPS));
        layers.set(p.layer, l);
      }
      const spaces = rooms.filter((r) => r.lo < z && r.hi > z && r.lo > s.z - 1).flatMap((r) => {
        const loops = chain(section(r.tri, Math.min(z, (r.lo + r.hi) / 2)), EPS).sort((a, b) => b.length - a.length);
        const area = (q: number[]) => { let a = 0; for (let k = 0; k < q.length - 2; k += 2) a += q[k]! * q[k + 3]! - q[k + 2]! * q[k + 1]!; return Math.abs(a / 2); };
        const big = loops.sort((a, b) => area(b) - area(a))[0];
        return big && area(big) > 0.3 ? [{ name: r.name, pts: big.slice(0, -2), area: area(big) }] : [];
      });
      if (spaces.length) layers.set('IfcSpace', { name: 'IfcSpace', colour: '#cc79a7', lines: spaces.map((q) => [...q.pts, q.pts[0]!, q.pts[1]!]), texts: spaces.map((q) => { const xs = q.pts.filter((_, k) => !(k % 2)), ys = q.pts.filter((_, k) => k % 2); return { x: Math.min(...xs) + 0.15, y: (Math.min(...ys) + Math.max(...ys)) / 2, h: 0.18, turn: 0, text: q.name }; }) });
      const d = finish({ file, name: s.name || `${i + 1}`, kind: 'ifc', layers: [...layers.values()], said: 1, notes, origin, spaces, level: { z: Math.round(s.z * 1000) / 1000, height: above === null || next === null ? null : Math.round((above - s.z) * 1000) / 1000 } });
      if (d) out.push(d);
    });
    return out;
  } finally { api.CloseModel(model); api.Dispose?.(); }
}
