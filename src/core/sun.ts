/**
 * Position of the sun and irradiation of tilted planes, for both hemispheres. Pure geometry plus published models:
 * declination and equation of time after Spencer (1971), extraterrestrial radiation and tilted planes with the isotropic
 * sky of Liu and Jordan, monthly diffuse share after Erbs, Klein and Duffie (1982), hourly shares after Collares-Pereira
 * and Rabl (1979), all as in Duffie and Beckman, Solar Engineering of Thermal Processes.
 * The best tilt without own climate data is the fit of Jacobson and Jadhav, Solar Energy 169 (2018) 55–66.
 */
export interface Site {
  name: string;
  /** Degrees, north and east positive. */
  lat: number; lon: number;
  /** Offset of the clock from UTC, h. */
  utc: number;
  /** Global irradiation of a horizontal plane per month, kWh/m², January first. Null = not entered. */
  ghi: number[] | null;
  /** PV: share of the ideal yield that reaches the grid (performance ratio). */
  pr: number;
}
/** Clearness index used while no climate data are entered, and reflection of the ground. */
export const CLEARNESS = 0.45;
export const ALBEDO = 0.2;
export const newSite = (lat: number, lon: number, name = ''): Site => ({ name, lat, lon, utc: Math.round(lon / 15), ghi: null, pr: 0.8 });

const R = Math.PI / 180;
/** Days of the months, and the day of each month whose radiation is closest to the monthly mean (Klein 1977). */
export const DAYS = [31, 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31];
const MEAN = [17, 47, 75, 105, 135, 162, 198, 228, 258, 288, 318, 344];
export const dayOf = (month: number, day: number) => DAYS.slice(0, month - 1).reduce((a, v) => a + v, 0) + day;
/** Shortest day of the hemisphere: 21 December in the north, 21 June in the south. */
export const winterDay = (lat: number) => (lat < 0 ? dayOf(6, 21) : dayOf(12, 21));
export const summerDay = (lat: number) => winterDay(-(lat || 1));

const angle = (n: number) => (2 * Math.PI * (n - 1)) / 365;
/** Declination in degrees on day n of the year. */
export function declination(n: number): number {
  const b = angle(n);
  return (0.006918 - 0.399912 * Math.cos(b) + 0.070257 * Math.sin(b) - 0.006758 * Math.cos(2 * b) + 0.000907 * Math.sin(2 * b) - 0.002697 * Math.cos(3 * b) + 0.00148 * Math.sin(3 * b)) / R;
}
/** Equation of time in minutes. */
export function timeEquation(n: number): number {
  const b = angle(n);
  return 229.18 * (0.000075 + 0.001868 * Math.cos(b) - 0.032077 * Math.sin(b) - 0.014615 * Math.cos(2 * b) - 0.04089 * Math.sin(2 * b));
}
/** Clock time of solar noon, h. */
export const noonOf = (s: Pick<Site, 'lon' | 'utc'>, n: number) => 12 - timeEquation(n) / 60 - s.lon / 15 + s.utc;

export interface Sun { /** Above the horizon, degrees. */ height: number; /** Compass direction, 0 = north, 90 = east. */ azimuth: number }
/** Sun at an hour angle (degrees, morning negative). */
export function sunFrom(lat: number, n: number, hour: number): Sun {
  const [f, d, w] = [lat * R, declination(n) * R, hour * R];
  const up = Math.sin(f) * Math.sin(d) + Math.cos(f) * Math.cos(d) * Math.cos(w);
  const [east, north] = [-Math.cos(d) * Math.sin(w), Math.cos(f) * Math.sin(d) - Math.sin(f) * Math.cos(d) * Math.cos(w)];
  return { height: Math.asin(Math.max(-1, Math.min(1, up))) / R, azimuth: (Math.atan2(east, north) / R + 360) % 360 };
}
export const sunAt = (s: Pick<Site, 'lat' | 'lon' | 'utc'>, n: number, clock: number) => sunFrom(s.lat, n, (clock - noonOf(s, n)) * 15);
/** Half the length of the day as an hour angle: 0 in polar night, 180 in polar day. */
export const halfDay = (lat: number, n: number) => { const c = -Math.tan(lat * R) * Math.tan(declination(n) * R); return c >= 1 ? 0 : c <= -1 ? 180 : Math.acos(c) / R; };

/** Direction towards the equator, and the best yearly tilt from latitude alone. Below 10° rain no longer cleans the panels. */
export function bestByLatitude(lat: number): { tilt: number; azimuth: number } {
  const t = lat >= 0 ? 1.3793 + lat * (1.2011 + lat * (-0.014404 + lat * 0.000080509)) : -(-0.41657 + lat * (1.4216 + lat * (0.024051 + lat * 0.00021828)));
  return { tilt: Math.max(0, t), azimuth: lat >= 0 ? 180 : 0 };
}

interface Month { global: number; diffuse: number; sun: { rt: number; rd: number; height: number; azimuth: number }[] }
/** Horizontal radiation of the mean day of each month, split into hours. */
const months = new WeakMap<Site, Month[]>();
function monthsOf(s: Site): Month[] {
  let out = months.get(s);
  if (out) return out;
  out = MEAN.map((n, m): Month => {
    const [f, d] = [s.lat * R, declination(n) * R];
    const ws = halfDay(s.lat, n) * R;
    if (!ws) return { global: 0, diffuse: 0, sun: [] };
    const outside = (24 / Math.PI) * 1.367 * (1 + 0.033 * Math.cos((2 * Math.PI * n) / 365)) * (Math.cos(f) * Math.cos(d) * Math.sin(ws) + ws * Math.sin(f) * Math.sin(d));
    const global = s.ghi ? s.ghi[m]! / DAYS[m]! : CLEARNESS * outside;
    const kt = Math.min(0.8, Math.max(0.3, outside > 0 ? global / outside : 0.3));
    const share = Math.min(1, ws <= 81.4 * R ? 1.391 - 3.56 * kt + 4.189 * kt ** 2 - 2.137 * kt ** 3 : 1.311 - 3.022 * kt + 3.427 * kt ** 2 - 1.821 * kt ** 3);
    // Shares of the day in steps of half an hour, scaled so that they add up to one.
    const N = Math.max(8, Math.ceil((2 * ws) / (7.5 * R)));
    const [a, b] = [0.409 + 0.5016 * Math.sin(ws - 60 * R), 0.6609 - 0.4767 * Math.sin(ws - 60 * R)];
    const sun = Array.from({ length: N }, (_, k) => { const w = -ws + ((k + 0.5) * 2 * ws) / N; const rd = Math.cos(w) - Math.cos(ws); return { rd, rt: Math.max(0, (a + b * Math.cos(w)) * rd), ...sunFrom(s.lat, n, w / R) }; });
    const [t, u] = [sun.reduce((x, v) => x + v.rt, 0), sun.reduce((x, v) => x + v.rd, 0)];
    for (const v of sun) { v.rt /= t; v.rd /= u; }
    return { global, diffuse: global * share, sun };
  });
  months.set(s, out);
  return out;
}
/** Cosine of the angle between sun and plane; negative = behind it. */
export const incidence = (sun: Sun, tilt: number, azimuth: number) => Math.sin(sun.height * R) * Math.cos(tilt * R) + Math.cos(sun.height * R) * Math.sin(tilt * R) * Math.cos((sun.azimuth - azimuth) * R);
/** Irradiation of a tilted plane per month, kWh/m². `lit` = share of the direct sun that reaches it. */
export function onPlane(s: Site, tilt: number, azimuth: number, lit?: (sun: Sun) => number): number[] {
  return monthsOf(s).map((m, k) => {
    let beam = 0;
    for (const v of m.sun) {
      const high = Math.sin(v.height * R);
      const c = incidence(v, tilt, azimuth);
      // A low sun would divide by almost nothing: below 3° it counts as if it stood at 3°.
      if (c > 0 && high > 0) beam += Math.max(0, v.rt * m.global - v.rd * m.diffuse) * (c / Math.max(high, 0.0523)) * (lit ? lit(v) : 1);
    }
    const t = tilt * R;
    return DAYS[k]! * (beam + (m.diffuse * (1 + Math.cos(t))) / 2 + (m.global * ALBEDO * (1 - Math.cos(t))) / 2);
  });
}
export const sum = (v: readonly number[]) => v.reduce((a, x) => a + x, 0);
/** Months of the darker half of the year. */
export const darkHalf = (lat: number) => (lat < 0 ? [3, 4, 5, 6, 7, 8] : [0, 1, 2, 9, 10, 11]);

export interface Best { tilt: number; azimuth: number; total: number }
const found = new WeakMap<Site, Record<string, Best>>();
/** Plane with the highest irradiation in the year, or in the darker half of it. Searched, not assumed to face the equator. */
export function bestPlane(s: Site, part: 'year' | 'dark' = 'year'): Best {
  let own = found.get(s);
  if (!own) found.set(s, (own = {}));
  if (own[part]) return own[part];
  const take = darkHalf(s.lat);
  const value = (t: number, a: number) => { const m = onPlane(s, t, a); return part === 'year' ? sum(m) : take.reduce((x, k) => x + m[k]!, 0); };
  let best: Best = { tilt: 0, azimuth: s.lat < 0 ? 0 : 180, total: value(0, 0) };
  const start = s.lat < 0 ? 0 : 180;
  for (const step of [10, 2, 1]) {
    const c = best;
    const tilts = step === 10 ? [10, 20, 30, 40, 50, 60, 70, 80, 90] : [-4, -3, -2, -1, 0, 1, 2, 3, 4].map((k) => c.tilt + k * step);
    // Close to the equator the better side is not the one of the hemisphere.
    const ways = step === 10 ? [start, start + 180] : [-2, -1, 0, 1, 2].map((k) => c.azimuth + k * step);
    for (const t of tilts) for (const a of ways) if (t >= 0 && t <= 90) { const v = value(t, a); if (v > best.total + 1e-9) best = { tilt: t, azimuth: (a + 360) % 360, total: v }; }
  }
  return (own[part] = best);
}
/** Irradiation of a plane as a share of the best plane. */
export const shareOf = (s: Site, tilt: number, azimuth: number) => sum(onPlane(s, tilt, azimuth)) / bestPlane(s).total;

/** Yearly tilt to aim for: from the entered climate data, otherwise from latitude. */
export function advice(s: Site): { tilt: number; azimuth: number; basis: 'climate' | 'latitude' } {
  if (!s.ghi) return { ...bestByLatitude(s.lat), basis: 'latitude' };
  const b = bestPlane(s);
  return { tilt: b.tilt, azimuth: b.azimuth, basis: 'climate' };
}

/** Free horizontal distance behind a row of height h (m) so that it throws no shadow on the next one with this sun. Null while the sun is too low or behind the rows. */
export function rowGapFor(h: number, sun: Sun, azimuth: number): number | null {
  if (sun.height <= 1) return null;
  const along = Math.cos((sun.azimuth - azimuth) * R);
  return along <= 0 ? null : (h * along) / Math.tan(sun.height * R);
}

/** Twelve monthly values from a text: twelve numbers, or a file of PVGIS with monthly radiation (JSON or CSV), averaged over its years. */
export function readClimate(text: string): number[] | null {
  const mean = (list: [number, number][]) => { const v = DAYS.map((_, m) => list.filter((x) => x[0] === m + 1).map((x) => x[1])); return v.every((x) => x.length) ? v.map((x) => sum(x) / x.length) : null; };
  const fine = (v: number[] | null) => (v && v.length === 12 && v.every((x) => Number.isFinite(x) && x >= 0 && x <= 400) && sum(v) >= 300 && sum(v) <= 3500 ? v.map((x) => Math.round(x * 10) / 10) : null);
  if (/^\s*\{/.test(text)) {
    try { const m = JSON.parse(text)?.outputs?.monthly; return Array.isArray(m) ? fine(mean(m.map((x) => [Number(x.month), Number(x['H(h)_m'])] as [number, number]))) : null; } catch { return null; }
  }
  const lines = text.split(/\r?\n/);
  const head = lines.findIndex((l) => l.includes('H(h)_m') && /month/i.test(l) && l.split(/[\t,;]+/).length > 2);
  if (head >= 0) {
    const cells = (l: string) => l.trim().split(/[\t,;]+/).map((x) => x.trim());
    const h = cells(lines[head]!); const [m, v] = [h.findIndex((x) => /^month$/i.test(x)), h.indexOf('H(h)_m')];
    const name = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec'];
    return fine(mean(lines.slice(head + 1).map(cells).filter((c) => c.length === h.length).map((c) => [name.indexOf(c[m]!.slice(0, 3).toLowerCase()) + 1 || Number(c[m]), Number(c[v])] as [number, number])));
  }
  // Numbers one by one: a comma is a decimal comma when semicolons, spaces or line breaks separate the values.
  const t = text.trim();
  const parts = /[;\s]/.test(t.replace(/,\s+/g, ',')) ? t.split(/[;\s]+/) : t.split(',');
  return fine(parts.filter(Boolean).map((x) => Number(x.replace(/,$/, '').replace(',', '.'))));
}
