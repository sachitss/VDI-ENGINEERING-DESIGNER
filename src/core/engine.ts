import { findClashes, type Clash } from './clash';
import { devicesOf, type Device } from './controls';
import { evaluate, type Issue } from './checks';
import { solveFlows, type FlowResult } from './flows';
import { buildGeometry, type Geometry } from './geometry';
import { solveHydraulics, type Hydraulics } from './hydraulics';
import type { Design, Network } from './model';
import { buildNetwork } from './network';
import { sizeNetwork, type Sizes } from './sizing';

export interface Solution {
  design: Design; net: Network; flows: FlowResult; sizes: Sizes; geo: Geometry; hyd: Hydraulics; clashes: Clash[]; issues: Issue[];
  /** Field devices of the control; empty until controls are planned. */
  devices: Device[];
}

/** The whole pipeline: topology → flows → sizes → geometry → pressure losses → clashes → checks. Pure function. */
export function solve(design: Design): Solution {
  const net = buildNetwork(design);
  const flows = solveFlows(design, net);
  const sizes = sizeNetwork(design, net, flows);
  const geo = buildGeometry(design, net, sizes);
  const hyd = solveHydraulics(design, net, flows, sizes, geo);
  const clashes = findClashes(design, net, geo, sizes);
  const devices = devicesOf(design, net, geo);
  const issues = evaluate(design, net, flows, sizes, hyd, geo, clashes);
  return { design, net, flows, sizes, geo, hyd, clashes, issues, devices };
}
