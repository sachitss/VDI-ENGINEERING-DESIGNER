import * as THREE from 'three';

/** Triangles of one object inside a merged mesh: first and one after the last. */
interface Span { id: string; from: number; to: number }
/** From this number of parts on, parts that look the same are drawn as one. Below it every part stays on its own. */
export const MANY = 3000;

const lookOf = (o: THREE.Mesh | THREE.LineSegments): string | null => {
  if (Array.isArray(o.material) || o.userData.shared || !o.visible || !(o.material instanceof THREE.MeshStandardMaterial || o.material instanceof THREE.LineBasicMaterial)) return null;
  const m = o.material as THREE.MeshStandardMaterial;
  const { ghost, kind, face } = o.userData as { ghost?: boolean; kind?: string; face?: string };
  if (face) return null;
  return [m.type, m.color.getHex(), m.opacity, m.transparent, m.wireframe, m.colorWrite, m.depthWrite, m.depthTest, m.roughness, m.metalness, m.emissive?.getHex(), m.polygonOffset, o.renderOrder, !!ghost, kind].join();
};

/**
 * Joins the parts of a large building, so that the graphics card gets a few large bodies instead of ten thousands of small ones.
 * Each part can still be picked, because the merged mesh remembers which triangles belong to which object.
 */
export function mergeParts(g: THREE.Group): THREE.Group {
  if (g.children.length < MANY) return g;
  const sets = new Map<string, (THREE.Mesh | THREE.LineSegments)[]>();
  const rest: THREE.Object3D[] = [];
  for (const o of g.children) {
    const key = o instanceof THREE.Mesh || o instanceof THREE.LineSegments ? lookOf(o) : null;
    if (key === null) { rest.push(o); continue; }
    const list = sets.get(key);
    if (list) list.push(o as THREE.Mesh); else sets.set(key, [o as THREE.Mesh]);
  }
  const out = new THREE.Group();
  const [v, n] = [new THREE.Vector3(), new THREE.Matrix3()];
  for (const list of sets.values()) {
    if (list.length === 1) { rest.push(list[0]!); continue; }
    const first = list[0]!;
    const solid = first instanceof THREE.Mesh;
    let [points, corners] = [0, 0];
    for (const o of list) { const c = o.geometry.getAttribute('position').count; points += c; corners += o.geometry.index?.count ?? c; }
    const [pos, nor, idx] = [new Float32Array(points * 3), solid ? new Float32Array(points * 3) : null, new Uint32Array(corners)];
    const spans: Span[] = [];
    let [p, k] = [0, 0];
    for (const o of list) {
      o.updateMatrix();
      const a = o.geometry.getAttribute('position');
      const b = solid ? o.geometry.getAttribute('normal') : null;
      if (b) n.getNormalMatrix(o.matrix);
      for (let i = 0; i < a.count; i++) {
        v.fromBufferAttribute(a, i).applyMatrix4(o.matrix).toArray(pos, (p + i) * 3);
        if (b) v.fromBufferAttribute(b, i).applyMatrix3(n).normalize().toArray(nor!, (p + i) * 3);
      }
      const index = o.geometry.index;
      const c = index?.count ?? a.count;
      for (let i = 0; i < c; i++) idx[k + i] = p + (index ? index.getX(i) : i);
      if (o.userData.id) spans.push({ id: o.userData.id as string, from: k / 3, to: (k + c) / 3 });
      p += a.count; k += c;
      o.geometry.dispose();
      if (o !== first) (o.material as THREE.Material).dispose();
    }
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    if (nor) geometry.setAttribute('normal', new THREE.BufferAttribute(nor, 3));
    geometry.setIndex(new THREE.BufferAttribute(idx, 1));
    const one = solid ? new THREE.Mesh(geometry, first.material) : new THREE.LineSegments(geometry, first.material);
    one.renderOrder = first.renderOrder;
    const { ghost, kind } = first.userData as { ghost?: boolean; kind?: string };
    one.userData = { ...(ghost && { ghost }), ...(kind && { kind }), ...(spans.length && { spans }) };
    if (!solid) one.raycast = () => {};
    out.add(one);
  }
  if (rest.length) out.add(...rest);
  return out;
}

/** Object under a hit of the ray. */
export function idOf(h: { object: THREE.Object3D; faceIndex?: number | null }): string | undefined {
  const spans = h.object.userData.spans as Span[] | undefined;
  if (!spans) return h.object.userData.id as string | undefined;
  const f = h.faceIndex ?? -1;
  let [lo, hi] = [0, spans.length - 1];
  while (lo <= hi) { const m = (lo + hi) >> 1; const s = spans[m]!; if (f < s.from) hi = m - 1; else if (f >= s.to) lo = m + 1; else return s.id; }
  return undefined;
}

/** Bounds of some objects, also of those inside a merged mesh. */
export function boundsOf(g: THREE.Object3D, ids: ReadonlySet<string>): THREE.Box3 {
  const box = new THREE.Box3();
  const v = new THREE.Vector3();
  g.traverse((o) => {
    if (ids.has(o.userData.id as string)) box.expandByObject(o);
    const spans = o.userData.spans as Span[] | undefined;
    if (!spans) return;
    const { index, attributes } = (o as THREE.Mesh).geometry;
    for (const s of spans) if (ids.has(s.id)) for (let i = s.from * 3; i < s.to * 3; i++) box.expandByPoint(v.fromBufferAttribute(attributes.position as THREE.BufferAttribute, index!.getX(i)));
  });
  return box;
}

/** Copies of the chosen objects out of the merged meshes, drawn over them in the colour of the selection. */
export function marksOf(g: THREE.Object3D, colour: (id: string) => number | null): THREE.Group {
  const out = new THREE.Group();
  g.traverse((o) => {
    const spans = o.userData.spans as Span[] | undefined;
    if (!spans) return;
    const { index, attributes } = (o as THREE.Mesh).geometry;
    const sets = new Map<number, number[]>();
    for (const s of spans) { const c = colour(s.id); if (c === null) continue; const list = sets.get(c) ?? []; for (let i = s.from * 3; i < s.to * 3; i++) list.push(index!.getX(i)); sets.set(c, list); }
    for (const [c, list] of sets) {
      const at = attributes.position as THREE.BufferAttribute;
      const pos = new Float32Array(list.length * 3);
      list.forEach((q, i) => { pos[i * 3] = at.getX(q); pos[i * 3 + 1] = at.getY(q); pos[i * 3 + 2] = at.getZ(q); });
      const geometry = new THREE.BufferGeometry();
      geometry.setAttribute('position', new THREE.BufferAttribute(pos, 3));
      geometry.computeVertexNormals();
      const m = new THREE.Mesh(geometry, new THREE.MeshStandardMaterial({ color: c, emissive: c, emissiveIntensity: 0.5, side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -2 }));
      m.raycast = () => {};
      m.renderOrder = 2;
      out.add(m);
    }
  });
  return out;
}
