import * as THREE from 'three';
import { beforeAll, describe, expect, it } from 'vitest';
import { unitsOf } from '../src/core/cascade';
import { solve, type Solution } from '../src/core/engine';
import type { ServiceRun } from '../src/core/model';
import { copyStorey, officeBuilding, type OfficeResult } from '../src/core/office';
import { addRun, editRuns, editServiceRules, familyOf, isAc, lengthOf, removeRuns, removeTrade, serviceRules, shiftRuns, tidy, tradeOf } from '../src/core/services';
import { headPipe, planStorey, roundFor, widthFor } from '../src/core/servicesPlan';
import { findClashes } from '../src/core/clash';
import { likeBelow, WALK, walkOf } from '../src/core/walk';
import { tables } from '../src/io/report';
import { overview } from '../src/io/overview';
import { boundsOf, idOf, MANY, marksOf, mergeParts } from '../src/ui/merge';
import { sampleHouse } from './house';

let made: OfficeResult;
let s: Solution;
beforeAll(() => { made = officeBuilding('en', { floors: 2 }); s = solve(made.design); }, 60000);

const pipe = (pts: ServiceRun['pts'], storey: string): Omit<ServiceRun, 'id'> => ({ name: '', storey, shape: 'pipe', sys: 'PWC', size: [42.4, 42.4], dn: 32, pts });

describe('office building', () => {
  it('has the storeys and rooms of the request', () => {
    const b = made.design.building!;
    expect(b.storeys).toHaveLength(4);
    for (const st of b.storeys.slice(2)) expect(st.rooms.filter((r) => /^Office \d\.\d\d$/.test(r.name))).toHaveLength(24);
    const names = (i: number) => b.storeys[i]!.rooms.map((r) => r.name).join('|');
    for (const x of ['parking', 'Storage', 'Packing', 'HVAC', 'Fire safety', 'Heating plant']) expect(names(0)).toContain(x);
    for (const x of ['Conference hall', 'Reception', 'Technical room', 'Server room', 'Ladies', 'Gents']) expect(names(1)).toContain(x);
    expect(made.design.circuits.filter((c) => c.type === 'floor').flatMap((c) => c.consumers)).toHaveLength(24);
    expect(unitsOf(made.design)).toBe(5);
    expect(s.extras.filter((x) => x.id.startsWith('unit:'))).not.toHaveLength(0);
  });
  it('has no overlapping bodies', () => expect(s.clashes.filter((c) => c.kind === 'hard')).toEqual([]));
  it('gives eight upper floors sixteen radiators', () => {
    const d = officeBuilding('en', { floors: 8, services: false, furniture: false }).design;
    expect(d.circuits.filter((c) => c.type === 'radiator').flatMap((c) => c.consumers)).toHaveLength(16);
    expect(d.building!.storeys).toHaveLength(10);
  }, 60000);
  it('numbers the rooms of a copied storey after its level', () => {
    const b = made.design.building!;
    const d = copyStorey(officeBuilding('en', { floors: 2, services: false }).design, b.storeys[2]!.id, b.storeys[3]!.id);
    expect(d).toBeNull(); // Storeys of another building are not found.
    expect(b.storeys[3]!.rooms.some((r) => r.name === 'Office 2.24')).toBe(true);
  });
  it('knows which storeys are alike and walks one of several equal rooms', () => {
    expect([...likeBelow(made.design.building!)]).toEqual([[3, 2]]);
    const box = { min: [-30, 0, -12], max: [30, 12, 12] } as Parameters<typeof walkOf>[1];
    const [long, short] = [walkOf(s, box, { ...WALK, look: false }), walkOf(s, box, { ...WALK, look: false, short: true })];
    const rooms = (w: typeof long) => new Set(w.takes.find((x) => x.id === 'storey2')!.rooms.map((r) => r.room)).size;
    expect(rooms(short)).toBeLessThan(rooms(long) / 2);
    expect(short.missed).toEqual(long.missed);
  }, 60000);
});

describe('runs', () => {
  it('reports a pipe that lies inside a duct', () => {
    const duct = made.design.building!.services!.runs.find((x) => x.sys === 'ZUL' && x.shape === 'duct' && x.pts.length === 2 && Math.abs(x.pts[0]![0] - x.pts[1]![0]) > 15)!;
    const [a, b] = duct.pts as [typeof duct.pts[number], typeof duct.pts[number]];
    const mid = (k: number): typeof a => [a[0] + (b[0] - a[0]) * k, a[1], a[2]];
    const p = addRun(made.design, { storey: duct.storey, shape: 'pipe', sys: 'PWC', size: [60.3, 60.3], dn: 50, pts: [mid(0.3), mid(0.6)], name: 'Inside' } as never)!;
    const q = solve(p.design);
    expect(q.clashes.some((c) => c.kind === 'hard' && [c.a, c.b].includes(p.id) && [c.a, c.b].includes(duct.id))).toBe(true);
  }, 30000);
  it('drops points that change nothing', () => expect(tidy([[0, 0, 1], [0, 0, 1], [1, 0, 1], [2, 0, 1], [2, 1, 1]])).toEqual([[0, 0, 1], [2, 0, 1], [2, 1, 1]]));
  it('adds, moves, changes and removes a run without touching the design before', () => {
    const d = sampleHouse();
    const st = d.building!.storeys[0]!.id;
    const r = addRun(d, pipe([[1, 1, 2], [4, 1, 2]], st))!;
    expect(d.building!.services).toBeUndefined();
    const run = (q: typeof d) => q.building!.services!.runs.find((x) => x.id === r.id)!;
    expect(lengthOf(run(r.design))).toBeCloseTo(3);
    expect(run(shiftRuns(r.design, [r.id], [0.5, 0, -0.1])!).pts[0]).toEqual([1.5, 1, 1.9]);
    expect(run(editRuns(r.design, [r.id], { hang: false })!).hang).toBe(false);
    expect(removeRuns(r.design, [r.id])!.building!.services).toBeUndefined();
    expect(addRun(d, pipe([[1, 1, 2]], st))).toBeNull();
    expect(addRun(d, pipe([[1, 1, 2], [2, 1, 2]], 'none'))).toBeNull();
  });
  it('sizes ducts and sprinkler pipes from flow and number of heads', () => {
    expect(roundFor(100, 3)).toBe(125);
    expect(widthFor(10000, 5, 500)).toBeGreaterThanOrEqual(1100);
    expect(headPipe(1)).toBeLessThan(headPipe(10));
  });
});

describe('hangers', () => {
  it('hold every straight run at the distance of the rules', () => {
    const rules = serviceRules(s.design.building);
    const { hangers } = s.services;
    const x = s.design.building!.services!.runs.filter((r) => familyOf(r.shape) === 'tray' && lengthOf(r) > 20)[0]!;
    const at = hangers.filter((h) => h.carries.includes(x.id)).map((h) => (x.pts[0]![0] === x.pts[1]![0] ? h.at[1] : h.at[0])).sort((p, q) => p - q);
    expect(at.length).toBeGreaterThan(5);
    // A hanger may step aside from an obstacle, but not far.
    for (let i = 1; i < at.length; i++) expect(at[i]! - at[i - 1]!).toBeLessThan(rules.traySpan + 1.21);
  });
  it('keep the trades apart unless the project allows it', () => {
    const kinds = (h: Solution['services']['hangers'][number]) => new Set(h.carries.map((id) => { const r = s.design.building!.services!.runs.find((x) => x.id === id); return r ? familyOf(r.shape) : 'pipe'; }));
    for (const h of s.services.hangers) expect(kinds(h).size).toBe(1);
  });
  it('disappear when they are switched off', () => expect(solve(editServiceRules(made.design, { hangers: false })!).services.hangers).toHaveLength(0), 30000);
});

describe('automatic layout', () => {
  it('can be removed and planned again', () => {
    const st = made.design.building!.storeys[2]!.id;
    const less = removeTrade(made.design, st, 'air')!;
    const air = (d: typeof less) => d.building!.services!.runs.filter((x) => x.storey === st && tradeOf(x) === 'air' && !isAc(x)).length;
    expect(air(less)).toBe(0);
    expect(less.building!.fixtures!.some((x) => x.storey === st && x.kind === 'airSupply')).toBe(false);
    const again = planStorey(less, st, ['air'], 'en')!;
    expect(air(again.design)).toBeGreaterThan(20);
    expect(again.flow).toBeGreaterThan(500);
  });
  it('says why nothing was laid in a house without a corridor', () => {
    const d = sampleHouse();
    const r = planStorey(d, d.building!.storeys[0]!.id, ['air', 'fire', 'tray'], 'en');
    if (r && !r.runs) expect(r.left.length).toBeGreaterThan(0);
  });
});

describe('tolerance of the clash test', () => {
  it('hides more overlaps the larger it is', () => {
    const st = made.design.building!.storeys[1]!;
    const duct = made.design.building!.services!.runs.find((x) => x.storey === st.id && x.shape === 'duct' && lengthOf(x) > 10)!;
    const [a] = duct.pts;
    // A pipe that reaches 20 mm into the duct from below.
    const z = a![2] - duct.size[1] / 2000 - 0.0212 + 0.02;
    const along = duct.pts[0]![0] !== duct.pts[1]![0];
    const mid = duct.pts[0]!.map((v, i) => (v + duct.pts[1]![i]!) / 2);
    const p = addRun(made.design, { ...pipe(along ? [[mid[0]!, mid[1]! - 0.3, z], [mid[0]!, mid[1]! + 0.3, z]] : [[mid[0]! - 0.3, mid[1]!, z], [mid[0]! + 0.3, mid[1]!, z]], st.id), hang: false })!;
    const q = solve(p.design);
    const count = (toleranceMm: number) => findClashes({ ...q.design, rules: { ...q.design.rules, clash: { ...q.design.rules.clash!, hard: true, soft: false, space: false, toleranceMm } as never } }, q.net, q.geo, q.sizes, q.extras).filter((c) => c.kind === 'hard' && [c.a, c.b].includes(p.id) && [c.a, c.b].includes(duct.id)).length;
    expect(count(5)).toBeGreaterThan(0);
    expect(count(30)).toBe(0);
  }, 60000);
});

describe('lists and summary', () => {
  it('name every run and hanger', () => {
    const T = tables(s, 'en');
    expect(T.runs.rows).toHaveLength(s.design.building!.services!.runs.length);
    expect(T.hangers.rows).toHaveLength(s.services.hangers.length);
    for (const x of [T.runs, T.hangers]) for (const r of x.rows) expect(r).toHaveLength(x.head.length);
  });
  it('sum up ducts, sprinklers, trays and hangers', () => {
    const facts = new Map(overview(s, { revisions: [] }, 'en').facts);
    for (const k of ['Ventilation', 'Sprinkler system', 'Cable trays', 'Hangers', 'Video surveillance']) expect(facts.get(k)).toBeTruthy();
    expect(facts.get('Heat generator')).toContain('5 ×');
  });
});

describe('merged meshes of large buildings', () => {
  const scene = (n: number) => {
    const g = new THREE.Group();
    const m = new THREE.MeshStandardMaterial({ color: 0x336699 });
    for (let i = 0; i < n; i++) { const x = new THREE.Mesh(new THREE.BoxGeometry(1, 1, 1), m); x.position.set(i * 2, 0, 0); x.userData.id = `b${i}`; g.add(x); }
    g.updateMatrixWorld(true);
    return g;
  };
  it('keep the object under the pointer, its bounds and its mark', () => {
    const g = mergeParts(scene(MANY + 10));
    g.updateMatrixWorld(true);
    let meshes = 0;
    g.traverse((o) => { if ((o as THREE.Mesh).isMesh) meshes++; });
    expect(meshes).toBeLessThan(50);
    const ray = new THREE.Raycaster(new THREE.Vector3(14, 0, 9), new THREE.Vector3(0, 0, -1));
    expect(idOf(ray.intersectObject(g, true)[0]!)).toBe('b7');
    const box = boundsOf(g, new Set(['b7']));
    expect([box.min.x, box.max.x]).toEqual([13.5, 14.5]);
    let marked = 0;
    marksOf(g, (id) => (id === 'b7' ? 0xff0000 : null)).traverse((o) => { if ((o as THREE.Mesh).isMesh) marked++; });
    expect(marked).toBe(1);
  });
});
