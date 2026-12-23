import type { Kind, ProductSnapshot } from '../core/model';
import type { GeometryStore } from './bodies';

/** One field of the variant's record 700, exactly as stored in the kit. */
export interface KitField { code: string; name: string; value: string; unit: string }

/** One orderable variant in the VDI DMS Kit database. */
export interface DbProduct extends ProductSnapshot {
  /** Component kinds the texts of the product point to; empty if they do not say. */
  kinds: Kind[];
  /** Text the search looks through, lower case. */
  haystack: string;
  fields: KitField[];
  /** Lengths in mm the product can be ordered in (part 6, record 710.01); empty for all others. */
  lengths: number[];
  /** Key of the geometry in the store; empty if the variant refers to none. */
  geometry: string;
  /** Which of the records 970.02 (coarse) and 970.03 (fine) the manufacturer supplies. */
  levels: { coarse: boolean; fine: boolean };
}

export interface DbImport { file: string; part: string; edition: string; dataDate: string; status: string; qa: string }

/** Content of one kit database, held in memory only. */
export interface ProductDb {
  file: string;
  imports: DbImport[];
  products: DbProduct[];
  geometry: GeometryStore;
  /** Variants whose stored values were not usable, by reason. */
  skipped: { reason: 'dn' | 'kvs' | 'tMax' | 'tMin' | 'weight' | 'zeta' | 'pn' | 'power'; n: number }[];
}

export type KitErrorCode = 'notAccess' | 'password' | 'frontend' | 'notKit' | 'empty' | 'memory' | 'failed';
export class KitError extends Error { code: KitErrorCode; constructor(code: KitErrorCode) { super(code); this.code = code; } }
