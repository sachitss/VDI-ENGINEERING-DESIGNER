import type { Design, PvElectric } from './model';
import { roofOf } from './roof';

/** Strings of the PV fields: modules of one direction and tilt in series, sized from the voltages of module and inverter. */
export const ELECTRIC: PvElectric = { voc: null, vmp: null, isc: null, imp: null, tcVoc: null, tcVmp: null, tMin: -10, tMax: 70, vMax: null, mppMin: null, mppMax: null, iMax: null, mpps: null, ac: null, perString: null };

export interface StringLimits {
  /** Fewest and most modules in series; null while data are missing. */
  min: number | null; max: number | null;
  /** Strings in parallel that one MPP input carries. */
  parallel: number | null;
  missing: ('voc' | 'vmp' | 'imp' | 'tcVoc' | 'tcVmp' | 'vMax' | 'mppMin' | 'mppMax' | 'iMax' | 'mpps')[];
}
const at = (v: number, tc: number, t: number) => v * (1 + (tc / 100) * (t - 25));

export function limitsOf(e: PvElectric): StringLimits {
  const missing = (['voc', 'vmp', 'imp', 'tcVoc', 'tcVmp', 'vMax', 'mppMin', 'mppMax', 'iMax', 'mpps'] as const).filter((k) => e[k] === null);
  // Cold: open-circuit voltage below the limit, MPP voltage inside the range. Hot: MPP voltage still inside the range.
  const cold = e.voc !== null && e.tcVoc !== null && e.vMax !== null ? Math.floor(e.vMax / at(e.voc, e.tcVoc, e.tMin) + 1e-9) : null;
  const top = e.vmp !== null && e.tcVmp !== null && e.mppMax !== null ? Math.floor(e.mppMax / at(e.vmp, e.tcVmp, e.tMin) + 1e-9) : null;
  const min = e.vmp !== null && e.tcVmp !== null && e.mppMin !== null ? Math.ceil(e.mppMin / at(e.vmp, e.tcVmp, e.tMax) - 1e-9) : null;
  return { min, max: cold === null ? null : top === null ? cold : Math.min(cold, top), parallel: e.imp !== null && e.iMax !== null && e.imp > 0 ? Math.floor(e.iMax / e.imp + 1e-9) : null, missing };
}

export interface PvString { no: number; group: number; modules: { field: string; cell: number; /** Position in the list of modules of the field. */ index: number }[]; tilt: number; azimuth: number; /** Highest open-circuit voltage and lowest MPP voltage, V. */ vMax: number | null; vMin: number | null; state: 'ok' | 'high' | 'low' | 'unknown' }
export interface Strings { strings: PvString[]; limits: StringLimits; /** Groups of modules that no allowed length divides without rest. */ uneven: { group: number; modules: number; lengths: number[] }[]; kwp: number | null; e: PvElectric }

/** Splits n modules into strings as equal as possible. */
function split(n: number, want: number | null, max: number | null): number[] {
  const upper = want ?? max;
  if (!upper || upper < 1) return [n];
  // Fewest strings that respect the upper limit; a set length stays, the rest makes a shorter string.
  const k = Math.ceil(n / upper);
  if (want !== null) return Array.from({ length: k }, (_, i) => (i < k - 1 ? want : n - want * (k - 1)));
  return Array.from({ length: k }, (_, i) => Math.floor(n / k) + (i < n % k ? 1 : 0));
}

export function stringsOf(d: Design): Strings | null {
  const r = roofOf(d);
  const pv = r?.solar.filter((x) => x.field.kind === 'pv' && x.count) ?? [];
  if (!r || !pv.length) return null;
  const e = { ...ELECTRIC, ...r.roof.electric };
  const limits = limitsOf(e);
  const groups = new Map<string, typeof pv>();
  for (const x of pv) { const k = [Math.round(x.tilt), Math.round(x.azimuth), x.field.rated, ...x.field.size].join('|'); groups.set(k, [...(groups.get(k) ?? []), x]); }
  const strings: PvString[] = [];
  const uneven: Strings['uneven'] = [];
  [...groups.values()].forEach((own, g) => {
    // Row by row, every second row backwards, so that the cable stays short.
    const list = own.flatMap((x) => { const rows = new Map<number, { field: string; cell: number; index: number }[]>(); x.cells.forEach((cell, index) => { const k = Math.floor(cell / Math.round(x.field.cols)); rows.set(k, [...(rows.get(k) ?? []), { field: x.field.id, cell, index }]); }); return [...rows.values()].flatMap((q, i) => (i % 2 ? [...q].reverse() : q)); });
    const lengths = split(list.length, e.perString, limits.max);
    if (new Set(lengths).size > 1) uneven.push({ group: g + 1, modules: list.length, lengths });
    let from = 0;
    for (const n of lengths) {
      const vMax = e.voc !== null && e.tcVoc !== null ? n * at(e.voc, e.tcVoc, e.tMin) : null;
      const vMin = e.vmp !== null && e.tcVmp !== null ? n * at(e.vmp, e.tcVmp, e.tMax) : null;
      strings.push({ no: strings.length + 1, group: g + 1, modules: list.slice(from, from + n), tilt: own[0]!.tilt, azimuth: own[0]!.azimuth, vMax, vMin, state: limits.max !== null && n > limits.max ? 'high' : limits.min !== null && n < limits.min ? 'low' : limits.max === null || limits.min === null ? 'unknown' : 'ok' });
      from += n;
    }
  });
  const known = pv.every((x) => x.field.rated !== null);
  return { strings, limits, uneven, e, kwp: known ? pv.reduce((a, x) => a + (x.count * x.field.rated!) / 1000, 0) : null };
}
