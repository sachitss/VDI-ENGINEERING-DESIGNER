import type { Mount } from '../core/model';
import type { Lang } from '../i18n';

type Group = 'heating' | 'air' | 'sanitary' | 'control';
/** `rare`: no catalogue seen so far, so the ribbon lists it only if the database has it. */
export interface Part { no: number; group: Group; de: string; en: string; rare?: true; mount?: Mount }

/** VDI 3805 parts by discipline, for display only. Order within a group follows the part number. */
export const PARTS: Part[] = [
  { no: 2, group: 'heating', de: 'Heizungsarmaturen', en: 'Heating valves' },
  { no: 3, group: 'heating', de: 'Wärmeerzeuger', en: 'Heat generators' },
  { no: 4, group: 'heating', de: 'Pumpen', en: 'Pumps' },
  { no: 6, group: 'heating', mount: 'wall', de: 'Heizkörper, Konvektoren', en: 'Radiators, convectors' },
  { no: 18, group: 'heating', de: 'Flächenheizung/-kühlung', en: 'Surface heating/cooling' },
  { no: 19, group: 'heating', de: 'Sonnenkollektoren', en: 'Solar collectors' },
  { no: 20, group: 'heating', de: 'Speicher, Durchlauferhitzer', en: 'Tanks, water heaters' },
  { no: 22, group: 'heating', de: 'Wärmepumpen', en: 'Heat pumps' },
  { no: 32, group: 'heating', de: 'Verteiler/Sammler', en: 'Distributors/collectors' },
  { no: 5, group: 'air', mount: 'ceiling', de: 'Luftdurchlässe', en: 'Air outlets' },
  { no: 7, group: 'air', de: 'Ventilatoren', en: 'Fans', rare: true },
  { no: 11, group: 'air', de: 'Wärmeübertrager', en: 'Heat exchangers', rare: true },
  { no: 14, group: 'air', mount: 'ceiling', de: 'Schalldämpfer', en: 'Silencers' },
  { no: 16, group: 'air', mount: 'ceiling', de: 'Brandschutzklappen', en: 'Fire dampers' },
  { no: 23, group: 'air', mount: 'wall', de: 'Wohnungslüftungsgeräte', en: 'Home ventilation units' },
  { no: 35, group: 'air', mount: 'ceiling', de: 'Klappen, Volumenstromregler', en: 'Dampers, airflow regulators' },
  { no: 17, group: 'sanitary', de: 'Trinkwasserarmaturen', en: 'Drinking water fittings' },
  { no: 21, group: 'sanitary', de: 'Hygienespülung', en: 'Hygiene flushing' },
  { no: 29, group: 'sanitary', de: 'Rohre und Formstücke', en: 'Pipes and fittings' },
  { no: 38, group: 'sanitary', de: 'Abläufe', en: 'Drains', rare: true },
  { no: 45, group: 'sanitary', de: 'Sanitärobjekte', en: 'Sanitary fixtures', rare: true },
  { no: 24, group: 'control', de: 'Stellantriebe', en: 'Actuators' },
  { no: 99, group: 'control', de: 'Allgemeine Komponenten', en: 'General components' },
];
export const GROUPS: [Group, de: string, en: string][] = [['heating', 'Heizung', 'Heating'], ['air', 'Lüftung', 'Ventilation'], ['sanitary', 'Sanitär', 'Sanitary'], ['control', 'Regelung und Allgemein', 'Controls and general']];

/** Product groups: what a project loads from the main database. The numbers are those of the kit databases PG01 to PG10. */
export interface ProductGroup { id: string; no: number; parts: number[]; de: string; en: string }
export const PRODUCT_GROUPS: ProductGroup[] = [
  { id: 'generators', no: 1, parts: [3, 22], de: 'Wärmeerzeuger und Wärmepumpen', en: 'Heat generators and heat pumps' },
  { id: 'storage', no: 2, parts: [19, 20], de: 'Speicher und Solar', en: 'Storage tanks and solar' },
  { id: 'radiators', no: 3, parts: [6], de: 'Heizkörper und Konvektoren', en: 'Radiators and convectors' },
  { id: 'surface', no: 4, parts: [18, 32], de: 'Flächenheizung und Verteiler', en: 'Surface heating and manifolds' },
  { id: 'valves', no: 5, parts: [2], de: 'Heizungsarmaturen', en: 'Heating valves' },
  { id: 'pumps', no: 6, parts: [4], de: 'Pumpen', en: 'Pumps' },
  { id: 'air', no: 7, parts: [5, 7, 11, 14, 16, 23, 35], de: 'Lüftung und Brandschutz', en: 'Ventilation and fire protection' },
  { id: 'water', no: 8, parts: [17, 21, 38, 45], de: 'Trinkwasser und Sanitär', en: 'Drinking water and sanitary' },
  { id: 'pipes', no: 9, parts: [29], de: 'Rohre und Formstücke', en: 'Pipes and fittings' },
  { id: 'controls', no: 10, parts: [24, 99], de: 'Regelung und Allgemein', en: 'Controls and general' },
];
const groupByPart = new Map(PRODUCT_GROUPS.flatMap((g) => g.parts.map((p) => [p, g.id] as const)));
/** Id of the product group of a part; "other" for parts this application does not know. */
export const groupOf = (part: number): string => groupByPart.get(part) ?? 'other';

const byNo = new Map(PARTS.map((p) => [p.no, p]));
/** Usual place of a product of this part. A suggestion of this application, not manufacturer data. */
export const usualMount = (no: number): Mount => byNo.get(no)?.mount ?? 'floor';
/** Name of a part, or only its number if this application does not know it. */
export const partName = (no: number, lang: Lang): string => byNo.get(no)?.[lang] ?? (lang === 'de' ? `Blatt ${no}` : `Part ${no}`);
