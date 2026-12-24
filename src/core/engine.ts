import { findClashes, type Clash } from './clash';
import { devicesOf, type Device } from './controls';
import { evaluate, type Issue } from './checks';
import { solveFlows, type FlowResult } from './flows';
import { buildGeometry, type Geometry } from './geometry';
import { solveHydraulics, type Hydraulics } from './hydraulics';
import type { Extra } from './extra';
import type { Design, Network } from './model';
import { buildNetwork } from './network';
import { linkExtras } from './links';
import { fixtureExtras } from './electric';
import { solarExtras } from './solarLoop';
import { stairExtras } from './stairs';
import { sizeNetwork, type Sizes } from './sizing';

export interface Solution {
  design: Design; net: Network; flows: FlowResult; sizes: Sizes; geo: Geometry; hyd: Hydraulics; clashes: Clash[]; issues: Issue[];
  /** Field devices of the control; empty until controls are planned. */
  devices: Device[];
  /** Everything in the building beside the heating plant. */
  extras: Extra[];
}

/** The whole pipeline: topology → flows → sizes → geometry → pressure losses → clashes → checks. Pure function. */
export function solve(design: Design): Solution {
  const net = buildNetwork(design);
  const flows = solveFlows(design, net);
  const sizes = sizeNetwork(design, net, flows);
  const geo = buildGeometry(design, net, sizes);
  const hyd = solveHydraulics(design, net, flows, sizes, geo);
  const extras = [...stairExtras(design), ...linkExtras(design, net, geo, sizes), ...solarExtras(design, geo, sizes), ...fixtureExtras(design)];
  const clashes = findClashes(design, net, geo, sizes, extras);
  const devices = devicesOf(design, net, geo);
  const issues = evaluate(design, net, flows, sizes, hyd, geo, clashes);
  return { design, net, flows, sizes, geo, hyd, clashes, issues, devices, extras };
}
