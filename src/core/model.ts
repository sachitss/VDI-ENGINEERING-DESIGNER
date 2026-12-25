import type { Library } from './systems';
import type { Site } from './sun';

/** Shared project model. Every engine reads this; none of them depends on the UI. */

/** Where a number comes from. The UI and all reports always show it. */
export type Quality = 'input' | 'catalogue' | 'calculated' | 'estimate' | 'missing';

export interface Value {
  value: number | null;
  quality: Quality;
  /** Method or source, e.g. "Darcy-Weisbach / Colebrook-White". */
  source: string;
}

export type Kind =
  | 'generator' | 'separator' | 'headerS' | 'headerR'
  | 'shutoff' | 'strainer' | 'check' | 'mix3' | 'pump' | 'sensor' | 'balancing' | 'flowmeter'
  | 'tee' | 'bypassTee' | 'consumer' | 'safety' | 'expansion'
  /** Indoor unit of a split heat pump, control valve of one consumer, safety temperature limiter, air and dirt separator, vent, drain, pressure gauge. */
  | 'indoor' | 'zoneValve' | 'limiter' | 'airSep' | 'vent' | 'drain' | 'gauge'
  /** Differential pressure relief valve between supply and return, set to its opening pressure. */
  | 'relief';

export type Side = 's' | 'r'; // supply | return
export type ConsumerType = 'radiator' | 'floor' | 'ahu' | 'fancoil' | 'dhw';
export type Material = 'steel' | 'copper';

/** One component in a circuit's chain. Chains are listed in flow direction. */
export interface ChainItem { id: string; kind: Kind }

export interface ConsumerInput {
  id: string;
  name: string;
  /** Design output in kW. */
  loadKw: number;
  /** Pressure loss of the consumer itself at design flow in kPa; null = unknown. */
  dpKpa: number | null;
  /** One-way length of the main from the previous branch (or the plant room) in m. */
  mainLength: number;
  /** One-way length of the branch from main to consumer in m. */
  branchLength: number;
  /** Consumer has its own balancing valve. */
  balancing: boolean;
  /** Consumer has its own control valve: thermostatic valve at a radiator, zone valve at a floor heating manifold. */
  valve?: boolean;
  /** Where it stands in the building. Only then are its pipes routed. */
  place?: Placement;
}

/** Place of a consumer in the building. Lengths in m, sizes in mm. */
export interface Placement {
  storey: string;
  room: string;
  /** Centre of the footprint in building coordinates; not used for floor heating, which covers the room. */
  x: number; y: number;
  turns: 0 | 1 | 2 | 3;
  /** Length, depth and height until a product is assigned. */
  size: P3;
  /** Floor heating: distance between the pipes in mm. */
  spacing?: number;
  /** Floor heating: this zone is the k-th of n equal strips of a large room, counted from 0 along its longer side. */
  strip?: [k: number, n: number];
}

/** Heating curve. Every value left out has a starting value; see curves.ts. */
export interface HeatingCurve {
  /** Design outdoor temperature, room temperature and heating limit, °C. */
  outdoor?: number; room?: number; limit?: number;
  /** Exponent of the heat emitters. */
  n?: number;
  /** Setting of the controller: K supply per K outdoor, parallel shift in K, and limits of the supply temperature in °C. */
  slope?: number; level?: number; min?: number; max?: number;
  /** false = no thermostatic or zone valves, the flow stays constant. */
  zoneControl?: boolean;
}
/** How the pump is run at part load: constant pressure, proportional pressure or fixed speed. Heads in kPa. */
export interface PumpControl { mode: 'const' | 'prop' | 'fixed'; head?: number; zero?: number }

export interface CircuitInput {
  id: string;
  name: string;
  type: ConsumerType;
  supplyT: number;
  returnT: number;
  /** direct = two-pipe direct return, reverse = Tichelmann. */
  returnType: 'direct' | 'reverse';
  supply: ChainItem[];
  ret: ChainItem[];
  consumers: ConsumerInput[];
  /** Settings of the weather-led control. Absent: the curve follows from the design temperatures. */
  curve?: HeatingCurve;
  /** Floor heating manifold in the building: middle of its back, on the wall. */
  manifold?: { storey: string; x: number; y: number; turns: 0 | 1 | 2 | 3 };
}

export interface PlantInput {
  generatorName: string;
  generatorType: 'heatpump' | 'boiler' | 'districtHx';
  /** Output of one unit. */
  generatorKw: number;
  /** Units of the same kind that work as a cascade. Absent = one. */
  units?: number;
  generatorSupplyT: number;
  /** Design temperature spread of the generator circuit in K. */
  generatorSpread: number;
  /** Internal pressure loss of the generator in kPa; null = unknown. */
  generatorDpKpa: number | null;
  decoupling: 'separator' | 'buffer';
  bufferLitres: number;
  /** Hot water and heating never run at the same time: the generator covers the larger of both. */
  dhwPriority?: boolean;
  supply: ChainItem[];
  ret: ChainItem[];
}

export interface Rules {
  material: Material;
  /** Upper limit of the friction gradient in Pa/m for automatic sizing. */
  maxGradient: number;
  /** Upper velocity limit in m/s for automatic sizing. */
  maxVelocity: number;
  headerMaxVelocity: number;
  separatorMaxVelocity: number;
  /** Minimum authority accepted for mixing valves. */
  minAuthority: number;
  insulationMm: number;
  /** Minimum clear distance between insulated surfaces in mm. */
  clearanceMm: number;
  /** Joints of the valves in the plant room. Absent = flanged. */
  joints?: 'flanged' | 'threaded';
  /** Settings of the clash test; missing ones have the values of `CLASH`. */
  clash?: Partial<ClashRules>;
}

/** roof = roof structure and covering, top = solar panels, roof windows, chimneys and vents. */
export type ClashGroup = 'pipe' | 'comp' | 'free' | 'beam' | 'roof' | 'top' | 'duct' | 'tray' | 'hanger';
/** Two groups in the order of `ClashGroup`, e.g. "pipe-free". */
export type ClashPair = `${ClashGroup}-${ClashGroup}`;
export interface ClashRules {
  /** Bodies that overlap. */
  hard: boolean;
  /** Bodies closer than the minimum clear distance. */
  soft: boolean;
  /** Bodies in the clear space of another object. */
  space: boolean;
  /** Doors and windows: nothing may cross them or stand in front of them. */
  openings: boolean;
  /** Roof structure, covering and everything on the roof. */
  roof: boolean;
  /** Clear depth in front of a door and of a window in mm. On the side to which a door opens, at least its width counts. */
  doorMm: number; windowMm: number;
  /** Minimum clear distance of the test in mm. Null = the one the plant is laid out with, `Rules.clearanceMm`. */
  distanceMm: number | null;
  /** Overlap in mm that is still accepted as contact. */
  toleranceMm: number;
  /** Whether insulation counts for the clear distance only, or also as a body that must not be cut. */
  insulation: 'soft' | 'both' | 'none';
  /** Leaves out parts of the same bundle, which touch by design. */
  skipBundles: boolean;
  /** Exceptions: pairs that are not tested, or have their own minimum distance in mm. */
  pairs: Partial<Record<ClashPair, { off?: boolean; mm?: number }>>;
}
export const CLASH: ClashRules = { hard: true, soft: true, space: true, distanceMm: null, toleranceMm: 0, insulation: 'soft', skipBundles: false, pairs: {}, openings: true, roof: true, doorMm: 600, windowMm: 300 };
export const clashRules = (r: Rules): ClashRules => ({ ...CLASH, ...r.clash });

export interface RoomInput {
  length: number; width: number; height: number;
  /** Beams crossing the room in y direction: position x, width and drop below ceiling, all m. */
  beams: { id: string; x: number; width: number; drop: number }[];
  /** Doors and windows of a plain room; a building has its own on each storey. */
  openings?: RoomOpening[];
}
export type WallSide = 'back' | 'right' | 'front' | 'left';
/** `at` = middle along the wall from the back left corner, `sill` = height of the lower edge of a window, all m. */
export interface RoomOpening { id: string; kind: 'door' | 'window'; wall: WallSide; at: number; width: number; height: number; sill: number; /** Door that opens out of the room. */ outward?: boolean }

export type PropKey =
  | 'dn' | 'kvs' | 'kvsMin' | 'zeta' | 'pn' | 'tMax' | 'tMin' | 'length' | 'width' | 'height' | 'reach' | 'weight'
  | 'power' | 'dp' | 'volume' | 'headMax' | 'flowMax';

/** A value with the VDI field it was read from, e.g. "700-F06" or "970/40" for geometry 40. */
export interface ProductProp { value: number; field: string }

export type P3 = [number, number, number];

/** Building blocks of VDI 3805 record 970.02 and 970.03 this application can draw. */
export type SolidType = 'QUAD' | 'ZYLI' | 'KEGL' | 'KUGL' | 'RURO' | 'TOBO' | 'VKNT' | 'DREI' | 'REKA' | 'RERU' | 'TRAN' | 'ROTA';

/**
 * One building block in the product's own coordinates, mm. References and repetitions are
 * already resolved. For TRAN and ROTA `loops` holds the contours as [x0, y0, x1, y1, …].
 */
export interface Solid { t: SolidType; o: P3; x: P3; y: P3; p: number[]; rgb?: number; loops?: number[][] }

/** One level of detail with everything that is in the data but not drawn. */
export interface ShapeLevel {
  solids: Solid[];
  /** Block types without a drawing rule here, e.g. { RURR: 2 }. */
  omitted: Record<string, number>;
  /** Blocks whose size depends on a formula of the manufacturer. */
  formulas: number;
  /** Blocks the manufacturer trims with an auxiliary block; drawn untrimmed. */
  untrimmed: number;
}

export interface ShapePort { o: P3; d: P3; flow: 'in' | 'out' | '' }

/** Manufacturer geometry of a product: coarse = record 970.02, fine = record 970.03. */
export interface ProductShape {
  geometry: string;
  coarse?: ShapeLevel;
  fine?: ShapeLevel;
  ports: ShapePort[];
  /** In-line axis: two opposite connections, and the direction in which the product reaches furthest. */
  axis?: { a: P3; b: P3; side: P3; branch?: P3 };
  /** Envelope as the smallest box parallel to the product axes. */
  box?: { min: P3; max: P3 };
  /** Space the manufacturer asks to keep clear, records 970.11 to 970.14. */
  rooms?: { kind: RoomKind; min: P3; max: P3 }[];
}
/** Produktraum, Bedienraum, Einbringraum, Montageraum. */
export type RoomKind = 'product' | 'service' | 'delivery' | 'assembly';
/** Clear distances around an envelope in mm. Front is the side that faces the room. */
export interface Clear { left: number; right: number; back: number; front: number; bottom: number; top: number; /** What the space is for. Absent = not stated. */ use?: ClearUse }
export type ClearUse = 'service' | 'assembly' | 'maintenance';

/** A field of a data record with the names the kit has for it. */
export interface DataField { code: string; de: string; en?: string; unit?: string; /** Values 0 and 1 mean no and yes. */ yesNo?: true }
/** All records of one type (700, 710.xx, 740) of a variant. Rows follow `fields`; an empty text means not stated. */
export interface DataGroup { record: string; title?: string; fields: DataField[]; rows: string[][]; /** Rows left out to keep the project small. */ more?: number }

/**
 * Copy of a product from the VDI DMS Kit database, stored inside the project. Later changes in
 * the database never touch it, so an approved design keeps its original data.
 */
export interface ProductSnapshot {
  key: string;
  manufacturer: string;
  part: number;
  series: string;
  name: string;
  articleNo: string;
  props: Partial<Record<PropKey, ProductProp>>;
  /** Pump curve points [m³/h, m]. The kit does not store curves yet, so this is empty today. */
  curve?: [number, number][];
  /** Copied when the product is assigned. Absent in projects saved before version 0.2. */
  shape?: ProductShape;
  ean?: string;
  /** Manufacturer's choices for this variant, e.g. body material or mounting: record type, its title and the text. */
  design?: { record: string; title?: string; text: string }[];
  /** Technical data as stored in the kit. Absent in projects saved before version 0.3.2. */
  data?: DataGroup[];
  source: {
    database: string; productId: number; variant: string;
    /** Manufacturer file the kit imported. */
    file: string; edition: string; dataDate: string;
    version: number; changedAt: string;
    /** Release status and check result as set in the kit. */
    status: string; qa: string;
  };
}

/** Catalogues often name a variant only by its size; the range makes it recognisable. */
export function fullName(p: ProductSnapshot): string {
  const name = !p.series || p.name.includes(p.series) ? p.name : `${p.series}, ${p.name}`;
  const { length, width, height } = p.props;
  // Radiators are ordered by height, depth and length; the name alone does not say which one it is.
  return p.part === 6 && length && width && height ? `${name}, ${height.value} × ${width.value} × ${length.value} mm` : name;
}

/**
 * Own position of a plant component, set by the engineer. Without one the layout places the component.
 * `at` = centre in the room, m; for the generator, the separator and an indoor unit the height is their underside.
 */
export interface Place {
  at: [number, number, number];
  /** Quarter turns seen from above, and before that around the own horizontal axis, e.g. from a level into an upright pipe. */
  turns?: 0 | 1 | 2 | 3; tilt?: 0 | 1 | 2 | 3;
}

export interface Override {
  dn?: number; kvs?: number; zeta?: number; dpKpa?: number; label?: string;
  reversed?: boolean;
  /** Pump: control mode. Valve: characteristic, rangeability, control difference in K and the setting as the catalogue names it. */
  control?: PumpControl;
  valve?: { shape?: 'linear' | 'equal'; r?: number; xp?: number; setting?: string };
  /** Relief valve: opening pressure and range up to fully open, kPa. */
  relief?: { open?: number; band?: number };
  product?: ProductSnapshot;
  clear?: Clear;
  /** Further clear distances for other purposes, at most one for each. */
  clears?: Clear[];
  /** Connections of the generator product that carry the heating water, as positions in the list of the manufacturer. */
  joints?: { out?: number; in?: number };
}

/** Surface a free-standing product is fixed to or stands on. */
export type Mount = 'floor' | 'wall' | 'ceiling';

/**
 * A product set up anywhere in the room, e.g. a radiator or an air outlet. It is drawn, listed and
 * checked for clashes, but it is not connected to a pipe and takes no part in any calculation.
 */
export interface FreeProduct {
  id: string;
  product: ProductSnapshot;
  /** Centre of the footprint and underside, m. */
  x: number; y: number; z: number;
  /** Quarter turns seen from above. */
  turns: 0 | 1 | 2 | 3;
  /** Rest of the direction in degrees, more than −45 and up to 45, clockwise seen from above like the quarter turns. */
  angle?: number | undefined;
  /** Envelope in product coordinates, mm. */
  box: { min: P3; max: P3 };
  /** dimensions = length, depth and height stated by the manufacturer; the product is then drawn as a plain box. */
  basis: 'catalogue' | 'dimensions' | 'placeholder';
  /** Innermost group. */
  group?: string;
  clear?: Clear;
  /** Further clear distances for other purposes, at most one for each. */
  clears?: Clear[];
}

/**
 * Free products that are selected and moved together. `parent` makes it a subgroup. A bundle is a
 * fixed unit: its parts cannot be moved or removed one by one, and IFC gets it as one assembly.
 */
export interface Group {
  id: string; name: string; kind: 'group' | 'bundle'; parent?: string;
  /** Plant components of a group. They are selected and moved with it. A bundle has none. */
  parts?: string[];
}

export type RoomUse = 'plant' | 'storage' | 'laundry' | 'living' | 'dining' | 'kitchen' | 'study' | 'bedroom' | 'bath' | 'hall' | 'garage' | 'other'
  | 'office' | 'meeting' | 'conference' | 'reception' | 'server' | 'wc' | 'hvac' | 'fire' | 'electric' | 'packing' | 'stairwell' | 'lift';
/** Rectangular room between wall axes. The corner x, y is the one next to the origin of the building. */
export interface HouseRoom {
  id: string; name: string; use: RoomUse; x: number; y: number; l: number; w: number;
  /** Heat demand per floor area in W/m², entered by the engineer. Not a heat load calculation. */
  demand: number;
  /** Own fire compartment. Absent = after the use of the room. */
  cell?: boolean;
}
export type DoorType = 'swing' | 'double' | 'front' | 'slide' | 'pocket' | 'fold' | 'terrace' | 'sectional' | 'roller' | 'swingGate';
export type WindowType = 'turnTilt' | 'sashes' | 'fixed' | 'strip' | 'floorLength' | 'cellar';
export type OpeningType = DoorType | WindowType;
export interface Opening {
  /** Absent = swing door or turn-and-tilt window. */
  type?: OpeningType;
  /** Clear height and height of the sill above the floor, m. Absent = usual ones of the type. */
  height?: number; sill?: number;
  /** Heat transfer from the data sheet, W/(m²·K). */
  u?: number | null;
  /** Fire protection and burglary resistance the engineer asks for. */
  fire?: string; rc?: string;
  /** Sun protection. */
  shade?: 'roller' | 'venetian' | 'screen';
  /** Hinge at the other end. */
  mirror?: boolean;
  id: string; kind: 'door' | 'window'; /** Middle, on a wall axis. */ x: number; y: number; /** Wall runs in x or in y direction. */ dir: 0 | 1; width: number; /** Door in an inner wall that opens towards lower x or y. */ flip?: boolean }
export interface Storey {
  id: string; name: string;
  /** Clear height, m. */
  height: number;
  /** Floor build-up that holds pipes, and load-bearing slab under it, m. */
  buildUp: number; slab: number;
  /** Underside of a suspended ceiling above the finished floor, m. Lights, air outlets and sprinklers sit in it; ducts and trays run above it. Absent = no such ceiling. */
  ceiling?: number;
  rooms: HouseRoom[]; openings: Opening[];
}
/** One end of a pipe: `p2` = third connection of the product, `n:out` = plant port, `t:0.4` = branch on a pipe, `f1:0.75` = side of the envelope and height share. */
export interface LinkEnd { id: string; port: string }
/** Pipe between two components, asked for by the engineer. Flows from a to b. Not part of the hydraulic calculation. */
export interface Link { id: string; name: string; a: LinkEnd; b: LinkEnd; /** Null = from the connected products. */ dn: number | null; sys: string }
export type StairType = 'straight' | 'straightLanding' | 'quarterLanding' | 'halfLanding' | 'quarterWinder' | 'halfWinder' | 'spiral';
/** Stair from one storey to the next, or to the attic. Its opening in the slab above follows from the headroom. Lengths in m. */
export interface Stair {
  id: string; name: string; type: StairType;
  /** Storey where it starts. */
  storey: string;
  /** Middle of its outline in the plan. */
  x: number; y: number;
  /** Walking direction at the start: 0 = to the right in the plan, then clockwise seen from above. */
  turns: 0 | 1 | 2 | 3;
  /** Side to which it turns, seen by someone walking up. */
  hand: 'left' | 'right';
  width: number; going: number;
  /** Number of risers. Null = from the height. */
  steps: number | null;
  /** Treads before the turn or landing. Null = half of them. */
  first: number | null;
  /** Gap between two flights side by side; diameter of the post of a spiral stair. */
  gap: number;
  headroom: number;
  build: 'concrete' | 'timber' | 'steel';
  /** Limits it is checked against: home with up to two flats, or any other building. */
  use: 'home' | 'other';
  rail: boolean;
}
export type ItemKind = 'washer' | 'dryer' | 'sink' | 'freezer' | 'shelf';
/** Appliance without manufacturer data; its size is entered. */
export interface Item { id: string; kind: ItemKind; name: string; storey: string; x: number; y: number; turns: 0 | 1 | 2 | 3; size: P3 }
export interface Building {
  /** Inner face of the outer walls, m. */
  length: number; width: number;
  outerWall: number; innerWall: number;
  /** From bottom to top. */
  storeys: Storey[];
  /** First riser; the others follow in x direction. */
  shaft?: { x: number; y: number };
  /** Distance of the pipe axes below the ceiling of the plant storey, m. */
  drop: number;
  /** Building without heating, such as a garage. A plant room or a heating circuit brings the plant back. */
  unheated?: boolean;
  items: Item[];
  /** Outdoor unit of a split heat pump, middle of its footprint. */
  outdoor?: { x: number; y: number; turns: 0 | 1 | 2 | 3; /** On the flat roof instead of beside the house. */ roof?: true };
  /** Field devices are planned; those listed in `off` are left out. */
  controls?: { off: string[] };
  /** Absent in projects saved before version 0.12 and while the house has no roof. */
  roof?: Roof;
  /** Absent while there are none. */
  stairs?: Stair[];
  /** Pipes between the solar thermal fields and a hot water tank. Absent while there are none. */
  solarLoop?: SolarLoop;
  /** Electrical, automation, security, data and garage parts. Absent while there are none. */
  fixtures?: Fixture[];
  /** Pipes, ducts and trays beside the heating. Absent while there are none. */
  services?: Services;
  /** Fire safety layout: compartments, escape routes, dampers. Absent until it is planned. */
  fire?: FireSafety;
  /** Values that differ from the usual ones. */
  electric?: Partial<Electric>;
  /** Where the house stands. Absent until it is entered. */
  site?: Site;
}

export type RoofType = 'flat' | 'mono' | 'gable' | 'hip' | 'halfhip' | 'tent' | 'mansard';
/** Roof over the outer walls. Sizes are entered by the engineer; nothing here is a structural calculation. Lengths in m, angles in degrees. */
export interface Roof {
  type: RoofType;
  /** Direction of the ridge and of the eaves in the plan. Without meaning for hip and tent roofs. */
  ridge: 'x' | 'y';
  /** Mono-pitch or flat roof that falls to the back or to the left. */
  flip?: boolean;
  /** Pitch of the main slopes; of the upper ones of a mansard roof. */
  pitch: number;
  /** Second pitch: hip ends of a hip or half-hip roof, lower slopes of a mansard roof. */
  pitch2: number;
  /** Half-hip: part of the roof height that the hip end cuts off. Mansard: height of the lower slopes in m. */
  part: number;
  /** The rooms of the top storey reach up to the slopes. Otherwise there is a ceiling and an attic above it. */
  open?: boolean;
  /** Load-bearing ceiling under the attic. */
  ceiling: number;
  /** Height of the wall under the eaves above the floor of the attic or of the open storey. */
  knee: number;
  eaves: number; verge: number;
  rafter: { w: number; h: number; spacing: number };
  /** Purlins between eaves and ridge on each slope. */
  purlins: number; purlin: { w: number; h: number };
  collar?: boolean; posts?: boolean;
  /** Battens and covering above the rafters; lining under the rafters of an open storey. */
  cover: number; lining: number;
  /** Flat roof: height of the parapet above the covering. */
  parapet: number;
  /** Distance of panels to the edge of a slope. */
  margin: number;
  /** Compass direction of the upper edge of the plan. 0 = north. */
  north: number;
  fittings: RoofFitting[]; solar: SolarField[];
  /** Walkways that stay free: corner and size in the plan, m. */
  walks?: { x: number; y: number; l: number; w: number }[];
  /** Absent until electrical data are entered. */
  electric?: PvElectric;
}
/** Roof window, chimney or vent pipe. x, y = middle in the plan, m. */
export interface RoofFitting {
  id: string; kind: 'window' | 'chimney' | 'vent' | 'shaft'; name: string; x: number; y: number;
  /** Width along the eaves, length up the slope (window) or depth (chimney), mm. A vent uses the first one as diameter. */
  size: [number, number];
  /** Height above the covering, mm. */
  above: number;
  /** Rafters in the way are cut and carried by trimmers. */
  trim?: boolean;
}
export interface SolarField {
  id: string; kind: 'pv' | 'thermal'; name: string;
  /** Middle of the field in the plan, m. The slope follows from it. */
  x: number; y: number;
  rows: number; cols: number;
  /** Long side of the module up the slope. */
  upright: boolean;
  /** Length, width and thickness of one module, mm. */
  size: P3;
  /** PV: rated power of one module, W. Thermal: aperture area of one collector, m². Null = not known. */
  rated: number | null;
  /** Gap between modules and distance between covering and module, mm. */
  gap: number; standoff: number;
  /** Racks on a flat roof: tilt, free distance between rows in m, and the side they face (0 = lower edge of the plan, then clockwise seen from above). */
  tilt: number; rowGap: number; face: 0 | 1 | 2 | 3;
  /** Yearly yield per kWp or per m² of aperture, entered from a calculation. */
  yield: number | null;
  /** Collector of a manufacturer, VDI 3805 part 19. */
  product?: ProductSnapshot;
  /** Places of the grid without a module, counted row by row from the upper left. */
  skip?: number[];
}
export type PowerKind = 'meter' | 'board' | 'subBoard' | 'socket' | 'socket2' | 'socketCee' | 'cooker' | 'fixed' | 'switch' | 'switch2' | 'changeover' | 'light' | 'wallLight' | 'floodLight' | 'inverter' | 'battery' | 'wallbox';
export type AutoKind = 'station' | 'roomController' | 'presence' | 'windowContact' | 'co2' | 'leak' | 'blind' | 'weather' | 'pushButton' | 'energyMeter' | 'display';
export type SafeKind = 'alarmPanel' | 'smoke' | 'heatDetector' | 'coDetector' | 'callPoint' | 'siren' | 'motion' | 'doorContact' | 'camera' | 'intercom' | 'reader';
export type DataKind = 'rack' | 'outlet' | 'tv' | 'accessPoint' | 'recorder';
export type GarageKind = 'car' | 'gateDrive' | 'workbench' | 'cabinet' | 'heavyRack' | 'tyreRack' | 'ceilingRack' | 'bikes' | 'drain' | 'garageVent' | 'bollard';
export type FireKind = 'exitSign' | 'exitSignHang' | 'escapeLight' | 'escapePlan' | 'sprinkler' | 'fireTank' | 'firePumps' | 'alarmValve' | 'hoseCabinet' | 'extinguisher' | 'fireDetector' | 'firePanel';
export type AirKind = 'airSupply' | 'airExtract' | 'airUnit' | 'airGrille' | 'acCassette' | 'acWall' | 'acOutdoor';
export type WaterKind = 'toilet' | 'urinal' | 'basin' | 'waterHeater' | 'lifting' | 'waterEntry';
export type OfficeKind = 'desk' | 'meetingTable' | 'chairs' | 'counter' | 'serverRack' | 'packTable' | 'palletRack' | 'liftCar';
export type FixtureKind = PowerKind | AutoKind | SafeKind | DataKind | GarageKind | FireKind | AirKind | WaterKind | OfficeKind;
export type RunShape = 'pipe' | 'round' | 'duct' | 'tray' | 'busway';
/** One line of the building services beside the heating pipes: a pipe, an air duct, a cable tray or a busway. */
export interface ServiceRun {
  id: string; name: string;
  /** System of the library: SPR, PWC, SW, ZUL, ABL, ELT, IT ... */
  sys: string; shape: RunShape;
  /** Storey whose finished floor is height 0. A riser passes further storeys. */
  storey: string;
  /** Pipe and round duct: outer diameter. Otherwise width and height. mm */
  size: [number, number];
  /** Nominal size of a pipe. */
  dn?: number;
  /** Axis in building coordinates, m; height above the floor of the storey. */
  pts: P3[];
  /** Build of a tray. Absent = perforated. */
  tray?: TrayType;
  /** mm around the run. */
  insulation?: number;
  /** false = no hangers, e.g. a pipe in a shaft or on the floor. */
  hang?: false;
  /** What flows here and why this size, as numbers. */
  flow?: number; unit?: 'm³/h' | 'l/min' | 'A';
}
/** Rules for hangers, sprinklers, air and trays. All of them are own starting values of the project, not standard values. */
export interface ServiceRules {
  /** Largest distance between two hangers in m: pipes, ducts, trays. */
  pipeSpan: number; ductSpan: number; traySpan: number;
  /** Widest trapeze, m. Runs of one kind next to each other share one. */
  trapeze: number;
  /** Highest load per rod, kg. */
  rodKg: number;
  /** Pipes and trays may share a rod. The check warns when this is on. */
  mixed: boolean;
  /** Area per sprinkler in m², largest distance between two and to a wall in m. */
  headArea: number; headGap: number; headWall: number;
  /** Highest air speed in m/s in mains and branches; outdoor air per person in m³/h. */
  mainSpeed: number; branchSpeed: number; airPerson: number;
  /** Clear distance between power and data tray, m. */
  trayGap: number;
  /** Cooling load in W/m² by use of the room, and the share of the units that run at the same time. */
  coolLoad: Partial<Record<RoomUse, number>>; coolShare: number;
  /** Hangers, pipe labels and fire stops are planned. */
  hangers: boolean; labels: boolean;
  /** New cable trays: build, width for power and data, side height in mm, and the share of the cross-section that cables may fill, %. */
  trayType: TrayType; trayPower: number; trayData: number; trayHeight: number; trayFill: number;
}
/** Build of a cable tray. */
export type TrayType = 'perforated' | 'ladder' | 'mesh' | 'trunking';
/** Values of the fire safety layout. The engineer sets them for the project and the state it stands in. */
export interface FireRules {
  /** Longest way from any place in a room to a stairwell or to the outside, and to the next extinguisher, m. */
  route: number; extinguisher: number;
  /** Floor area per detector, m², and distance of the emergency lights in corridors, m. */
  detector: number; lights: number;
  /** Fire resistance in minutes of the walls round separated rooms. */
  minutes: number;
}
export interface FireSafety { rules?: Partial<FireRules> }
export interface Services { runs: ServiceRun[]; rules?: Partial<ServiceRules> }
/** One device or part in the house. Absent values are the usual ones of its kind or not known. */
export interface Fixture {
  id: string; kind: FixtureKind; name: string; storey: string;
  /** Middle of the footprint, m. */
  x: number; y: number; turns: 0 | 1 | 2 | 3;
  /** Middle above the floor, m; ceiling and floor parts follow from their size. */
  z?: number;
  /** Width, depth, height, mm. */
  size?: P3;
  /** Load from the data sheet, W. */
  watts?: number | null;
  /** Room AC: nominal cooling capacity, kW. */
  cool?: number;
  /** Own circuit name. Absent = shared out automatically. */
  circuit?: string;
  /** Fuse, A, and conductor, mm², of the circuit it belongs to. Absent = automatic. */
  amps?: number; mm2?: number;
  /** Camera: data rate in Mbit/s, angle of view in degrees, range in m, turn from the wall in degrees. */
  mbit?: number | null; angle?: number | null; range?: number | null; aim?: number;
  /** Automation station: inputs and outputs it has. */
  io?: Partial<Record<'AI' | 'AO' | 'DI' | 'DO', number | null>>;
}
export type LayMethod = 'A2' | 'B2' | 'C';
/** Rules of the electrical planning. They are entered by the engineer. */
export interface Electric {
  method: LayMethod;
  /** Reduction for bundles and warm rooms, 0 to 1. */
  factor: number;
  /** Highest voltage drop in percent for light and for everything else. */
  dropLight: number; dropOther: number;
  /** Parts per circuit. */
  sockets: number; lights: number;
  /** Days that recordings are kept. */
  days: number;
  /** Power the switch can give to its devices, W. */
  poe: number | null;
  /** Functions of the building automation that were chosen. */
  functions: string[];
}
/** Closed circuit between the collectors and the solar coil of a hot water tank. Losses come from data sheets; null = not entered. */
export interface SolarLoop {
  /** Hot water tank, as circuit.consumer. */
  tank: string;
  /** Share of propylene glycol, percent by volume. */
  glycol: Glycol;
  /** Litres per hour and m² of aperture. */
  flow: number;
  /** Mean temperature of the fluid for pipe size and pressure loss, °C. */
  mean: number;
  /** Null = chosen by the pipe rules. */
  dn: number | null;
  coilKpa: number | null; fieldKpa: number | null; stationKpa: number | null;
  /** Place of the solar station in the plan, m. Absent = on the nearest free wall. */
  at?: { x: number; y: number };
}
export type Glycol = 0 | 30 | 40 | 50;
/** Electrical data of module and inverter, all from data sheets. Null = not entered. */
export interface PvElectric {
  /** Module at 25 °C: open circuit and MPP voltage in V, short circuit and MPP current in A, change of both voltages with temperature in %/K (negative). */
  voc: number | null; vmp: number | null; isc: number | null; imp: number | null; tcVoc: number | null; tcVmp: number | null;
  /** Lowest and highest cell temperature the design is made for, °C. */
  tMin: number; tMax: number;
  /** Inverter: highest voltage, MPP range in V, highest current per MPP input in A, number of MPP inputs, rated AC power in kW. */
  vMax: number | null; mppMin: number | null; mppMax: number | null; iMax: number | null; mpps: number | null; ac: number | null;
  /** Modules per string set by the engineer. Null = proposed from the voltages. */
  perString: number | null;
}

export interface Design {
  plant: PlantInput;
  circuits: CircuitInput[];
  rules: Rules;
  room: RoomInput;
  overrides: Record<string, Override>;
  /** Own positions of plant components, by id. */
  places?: Record<string, Place>;
  /** Absent in projects saved before version 0.3. */
  free?: FreeProduct[];
  /** Absent while there are none. */
  links?: Link[];
  /** Absent in projects saved before version 0.4 and while there are none. */
  groups?: Group[];
  dimensions?: Dimension[];
  /** Absent in projects that consist of the plant room only. */
  building?: Building;
  /** Own colours and codes. Absent while the libraries are used as delivered. */
  library?: Library;
  /** Imported drawings that lie under the floor plans. Absent while there are none. */
  underlays?: Underlay[];
}

/** Dimension that stays in the model. Between two objects it follows them, between two points it is fixed. */
export interface Dimension { id: string; a?: string; b?: string; points?: [P3, P3]; mode: 'clear' | 'centre' }

/** Lines of a CAD or BIM file. Read once and never edited, so all states of a project share it. */
export interface Drawing {
  id: string;
  /** Name of the file, and of the storey inside it. */
  file: string; name: string;
  kind: 'dwg' | 'dxf' | 'ifc';
  /** Metres per unit of the file. `sure` = the file says so and the size fits a building. */
  unit: number; sure: boolean;
  /** Subtracted from all coordinates, because sites are often drawn far away from zero. File units. */
  origin: [number, number];
  /** Extent without stray objects, in units from the origin, y upwards. */
  box: [number, number, number, number];
  /** Extent of the walls, if layers or parts tell which lines are walls. */
  walls?: [number, number, number, number];
  /** Angle of the main walls against the axes, degrees, -45 to 45. */
  slant: number;
  layers: DrawingLayer[];
  /** Rooms of an IFC file. */
  spaces?: { name: string; pts: number[] }[];
  /** Storey of an IFC file, m. */
  level?: { z: number; height: number | null };
  /** What was left out: kind and number. */
  notes: [note: DrawingNote, n: number, names?: string[]][];
}
export interface DrawingLayer {
  name: string; colour: string;
  /** Switched off or frozen in the file. */
  off?: boolean;
  /** Each one x, y, x, y … */
  lines: number[][];
  texts?: { x: number; y: number; h: number; turn: number; text: string }[];
}
export type DrawingNote = 'xref' | 'proxy' | 'solid' | 'cut' | 'failed' | 'noStorey';
/** A drawing under the floor plan of one storey. */
export interface Underlay {
  id: string; drawing: string; storey: string;
  /** Metres per unit of the file, and a correction from measuring a known length. */
  unit: number; scale: number;
  /** This point of the drawing, in its units, lies at `at` in the plan, m. */
  base: [number, number]; at: [number, number];
  /** Degrees, anticlockwise on the screen. */
  turn: number;
  hidden: string[];
  /** 0 to 1. */
  opacity: number;
  /** In the colours of the file instead of grey. */
  colours?: boolean;
  /** Not shown. */
  off?: boolean;
  /** Its lines do not hold the pointer. */
  loose?: boolean;
  /** Also shown on the floor in 3D. */
  in3d?: boolean;
}

export interface Revision { no: number; at: string; note: string; approved: boolean; design: Design }

export interface Project {
  schema: 1;
  id: string;
  name: string;
  author: string;
  design: Design;
  revisions: Revision[];
  /** Product groups that this project loads from the main database; all if missing. */
  groups?: string[];
  /** Imported drawings, used by `underlays` of the design and its revisions. */
  drawings?: Drawing[];
  /** What the title block of the drawing sheets says about this project. */
  sheet?: TitleBlock;
}
/** Entries of a title block. Empty ones stay empty on the sheet. */
export interface TitleBlock {
  client: string; site: string;
  /** Main and second title of the drawing. */
  title: string; subtitle: string;
  number: string; revision: string;
  /** Kind of document and its state, as free text. */
  kind: string; status: string;
  creator: string; checker: string; approver: string;
  /** As it stands on the sheet. */
  date: string;
}

// ---- Generated network (never edited directly; always derived from Design) ----

export interface Component {
  id: string;
  kind: Kind;
  label: string;
  circuit: string | null;
  side: Side | null;
  consumer?: string;
  chainItem?: string;
  /** Number of outlets/inlets for headers. */
  taps?: number;
}

export interface PortRef { c: string; p: string }

/** A pipe between two ports; from → to is the design flow direction. */
export interface Pipe {
  id: string;
  from: PortRef;
  to: PortRef;
  circuit: string | null;
  side: Side;
  role: 'plant' | 'branch' | 'bypass' | 'main' | 'consumer';
  /** Length outside the plant room from user input; null = taken from 3D geometry. */
  length: number | null;
  /** Assumed number of elbows for pipes whose route is not modelled. */
  elbows: number;
}

export interface Network { components: Map<string, Component>; pipes: Map<string, Pipe> }
