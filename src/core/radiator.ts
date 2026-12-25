import type { Design, ProductSnapshot, RoomUse } from './model';

/** Room temperature used for the output of a radiator, °C. */
export const roomTemperature = (use: RoomUse): number => (use === 'bath' ? 24 : use === 'hall' || use === 'storage' || use === 'laundry' ? 15 : 20);
/** Logarithmic excess temperature at 75/65/20 °C, K. */
const NORM = 10 / Math.log(55 / 45);

/**
 * Output of a radiator in W at the given temperatures, from the standard output and the exponent of VDI 3805 part 6,
 * record 710.02 (75/65/20 °C). Products sold in several lengths state the output per metre. Null without these data.
 * Of radiators with a fan the first line counts, which is the output without the fan.
 */
export function radiatorOutput(product: ProductSnapshot | undefined, supplyT: number, returnT: number, roomT: number): number | null {
  const g = product?.data?.find((x) => x.record === '710.02');
  const row = g?.rows[0];
  if (!g || !row || product?.part !== 6) return null;
  const value = (name: RegExp) => { const k = g.fields.findIndex((f) => name.test(f.de)); return k < 0 ? NaN : Number(row[k]?.replace(',', '.')); };
  const [q, n] = [value(/^Norm-Wärmeleistung/i), value(/exponent/i)];
  if (!(q > 0) || !(n > 0)) return null;
  const lengths = product.data!.find((x) => x.record === '710.01');
  const perMetre = (lengths?.rows.length ?? 0) + (lengths?.more ?? 0) > 1;
  const metres = product.props.length ? product.props.length.value / 1000 : NaN;
  if (perMetre && !(metres > 0)) return null;
  const [a, b] = [supplyT - roomT, returnT - roomT];
  if (a <= 0 || b <= 0) return 0;
  const mean = Math.abs(a - b) < 0.1 ? a : (a - b) / Math.log(a / b);
  return q * (perMetre ? metres : 1) * (mean / NORM) ** n;
}

/** Radiators of a design whose product states its output, with what they give and what they should give. */
export function radiatorOutputs(d: Design): Map<string, { name: string; gives: number; needs: number; supplyT: number; returnT: number; roomT: number }> {
  const out: ReturnType<typeof radiatorOutputs> = new Map();
  const rooms = new Map(d.building?.storeys.flatMap((s) => s.rooms.map((r) => [r.id, r] as const)));
  for (const c of d.circuits) if (c.type === 'radiator') for (const u of c.consumers) {
    const id = `${c.id}.${u.id}`;
    const roomT = roomTemperature(rooms.get(u.place?.room ?? '')?.use ?? 'living');
    const gives = radiatorOutput(d.overrides[id]?.product, c.supplyT, c.returnT, roomT);
    if (gives !== null) out.set(id, { name: u.name, gives, needs: u.loadKw * 1000, supplyT: c.supplyT, returnT: c.returnT, roomT });
  }
  return out;
}

/** Shortest length of the range that covers the demand at the temperatures of the circuit; null when none does or the product has no lengths. */
export function lengthFor(product: ProductSnapshot, needs: number, supplyT: number, returnT: number, roomT: number): number | null {
  const lengths = (product.data?.find((x) => x.record === '710.01')?.rows ?? []).map((r) => Number(r[0])).filter((x) => x > 0).sort((a, b) => a - b);
  if (lengths.length < 2) return null;
  return lengths.find((v) => (radiatorOutput({ ...product, props: { ...product.props, length: { value: v, field: '710.01-F03' } } }, supplyT, returnT, roomT) ?? 0) >= needs - 0.5) ?? null;
}
