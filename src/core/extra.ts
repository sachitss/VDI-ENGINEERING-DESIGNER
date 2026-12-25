import type { AnyShape, P2 } from './solid';
import type { Vec3 } from './geometry';
import { materialType, objectColour, objectType, type MaterialId } from './objects';
import { system, type Library, type Pair } from './systems';

/**
 * One description for everything that stands in the building beside the heating plant: stairs, the solar circuit,
 * electrical devices and more. The plan, the 3D view, the clash test, the lists and all exports read the same entries.
 */
export type Trade = 'opening' | 'stair' | 'solar' | 'power' | 'auto' | 'safe' | 'data' | 'garage' | 'link' | 'fire' | 'air' | 'water' | 'tray' | 'hanger' | 'office' | 'escape';
/** Symbol in the floor plan, in building coordinates. */
export type Mark =
  | { t: 'poly'; pts: P2[]; close?: boolean; fill?: boolean; dash?: boolean; width?: number; /** System that gives the colour. */ sys?: string }
  | { t: 'circle'; c: P2; r: number; fill?: boolean }
  | { t: 'text'; at: P2; text: string; size: number };

export interface Extra {
  /** What a click selects. Several entries can share it. */
  id: string;
  /** Unique within the model, for exports. */
  key: string;
  trade: Trade;
  name: Pair;
  tag?: string;
  /** Storey it belongs to; the number of storeys stands for the roof. */
  storey: number;
  /** Plant coordinates. */
  shapes: AnyShape[];
  /** Panes of a door or window. `shown` = the wall model draws them already. */
  glass?: { shapes: AnyShape[]; shown: boolean };
  /** Attributes of IFC doors and windows behind the tag. */
  ifcTail?: string;
  /** Pipe or cable: axis and outer radius. */
  line?: { pts: Vec3[]; r: number; insulated: number; sys: string };
  /** System that gives the colour of bodies such as ducts. */
  sys?: string;
  /** Part type or material that gives the colour. */
  object?: string; material?: MaterialId;
  ifc: readonly [cls: string, type: string];
  /** body = tested like a product, structure = part of the building, none = not tested. */
  clash: 'body' | 'structure' | 'pipe' | 'duct' | 'tray' | 'hanger' | 'none';
  /** Things it touches by design. */
  near?: string[];
  marks?: Mark[];
  /** Entry of the bill of materials. Absent = not listed. */
  list?: { /** General name instead of the own one. */ name?: Pair; dn?: number; spec: string; qty: number; unit: 'pcs' | 'm' };
  props?: [name: string, value: string | number | null][];
}
export const colourOf = (lib: Library | undefined, x: Extra): string => (x.line ? system(lib, x.line.sys).colour : x.sys ? system(lib, x.sys).colour : x.object ? objectColour(lib, objectType(x.object)) : materialType(lib, x.material ?? 'coated').colour);
/** Hole in the slab under a storey, plant coordinates. */
export interface Hole { id: string; /** Storey above the slab. */ storey: number; min: P2; max: P2 }
