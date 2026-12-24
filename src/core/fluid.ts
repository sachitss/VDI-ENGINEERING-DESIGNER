import type { Glycol } from './model';

/** Properties of pure water at low pressure, 0–110 °C, and of water with propylene glycol. */

/** Density in kg/m³ (Kell 1975). */
export function density(t: number): number {
  return (999.83952 + 16.945176 * t - 7.9870401e-3 * t ** 2 - 46.170461e-6 * t ** 3
    + 105.56302e-9 * t ** 4 - 280.54253e-12 * t ** 5) / (1 + 16.87985e-3 * t);
}

/** Dynamic viscosity in Pa·s (Vogel-type correlation, about 2.5 % accuracy). */
export function viscosity(t: number): number {
  return 2.414e-5 * 10 ** (247.8 / (t + 273.15 - 140));
}

/** Specific heat capacity in kJ/(kg·K); constant value within 0.4 % between 10 and 90 °C. */
export const CP = 4.19;
export const G = 9.81;

export interface Fluid { rho: number; mu: number; /** kJ/(kg·K) */ cp: number }
/**
 * Water with propylene glycol at 0, 20 … 100 °C: density, dynamic viscosity and heat capacity, and the freezing point.
 * Values of CoolProp (INCOMP::MPG, share by volume). A product of a manufacturer differs a little: its data sheet counts.
 */
const MPG: Record<Exclude<Glycol, 0>, { freezes: number; at: [number, number, number][] }> = {
  30: { freezes: -12.8, at: [[1031.56, 0.007117, 3.8026], [1023.78, 0.002965, 3.857], [1013.43, 0.001573, 3.9104], [1001.15, 0.000995, 3.9623], [987.6, 0.000701, 4.0122], [973.42, 0.000515, 4.0595]] },
  40: { freezes: -20.6, at: [[1042.35, 0.011879, 3.6416], [1032.27, 0.004384, 3.7067], [1020.06, 0.002141, 3.7708], [1006.31, 0.001283, 3.8339], [991.63, 0.000874, 3.8958], [976.62, 0.000628, 3.9567]] },
  50: { freezes: -32.2, at: [[1050.94, 0.019111, 3.4531], [1039.06, 0.006394, 3.5302], [1025.37, 0.002914, 3.607], [1010.46, 0.001661, 3.6835], [994.9, 0.001088, 3.7598], [979.28, 0.000752, 3.8359]] },
};
export const freezing = (g: Glycol): number => (g ? MPG[g].freezes : 0);
export function fluidAt(g: Glycol, t: number): Fluid {
  if (!g) return { rho: density(t), mu: viscosity(t), cp: CP };
  const x = Math.max(0, Math.min(99.999, t)) / 20;
  const i = Math.floor(x);
  const [a, b] = [MPG[g].at[i]!, MPG[g].at[i + 1]!];
  const mix = (k: 0 | 1 | 2) => a[k] + (b[k] - a[k]) * (x - i);
  // The viscosity falls like an exponential function between two values.
  return { rho: mix(0), mu: a[1] * (b[1] / a[1]) ** (x - i), cp: mix(2) };
}
