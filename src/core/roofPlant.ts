import { frameOf, outdoorOnRoof, ROOF_ID, storeyNo } from './building';
import { cloneDesign } from './edit';
import { FIXTURES } from './fixtures';
import { acOnRoof, acSpace, acSystems, type AcLeft } from './roomAc';
import type { Design, Fixture, P3 } from './model';
import { addSolar, editSolar, MODULE, roofOf } from './roof';
import { planRisers, ROOF_DUCT } from './servicesPlan';
import { newLoop, setLoop, tanksOf } from './solarLoop';
import { uid } from './template';

/** Free way between equipment on a roof, m: an own starting value, the safety plan of the building decides. */
export const WALK = 0.9;
/** Distance of equipment to the edge of the roof, m. An own starting value. */
const EDGE = 1.3;
/** Smallest roof for the automatic layout, m. On smaller ones everything can be placed by hand. */
export const ROOF_LEAST = [24, 12] as const;
export interface RoofParts { units: boolean; air: boolean; ac?: boolean; pv: boolean; thermal: boolean }
export type RoofLeft = 'roofSmall' | 'roofNoUnits' | 'roofNoDucts' | 'roofNoTank' | 'roofFull' | AcLeft;

/**
 * Lays out the equipment of a flat roof: shaft head over the risers, air handling unit beside it, heat pumps in one row, collectors
 * and PV on what is left, with walkways between them. A first draft; statics, wind and noise are not part of it.
 */
export function roofPlant(design: Design, lang: 'de' | 'en', o: RoofParts): { design: Design; left: RoofLeft[] } {
  let d = cloneDesign(design);
  const b = d.building;
  const left: RoofLeft[] = [];
  if (!b?.roof || b.roof.type !== 'flat' || b.length < ROOF_LEAST[0] || b.width < ROOF_LEAST[1]) return { design, left: ['roofSmall'] };
  const t = (de: string, en: string) => (lang === 'de' ? de : en);
  const [L, W] = [b.length, b.width];
  const shaft = b.shaft ?? (b.shaft = { x: Math.round(L * 0.62 * 10) / 10, y: 2.6 });
  const top = b.storeys.length;
  const fixtures = (b.fixtures ??= []);

  // ---- Shaft head over all risers that reach the roof ----
  const { levels } = frameOf(b);
  const risers = (b.services?.runs ?? []).filter((x) => x.shape === 'duct' && x.pts.some((p, i) => i && Math.abs(p[2] - x.pts[i - 1]![2]) > 4));
  const mains = (sys: string) => (b.services?.runs ?? []).some((x) => x.sys === sys && x.shape === 'duct' && storeyNo(b, x.storey) === top - 1);
  const ducts = o.air && risers.length > 1 && mains('ZUL') && mains('ABL');
  if (o.air && !ducts) left.push('roofNoDucts');
  // Refrigerant pipes come up beside the ducts; without ducts the shaft head has to reach over them.
  const cold = ducts || o.ac === false ? [] : acOnRoof(d, lang, 0, 0).design.building!.services?.runs.filter((x) => x.hang === false && (x.sys === 'KMS' || x.sys === 'KMF')) ?? [];
  const spots = [...cold.map((x) => x.pts[0]!).flatMap((p) => [[p[0] - 0.25, p[1] - 0.25], [p[0] + 0.25, p[1] + 0.25]]), [shaft.x - 0.2, shaft.y - 0.7], [shaft.x + 0.9, shaft.y + 0.3], ...(ducts ? risers.flatMap((x) => x.pts.slice(0, 1).flatMap((p) => [[p[0] - 0.75, p[1] - 0.5], [p[0] + 0.75, p[1] + 0.5]])) : [])];
  const [hx0, hy0, hx1, hy1] = [Math.min(...spots.map((p) => p[0]!)), Math.max(0.1, Math.min(...spots.map((p) => p[1]!))), Math.max(...spots.map((p) => p[0]!)), Math.max(...spots.map((p) => p[1]!))];
  if (!b.roof.fittings.some((x) => x.kind === 'shaft')) b.roof.fittings.push({ id: uid('rf'), kind: 'shaft', name: t('Schachtkopf', 'Shaft head'), x: r2((hx0 + hx1) / 2), y: r2((hy0 + hy1) / 2), size: [Math.round((hx1 - hx0) * 1000), Math.round((hy1 - hy0) * 1000)], above: 2100, trim: true });

  // ---- Air handling unit on the south side of the shaft head, with openings at both ends ----
  let edge = hx1;
  let west = hx0;
  if (ducts && !fixtures.some((x) => x.kind === 'airUnit' && x.storey === ROOF_ID)) {
    const size: P3 = [6400, 2100, 2300];
    const mid = risers.reduce((s, x) => s + x.pts[0]![0], 0) / risers.length;
    const unit: Fixture = { id: uid('fx'), kind: 'airUnit', name: t('RLT-Dachgerät', 'Roof air handling unit'), storey: ROOF_ID, x: r2(mid), y: r2(hy1 + WALK + 1.05), turns: 0, size };
    fixtures.push(unit);
    for (const [k, de, en] of [[-1, 'Außenluft', 'Outdoor air'], [1, 'Fortluft', 'Exhaust air']] as const) fixtures.push({ id: uid('fx'), kind: 'airGrille', name: t(`Wetterschutzhaube ${de}`, `Weather hood ${en.toLowerCase()}`), storey: ROOF_ID, x: r2(unit.x + k * (3.2 + 0.18)), y: unit.y, turns: 1, z: ROOF_DUCT, size: [1500, 300, 1100] });
    b.services!.runs = b.services!.runs.filter((x) => !risers.includes(x));
    d = planRisers(d, lang, 'air')?.design ?? d;
    edge = Math.max(edge, unit.x + 3.55); west = Math.min(west, unit.x - 3.55);
  }

  // ---- Outdoor units of the room AC south of the air handling unit, their pipes on its west side ----
  const systems = o.ac === false ? [] : acSystems(d.building!);
  if (systems.length) {
    const south = ducts ? hy1 + WALK + 2.1 : hy1;
    const r = acOnRoof(d, lang, west + 0.1, south);
    d = r.design;
    left.push(...r.left);
    const { w, h } = acSpace(systems.length);
    edge = Math.max(edge, west + 0.1 + w);
    if (south + h > W - EDGE + 0.2) left.push('roofFull');
  }
  void levels;

  // ---- Heat pumps in one row at the south edge, air outlet to the edge ----
  const n = Math.max(1, d.plant.units ?? 1);
  let free = L - EDGE;
  if (o.units) {
    const place = { x: r2(L - EDGE - 1.2), y: r2(W - 3.4), turns: 0 as const };
    const made = d.building!.outdoor?.roof ? d : outdoorOnRoof(d, true, place);
    if (made) d = made; else left.push('roofNoUnits');
    free = place.x + 0.8;
    if (made && place.x - n * 1.9 < edge) left.push('roofFull');
  }

  // ---- Collectors in the north-east, PV on the rest ----
  const walks: { x: number; y: number; l: number; w: number }[] = [];
  const back = W - 3.4 - 1.4;
  const east = edge + WALK + 0.4;
  const field = (kind: 'pv' | 'thermal', name: string, x0: number, y0: number, x1: number, y1: number, upright: boolean, most = 99) => {
    const first = addSolar(d, kind, name, (x0 + x1) / 2, (y0 + y1) / 2, { rows: 1, cols: 1, upright });
    if (!first) return 0;
    const q = roofOf(first.design)!.solar.find((x) => x.field.id === first.id)!;
    const [len, wide] = MODULE[kind].size.map((v) => v / 1000) as [number, number, number];
    const [w, h] = upright ? [wide, len] : [len, wide];
    const gap = MODULE[kind].gap / 1000;
    const deep = h * Math.cos((q.field.tilt * Math.PI) / 180);
    const cols = Math.min(most, Math.floor((x1 - x0 + gap) / (w + gap)));
    const rows = Math.min(kind === 'thermal' ? 1 : 99, Math.floor((y1 - y0 + q.field.rowGap) / (deep + q.field.rowGap)));
    if (cols < 1 || rows < 1) { left.push('roofFull'); return 0; }
    // The first field stands at the edge of its area, so that the walkway beside it keeps its width.
    d = editSolar(first.design, first.id, { rows, cols, x: r2(kind === 'thermal' ? x0 + (cols * (w + gap) - gap) / 2 : (x0 + x1) / 2) }) ?? d;
    return cols * rows;
  };
  let hot = 0;
  if (o.thermal) {
    const tank = tanksOf(d)[0];
    if (!tank) left.push('roofNoTank');
    else { hot = field('thermal', t('Kollektoren', 'Collectors'), Math.max(east, L - EDGE - 9.9), 1.6, L - EDGE, 3.6, true, 8); if (hot) d = setLoop(d, newLoop(tank.id)) ?? d; }
  }
  if (o.pv) {
    const x1 = west - WALK - 0.8;
    const mid = W / 2;
    if (x1 - EDGE > 4) {
      field('pv', t('PV Nordwest', 'PV north-west'), EDGE, EDGE, x1, mid - WALK / 2, false);
      field('pv', t('PV Südwest', 'PV south-west'), EDGE, mid + WALK / 2, x1, W - EDGE, false);
      walks.push({ x: EDGE, y: r2(mid - WALK / 2 + 0.05), l: r2(x1 - EDGE), w: r2(WALK - 0.1) }, { x: r2(x1 + 0.05), y: EDGE, l: r2(WALK - 0.1), w: r2(W - 2 * EDGE) });
    }
    const y0 = hot ? 3.6 + 1.2 : EDGE;
    if (back - 0.6 - y0 > 1.2 && free - east > 4) field('pv', t('PV Ost', 'PV east'), Math.max(east, L - EDGE - 10.7), y0, L - EDGE, back - 0.7, false);
  }
  walks.push({ x: r2(edge + 0.15), y: EDGE, l: r2(WALK - 0.1), w: r2(W - 2 * EDGE) });
  if (hot) walks.push({ x: r2(edge + 0.15 + WALK - 0.1), y: 3.75, l: r2(L - EDGE - edge - 0.05 - WALK), w: 0.8 });
  d.building!.roof!.walks = walks;
  // One inverter in the technical room of the top storey takes the direct current of all fields.
  const rooms = d.building!.storeys[top - 1]!.rooms.filter((r) => r.use === 'electric');
  if (o.pv && rooms[0] && !d.building!.fixtures!.some((x) => x.kind === 'inverter')) d.building!.fixtures!.push({ id: uid('fx'), kind: 'inverter', name: FIXTURES.inverter.name[lang === 'de' ? 0 : 1], storey: d.building!.storeys[top - 1]!.id, x: r2(rooms[0].x + rooms[0].l - 0.06 - 0.12), y: r2(rooms[0].y + 2.6), turns: 1, z: 1.5 });
  return { design: d, left: [...new Set(left)] };
}
const r2 = (v: number) => Math.round(v * 100) / 100;
