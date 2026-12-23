import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { LDrawConditionalLineMaterial } from 'three/addons/materials/LDrawConditionalLineMaterial.js';
import type { Vis } from './context';
import type { FreeProduct, ProductShape, ProductSnapshot, ShapeLevel, Solid } from '../core/model';

export type Detail = 'envelope' | 'coarse' | 'fine';

/** The level that is drawn for a wish; the other one stands in if the manufacturer supplies only one. */
export function pickLevel(shape: ProductShape | undefined, wish: Detail): { level: ShapeLevel; used: 'coarse' | 'fine' } | null {
  if (!shape || wish === 'envelope') return null;
  const other = wish === 'coarse' ? 'fine' : 'coarse';
  for (const used of [wish, other] as const) { const level = shape[used]; if (level?.solids.length) return { level, used }; }
  return null;
}

/** Local plane (y, z) with the extrusion along x, as VDI 3805 defines prismatic blocks. */
const ALONG_X = new THREE.Matrix4().makeBasis(new THREE.Vector3(0, 1, 0), new THREE.Vector3(0, 0, 1), new THREE.Vector3(1, 0, 0));
const loop = (p: number[]) => { const l: THREE.Vector2[] = []; for (let i = 0; i + 1 < p.length; i += 2) l.push(new THREE.Vector2(p[i], p[i + 1])); return l; };

function prism(outer: number[], holes: number[][], depth: number): THREE.BufferGeometry {
  const s = new THREE.Shape(loop(outer));
  for (const h of holes) s.holes.push(new THREE.Path(loop(h)));
  return new THREE.ExtrudeGeometry(s, { depth, bevelEnabled: false });
}
const alongX = (outer: number[], holes: number[][], length: number) => prism(outer, holes, Math.abs(length) || 0.01).applyMatrix4(ALONG_X).translate(Math.min(0, length), 0, 0);
const cone = (length: number, r0: number, r1: number, sides = 20) => new THREE.CylinderGeometry(length < 0 ? r0 : r1, length < 0 ? r1 : r0, Math.abs(length) || 0.01, sides).rotateZ(-Math.PI / 2).translate(length / 2, 0, 0);
const rect = (y: number, z: number, w: number, h: number) => [y, z, y + w, z, y + w, z + h, y, z + h];

/** Mesh between rows of points with equal count. */
function skin(rows: THREE.Vector3[][], around: boolean): THREE.BufferGeometry {
  const n = rows[0]!.length;
  const g = new THREE.BufferGeometry().setFromPoints(rows.flat());
  const index: number[] = [];
  for (let r = 0; r + 1 < rows.length; r++) for (let i = 0; i < (around ? n : n - 1); i++) {
    const [a, b, c, d] = [r * n + i, r * n + ((i + 1) % n), (r + 1) * n + i, (r + 1) * n + ((i + 1) % n)];
    index.push(a, b, d, a, d, c);
  }
  g.setIndex(index);
  g.computeVertexNormals();
  return g;
}

function bend(angle: number, radius: number, r: number): THREE.BufferGeometry {
  const a = THREE.MathUtils.degToRad(angle);
  const steps = Math.max(2, Math.ceil(Math.abs(angle) / 9));
  return skin(Array.from({ length: steps + 1 }, (_, i) => {
    const f = (a * i) / steps;
    return Array.from({ length: 16 }, (_, k) => {
      const [c, s] = [r * Math.cos((k * Math.PI) / 8), r * Math.sin((k * Math.PI) / 8)];
      return new THREE.Vector3((radius + c) * Math.sin(f), radius - (radius + c) * Math.cos(f), s);
    });
  }), true);
}

function revolve(profile: number[], closed: boolean, axis: THREE.Vector3, through: THREE.Vector3, angle: number): THREE.BufferGeometry {
  const pts = loop(profile);
  const steps = Math.max(3, Math.ceil(Math.abs(angle) / 15));
  const q = new THREE.Quaternion();
  const g = skin(Array.from({ length: steps + 1 }, (_, i) => {
    q.setFromAxisAngle(axis, THREE.MathUtils.degToRad((angle * i) / steps));
    return pts.map((p) => new THREE.Vector3(p.x, p.y, 0).sub(through).applyQuaternion(q).add(through));
  }), closed);
  // Profiles have sharp corners; shared normals would smear them.
  const flat = g.toNonIndexed();
  flat.computeVertexNormals();
  return flat;
}

function local(s: Solid): THREE.BufferGeometry | null {
  const [a = 0, b = 0, c = 0, d = 0, e = 0, f = 0, g = 0] = s.p;
  switch (s.t) {
    case 'QUAD': return new THREE.BoxGeometry(Math.abs(a) || 0.01, Math.abs(b) || 0.01, Math.abs(c) || 0.01).translate(a / 2, b / 2, c / 2);
    case 'ZYLI': return cone(a, b, b);
    case 'KEGL': return cone(a, b, c);
    case 'KUGL': return new THREE.SphereGeometry(a, 20, 12);
    case 'RURO': {
      const ring = (r: number) => Array.from({ length: 24 }, (_, i) => [r * Math.cos((i * Math.PI) / 12), r * Math.sin((i * Math.PI) / 12)]).flat();
      const inner = Math.abs(c) - Math.abs(a);
      return a && inner > 0 ? alongX(ring(Math.abs(c)), [ring(inner)], b) : cone(b, Math.abs(c), Math.abs(c));
    }
    case 'TOBO': return bend(a, b, c);
    case 'VKNT': {
      const n = Math.max(3, Math.round(c) || 6);
      const r = Math.abs(b) / Math.cos(Math.PI / n);
      return alongX(Array.from({ length: n }, (_, i) => { const w = -Math.PI / 2 + Math.PI / n + (2 * Math.PI * i) / n; return [r * Math.cos(w), r * Math.sin(w)]; }).flat(), [], a);
    }
    case 'DREI': return alongX([0, 0, b, 0, 0, c], [], a);
    case 'REKA': return alongX(rect(0, 0, c, d), a && 2 * a < Math.min(c, d) ? [rect(a, a, c - 2 * a, d - 2 * a)] : [], b);
    case 'RERU': {
      const n = 48;
      const row = (at: (w: number) => [number, number, number]) => Array.from({ length: n }, (_, i) => new THREE.Vector3(...at((2 * Math.PI * (i + 0.5)) / n)));
      return skin([
        row((w) => { const [y, z] = [Math.cos(w), Math.sin(w)]; const k = Math.min(d / 2 / Math.abs(y), c / 2 / Math.abs(z)); return [0, y * k, z * k]; }),
        row((w) => [b, f + e * Math.cos(w), g + e * Math.sin(w)]),
      ], true);
    }
    case 'TRAN': return prism(s.loops![0]!, s.loops!.slice(1), 1).applyMatrix4(new THREE.Matrix4().makeBasis(new THREE.Vector3(1, 0, 0), new THREE.Vector3(0, 1, 0), new THREE.Vector3(a, b, c).multiplyScalar(d || 0.01)));
    case 'ROTA': {
      const axis = new THREE.Vector3(a, b, c);
      return axis.lengthSq() ? revolve(s.loops![0]!, s.p[7] === 1, axis.normalize(), new THREE.Vector3(d, e, f), g || 360) : null;
    }
  }
}

const NEUTRAL = 0x9aa7ad;
const cache = new WeakMap<ShapeLevel, Map<number, THREE.BufferGeometry>>();

/** All blocks of a level merged by colour, product coordinates in mm. Cached; do not dispose. */
export function levelGeometry(level: ShapeLevel): Map<number, THREE.BufferGeometry> {
  const known = cache.get(level);
  if (known) return known;
  const groups = new Map<number, THREE.BufferGeometry[]>();
  for (const s of level.solids) {
    const g = local(s);
    if (!g) continue;
    const [x, y] = [new THREE.Vector3(...s.x), new THREE.Vector3(...s.y)];
    g.applyMatrix4(new THREE.Matrix4().makeBasis(x, y, x.clone().cross(y)).setPosition(...s.o));
    const plain = g.index ? g.toNonIndexed() : g;
    for (const n of Object.keys(plain.attributes)) if (n !== 'position' && n !== 'normal') plain.deleteAttribute(n);
    plain.clearGroups();
    const rgb = s.rgb ?? NEUTRAL;
    const l = groups.get(rgb);
    if (l) l.push(plain); else groups.set(rgb, [plain]);
  }
  const out = new Map<number, THREE.BufferGeometry>();
  for (const [rgb, l] of groups) { const m = mergeGeometries(l); if (m) out.set(rgb, m); }
  cache.set(level, out);
  return out;
}

/** Room a product takes up: the manufacturer's envelope or the drawn blocks if the shape is complete, else stated dimensions, else a marked placeholder of 200 mm. */
export function placementBox({ shape, props: { length: l, width: w, height: h } }: ProductSnapshot): Pick<FreeProduct, 'box' | 'basis'> {
  const drawn = pickLevel(shape, 'coarse');
  if (l && w && h && (!drawn || drawn.level.formulas)) return { box: { min: [-l.value / 2, -w.value, 0], max: [l.value / 2, 0, h.value] }, basis: 'dimensions' };
  // An envelope around service space is too large for the body. `shapeOf` replaces it if the manufacturer also gives the product space.
  const roomy = !!shape?.rooms?.some((r) => r.kind !== 'product') && !shape.rooms.some((r) => r.kind === 'product');
  if (shape?.box && !(roomy && drawn)) return { box: shape.box, basis: 'catalogue' };
  const b = new THREE.Box3();
  if (drawn) for (const g of levelGeometry(drawn.level).values()) { g.computeBoundingBox(); b.union(g.boundingBox!); }
  const size = b.getSize(new THREE.Vector3());
  if (!b.isEmpty() && Math.min(size.x, size.y, size.z) > 1) return { box: { min: b.min.toArray(), max: b.max.toArray() }, basis: 'catalogue' };
  if (shape?.box) return { box: shape.box, basis: 'catalogue' };
  return { box: { min: [-100, -100, 0], max: [100, 100, 200] }, basis: 'placeholder' };
}

const edgeCache = new WeakMap<THREE.BufferGeometry, THREE.BufferGeometry>();
export function edgesOf(g: THREE.BufferGeometry): THREE.BufferGeometry {
  let e = edgeCache.get(g);
  if (!e) edgeCache.set(g, e = new THREE.EdgesGeometry(g, 30));
  return e;
}

type Shade = Vis['shade'];
/** Styles drawn with lines only. The bodies stay in the scene without colour, so that they can be clicked and, for hidden lines, cover what is behind them. */
export const lineStyle = (s: Shade) => s === 'wire' || s === 'outline' || s === 'hidden';

/** Material of a body in the chosen style. */
export function bodyMaterial(colour: number, vis: Pick<Vis, 'shade' | 'transparent'>, o: { metal?: number; rough?: number } = {}): THREE.MeshStandardMaterial {
  const lines = lineStyle(vis.shade);
  const m = new THREE.MeshStandardMaterial({
    color: colour, roughness: o.rough ?? 0.55, metalness: o.metal ?? 0.15, side: THREE.DoubleSide, wireframe: vis.shade === 'facets', polygonOffset: true, polygonOffsetFactor: 1, polygonOffsetUnits: 1,
    ...(lines ? { colorWrite: false, depthWrite: vis.shade === 'hidden' } : vis.transparent && { transparent: true, opacity: 0.35, depthWrite: false }),
  });
  m.userData.lines = lines;
  return m;
}

const contourCache = new WeakMap<THREE.BufferGeometry, Map<boolean, THREE.BufferGeometry>>();
/**
 * Edges that may be part of the contour. The material draws each one only while both neighbouring faces lie on the same side of it in the picture.
 * `all` takes every edge, otherwise only those too flat for `edgesOf`, i.e. the sides of round bodies.
 */
export function contourOf(g: THREE.BufferGeometry, all: boolean): THREE.BufferGeometry {
  const known = contourCache.get(g) ?? new Map<boolean, THREE.BufferGeometry>();
  contourCache.set(g, known);
  const done = known.get(all);
  if (done) return done;
  const pos = g.getAttribute('position');
  const index = g.index;
  const n = index ? index.count : pos.count;
  g.computeBoundingSphere();
  const grid = Math.max(1e-9, g.boundingSphere!.radius * 1e-5);
  const ids = new Map<string, number>();
  const pts: number[] = [];
  const idOf = (i: number) => {
    const [x, y, z] = [pos.getX(i), pos.getY(i), pos.getZ(i)];
    const k = `${Math.round(x / grid)},${Math.round(y / grid)},${Math.round(z / grid)}`;
    let id = ids.get(k);
    if (id === undefined) { ids.set(k, id = pts.length / 3); pts.push(x, y, z); }
    return id;
  };
  const P = (i: number, v: THREE.Vector3) => v.set(pts[i * 3]!, pts[i * 3 + 1]!, pts[i * 3 + 2]!);
  const [u, v, w] = [new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3()];
  const open = new Map<number, { third: number; normal: THREE.Vector3 }>();
  const [position, control0, control1, direction]: number[][] = [[], [], [], []];
  const add = (a: number, b: number, c: number, d: number) => {
    P(a, u); P(b, v);
    position!.push(u.x, u.y, u.z, v.x, v.y, v.z);
    for (let i = 0; i < 2; i++) { direction!.push(v.x - u.x, v.y - u.y, v.z - u.z); for (const [to, k] of [[control0!, c], [control1!, d]] as const) to.push(pts[k * 3]!, pts[k * 3 + 1]!, pts[k * 3 + 2]!); }
  };
  const sharp = Math.cos(THREE.MathUtils.degToRad(30));
  for (let i = 0; i < n; i += 3) {
    const t = [0, 1, 2].map((k) => idOf(index ? index.getX(i + k) : i + k));
    if (t[0] === t[1] || t[1] === t[2] || t[2] === t[0]) continue;
    P(t[0]!, u); P(t[1]!, v); P(t[2]!, w);
    const normal = v.clone().sub(u).cross(w.clone().sub(u)).normalize();
    for (let k = 0; k < 3; k++) {
      const [a, b, third] = [t[k]!, t[(k + 1) % 3]!, t[(k + 2) % 3]!];
      const key = Math.min(a, b) * 2 ** 26 + Math.max(a, b);
      const other = open.get(key);
      if (!other) { open.set(key, { third, normal }); continue; }
      open.delete(key);
      const dot = Math.abs(other.normal.dot(normal));
      if (dot < 0.99999 && (all || dot > sharp)) add(a, b, third, other.third);
    }
  }
  // An edge with one face only is always part of the contour.
  if (all) for (const [key, { third }] of open) add(Math.floor(key / 2 ** 26), key % 2 ** 26, third, third);
  const out = new THREE.BufferGeometry();
  for (const [name, list] of Object.entries({ position, control0, control1, direction })) out.setAttribute(name, new THREE.Float32BufferAttribute(list!, 3));
  known.set(all, out);
  return out;
}

/** Lines of a body in the chosen style, drawn after all bodies. */
export function linesOf(g: THREE.BufferGeometry, shade: Shade, colour: THREE.ColorRepresentation, opacity = 1): THREE.LineSegments[] {
  const out: THREE.LineSegments[] = [];
  if (shade === 'edges' || shade === 'wire' || shade === 'hidden') out.push(new THREE.LineSegments(edgesOf(g), new THREE.LineBasicMaterial({ color: colour, ...(opacity < 1 && { transparent: true, opacity }) })));
  if (lineStyle(shade)) {
    const m = new LDrawConditionalLineMaterial({ clipping: true });
    (m.uniforms.diffuse!.value as THREE.Color).set(colour);
    out.push(new THREE.LineSegments(contourOf(g, shade === 'outline'), m));
  }
  for (const l of out) { l.renderOrder = 1; l.raycast = () => {}; }
  return out;
}

/** Product coordinates (mm, z up) to a view standing upright with its front (−y) towards the viewer. */
export const UPRIGHT = new THREE.Matrix4().makeBasis(new THREE.Vector3(1, 0, 0), new THREE.Vector3(0, 0, -1), new THREE.Vector3(0, 1, 0));

/** Turns an in-line product so that it runs from a to b and its handle, or its third connection, points to `side`. */
export function inlineMatrix(axis: NonNullable<ProductShape['axis']>, a: THREE.Vector3, b: THREE.Vector3, side: THREE.Vector3, useBranch: boolean): THREE.Matrix4 {
  const basis = (o: THREE.Vector3, u: THREE.Vector3, s: THREE.Vector3) => new THREE.Matrix4().makeBasis(u, s, u.clone().cross(s)).setPosition(o);
  const [p, q] = [new THREE.Vector3(...axis.a), new THREE.Vector3(...axis.b)];
  const own = basis(p, q.sub(p).normalize(), new THREE.Vector3(...(useBranch && axis.branch ? axis.branch : axis.side)));
  const u = b.clone().sub(a).normalize();
  return basis(a, u, side.clone().addScaledVector(u, -side.dot(u)).normalize()).multiply(new THREE.Matrix4().makeScale(0.001, 0.001, 0.001)).multiply(own.invert());
}

/** Arrows at the manufacturer's connections: inlet red, outlet blue, unknown grey. */
export function portMarks(shape: ProductShape): THREE.Group {
  const g = new THREE.Group();
  const size = shape.box ? Math.max(...shape.box.max.map((v, k) => v - shape.box!.min[k]!)) : 200;
  const length = Math.min(200, Math.max(12, size * 0.2));
  for (const p of shape.ports) {
    const colour = p.flow === 'in' ? 0xc0392b : p.flow === 'out' ? 0x2563a8 : 0x5a6c74;
    const [d, o] = [new THREE.Vector3(...p.d), new THREE.Vector3(...p.o)];
    // Inlets point into the product.
    if (p.flow === 'in') { o.addScaledVector(d, length); d.negate(); }
    g.add(new THREE.ArrowHelper(d, o, length, colour, length * 0.35, length * 0.2));
  }
  return g;
}
