import type { Material } from './model';

export interface PipeSize { dn: number; od: number; wall: number; id: number }
const s = (dn: number, od: number, wall: number): PipeSize => ({ dn, od, wall, id: od - 2 * wall });

/** Dimensions in mm. Steel: EN 10255 medium series to DN 150, then EN 10220 normal walls. Copper: EN 1057. */
export const PIPE_SIZES: Record<Material, PipeSize[]> = {
  steel: [
    s(10, 17.2, 2.3), s(15, 21.3, 2.6), s(20, 26.9, 2.6), s(25, 33.7, 3.2), s(32, 42.4, 3.2), s(40, 48.3, 3.2),
    s(50, 60.3, 3.6), s(65, 76.1, 3.6), s(80, 88.9, 4.0), s(100, 114.3, 4.5), s(125, 139.7, 5.0), s(150, 165.1, 5.0),
    s(200, 219.1, 6.3), s(250, 273.0, 6.3), s(300, 323.9, 7.1),
  ],
  copper: [
    s(10, 12, 1), s(12, 15, 1), s(15, 18, 1), s(20, 22, 1), s(25, 28, 1.5), s(32, 35, 1.5), s(40, 42, 1.5),
    s(50, 54, 2), s(65, 76.1, 2), s(80, 88.9, 2), s(100, 108, 2.5),
  ],
};

/** Absolute roughness in mm. */
export const ROUGHNESS: Record<Material, number> = { steel: 0.045, copper: 0.0015 };
/** Density of the pipe wall in kg/m³. */
export const PIPE_DENSITY: Record<Material, number> = { steel: 7850, copper: 8940 };
export const PIPE_STANDARD: Record<Material, string> = { steel: 'EN 10255 / EN 10220', copper: 'EN 1057' };

export function sizeByDn(m: Material, dn: number): PipeSize {
  const list = PIPE_SIZES[m];
  return list.find((p) => p.dn >= dn) ?? list[list.length - 1]!;
}

const pick = (table: Record<number, number>, dn: number): number => {
  const keys = Object.keys(table).map(Number).sort((a, b) => a - b);
  return table[keys.find((k) => k >= dn) ?? keys[keys.length - 1]!]!;
};

/** Face-to-face lengths in mm for flanged valves, EN 558 series 1 (globe valves, strainers, control valves). */
const F2F_1 = { 15: 130, 20: 150, 25: 160, 32: 180, 40: 200, 50: 230, 65: 290, 80: 310, 100: 350, 125: 400, 150: 480, 200: 600, 250: 730, 300: 850 };
/** EN 558 series 14 (short gate valves, ball valves). */
const F2F_14 = { 15: 115, 20: 120, 25: 125, 32: 130, 40: 140, 50: 150, 65: 170, 80: 180, 100: 190, 125: 200, 150: 210, 200: 230, 250: 250, 300: 270 };
/** Flange outside diameters in mm, EN 1092-1 PN 16. */
const FLANGE = { 10: 90, 15: 95, 20: 105, 25: 115, 32: 140, 40: 150, 50: 165, 65: 185, 80: 200, 100: 220, 125: 250, 150: 285, 200: 340, 250: 405, 300: 460 };

export const faceToFace = (dn: number, series: 1 | 14): number => pick(series === 1 ? F2F_1 : F2F_14, dn);
export const flangeOd = (dn: number): number => pick(FLANGE, dn);

/** Common kvs graduation of control valves in m³/h (R10-based). */
export const KVS_SERIES = [0.4, 0.63, 1, 1.6, 2.5, 4, 6.3, 10, 16, 25, 40, 63, 100, 160, 250, 400, 630];
