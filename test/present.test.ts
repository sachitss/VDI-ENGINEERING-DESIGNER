import JSZip from 'jszip';
import { beforeAll, describe, expect, it } from 'vitest';
import { addOpening, addRoom, emptyHouse } from '../src/core/building';
import { billOfMaterials } from '../src/core/bom';
import { solve, type Solution } from '../src/core/engine';
import type { Vec3 } from '../src/core/geometry';
import type { Project } from '../src/core/model';
import { distanceFor, orbitTake, outsidePose, poseAt, roomIn, WALK, walkOf, type Walk } from '../src/core/walk';
import { deck, heatingOf, slidesFor, split } from '../src/io/deck';
import { AXES, cutBody, cutRange, flatOf, SIDES } from '../src/io/flat';
import { boxOf, CONTENT, partsOf } from '../src/io/model3';
import { tables } from '../src/io/report';
import { BRANDING, bySize, SHEET, tableSheets, TITLE, type About } from '../src/io/sheet';
import { sampleHouse } from './house';

let s: Solution;
let walk: Walk;
let box: { min: Vec3; max: Vec3 };
beforeAll(() => { s = solve(sampleHouse()); const [a, b] = boxOf(partsOf(s, 'en', CONTENT)); box = { min: [a[0] / 1000, -b[1] / 1000, a[2] / 1000], max: [b[0] / 1000, -a[1] / 1000, b[2] / 1000] }; walk = walkOf(s, box, WALK); });

describe('elevations and sections', () => {
  const cube: Vec3[] = [[0, 0, 0], [2, 0, 0], [2, 2, 0], [0, 2, 0], [0, 0, 2], [2, 0, 2], [2, 2, 2], [0, 2, 2]];
  const faces = [[0, 3, 2, 1], [4, 5, 6, 7], [0, 1, 5, 4], [1, 2, 6, 5], [2, 3, 7, 6], [3, 0, 4, 7]];
  it('cuts a cube into a square and misses beside it', () => {
    const { see, right } = AXES.front;
    const at = see[1]! * 1;
    const p = cutBody(cube, faces, see, right, at)!;
    const area = Math.abs(p.reduce((a, q, i) => { const n = p[(i + 1) % p.length]!; return a + q[0] * n[1] - n[0] * q[1]; }, 0)) / 2;
    expect(area).toBeCloseTo(4);
    expect(cutBody(cube, faces, see, right, 9)).toBeNull();
  });
  it('gives four elevations of the right width and a section with cut walls', () => {
    const parts = partsOf(s, 'en', CONTENT);
    const [front, side] = [flatOf(s, parts, 'front', null), flatOf(s, parts, 'left', null)];
    expect(front.max[0] - front.min[0]).toBeGreaterThan(5);
    expect(front.cuts).toHaveLength(0);
    for (const x of SIDES) { const f = flatOf(s, parts, x, null); expect(f.max[1] - f.min[1]).toBeCloseTo(front.max[1] - front.min[1], 3); }
    expect(side.max[0]).toBeGreaterThan(side.min[0]);
    expect(flatOf(s, parts, 'front', cutRange(s, 'front') / 2).cuts.length).toBeGreaterThan(4);
  });
  it('prints every row of the bill of materials once', () => {
    const about: About = { lang: 'en', project: 'P', brand: BRANDING, title: TITLE, set: { ...SHEET, size: 'A4', landscape: false }, legend: { systems: [], notes: [] } };
    const bom = tables(s, 'en').bom;
    const pages = tableSheets(about, bom, 1, (n) => n);
    expect(pages.length).toBeGreaterThan(1);
    expect(bySize(pages)).toHaveLength(1);
    const text = JSON.stringify(pages.map((p) => p.items));
    for (const r of bom.rows) expect(text).toContain(JSON.stringify(r[0]!.split(' ')[0]).slice(1, -1));
  });
});

describe('walk through the house', () => {
  const b = () => s.design.building!;
  it('visits every room or names it as missed', () => {
    const seen = new Set([...walk.takes.flatMap((t) => t.rooms.map((r) => r.room)), ...walk.missed.map((m) => m.room)]);
    for (const st of b().storeys) for (const r of st.rooms) expect(seen).toContain(r.id);
    // Without a door there is no way, and the walk says so.
    expect(walk.missed.length).toBeGreaterThan(0);
  });
  it('reaches rooms through their doors, one after the other', () => {
    let d = emptyHouse('en');
    const id = d.building!.storeys[1]!.id;
    const add = <T,>(x: T | null): T => { if (!x) throw new Error('refused'); return x; };
    d = add(addRoom(d, id, { x: 0, y: 4, l: 5, w: 5 }, 'hall', 'Hall')).design;
    d = add(addRoom(d, id, { x: 0, y: 0, l: 5, w: 4 }, 'living', 'Living room')).design;
    d = add(addRoom(d, id, { x: 5, y: 0, l: 4, w: 4 }, 'study', 'Study room')).design;
    d = add(addOpening(d, id, 'door', 2.5, 8.9)).design;
    d = add(addOpening(d, id, 'door', 1.5, 4)).design;
    d = add(addOpening(d, id, 'door', 5, 2)).design;
    const h = solve(d);
    const way = walkOf(h, box, WALK);
    expect(way.missed).toEqual([]);
    const t = way.takes.find((x) => x.kind === 'storey')!;
    expect(new Set(t.rooms.map((r) => r.room)).size).toBe(3);
    // The way goes through walls only where a door is.
    for (let i = 1; i < t.poses.length; i++) { const [p, q] = [t.poses[i - 1]!.eye, t.poses[i]!.eye]; if (p[1] > 4 !== q[1] > 4) expect(Math.abs(p[0] - 1.5)).toBeLessThan(0.5); }
  });
  it('moves smoothly: no jump in place or direction', () => {
    for (const t of walk.takes) for (let i = 1; i < t.poses.length; i++) {
      const [p, q] = [t.poses[i - 1]!, t.poses[i]!];
      const step = Math.hypot(q.eye[0] - p.eye[0], q.eye[1] - p.eye[1], q.eye[2] - p.eye[2]);
      if (t.kind === 'storey') expect(step).toBeLessThan(0.35);
      expect(Math.abs(Math.atan2(Math.sin(q.yaw - p.yaw), Math.cos(q.yaw - p.yaw)))).toBeLessThan(0.3);
    }
  });
  it('knows the room of a moment and mixes poses', () => {
    const t = walk.takes.find((x) => x.kind === 'storey' && x.rooms.length > 1)!;
    expect(roomIn(t, t.rooms[1]!.from + 0.01)).toBe(t.rooms[1]!.room);
    expect(poseAt(t, t.seconds + 5).eye).toEqual(t.poses.at(-1)!.eye);
  });
  it('keeps the whole house in the picture from outside', () => {
    for (const a of [0, 0.7, 2, 4]) {
      const p = outsidePose(box, a, 0.3);
      expect(Math.hypot(...p.eye.map((v, k) => v - (box.min[k]! + box.max[k]!) / 2))).toBeCloseTo(distanceFor(box, a, 0.3), 6);
    }
    expect(orbitTake('o', 'outside', box, 4).poses.length).toBe(41);
  });
});

describe('presentation', () => {
  it('splits long lists and loses nothing', () => {
    const l = Array.from({ length: 23 }, (_, i) => `${i} ${'x'.repeat(i * 20)}`);
    expect(split(l).flat()).toEqual(l);
    expect(split(l).every((p) => p.length <= 8)).toBe(true);
    expect(split([])).toEqual([[]]);
  });
  it('names the heating of a room with the output of the design', () => {
    const sum = s.design.building!.storeys.flatMap((st) => st.rooms.map((r) => heatingOf(s, st, r, 'en'))).join(' ');
    expect(sum).toMatch(/radiator|Floor heating/);
  });
  it('writes a file with a slide per topic, the true totals and no film without one', async () => {
    const project: Project = { schema: 1, id: 'p', name: 'House & garden <1>', author: '', design: s.design, revisions: [] };
    const slides = slidesFor(s, false);
    expect(slides).not.toContain('film');
    for (const lang of ['de', 'en'] as const) {
      const zip = await JSZip.loadAsync(await deck(s, project, { plans: [] }, { slides, notes: true, lang, brand: BRANDING, date: '2026-12-24' }));
      const names = Object.keys(zip.files).filter((n) => /^ppt\/slides\/slide\d+\.xml$/.test(n));
      expect(names.length).toBeGreaterThanOrEqual(8);
      const text = (await Promise.all(names.map((n) => zip.file(n)!.async('string')))).join('');
      expect(text).toContain('House &amp; garden &lt;1&gt;');
      expect(text).not.toMatch(/undefined|NaN/);
      expect(text).toContain(lang === 'de' ? 'Mögliche Fehlerquellen' : 'Potential error sources');
      const elbows = billOfMaterials(s).filter((r) => r.kind === 'elbow').reduce((a, r) => a + r.qty, 0);
      expect(text).toContain(`${elbows} ${lang === 'de' ? 'Stk' : 'pcs'}`);
    }
  });
});
