import { describe, expect, it } from 'vitest';
import { billOfMaterials } from '../src/core/bom';
import { frameOf, moveTo, removeHouse, roomAt } from '../src/core/building';
import { AMPACITY, capacityOf, electricPlan, FUNCTIONS, KAPPA, missingFor, pointsOf, poeOf, storageOf } from '../src/core/electric';
import { solve } from '../src/core/engine';
import { addFixture, bodyOf, editElectric, editFixtures, equip, FIXTURE_KINDS, FIXTURES } from '../src/core/fixtures';
import { addStair } from '../src/core/stairs';
import type { Design, FixtureKind } from '../src/core/model';
import { findings } from '../src/core/purge';
import { issueText } from '../src/i18n';
import { exportIfc } from '../src/io/ifc';
import { planDxf } from '../src/io/dxf';
import { tables } from '../src/io/report';
import { sampleHouse } from './house';

const base = sampleHouse();
const rooms = base.building!.storeys.flatMap((s) => s.rooms.map((r) => r.id));
const name = (k: FixtureKind) => FIXTURES[k].name[1];
/** Next to the lower wall of a room that is at least 2.5 m wide. */
const put = (d: Design, i: number, kind: FixtureKind, k = 0.5) => { const s = d.building!.storeys[i]!; const r = [...s.rooms].sort((p, q) => q.l * q.w - p.l * p.w)[0]!; const x = addFixture(d, s.id, kind, name(kind), r.x + r.l * k, FIXTURES[kind].mount === 'wall' ? r.y + 0.2 : r.y + r.w / 2)!; return x; };
const full = put(equip(base, rooms, ['power', 'data', 'safe'], name).design, 0, 'board').design;

describe('electrical planning', () => {
  it('every kind can be placed, has a body inside the storey and exports', () => {
    let d = base;
    for (const k of FIXTURE_KINDS) d = put(d, 0, k, 0.3 + (FIXTURE_KINDS.indexOf(k) % 5) / 10).design;
    expect(d.building!.fixtures).toHaveLength(FIXTURE_KINDS.length);
    const h = d.building!.storeys[0]!.height;
    const z = frameOf(d.building!).levels[0]!;
    for (const x of d.building!.fixtures!) { const b = bodyOf(d, x)!; expect(b.max[2]).toBeLessThanOrEqual(z + h + 1e-9); expect(b.min[2]).toBeGreaterThanOrEqual(z - 0.1); }
    const s = solve(d);
    const ifc = exportIfc(s, { id: 'p', name: 'P', author: 'a' }, 'en');
    for (const k of FIXTURE_KINDS) expect(ifc, k).toContain(`=${FIXTURES[k].ifc[0]}(`);
    expect(planDxf(s, 'de', [0])).toContain('POWER');
    for (const i of s.issues) for (const l of ['de', 'en'] as const) expect(issueText(s, i, l).title).not.toMatch(/undefined|NaN/);
  });
  it('keeps lights and detectors out of the headroom of a stair', () => {
    const hall = base.building!.storeys[1]!.rooms.find((r) => r.use === 'hall')!;
    const st = addStair(base, base.building!.storeys[1]!.id, 'halfWinder', 'Stair', hall.x + hall.l / 2, hall.y + hall.w / 2)!;
    const s = solve(equip(st.design, rooms, ['power', 'safe'], name).design);
    const fx = new Set(s.design.building!.fixtures!.map((x) => x.id));
    expect(s.clashes.filter((c) => (c.a === st.id && fx.has(c.b)) || (c.b === st.id && fx.has(c.a)))).toEqual([]);
  });
  it('equips rooms once, on walls and clear of doors', () => {
    const { design: d, added } = equip(base, rooms, ['power', 'data', 'safe'], name);
    expect(added).toBeGreaterThan(60);
    expect(equip(d, rooms, ['power', 'data', 'safe'], name).added).toBe(0);
    const s = solve(d);
    const ids = new Set(d.building!.fixtures!.map((x) => x.id));
    expect(s.clashes.filter((c) => c.kind === 'hard' && (ids.has(c.a) || ids.has(c.b)))).toEqual([]);
    expect(s.issues.filter((i) => i.code === 'fixtureLost' || i.code === 'fixtureOff' || i.code === 'smokeMissing')).toEqual([]);
    expect(s.issues.find((i) => i.code === 'noHub')?.args).toMatchObject({ hub: 'board' });
  });
  it('feeds every part once, by cables that touch the board and the part', () => {
    const r = electricPlan(full)!;
    const fed = r.circuits.flatMap((c) => c.parts.map((x) => x.id));
    expect(new Set(fed).size).toBe(fed.length);
    expect(fed.length).toBe(full.building!.fixtures!.filter((x) => FIXTURES[x.kind].mains && x.kind !== 'board').length);
    const near = (p: readonly number[], q: readonly number[]) => Math.hypot(...p.map((v, k) => v - q[k]!)) < 1e-6;
    for (const c of r.circuits) {
      const pts = c.runs.flatMap((x) => x.pts);
      for (const x of [c.board, ...c.parts]) { const b = bodyOf(full, x)!; const m = b.min.map((v, k) => (v + b.max[k]!) / 2); expect(pts.some((p) => near(p, m)), `${c.name} ${x.name}`).toBe(true); }
      for (const run of c.runs) for (let i = 1; i < run.pts.length; i++) expect(run.pts[i]!.filter((v, k) => Math.abs(v - run.pts[i - 1]![k]!) > 1e-6).length).toBeLessThan(2);
      // One connected tree: every run but the first starts on a run laid before.
      const on = (p: readonly number[], a: readonly number[], b: readonly number[]) => p.every((v, k) => v > Math.min(a[k]!, b[k]!) - 0.011 && v < Math.max(a[k]!, b[k]!) + 0.011);
      c.runs.forEach((run, i) => { if (i) expect(c.runs.slice(0, i).some((q) => [run.pts[0]!, run.pts.at(-1)!].some((e) => q.pts.some((b, k) => k > 0 && on(e, q.pts[k - 1]!, b)))), `${c.name} run ${i}`).toBe(true); });
      expect(c.far).toBeLessThanOrEqual(c.length + 1e-9);
      expect(c.capacity).toBeGreaterThanOrEqual(c.amps);
      if (c.kind === 'socket') expect(c.parts.length).toBeLessThanOrEqual(8);
    }
  });
  it('calculates voltage drop and conductor by the formula', () => {
    let { design: d, id } = put(put(base, 0, 'board', 0.2).design, 0, 'fixed', 0.8);
    const one = () => electricPlan(d)!.circuits[0]!;
    let c = one();
    expect(c).toMatchObject({ amps: 16, phases: 1, byFuse: true, unknown: 1, current: 16, mm2: 1.5 });
    expect(c.drop).toBeCloseTo((200 * c.far * 16) / (KAPPA * 1.5 * 230), 9);
    d = editFixtures(d, [id], { watts: 2300 })!;
    c = one();
    expect(c.current).toBeCloseTo(10, 9);
    expect(c.byFuse).toBe(false);
    d = editFixtures(d, [id], { amps: 32 })!;
    expect(one().mm2).toBe(4);
    d = editFixtures(d, [id], { mm2: 2.5 })!;
    expect(one().problems).toEqual(['capacity']);
    d = editFixtures(d, [id], { mm2: undefined, amps: 6 })!;
    expect(one().problems).toEqual(['load']);
    expect(solve(d).issues.some((i) => i.code === 'circuit' && i.severity === 'error')).toBe(true);
    for (const l of Object.values(AMPACITY)) l.forEach(([a, two, three], i) => { expect(two).toBeGreaterThan(three); if (i) expect(a).toBeGreaterThan(l[i - 1]![0]); });
  });
  it('keeps a named circuit together and splits a full one', () => {
    const sockets = full.building!.fixtures!.filter((x) => x.kind === 'socket2').slice(0, 3).map((x) => x.id);
    const r = electricPlan(editFixtures(full, sockets, { circuit: 'Test' })!)!;
    expect(r.circuits.find((c) => c.name === 'Test')!.parts.map((x) => x.id).sort()).toEqual([...sockets].sort());
    const small = electricPlan(editElectric(full, { sockets: 2 })!)!;
    expect(Math.max(...small.circuits.filter((c) => c.kind === 'socket').map((c) => c.parts.length))).toBe(2);
  });
  it('adds the drop of the feeder to a sub-board', () => {
    const d = put(full, 2, 'subBoard').design;
    const r = electricPlan(d)!;
    const feed = r.circuits.find((c) => c.kind === 'feeder')!;
    const below = r.circuits.filter((c) => c.board.kind === 'subBoard');
    expect(below.length).toBeGreaterThan(1);
    for (const c of below) expect(c.drop).toBeGreaterThan(feed.drop);
    expect(new Set(below.map((c) => c.rcd)).size).toBeGreaterThan(1);
  });
  it('moves with the part and is removed with it', () => {
    const x = put(full, 1, 'socketCee');
    const s = x.design.building!.storeys[1]!;
    const r = s.rooms.find((q) => q.id !== roomAt(s, x.design.building!.fixtures!.at(-1)!.x, x.design.building!.fixtures!.at(-1)!.y)!.id)!;
    const d = moveTo(x.design, s.id, x.id, r.x + r.l / 2, r.y + 0.2)!;
    const at = (q: Design) => electricPlan(q)!.circuits.find((c) => c.key === `own:${x.id}`)!;
    expect(at(d).far).not.toBeCloseTo(at(x.design).far, 2);
    expect(removeHouse(d, x.id)!.building!.fixtures!.some((q) => q.id === x.id)).toBe(false);
    // Outside the house the back faces the wall.
    const cam = addFixture(base, s.id, 'camera', 'C', -1, 3)!.design.building!.fixtures![0]!;
    expect(cam.x).toBeCloseTo(-base.building!.outerWall - 0.06, 6);
    expect(addFixture(base, s.id, 'smoke', 'S', -1, 3)).toBeNull();
  });
});

describe('automation, security and data', () => {
  it('counts data points and compares them with the station', () => {
    let d = base;
    for (const k of ['co2', 'windowContact', 'blind', 'presence'] as const) d = put(d, 0, k, 0.3).design;
    expect(solve(d).issues.find((i) => i.code === 'noHub' && i.args?.hub === 'station')?.args).toMatchObject({ n: 4 });
    const st = put(d, 0, 'station', 0.6);
    d = editFixtures(st.design, [st.id], { io: { AI: 1, DI: 4, DO: 2 } })!;
    expect(capacityOf(d)[0]!.need).toEqual({ AI: 2, AO: 0, DI: 1, DO: 2 });
    const s = solve(d);
    expect(s.issues.filter((i) => i.code === 'ioShort').map((i) => i.args)).toMatchObject([{ k: 'AI', need: 2, has: 1 }]);
    const own = pointsOf(d, []).reduce((n, p) => n + Object.values(p.signals).reduce((a, v) => a + v, 0), 0);
    expect(own).toBe(6);
    expect(tables(s, 'en').points.rows).toHaveLength(pointsOf(d, s.devices).length + 1);
  });
  it('names the parts a function still needs', () => {
    const d = editElectric(put(base, 0, 'camera').design, { functions: ['video'] })!;
    expect(missingFor(d, 'video')).toEqual([['recorder']]);
    expect(solve(d).issues.some((i) => i.code === 'functionParts')).toBe(true);
    expect(missingFor(put(d, 0, 'recorder').design, 'video')).toEqual([]);
    for (const f of FUNCTIONS) for (const or of f.needs) for (const k of or) expect(FIXTURES[k]).toBeDefined();
  });
  it('sums storage and power over data cables without guessing', () => {
    const c = put(base, 0, 'camera');
    expect(storageOf(c.design)).toMatchObject({ tb: 0, unknown: 1 });
    const d = editElectric(editFixtures(c.design, [c.id], { mbit: 4, watts: 12 })!, { days: 10, poe: 10 })!;
    expect(storageOf(d).tb).toBeCloseTo(0.432, 9);
    expect(poeOf(d)).toEqual({ watts: 12, unknown: 0, parts: 1 });
    expect(solve(d).issues.some((i) => i.code === 'poeShort')).toBe(true);
  });
  it('lists cables in the bill of materials and finds lost parts', () => {
    const d = put(full, 0, 'rack', 0.7).design;
    const r = electricPlan(d)!;
    const b = billOfMaterials(solve(d));
    const cable = b.filter((x) => JSON.stringify(x).includes('Leitung')).reduce((n, x) => n + x.qty, 0);
    expect(cable).toBeCloseTo(r.circuits.reduce((n, c) => n + c.length, 0) + r.links.reduce((n, l) => n + l.length, 0), 3);
    const lost = editFixtures(d, [d.building!.fixtures![0]!.id], { storey: 'gone' })!;
    expect(findings({ design: lost, revisions: [] } as unknown as Parameters<typeof findings>[0], solve(lost)).some((x) => x.id === d.building!.fixtures![0]!.id)).toBe(true);
  });
});
