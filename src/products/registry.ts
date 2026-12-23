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

const byNo = new Map(PARTS.map((p) => [p.no, p]));
/** Usual place of a product of this part. A suggestion of this application, not manufacturer data. */
export const usualMount = (no: number): Mount => byNo.get(no)?.mount ?? 'floor';
/** Name of a part, or only its number if this application does not know it. */
export const partName = (no: number, lang: Lang): string => byNo.get(no)?.[lang] ?? (lang === 'de' ? `Blatt ${no}` : `Part ${no}`);
