import * as THREE from 'three';
import { mergeVertices, toCreasedNormals } from 'three/addons/utils/BufferGeometryUtils.js';
import type { Prim } from './parts.ts';

const N = 96; // divisible by 6, so hexagon corners are exact
type P3 = [number, number, number];
type Ring = P3[];
const ang = (i: number) => (i * 2 * Math.PI) / N;
const ring = (r: number, z: number, x = 0): Ring => Array.from({ length: N }, (_, i) => [x + r * Math.cos(ang(i)), r * Math.sin(ang(i)), z]);
const hexR = (s: number, i: number) => { const a = (ang(i) + Math.PI / 6) % (Math.PI / 3) - Math.PI / 6; return s / 2 / Math.cos(a); };
/** Hexagon edge line cut by the 30° chamfer cone;. */
const hexRing = (s: number, z: number, cut = 0): Ring => Array.from({ length: N }, (_, i) => {
  const r = hexR(s, i);
  return [r * Math.cos(ang(i)), r * Math.sin(ang(i)), z - cut * Math.max(0, r - 0.475 * s) * Math.tan(Math.PI / 6)];
});

/** Closed triangle mesh of one primitive in its local frame. */
function triangles(p: Prim): number[] {
  const out: number[] = [];
  const tri = (a: P3, b: P3, c: P3) => out.push(...a, ...b, ...c);
  /** Wall between two rings; seen from outside, a is below b. */
  const wall = (a: Ring, b: Ring) => { for (let i = 0; i < N; i++) { const j = (i + 1) % N; tri(a[i]!, a[j]!, b[j]!); tri(a[i]!, b[j]!, b[i]!); } };
  const disc = (a: Ring, up: boolean) => { const c: P3 = [a.reduce((s, q) => s + q[0], 0) / N, 0, a[0]![2]]; for (let i = 0; i < N; i++) { const j = (i + 1) % N; if (up) tri(c, a[i]!, a[j]!); else tri(c, a[j]!, a[i]!); } };

  if (p.type === 'rev') {
    let area = 0;
    p.pts.forEach((a, i) => { const b = p.pts[(i + 1) % p.pts.length]!; area += a[0] * b[1] - b[0] * a[1]; });
    const pts = area > 0 ? p.pts : [...p.pts].reverse();
    const drilled: number[] = [];
    pts.forEach((a, i) => {
      const b = pts[(i + 1) % pts.length]!;
      if (a[0] === 0 && b[0] === 0) return;
      const spans = p.drill && a[1] === b[1] && Math.min(a[0], b[0]) < p.drill.pcd / 2 - p.drill.d / 2 && Math.max(a[0], b[0]) > p.drill.pcd / 2 + p.drill.d / 2;
      if (spans) {
        const up = b[0] < a[0];
        const [z, d] = [a[1], p.drill!];
        const holes = holesOf(d).map((h) => h.map(([x, y]) => new THREE.Vector2(x, y)));
        const flat = (r: number) => ring(r, 0).map(([x, y]) => new THREE.Vector2(x, y));
        const rIn = Math.min(a[0], b[0]);
        const all = [flat(Math.max(a[0], b[0])), ...(rIn > 0 ? [flat(rIn)] : []), ...holes];
        const v = all.flat();
        for (const [i0, i1, i2] of THREE.ShapeUtils.triangulateShape(all[0]!, all.slice(1))) {
          const q = [v[i0!]!, v[i1!]!, v[i2!]!];
          const ccw = (q[1]!.x - q[0]!.x) * (q[2]!.y - q[0]!.y) - (q[2]!.x - q[0]!.x) * (q[1]!.y - q[0]!.y) > 0;
          const t = (ccw === up ? q : [q[0]!, q[2]!, q[1]!]).map((c) => [c.x, c.y, z] as P3);
          tri(t[0]!, t[1]!, t[2]!);
        }
        drilled.push(z);
      } else if (a[0] === 0) disc(ring(b[0], b[1]), false);
      else if (b[0] === 0) disc(ring(a[0], a[1]), true);
      else wall(ring(a[0], a[1]), ring(b[0], b[1]));
    });
    if (p.drill) {
      const zs = drilled.sort((a, b) => a - b);
      for (let k = 0; k + 1 < zs.length; k += 2) for (const h of holesOf(p.drill)) h.forEach((a, i) => {
        const b = h[(i + 1) % h.length]!;
        tri([a[0], a[1], zs[k]!], [b[0], b[1], zs[k + 1]!], [b[0], b[1], zs[k]!]);
        tri([a[0], a[1], zs[k]!], [a[0], a[1], zs[k + 1]!], [b[0], b[1], zs[k + 1]!]);
      });
    }
  } else if (p.type === 'loft') {
    const [o, n] = [p.outer.map(([r, z, x]) => ring(r, z, x)), p.inner.map(([r, z, x]) => ring(r, z, x))];
    for (let i = 1; i < o.length; i++) { wall(o[i - 1]!, o[i]!); wall(n[i]!, n[i - 1]!); }
    wall(n[0]!, o[0]!); wall(o.at(-1)!, n.at(-1)!);
  } else if (p.type === 'hex') {
    const c0 = p.chamfer.includes('z0'); const c1 = p.chamfer.includes('z1');
    const lo = hexRing(p.s, p.z0, c0 ? -1 : 0); const hi = hexRing(p.s, p.z1, c1 ? 1 : 0);
    const rim = 0.475 * p.s;
    wall(lo, hi);
    wall(ring(rim, p.z0), lo); wall(hi, ring(rim, p.z1));
    if (p.bore) { const [b0, b1] = [ring(p.bore / 2, p.z0), ring(p.bore / 2, p.z1)]; wall(b0, ring(rim, p.z0)); wall(ring(rim, p.z1), b1); wall(b1, b0); }
    else { disc(ring(rim, p.z0), false); disc(ring(rim, p.z1), true); }
  } else if (p.type === 'cap') {
    const [a, b] = [ring(p.d / 2, p.z0), ring(p.d / 2, p.z1)];
    const [h1, h0] = [hexRing(p.s, p.z1), hexRing(p.s, p.z1 - p.t)];
    disc(a, false); wall(a, b); wall(b, h1); wall(h1, h0); disc(h0, true);
  } else {
    const g = p.type === 'torus' ? new THREE.TorusGeometry(p.R, p.r, 14, 64) : new THREE.BoxGeometry(...([0, 1, 2].map((i) => p.max[i]! - p.min[i]!) as P3)).translate(...([0, 1, 2].map((i) => (p.max[i]! + p.min[i]!) / 2) as P3));
    out.push(...g.toNonIndexed().getAttribute('position').array);
  }
  return out;
}
const holesOf = (d: { n: number; d: number; pcd: number }): [number, number][][] => Array.from({ length: d.n }, (_, k) => {
  const a = ((k + 0.5) * 2 * Math.PI) / d.n; // bolt holes straddle the axes
  return Array.from({ length: 32 }, (_, i) => [d.pcd / 2 * Math.cos(a) + d.d / 2 * Math.cos((i * Math.PI) / 16), d.pcd / 2 * Math.sin(a) + d.d / 2 * Math.sin((i * Math.PI) / 16)]);
});

/** Triangle soup in part coordinates (mm, z up). */
export function geometry(p: Prim): THREE.BufferGeometry {
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(triangles(p)), 3));
  const [z, x] = [new THREE.Vector3(...p.frame.z), new THREE.Vector3(...p.frame.x)];
  g.applyMatrix4(new THREE.Matrix4().makeBasis(x, z.clone().cross(x), z).setPosition(...p.frame.at));
  return g;
}
export const shaded = (p: Prim) => toCreasedNormals(mergeVertices(geometry(p), 1e-4), Math.PI / 7);

/** Binary STL in mm. */
export function stl(prims: Prim[]): ArrayBuffer {
  const soups = prims.map((p) => geometry(p).getAttribute('position').array);
  const n = soups.reduce((s, a) => s + a.length / 9, 0);
  const v = new DataView(new ArrayBuffer(84 + 50 * n));
  v.setUint32(80, n, true);
  let o = 84;
  for (const a of soups) for (let i = 0; i < a.length; i += 9) {
    const [p, q, r] = [0, 3, 6].map((k) => new THREE.Vector3(a[i + k], a[i + k + 1], a[i + k + 2])) as [THREE.Vector3, THREE.Vector3, THREE.Vector3];
    const m = q.clone().sub(p).cross(r.clone().sub(p)).normalize();
    [m.x, m.y, m.z, ...a.slice(i, i + 9)].forEach((c, k) => v.setFloat32(o + k * 4, c, true));
    o += 50;
  }
  return v.buffer;
}
