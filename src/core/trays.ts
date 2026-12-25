import type { Circuit, ElectricResult } from './electric';
import { roomAt } from './building';
import type { Building, Fixture, ServiceRun, TrayType } from './model';
import type { Pair } from './systems';

/** Cable trays: builds, sizes, and how full they get with the cables of the project. */
export const TRAYS: Record<TrayType, { name: Pair; ifc: string }> = {
  perforated: { name: ['Kabelrinne, gelocht', 'Cable tray, perforated'], ifc: '.CABLETRAYSEGMENT.' },
  ladder: { name: ['Kabelleiter', 'Cable ladder'], ifc: '.CABLELADDERSEGMENT.' },
  mesh: { name: ['Gitterrinne', 'Wire mesh tray'], ifc: '.CABLETRAYSEGMENT.' },
  trunking: { name: ['Kabelkanal mit Deckel', 'Cable trunking with lid'], ifc: '.CABLETRUNKINGSEGMENT.' },
};
export const TRAY_TYPES = Object.keys(TRAYS) as TrayType[];
export const TRAY_WIDTHS = [100, 150, 200, 300, 400, 500, 600] as const;
export const TRAY_HEIGHTS = [35, 60, 85, 110] as const;
export const trayOf = (x: Pick<ServiceRun, 'tray'>): TrayType => x.tray ?? 'perforated';

/** Outer diameters of usual cables, mm, by cores and mm². Own planning values, not data of a maker. */
const OD: Record<3 | 5, [mm2: number, d: number][]> = { 3: [[1.5, 9], [2.5, 10], [4, 11.5], [6, 13], [10, 16], [16, 19]], 5: [[1.5, 10.5], [2.5, 12], [4, 14], [6, 15.5], [10, 19], [16, 22.5], [25, 27], [35, 30], [50, 35], [70, 40], [95, 46]] };
const odOf = (c: Pick<Circuit, 'phases' | 'mm2'>): number => { const l = OD[c.phases === 3 ? 5 : 3]; return (l.find(([a]) => a >= c.mm2) ?? l[l.length - 1]!)[1]; };
const OD_NET = { data: 8, auto: 6.6, alarm: 6.6, fire: 6.6 } as const;

/** Parts of the alarm systems on common ring lines, and how many one ring takes. Own planning value. */
const RING = new Set<Fixture['kind']>(['fireDetector', 'callPoint', 'siren']);
const RING_PARTS = 60;

export interface TrayLoad { cables: number; /** Squares of the cable diameters together, mm². */ area: number; percent: number; /** Narrowest width that keeps the limit; null = none does. */ width: number | null }
/**
 * Cables of the busiest section: all circuits and lines of the storey whose board or cabinet lies on one side of it and whose
 * last part lies on the other. Each tray takes the cables of its kind; nothing here is a cable routing.
 */
export function trayLoads(b: Building, r: ElectricResult | null, limit: number): Map<string, TrayLoad> {
  const out = new Map<string, TrayLoad>();
  if (!r) return out;
  type Line = { from: Fixture; to: Fixture; d: number; power: boolean; ring?: boolean };
  const no = new Map(b.storeys.map((s, i) => [s.id, i]));
  const lines: Line[] = [
    ...r.circuits.flatMap((c): Line[] => c.parts.length ? [{ from: c.board, to: c.parts.reduce((m, x) => (Math.hypot(x.x - c.board.x, x.y - c.board.y) + (x.storey === c.board.storey ? 0 : 999) > Math.hypot(m.x - c.board.x, m.y - c.board.y) + (m.storey === c.board.storey ? 0 : 999) ? x : m)), d: odOf(c), power: true }] : []),
    ...r.links.map((l): Line => ({ from: l.hub, to: l.part, d: OD_NET[l.net], power: false, ring: RING.has(l.part.kind) })),
  ];
  const byStorey = new Map<string, Line[]>();
  const add = (s: string, l: Line) => { const q = byStorey.get(s); if (q) q.push(l); else byStorey.set(s, [l]); };
  for (const l of lines) { add(l.from.storey, l); if (l.to.storey !== l.from.storey) add(l.to.storey, l); }
  for (const x of b.services?.runs ?? []) {
    if (x.shape !== 'tray') continue;
    const s = b.storeys.find((q) => q.id === x.storey);
    if (!s) continue;
    const power = x.sys !== 'IT' && x.sys !== 'GA';
    let best = { cables: 0, area: 0 };
    const take = (all: Line[]) => {
      // Alarm parts sit on ring lines: each ring passes a section there and back.
      const rings = all.filter((l) => l.ring);
      const list = [...all.filter((l) => !l.ring), ...rings.slice(0, 2 * Math.ceil(rings.length / RING_PARTS))];
      const area = list.reduce((m, l) => m + l.d ** 2, 0);
      if (area > best.area) best = { cables: list.length, area };
    };
    x.pts.slice(1).forEach((q, i) => {
      const p = x.pts[i]!;
      if (Math.abs(q[2] - p[2]) > 1) {
        // A riser: lines that pass from the storeys below to those above.
        const at = no.get(x.storey)!;
        for (let k = at; k < b.storeys.length; k++) take(lines.filter((l) => l.power === power && Math.min(no.get(l.from.storey) ?? k, no.get(l.to.storey) ?? k) <= k && Math.max(no.get(l.from.storey) ?? k, no.get(l.to.storey) ?? k) > k));
        return;
      }
      const k = Math.abs(q[0] - p[0]) >= Math.abs(q[1] - p[1]) ? 'x' as const : 'y' as const;
      const [lo, hi] = [Math.min(p[k === 'x' ? 0 : 1], q[k === 'x' ? 0 : 1]), Math.max(p[k === 'x' ? 0 : 1], q[k === 'x' ? 0 : 1])];
      const mine = (byStorey.get(x.storey) ?? []).filter((l) => l.power === power && l.from.storey === x.storey && l.to.storey === x.storey && roomAt(s, l.from.x, l.from.y) !== roomAt(s, l.to.x, l.to.y));
      // A short piece between the board and the corridor carries them all.
      if (hi - lo < 4) { take(mine); return; }
      for (let u = lo + 0.5; u < hi; u += 1) take(mine.filter((l) => (l.from[k] - u) * (l.to[k] - u) < 0));
    });
    const width = TRAY_WIDTHS.find((w) => (best.area / (w * x.size[1])) * 100 <= limit) ?? null;
    out.set(x.id, { ...best, percent: (best.area / (x.size[0] * x.size[1])) * 100, width });
  }
  return out;
}
