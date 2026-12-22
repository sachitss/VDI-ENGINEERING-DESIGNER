/** Properties of pure water at low pressure, 0–110 °C. Glycol mixtures are not supported yet. */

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
