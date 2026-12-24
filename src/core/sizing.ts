import { density, viscosity, type Fluid } from './fluid';
import type { FlowResult } from './flows';
import type { Design, Network } from './model';
import { PIPE_SIZES, ROUGHNESS, sizeByDn, type PipeSize } from './pipes';

export interface FlowState { v: number; re: number; lambda: number; gradient: number; volume: number; rho: number }

/** Darcy friction factor: 64/Re laminar, Colebrook-White turbulent, linear blend between Re 2320 and 4000. */
export function frictionFactor(re: number, relRough: number): number {
  if (re <= 0) return 0;
  const turbulent = (r: number) => {
    let x = -2 * Math.log10(relRough / 3.7 + 5.74 / r ** 0.9);
    for (let i = 0; i < 20; i++) x = -2 * Math.log10(relRough / 3.71 + (2.51 * x) / r);
    return 1 / x ** 2;
  };
  if (re < 2320) return 64 / re;
  if (re > 4000) return turbulent(re);
  const w = (re - 2320) / (4000 - 2320);
  return (1 - w) * (64 / 2320) + w * turbulent(4000);
}

/** Flow state for a mass flow in kg/h at t °C in a pipe with inner diameter di (mm). */
export function flowState(massKgH: number, t: number, di: number, roughnessMm: number, fluid?: Pick<Fluid, 'rho' | 'mu'>): FlowState {
  const rho = fluid?.rho ?? density(t);
  const volume = massKgH / rho; // m³/h
  const d = di / 1000;
  const v = volume / 3600 / ((Math.PI / 4) * d * d);
  const re = (rho * v * d) / (fluid?.mu ?? viscosity(t));
  const lambda = frictionFactor(re, roughnessMm / di);
  return { v, re, lambda, gradient: (lambda / d) * (rho / 2) * v * v, volume, rho };
}

export interface Sizes {
  pipes: Map<string, { size: PipeSize; fixed: boolean }>;
  /** Connection size of each component (largest connected main pipe). */
  comps: Map<string, number>;
  header: PipeSize;
  separatorD: number;
}

export function sizeNetwork(design: Design, net: Network, flows: FlowResult): Sizes {
  const { rules, overrides } = design;
  const table = PIPE_SIZES[rules.material];
  const k = ROUGHNESS[rules.material];
  const auto = (mass: number, t: number, vMax: number, rMax: number) =>
    table.find((p) => { const s = flowState(mass, t, p.id, k); return s.v <= vMax && s.gradient <= rMax; }) ?? table[table.length - 1]!;

  const pipes: Sizes['pipes'] = new Map();
  for (const p of net.pipes.values()) {
    const dn = overrides[p.id]?.dn;
    const f = flows.pipes.get(p.id)!;
    pipes.set(p.id, dn ? { size: sizeByDn(rules.material, dn), fixed: true } : { size: auto(f.mass, f.t, rules.maxVelocity, rules.maxGradient), fixed: false });
  }
  // Everything inside one branch keeps one diameter per side of the mixing point; the bypass follows the valve outlet.
  const comps: Sizes['comps'] = new Map();
  for (const p of net.pipes.values()) {
    const dn = pipes.get(p.id)!.size.dn;
    for (const c of [p.from.c, p.to.c]) comps.set(c, Math.max(comps.get(c) ?? 0, dn));
  }
  const header = overrides.hs?.dn
    ? sizeByDn(rules.material, overrides.hs.dn) : auto(flows.secondaryMass, flows.headerSupplyT, rules.headerMaxVelocity, Infinity);
  const qMax = Math.max(flows.secondaryMass, flows.generatorMass) / density(flows.headerSupplyT) / 3600;
  const separatorD = Math.sqrt((4 * qMax) / (Math.PI * rules.separatorMaxVelocity));
  return { pipes, comps, header, separatorD };
}
