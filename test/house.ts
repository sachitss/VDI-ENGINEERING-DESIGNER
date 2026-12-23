import { addHeater, addItem, addManifold, addOpening, addOutdoor, addRoom, editBuilding, emptyHouse, moveTo } from '../src/core/building';
import type { Design, RoomUse } from '../src/core/model';

/** Cellar, ground floor with six floor heating zones, two upper floors: 16 radiators. */
export const ROOMS: [number, RoomUse, string, number, number, number, number][] = [
  [0, 'plant', 'Technical room', 0, 5.4, 7, 3.6], [0, 'storage', 'Storage', 0, 0, 5, 5.4], [0, 'hall', 'Cellar hall', 5, 0, 2, 5.4], [0, 'storage', 'Cellar store', 7, 0, 3, 3.6], [0, 'laundry', 'Wash room', 7, 3.6, 3, 5.4],
  [1, 'living', 'Living room', 0, 4.6, 5, 4.4], [1, 'dining', 'Dining room', 0, 0, 3.6, 4.6], [1, 'kitchen', 'Kitchen', 3.6, 0, 3.4, 4.6], [1, 'bedroom', 'Bedroom', 7, 0, 3, 5.4], [1, 'study', 'Study room', 7, 5.4, 3, 3.6], [1, 'hall', 'Hall', 5, 4.6, 2, 4.4],
  [2, 'bedroom', 'Bedroom 1', 0, 4.6, 5, 4.4], [2, 'bedroom', 'Bedroom 2', 0, 0, 5, 4.6], [2, 'bath', 'Bathroom 1', 5, 0, 2, 2.6], [2, 'hall', 'Landing 1', 5, 2.6, 2, 6.4], [2, 'bedroom', 'Bedroom 3', 7, 0, 3, 3.6], [2, 'bath', 'Bathroom 2', 7, 3.6, 3, 2], [2, 'bedroom', 'Bedroom 4', 7, 5.6, 3, 3.4],
  [3, 'bedroom', 'Room 1', 0, 4.6, 5, 4.4], [3, 'bedroom', 'Room 2', 0, 0, 5, 4.6], [3, 'hall', 'Landing 2', 5, 0, 2, 9], [3, 'bath', 'Bathroom 3', 7, 0, 3, 3], [3, 'bedroom', 'Room 3', 7, 3, 3, 6],
];
/** storey, x, y beside the wall */
export const RADIATORS: [number, number, number][] = [
  [2, 1.4, 8.9], [2, 3.7, 8.9], [2, 1.4, 0.1], [2, 3.7, 0.1], [2, 6, 0.1], [2, 6.2, 8.9], [2, 8.5, 0.1], [2, 9.9, 4.6], [2, 8.5, 8.9],
  [3, 2.5, 8.9], [3, 2.5, 0.1], [3, 6, 0.1], [3, 8.5, 0.1], [3, 9.9, 4.6], [3, 8.5, 8.9],
  [0, 9.9, 6.3],
];

export function sampleHouse(): Design {
  let d = emptyHouse('en');
  const id = (n: number) => d.building!.storeys[n]!.id;
  const ok = <T>(x: T | null): T => { if (!x) throw new Error('refused'); return x; };
  for (const [n, use, name, x, y, l, w] of ROOMS) d = ok(addRoom(d, id(n), { x, y, l, w }, use, name)).design;
  d = ok(addOpening(d, id(1), 'door', 6.95, 6.2)).design;
  d = ok(addOpening(d, id(1), 'window', 2.5, 8.9, 2)).design;
  d = ok(editBuilding(d, { shaft: { x: 5.3, y: 5 } }));
  for (const [n, x, y] of RADIATORS) d = ok(addHeater(d, id(n), 'radiator', x, y, 'en', { circuit: n ? undefined : d.circuits[0]?.id })).design;
  for (const r of d.building!.storeys[1]!.rooms) d = ok(addHeater(d, id(1), 'floor', r.x + 0.5, r.y + 0.5, 'en')).design;
  d = ok(addManifold(d, id(1), 5.1, 7.4));
  d = ok(addHeater(d, id(0), 'dhw', 6, 8.4, 'en')).design;
  d = ok(addOutdoor(d, -1, 7));
  d = ok(addItem(d, id(0), 'washer', 'Washing machine', 7.8, 8.9)).design;
  d = ok(addItem(d, id(0), 'dryer', 'Dryer', 8.6, 8.9)).design;
  return d;
}
export { moveTo };
