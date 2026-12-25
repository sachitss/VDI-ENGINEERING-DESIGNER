import { frameOf, inRoom, levelsOf, onRoomWall, ROOF_ID, roomAt, storeyNo } from './building';
import { cloneDesign } from './edit';
import type { Trade } from './extra';
import type { Signal } from './controls';
import type { Building, Design, Electric, Fixture, FixtureKind, HouseRoom, Opening, RoomUse, Storey } from './model';
import { gaps, rangeOf } from './openings';
import { stairsOf } from './stairs';
import type { Pair } from './systems';
import { uid } from './template';

/** Electrical, automation, security, data and garage parts: what each kind is, how it is mounted and what it needs. */
export interface FixtureType {
  trade: Extract<Trade, 'power' | 'auto' | 'safe' | 'data' | 'garage' | 'fire' | 'air' | 'water' | 'office'>;
  name: Pair;
  /** Letters in the plan symbol. */
  code: string;
  /** Width, depth, height in mm. Own starting sizes, not products. */
  size: readonly [number, number, number];
  mount: 'wall' | 'ceiling' | 'floor';
  /** Middle above the floor, m. Wall parts only. */
  z?: number;
  /** Outer side of an outer wall, or the ground beside the house, is allowed too. */
  outside?: boolean;
  /** Mains: shared socket or light circuit, a circuit of its own, or switched with the light. */
  mains?: 'socket' | 'light' | 'own' | 'switch' | 'board';
  phases?: 3;
  /** Usual fuse, A. */
  amps?: number;
  /** Line to the network cabinet, the automation station or the alarm panel. */
  line?: 'data' | 'auto' | 'alarm' | 'fire';
  /** Boxes that make up its simplified picture, as shares of width, depth from the back, and height. Absent = one box. */
  look?: readonly (readonly [x0: number, y0: number, z0: number, x1: number, y1: number, z1: number])[];
  /** Fed through the data line. */
  poe?: boolean;
  signals?: readonly Signal[];
  ifc: readonly [string, string];
  object?: string;
}
const f = (trade: FixtureType['trade'], de: string, en: string, code: string, size: FixtureType['size'], mount: FixtureType['mount'], cls: string, type: string, more: Partial<FixtureType> = {}): FixtureType => ({ trade, name: [de, en], code, size, mount, ifc: [cls, `.${type}.`], ...more });
const OUT = 'IFCOUTLET';
const SW = 'IFCSWITCHINGDEVICE';
export const FIXTURES: Record<FixtureKind, FixtureType> = {
  meter: f('power', 'Zählerschrank', 'Meter cabinet', 'kWh', [550, 205, 1100], 'wall', 'IFCELECTRICDISTRIBUTIONBOARD', 'NOTDEFINED', { z: 1.2, mains: 'board', phases: 3, amps: 63 }),
  board: f('power', 'Hauptverteiler', 'Main distribution board', 'HV', [600, 150, 650], 'wall', 'IFCELECTRICDISTRIBUTIONBOARD', 'DISTRIBUTIONBOARD', { z: 1.45, mains: 'board', phases: 3, amps: 63 }),
  subBoard: f('power', 'Unterverteiler', 'Sub-distribution board', 'UV', [400, 120, 450], 'wall', 'IFCELECTRICDISTRIBUTIONBOARD', 'CONSUMERUNIT', { z: 1.5, mains: 'board', phases: 3, amps: 35 }),
  socket: f('power', 'Steckdose', 'Socket', '1', [80, 15, 80], 'wall', OUT, 'POWEROUTLET', { z: 0.3, outside: true, mains: 'socket' }),
  socket2: f('power', 'Doppelsteckdose', 'Double socket', '2', [150, 15, 80], 'wall', OUT, 'POWEROUTLET', { z: 0.3, outside: true, mains: 'socket' }),
  socketCee: f('power', 'CEE-Steckdose 400 V', 'CEE socket 400 V', 'CEE', [120, 100, 180], 'wall', OUT, 'POWEROUTLET', { z: 1.1, outside: true, mains: 'own', phases: 3, amps: 16 }),
  cooker: f('power', 'Herdanschluss', 'Cooker outlet', 'HA', [80, 15, 80], 'wall', OUT, 'POWEROUTLET', { z: 0.3, mains: 'own', phases: 3, amps: 16 }),
  fixed: f('power', 'Festanschluss, eigener Stromkreis', 'Fixed connection, own circuit', 'F', [80, 40, 80], 'wall', 'IFCJUNCTIONBOX', 'POWER', { z: 0.6, outside: true, mains: 'own', amps: 16 }),
  switch: f('power', 'Ausschalter', 'Switch', 'S', [80, 15, 80], 'wall', SW, 'TOGGLESWITCH', { z: 1.05, outside: true, mains: 'switch' }),
  switch2: f('power', 'Serienschalter', 'Two-gang switch', 'S2', [80, 15, 80], 'wall', SW, 'TOGGLESWITCH', { z: 1.05, mains: 'switch' }),
  changeover: f('power', 'Wechselschalter', 'Two-way switch', 'SW', [80, 15, 80], 'wall', SW, 'SELECTORSWITCH', { z: 1.05, mains: 'switch' }),
  light: f('power', 'Deckenleuchte', 'Ceiling light', '', [350, 350, 80], 'ceiling', 'IFCLIGHTFIXTURE', 'POINTSOURCE', { mains: 'light' }),
  wallLight: f('power', 'Wandleuchte', 'Wall light', '', [200, 100, 200], 'wall', 'IFCLIGHTFIXTURE', 'POINTSOURCE', { z: 1.9, outside: true, mains: 'light' }),
  floodLight: f('power', 'Außenstrahler mit Bewegungsmelder', 'Outdoor floodlight with motion sensor', 'M', [220, 150, 180], 'wall', 'IFCLIGHTFIXTURE', 'DIRECTIONSOURCE', { z: 2.5, outside: true, mains: 'light' }),
  inverter: f('power', 'PV-Wechselrichter', 'PV inverter', 'WR', [500, 220, 600], 'wall', 'IFCTRANSFORMER', 'INVERTER', { z: 1.5, outside: true, mains: 'own', phases: 3, amps: 20, line: 'data' }),
  battery: f('power', 'Batteriespeicher', 'Battery storage', 'BAT', [600, 400, 1200], 'floor', 'IFCELECTRICFLOWSTORAGEDEVICE', 'BATTERY', { mains: 'own', phases: 3, amps: 20, line: 'data' }),
  wallbox: f('power', 'Ladestation für E-Auto', 'EV charging station', 'EV', [280, 150, 400], 'wall', 'IFCELECTRICAPPLIANCE', 'USERDEFINED', { z: 1.2, outside: true, mains: 'own', phases: 3, amps: 20, line: 'data' }),

  station: f('auto', 'Automationsstation', 'Automation station', 'DDC', [600, 210, 800], 'wall', 'IFCCONTROLLER', 'PROGRAMMABLE', { z: 1.5, mains: 'own', amps: 10, line: 'data', object: 'controller' }),
  roomController: f('auto', 'Raumregler', 'Room controller', 'RC', [80, 25, 80], 'wall', 'IFCCONTROLLER', 'PROPORTIONAL', { z: 1.5, line: 'auto', signals: ['BUS'] }),
  presence: f('auto', 'Präsenzmelder', 'Presence detector', 'PM', [110, 110, 60], 'ceiling', 'IFCSENSOR', 'MOVEMENTSENSOR', { line: 'auto', signals: ['BUS'] }),
  windowContact: f('auto', 'Fensterkontakt', 'Window contact', 'FK', [60, 15, 20], 'wall', 'IFCSENSOR', 'CONTACTSENSOR', { z: 2.0, line: 'auto', signals: ['DI'] }),
  co2: f('auto', 'CO₂- und Feuchtefühler', 'CO₂ and humidity sensor', 'CO₂', [80, 25, 80], 'wall', 'IFCSENSOR', 'CO2SENSOR', { z: 1.5, line: 'auto', signals: ['AI', 'AI'] }),
  leak: f('auto', 'Wassermelder', 'Water leak detector', 'H₂O', [80, 30, 40], 'wall', 'IFCSENSOR', 'MOISTURESENSOR', { z: 0.05, line: 'auto', signals: ['DI'] }),
  blind: f('auto', 'Rollladen- oder Jalousieantrieb', 'Shutter or blind drive', 'J', [80, 40, 80], 'wall', 'IFCACTUATOR', 'ELECTRICACTUATOR', { z: 2.2, mains: 'light', line: 'auto', signals: ['DO', 'DO'], object: 'actuator' }),
  weather: f('auto', 'Wetterstation', 'Weather station', 'WS', [120, 120, 120], 'wall', 'IFCSENSOR', 'WINDSENSOR', { z: 2.6, outside: true, line: 'auto', signals: ['BUS'] }),
  pushButton: f('auto', 'Bustaster', 'Bus push button', 'T', [80, 15, 80], 'wall', SW, 'MOMENTARYSWITCH', { z: 1.05, line: 'auto', signals: ['BUS'] }),
  energyMeter: f('auto', 'Energiezähler mit Schnittstelle', 'Energy meter with interface', 'EZ', [120, 80, 150], 'wall', 'IFCFLOWMETER', 'ENERGYMETER', { z: 1.6, line: 'auto', signals: ['BUS'] }),
  display: f('auto', 'Bedientafel', 'Operator panel', 'BT', [250, 30, 180], 'wall', 'IFCCOMMUNICATIONSAPPLIANCE', 'NOTDEFINED', { z: 1.5, line: 'data', poe: true }),

  alarmPanel: f('safe', 'Alarmzentrale', 'Alarm panel', 'EMZ', [350, 120, 400], 'wall', 'IFCCONTROLLER', 'MULTIPOSITION', { z: 1.5, mains: 'own', amps: 10, line: 'data', object: 'controller' }),
  smoke: f('safe', 'Rauchwarnmelder', 'Smoke alarm', 'RM', [110, 110, 50], 'ceiling', 'IFCSENSOR', 'SMOKESENSOR'),
  heatDetector: f('safe', 'Wärmemelder', 'Heat detector', 'WM', [110, 110, 50], 'ceiling', 'IFCSENSOR', 'HEATSENSOR'),
  coDetector: f('safe', 'CO-Warnmelder', 'CO alarm', 'CO', [120, 40, 80], 'wall', 'IFCSENSOR', 'COSENSOR', { z: 1.5 }),
  callPoint: f('safe', 'Handmelder', 'Manual call point', 'HM', [90, 50, 90], 'wall', 'IFCALARM', 'MANUALPULLBOX', { z: 1.4, line: 'alarm', signals: ['DI'] }),
  siren: f('safe', 'Sirene mit Blitzleuchte', 'Siren with strobe', 'SI', [200, 90, 280], 'wall', 'IFCALARM', 'SIREN', { z: 2.6, outside: true, line: 'alarm', signals: ['DO'] }),
  motion: f('safe', 'Bewegungsmelder, Einbruch', 'Motion detector, intrusion', 'BM', [70, 50, 120], 'wall', 'IFCSENSOR', 'MOVEMENTSENSOR', { z: 2.2, line: 'alarm', signals: ['DI'] }),
  doorContact: f('safe', 'Türkontakt', 'Door contact', 'TK', [60, 15, 20], 'wall', 'IFCSENSOR', 'CONTACTSENSOR', { z: 2.0, line: 'alarm', signals: ['DI'] }),
  camera: f('safe', 'Kamera', 'Camera', 'CAM', [120, 120, 110], 'wall', 'IFCAUDIOVISUALAPPLIANCE', 'CAMERA', { z: 2.5, outside: true, line: 'data', poe: true }),
  intercom: f('safe', 'Türsprechstelle', 'Door station', 'TS', [130, 40, 260], 'wall', 'IFCCOMMUNICATIONSAPPLIANCE', 'NOTDEFINED', { z: 1.45, outside: true, line: 'data', poe: true }),
  reader: f('safe', 'Zutrittsleser', 'Access reader', 'ZK', [80, 30, 120], 'wall', 'IFCSENSOR', 'IDENTIFIERSENSOR', { z: 1.1, outside: true, line: 'alarm', signals: ['BUS'] }),

  rack: f('data', 'Netzwerkschrank mit Switch', 'Network cabinet with switch', 'NV', [600, 450, 600], 'wall', 'IFCCOMMUNICATIONSAPPLIANCE', 'NETWORKAPPLIANCE', { z: 1.6, mains: 'own', amps: 16 }),
  outlet: f('data', 'Datendose 2 × RJ45', 'Data outlet 2 × RJ45', 'D', [80, 15, 80], 'wall', OUT, 'DATAOUTLET', { z: 0.3, line: 'data' }),
  tv: f('data', 'Antennendose', 'Aerial outlet', 'TV', [80, 15, 80], 'wall', OUT, 'AUDIOVISUALOUTLET', { z: 0.3, line: 'data' }),
  accessPoint: f('data', 'WLAN-Zugangspunkt', 'Wi-Fi access point', 'AP', [200, 200, 45], 'ceiling', 'IFCCOMMUNICATIONSAPPLIANCE', 'ROUTER', { line: 'data', poe: true }),
  recorder: f('data', 'Videorekorder, Server', 'Video recorder, server', 'NVR', [440, 400, 90], 'wall', 'IFCCOMMUNICATIONSAPPLIANCE', 'COMPUTER', { z: 2.05, mains: 'socket', line: 'data' }),

  car: f('garage', 'Stellplatz mit Fahrzeug', 'Parking space with car', 'PKW', [1850, 4700, 1650], 'floor', 'IFCTRANSPORTELEMENT', 'NOTDEFINED', { object: 'appliance' }),
  gateDrive: f('garage', 'Garagentorantrieb', 'Garage door drive', 'A', [250, 400, 150], 'ceiling', 'IFCACTUATOR', 'ELECTRICACTUATOR', { mains: 'own', amps: 16, line: 'auto', signals: ['DO', 'DI', 'DI'], object: 'actuator' }),
  workbench: f('garage', 'Werkbank', 'Workbench', 'WB', [1500, 700, 850], 'floor', 'IFCFURNITURE', 'DESK', { object: 'appliance' }),
  cabinet: f('garage', 'Werkzeugschrank', 'Tool cabinet', 'WS', [900, 450, 1900], 'floor', 'IFCFURNITURE', 'FILECABINET', { object: 'appliance' }),
  heavyRack: f('garage', 'Schwerlastregal', 'Heavy-duty shelf', 'R', [1200, 500, 2000], 'floor', 'IFCFURNITURE', 'SHELF', { object: 'appliance' }),
  tyreRack: f('garage', 'Reifenregal', 'Tyre rack', 'RR', [1200, 400, 1800], 'floor', 'IFCFURNITURE', 'SHELF', { object: 'appliance' }),
  ceilingRack: f('garage', 'Deckenlagerung', 'Ceiling storage', 'DL', [2000, 1000, 400], 'ceiling', 'IFCFURNITURE', 'SHELF', { object: 'appliance' }),
  bikes: f('garage', 'Fahrradständer', 'Bicycle stand', 'FR', [1200, 1850, 1100], 'floor', 'IFCFURNITURE', 'USERDEFINED', { object: 'appliance' }),
  drain: f('garage', 'Bodenablauf', 'Floor drain', 'BA', [200, 200, 60], 'floor', 'IFCWASTETERMINAL', 'FLOORTRAP', { object: 'sanitary' }),
  garageVent: f('garage', 'Lüftungsöffnung', 'Ventilation opening', 'LÜ', [300, 40, 200], 'wall', 'IFCAIRTERMINAL', 'GRILLE', { z: 0.3, outside: true, object: 'airTerminal' }),
  sprinkler: f('fire', 'Sprinkler', 'Sprinkler head', 'SP', [60, 60, 60], 'ceiling', 'IFCFIRESUPPRESSIONTERMINAL', 'SPRINKLER', { object: 'sprinkler', look: [[0, 0, 0.75, 1, 1, 1], [0.35, 0.35, 0.15, 0.65, 0.65, 0.75], [0.15, 0.15, 0, 0.85, 0.85, 0.15]] }),
  fireTank: f('fire', 'Löschwasserbehälter', 'Fire water tank', 'LWB', [4000, 2000, 2400], 'floor', 'IFCTANK', 'STORAGE', { object: 'fire' }),
  firePumps: f('fire', 'Sprinklerpumpen mit Schaltschrank', 'Sprinkler pumps with control panel', 'SPP', [1800, 900, 1500], 'floor', 'IFCPUMP', 'NOTDEFINED', { object: 'fire', mains: 'own', phases: 3, amps: 63, line: 'fire', signals: ['DI', 'DI'], look: [[0, 0, 0, 1, 1, 0.1], [0.05, 0.2, 0.1, 0.4, 0.8, 0.5], [0.45, 0.2, 0.1, 0.65, 0.8, 0.4], [0.72, 0.1, 0.1, 1, 0.5, 1]] }),
  alarmValve: f('fire', 'Alarmventilstation', 'Alarm valve station', 'AVS', [500, 400, 1500], 'floor', 'IFCVALVE', 'USERDEFINED', { object: 'fire', line: 'fire', signals: ['DI'], look: [[0.35, 0.35, 0, 0.65, 0.65, 1], [0.15, 0.15, 0.4, 0.85, 0.85, 0.65], [0, 0.4, 0.75, 0.35, 0.6, 0.9]] }),
  hoseCabinet: f('fire', 'Wandhydrant', 'Hose cabinet', 'WH', [700, 200, 800], 'wall', 'IFCFIRESUPPRESSIONTERMINAL', 'HOSEREEL', { z: 1.2, object: 'fire' }),
  extinguisher: f('fire', 'Feuerlöscher', 'Fire extinguisher', 'FL', [180, 180, 550], 'wall', 'IFCFIRESUPPRESSIONTERMINAL', 'USERDEFINED', { z: 0.8, object: 'fire', look: [[0.05, 0.05, 0, 0.95, 0.95, 0.8], [0.35, 0.35, 0.8, 0.65, 0.65, 1]] }),
  fireDetector: f('fire', 'Brandmelder, Rauch', 'Fire detector, smoke', 'BM', [110, 110, 50], 'ceiling', 'IFCSENSOR', 'SMOKESENSOR', { line: 'fire', signals: ['DI'] }),
  firePanel: f('fire', 'Brandmelderzentrale', 'Fire alarm panel', 'BMZ', [450, 200, 600], 'wall', 'IFCCONTROLLER', 'MULTIPOSITION', { z: 1.5, mains: 'own', amps: 16, line: 'data', object: 'fire' }),

  exitSign: f('fire', 'Rettungszeichenleuchte, Wand', 'Exit sign, wall', 'RZ', [300, 40, 170], 'wall', 'IFCLIGHTFIXTURE', 'SECURITYLIGHTING', { z: 2.27, object: 'escape', mains: 'light' }),
  exitSignHang: f('fire', 'Rettungszeichenleuchte, Decke', 'Exit sign, ceiling', 'RZ', [300, 40, 200], 'ceiling', 'IFCLIGHTFIXTURE', 'SECURITYLIGHTING', { object: 'escape', mains: 'light' }),
  escapeLight: f('fire', 'Sicherheitsleuchte', 'Emergency light', 'SL', [120, 120, 50], 'ceiling', 'IFCLIGHTFIXTURE', 'SECURITYLIGHTING', { mains: 'light' }),
  escapePlan: f('fire', 'Flucht- und Rettungsplan', 'Escape and rescue plan', 'FRP', [420, 15, 300], 'wall', 'IFCFURNITURE', 'USERDEFINED', { z: 1.6, object: 'escape' }),

  airSupply: f('air', 'Zuluftauslass', 'Supply air outlet', 'ZU', [400, 400, 60], 'ceiling', 'IFCAIRTERMINAL', 'DIFFUSER', { object: 'airTerminal', look: [[0, 0, 0, 1, 1, 0.3], [0.2, 0.2, 0.3, 0.8, 0.8, 1]] }),
  airExtract: f('air', 'Abluftventil', 'Extract air valve', 'AB', [200, 200, 60], 'ceiling', 'IFCAIRTERMINAL', 'GRILLE', { object: 'airTerminal', look: [[0, 0, 0, 1, 1, 0.3], [0.2, 0.2, 0.3, 0.8, 0.8, 1]] }),
  airUnit: f('air', 'Lüftungszentralgerät', 'Air handling unit', 'RLT', [4200, 1500, 2100], 'floor', 'IFCUNITARYEQUIPMENT', 'AIRHANDLER', { object: 'ahu', mains: 'own', phases: 3, amps: 32, line: 'auto', signals: ['BUS'], look: [[0, 0, 0, 1, 1, 0.05], [0, 0, 0.05, 0.245, 1, 1], [0.25, 0, 0.05, 0.495, 1, 1], [0.5, 0, 0.05, 0.745, 1, 1], [0.75, 0, 0.05, 1, 1, 1]] }),
  airGrille: f('air', 'Wetterschutzgitter', 'Weather louvre', 'WG', [1400, 80, 700], 'wall', 'IFCAIRTERMINAL', 'LOUVRE', { z: 3, outside: true, object: 'airTerminal' }),

  acCassette: f('air', 'Raumklimagerät, Deckenkassette', 'Room AC unit, ceiling cassette', 'KG', [570, 570, 250], 'ceiling', 'IFCUNITARYEQUIPMENT', 'SPLITSYSTEM', { object: 'airTerminal', mains: 'socket', line: 'auto', signals: ['BUS'], look: [[0.06, 0.06, 0.14, 0.94, 0.94, 1], [0, 0, 0, 1, 1, 0.14]] }),
  acWall: f('air', 'Raumklimagerät, Wandgerät', 'Room AC unit, wall', 'KG', [850, 220, 300], 'wall', 'IFCUNITARYEQUIPMENT', 'SPLITSYSTEM', { z: 2.35, object: 'airTerminal', mains: 'socket', line: 'auto', signals: ['BUS'] }),
  acOutdoor: f('air', 'Klima-Außeneinheit', 'AC outdoor unit', 'KA', [1240, 770, 1700], 'floor', 'IFCUNITARYEQUIPMENT', 'SPLITSYSTEM', { outside: true, object: 'ahu', mains: 'own', phases: 3, amps: 40, line: 'auto', signals: ['BUS'], look: [[0, 0, 0, 1, 1, 0.92], [0.05, 0.12, 0.92, 0.47, 0.88, 1], [0.53, 0.12, 0.92, 0.95, 0.88, 1]] }),

  toilet: f('water', 'WC', 'Toilet', 'WC', [370, 550, 1100], 'floor', 'IFCSANITARYTERMINAL', 'TOILETPAN', { object: 'sanitary', look: [[0, 0.28, 0.15, 1, 1, 0.38], [0, 0, 0, 1, 0.28, 1]] }),
  urinal: f('water', 'Urinal', 'Urinal', 'UR', [320, 350, 600], 'wall', 'IFCSANITARYTERMINAL', 'URINAL', { z: 0.95, object: 'sanitary' }),
  basin: f('water', 'Waschtisch', 'Wash basin', 'WT', [550, 450, 180], 'wall', 'IFCSANITARYTERMINAL', 'WASHHANDBASIN', { z: 0.76, object: 'sanitary', look: [[0, 0, 0.35, 1, 1, 1], [0.35, 0.15, 0, 0.65, 0.6, 0.35]] }),
  waterHeater: f('water', 'Kleindurchlauferhitzer', 'Small instantaneous water heater', 'DLE', [190, 90, 140], 'wall', 'IFCELECTRICAPPLIANCE', 'TANKLESSWATERHEATER', { z: 0.45, mains: 'own', amps: 16, object: 'appliance' }),
  lifting: f('water', 'Hebeanlage Schmutzwasser', 'Waste water lifting station', 'HA', [800, 600, 700], 'floor', 'IFCPUMP', 'SUMPPUMP', { object: 'sanitary', mains: 'own', phases: 3, amps: 16, line: 'auto', signals: ['DI'] }),
  waterEntry: f('water', 'Hausanschluss Trinkwasser mit Filter', 'Drinking water entry with filter', 'HAE', [800, 250, 500], 'wall', 'IFCVALVE', 'USERDEFINED', { z: 1.2, object: 'sanitaryValve', look: [[0, 0.4, 0.45, 1, 0.6, 0.6], [0.1, 0.2, 0.4, 0.25, 0.8, 0.9], [0.45, 0.2, 0, 0.6, 0.8, 0.75], [0.78, 0.2, 0.4, 0.92, 0.8, 0.9]] }),

  desk: f('office', 'Schreibtisch mit Stuhl', 'Desk with chair', 'AP', [1600, 1500, 1100], 'floor', 'IFCFURNITURE', 'DESK', { object: 'furniture', look: [[0, 0, 0.64, 1, 0.53, 0.67], [0, 0.02, 0, 0.03, 0.51, 0.64], [0.97, 0.02, 0, 1, 0.51, 0.64], [0.35, 0.1, 0.7, 0.65, 0.14, 1], [0.35, 0.62, 0.38, 0.65, 0.92, 0.45], [0.35, 0.92, 0.38, 0.65, 0.97, 0.95], [0.47, 0.74, 0, 0.53, 0.8, 0.38]] }),
  meetingTable: f('office', 'Besprechungstisch mit Stühlen', 'Meeting table with chairs', 'BT', [2600, 2200, 950], 'floor', 'IFCFURNITURE', 'TABLE', { object: 'furniture', look: [[0, 0.25, 0.74, 1, 0.75, 0.79], [0.1, 0.45, 0, 0.16, 0.55, 0.74], [0.84, 0.45, 0, 0.9, 0.55, 0.74], ...[0.08, 0.4, 0.72].flatMap((x): [number, number, number, number, number, number][] => [[x, 0.03, 0, x + 0.18, 0.2, 0.48], [x, 0, 0.48, x + 0.18, 0.03, 1], [x, 0.8, 0, x + 0.18, 0.97, 0.48], [x, 0.97, 0.48, x + 0.18, 1, 1]])] }),
  chairs: f('office', 'Stuhlreihe', 'Row of chairs', 'ST', [3300, 550, 850], 'floor', 'IFCFURNITURE', 'CHAIR', { object: 'furniture', look: [0, 1, 2, 3, 4, 5].flatMap((i): [number, number, number, number, number, number][] => [[i / 6 + 0.01, 0.1, 0, i / 6 + 0.15, 1, 0.52], [i / 6 + 0.01, 0, 0, i / 6 + 0.15, 0.1, 1]]) }),
  counter: f('office', 'Empfangstheke', 'Reception desk', 'EM', [3200, 1000, 1100], 'floor', 'IFCFURNITURE', 'DESK', { object: 'furniture', look: [[0, 0.8, 0, 1, 1, 1], [0, 0, 0.62, 1, 0.8, 0.67], [0, 0, 0, 0.03, 0.8, 0.62], [0.97, 0, 0, 1, 0.8, 0.62]] }),
  serverRack: f('office', 'Serverschrank', 'Server rack', 'SR', [600, 1000, 2000], 'floor', 'IFCCOMMUNICATIONSAPPLIANCE', 'COMPUTER', { object: 'controller', mains: 'own', amps: 16, line: 'data' }),
  packTable: f('office', 'Packtisch', 'Packing table', 'PT', [2000, 800, 1700], 'floor', 'IFCFURNITURE', 'TABLE', { object: 'furniture', look: [[0, 0, 0.48, 1, 1, 0.53], [0, 0, 0, 0.04, 1, 0.48], [0.96, 0, 0, 1, 1, 0.48], [0, 0, 0.53, 0.04, 0.08, 1], [0.96, 0, 0.53, 1, 0.08, 1], [0, 0, 0.92, 1, 0.35, 0.95]] }),
  palletRack: f('office', 'Palettenregal', 'Pallet rack', 'PR', [2800, 1100, 2400], 'floor', 'IFCFURNITURE', 'SHELF', { object: 'shelf', look: [[0, 0, 0, 0.03, 0.08, 1], [0.97, 0, 0, 1, 0.08, 1], [0, 0.92, 0, 0.03, 1, 1], [0.97, 0.92, 0, 1, 1, 1], [0, 0, 0.05, 1, 1, 0.09], [0, 0, 0.45, 1, 1, 0.5], [0, 0, 0.82, 1, 1, 0.87], [0.06, 0.08, 0.09, 0.47, 0.92, 0.38], [0.53, 0.08, 0.5, 0.94, 0.92, 0.75]] }),
  liftCar: f('office', 'Aufzug', 'Lift', 'AZ', [1400, 1700, 2300], 'floor', 'IFCTRANSPORTELEMENT', 'ELEVATOR', { object: 'controller', mains: 'own', phases: 3, amps: 32 }),
  bollard: f('garage', 'Anfahrschutz', 'Impact guard', 'AS', [120, 120, 600], 'floor', 'IFCRAILING', 'GUARDRAIL', { object: 'field' }),
};
export const FIXTURE_KINDS = Object.keys(FIXTURES) as FixtureKind[];
export const isFixture = (k: string): k is FixtureKind => k in FIXTURES;

/** Own planning values. The engineer changes them in the electrical planning. */
export const ELECTRIC: Electric = { method: 'B2', factor: 1, dropLight: 3, dropOther: 5, sockets: 8, lights: 12, days: 30, poe: null, functions: [] };
export const electricOf = (b: Building): Electric => ({ ...ELECTRIC, ...b.electric });
export const sizeOf = (x: Fixture): readonly [number, number, number] => x.size ?? FIXTURES[x.kind].size;
/** Lower and upper edge above the finished floor, m. */
export function heightOf(x: Fixture, storey: Storey): [number, number] {
  const { mount, z } = FIXTURES[x.kind];
  const h = sizeOf(x)[2] / 1000;
  // A drain lies in the floor.
  if (x.kind === 'drain') return [-h, 0];
  if (mount === 'floor') return [0, h];
  if (mount === 'ceiling') { const top = x.z ?? storey.ceiling ?? storey.height; return [top - h, top]; }
  const m = Math.max(h / 2, Math.min(storey.height - h / 2, x.z ?? z ?? 1));
  return [m - h / 2, m + h / 2];
}

type Seat = Pick<Fixture, 'x' | 'y' | 'turns'>;
const r3 = (v: number) => Math.round(v * 1000) / 1000 || 0;
/** Where a part goes when the pointer is at a place: on the next wall, under the ceiling, on the floor or outside. */
export function seatOf(b: Building, s: Storey, kind: FixtureKind, x: number, y: number, size: readonly number[] = FIXTURES[kind].size, turns: Fixture['turns'] = 0): Seat | null {
  const t = FIXTURES[kind];
  const room = roomAt(s, x, y);
  if (!room) {
    if (!t.outside || (t.mount !== 'wall' && kind !== 'acOutdoor') || (x > 0 && y > 0 && x < b.length && y < b.width)) return null;
    const to = [-y, x - b.length, y - b.width, -x];
    const side = to.indexOf(Math.max(...to));
    const off = b.outerWall + size[1]! / 2000 + (kind === 'acOutdoor' ? 0.3 : 0);
    const along = (v: number, len: number) => r3(Math.max(size[0]! / 2000, Math.min(len - size[0]! / 2000, v)));
    // The back faces the house.
    return side === 0 ? { x: along(x, b.length), y: r3(-off), turns: 2 } : side === 1 ? { x: r3(b.length + off), y: along(y, b.width), turns: 3 } : side === 2 ? { x: along(x, b.length), y: r3(b.width + off), turns: 0 } : { x: r3(-off), y: along(y, b.width), turns: 1 };
  }
  if (t.mount === 'wall') return onRoomWall(b, room, x, y, size);
  if (t.mount === 'floor' && kind !== 'car' && kind !== 'drain' && kind !== 'bollard') return onRoomWall(b, room, x, y, size, 0.02);
  const turned = turns % 2 ? [size[1]!, size[0]!] : size;
  return { ...inRoom(b, room, x, y, turned), turns };
}

function edit(d: Design, run: (b: Building) => boolean): Design | null {
  if (!d.building) return null;
  const next = cloneDesign(d);
  return run(next.building!) ? next : null;
}
export function addFixture(d: Design, storey: string, kind: FixtureKind, name: string, x: number, y: number): { design: Design; id: string } | null {
  const id = uid('fx');
  const design = edit(d, (b) => {
    const s = b.storeys.find((q) => q.id === storey);
    // A car stands along the longer side of the room.
    const room = s && roomAt(s, x, y);
    const seat = s && seatOf(b, s, kind, x, y, FIXTURES[kind].size, kind === 'car' && room && room.l > room.w ? 1 : 0);
    if (!seat) return false;
    (b.fixtures ??= []).push({ id, kind, name, storey, ...seat });
    return true;
  });
  return design && { design, id };
}
export function moveFixture(d: Design, storey: string, id: string, x: number, y: number): Design | null {
  return edit(d, (b) => {
    const q = b.fixtures?.find((k) => k.id === id);
    // On the roof a part stands where it is put, as long as it stays on the roof.
    if (q?.storey === ROOF_ID) { const [w, h] = q.turns % 2 ? [sizeOf(q)[1], sizeOf(q)[0]] : sizeOf(q); const on = (v: number, half: number, len: number) => Math.round(Math.max(half, Math.min(len - half, v)) * 100) / 100; q.x = on(x, w / 2000, b.length); q.y = on(y, h / 2000, b.width); return true; }
    const s = b.storeys.find((k) => k.id === storey);
    const seat = q && s && seatOf(b, s, q.kind, x, y, sizeOf(q), q.turns);
    if (!seat) return false;
    Object.assign(q, seat, { storey });
    return true;
  });
}
/** Undefined values go back to the usual ones. */
export function editFixtures(d: Design, ids: readonly string[], patch: Partial<Fixture>): Design | null {
  return edit(d, (b) => {
    const list = b.fixtures?.filter((q) => ids.includes(q.id)) ?? [];
    for (const q of list) {
      Object.assign(q, patch);
      for (const k of Object.keys(patch) as (keyof Fixture)[]) if (patch[k] === undefined) delete q[k];
      // Another size keeps the back on the wall.
      const s = b.storeys.find((k) => k.id === q.storey);
      if (patch.size && s) Object.assign(q, seatOf(b, s, q.kind, q.x, q.y, sizeOf(q), q.turns));
    }
    return list.length > 0;
  });
}
export function removeFixtures(d: Design, ids: readonly string[]): Design | null {
  return edit(d, (b) => {
    const n = b.fixtures?.length ?? 0;
    b.fixtures = b.fixtures?.filter((q) => !ids.includes(q.id));
    const left = b.fixtures?.length ?? 0;
    if (!left) delete b.fixtures;
    return left < n;
  });
}
export const editElectric = (d: Design, patch: Partial<Electric>): Design | null => edit(d, (b) => { b.electric = { ...b.electric, ...patch }; return true; });

// ---- Equipment of a room ----
/** Own planning values per use of the room: wall length per socket, least number, data outlets, smoke alarm. The engineer adds or removes. */
const EQUIP: Record<RoomUse, { every: number; least: number; data?: number; smoke?: boolean; z?: number }> = {
  living: { every: 3, least: 4, data: 2 }, dining: { every: 4, least: 2 }, kitchen: { every: 2, least: 4, z: 1.15 }, study: { every: 2.5, least: 4, data: 2 }, bedroom: { every: 3.5, least: 3, data: 1, smoke: true },
  office: { every: 6, least: 3, data: 1 }, meeting: { every: 7, least: 2, data: 1 }, conference: { every: 7, least: 6, data: 4 }, reception: { every: 8, least: 4, data: 2 }, server: { every: 3, least: 4, data: 2, z: 1.15 }, wc: { every: 99, least: 1, z: 1.15 },
  hvac: { every: 9, least: 2, z: 1.15 }, fire: { every: 9, least: 2, z: 1.15 }, electric: { every: 9, least: 1, z: 1.15 }, packing: { every: 6, least: 4, z: 1.15 }, stairwell: { every: 99, least: 1 }, lift: { every: 99, least: 0 },
  bath: { every: 99, least: 1, z: 1.15 }, hall: { every: 6, least: 1, smoke: true }, laundry: { every: 4, least: 2, z: 1.15 }, plant: { every: 6, least: 2, z: 1.15 }, storage: { every: 8, least: 1, z: 1.15 }, garage: { every: 6, least: 2, z: 1.15 }, other: { every: 4, least: 2 },
};
export const onEdge = (r: HouseRoom, o: Opening) => (o.dir ? (Math.abs(o.x - r.x) < 0.06 || Math.abs(o.x - r.x - r.l) < 0.06) && o.y > r.y && o.y < r.y + r.w : (Math.abs(o.y - r.y) < 0.06 || Math.abs(o.y - r.y - r.w) < 0.06) && o.x > r.x && o.x < r.x + r.l);
/** Places along the walls of a room, every 0.1 m, clear of openings, corners and what stands at the wall. */
export function wallPlaces(d: Design, s: Storey, r: HouseRoom, from: number, to: number): [number, number][] {
  const b = d.building!;
  const own = s.openings.filter((o) => onEdge(r, o));
  const bodies = [...b.items.filter((i) => i.storey === s.id).map((i) => ({ x: i.x, y: i.y, size: i.size, turns: i.turns, low: 0, high: i.size[2] / 1000 })),
    ...d.circuits.filter((c) => c.type !== 'floor').flatMap((c) => c.consumers.filter((u) => u.place?.storey === s.id).map((u) => ({ x: u.place!.x, y: u.place!.y, size: u.place!.size, turns: u.place!.turns, low: 0, high: 1.2 }))),
    ...(b.fixtures ?? []).filter((q) => q.storey === s.id).map((q) => { const [low, high] = heightOf(q, s); return { x: q.x, y: q.y, size: sizeOf(q), turns: q.turns, low, high }; })];
  const clear = (x: number, y: number, dir: 0 | 1) => !own.some((o) => o.dir === dir && (dir ? Math.abs(o.x - x) < 0.3 : Math.abs(o.y - y) < 0.3) && rangeOf(o)[0] < to && rangeOf(o)[1] > from && Math.abs(dir ? o.y - y : o.x - x) < o.width / 2 + 0.2)
    && !bodies.some((q) => { const [a, c] = q.turns % 2 ? [q.size[1]! / 2000, q.size[0]! / 2000] : [q.size[0]! / 2000, q.size[1]! / 2000]; return q.low < to && q.high > from && Math.abs(q.x - x) < a + 0.12 && Math.abs(q.y - y) < c + 0.12; });
  const out: [number, number][] = [];
  const e = 0.12;
  for (let u = 0.4; u <= r.l - 0.4; u += 0.1) if (clear(r.x + u, r.y + e, 0)) out.push([r3(r.x + u), r3(r.y + e)]);
  for (let u = 0.4; u <= r.w - 0.4; u += 0.1) if (clear(r.x + r.l - e, r.y + u, 1)) out.push([r3(r.x + r.l - e), r3(r.y + u)]);
  for (let u = r.l - 0.4; u >= 0.4; u -= 0.1) if (clear(r.x + u, r.y + r.w - e, 0)) out.push([r3(r.x + u), r3(r.y + r.w - e)]);
  for (let u = r.w - 0.4; u >= 0.4; u -= 0.1) if (clear(r.x + e, r.y + u, 1)) out.push([r3(r.x + e), r3(r.y + u)]);
  return out;
}
/** Boxes that stay free, in building coordinates and plant height: headroom of the stairs and the space in front of doors and windows. */
function keepFree(d: Design): { min: number[]; max: number[] }[] {
  const { ox, oy, levels } = frameOf(d.building!);
  const home = (z: { min: readonly number[]; max: readonly number[] }) => ({ min: [z.min[0]! + ox, z.min[1]! + oy, z.min[2]!], max: [z.max[0]! + ox, z.max[1]! + oy, z.max[2]!] });
  return [...gaps(d).flatMap((g) => g.zones.map(home)), ...stairsOf(d).flatMap((x) => x.treads.map((t) => {
    const [xs, ys] = [t.poly.map((p) => p[0]), t.poly.map((p) => p[1])];
    const z = levels[x.from]! + t.z;
    // Below the tread are its timber and the stringers.
    return home({ min: [Math.min(...xs), Math.min(...ys), z - 0.4], max: [Math.max(...xs), Math.max(...ys), z + x.stair.headroom] });
  }))];
}
export type EquipPart = 'power' | 'data' | 'safe';
/** Gives rooms the usual equipment. A group a room already has stays as it is, so nothing is doubled or moved. */
export function equip(design: Design, rooms: readonly string[], parts: readonly EquipPart[], name: (k: FixtureKind) => string): { design: Design; added: number } {
  const d = cloneDesign(design);
  const b = d.building!;
  const list = (b.fixtures ??= []);
  const before = list.length;
  const zones = keepFree(d);
  const levels = frameOf(b).levels;
  const wanted = new Set(rooms);
  for (const [n, s] of b.storeys.entries()) for (const r of s.rooms) {
    if (!wanted.has(r.id)) continue;
    // Only what reaches into this room matters.
    const near = zones.filter((z) => z.max[2]! > levels[n]! && z.min[2]! < levels[n]! + s.height && z.max[0]! > r.x - 0.2 && z.min[0]! < r.x + r.l + 0.2 && z.max[1]! > r.y - 0.2 && z.min[1]! < r.y + r.w + 0.2);
    const hits = (x: Fixture) => { const q = bodyOf(d, x); return !!q && near.some((z) => [0, 1, 2].every((k) => q.min[k]! < z.max[k]! - 0.005 && q.max[k]! > z.min[k]! + 0.005)); };
    const has = (...k: FixtureKind[]) => list.some((q) => q.storey === s.id && k.includes(q.kind) && roomAt(s, q.x, q.y)?.id === r.id);
    const made = (kind: FixtureKind, x: number, y: number, z?: number): Fixture | null => { const seat = seatOf(b, s, kind, x, y); return seat && { id: uid('fx'), kind, name: name(kind), storey: s.id, ...seat, ...(z !== undefined && { z }) }; };
    /** The first place without a conflict; the wished one if there is none, so that the clash test names it. */
    const add = (kind: FixtureKind, places: Iterable<readonly [number, number]>, z?: number) => { let first: Fixture | null = null; for (const [x, y] of places) { const q = made(kind, x, y, z); if (!q) continue; first ??= q; if (!hits(q)) { list.push(q); return; } } if (first) list.push(first); };
    /** The wished place at the ceiling and those around it, near ones first. Lights stay apart from each other. */
    const around = function* (x: number, y: number): Generator<[number, number]> {
      const here = list.filter((q) => q.storey === s.id && FIXTURES[q.kind].mount === 'ceiling');
      const clear = (u: number, v: number) => !here.some((q) => Math.hypot(q.x - u, q.y - v) < 0.6 || (q.kind === 'acCassette' && Math.max(Math.abs(q.x - u) - sizeOf(q)[0] / 2000, Math.abs(q.y - v) - sizeOf(q)[1] / 2000) < 0.36));
      if (clear(x, y)) yield [x, y];
      const out: [number, number][] = [];
      for (let u = r.x + 0.3; u <= r.x + r.l - 0.3; u += 0.1) for (let v = r.y + 0.3; v <= r.y + r.w - 0.3; v += 0.1) if (clear(u, v)) out.push([r3(u), r3(v)]);
      yield* out.sort((p, q) => Math.hypot(p[0] - x, p[1] - y) - Math.hypot(q[0] - x, q[1] - y));
    };
    const want = EQUIP[r.use];
    const spread = (kind: FixtureKind, n: number, z: number) => {
      for (let i = 0; i < n; i++) { const h = z === FIXTURES[kind].z ? undefined : z; const at = wallPlaces(d, s, r, z - 0.1, z + 0.1).filter(([x, y]) => { const q = made(kind, x, y, h); return q && !hits(q); }); if (at.length) { const p = at[Math.min(at.length - 1, Math.floor(((i + 0.5) * at.length) / n))]!; add(kind, [p], h); } }
    };
    if (parts.includes('power')) {
      const doors = s.openings.filter((o) => o.kind === 'door' && onEdge(r, o));
      if (!has('switch', 'switch2', 'changeover', 'pushButton')) doors.slice(0, 2).forEach((o) => {
        // Beside the frame, on the side with more wall.
        const [u, a, len] = o.dir ? [o.y, r.y, r.w] : [o.x, r.x, r.l];
        const k = u - a > len / 2 ? -1 : 1;
        const beside = [k, -k].flatMap((n) => [0.15, 0.25, 0.4, 0.6, 0.8, 1].map((e) => u + n * (o.width / 2 + e))).filter((v) => v > a + 0.05 && v < a + len - 0.05);
        const inside = o.dir ? (o.x < r.x + r.l / 2 ? r.x + 0.12 : r.x + r.l - 0.12) : o.y < r.y + r.w / 2 ? r.y + 0.12 : r.y + r.w - 0.12;
        add(doors.length > 1 ? 'changeover' : 'switch', beside.map((v): [number, number] => (o.dir ? [inside, v] : [v, inside])));
      });
      if (!has('light', 'wallLight')) { const n = Math.max(1, Math.ceil((r.l * r.w) / 16)); for (let i = 0; i < n; i++) { const p = (i + 0.5) / n; add('light', around(r.l >= r.w ? r.x + r.l * p : r.x + r.l / 2, r.l >= r.w ? r.y + r.w / 2 : r.y + r.w * p)); } }
      if (!has('socket', 'socket2')) spread(r.use === 'bath' ? 'socket' : 'socket2', Math.max(want.least, Math.round((2 * (r.l + r.w)) / want.every)), want.z ?? 0.3);
      if (r.use === 'kitchen' && !has('cooker')) spread('cooker', 1, 0.3);
    }
    if (parts.includes('data') && want.data && !has('outlet')) spread('outlet', want.data, 0.3);
    if (parts.includes('safe') && want.smoke && !has('smoke')) add('smoke', around(r.x + r.l / 2 + (r.l >= r.w ? Math.min(0.8, r.l / 4) : 0), r.y + r.w / 2 + (r.l >= r.w ? 0 : Math.min(0.8, r.w / 4))));
  }
  if (!list.length) delete b.fixtures;
  return { design: d, added: list.length - before };
}

/** Free height under equipment on a flat roof, m. An own starting value. */
export const ROOF_FRAME = 0.4;
/** Footprint and body in building coordinates (x, y) and plant height. */
export function bodyOf(d: Design, x: Fixture): { min: [number, number, number]; max: [number, number, number]; storey: number } | null {
  const b = d.building!;
  const storey = storeyNo(b, x.storey);
  if (storey < 0) return null;
  const size = sizeOf(x);
  const [p, q] = x.turns % 2 ? [size[1] / 2000, size[0] / 2000] : [size[0] / 2000, size[1] / 2000];
  const top = storey === b.storeys.length;
  const [lo, hi] = heightOf(x, b.storeys[storey] ?? { ...b.storeys[storey - 1]!, height: 4 });
  // On the roof everything stands on a frame, so that the covering can be reached.
  const z = levelsOf(b)[storey]! + (top && FIXTURES[x.kind].mount === 'floor' ? ROOF_FRAME : 0);
  return { min: [x.x - p, x.y - q, z + lo], max: [x.x + p, x.y + q, z + hi], storey };
}
