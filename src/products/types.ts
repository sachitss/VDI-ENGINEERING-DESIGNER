import type { Kind, ProductSnapshot } from '../core/model';

/** One field of the variant's record 700, exactly as stored in the kit. */
export interface KitField { code: string; name: string; value: string; unit: string }

/** One orderable variant in the VDI DMS Kit database. */
export interface DbProduct extends ProductSnapshot {
  /** Component kinds the texts of the product point to; empty if they do not say. */
  kinds: Kind[];
  /** Text the search looks through, lower case. */
  haystack: string;
  fields: KitField[];
}

export interface DbImport { file: string; part: string; edition: string; dataDate: string; status: string; qa: string }

/** Content of one kit database, held in memory only. */
export interface ProductDb {
  file: string;
  imports: DbImport[];
  products: DbProduct[];
  /** Variants whose stored values were not usable, by reason. */
  skipped: { reason: 'dn' | 'kvs' | 'tMax' | 'tMin' | 'weight' | 'zeta' | 'pn' | 'power'; n: number }[];
}

export type KitErrorCode = 'notAccess' | 'password' | 'frontend' | 'notKit' | 'empty' | 'memory' | 'failed';
export class KitError extends Error { code: KitErrorCode; constructor(code: KitErrorCode) { super(code); this.code = code; } }
