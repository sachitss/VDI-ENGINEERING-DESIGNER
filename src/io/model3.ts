import type { Solution } from '../core/engine';
import type { Vec3 } from '../core/geometry';
import { layerOf, system as systemById, usedSystems } from '../core/systems';
import { nameOf, type Lang } from '../i18n';
import { meshes, type MeshLayer } from './mesh';
import type { Look, View3 } from './pdf';
import { viewOf } from './pdf';
import type { Part3 } from './u3d';

export interface Content3 { shell: boolean; roof: boolean; insulation: boolean; loops: boolean; /** Walls and ceilings see-through. */ clear: boolean; look: Look }
export const CONTENT: Content3 = { shell: true, roof: true, insulation: false, loops: true, clear: true, look: 'solid' };

const GROUP: Record<MeshLayer, [de: string, en: string]> = {
  INSULATION: ['Dämmung', 'Insulation'], EQUIPMENT: ['Anlagentechnik', 'Equipment'], HEATER: ['Heizflächen und Verbraucher', 'Heaters and consumers'], LOOP: ['Flächenheizung', 'Floor heating'],
  WALL: ['Wände', 'Walls'], SLAB: ['Decken', 'Slabs'], GLASS: ['Verglasung', 'Glazing'], PRODUCT: ['Produkte im Raum', 'Placed products'], ROOF: ['Dachdeckung', 'Roof covering'], ROOF_FRAME: ['Dachtragwerk', 'Roof structure'],
  SOLAR: ['Solaranlage', 'Solar system'], OPENING: ['Türen und Fenster', 'Doors and windows'], STAIR: ['Treppen', 'Stairs'], SOLAR_CIRCUIT: ['Solarkreis', 'Solar circuit'], POWER: ['Elektro', 'Electrical'],
  AUTOMATION: ['Gebäudeautomation', 'Building automation'], SECURITY: ['Sicherheitstechnik', 'Security'], DATA: ['Datentechnik', 'Data network'], GARAGE: ['Garage', 'Garage'], CONNECTION: ['Verbindungsleitungen', 'Connections'],
  FIRE: ['Brandschutz', 'Fire protection'], AIR: ['Lüftung', 'Ventilation'], WATER: ['Sanitär', 'Plumbing'], CABLE_TRAY: ['Kabeltrassen', 'Cable trays'], HANGER: ['Halterungen', 'Hangers'], FURNITURE: ['Einrichtung', 'Furniture'], ESCAPE_ROUTE: ['Rettungswege', 'Escape routes'],
};
const CLEAR: Partial<Record<MeshLayer, number>> = { WALL: 0.25, SLAB: 0.25, ROOF: 0.3, GLASS: 0.35, INSULATION: 0.3 };
const HOUSE: MeshLayer[] = ['WALL', 'SLAB', 'GLASS', 'ROOF', 'ROOF_FRAME', 'OPENING', 'STAIR', 'SOLAR'];

/** The project as parts of a 3D PDF: one group per system or trade, one part per component. Millimetres. */
export function partsOf(s: Solution, lang: Lang, c: Content3): (Part3 & { layer: string })[] {
  const k = lang === 'de' ? 0 : 1;
  const runs = [...new Set((s.design.building?.services?.runs ?? []).map((x) => x.sys))].map((id) => systemById(s.design.library, id));
  const system = new Map([...usedSystems(s.design, s.net.pipes.values()), ...runs].map((x) => [layerOf(x), `${x.code} ${x.name[k]}`]));
  const out = new Map<string, Part3 & { layer: string }>();
  for (const m of meshes(s, (id) => nameOf(s, id, lang), { shell: c.shell, loops: c.loops, insulation: c.insulation, pair: k })) {
    const layer = m.layer as MeshLayer;
    if (!c.roof && (layer === 'ROOF' || layer === 'ROOF_FRAME')) continue;
    const opacity = layer === 'GLASS' || layer === 'INSULATION' || c.clear ? CLEAR[layer] ?? 1 : 1;
    const key = [m.layer, m.name, ...m.rgb].join('|');
    let p = out.get(key);
    if (!p) out.set(key, p = { layer: m.layer, group: system.get(m.layer) ?? GROUP[layer]?.[k] ?? m.layer, name: m.name, rgb: m.rgb, opacity, solids: [] });
    p.solids.push({ points: m.points, faces: m.faces });
  }
  return [...out.values()];
}

export const boxOf = (parts: Part3[]): [Vec3, Vec3] => {
  const [a, b]: [Vec3, Vec3] = [[Infinity, Infinity, Infinity], [-Infinity, -Infinity, -Infinity]];
  for (const p of parts) for (const s of p.solids) for (const q of s.points) for (let i = 0; i < 3; i++) { a[i] = Math.min(a[i]!, q[i]!); b[i] = Math.max(b[i]!, q[i]!); }
  return a[0] === Infinity ? [[0, 0, 0], [1000, 1000, 1000]] : [a, b];
};

/** The views that a reader offers in its list. `names` = name of each part in the 3D file. */
export function viewsOf(parts: (Part3 & { layer: string })[], names: (string | null)[], wide: number, look: Look, lang: Lang): View3[] {
  const t = (de: string, en: string) => (lang === 'de' ? de : en);
  const box = boxOf(parts);
  const up: Vec3 = [0, 0, 1];
  const of = (test: (layer: string) => boolean) => names.filter((n, i): n is string => !!n && test(parts[i]!.layer));
  const house = of((l) => HOUSE.includes(l as MeshLayer));
  const roof = of((l) => l === 'ROOF' || l === 'ROOF_FRAME' || l === 'SOLAR');
  const rest = parts.filter((p) => !HOUSE.includes(p.layer as MeshLayer));
  const askew: Vec3 = [0.55, -1, 0.75];
  return [
    viewOf(t('Übersicht', 'Overview'), box, askew, up, wide, look),
    ...(roof.length ? [{ ...viewOf(t('Ohne Dach', 'Without roof'), boxOf(parts.filter((p) => !['ROOF', 'ROOF_FRAME', 'SOLAR'].includes(p.layer))), askew, up, wide, look), hidden: roof }] : []),
    ...(house.length && rest.length ? [{ ...viewOf(t('Nur Technik', 'Services only'), boxOf(rest), askew, up, wide, look), hidden: house }] : []),
    viewOf(t('Vorne', 'Front'), box, [0, -1, 0], up, wide, look), viewOf(t('Hinten', 'Back'), box, [0, 1, 0], up, wide, look),
    viewOf(t('Links', 'Left'), box, [-1, 0, 0], up, wide, look), viewOf(t('Rechts', 'Right'), box, [1, 0, 0], up, wide, look),
    viewOf(t('Oben', 'Top'), box, [0, 0, 1], [0, 1, 0], wide, look),
  ];
}
