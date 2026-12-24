import { describe, expect, it } from 'vitest';
import { solve } from '../src/core/engine';
import { harvestOf, LAY, layOut, shadeOf } from '../src/core/layout';
import type { Design, PvElectric, Roof, RoofType } from '../src/core/model';
import { addFitting, editFitting, editRoof, editSolar, noShade, roofOf, setRoof } from '../src/core/roof';
import { ELECTRIC, limitsOf, stringsOf } from '../src/core/strings';
import { bestByLatitude, bestPlane, dayOf, declination, newSite, noonOf, onPlane, readClimate, shareOf, sum, sunFrom, winterDay } from '../src/core/sun';
import { sampleHouse } from './house';

const base = sampleHouse();
const at = (type: RoofType, lat: number, lon: number, o: Partial<Roof> = {}): Design => { const d = editRoof(setRoof(base, type)!, o)!; d.building!.site = newSite(lat, lon); return d; };

describe('sun', () => {
  it('stands where the almanac says', () => {
    expect(declination(dayOf(6, 21))).toBeCloseTo(23.45, 1); expect(declination(dayOf(12, 21))).toBeCloseTo(-23.45, 1); expect(Math.abs(declination(dayOf(3, 21)))).toBeLessThan(0.6);
    // Noon heights: 90° − latitude + declination, in the south of the north and in the north of the south.
    expect(sunFrom(48.1, dayOf(12, 21), 0)).toMatchObject({ azimuth: 180 }); expect(sunFrom(48.1, dayOf(12, 21), 0).height).toBeCloseTo(18.5, 0);
    expect(sunFrom(-33.9, dayOf(6, 21), 0).azimuth).toBeCloseTo(0, 5); expect(sunFrom(-33.9, dayOf(6, 21), 0).height).toBeCloseTo(32.7, 0);
    expect(sunFrom(48.1, 172, -60).azimuth).toBeLessThan(180); // morning in the east
    expect(noonOf({ lon: 15, utc: 1 }, dayOf(11, 3))).toBeCloseTo(12 - 16.4 / 60, 1);
    expect(winterDay(-20)).toBe(dayOf(6, 21));
  });
  it('gives the published best tilts and turns them round south of the equator', () => {
    expect(bestByLatitude(48.1)).toMatchObject({ azimuth: 180 }); expect(bestByLatitude(-33.9)).toMatchObject({ azimuth: 0 });
    // Cities of the paper: within 4° of its table.
    for (const [lat, tilt] of [[48.14, 33], [50.94, 32], [27.72, 29], [-33.9, 30], [-26.2, 29], [-33.87, 31]] as const) expect(Math.abs(bestByLatitude(lat).tilt - tilt)).toBeLessThan(4);
    const [n, s] = [bestPlane(newSite(40, 0)), bestPlane(newSite(-40, 0))];
    expect(n.azimuth).toBe(180); expect(s.azimuth).toBe(0); expect(Math.abs(n.tilt - s.tilt)).toBeLessThan(4);
    expect(bestPlane(newSite(48, 11), 'dark').tilt).toBeGreaterThan(bestPlane(newSite(48, 11)).tilt + 10);
  });
  it('a horizontal plane gets what was entered', () => {
    const s = { ...newSite(48.1, 11.6), ghi: [32, 52, 93, 127, 158, 165, 173, 147, 104, 65, 36, 26] };
    expect(sum(onPlane(s, 0, 0))).toBeCloseTo(sum(s.ghi), -1);
    expect(shareOf(s, 30, 90)).toBeGreaterThan(0.78); expect(shareOf(s, 30, 90)).toBeLessThan(0.88);
    for (const lat of [-90, -70, 0, 70, 90]) expect(onPlane(newSite(lat, 0), 40, 0).every((v) => Number.isFinite(v) && v >= 0)).toBe(true);
  });
  it('reads climate data in the usual forms', () => {
    const v = [30, 50, 90, 120, 150, 160, 170, 140, 100, 60, 35, 25];
    expect(readClimate(v.join(' '))).toEqual(v); expect(readClimate(v.map((x) => `${x},5`).join('; '))).toEqual(v.map((x) => x + 0.5)); expect(readClimate(v.join(','))).toEqual(v); expect(readClimate(v.join(', '))).toEqual(v);
    expect(readClimate(JSON.stringify({ outputs: { monthly: [2019, 2020].flatMap((year, k) => v.map((x, m) => ({ year, month: m + 1, 'H(h)_m': x + k * 2 }))) } }))).toEqual(v.map((x) => x + 1));
    expect(readClimate(`Latitude: 48\n\nyear\tmonth\tH(h)_m\n${v.map((x, m) => `2020\t${['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'][m]}\t${x}`).join('\n')}`)).toEqual(v);
    expect(readClimate('1 2 3')).toBeNull(); expect(readClimate('abc')).toBeNull(); expect(readClimate('{')).toBeNull();
  });
});

describe('layout', () => {
  const clean = (d: Design, id: string) => solve(d).clashes.filter((c) => (c.a === id || c.b === id) && c.kind !== 'clearance');
  it('fills every roof type inside the edges without touching anything', () => {
    for (const type of ['gable', 'hip', 'halfhip', 'tent', 'mansard', 'mono', 'flat'] as const) {
      let d = at(type, 48, 11);
      d = addFitting(d, 'chimney', 'C', 5, 7)!.design;
      const laid = roofOf(d)!.slopes.map((s) => layOut(d, s.no, LAY, 'PV')).filter((x) => x !== null);
      expect(laid.length, type).toBeGreaterThan(0);
      const x = laid.reduce((a, b) => (b.count > a.count ? b : a));
      const s = roofOf(x.design)!.solar[0]!;
      expect(s.count, type).toBe(x.count); expect(s.slope, type).toBe(x.slope); expect(s.edge, type).toBeGreaterThanOrEqual(roofOf(d)!.roof.margin - 1e-6);
      expect(clean(x.design, x.field.id), type).toEqual([]);
      expect(d.building!.roof!.solar).toHaveLength(0); // the given design stays
    }
  });
  it('takes as many as wanted, keeps fields that are there and can replace them', () => {
    const d = at('gable', 48, 11);
    const all = layOut(d, 0, LAY, 'PV 1')!;
    const ten = layOut(d, 0, { ...LAY, max: 10 }, 'PV 1')!;
    expect(all.count).toBeGreaterThan(20); expect(ten.count).toBe(10); expect(roofOf(ten.design)!.solar[0]!.count).toBe(10);
    const more = layOut(ten.design, 0, LAY, 'PV 2')!;
    expect(more.count + 10).toBeLessThanOrEqual(all.count + 2); expect(clean(more.design, more.field.id)).toEqual([]);
    expect(layOut(ten.design, 0, { ...LAY, replace: true }, 'PV 2')!.design.building!.roof!.solar).toHaveLength(1);
    // A single place can be cleared and the field keeps the others.
    const one = editSolar(ten.design, ten.field.id, { skip: [0] })!;
    expect(roofOf(one)!.solar[0]!.count).toBe(ten.field.rows * ten.field.cols - 1);
  });
  it('racks turn to the equator and keep the distance of the shortest day of their hemisphere', () => {
    const [n, s] = [layOut(at('flat', 48, 11), 0, LAY, 'PV')!, layOut(at('flat', -34, 151), 0, LAY, 'PV')!];
    expect(n.azimuth).toBe(180); expect(s.azimuth).toBe(0);
    expect(s.field.rowGap).toBeLessThan(n.field.rowGap);
    for (const x of [n, s]) expect(solve(x.design).issues.some((i) => i.code === 'rowShade')).toBe(false);
    const r = roofOf(n.design)!;
    expect(noShade(n.field, r.roof, newSite(48, 11), 2)!).toBeGreaterThan(noShade(n.field, r.roof, newSite(48, 11))!);
    expect(noShade(n.field, r.roof, newSite(69, 19))).toBeNull(); // polar night
    expect(solve(editSolar(n.design, n.field.id, { rowGap: 0.2 })!).issues.some((i) => i.code === 'rowShade')).toBe(true);
    // Sun and shade use the direction of the plan: turned by 180° the other side is the sunny one.
    expect(layOut(at('flat', 48, 11, { north: 180 }), 0, LAY, 'PV')!.field.face).toBe(2);
  });
  it('a chimney shades the modules behind it, away from the sun', () => {
    const d = (() => { const a = addFitting(at('gable', 48, 11), 'chimney', 'C', 5, 7)!; return editFitting(a.design, a.id, { above: 2000, size: [800, 800] })!; })();
    const x = layOut(d, 0, LAY, 'PV')!;
    const loss = shadeOf(x.design, x.field.id);
    expect(loss).toHaveLength(x.count); expect(Math.max(...loss)).toBeGreaterThan(0.03); expect(Math.min(...loss)).toBeLessThan(0.01);
    const f = roofOf(x.design)!.solar[0]!;
    const worst = f.outlines[loss.indexOf(Math.max(...loss))]!.reduce((a, p) => a + p[1] / 4, 0);
    const c = roofOf(x.design)!.fittings[0]!.shape as { min: number[] };
    expect(worst).toBeLessThan(c.min[1]! + 0.4); // north of the chimney: further up in the plan
    const less = layOut(d, 0, { ...LAY, loss: 0.03 }, 'PV')!;
    expect(less.count).toBeLessThan(x.count); expect(Math.max(...shadeOf(less.design, less.field.id))).toBeLessThanOrEqual(0.03);
    const h = harvestOf(x.design, f, x.design.building!.site!);
    expect(h.yield!).toBeCloseTo((x.count * 440) / 1000 * h.sun * (1 - h.shade) * 0.8, 3);
  });
  it('the north slope is reported in the north and the south slope in the south', () => {
    const away = (lat: number, slope: number) => solve(layOut(at('gable', lat, 10), slope, LAY, 'PV')!.design).issues.some((i) => i.code === 'solarAway');
    expect([away(48, 0), away(48, 1), away(-34, 0), away(-34, 1)]).toEqual([false, true, true, false]);
  });
});

describe('strings', () => {
  const e: PvElectric = { ...ELECTRIC, voc: 39, vmp: 33, isc: 14, imp: 13, tcVoc: -0.25, tcVmp: -0.3, tMin: -15, tMax: 70, vMax: 1000, mppMin: 200, mppMax: 850, iMax: 15, mpps: 2, ac: 8 };
  it('limits follow the voltages in cold and heat', () => {
    // 39 V · (1 + 0.0025 · 40) = 42.9 V → 23 modules; 33 V · (1 + 0.003 · 40) = 36.96 V → 22; 33 · (1 − 0.135) = 28.5 V → 8.
    expect(limitsOf(e)).toMatchObject({ min: 8, max: 22, parallel: 1, missing: [] });
    expect(limitsOf(ELECTRIC)).toMatchObject({ min: null, max: null }); expect(limitsOf(ELECTRIC).missing.length).toBe(10);
  });
  it('every module is in exactly one string and directions are not mixed', () => {
    let d = at('gable', 48, 11, { electric: e });
    d = layOut(d, 0, LAY, 'PV 1')!.design; d = layOut(d, 1, { ...LAY, max: 12 }, 'PV 2')!.design;
    const s = stringsOf(d)!;
    const all = s.strings.flatMap((x) => x.modules.map((m) => `${m.field}/${m.cell}`));
    expect(new Set(all).size).toBe(all.length); expect(all.length).toBe(roofOf(d)!.solar.reduce((a, x) => a + x.count, 0));
    expect(s.strings.every((x) => x.state === 'ok' && new Set(x.modules.map((m) => m.field)).size === 1)).toBe(true);
    const long = stringsOf(editRoof(d, { electric: { ...e, perString: 24 } })!)!;
    expect(long.strings[0]!.state).toBe('high');
    expect(solve(editRoof(d, { electric: { ...e, perString: 24 } })!).issues.some((i) => i.code === 'stringHigh')).toBe(true);
  });
});
