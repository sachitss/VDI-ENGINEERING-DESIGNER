import type { Box } from '../core/arrange';
import type { SpaceKind } from '../core/space';
import type { Choice, Options } from '../products/choice';
import { createContext, useContext } from 'react';
import type { Solution } from '../core/engine';
import type { Design, Drawing as CadDrawing, FixtureKind, FreeProduct, ItemKind, Kind, Mount, OpeningType, Project, RoomUse, RunShape, StairType } from '../core/model';
import type { Trade } from '../core/extra';
import type { Lang } from '../i18n';
import type { ProductSnapshot } from '../core/model';
import type { ProductDb } from '../products/types';
import type { Detail } from './solids';

export type Camera = 'persp' | 'iso' | 'front' | 'back' | 'left' | 'right' | 'plan' | 'bottom' | 'section';

/** How the 3D views draw. Not part of the project and without effect on any calculation. */
export interface Vis {
  /** envelope = simplified symbols, coarse = VDI 3805 record 970.02, fine = record 970.03. */
  detail: Detail;
  /** wire = edges and contours, see-through; facets = every triangle; outline = contours only; hidden = edges and contours without the covered ones. */
  shade: 'plain' | 'edges' | 'wire' | 'facets' | 'outline' | 'hidden';
  /** Dragging always turns the 3D view, also in the plan, and never moves products. */
  orbit: boolean;
  /** The view turns by itself. */
  spin: boolean;
  transparent: boolean;
  /** Colours of the manufacturer instead of colours by component type. */
  colours: boolean;
  /** Connections of record 970.01. */
  ports: boolean;
  insulation: boolean;
  structure: boolean;
  /** Roof covering drawn solid instead of see-through. */
  cover: boolean;
  /** Measuring grid on the floor, the back wall and the left wall. */
  grid: boolean;
  gridBack: boolean;
  gridLeft: boolean;
  gridStep: number;
  /** Envelopes used for clashes and distances. */
  envelopes: boolean;
  /** Clear spaces of manufacturers and of the project. */
  spaces: boolean;
  /** Kinds of clear spaces that are left out while `spaces` is on. */
  hideSpaces: SpaceKind[];
  /** Only the clear spaces of the selected objects. */
  spacesPicked: boolean;
  measure: boolean;
  /** Pipes and bodies in the colour of their material instead of system and part type. */
  byMaterial: boolean;
  /** Colours of the systems in the drawing area. */
  legend: boolean;
  /** Part of a house that is shown: everything, the plant room, or one storey by its number. */
  only: 'house' | 'plant' | number;
}
export const VIS: Vis = { detail: 'coarse', shade: 'edges', orbit: false, spin: false, transparent: false, colours: true, ports: false, insulation: false, structure: true, cover: false, grid: false, gridBack: false, gridLeft: false, gridStep: 0.5, envelopes: false, byMaterial: false, legend: true, spaces: false, hideSpaces: [], spacesPicked: false, measure: false, only: 'house' };

/** How dimensions are written. Kept on this computer, not in the project. */
export interface DimOptions { show: boolean; /** Measured distances stay as dimensions. */ keep: boolean; unit: 'mm' | 'cm' | 'm'; decimals: number; mode: 'clear' | 'centre'; lines: 'axes' | 'direct' | 'both'; large: boolean }
export const DIM: DimOptions = { show: true, keep: true, unit: 'mm', decimals: 0, mode: 'clear', lines: 'axes', large: false };

/** A product waiting for its place: on a pipe of the schematic, or free in the room. */
export type Placing =
  | { mode: 'pipe'; kind: Kind; product: ProductSnapshot }
  | ({ mode: 'room'; /** Existing item that is moved. */ move?: string; /** Surface the pointer snaps to; without it the height z is kept. */ mount: Mount | null } & Pick<FreeProduct, 'product' | 'box' | 'basis' | 'turns' | 'angle' | 'z'>);

/** window = drag a selection window, points = move from one picked point to another, mirror = pick the mirror line, objects = measure between two objects. */
export type Tool = 'window' | 'points' | 'mirror' | 'objects' | null;
/** What the pointer draws or places in the floor plan. */
export type DrawTool = 'run' | 'room' | 'door' | 'window' | 'radiator' | 'floor' | 'dhw' | 'manifold' | 'shaft' | 'outdoor' | 'pv' | 'thermal' | 'roofWindow' | 'chimney' | 'vent' | `stair:${StairType}` | ItemKind | FixtureKind | `open:${OpeningType}`;
export interface Drawing { use: RoomUse; name: string; /** Name used while the field is empty. */ fallback: string; /** Radiator, mm. */ length: number; height: number; /** 0 = usual spacing of the room. */ spacing: number; door: number; window: number; /** Solar field. */ rows: number; cols: number; upright: boolean; /** Pipe, duct or tray that is drawn next. */ run: RunSpec }
/** size in mm; z = height of the axis above the floor, m; 0 = the usual layer of the shape. */
export interface RunSpec { shape: RunShape; sys: string; size: [number, number]; dn: number; z: number }
export interface PlanShow { loops: boolean; pipes: boolean; devices: boolean; dims: boolean; items: boolean; /** Structure in the roof plan. */ frame: boolean; /** Other trades by name; absent = shown. */ trades: Partial<Record<Trade, boolean>> }
/** zero = this point becomes the inner corner of the house, move = from one point to another, measure = known length, level = wall that runs level or upright, size = two opposite inner corners of the house. */
export interface Trace { id: string; tool: 'zero' | 'move' | 'measure' | 'level' | 'size' }
export type Form = 'move' | 'array' | 'mirror' | 'distance' | 'turn' | null;
export interface Snap { objects: boolean; walls: boolean; grid: boolean; /** m */ step: number; /** Dragging moves objects; without it, it turns the view. */ drag: boolean }

/** One step of zooming, k > 1 shows more. `at` is the place on the screen that stays where it is, otherwise the middle. */
export interface ZoomStep { n: number; k: number; at?: { x: number; y: number } }

export interface AppState {
  /** Opens the menu of the right mouse button at a place on the screen, for the object that lies there. */
  /** `add` = Ctrl is held: the object joins or leaves the selection instead. */
  menuAt: (x: number, y: number, id: string | null, add?: boolean) => void;
  zoomStep: ZoomStep;
  /** Not empty while databases are read. */
  reading: string;
  lang: Lang;
  t: (de: string, en: string) => string;
  project: Project;
  sol: Solution;
  selected: string | null;
  select: (id: string | null) => void;
  /** Everything that is selected, the reference first. `selected` is set only while it is a single object. */
  picked: string[];
  pick: (ids: string[]) => void;
  /** Selected free products and plant components, completed by the bundles they belong to. */
  movable: string[];
  tool: Tool;
  setTool: (t: Tool) => void;
  form: Form;
  setForm: (f: Form) => void;
  snap: Snap;
  /** Places shown in 3D before a change is applied. */
  ghosts: Box[];
  setGhosts: (b: Box[]) => void;
  /** Applies a design change and records it for undo. */
  /** `drawings` = files that the change brings along. */
  change: (d: Design | null, drawings?: CadDrawing[]) => void;
  setProject: (p: Project) => void;
  armed: Kind | null;
  arm: (k: Kind | null) => void;
  placing: Placing | null;
  /** Starts placing in the matching view; null ends it. */
  place: (p: Placing | null) => void;
  /** The kit database opened in this session; it is never stored by this application. */
  products: ProductDb | null;
  /** The main database holds this part, but its product group is off in this project. */
  asleep: (part: number) => boolean;
  loadPart: (part: number) => void;
  /** Manufacturer, catalogue and part chosen in the ribbon or the product search. */
  choice: Choice;
  choices: Options;
  pickChoice: (c: Partial<Choice>) => void;
  vis: Vis;
  setVis: (p: Partial<Vis>) => void;
  dim: DimOptions;
  setDim: (p: Partial<DimOptions>) => void;
  /** Keeps the distances between the selected objects as dimensions. */
  addDims: () => void;
  /** Opens the window that enters clear areas for many devices. */
  enterAreas: () => void;
  /** Selects objects and shows them in 3D. */
  look: (ids: string[], at?: readonly number[]) => void;
  /** Storey of the floor plan, counted from the bottom. */
  storey: number;
  setStorey: (n: number) => void;
  goPlan: () => void;
  draw: DrawTool | null;
  setDraw: (d: DrawTool | null) => void;
  drawing: Drawing;
  setDrawing: (p: Partial<Drawing>) => void;
  plan: PlanShow;
  setPlan: (p: PlanShow) => void;
  /** Opens the product view with a product of the database or of the project. */
  show: (p: ProductSnapshot) => void;
  /** Pointer tool for an imported drawing in the floor plan. */
  trace: Trace | null;
  setTrace: (t: Trace | null) => void;
  /** Opens the window with the imported drawings. */
  drawings: (id?: string) => void;
  /** Opens the window with the curves of a circuit, pump or valve. */
  curves: (id: string) => void;
}
export const Ctx = createContext<AppState>(null as never);
export const useApp = () => useContext(Ctx);
