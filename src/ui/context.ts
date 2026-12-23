import { createContext, useContext } from 'react';
import type { Solution } from '../core/engine';
import type { Design, Kind, Project } from '../core/model';
import type { Lang } from '../i18n';
import type { ProductSnapshot } from '../core/model';
import type { ProductDb } from '../products/types';
import type { Detail } from './solids';

export type Camera = 'persp' | 'iso' | 'front' | 'back' | 'left' | 'right' | 'plan' | 'bottom' | 'section';

/** How the 3D views draw. Not part of the project and without effect on any calculation. */
export interface Vis {
  /** envelope = simplified symbols, coarse = VDI 3805 record 970.02, fine = record 970.03. */
  detail: Detail;
  shade: 'wire' | 'plain' | 'edges';
  transparent: boolean;
  /** Colours of the manufacturer instead of colours by component type. */
  colours: boolean;
  /** Connections of record 970.01. */
  ports: boolean;
  insulation: boolean;
  structure: boolean;
  grid: boolean;
  measure: boolean;
}
export const VIS: Vis = { detail: 'coarse', shade: 'edges', transparent: false, colours: true, ports: false, insulation: false, structure: true, grid: false, measure: false };

export interface AppState {
  lang: Lang;
  t: (de: string, en: string) => string;
  project: Project;
  sol: Solution;
  selected: string | null;
  select: (id: string | null) => void;
  /** Applies a design change and records it for undo. */
  change: (d: Design | null) => void;
  setProject: (p: Project) => void;
  armed: Kind | null;
  arm: (k: Kind | null) => void;
  /** The kit database opened in this session; it is never stored by this application. */
  products: ProductDb | null;
  vis: Vis;
  setVis: (p: Partial<Vis>) => void;
  /** Opens the product view with a product of the database or of the project. */
  show: (p: ProductSnapshot) => void;
}
export const Ctx = createContext<AppState>(null as never);
export const useApp = () => useContext(Ctx);
