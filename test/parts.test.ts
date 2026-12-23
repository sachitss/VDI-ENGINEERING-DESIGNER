import { describe, expect, it } from 'vitest';
import { FLANGES, GASKETS, THREADS, type PN } from '../src/parts/data';
import { geometry, stl } from '../src/parts/mesh';
import { allParts, FAMILIES, fit, flangedJoint, hexBolt, jointPrims, options, valve, VALVES, type Prim } from '../src/parts/parts';

const parts = allParts();
const PNS: PN[] = [6, 10, 16, 40];

/** Volume of the closed mesh and number of edges not shared by exactly two opposite triangles. */
function solid(p: Prim) {
  const a = geometry(p).getAttribute('position').array;
  const ids = new Map<string, number>();
  const edges = new Map<string, number>();
  let volume = 0;
  const box = [Infinity, Infinity, Infinity, -Infinity, -Infinity, -Infinity];
  for (let i = 0; i < a.length; i += 9) {
    const v = [0, 3, 6].map((k) => [a[i + k]!, a[i + k + 1]!, a[i + k + 2]!]);
    v.forEach((q) => q.forEach((c, k) => { box[k] = Math.min(box[k]!, c); box[k + 3] = Math.max(box[k + 3]!, c); }));
    const [p0, p1, p2] = v as [number[], number[], number[]];
    volume += (p0[0]! * (p1[1]! * p2[2]! - p1[2]! * p2[1]!) - p0[1]! * (p1[0]! * p2[2]! - p1[2]! * p2[0]!) + p0[2]! * (p1[0]! * p2[1]! - p1[1]! * p2[0]!)) / 6;
    const n = v.map((q) => { const k = q.map((c) => Math.round(c * 500)).join(); if (!ids.has(k)) ids.set(k, ids.size); return ids.get(k)!; });
    if (new Set(n).size < 3) continue;
    for (let k = 0; k < 3; k++) { const [s, e] = [n[k]!, n[(k + 1) % 3]!]; const key = s < e ? `${s},${e}` : `${e},${s}`; edges.set(key, (edges.get(key) ?? 0) + (s < e ? 1 : -1)); }
  }
  return { volume, open: [...edges.values()].filter((x) => x !== 0).length, box };
}

describe('dimension tables', () => {
  it('flange rows are consistent', () => {
    for (const pn of PNS) for (const f of FLANGES[pn]) {
      const w = `DN ${f.dn} PN ${pn}`;
      expect(f.L, w).toBe(({ 10: 11, 12: 14, 16: 18, 20: 22, 24: 26, 27: 30, 30: 33 } as Record<number, number>)[f.M]);
      expect(f.K + f.L, w).toBeLessThan(f.D);
      expect(f.d1, w).toBeLessThanOrEqual(f.K - f.L);
      expect(f.N1, w).toBeGreaterThan(f.A);
      expect(f.N1 + f.L, w).toBeLessThan(f.K);
      expect(f.H - f.h, w).toBeGreaterThan(f.C);
      expect(f.n % 4, w).toBe(0);
    }
  });
  it('IBC gaskets fit inside the bolts, which confirms the pressure class of each diameter', () => {
    for (const pn of PNS) for (const g of GASKETS) {
      const f = FLANGES[pn].find((x) => x.dn === g.dn)!;
      const play = f.K - f.M - g[pn];
      expect(play, `DN ${g.dn} PN ${pn}`).toBeGreaterThanOrEqual(0);
      expect(play, `DN ${g.dn} PN ${pn}`).toBeLessThanOrEqual(5);
    }
  });
});

describe('joint', () => {
  it('reproduces published bolt lengths (3 mm gasket, no washers)', () => {
    // Published guide values for hexagon bolts, PN 16 and PN 40. They use 5 mm steps and round differently,
    // so the exact requirement has to lie within two steps below and half a step above.
    const guide: [PN, Record<number, number>][] = [
      [16, { 15: 50, 25: 55, 50: 60, 65: 60, 80: 65, 100: 65, 150: 70, 200: 75, 250: 85, 300: 90 }],
      [40, { 50: 65, 80: 70, 100: 75, 125: 85, 150: 90, 200: 105, 250: 115, 300: 125 }],
    ];
    for (const [pn, t] of guide) for (const [dn, L] of Object.entries(t)) {
      const j = flangedJoint(Number(dn), pn, { washers: 0, gasketT: 3 });
      expect(j.required, `DN ${dn} PN ${pn}`).toBeLessThanOrEqual(L + 3);
      expect(j.required, `DN ${dn} PN ${pn}`).toBeGreaterThan(L - 10);
    }
  });
  it('the bolt always passes the nut by at least one pitch', () => {
    for (const pn of PNS) for (const din of [false, true]) for (const dn of options('joint', { dn: 50, pn, dn2: 40, d: 16, L: 65, din }).dn!) {
      const j = flangedJoint(dn, pn, { din });
      const t = THREADS.find((x) => x.d === j.bolt.d)!;
      expect(j.bolt.L - j.grip - 2 * t.hMax - (din ? t.mD : t.m)).toBeGreaterThanOrEqual(t.P - 1e-9);
    }
  });
  it('washers and nuts have room between neck and bolt circle', () => {
    for (const pn of PNS) for (const f of FLANGES[pn]) {
      const t = THREADS.find((x) => x.d === f.M);
      if (t) expect(f.K / 2 - t.w2 / 2, `DN ${f.dn} PN ${pn}`).toBeGreaterThanOrEqual(f.N1 / 2);
    }
  });
  it('counts DN 80 PN 16', () => {
    const j = flangedJoint(80, 16);
    expect(j.items.map((i) => [i.part.designation, i.qty])).toEqual([
      ['EN 1092-1/11/B1 - DN 80 - PN 16', 2], ['EN 1514-1 - IBC - DN 80 - PN 16 - 2', 1], ['ISO 4014 - M16 x 70', 8], ['ISO 4032 - M16', 8], ['ISO 7089 - 16', 16],
    ]);
    expect(jointPrims(80, 16).length).toBe(3 + 8 * (3 + 1 + 2));
  });
});

describe('geometry', () => {
  it('every solid is closed and faces outwards', () => {
    const bad = parts.flatMap(({ part }) => part.prims.map((p) => ({ id: part.id, type: p.type, ...solid(p) }))).filter((s) => s.open || s.volume <= 0);
    expect(bad.slice(0, 5)).toEqual([]);
  }, 120_000);
  it('meshes have the table dimensions', () => {
    for (const { family, part } of parts) {
      const dim = Object.fromEntries(part.dims.map((d) => [d.key, d.value]));
      // Handwheels and levers may reach beyond the flanges; for valves the body counts.
      const b = (family in VALVES ? part.prims.slice(0, 1) : part.prims).map((p) => solid(p).box);
      const size = [0, 1, 2].map((k) => Math.max(...b.map((x) => x[k + 3]!)) - Math.min(...b.map((x) => x[k]!)));
      const want: (number | null)[] = family === 'flange11' ? [dim.D!, dim.D!, dim.H!] : family === 'flange05' ? [dim.D!, dim.D!, dim.C!]
        : family === 'gasket' ? [dim.D!, dim.D!, dim.t!] : family === 'washer' ? [dim.d2!, dim.d2!, dim.h!] : family === 'nut' ? [dim.s!, null, dim.m!]
          : family === 'bolt' ? [dim.s!, null, dim.L! + dim.k!] : family === 'cap' ? [dim.dk!, dim.dk!, dim.L! + dim.k!] : family === 'stud' ? [dim.d!, dim.d!, dim.L!]
            : family.startsWith('reducer') ? [dim.D!, dim.D!, dim.L!] : [dim.FTF!, null, null];
      want.forEach((w, k) => { if (w !== null) expect(size[k], `${part.id} axis ${k}`).toBeCloseTo(w, 1); });
    }
  }, 120_000);
  it('strainer covers and ball valve levers stay clear of the flanges', () => {
    for (const { family, part } of parts) {
      const dim = Object.fromEntries(part.dims.map((d) => [d.key, d.value]));
      if (family === 'strainer') for (const p of part.prims.slice(1)) expect(solid(p).box[3], part.id).toBeLessThan(dim.FTF! / 2 - 12);
      if (family === 'ball') expect(solid(part.prims.at(-1)!).box[2], part.id).toBeGreaterThan(dim.D! / 2 + 5);
    }
  });
  it('volumes agree with hand formulas', () => {
    const bolt = hexBolt(16, 65);
    const v = bolt.prims.map((p) => solid(p).volume);
    expect(v[0]! / (Math.sqrt(3) / 2 * 24 ** 2 * 10)).toBeGreaterThan(0.96);
    expect((v[1]! + v[2]!) / (Math.PI / 4 * 256 * 65)).toBeCloseTo(1, 1);
  });
  it('STL has the right size', () => {
    const p = valve('gate', 50, 16).prims;
    const b = stl(p);
    expect(b.byteLength).toBe(84 + 50 * new DataView(b).getUint32(80, true));
  });
});

it('every selectable combination builds after switching family', () => {
  const p = { dn: 300, pn: 40 as PN, dn2: 15, d: 30, L: 300, din: true };
  for (const { id } of FAMILIES.flatMap((g) => g.items)) {
    const q = fit(id, p);
    const o = options(id, q);
    if (o.dn) expect(o.dn).toContain(q.dn);
    if (o.L) expect(o.L).toContain(q.L);
  }
});
