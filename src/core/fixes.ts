import { boxes, type Box } from './arrange';
import type { Issue } from './checks';
import { cloneDesign, editFree } from './edit';
import { solve, type Solution } from './engine';
import type { Design } from './model';

/** A remedy the user can start from a finding. Nothing here runs by itself. */
export interface Fix { label: [string, string]; run: () => Design | null }

const up = (v: number) => Math.ceil(v * 10 - 1e-6) / 10;
const de = (v: number) => v.toFixed(1).replace('.', ',');

/** Closest place on the same level where a free product stands clear; null if the room has none. */
export function clearPlace(sol: Solution, id: string): Design | null {
  const { design: d, geo } = sol;
  const item = d.free?.find((x) => x.id === id);
  const all = boxes(d, geo);
  const own = all.get(id);
  if (!item || !own || d.building) return null;
  const others = [...all].filter(([k]) => k !== id).map(([, b]) => b);
  const gap = Math.max(0.1, d.rules.clearanceMm / 1000);
  const { room } = d;
  const clear = (b: Box) => b.min[0] >= 0 && b.min[1] >= 0 && b.max[0] <= room.length && b.max[1] <= room.width
    && others.every((o) => [0, 1, 2].some((k) => b.min[k]! >= o.max[k]! + gap || o.min[k]! >= b.max[k]! + gap));
  const spots: { x: number; y: number; far: number }[] = [];
  const at = (from: number, lo: number, hi: number, size: number) => { const l: number[] = []; for (let v = lo; v + size <= hi + 1e-9; v += 0.1) l.push(v - from); return l; };
  for (const dx of at(own.min[0], 0.05, room.length, own.max[0] - own.min[0])) for (const dy of at(own.min[1], 0.05, room.width, own.max[1] - own.min[1])) {
    const b: Box = { min: [own.min[0] + dx, own.min[1] + dy, own.min[2]], max: [own.max[0] + dx, own.max[1] + dy, own.max[2]] };
    if (clear(b)) spots.push({ x: item.x + dx, y: item.y + dy, far: Math.hypot(dx, dy) });
  }
  spots.sort((a, b) => a.far - b.far);
  const errors = (s: Solution) => s.issues.filter((i) => i.severity === 'error').length;
  // Boxes ignore pipes, so the real test has the last word.
  for (let i = 0, tried = 0; i < spots.length && tried < 10; i += Math.max(1, Math.floor(spots.length / 40)), tried++) {
    const next = editFree(d, id, { x: Math.round(spots[i]!.x * 1000) / 1000, y: Math.round(spots[i]!.y * 1000) / 1000 });
    const s = solve(next);
    if (errors(s) <= errors(sol) && !s.clashes.some((c) => (c.a === id || c.b === id) && (c.kind !== 'clearance' || c.hull))) return next;
  }
  return null;
}

/** What one click can do about a finding. */
export function fixOf(sol: Solution, i: Issue): Fix | null {
  const { design } = sol;
  const room = (patch: Partial<Design['room']>) => () => { const next = cloneDesign(design); next.room = { ...next.room, ...patch }; return next; };
  const need = up(Number(i.args.need));
  if (!design.building) {
    if (i.code === 'tooLong') return { label: [`Raum auf ${de(need)} m verlängern`, `Lengthen room to ${need.toFixed(1)} m`], run: room({ length: need }) };
    if (i.code === 'tooHigh') return { label: [`Raum auf ${de(need)} m erhöhen`, `Raise room to ${need.toFixed(1)} m`], run: room({ height: need }) };
    if (i.code === 'noAccess') return { label: [`Raum auf ${de(need)} m vertiefen`, `Deepen room to ${need.toFixed(1)} m`], run: room({ width: need }) };
    const free = ['clash', 'envelopes', 'outsideRoom', 'space'].includes(i.code) && [i.args.a, i.args.b, i.target].map(String).find((id) => design.free?.some((x) => x.id === id));
    if (free) return { label: ['An freie Stelle rücken', 'Move to a free place'], run: () => clearPlace(sol, free) };
  }
  return null;
}
