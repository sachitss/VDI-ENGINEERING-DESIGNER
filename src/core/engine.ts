import { findClashes, type Clash } from './clash';
import { devicesOf, type Device } from './controls';
import { evaluate, type Issue } from './checks';
import { solveFlows, type FlowResult } from './flows';
import { buildGeometry, type Geometry } from './geometry';
import { solveHydraulics, type Hydraulics } from './hydraulics';
import { cascadeExtras } from './cascade';
import { heatless } from './building';
import type { Extra } from './extra';
import type { Design, Network } from './model';
import { buildNetwork } from './network';
import { linkExtras } from './links';
import { openingExtras } from './doors';
import { fixtureExtras } from './electric';
import { fireExtras } from './fireSafety';
import { planServices, serviceExtras, type ServicePlan } from './services';
import { roofExtras } from './roofWay';
import { solarExtras } from './solarLoop';
import { stairExtras } from './stairs';
import { sizeNetwork, type Sizes } from './sizing';

export interface Solution {
  design: Design; net: Network; flows: FlowResult; sizes: Sizes; geo: Geometry; hyd: Hydraulics; clashes: Clash[]; issues: Issue[];
  /** Field devices of the control; empty until controls are planned. */
  devices: Device[];
  /** Everything in the building beside the heating plant. */
  extras: Extra[];
  /** Hangers and wall passages of the pipes, ducts and trays. */
  services: ServicePlan;
}

/** The whole pipeline: topology → flows → sizes → geometry → pressure losses → clashes → checks. Pure function. */
export function solve(design: Design): Solution {
  const all = buildNetwork(design);
  const none = heatless(design);
  const net: Network = none ? { components: new Map(), pipes: new Map() } : all;
  const flows = solveFlows(design, all);
  const sizes = sizeNetwork(design, all, flows);
  const whole = buildGeometry(design, all, sizes);
  const full = solveHydraulics(design, all, flows, sizes, whole);
  // Without heating the plant is neither drawn nor listed nor checked; free products stay.
  const geo: Geometry = none ? { ...whole, bodies: [], ports: new Map(), routes: new Map(), measured: new Map(), spots: new Map(), top: 0, extent: { x: 0, y: 0 } } : whole;
  const hyd: Hydraulics = none ? { sections: new Map(), comps: new Map(), consumers: new Map(), pumps: new Map() } : full;
  const services = planServices(design, net, geo, sizes);
  const units = cascadeExtras(design, geo, sizes);
  const extras = [...stairExtras(design), ...linkExtras(design, net, geo, sizes), ...solarExtras(design, geo, sizes), ...fixtureExtras(design), ...openingExtras(design), ...fireExtras(design), ...units, ...roofExtras(design, geo, units, services), ...serviceExtras(design, net, geo, sizes, services)];
  const clashes = findClashes(design, net, geo, sizes, extras);
  const devices = devicesOf(design, net, geo);
  const placeholders = geo.free.some((x) => !x.detail && x.basis === 'placeholder');
  const issues = evaluate(design, all, flows, sizes, full, none ? { ...whole, bodies: [] } : geo, clashes, services).filter((x) => !none || !(all.components.has(x.target) || all.pipes.has(x.target)) || (x.code === 'placeholders' && placeholders));
  return { design, net, flows, sizes, geo, hyd, clashes, issues, devices, extras, services };
}
