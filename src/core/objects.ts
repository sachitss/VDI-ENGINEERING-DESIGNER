import type { Component, Design, Material } from './model';
import { isColour, type Library, type Pair } from './systems';

/** Object library: part types with their IFC class, the VDI 3805 part their products come from, and the colour of the simplified bodies. */
export type ObjectGroup = 'source' | 'store' | 'pump' | 'valve' | 'fitting' | 'measure' | 'control' | 'emitter' | 'air' | 'other';
export const OBJECT_GROUP: Record<ObjectGroup, Pair> = {
  source: ['Erzeugung', 'Generation'], store: ['Speicher und Behälter', 'Tanks and vessels'], pump: ['Pumpen', 'Pumps'], valve: ['Armaturen', 'Valves'], fitting: ['Verteiler und Formstücke', 'Headers and fittings'],
  measure: ['Messen', 'Measuring'], control: ['Regeln', 'Controls'], emitter: ['Heizflächen und Verbraucher', 'Emitters and consumers'], air: ['Lüftung', 'Ventilation'], other: ['Weitere', 'Other'],
};
export interface ObjectType {
  id: string; group: ObjectGroup; name: Pair; colour: string;
  /** Material of the simplified body. A usual choice for the picture, not a statement about a product. */
  look: MaterialId;
  ifc: readonly [cls: string, type: string];
  /** Blatt of VDI 3805. */
  part?: number;
}
export type MaterialId = 'steel' | 'copper' | 'stainless' | 'pex' | 'insulation' | 'brass' | 'castIron' | 'coated' | 'enamel' | 'galvanised' | 'plastic' | 'concrete' | 'masonry' | 'glass' | 'frame' | 'timber' | 'tile';

const o = (id: string, group: ObjectGroup, de: string, en: string, colour: string, look: MaterialId, cls: string, type: string, part?: number): ObjectType => ({ id, group, name: [de, en], colour, look, ifc: [cls, `.${type}.`], ...(part && { part }) });
export const OBJECTS: ObjectType[] = [
  o('boiler', 'source', 'Heizkessel', 'Boiler', '#5b7f86', 'coated', 'IFCBOILER', 'WATER', 3), o('heatPump', 'source', 'Wärmepumpe', 'Heat pump', '#7c8f98', 'coated', 'IFCUNITARYEQUIPMENT', 'USERDEFINED', 22), o('indoor', 'source', 'Inneneinheit der Wärmepumpe', 'Indoor unit of the heat pump', '#8fa3ab', 'coated', 'IFCUNITARYEQUIPMENT', 'USERDEFINED', 22),
  o('heatExchanger', 'source', 'Wärmeübertrager', 'Heat exchanger', '#4a6a86', 'coated', 'IFCHEATEXCHANGER', 'PLATE', 11), o('solar', 'source', 'Sonnenkollektor', 'Solar collector', '#27415e', 'glass', 'IFCSOLARDEVICE', 'SOLARCOLLECTOR', 19), o('pv', 'source', 'Photovoltaikmodul', 'Photovoltaic module', '#16243c', 'glass', 'IFCSOLARDEVICE', 'SOLARPANEL'),
  o('buffer', 'store', 'Pufferspeicher', 'Buffer tank', '#b4bdc2', 'insulation', 'IFCTANK', 'STORAGE', 20), o('dhwTank', 'store', 'Trinkwasserspeicher', 'Hot water tank', '#c3ccd1', 'insulation', 'IFCTANK', 'STORAGE', 20),
  o('separator', 'store', 'Hydraulische Weiche', 'Hydraulic separator', '#8d9aa1', 'coated', 'IFCTANK', 'USERDEFINED'), o('expansion', 'store', 'Ausdehnungsgefäß', 'Expansion vessel', '#c0392b', 'coated', 'IFCTANK', 'PRESSUREVESSEL'),
  o('pump', 'pump', 'Umwälzpumpe', 'Circulating pump', '#1f5fa8', 'castIron', 'IFCPUMP', 'CIRCULATOR', 4),
  o('shutoff', 'valve', 'Absperrarmatur', 'Shut-off valve', '#6f8794', 'brass', 'IFCVALVE', 'ISOLATING', 2), o('mix3', 'valve', 'Dreiwege-Mischventil', '3-way mixing valve', '#d98a2b', 'castIron', 'IFCVALVE', 'MIXING', 2), o('check', 'valve', 'Rückschlagventil', 'Check valve', '#5f8f6a', 'brass', 'IFCVALVE', 'CHECK', 2),
  o('balancing', 'valve', 'Strangregulierventil', 'Balancing valve', '#2f8f7a', 'brass', 'IFCVALVE', 'REGULATING', 2), o('zoneValve', 'valve', 'Thermostat- oder Zonenventil', 'Thermostatic or zone valve', '#a9b4ba', 'brass', 'IFCVALVE', 'REGULATING', 2), o('safety', 'valve', 'Sicherheitsventil', 'Safety valve', '#b0203a', 'brass', 'IFCVALVE', 'PRESSURERELIEF', 2),
  o('relief', 'valve', 'Überströmventil (Differenzdruck)', 'Differential pressure relief valve', '#b5622f', 'brass', 'IFCVALVE', 'PRESSURERELIEF', 2),
  o('vent', 'valve', 'Entlüfter', 'Air vent', '#c9a24a', 'brass', 'IFCVALVE', 'AIRRELEASE', 2), o('drain', 'valve', 'Füll- und Entleerungshahn', 'Fill and drain valve', '#b08d3c', 'brass', 'IFCVALVE', 'DRAWOFFCOCK', 2), o('strainer', 'valve', 'Schmutzfänger', 'Strainer', '#8a7a55', 'castIron', 'IFCFILTER', 'STRAINER', 2),
  o('airSep', 'valve', 'Luft- und Schlammabscheider', 'Air and dirt separator', '#7d929b', 'brass', 'IFCFILTER', 'USERDEFINED', 2), o('sanitaryValve', 'valve', 'Trinkwasserarmatur', 'Drinking water fitting', '#3f9f8f', 'brass', 'IFCVALVE', 'NOTDEFINED', 17),
  o('header', 'fitting', 'Verteiler, Sammler', 'Supply and return header', '#8b9aa1', 'steel', 'IFCPIPEFITTING', 'USERDEFINED', 32), o('tee', 'fitting', 'T-Stück', 'Tee', '#888888', 'steel', 'IFCPIPEFITTING', 'JUNCTION', 29), o('fitting', 'fitting', 'Rohr und Formstück', 'Pipe and fitting', '#9aa4a9', 'steel', 'IFCPIPEFITTING', 'NOTDEFINED', 29),
  o('manifold', 'fitting', 'Heizkreisverteiler im Schrank', 'Manifold in its cabinet', '#d5dadc', 'coated', 'IFCPIPEFITTING', 'USERDEFINED', 18),
  o('sensor', 'measure', 'Temperaturfühler', 'Temperature sensor', '#6c4fb0', 'stainless', 'IFCSENSOR', 'TEMPERATURESENSOR'), o('limiter', 'measure', 'Sicherheitstemperaturwächter', 'Safety temperature limiter', '#9c2f5a', 'plastic', 'IFCSENSOR', 'TEMPERATURESENSOR'),
  o('gauge', 'measure', 'Manometer, Drucksensor', 'Pressure gauge or sensor', '#e8ecee', 'stainless', 'IFCSENSOR', 'PRESSURESENSOR'), o('flowmeter', 'measure', 'Durchflussmesser', 'Flow meter', '#5a78b8', 'brass', 'IFCFLOWMETER', 'WATERMETER'),
  o('controller', 'control', 'Regler, Schaltschrank', 'Controller, cabinet', '#aeb4b7', 'coated', 'IFCCONTROLLER', 'PROGRAMMABLE'), o('field', 'control', 'Feldgerät am Raum oder Rohr', 'Field device in the room or on the pipe', '#7a5bc0', 'plastic', 'IFCSENSOR', 'NOTDEFINED'), o('actuator', 'control', 'Stellantrieb', 'Actuator', '#e0702a', 'plastic', 'IFCACTUATOR', 'NOTDEFINED', 24),
  o('radiator', 'emitter', 'Heizkörper', 'Radiator', '#f1f3f2', 'enamel', 'IFCSPACEHEATER', 'RADIATOR', 6), o('floor', 'emitter', 'Fußbodenheizung', 'Floor heating', '#f0a27c', 'pex', 'IFCSPACEHEATER', 'USERDEFINED', 18), o('fancoil', 'emitter', 'Gebläsekonvektor', 'Fan coil', '#dfe6e8', 'coated', 'IFCUNITARYEQUIPMENT', 'USERDEFINED', 6),
  o('ahu', 'air', 'Lüftungsgerät', 'Air handling unit', '#a9b8bf', 'galvanised', 'IFCUNITARYEQUIPMENT', 'AIRHANDLER', 23), o('fan', 'air', 'Ventilator', 'Fan', '#8fa9b8', 'galvanised', 'IFCFAN', 'NOTDEFINED', 7), o('airTerminal', 'air', 'Luftdurchlass', 'Air outlet', '#eef1f2', 'coated', 'IFCAIRTERMINAL', 'NOTDEFINED', 5),
  o('silencer', 'air', 'Schalldämpfer', 'Silencer', '#b7c2c7', 'galvanised', 'IFCDUCTSILENCER', 'NOTDEFINED', 14), o('fireDamper', 'air', 'Brandschutzklappe', 'Fire damper', '#c4452f', 'galvanised', 'IFCDAMPER', 'FIREDAMPER', 16), o('damper', 'air', 'Klappe, Volumenstromregler', 'Damper, airflow regulator', '#9fb0b7', 'galvanised', 'IFCDAMPER', 'NOTDEFINED', 35),
  o('fire', 'other', 'Brandschutz, Löschanlage', 'Fire protection, extinguishing system', '#c1121f', 'coated', 'IFCFIRESUPPRESSIONTERMINAL', 'NOTDEFINED'), o('sprinkler', 'other', 'Sprinkler', 'Sprinkler head', '#d9532c', 'brass', 'IFCFIRESUPPRESSIONTERMINAL', 'SPRINKLER'),
  o('escape', 'other', 'Rettungsweg, Rettungszeichen', 'Escape route, exit sign', '#00844a', 'plastic', 'IFCLIGHTFIXTURE', 'SECURITYLIGHTING'),
  o('furniture', 'other', 'Büromöbel', 'Office furniture', '#c9a777', 'coated', 'IFCFURNITURE', 'NOTDEFINED'), o('shelf', 'other', 'Regal', 'Rack', '#3f6fa8', 'coated', 'IFCFURNITURE', 'SHELF'),
  o('sanitary', 'other', 'Sanitärobjekt, Ablauf', 'Sanitary fixture, drain', '#f7f9f9', 'enamel', 'IFCSANITARYTERMINAL', 'NOTDEFINED', 45), o('appliance', 'other', 'Haushaltsgerät, Möbel', 'Appliance, furniture', '#c9d3d8', 'enamel', 'IFCELECTRICAPPLIANCE', 'NOTDEFINED'), o('product', 'other', 'Sonstiges Produkt', 'Other product', '#6f8791', 'coated', 'IFCBUILDINGELEMENTPROXY', 'NOTDEFINED'),
];
const byId = new Map(OBJECTS.map((x) => [x.id, x]));
export const objectType = (id: string): ObjectType => byId.get(id)!;

/** Part type of a component of the plant. */
export function objectOf(d: Design, c: Pick<Component, 'kind' | 'circuit'>): ObjectType {
  switch (c.kind) {
    case 'generator': return objectType(({ boiler: 'boiler', heatpump: 'heatPump', districtHx: 'heatExchanger' } as const)[d.plant.generatorType]);
    case 'separator': return objectType(d.plant.decoupling === 'buffer' ? 'buffer' : 'separator');
    case 'headerS': case 'headerR': return objectType('header');
    case 'tee': case 'bypassTee': return objectType('tee');
    case 'consumer': { const t = d.circuits.find((x) => x.id === c.circuit)!.type; return objectType(t === 'dhw' ? 'dhwTank' : t); }
    default: return objectType(c.kind);
  }
}
const OF_PART: Record<number, string> = { 2: 'shutoff', 3: 'boiler', 4: 'pump', 5: 'airTerminal', 6: 'radiator', 7: 'fan', 11: 'heatExchanger', 14: 'silencer', 16: 'fireDamper', 17: 'sanitaryValve', 18: 'floor', 19: 'solar', 20: 'buffer', 21: 'sanitaryValve', 22: 'heatPump', 23: 'ahu', 24: 'actuator', 29: 'fitting', 32: 'header', 35: 'damper', 38: 'sanitary', 45: 'sanitary' };
/** Part type of a product that is set up freely, from its part of VDI 3805. */
export const objectOfPart = (part: number): ObjectType => objectType(OF_PART[part] ?? 'product');

export interface MaterialType { id: MaterialId; name: Pair; colour: string; metal: number; rough: number; note?: Pair }
const m = (id: MaterialId, de: string, en: string, colour: string, metal: number, rough: number, note?: Pair): MaterialType => ({ id, name: [de, en], colour, metal, rough, ...(note && { note }) });
/** Material library. Colours are for the picture; metal and rough are the values of the 3D view. */
export const MATERIALS: MaterialType[] = [
  m('steel', 'Stahlrohr', 'Steel pipe', '#6d767b', 0.6, 0.5, ['EN 10255 / EN 10220', 'EN 10255 / EN 10220']), m('copper', 'Kupferrohr', 'Copper pipe', '#c27a4e', 0.7, 0.35, ['EN 1057', 'EN 1057']), m('stainless', 'Edelstahl', 'Stainless steel', '#c4cbcf', 0.75, 0.28),
  m('pex', 'Kunststoffrohr, Heizrohr im Boden', 'Plastic pipe, floor heating pipe', '#e6e1d6', 0, 0.6), m('insulation', 'Dämmung', 'Insulation', '#dfe5e7', 0.05, 0.8), m('brass', 'Messing, Rotguss', 'Brass, gunmetal', '#c9a55a', 0.65, 0.35),
  m('castIron', 'Gusseisen, lackiert', 'Cast iron, painted', '#34556e', 0.3, 0.5), m('coated', 'Stahlblech, beschichtet', 'Sheet steel, coated', '#a3adb2', 0.15, 0.5), m('enamel', 'Lack oder Emaille, weiß', 'White paint or enamel', '#f3f5f4', 0.05, 0.4), m('galvanised', 'Stahlblech, verzinkt', 'Sheet steel, galvanised', '#b5bdc1', 0.6, 0.42), m('plastic', 'Kunststoffgehäuse', 'Plastic housing', '#e4e6e3', 0, 0.55),
  m('concrete', 'Beton', 'Concrete', '#aab6ba', 0, 0.95), m('masonry', 'Mauerwerk, Putz', 'Masonry, plaster', '#c3cdd0', 0, 0.95), m('glass', 'Glas', 'Glass', '#8fc4de', 0.1, 0.1), m('frame', 'Stahlprofil, Unterzug', 'Steel section, beam', '#7f8b90', 0.4, 0.6), m('timber', 'Bauholz', 'Structural timber', '#c69a5e', 0, 0.8), m('tile', 'Dachdeckung', 'Roof covering', '#a4513c', 0, 0.85),
];
const matById = new Map(MATERIALS.map((x) => [x.id, x]));
export const materialType = (lib: Library | undefined, id: MaterialId): MaterialType => { const x = matById.get(id)!; const own = lib?.materials?.[id]; return isColour(own) ? { ...x, colour: own } : x; };
export const objectColour = (lib: Library | undefined, x: ObjectType): string => { const own = lib?.objects?.[x.id]; return isColour(own) ? own : x.colour; };
export const pipeMaterial = (x: Material): MaterialId => x;
