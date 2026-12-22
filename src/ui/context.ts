import { createContext, useContext } from 'react';
import type { Solution } from '../core/engine';
import type { Design, Kind, Project } from '../core/model';
import type { Lang } from '../i18n';
import type { ProductDb } from '../products/types';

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
}
export const Ctx = createContext<AppState>(null as never);
export const useApp = () => useContext(Ctx);
