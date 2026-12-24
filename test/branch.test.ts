import { expect, it } from 'vitest';
import { billOfMaterials as bom } from '../src/core/bom';
import { assignProduct } from '../src/core/edit';
import { solve } from '../src/core/engine';
import type { ProductSnapshot } from '../src/core/model';
import { heatingDistributor } from '../src/core/template';

const valve = { key: 'v', manufacturer: 'Test', part: 2, series: '', name: 'v', articleNo: 'v', props: { dn: { value: 10, field: '' }, kvs: { value: 1, field: '' } },
  source: { file: 'test', dataDate: '', productId: 0, variant: 0, status: '', qa: '' } } as unknown as ProductSnapshot;

it('a product on a branch of the pipe adds no loss, no reducer and no size warning', () => {
  const base = heatingDistributor('en');
  const plain = solve(base);
  const c = [...plain.net.components.values()].find((x) => x.kind === 'safety')!;
  const s = solve(assignProduct(base, c.id, valve));
  expect(s.hyd.comps.get(c.id)!.dp.value).toBe(0);
  expect(s.issues.filter((x) => x.target === c.id && ['dnMismatch', 'highLoss'].includes(x.code))).toEqual([]);
  expect(bom(s).filter((r) => r.kind === 'reducer').length).toBe(bom(plain).filter((r) => r.kind === 'reducer').length);
  const flowed = [...plain.net.components.values()].find((x) => x.kind === 'shutoff')!;
  const t = solve(assignProduct(base, flowed.id, valve));
  expect(t.hyd.comps.get(flowed.id)!.dp.value).toBeGreaterThan(0);
});
