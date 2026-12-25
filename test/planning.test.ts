import { beforeAll, describe, expect, it } from 'vitest';
import { ROOF_ID, roomAt } from '../src/core/building';
import { electricPlan } from '../src/core/electric';
import { solve, type Solution } from '../src/core/engine';
import { editFire, escapeWays, farFrom, fireDoors, lengthOfWay, planFire, showFire, waysOut } from '../src/core/fireSafety';
import { officeBuilding } from '../src/core/office';
import { AC_SIZES, acNeed, acRooms, acSystems, coolIn, isRoomAc, planAc, removeAc, sizeAc } from '../src/core/roomAc';
import { isAc, serviceRules } from '../src/core/services';
import { TRAY_WIDTHS, trayLoads } from '../src/core/trays';
import { exportIfc } from '../src/io/ifc';
import { tables } from '../src/io/report';

let s: Solution;
const level = () => s.design.building!.storeys[2]!;
const codes = (x: Solution) => new Set(x.issues.map((i) => i.code));
beforeAll(() => { s = solve(officeBuilding('en', { floors: 2 }).design); }, 60000);

describe('room AC', () => {
  it('gives each cooled room units that cover its load, and a controller', () => {
    const b = s.design.building!;
    const rooms = acRooms(b);
    expect(rooms.length).toBeGreaterThan(50);
    for (const r of rooms) { expect(r.cool).toBeGreaterThanOrEqual(r.load); expect(r.controller).toBe(true); }
  });
  it('sizes by the area of the room', () => {
    const rules = serviceRules(s.design.building);
    const office = level().rooms.find((r) => r.name.startsWith('Office'))!;
    const small = acNeed(office, rules)!;
    const large = acNeed({ ...office, l: office.l * 3 }, rules)!;
    expect(large.kw).toBeCloseTo(small.kw * 3, 5);
    expect(large.n * large.size).toBeGreaterThan(small.n * small.size);
    expect(AC_SIZES).toContain(small.size);
    expect(acNeed({ ...office, use: 'stairwell' }, rules)).toBeNull();
  });
  it('has one outdoor unit per storey on the roof', () => {
    const b = s.design.building!;
    const out = b.fixtures!.filter((x) => x.kind === 'acOutdoor');
    expect(out).toHaveLength(acSystems(b).length);
    expect(out.every((x) => x.storey === ROOF_ID)).toBe(true);
    expect(codes(s).has('acOutside')).toBe(false);
  });
  it('keeps the units of a room when planned again, and can remove them', () => {
    const st = level().id;
    const n = s.design.building!.fixtures!.filter((x) => x.storey === st && isRoomAc(x.kind)).length;
    expect(planAc(s.design, st, 'en')!.design.building!.fixtures!.filter((x) => x.storey === st && isRoomAc(x.kind))).toHaveLength(n);
    const less = removeAc(s.design, st)!.building!;
    expect(less.fixtures!.some((x) => x.storey === st && isRoomAc(x.kind))).toBe(false);
    expect(less.services!.runs.some((x) => x.storey === st && isAc(x))).toBe(false);
  });
  it('sizes a unit placed by hand, and reports one that is too small', () => {
    const d = structuredClone(s.design);
    const b = d.building!;
    const st = b.storeys[2]!;
    const u = b.fixtures!.find((x) => x.storey === st.id && isRoomAc(x.kind))!;
    u.cool = 0.5;
    expect(codes(solve(d)).has('acSmall')).toBe(true);
    const fixed = sizeAc(d, u.id).building!;
    const r = roomAt(st, u.x, u.y)!;
    expect(coolIn(fixed, fixed.storeys[2]!, r)).toBeGreaterThanOrEqual(acNeed(r, serviceRules(fixed))!.kw);
  }, 60000);
});

describe('cable trays', () => {
  it('fills them with the cables of the project and proposes a width', () => {
    const b = s.design.building!;
    const r = electricPlan(s.design);
    const load = trayLoads(b, r, 50);
    const trays = b.services!.runs.filter((x) => x.shape === 'tray');
    expect(load.size).toBe(trays.length);
    for (const x of trays) {
      const l = load.get(x.id)!;
      expect(l.percent).toBeCloseTo((l.area / (x.size[0] * x.size[1])) * 100, 6);
      if (l.width) { expect(TRAY_WIDTHS).toContain(l.width); expect((l.area / (l.width * x.size[1])) * 100).toBeLessThanOrEqual(50); }
    }
    expect([...load.values()].some((l) => l.cables > 10)).toBe(true);
    expect([...trayLoads(b, r, 0.01).values()].some((l) => l.cables > 0 && l.width === null)).toBe(true);
  });
  it('writes ladders and trunking as their own IFC types', () => {
    const d = structuredClone(s.design);
    const t = d.building!.services!.runs.filter((x) => x.shape === 'tray');
    t[0]!.tray = 'ladder'; t[1]!.tray = 'trunking';
    const ifc = exportIfc(solve(d), { id: 'x', name: 'x', author: '' }, 'en');
    expect(ifc).toContain('.CABLELADDERSEGMENT.');
    expect(ifc).toContain('.CABLETRUNKINGSEGMENT.');
  }, 60000);
});

describe('fire safety', () => {
  it('leads every room to an exit within the limit', () => {
    s.design.building!.storeys.forEach((_, i) => {
      const ways = escapeWays(s.design, i);
      expect(ways.length).toBeGreaterThan(5);
      for (const w of ways) { expect(w.exit).not.toBeNull(); expect(w.length).toBeCloseTo(lengthOfWay(w.pts), 3); expect(w.length).toBeLessThanOrEqual(35); }
      expect(waysOut(s.design, i)).toBeGreaterThanOrEqual(2);
      expect(farFrom(s.design, i, 'extinguisher').far).toBeLessThanOrEqual(20);
    });
    for (const c of ['escapeNone', 'escapeLong', 'escapeOne', 'extFar', 'extNone', 'detectorBare']) expect(codes(s).has(c)).toBe(false);
  });
  it('reports a way that is longer than the limit entered', () => expect(codes(solve(editFire(s.design, { route: 20 })!)).has('escapeLong')).toBe(true), 60000);
  it('rates the doors between fire compartments and leaves those of the lift', () => {
    const open = fireDoors(s.design.building!).filter((x) => !x.o.fire);
    expect(open.length).toBe(s.design.building!.storeys.length);
  });
  it('adds dampers and routes only while the fire plan is shown', () => {
    const dampers = (x: Solution) => x.extras.filter((e) => e.tag === 'fire-damper').length;
    expect(dampers(s)).toBeGreaterThan(5);
    expect(s.extras.some((e) => e.trade === 'escape')).toBe(true);
    const off = solve(showFire(s.design, false)!);
    expect(dampers(off)).toBe(0);
    expect(off.extras.some((e) => e.trade === 'escape')).toBe(false);
  }, 60000);
  it('places nothing twice', () => expect(planFire(s.design, level().id, ['signs', 'lights', 'alarm', 'extinguishers', 'doors'], 'en')?.added ?? 0).toBe(0));
});

it('puts all of it into the building without hard clashes, and into the lists', () => {
  expect(s.clashes.filter((c) => c.kind === 'hard')).toEqual([]);
  for (const lang of ['de', 'en'] as const) {
    const t = tables(s, lang);
    for (const k of ['ac', 'trays', 'escape'] as const) expect((Array.isArray(t) ? t.find((x: { id?: string }) => x.id === k) : (t as Record<string, unknown>)[k]), k).toBeTruthy();
  }
});
