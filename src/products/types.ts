import type { DataField, Kind, ProductSnapshot } from '../core/model';
import type { GeometryStore } from './bodies';

/** Record type, positions in dataFields, rows, number of rows left out. */
export type PackedGroup = [string, number[], string[][], number];

/** One field of the variant's record 700, exactly as stored in the kit. */
export interface KitField { code: string; name: string; value: string; unit: string }

/** One orderable variant in the VDI DMS Kit database. */
export interface DbProduct extends Omit<ProductSnapshot, 'data' | 'design'> {
  /** PackedGroup[] as JSON. A text per variant is far smaller than the objects. */
  packed: string;
  /** Choices as JSON: [record type, text][]. */
  choices: string;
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
  /** Field descriptions that the packed data refer to by position. */
  dataFields: DataField[];
  /** Titles of record types from T_VDI_Satzart, by part and type such as "6/710.01"; the part is * for all parts. */
  titles: Record<string, string>;
  /** Variants whose stored values were not usable, by reason. */
  skipped: { reason: 'dn' | 'kvs' | 'tMax' | 'tMin' | 'weight' | 'zeta' | 'pn' | 'power'; n: number }[];
}

export type KitErrorCode = 'notAccess' | 'password' | 'frontend' | 'notKit' | 'empty' | 'memory' | 'failed';
export class KitError extends Error { code: KitErrorCode; constructor(code: KitErrorCode) { super(code); this.code = code; } }
