import { ALONG, FACE, frameOf, plantRoom, surface } from './building';
import { cloneDesign } from './edit';
import type { Geometry, Vec3 } from './geometry';
import type { ChainItem, Design, Kind, Network } from './model';
import { uid } from './template';

/** Field devices of the heating control. They follow from the plant and the building; nothing here is a finished control design. */
export type DeviceKind =
  | 'controller' | 'zoneController' | 'roomThermostat' | 'actuator' | 'head' | 'motor' | 'pumpControl'
  | 'outdoorSensor' | 'pipeSensor' | 'tankSensor' | 'pressureSensor' | 'limiter' | 'dhwSafety' | 'dhwMixer' | 'heatMeter';
/** AI, AO, DI, DO = analogue or digital inputs and outputs of the controller; BUS = data line; none = works without auxiliary energy. */
export type Signal = 'AI' | 'AO' | 'DI' | 'DO' | 'BUS' | 'POWER' | 'none';
export interface Device {
  id: string; tag: string; kind: DeviceKind;
  /** Component, circuit or room the device belongs to. */
  on: string;
  room?: string; storey?: string;
  signal: Signal;
  /** Controller it is wired to. */
  to: string;
  /** Proposal for the cable. */
  cable: string;
  at?: Vec3;
}

const [LOW, SUPPLY, BUS] = ['J-Y(St)Y 2×2×0,8', 'NYM-J 3×1,5', 'J-Y(St)Y 2×2×0,8'];

export function devicesOf(d: Design, net: Network, geo: Geometry): Device[] {
  const b = d.building;
  if (!b?.controls) return [];
  const off = new Set(b.controls.off);
  const f = frameOf(b);
  const plant = plantRoom(b);
  const out: Device[] = [];
  const count: Record<string, number> = {};
  const add = (key: string, prefix: string, x: Omit<Device, 'id' | 'tag'>) => {
    const id = `device:${key}`;
    count[prefix] = (count[prefix] ?? 0) + 1;
    if (!off.has(id)) out.push({ id, tag: `${prefix}${String(count[prefix]).padStart(2, '0')}`, ...x });
  };
  const inPlant = plant ? { room: plant.room.id, storey: b.storeys[plant.storey]!.id } : {};
  const wall = (h: number, k: number): Vec3 => [d.room.length - 0.03, Math.min(d.room.width - 0.3, 0.5 + k * 0.45), h];
  const mid = (id: string): Vec3 | undefined => geo.ports.get(`${id}|mid`) ?? geo.ports.get(`${id}|in`);

  const MAIN = 'A01';
  add('main', 'A', { kind: 'controller', on: 'gen', ...inPlant, signal: 'POWER', to: '', cable: SUPPLY, at: wall(1.5, 0) });
  add('outdoor', 'BT', { kind: 'outdoorSensor', on: 'gen', signal: 'AI', to: MAIN, cable: LOW, at: [b.length / 2 - f.ox, -b.outerWall - 0.03 - f.oy, f.ground + 2.5] });
  if (d.plant.decoupling === 'buffer') for (const k of ['top', 'bottom']) {
    const s = geo.bodies.find((x) => x.comp === 'sep')?.shape;
    add(`buffer.${k}`, 'BT', { kind: 'tankSensor', on: 'sep', ...inPlant, signal: 'AI', to: MAIN, cable: LOW, at: s?.type === 'cyl' ? [s.a[0], s.a[1] + s.r, s.a[2] + (s.b[2] - s.a[2]) * (k === 'top' ? 0.85 : 0.15)] : undefined });
  }
  for (const c of net.components.values()) {
    const base = { on: c.id, ...inPlant, to: MAIN, at: mid(c.id) };
    if (c.kind === 'sensor') add(c.id, 'BT', { kind: 'pipeSensor', ...base, signal: 'AI', cable: LOW });
    if (c.kind === 'mix3') add(c.id, 'YA', { kind: 'motor', ...base, signal: 'AO', cable: 'NYM-J 5×1,5' });
    if (c.kind === 'pump') add(c.id, 'GP', { kind: 'pumpControl', ...base, signal: 'DO', cable: SUPPLY });
    if (c.kind === 'limiter') add(c.id, 'BF', { kind: 'limiter', ...base, signal: 'DI', cable: 'NYM-J 3×1,5' });
    if (c.kind === 'gauge') add(c.id, 'BP', { kind: 'pressureSensor', ...base, signal: 'AI', cable: LOW });
    if (c.kind === 'flowmeter') add(c.id, 'BH', { kind: 'heatMeter', ...base, signal: 'BUS', cable: BUS });
  }
  const roomOf = (id: string) => { for (let i = 0; i < b.storeys.length; i++) { const r = b.storeys[i]!.rooms.find((x) => x.id === id); if (r) return { r, i }; } return null; };
  for (const c of d.circuits) {
    let zone = '';
    if (c.type === 'floor' && c.manifold) {
      const box = geo.bodies.find((x) => x.comp === `manifold:${c.id}`)?.shape;
      zone = `A${String((count.A ?? 0) + 1).padStart(2, '0')}`;
      add(`zones.${c.id}`, 'A', { kind: 'zoneController', on: `circuit:${c.id}`, storey: c.manifold.storey, signal: 'BUS', to: MAIN, cable: BUS, at: box?.type === 'box' ? [(box.min[0] + box.max[0]) / 2, (box.min[1] + box.max[1]) / 2, box.max[2] + 0.06] : undefined });
    }
    for (const u of c.consumers) {
      const id = `${c.id}.${u.id}`;
      const p = u.place;
      const where = p ? { room: p.room, storey: p.storey } : {};
      if (c.type === 'floor') {
        const x = p && roomOf(p.room);
        let at: Vec3 | undefined;
        if (x) {
          // Beside the door if there is one, 1.5 m high, not on the outer wall.
          const s = b.storeys[x.i]!;
          const turns = ([0, 1, 2, 3] as const).find((k) => surface(b, x.r, k) > 0) ?? 0;
          const door = s.openings.find((o) => o.kind === 'door' && o.x >= x.r.x - 0.01 && o.x <= x.r.x + x.r.l + 0.01 && o.y >= x.r.y - 0.01 && o.y <= x.r.y + x.r.w + 0.01);
          const [n, a] = [FACE[turns]!, ALONG[turns]!];
          const wallAt = { x: turns === 1 ? x.r.x + x.r.l : turns === 3 ? x.r.x : x.r.x + x.r.l / 2, y: turns === 0 ? x.r.y : turns === 2 ? x.r.y + x.r.w : x.r.y + x.r.w / 2 };
          const side = b.innerWall / 2 + 0.02;
          const q = door ? { x: door.x + (door.dir ? Math.sign(x.r.x + x.r.l / 2 - door.x) * side : side + door.width / 2 + 0.1), y: door.y + (door.dir ? side + door.width / 2 + 0.1 : Math.sign(x.r.y + x.r.w / 2 - door.y) * side) } : { x: wallAt.x + n[0] * side + a[0] * 0.3, y: wallAt.y + n[1] * side + a[1] * 0.3 };
          at = [q.x - f.ox, q.y - f.oy, f.levels[x.i]! + 1.5];
        }
        add(`room.${id}`, 'BR', { kind: 'roomThermostat', on: id, ...where, signal: 'BUS', to: zone || MAIN, cable: BUS, at });
        if (u.valve) add(`act.${id}`, 'YV', { kind: 'actuator', on: `${id}.cv`, storey: c.manifold?.storey, signal: 'DO', to: zone || MAIN, cable: '2×0,75', at: mid(`${id}.cv`) });
      } else if (c.type === 'radiator' && u.valve) add(`head.${id}`, 'YH', { kind: 'head', on: `${id}.cv`, ...where, signal: 'none', to: '', cable: '', at: mid(`${id}.cv`) });
      if (c.type === 'dhw') {
        const s = geo.bodies.find((x) => x.comp === id)?.shape;
        const at = (h: number, r = 0): Vec3 | undefined => (s?.type === 'cyl' ? [s.a[0], s.a[1] + s.r + r, s.a[2] + (s.b[2] - s.a[2]) * h] : undefined);
        add(`dhw.${id}`, 'BT', { kind: 'tankSensor', on: id, ...where, signal: 'AI', to: MAIN, cable: LOW, at: at(0.6) });
        add(`dhwSafety.${id}`, 'FL', { kind: 'dhwSafety', on: id, ...where, signal: 'none', to: '', cable: '', at: at(0.1, 0.05) });
        add(`dhwMixer.${id}`, 'YM', { kind: 'dhwMixer', on: id, ...where, signal: 'none', to: '', cable: '', at: at(0.92, 0.05) });
      }
    }
  }
  return out;
}

/** What `completeDesign` adds: component or part of the control, and how often. */
export type Added = Partial<Record<Kind | 'controls', number>>;

/** Adds the usual valves, safety parts and sensors that are still missing. Nothing that exists is changed or moved. */
export function completeDesign(design: Design): { design: Design; added: Added } {
  const d = cloneDesign(design);
  const added: Added = {};
  const item = (kind: Kind): ChainItem => { added[kind] = (added[kind] ?? 0) + 1; return { id: uid(kind), kind }; };
  const has = (l: ChainItem[], k: Kind) => l.some((x) => x.kind === k);
  const { plant } = d;
  const all = [...plant.supply, ...plant.ret];
  /** Behind the last item of the given kinds, or at the start. */
  const after = (l: ChainItem[], kinds: Kind[], kind: Kind) => { let at = 0; l.forEach((x, i) => { if (kinds.includes(x.kind)) at = i + 1; }); l.splice(at, 0, item(kind)); };
  if (!has(all, 'safety')) after(plant.supply, ['indoor'], 'safety');
  if (!has(all, 'gauge')) after(plant.supply, ['indoor', 'safety'], 'gauge');
  if (!has(all, 'airSep')) after(plant.supply, ['indoor', 'safety', 'gauge', 'shutoff'], 'airSep');
  if (!has(all, 'sensor')) plant.supply.push(item('sensor'));
  if (!has(all, 'flowmeter')) plant.ret.push(item('flowmeter'));
  if (!has(plant.ret, 'sensor')) plant.ret.push(item('sensor'));
  if (!has(all, 'expansion')) plant.ret.push(item('expansion'));
  if (!has(all, 'drain')) plant.ret.push(item('drain'));
  if (!has(all, 'strainer')) plant.ret.unshift(item('strainer'));
  for (const c of d.circuits) {
    // The limiter switches the pump off before hot water reaches the screed.
    if (c.type === 'floor' && !has(c.supply, 'limiter')) after(c.supply, ['pump', 'check'], 'limiter');
    if (!has(c.supply, 'vent')) c.supply.push(item('vent'));
    if (!has(c.ret, 'drain')) c.ret.unshift(item('drain'));
    for (const u of c.consumers) if ((c.type === 'radiator' || c.type === 'floor') && !u.valve) { u.valve = true; added.zoneValve = (added.zoneValve ?? 0) + 1; }
    for (const u of c.consumers) if ((c.type === 'radiator' || c.type === 'floor') && !u.balancing) { u.balancing = true; added.balancing = (added.balancing ?? 0) + 1; }
  }
  if (d.building && !d.building.controls) { d.building.controls = { off: [] }; added.controls = 1; }
  return { design: d, added };
}
