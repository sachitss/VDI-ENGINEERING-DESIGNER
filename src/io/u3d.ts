import type { Vec3 } from '../core/geometry';

/**
 * Universal 3D (ECMA-363), the 3D format inside a PDF. Only what a model needs: groups, parts, colours and complete meshes.
 * A mesh is stored in one piece, without the levels of detail of the format, so the numbers stay exactly as they are drawn.
 */
export interface Solid { points: Vec3[]; /** Convex polygons, seen from outside. */ faces: number[][] }
export interface Part3 { group: string; name: string; rgb: Vec3; opacity: number; solids: Solid[] }

/** Context of the numbers that are written without prediction: 256 equal values. */
const PLAIN = 0;
/** Contexts from here on have a fixed number of equally likely values. */
const FIXED = 0x400;
const LAST = FIXED + 0x3fff;
/** The histogram of a learning context is halved when it holds this many entries. */
const FULL = 0x1fff;

/** Bit stream with the arithmetic coder of the format. */
export class Bits {
  private bytes = new Uint8Array(1 << 12);
  private bit = 0;
  private low = 0;
  private high = 0xffff;
  private under = 0;
  private packed = false;
  private seen = new Map<number, number[]>();
  private float = new DataView(new ArrayBuffer(4));

  private put(b: number) {
    const at = this.bit >> 3;
    if (at >= this.bytes.length) { const n = new Uint8Array(this.bytes.length * 2); n.set(this.bytes); this.bytes = n; }
    if (b) this.bytes[at]! |= 1 << (this.bit & 7);
    this.bit++;
  }

  /** Narrows the interval to `freq` of `total` values after the first `before` and writes the bits that are settled. */
  private step(before: number, freq: number, total: number) {
    const range = this.high + 1 - this.low;
    let high = this.low - 1 + Math.floor((range * (before + freq)) / total);
    let low = this.low + Math.floor((range * before) / total);
    while ((high & 0x8000) === (low & 0x8000)) {
      const b = low >> 15;
      this.put(b);
      for (; this.under > 0; this.under--) this.put(b ^ 1);
      high = ((high & 0x7fff) << 1) | 1;
      low = (low & 0x7fff) << 1;
    }
    while (!(high & 0x4000) && low & 0x4000) {
      high = ((high & 0x7fff) << 1) | 0x8001;
      low = (low << 1) & 0x7fff;
      this.under++;
    }
    this.high = high;
    this.low = low;
  }

  u8(v: number) {
    // The coder writes the highest bit first, the file wants the lowest first.
    let r = 0;
    for (let i = 0; i < 8; i++) r |= ((v >> i) & 1) << (7 - i);
    this.step(r, 1, 256);
  }
  u16(v: number) { this.u8(v & 255); this.u8((v >> 8) & 255); }
  u32(v: number) { this.u16(v & 0xffff); this.u16(v >>> 16); }
  f32(v: number) { this.float.setFloat32(0, v); this.u32(this.float.getUint32(0)); }
  text(s: string) { const b = new TextEncoder().encode(s); this.u16(b.length); for (const x of b) this.u8(x); }

  /** Number out of `context`: fixed range, learning histogram, or plain when the range is too large. */
  num(context: number, v: number) {
    this.packed = true;
    if (context === PLAIN || context >= LAST) { this.u32(v); return; }
    if (context > FIXED) { this.step(v, 1, context - FIXED); return; }
    let h = this.seen.get(context);
    if (!h) this.seen.set(context, h = [1]);
    const total = h.reduce((a, b) => a + b, 0);
    const known = h[v + 1] ?? 0;
    // Value 0 of the histogram announces a number that has not come up yet.
    const s = known ? v + 1 : 0;
    this.step(h.slice(0, s).reduce((a, b) => a + b, 0), h[s]!, total);
    this.learn(h, s);
    if (!known) { this.u32(v); this.learn(h, v + 1); }
  }
  private learn(h: number[], s: number) {
    if (h.reduce((a, b) => a + b, 0) >= FULL) { for (let i = 0; i < h.length; i++) h[i]! >>= 1; h[0]!++; }
    while (h.length <= s) h.push(0);
    h[s]!++;
  }

  done(): Uint8Array {
    // Pushes the last settled bits out of the coder.
    if (this.packed) this.u32(0);
    return this.bytes.slice(0, (this.bit + 7) >> 3);
  }
}

const pad = (n: number) => (n + 3) & ~3;
function block(type: number, data: Uint8Array): Uint8Array {
  const out = new Uint8Array(12 + pad(data.length));
  const v = new DataView(out.buffer);
  v.setUint32(0, type, true);
  v.setUint32(4, data.length, true);
  out.set(data, 12);
  return out;
}
const write = (type: number, f: (b: Bits) => void) => { const b = new Bits(); f(b); return block(type, b.done()); };
export function joined(list: Uint8Array[]): Uint8Array {
  const out = new Uint8Array(list.reduce((a, b) => a + b.length, 0));
  let at = 0;
  for (const x of list) { out.set(x, at); at += x.length; }
  return out;
}

const NODE = 0;
const RESOURCE = 1;
/** A node or resource with its modifiers; the blocks inside start on full words. */
function chain(name: string, type: number, blocks: Uint8Array[]): Uint8Array {
  const b = new Bits();
  b.text(name); b.u32(type); b.u32(0);
  const head = b.done();
  const n = new Uint8Array(4);
  new DataView(n.buffer).setUint32(0, blocks.length, true);
  const start = new Uint8Array(pad(head.length));
  start.set(head);
  return block(0xffffff14, joined([start, n, ...blocks]));
}
const placed = (b: Bits, name: string, parent: string) => {
  b.text(name); b.u32(1); b.text(parent);
  for (let i = 0; i < 16; i++) b.f32(i % 5 ? 0 : 1);
};

export interface Net { positions: Vec3[]; normals: Vec3[]; faces: { p: [number, number, number]; n: [number, number, number] }[] }
/** Surfaces that meet at less than this angle look round (cosine of 50°: pipes are drawn with 8 sides or more). */
const ROUND = Math.cos((50 * Math.PI) / 180);

/** Triangles with normals; edges of a body stay sharp, round surfaces get soft shading. */
export function netOf(solids: Solid[]): Net {
  const out: Net = { positions: [], normals: [], faces: [] };
  const known = new Map<string, number>();
  const normal = (v: Vec3): number => {
    const l = Math.hypot(...v) || 1;
    const q = v.map((x) => Math.round((x / l) * 1000) / 1000 + 0) as Vec3;
    const key = q.join();
    let i = known.get(key);
    if (i === undefined) { i = out.normals.push(q) - 1; known.set(key, i); }
    return i;
  };
  for (const s of solids) {
    const base = out.positions.length;
    const flat = s.faces.map((f): Vec3 => {
      // Newell's sum also works when the first three corners lie on a line.
      const n: Vec3 = [0, 0, 0];
      f.forEach((k, i) => {
        const [a, b] = [s.points[k]!, s.points[f[(i + 1) % f.length]!]!];
        n[0] += (a[1] - b[1]) * (a[2] + b[2]); n[1] += (a[2] - b[2]) * (a[0] + b[0]); n[2] += (a[0] - b[0]) * (a[1] + b[1]);
      });
      const l = Math.hypot(...n);
      return l ? (n.map((x) => x / l) as Vec3) : [0, 0, 0];
    });
    const at: number[][] = s.points.map(() => []);
    s.faces.forEach((f, i) => f.forEach((k) => at[k]!.push(i)));
    for (const x of s.points) out.positions.push(x);
    s.faces.forEach((f, i) => {
      const own = flat[i]!;
      if (!own.some(Boolean)) return; // no area
      const n = f.map((k) => {
        const sum: Vec3 = [0, 0, 0];
        for (const j of at[k]!) { const o = flat[j]!; if (o[0] * own[0] + o[1] * own[1] + o[2] * own[2] >= ROUND) for (let q = 0; q < 3; q++) sum[q]! += o[q]!; }
        return normal(sum);
      });
      for (let k = 2; k < f.length; k++) out.faces.push({ p: [base + f[0]!, base + f[k - 1]!, base + f[k]!], n: [n[0]!, n[k - 1]!, n[k]!] });
    });
  }
  return out;
}

/** The two blocks of a mesh: what follows, and the mesh itself. */
export function meshBlocks(name: string, m: Net): { declared: Uint8Array; data: Uint8Array } {
  const [F, P, N] = [m.faces.length, m.positions.length, m.normals.length];
  const declared = write(0xffffff31, (b) => {
    b.text(name); b.u32(0);
    b.u32(0); for (const n of [F, P, N, 0, 0, 0, 1]) b.u32(n);
    b.u32(0); b.u32(0); b.u32(0); // one shading without colours per corner and without textures
    b.u32(P); b.u32(P); // smallest and largest level of detail are the same: all of it
    for (let i = 0; i < 3; i++) b.u32(1000);
    for (let i = 0; i < 5; i++) b.f32(1 / 16384);
    b.f32(0.9); b.f32(0.5); b.f32(0.985);
    b.u32(0); // no skeleton
  });
  const data = write(0xffffff3b, (b) => {
    b.text(name); b.u32(0);
    for (const n of [F, P, N, 0, 0, 0]) b.u32(n);
    for (const p of m.positions) for (const x of p) b.f32(x);
    for (const p of m.normals) for (const x of p) b.f32(x);
    for (const f of m.faces) {
      b.num(1, 0);
      for (let k = 0; k < 3; k++) { b.num(FIXED + P, f.p[k]!); b.num(FIXED + N, f.n[k]!); }
    }
    b.u32(0);
  });
  return { declared, data };
}

/** The file, and the name each part got in it. Coordinates as given, right-handed, z up. */
export function u3d(parts: Part3[]): { data: Uint8Array; names: (string | null)[] } {
  const names = new Set<string>();
  /** Names must differ in the whole file. */
  const free = (s: string) => { let n = s; for (let i = 2; names.has(n); i++) n = `${s} (${i})`; names.add(n); return n; };
  const declared: Uint8Array[] = [];
  const data: Uint8Array[] = [];
  const groups = new Map<string, string>();
  const colours = new Map<string, { name: string; rgb: Vec3; opacity: number }>();
  const models: Uint8Array[] = [];
  const given = parts.map((p, i): string | null => {
    const net = netOf(p.solids);
    if (!net.faces.length) return null;
    let group = groups.get(p.group);
    if (!group) groups.set(p.group, group = free(p.group));
    const key = [...p.rgb, p.opacity].join();
    let c = colours.get(key);
    if (!c) colours.set(key, c = { name: `c${colours.size}`, rgb: p.rgb, opacity: p.opacity });
    const [name, mesh, colour] = [free(p.name || p.group), `m${i}`, c.name];
    models.push(chain(name, NODE, [
      write(0xffffff22, (b) => { placed(b, name, group!); b.text(mesh); b.u32(3); }),
      write(0xffffff45, (b) => { b.text(name); b.u32(1); b.u32(15); b.u32(1); b.u32(1); b.text(colour); }),
    ]));
    const m = meshBlocks(mesh, net);
    models.push(chain(mesh, RESOURCE, [m.declared]));
    data.push(m.data);
    return name;
  });
  for (const g of groups.values()) declared.push(chain(g, NODE, [write(0xffffff21, (b) => placed(b, g, ''))]));
  declared.push(...models);
  for (const c of colours.values()) {
    // Lit, alpha test off, blended by opacity, no texture.
    declared.push(write(0xffffff53, (b) => { b.text(c.name); b.u32(1); b.f32(0); b.u32(0x617); b.u32(0x606); b.u32(1); b.u32(0); b.u32(0); b.text(c.name); }));
    declared.push(write(0xffffff54, (b) => {
      b.text(c.name); b.u32(0x3f);
      for (const x of c.rgb) b.f32(x * 0.25);
      for (const x of c.rgb) b.f32(x);
      for (let i = 0; i < 6; i++) b.f32(i < 3 ? 0.05 : 0); // hardly any shine, no light of its own
      b.f32(0.1); b.f32(c.opacity);
    }));
  }
  const first = joined(declared);
  const rest = joined(data);
  const order = (n: number) => write(0xffffff15, (b) => b.u32(n));
  const [o1, o2] = [order(0), order(1)];
  const head = new Uint8Array(24);
  const v = new DataView(head.buffer);
  v.setUint32(4, 0, true); // version 0.0, base profile
  const size = 36 + o1.length + first.length + o2.length + rest.length;
  v.setUint32(8, 36, true); // the reference writer counts the header only, and readers rely on the blocks
  v.setUint32(12, size, true);
  v.setUint32(20, 106, true); // UTF-8
  return { data: joined([block(0x00443355, head), o1, first, o2, rest]), names: given };
}
