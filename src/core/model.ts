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
  | 'tee' | 'bypassTee' | 'consumer' | 'safety' | 'expansion';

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
}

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
}

export interface PlantInput {
  generatorName: string;
  generatorType: 'heatpump' | 'boiler' | 'districtHx';
  generatorKw: number;
  generatorSupplyT: number;
  /** Design temperature spread of the generator circuit in K. */
  generatorSpread: number;
  /** Internal pressure loss of the generator in kPa; null = unknown. */
  generatorDpKpa: number | null;
  decoupling: 'separator' | 'buffer';
  bufferLitres: number;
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
}

export interface RoomInput {
  length: number; width: number; height: number;
  /** Beams crossing the room in y direction: position x, width and drop below ceiling, all m. */
  beams: { id: string; x: number; width: number; drop: number }[];
}

export type PropKey =
  | 'dn' | 'kvs' | 'kvsMin' | 'zeta' | 'pn' | 'tMax' | 'tMin' | 'length' | 'width' | 'height' | 'reach' | 'weight'
  | 'power' | 'dp' | 'volume' | 'headMax' | 'flowMax';

/** A value with the VDI field it was read from, e.g. "700-F06" or "970/40" for geometry 40. */
export interface ProductProp { value: number; field: string }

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
  source: {
    database: string; productId: number; variant: string;
    /** Manufacturer file the kit imported. */
    file: string; edition: string; dataDate: string;
    version: number; changedAt: string;
    /** Release status and check result as set in the kit. */
    status: string; qa: string;
  };
}

export interface Override {
  dn?: number; kvs?: number; zeta?: number; dpKpa?: number; label?: string;
  reversed?: boolean;
  product?: ProductSnapshot;
}

export interface Design {
  plant: PlantInput;
  circuits: CircuitInput[];
  rules: Rules;
  room: RoomInput;
  overrides: Record<string, Override>;
}

export interface Revision { no: number; at: string; note: string; approved: boolean; design: Design }

export interface Project {
  schema: 1;
  id: string;
  name: string;
  author: string;
  design: Design;
  revisions: Revision[];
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
