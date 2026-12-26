import { useEffect, useMemo, useRef, useState } from 'react';
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { frameOf } from '../core/building';
import { tankBody } from '../core/joints';
import { rotate } from '../core/place';
import { beams } from '../core/clash';
import { gaps, opensTo } from '../core/openings';
import { stairHoles } from '../core/stairs';
import { colourOf } from '../core/extra';
import { LOOP, shellOf } from '../core/house';
import { roofOf, roofSolids } from '../core/roof';
import { hullOf, type AnyShape } from '../core/solid';
import { sizeByDn } from '../core/pipes';
import type { Solution } from '../core/engine';
import type { Vec3 } from '../core/geometry';
import { addDimension, between, dimensionOf, withRoom } from '../core/measure';
import { DEVICE_SPACES, shownSpaces, spaces } from '../core/space';
import { arranged, axisBoxes, boxes, clickSelects, copies, groupsOf, intoRoom, isMovable, mirror, mirrored, moveBy, snapBox, toggle, union, unitsOf, withBundles, type Axis, type Box, type SnapOptions } from '../core/arrange';
import { addFree, editFree } from '../core/edit';
import { freeBox, onWall, quarters, supportOf } from '../core/geometry';
import { fullName, type Dimension, type Drawing, type FreeProduct, type Pipe, type ShapeLevel } from '../core/model';
import { matrixOf, shownLayers, toPlan } from '../core/drawing';
import { nameOf } from '../i18n';
import { useApp, type Camera, type Placing, type Vis } from './context';
import { dimLines, dimText, SPACE_COLOUR, SpaceLegend } from './Measure';
import { turning, useInk, ViewStyle } from './ViewStyle';
import { StoreyBar } from './FloorPlan';
import { DetailSwitch } from './DetailSwitch';
import { SystemLegend } from './Library';
import { materialType, objectColour, objectOf, objectOfPart, objectType, pipeMaterial, type MaterialId, type ObjectType } from '../core/objects';
import { intOf, lighter, onPaper, system, systemOf } from '../core/systems';
import { boundsOf, idOf, MANY, marksOf, mergeParts } from './merge';
import { bodyMaterial, inlineMatrix, linesOf as shadeLines, lineStyle, levelGeometry, pickLevel, portMarks, UPRIGHT } from './solids';

/** Engine coordinates are z-up; three.js is y-up. */
const V = (p: Vec3) => new THREE.Vector3(p[0], p[2], p[1]);

type Look = { colour: string; metal?: number; rough?: number };
const paint = (x: Look, vis: Vis) => bodyMaterial(intOf(x.colour), vis, x);

/** Space a house view shows, in plant coordinates. Null for a project that is only a plant room. */
function shownBox(sol: Solution, only: Vis['only']): Box | null {
  const b = sol.design.building;
  if (!b) return null;
  const { room } = sol.design;
  if (only === 'plant') return { min: [0, 0, 0], max: [room.length, room.width, room.height] };
  const f = frameOf(b);
  const [x0, y0, x1, y1] = [-b.outerWall - f.ox, -b.outerWall - f.oy, b.length + b.outerWall - f.ox, b.width + b.outerWall - f.oy];
  const roof = roofOf(sol.design);
  const top = roof && (only === 'house' || only === b.storeys.length || (roof.roof.open && only === roof.storey)) ? roof : null;
  const used = b.storeys.map((s, i) => ({ s, i })).filter(({ s, i }) => (only === 'house' ? s.rooms.length : i === only));
  const [lo, hi] = [used[0] ?? { s: b.storeys[0]!, i: 0 }, used[used.length - 1] ?? { s: b.storeys[0]!, i: 0 }];
  const min: Vec3 = [x0, y0, f.levels[lo.i]! - (lo.i ? lo.s.buildUp + lo.s.slab : 0.25)];
  const max: Vec3 = [x1, y1, f.levels[hi.i]! + hi.s.height];
  if (top) {
    const [p, q] = [top.footprint[0]!, top.footprint[2]!];
    [min[0], min[1], max[0], max[1], max[2]] = [p[0], p[1], q[0], q[1], top.top];
    if (only === b.storeys.length) min[2] = top.floor;
    // Heat pumps, air handling units and ducts stand higher than the roof itself.
    const on = [...(b.outdoor?.roof ? sol.geo.bodies.map((x) => x.shape) : []), ...sol.extras.filter((x) => x.storey === b.storeys.length).flatMap((x) => x.shapes)];
    for (const x of on) max[2] = Math.max(max[2], hullOf(x)[1][2]);
  }
  if (b.outdoor && !b.outdoor.roof && (only === 'house' || only === f.plant + 1)) { const [x, y] = [b.outdoor.x - f.ox, b.outdoor.y - f.oy]; min[0] = Math.min(min[0], x - 0.8); min[1] = Math.min(min[1], y - 0.8); max[0] = Math.max(max[0], x + 0.8); max[1] = Math.max(max[1], y + 0.8); }
  return { min, max };
}

function pipeCurve(pts: Vec3[], od: number): THREE.CurvePath<THREE.Vector3> {
  const path = new THREE.CurvePath<THREE.Vector3>();
  const v = pts.map(V);
  let at = v[0]!;
  for (let i = 1; i < v.length - 1; i++) {
    const [a, b, c] = [v[i - 1]!, v[i]!, v[i + 1]!];
    const r = Math.min(od * 1.5, a.distanceTo(b) / 2, b.distanceTo(c) / 2);
    const p = b.clone().addScaledVector(a.clone().sub(b).normalize(), r);
    const q = b.clone().addScaledVector(c.clone().sub(b).normalize(), r);
    path.add(new THREE.LineCurve3(at, p));
    path.add(new THREE.QuadraticBezierCurve3(p, b, q));
    at = q;
  }
  path.add(new THREE.LineCurve3(at, v[v.length - 1]!));
  return path;
}

function mesh(sh: AnyShape, mat: THREE.Material): THREE.Mesh {
  if (sh.type === 'convex') {
    // y and z change places, so the corners of a face run the other way round.
    const pts = sh.faces.flatMap((f) => f.slice(2).flatMap((_, i) => [f[0]!, f[i + 2]!, f[i + 1]!].map((k) => V(sh.points[k]!))));
    const geometry = new THREE.BufferGeometry().setFromPoints(pts);
    geometry.computeVertexNormals();
    return new THREE.Mesh(geometry, mat);
  }
  if (sh.type === 'box') {
    const [a, b] = [V(sh.min), V(sh.max)];
    const m = new THREE.Mesh(new THREE.BoxGeometry(b.x - a.x, b.y - a.y, b.z - a.z), mat);
    m.position.copy(a.add(b).multiplyScalar(0.5));
    return m;
  }
  const [a, b] = [V(sh.a), V(sh.b)];
  const m = new THREE.Mesh(new THREE.CylinderGeometry(sh.r, sh.r, a.distanceTo(b), 28), mat);
  m.position.copy(a.clone().add(b).multiplyScalar(0.5));
  m.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), b.sub(a).normalize());
  return m;
}

/**
 * Where the manufacturer geometry of a component goes in the scene. Null if it cannot be placed:
 * no product, no geometry at this level, or no straight run between two connections.
 */
export function placed(sol: Solution, id: string, detail: Vis['detail']): { level: ShapeLevel; used: 'coarse' | 'fine'; matrix: THREE.Matrix4 } | null {
  const free = sol.design.free?.find((x) => x.id === id);
  const shape = (free ?? sol.design.overrides[id])?.product?.shape;
  const picked = pickLevel(shape, detail);
  const c = sol.net.components.get(id);
  if (free && (free.basis === 'dimensions' || !picked)) return null;
  if (free && picked) {
    const { min, max } = free.box;
    return { ...picked, matrix: new THREE.Matrix4().setPosition(V([free.x, free.y, free.z])).multiply(new THREE.Matrix4().makeRotationY(-quarters(free) * Math.PI / 2)).multiply(new THREE.Matrix4().makeScale(0.001, 0.001, 0.001)).multiply(UPRIGHT)
      .multiply(new THREE.Matrix4().setPosition(-(min[0] + max[0]) / 2, -(min[1] + max[1]) / 2, -min[2])) };
  }
  if (!shape || !picked || !c) return null;
  if (c.kind === 'generator') {
    const body = sol.geo.bodies.find((b) => b.comp === id)?.shape;
    if (!shape.box || body?.type !== 'box') return null;
    // Own coordinates stand upright; the front faces the room and the base stands on the plinth.
    const { min, max } = shape.box;
    const centre = new THREE.Vector3((min[0] + max[0]) / 2, (min[1] + max[1]) / 2, min[2]);
    const at = V([(body.min[0] + body.max[0]) / 2, (body.min[1] + body.max[1]) / 2, body.min[2]]);
    return { ...picked, matrix: new THREE.Matrix4().setPosition(at).multiply(new THREE.Matrix4().makeRotationY(-(sol.design.building?.outdoor?.turns ?? sol.geo.spots.get(id)?.turns ?? 0) * Math.PI / 2)).multiply(new THREE.Matrix4().makeScale(0.001, 0.001, 0.001)).multiply(UPRIGHT).multiply(new THREE.Matrix4().setPosition(centre.negate())) };
  }
  const tank = (c.kind === 'separator' || c.kind === 'consumer') && sol.geo.bodies.find((b) => b.comp === id);
  if (tank && tank.shape.type === 'cyl' && tank.basis === 'catalogue') {
    const drawn = tankBody((sol.design.overrides[id])!.product);
    if (!drawn) return null;
    const [cId, uId] = id.split('.');
    const turns = sol.geo.spots.get(id)?.turns ?? sol.design.circuits.find((x) => x.id === cId)?.consumers.find((u) => u.id === uId)?.place?.turns ?? 0;
    return { ...picked, matrix: new THREE.Matrix4().setPosition(V(tank.shape.a)).multiply(new THREE.Matrix4().makeRotationY(-turns * Math.PI / 2)).multiply(new THREE.Matrix4().makeScale(0.001, 0.001, 0.001)).multiply(UPRIGHT).multiply(new THREE.Matrix4().setPosition(-drawn.axis[0], -drawn.axis[1], -drawn.base)) };
  }
  const [a, b] = [sol.geo.ports.get(`${id}|${c.kind === 'mix3' ? 'a' : 'in'}`), sol.geo.ports.get(`${id}|out`)];
  if (!shape.axis || !a || !b || c.kind === 'consumer') return null;
  // The bypass reaches a mixing valve from the return pipe (+x); handles and drives point into the room (+y).
  const branch = c.kind === 'mix3' && !!shape.axis.branch;
  const spot = sol.geo.spots.get(id);
  return { ...picked, matrix: inlineMatrix(shape.axis, V(a), V(b), V(rotate(branch ? [1, 0, 0] : [0, 1, 0], spot?.turns ?? 0, spot?.tilt ?? 0)), branch) };
}

/** Counts for the status line of the 3D view. */
export function detailCount(sol: Solution, detail: Vis['detail']): { shown: number; other: number; symbols: number } {
  const out = { shown: 0, other: 0, symbols: 0 };
  const count = (p: ReturnType<typeof placed>) => { if (!p) out.symbols++; else if (p.used === detail) out.shown++; else out.other++; };
  for (const c of sol.net.components.values()) {
    if (!sol.geo.bodies.some((b) => b.comp === c.id) || c.kind.startsWith('header') || c.kind === 'tee' || c.kind === 'bypassTee') continue;
    const p = placed(sol, c.id, detail);
    count(p);
  }
  for (const x of sol.design.free ?? []) count(placed(sol, x.id, detail));
  return out;
}

/** Translucent box with edges. It never takes a click. */
function hull(g: THREE.Group, b: Box, colour: THREE.ColorRepresentation, opacity: number, /** The edges also show through walls and devices. */ through = false) {
  const m = mesh({ type: 'box', ...b }, new THREE.MeshBasicMaterial({ color: colour, transparent: true, opacity, depthWrite: false, side: THREE.DoubleSide }));
  m.raycast = () => {};
  const e = new THREE.LineSegments(new THREE.EdgesGeometry(m.geometry), new THREE.LineBasicMaterial({ color: colour, depthTest: !through, transparent: through }));
  if (through) e.renderOrder = 20;
  e.position.copy(m.position);
  g.add(m, e);
}

/** Everything the 3D view shows. `film` is for pictures and films: solid walls and floors, no signs, and these doors stand open. */
export function buildScene(sol: Solution, vis: Vis, ink: string, drawings?: Drawing[], film?: Set<string>): THREE.Group {
  const g = new THREE.Group();
  // The contour lines of round bodies take too long for a large building; the other edges stay.
  const large = sol.extras.length > MANY;
  const linesOf = (q: THREE.BufferGeometry, shade: Vis['shade'], colour: THREE.ColorRepresentation, opacity = 1) => shadeLines(q, large && lineStyle(shade) ? 'edges' : shade, colour, opacity);
  const drawn = lineStyle(vis.shade);
  const lib = sol.design.library;
  const shade = (id: MaterialId) => intOf(materialType(lib, id).colour);
  /** Pipes by system or by pipe material, bodies by part type or by material. */
  const look = (p: Pick<Pipe, 'circuit' | 'side'>): Look => (vis.byMaterial ? materialType(lib, pipeMaterial(sol.design.rules.material)) : systemOf(sol.design, p));
  const lookOf = (x: ObjectType): Look => (vis.byMaterial ? materialType(lib, x.look) : { colour: objectColour(lib, x) });
  const mat = (c: number, o: Partial<THREE.MeshStandardMaterialParameters> = {}) => new THREE.MeshStandardMaterial({ color: c, roughness: 0.55, metalness: 0.15, side: THREE.DoubleSide, wireframe: vis.shade === 'facets', ...(vis.transparent ? { transparent: true, opacity: 0.35, depthWrite: false } : {}), polygonOffset: true, polygonOffsetFactor: 1, polygonOffsetUnits: 1, ...o });
  for (const [id, pts] of sol.geo.routes) {
    const p = sol.net.pipes.get(id);
    if (!p || pts.length < 2) continue;
    const r = sol.sizes.pipes.get(id)!.size.od / 2000;
    const n = Math.max(2, (pts.length - 1) * 14);
    // A product of another nominal size takes a reducer, as in the bill of materials.
    const line = [...pts];
    const cones: THREE.Mesh[] = [];
    for (const [end, i, k] of [[p.from.c, 0, 1], [p.to.c, pts.length - 1, pts.length - 2]] as const) {
      const dn = sol.design.overrides[end]?.product?.props.dn?.value;
      const to = dn && sizeByDn(sol.design.rules.material, dn).od / 2000;
      if (!to || Math.abs(to - r) < 0.001) continue;
      const [a, b] = [V(pts[i]!), V(pts[k]!)];
      const l = Math.min(Math.max(0.03, Math.abs(to - r) * 2.5), a.distanceTo(b) * 0.45);
      if (l < 0.005) continue;
      const u = b.sub(a).normalize();
      const cone = new THREE.Mesh(new THREE.CylinderGeometry(r, to, l, 18), paint(look(p), vis));
      cone.position.copy(a).addScaledVector(u, l / 2);
      cone.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), u);
      cone.userData.id = id;
      cones.push(cone);
      line[i] = [pts[i]![0] + u.x * l, pts[i]![1] + u.z * l, pts[i]![2] + u.y * l];
    }
    if (cones.length) g.add(...cones);
    const curve = pipeCurve(line, r * 2);
    const tube = new THREE.Mesh(new THREE.TubeGeometry(curve, n, r, 18), paint(look(p), vis));
    tube.userData.id = id;
    g.add(tube);
    // In the line styles pipes keep the colour of supply and return.
    if (drawn) for (const e of linesOf(tube.geometry, vis.shade, intOf(onPaper(systemOf(sol.design, p).colour)))) g.add(e);
    if (vis.insulation && sol.design.rules.insulationMm) {
      const t = new THREE.Mesh(new THREE.TubeGeometry(curve, n, r + sol.design.rules.insulationMm / 1000, 18), mat(intOf(materialType(lib, 'insulation').colour), { transparent: true, opacity: 0.35, depthWrite: false }));
      t.userData.ghost = true;
      g.add(t);
    }
  }
  const real = new Set<string>();
  const all = [...[...sol.net.components.values()].map((c) => ({ id: c.id, type: objectOf(sol.design, c), shape: sol.design.overrides[c.id]?.product?.shape })), ...(sol.design.free ?? []).map((x) => ({ id: x.id, type: objectOfPart(x.product.part), shape: x.product.shape }))];
  for (const c of all) {
    const p = placed(sol, c.id, vis.detail);
    if (!p) continue;
    real.add(c.id);
    const part = new THREE.Group();
    part.applyMatrix4(p.matrix);
    for (const [rgb, geometry] of levelGeometry(p.level)) {
      const m = new THREE.Mesh(geometry, vis.byMaterial ? paint(lookOf(c.type), vis) : bodyMaterial(vis.colours ? rgb : intOf(objectColour(lib, c.type)), vis));
      m.userData = { id: c.id, shared: true };
      part.add(m);
      for (const e of linesOf(geometry, vis.shade, drawn ? ink : 0x24333a, drawn ? 1 : 0.55)) { e.userData = { shared: true }; part.add(e); }
    }
    if (vis.ports) part.add(portMarks(c.shape!));
    g.add(part);
  }
  for (const b of [...sol.geo.bodies, ...sol.geo.free]) {
    if (real.has(b.comp)) continue;
    const c = sol.net.components.get(b.comp);
    const free = sol.design.free?.find((x) => x.id === b.comp);
    const type = c ? objectOf(sol.design, c) : b.comp.startsWith('manifold:') ? objectType('manifold') : free ? objectOfPart(free.product.part) : objectType('product');
    // Headers belong to the generator circuit and take its colours.
    const face = c?.kind.startsWith('header') ? look({ circuit: null, side: c.kind === 'headerS' ? 's' : 'r' }) : lookOf(type);
    const colour = intOf(face.colour);
    const m = mesh(b.shape, paint(face, vis));
    m.userData.id = b.comp;
    g.add(m);
    if (drawn || b.shape.type !== 'cyl' || c?.kind === 'separator') for (const e of linesOf(m.geometry, vis.shade, drawn ? (c?.kind.startsWith('header') ? colour : ink) : 0x24333a)) {
      e.position.copy(m.position); e.quaternion.copy(m.quaternion);
      g.add(e);
    }
  }
  const house = sol.design.building;
  if (house) {
    const f = frameOf(house);
    if (vis.only !== 'plant' && !film) for (const [id, l] of sol.geo.house?.loops ?? []) {
      const tube = new THREE.Mesh(new THREE.TubeGeometry(pipeCurve(l.line, LOOP.od / 1000), Math.max(2, (l.line.length - 1) * 4), LOOP.od / 2000, 6), paint(vis.byMaterial ? materialType(lib, 'pex') : { colour: lighter(system(lib, 'FBV').colour, 0.25) }, vis));
      tube.userData.id = id;
      g.add(tube);
    }
    const solid = (min: Vec3, max: Vec3, colour: number, id: string) => {
      const m = mesh({ type: 'box', min, max }, bodyMaterial(colour, vis));
      m.userData.id = id;
      g.add(m);
      for (const e of linesOf(m.geometry, vis.shade, drawn ? ink : 0x24333a)) { e.position.copy(m.position); g.add(e); }
    };
    for (const i of house.items) {
      const [a, c] = i.turns % 2 ? [i.size[1] / 2000, i.size[0] / 2000] : [i.size[0] / 2000, i.size[1] / 2000];
      const [x, y, z] = [i.x - f.ox, i.y - f.oy, f.levels[house.storeys.findIndex((s) => s.id === i.storey)]!];
      solid([x - a, y - c, z], [x + a, y + c, z + i.size[2] / 1000], intOf(lookOf(objectType('appliance')).colour), i.id);
    }
    for (const v of sol.devices) if (v.at) solid([v.at[0] - 0.04, v.at[1] - 0.04, v.at[2] - 0.04], [v.at[0] + 0.04, v.at[1] + 0.04, v.at[2] + 0.04], film ? 0xf0f1ef : intOf(lookOf(objectType(v.kind === 'controller' || v.kind === 'zoneController' ? 'controller' : v.kind === 'actuator' || v.kind === 'motor' ? 'actuator' : 'field')).colour), v.id);
    const roof = roofOf(sol.design);
    if (roof && (vis.only === 'house' || vis.only === house.storeys.length || (roof.roof.open && vis.only === roof.storey))) for (const x of roofSolids(sol.design)) {
      const cover = x.group === 'cover';
      if (!vis.structure && x.group !== 'solar') continue;
      const colour = intOf(x.object && !vis.byMaterial ? objectColour(lib, objectType(x.object)) : materialType(lib, x.material).colour);
      const m = mesh(x.shape, cover && !vis.cover ? mat(colour, { wireframe: false, transparent: true, opacity: 0.2, depthWrite: false }) : x.kind === 'window' ? mat(colour, { transparent: true, opacity: 0.6 }) : bodyMaterial(colour, vis));
      m.userData = cover && !vis.cover ? { ghost: true } : { id: x.id };
      g.add(m);
      for (const e of linesOf(m.geometry, vis.shade, drawn ? ink : 0x24333a)) { e.position.copy(m.position); e.quaternion.copy(m.quaternion); g.add(e); }
    }
    if (film) {
      const solid = (colour: number, rough: number) => new THREE.MeshStandardMaterial({ color: colour, roughness: rough, metalness: 0 });
      const look = { outer: solid(0xeeeae0, 0.95), inner: solid(0xf7f5f0, 0.95), slab: solid(0xeeeae0, 0.95), glass: new THREE.MeshStandardMaterial({ color: 0xbfd9e2, roughness: 0.05, metalness: 0.1, transparent: true, opacity: 0.22, depthWrite: false }) };
      const [wood, tile] = [solid(0xb58c62, 0.7), solid(0xc9ccca, 0.55)];
      const add = (m: THREE.Mesh, kind: string) => { m.userData = { ghost: true, kind }; g.add(m); };
      for (const w of shellOf(sol.design)) {
        // The floor covering lies on the build-up, which the plain model leaves open for the pipes.
        const st = house.storeys[w.storey];
        const up = w.kind === 'slab' && !w.roof && w.storey ? st?.buildUp ?? 0 : 0;
        const shape: AnyShape = up && w.shape.type === 'box' ? { ...w.shape, max: [w.shape.max[0], w.shape.max[1], w.shape.max[2] + up - 0.012] } : w.shape;
        add(mesh(shape, look[w.kind]), w.kind);
      }
      house.storeys.forEach((st, i) => st.rooms.forEach((q) => {
        const wet = ['bath', 'kitchen', 'laundry', 'plant', 'storage', 'garage', 'hall'].includes(q.use);
        const z = f.levels[i]!;
        const holes = stairHoles(sol.design).filter((h) => h.storey === i);
        const [x0, y0, x1, y1] = [q.x - f.ox, q.y - f.oy, q.x + q.l - f.ox, q.y + q.w - f.oy];
        // Covering in strips beside the stairwell.
        let parts = [[x0, y0, x1, y1]];
        for (const h of holes) parts = parts.flatMap(([a, b, c, d]) => {
          const [p, q0, r, s0] = [Math.max(a!, h.min[0]), Math.max(b!, h.min[1]), Math.min(c!, h.max[0]), Math.min(d!, h.max[1])];
          return r - p < 1e-6 || s0 - q0 < 1e-6 ? [[a!, b!, c!, d!]] : [[a!, b!, c!, q0], [a!, s0, c!, d!], [a!, q0, p, s0], [r, q0, c!, s0]].filter((k) => k[2]! - k[0]! > 1e-6 && k[3]! - k[1]! > 1e-6);
        });
        for (const [a, b, c, d] of parts) add(mesh({ type: 'box', min: [a!, b!, z - 0.012], max: [c!, d!, z] }, wet ? tile : wood), 'floor');
      }));
    }
    if (vis.structure && !film) {
      const look = { outer: mat(shade('masonry'), { wireframe: false, transparent: true, opacity: 0.16, depthWrite: false }), inner: mat(shade('masonry'), { wireframe: false, transparent: true, opacity: 0.22, depthWrite: false }), slab: mat(shade('concrete'), { wireframe: false, transparent: true, opacity: vis.only === 'house' ? 0.3 : 0.75, depthWrite: vis.only !== 'house' }), glass: mat(shade('glass'), { wireframe: false, transparent: true, opacity: 0.4, depthWrite: false }) };
      const edges: THREE.Vector3[] = [];
      for (const w of shellOf(sol.design)) {
        if (typeof vis.only === 'number' && (vis.only === house.storeys.length ? !w.roof : w.storey !== vis.only || w.roof)) continue;
        if (vis.only === 'plant' && ((w.kind === 'slab' && w.storey !== f.plant) || w.roof)) continue;
        const m = mesh(w.shape, look[w.kind]);
        m.userData = { ghost: true };
        g.add(m);
        const at = new THREE.EdgesGeometry(m.geometry).getAttribute('position');
        for (let i = 0; i < at.count; i++) edges.push(new THREE.Vector3().fromBufferAttribute(at, i).add(m.position));
      }
      g.add(new THREE.LineSegments(new THREE.BufferGeometry().setFromPoints(edges), new THREE.LineBasicMaterial({ color: 0x8fa1a8, transparent: true, opacity: 0.45 })));
    }
  }
  for (const x of sol.extras) {
    const here = !house || vis.only === 'house' || x.storey === (vis.only === 'plant' ? frameOf(house).plant : vis.only);
    if (!here || ((x.trade === 'stair' || x.trade === 'opening') && !vis.structure)) continue;
    // In a film switches and sockets are white, and cables lie in the wall.
    const wired = !!film && ['power', 'auto', 'safe', 'data'].includes(x.trade);
    if (wired && x.line) continue;
    const colour = wired ? 0xf0f1ef : intOf(vis.byMaterial && x.material ? materialType(lib, x.material).colour : colourOf(lib, x));
    const put = (m: THREE.Mesh) => { m.userData.id = x.id; g.add(m); for (const e of linesOf(m.geometry, vis.shade, drawn ? ink : 0x24333a)) { e.position.copy(m.position); e.quaternion.copy(m.quaternion); g.add(e); } };
    const leaves = film && x.trade === 'opening' && film.has(x.id) ? 3 : Infinity;
    x.shapes.forEach((q, i) => {
      const m = mesh(q, bodyMaterial(colour, vis));
      put(m);
      if (i < leaves || q.type !== 'box') return;
      if (x.tag === 'slide' || x.tag === 'pocket' || x.tag === 'terrace') { m.visible = false; return; }
      // An open leaf stands at a right angle to the wall, on the side of its hinge.
      const [l, w] = [q.max[0] - q.min[0], q.max[1] - q.min[1]];
      const o = house?.storeys[x.storey]?.openings.find((k) => k.id === x.id);
      const side = house && o ? opensTo(house, o) : 1;
      if (l > w) { m.rotation.y = Math.PI / 2; m.position.x = q.min[0] + 0.02; m.position.z += (side * l) / 2; } else { m.rotation.y = Math.PI / 2; m.position.z = q.min[1] + 0.02; m.position.x += (side * w) / 2; }
    });
    if (x.glass && !x.glass.shown) for (const q of x.glass.shapes) put(mesh(q, mat(shade('glass'), { wireframe: false, transparent: true, opacity: 0.4, depthWrite: false })));
    if (x.line && x.line.pts.length > 1) { const m = new THREE.Mesh(new THREE.TubeGeometry(pipeCurve(x.line.pts, x.line.r * 2), Math.max(2, (x.line.pts.length - 1) * 6), x.line.r, 8), bodyMaterial(colour, vis)); m.userData.id = x.id; g.add(m); }
  }
  // Imported drawings on the floor of their storey.
  if (house) for (const u of sol.design.underlays ?? []) {
    const n = house.storeys.findIndex((x) => x.id === u.storey);
    const d = drawings?.find((x) => x.id === u.drawing);
    const f = frameOf(house);
    if (!d || !u.in3d || u.off || n < 0 || !(vis.only === 'house' || n === (vis.only === 'plant' ? f.plant : vis.only))) continue;
    const m = matrixOf(u);
    const pts: THREE.Vector3[] = [];
    for (const l of shownLayers(d, u)) for (const q of l.lines) for (let i = 2; i < q.length; i += 2) for (const k of [i - 2, i]) { const p = toPlan(m, q[k]!, q[k + 1]!); pts.push(V([p[0] - f.ox, p[1] - f.oy, f.levels[n]! + 0.01])); }
    g.add(new THREE.LineSegments(new THREE.BufferGeometry().setFromPoints(pts), new THREE.LineBasicMaterial({ color: 0x5f7680, transparent: true, opacity: u.opacity })));
  }
  const { room } = sol.design;
  // Measuring grid, slightly in front of each surface. Whole metres are drawn darker.
  const lattice = (on: boolean, u: number, v: number, at: (a: number, b: number) => Vec3) => {
    if (!on) return;
    const [thin, thick]: [THREE.Vector3[], THREE.Vector3[]] = [[], []];
    const run = (size: number, line: (x: number) => [Vec3, Vec3]) => { for (let i = 0; i * vis.gridStep <= size + 1e-6; i++) { const x = i * vis.gridStep; (Math.abs(x - Math.round(x)) < 1e-6 ? thick : thin).push(...line(x).map(V)); } };
    run(u, (x) => [at(x, 0), at(x, v)]);
    run(v, (x) => [at(0, x), at(u, x)]);
    for (const [pts, colour] of [[thin, 0xa9b8be], [thick, 0x5f7680]] as const) g.add(new THREE.LineSegments(new THREE.BufferGeometry().setFromPoints(pts), new THREE.LineBasicMaterial({ color: colour })));
  };
  lattice(vis.grid, room.length, room.width, (a, b) => [a, b, 0.002]);
  lattice(vis.gridBack, room.length, room.height, (a, b) => [a, 0.002, b]);
  lattice(vis.gridLeft, room.width, room.height, (a, b) => [0.002, a, b]);
  if (vis.envelopes) for (const b of boxes(sol.design, sol.geo).values()) hull(g, b, 0x3b6f9c, 0.08);
  if (vis.structure && !(film && house)) {
    const wall = mat(shade('masonry'), { wireframe: false, transparent: true, opacity: 0.28, depthWrite: false });
    const box = (min: Vec3, max: Vec3, id?: string, m: THREE.Material = wall, face?: string) => { const x = mesh({ type: 'box', min, max }, m); if (id) x.userData.id = id; else x.userData = { ghost: true, face }; g.add(x); };
    if (!house) {
    box([-0.2, -0.2, -0.15], [room.length + 0.2, room.width, 0], undefined, mat(shade('concrete'), { wireframe: false }), 'room:floor');
    box([-0.2, -0.2, 0], [room.length + 0.2, 0, room.height], undefined, wall, 'room:back');
    box([-0.2, 0, 0], [0, room.width, room.height], undefined, wall, 'room:left');
    // The ceiling is only outlined so that it does not cover the plant.
    const [a, b, c, d] = [[0, 0], [room.length, 0], [room.length, room.width], [0, room.width]].map(([x, y]) => V([x!, y!, room.height])) as [THREE.Vector3, THREE.Vector3, THREE.Vector3, THREE.Vector3];
    g.add(new THREE.LineSegments(new THREE.BufferGeometry().setFromPoints([a, b, b, c, c, d, d, a]), new THREE.LineBasicMaterial({ color: 0x8fa1a8 })));
    }
    // Doors and windows of a plain room; a building draws its own walls with their openings.
    if (!house) for (const o of gaps(sol.design)) { const side = o.hole.min[1] >= room.width || o.hole.min[0] >= room.length; box(o.hole.min, o.hole.max, o.id, mat(shade(o.kind === 'door' ? 'frame' : 'glass'), { transparent: true, opacity: side ? 0.3 : 0.6 })); }
    for (const b of beams(sol.design)) if (b.shape.type === 'box') box(b.shape.min, b.shape.max, b.comp, mat(shade('frame'), { transparent: true, opacity: 0.75 }));
  }
  if (!film) for (const c of sol.clashes) {
    const s = new THREE.Mesh(new THREE.SphereGeometry(0.07, 20, 14), new THREE.MeshBasicMaterial({ color: c.kind === 'hard' ? 0xff2d2d : c.kind === 'space' ? 0xc24bd6 : 0xffa200, transparent: true, opacity: 0.8, depthTest: false }));
    s.position.copy(V(c.at)); s.renderOrder = 10; s.userData.id = c.a;
    g.add(s);
  }
  return mergeParts(g);
}

export function View3D({ preset, fit, focus, focusAt }: { preset: Camera; fit: number; focus: number; focusAt?: { current: readonly number[] | null } }) {
  const { project, sol, select, selected, picked, pick, movable, tool, setTool, snap, ghosts, lang, t, vis, placing, place, change, dim, setVis, menuAt, zoomStep } = useApp();
  const ink = useInk();
  const host = useRef<HTMLDivElement>(null);
  const tags = useRef<HTMLDivElement>(null);
  /** First object of object to object, and a distance that is not kept. */
  const [first, setFirst] = useState<string | null>(null);
  const [temp, setTemp] = useState<Omit<Dimension, 'id'> | null>(null);
  const api = useRef<{ scene: THREE.Scene; render: () => void; view: (p: Camera) => void; zoom: (k: number, at?: { x: number; y: number }) => void; focus: (ids: string[], at?: readonly number[] | null) => void; steer: () => void; controls: () => OrbitControls<THREE.PerspectiveCamera | THREE.OrthographicCamera>; group: THREE.Group | null; clip: THREE.Plane; ghost: () => void; tag: (key: string, list: { at: Vec3; text: string; kind: string }[]) => void } | null>(null);
  const [points, setPoints] = useState<THREE.Vector3[]>([]);
  const [cut, setCut] = useState(0.9);
  const [failed, setFailed] = useState(false);
  const [rubber, setRubber] = useState<{ x: number; y: number; w: number; h: number; touch: boolean } | null>(null);
  /** Way of the running drag, or the first point of point to point. */
  const [way, setWay] = useState<Vec3 | null>(null);
  const [from, setFrom] = useState<Vec3 | null>(null);
  const spot = placing?.mode === 'room' ? placing : null;
  const state = { sol, select, preset, measure: vis.measure, picked, pick, movable, tool, setTool, snap, from, spot, change, place, dim, first, points, orbit: vis.orbit, only: vis.only, menuAt };
  const live = useRef(state);
  live.current = state;

  useEffect(() => {
    const el = host.current!;
    let renderer: THREE.WebGLRenderer;
    try { renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true, preserveDrawingBuffer: true }); } catch { setFailed(true); return; }
    renderer.setPixelRatio(Math.min(2, devicePixelRatio));
    el.appendChild(renderer.domElement);
    const scene = new THREE.Scene();
    scene.add(new THREE.HemisphereLight(0xffffff, 0x9fb0b6, 2.2));
    const sun = new THREE.DirectionalLight(0xffffff, 2); sun.position.set(4, 8, 7); scene.add(sun);
    const persp = new THREE.PerspectiveCamera(42, 1, 0.05, 200);
    const ortho = new THREE.OrthographicCamera(-1, 1, 1, -1, -100, 200);
    let camera: THREE.PerspectiveCamera | THREE.OrthographicCamera = persp;
    let controls = new OrbitControls<THREE.PerspectiveCamera | THREE.OrthographicCamera>(camera, renderer.domElement);
    let half = 3;
    let across = 3;
    const clip = new THREE.Plane(new THREE.Vector3(0, 0, -1), 100);
    let queued = 0;
    const render = () => { queued ||= requestAnimationFrame(() => { queued = 0; renderer.render(scene, camera); placeTags(); }); };
    // Texts of dimensions and of the measuring grid lie as HTML on the picture.
    const texts = new Map<string, { at: THREE.Vector3; el: HTMLElement }[]>();
    const placeTags = () => { for (const x of [...texts.values()].flat()) { const q = x.at.clone().project(camera); x.el.hidden = q.z > 1 || Math.abs(q.x) > 1 || Math.abs(q.y) > 1; x.el.style.transform = `translate(${((q.x + 1) * el.clientWidth) / 2}px, ${((1 - q.y) * el.clientHeight) / 2}px) translate(-50%, -50%)`; } };
    const tag = (key: string, list: { at: Vec3; text: string; kind: string }[]) => {
      texts.get(key)?.forEach((x) => x.el.remove());
      texts.set(key, list.map((x) => { const s = document.createElement('span'); s.textContent = x.text; s.className = x.kind; tags.current!.append(s); return { at: V(x.at), el: s }; }));
    };
    const resize = () => {
      const [w, h] = [Math.max(1, el.clientWidth), Math.max(1, el.clientHeight)];
      renderer.setSize(w, h);
      persp.aspect = w / h; persp.updateProjectionMatrix();
      const k = Math.max(half, across * h / w);
      ortho.left = -k * w / h; ortho.right = k * w / h; ortho.top = k; ortho.bottom = -k; ortho.updateProjectionMatrix();
      render();
    };
    /** Plan and section are fixed to their direction, unless orbit is on. */
    const steer = () => {
      const { preset: p, orbit } = live.current;
      controls.enableRotate = orbit || (p !== 'plan' && p !== 'section');
      controls.mouseButtons.LEFT = controls.enableRotate ? THREE.MOUSE.ROTATE : THREE.MOUSE.PAN;
    };
    const view = (p: Camera) => {
      const { geo: { top, ...geo }, design: { room, free } } = live.current.sol;
      const shown = shownBox(live.current.sol, live.current.only);
      if (shown) {
        const mid = V(shown.min).add(V(shown.max)).multiplyScalar(0.5);
        const size = V(shown.max).sub(V(shown.min));
        const target = mid;
        camera = p === 'persp' ? persp : ortho;
        const flat = Math.hypot(size.x, size.z);
        across = (p === 'left' || p === 'right' ? size.z : p === 'iso' ? flat : size.x) / 2 * 1.05;
        half = (p === 'plan' || p === 'bottom' ? size.z : p === 'iso' ? size.y * 0.82 + flat * 0.577 : size.y) / 2 * 1.08;
        const d = size.length() * 1.4;
        const off = { persp: [0.35 * d, 0.45 * d, 0.85 * d], iso: [20, 16.33, 20], plan: [0, 40, 0.0001], bottom: [0, -40, 0.0001], front: [0, 0, 40], back: [0, 0, -40], left: [-40, 0, 0], right: [40, 0, 0], section: [0, 0, 40] }[p];
        camera.position.copy(target).add(new THREE.Vector3(...(off as Vec3)));
        controls.dispose();
        controls = new OrbitControls<THREE.PerspectiveCamera | THREE.OrthographicCamera>(camera, renderer.domElement);
        controls.target.copy(target);
        steer();
        ortho.zoom = 1;
        controls.addEventListener('change', render);
        controls.update();
        const { only } = live.current;
        // Pipes and equipment of the other storeys are cut away exactly at this storey.
        const { min, max } = shown;
        const cutters = only === 'house' ? [] : [new THREE.Plane(new THREE.Vector3(0, 1, 0), 0.01 - min[2] + (only === 'plant' ? 0.3 : 0)), new THREE.Plane(new THREE.Vector3(0, -1, 0), max[2] + 0.02)];
        if (only === 'plant') cutters.push(new THREE.Plane(new THREE.Vector3(1, 0, 0), 0.4 - min[0]), new THREE.Plane(new THREE.Vector3(-1, 0, 0), max[0] + 0.4), new THREE.Plane(new THREE.Vector3(0, 0, 1), 0.4 - min[1]), new THREE.Plane(new THREE.Vector3(0, 0, -1), max[1] + 0.08));
        renderer.clippingPlanes = [...cutters, ...(p === 'section' ? [clip] : [])];
        resize();
        return;
      }
      // The plan and rooms with free products are shown whole, otherwise only the plant.
      const whole = p === 'plan' || p === 'bottom' || (!!free?.length && p !== 'persp' && p !== 'iso');
      const extent = whole ? { x: room.length, y: room.width } : geo.extent;
      const target = new THREE.Vector3(extent.x / 2, p === 'plan' || p === 'bottom' ? 0 : top / 2, extent.y / 2);
      const { width } = live.current.sol.design.room;
      across = p === 'left' || p === 'right' ? width / 2 + 0.3 : extent.x / 2 + 0.4;
      camera = p === 'persp' ? persp : ortho;
      half = p === 'plan' || p === 'bottom' ? width / 2 + 0.3 : p === 'iso' ? 2.6 : top / 2 + 0.35;
      const d = extent.x * 0.95 + 1.2;
      const off = { persp: [0.25 * d, 0.42 * d, 0.95 * d], iso: [10, 8.165, 10], plan: [0, 20, 0.0001], bottom: [0, -20, 0.0001], front: [0, 0, 20], back: [0, 0, -20], left: [-20, 0, 0], right: [20, 0, 0], section: [0, 0, 20] }[p];
      camera.position.copy(target).add(new THREE.Vector3(...(off as Vec3)));
      controls.dispose();
      controls = new OrbitControls<THREE.PerspectiveCamera | THREE.OrthographicCamera>(camera, renderer.domElement);
      controls.target.copy(target);
      steer();
      ortho.zoom = 1;
      controls.addEventListener('change', render);
      controls.update();
      renderer.clippingPlanes = p === 'section' ? [clip] : [];
      resize();
    };
    const focusOn = (ids: string[], at?: readonly number[] | null) => {
      const box = api.current?.group ? boundsOf(api.current.group, new Set(ids)) : new THREE.Box3();
      if (box.isEmpty()) return;
      const ball = box.getBoundingSphere(new THREE.Sphere());
      if (at && ball.radius > 1.5) ball.set(V(at as Vec3), 1.5);
      const dir = camera.position.clone().sub(controls.target).normalize();
      const r = Math.max(0.12, ball.radius * 1.4);
      controls.target.copy(ball.center);
      if (camera instanceof THREE.PerspectiveCamera) camera.position.copy(ball.center).addScaledVector(dir, r / Math.sin(THREE.MathUtils.degToRad(21)) / Math.min(1, persp.aspect));
      else { camera.position.copy(ball.center).addScaledVector(dir, 20); camera.zoom = Math.min(ortho.top, ortho.right) / r; camera.updateProjectionMatrix(); }
      controls.update();
      render();
    };
    /** Moves the camera nearer or further away; what lies in the middle or at `at` stays there. */
    const zoom = (k: number, at?: { x: number; y: number }) => {
      const r = renderer.domElement.getBoundingClientRect();
      const q = at ? new THREE.Vector2(((at.x - r.left) / r.width) * 2 - 1, 1 - ((at.y - r.top) / r.height) * 2) : new THREE.Vector2();
      const { target } = controls;
      const dir = camera.position.clone().sub(target).normalize();
      const plane = new THREE.Plane().setFromNormalAndCoplanarPoint(dir, target);
      const point = () => { camera.updateMatrixWorld(); const c = new THREE.Raycaster(); c.setFromCamera(q, camera); return c.ray.intersectPlane(plane, new THREE.Vector3()) ?? target.clone(); };
      const before = point();
      const away = Math.max(0.15, Math.min(150, camera.position.distanceTo(target) * k));
      if (camera instanceof THREE.PerspectiveCamera) camera.position.copy(target).addScaledVector(dir, away);
      else { camera.zoom = Math.max(0.1, Math.min(200, camera.zoom / k)); camera.updateProjectionMatrix(); }
      const by = before.sub(point());
      camera.position.add(by);
      target.add(by);
      controls.update();
      render();
    };
    api.current = { scene, render, view, zoom, focus: focusOn, steer, controls: () => controls, group: null, clip, ghost: () => {}, tag };
    const ro = new ResizeObserver(resize); ro.observe(el);
    let down = [0, 0];
    let right: [number, number] | null = null;
    const ray = new THREE.Raycaster();
    const canvas = renderer.domElement;
    /** Sets the ray through the pointer. */
    const aim = (e: MouseEvent) => {
      const r = canvas.getBoundingClientRect();
      ray.setFromCamera(new THREE.Vector2(((e.clientX - r.left) / r.width) * 2 - 1, 1 - ((e.clientY - r.top) / r.height) * 2), camera);
      return r;
    };
    const hitsAt = (e: MouseEvent) => { aim(e); return ray.intersectObjects(api.current!.group?.children ?? []).filter((h) => h.object instanceof THREE.Mesh); };
    const idAt = (e: MouseEvent) => { const h = hitsAt(e).find((x) => !x.object.userData.ghost && idOf(x)); return h && idOf(h); };
    const screen = (v: THREE.Vector3) => { const q = v.clone().project(camera); return [((q.x + 1) * canvas.clientWidth) / 2, ((1 - q.y) * canvas.clientHeight) / 2] as const; };
    /** Size of n pixels at a place, m. */
    const pixels = (n: number, v: THREE.Vector3) => n / canvas.clientHeight * (camera instanceof THREE.PerspectiveCamera ? 2 * camera.position.distanceTo(v) * Math.tan(THREE.MathUtils.degToRad(camera.fov / 2)) : (camera.top - camera.bottom) / camera.zoom);
    /** Point of a surface under the pointer. Corners, edge centres and face centres of the hit triangle within 10 pixels are taken instead. */
    const pointAt = (e: MouseEvent): { at: THREE.Vector3; held: boolean } | null => {
      const hits = hitsAt(e);
      const h = hits.find((x) => !x.object.userData.ghost || idOf(x)) ?? hits[0];
      if (!h) return null;
      const pos = (h.object as THREE.Mesh).geometry.getAttribute('position');
      const [a, b, c] = [h.face!.a, h.face!.b, h.face!.c].map((i) => new THREE.Vector3().fromBufferAttribute(pos, i).applyMatrix4(h.object.matrixWorld)) as [THREE.Vector3, THREE.Vector3, THREE.Vector3];
      const [x, y] = screen(h.point);
      const near = [a, b, c, a.clone().lerp(b, 0.5), b.clone().lerp(c, 0.5), c.clone().lerp(a, 0.5)].map((v) => ({ v, d: Math.hypot(screen(v)[0] - x, screen(v)[1] - y) })).sort((p, q) => p.d - q.d)[0]!;
      return near.d < 10 ? { at: near.v, held: true } : { at: h.point.clone(), held: false };
    };
    const E = (v: THREE.Vector3): Vec3 => [v.x, v.z, v.y];
    const snapping = (): SnapOptions => { const o = live.current.snap; return { objects: o.objects, walls: o.walls, grid: o.grid ? o.step : 0 }; };
    const othersThan = (ids: string[]): Box[] => { const { sol: s } = live.current; return [...axisBoxes(s.design, s.geo)].filter(([id]) => !ids.includes(id)).map(([, b]) => b); };

    // ---- Overlay: ghosts of moved products, snap lines and the snapped point ----
    const overlay = new THREE.Group();
    overlay.renderOrder = 30;
    scene.add(overlay);
    const wipe = () => { for (const o of [...overlay.children]) { overlay.remove(o); (o as THREE.Mesh).geometry.dispose(); ((o as THREE.Mesh).material as THREE.Material).dispose(); } };
    const drawBoxes = (list: Box[]) => { for (const b of list) { const m = mesh({ type: 'box', ...b }, new THREE.MeshBasicMaterial({ color: 0x1fae96, transparent: true, opacity: 0.5, depthTest: false })); m.renderOrder = 30; overlay.add(m); } };
    const drawLines = (list: [Vec3, Vec3][]) => { if (!list.length) return; const l = new THREE.LineSegments(new THREE.BufferGeometry().setFromPoints(list.flat().map(V)), new THREE.LineBasicMaterial({ color: 0xd4380d, depthTest: false })); l.renderOrder = 31; overlay.add(l); };
    const drawPoint = (v: THREE.Vector3, held: boolean) => { const p = new THREE.Points(new THREE.BufferGeometry().setFromPoints([v]), new THREE.PointsMaterial({ color: held ? 0xd4380d : 0x7d929b, size: held ? 11 : 7, sizeAttenuation: false, depthTest: false })); p.renderOrder = 31; overlay.add(p); };

    // ---- Dragging the selection and the selection window. Both start before the camera control sees the pointer. ----
    let drag: { ids: string[]; /** Not selected before the drag. */ fresh: boolean; box: Box; items: Box[]; others: Box[]; plane: THREE.Plane; axes: Axis[]; start: THREE.Vector3; reach: number; by: Vec3 | null } | null = null;
    let frame: { x: number; y: number; add: boolean } | null = null;
    let handled = false;
    const press = (e: PointerEvent) => {
      if (e.target === canvas && e.button === 2) right = [e.clientX, e.clientY];
      if (e.target !== canvas || e.button !== 0) return;
      down = [e.clientX, e.clientY];
      handled = false;
      const s = live.current;
      if (s.tool === 'window') {
        const r = canvas.getBoundingClientRect();
        frame = { x: e.clientX - r.left, y: e.clientY - r.top, add: e.ctrlKey || e.metaKey };
      } else if (s.snap.drag && !s.orbit && !s.tool && !s.spot && !s.measure && !e.ctrlKey && !e.metaKey) {
        const hit = hitsAt(e).find((h) => !h.object.userData.ghost && idOf(h));
        const id = hit && idOf(hit);
        const { design, geo } = s.sol;
        if (!hit || !id || !isMovable(design, geo, id)) return;
        // Something that is not selected yet is taken alone, or with its group.
        const ids = s.movable.includes(id) ? s.movable : withBundles(design, clickSelects(design, id, [])).filter((x) => isMovable(design, geo, x));
        const items = (design.free ?? []).filter((x) => ids.includes(x.id));
        const all = axisBoxes(design, geo);
        // Seen from the side products move in the picture plane. In space they move level, or along the wall they hang on.
        const { room } = s.sol.design;
        const wall = items.length === ids.length && (s.preset === 'persp' || s.preset === 'iso') ? items.map((x) => (supportOf(room, x) !== 'wall' ? null : x.turns % 2 ? 0 : 1)).reduce((a, b) => (a === b ? a : null)) : null;
        const still: Axis = s.preset === 'left' || s.preset === 'right' ? 0 : s.preset === 'front' || s.preset === 'back' || s.preset === 'section' ? 1 : wall ?? 2;
        // With Shift in space: straight up and down, in the upright plane that faces the viewer most.
        const eye = camera.getWorldDirection(new THREE.Vector3());
        const up = e.shiftKey && (s.preset === 'persp' || s.preset === 'iso');
        const face: Axis = up ? (Math.abs(eye.x) > Math.abs(eye.z) ? 0 : 1) : still;
        const plane = new THREE.Plane().setFromNormalAndCoplanarPoint(V([0, 1, 2].map((k) => (k === face ? 1 : 0)) as Vec3), hit.point);
        const list = ids.map((x) => all.get(x)!);
        drag = { ids, fresh: ids !== s.movable, box: union(list), items: list, others: othersThan(ids), plane, axes: up ? [2] : ([0, 1, 2] as Axis[]).filter((k) => k !== still), start: hit.point.clone(), reach: pixels(9, hit.point), by: null };
      } else return;
      e.stopPropagation();
      canvas.setPointerCapture(e.pointerId);
    };
    const pull = (e: PointerEvent) => {
      if (frame) {
        const r = canvas.getBoundingClientRect();
        const [x, y] = [e.clientX - r.left, e.clientY - r.top];
        setRubber({ x: Math.min(x, frame.x), y: Math.min(y, frame.y), w: Math.abs(x - frame.x), h: Math.abs(y - frame.y), touch: x < frame.x });
        return;
      }
      if (!drag || (!drag.by && Math.hypot(e.clientX - down[0]!, e.clientY - down[1]!) <= 4)) return;
      aim(e);
      const p = ray.ray.intersectPlane(drag.plane, new THREE.Vector3());
      if (!p) return;
      const raw = E(p.sub(drag.start));
      const { room } = live.current.sol.design;
      const add = (b: Box, v: Vec3): Box => ({ min: b.min.map((x, k) => x + v[k]!) as Vec3, max: b.max.map((x, k) => x + v[k]!) as Vec3 });
      const by = raw.map((v, k) => (drag!.axes.includes(k as Axis) ? v : 0)) as Vec3;
      const { by: fix, guides } = snapBox(add(drag.box, by), drag.axes, drag.others, room, snapping(), drag.reach);
      const held = by.map((v, k) => v + fix[k]!) as Vec3;
      const back = intoRoom(add(drag.box, held), room);
      drag.by = held.map((v, k) => (drag!.axes.includes(k as Axis) ? Math.round((v + back[k]!) * 1000) / 1000 : 0)) as Vec3;
      wipe();
      drawBoxes(drag.items.map((b) => add(b, drag!.by!)));
      drawLines(guides);
      setWay(drag.by);
      render();
    };
    const stop = () => { drag = null; frame = null; setRubber(null); setWay(null); wipe(); render(); };
    const release = (e: PointerEvent) => {
      const s = live.current;
      if (frame) {
        const r = canvas.getBoundingClientRect();
        const [x, y] = [e.clientX - r.left, e.clientY - r.top];
        const [l, rt, o, u] = [Math.min(x, frame.x), Math.max(x, frame.x), Math.min(y, frame.y), Math.max(y, frame.y)];
        const touch = x < frame.x;
        const inside = [...boxes(s.sol.design, s.sol.geo)].filter(([, b]) => {
          const c = [0, 1, 2, 3, 4, 5, 6, 7].map((i) => screen(V([i & 1 ? b.max[0] : b.min[0], i & 2 ? b.max[1] : b.min[1], i & 4 ? b.max[2] : b.min[2]])));
          const [x0, x1, y0, y1] = [Math.min(...c.map((q) => q[0])), Math.max(...c.map((q) => q[0])), Math.min(...c.map((q) => q[1])), Math.max(...c.map((q) => q[1]))];
          return touch ? x1 >= l && x0 <= rt && y1 >= o && y0 <= u : x0 >= l && x1 <= rt && y0 >= o && y1 <= u;
        }).map(([id]) => id);
        if (rt - l > 4 || u - o > 4) {
          handled = true;
          s.pick([...new Set([...(frame.add ? s.picked : []), ...inside.flatMap((id) => clickSelects(s.sol.design, id, []))])]);
          s.setTool(null);
        }
        stop();
      } else if (drag) {
        const { by, ids } = drag;
        if (by) { handled = true; if (drag.fresh) s.pick(ids); if (by.some(Boolean)) s.change(arranged(s.sol.design, s.sol.geo, ids, (d) => moveBy(d, ids, by))); }
        stop();
      }
    };
    const cancel = (e: KeyboardEvent) => { if (e.key === 'Escape' && (drag || frame)) { handled = true; e.preventDefault(); stop(); } };
    el.addEventListener('pointerdown', press, true);
    canvas.addEventListener('pointermove', pull);
    canvas.addEventListener('pointerup', release);
    canvas.addEventListener('pointercancel', stop);
    // A drag with the right button moves the picture, so the menu waits until the button is up again.
    const ask = (e: MouseEvent) => {
      const s = live.current;
      if (s.spot) s.place(null); else if (s.tool) s.setTool(null); else s.menuAt(e.clientX, e.clientY, idAt(e) ?? null, e.ctrlKey && e.button === 2);
    };
    const lift = (e: PointerEvent) => { if (e.button !== 2 || !right) return; const still = Math.hypot(e.clientX - right[0], e.clientY - right[1]) < 5; right = null; if (still) ask(e); };
    canvas.addEventListener('pointerup', lift);
    canvas.addEventListener('contextmenu', (e) => { e.preventDefault(); if (e.button !== 2 && !right) ask(e); });
    addEventListener('keydown', cancel, true);
    /** Place under the pointer: on the wall it points at, or on the level where the product will stand. Null outside the room. */
    const spotAt = (e: MouseEvent, p: Extract<Placing, { mode: 'room' }>): Pick<FreeProduct, 'x' | 'y' | 'z' | 'turns' | 'angle'> | null => {
      aim(e);
      if (p.mount === 'wall') {
        // The surface behind the pointer is where the ray leaves the room.
        const { room } = live.current.sol.design;
        const { origin: o, direction: d } = ray.ray;
        const inside = new THREE.Box3(new THREE.Vector3(), new THREE.Vector3(room.length, room.height, room.width));
        if (!ray.ray.intersectsBox(inside)) return null;
        const far = Math.min(...([[o.x, d.x, room.length], [o.y, d.y, room.height], [o.z, d.z, room.width]] as const).map(([a, b, size]) => (b ? Math.max(-a / b, (size - a) / b) : Infinity)));
        const h = ray.ray.at(far, new THREE.Vector3());
        const level = h.y < 0.001 || h.y > room.height - 0.001;
        return onWall(room, { ...p, x: h.x, y: h.z, z: level ? p.z : h.y - (p.box.max[2] - p.box.min[2]) / 2000 });
      }
      const h = ray.ray.intersectPlane(new THREE.Plane(new THREE.Vector3(0, 1, 0), -p.z), new THREE.Vector3());
      const { length, width } = live.current.sol.design.room;
      if (!h || h.x < -0.5 || h.z < -0.5 || h.x > length + 0.5 || h.z > width + 0.5) return null;
      const { max } = freeBox({ ...p, x: 0, y: 0 });
      const inside = (v: number, half: number, size: number) => Math.round(Math.max(half, Math.min(size - half, v)) * 1000) / 1000;
      return { x: inside(h.x, max[0], length), y: inside(h.z, max[1], width), z: p.z, turns: p.turns, angle: p.angle };
    };
    /** The same, held by the snap settings. */
    const snappedSpot = (e: MouseEvent, p: Extract<Placing, { mode: 'room' }>) => {
      const at = spotAt(e, p);
      if (!at) return null;
      const { room } = live.current.sol.design;
      const b = freeBox({ ...p, ...at });
      const axes: Axis[] = p.mount === 'wall' ? [at.turns % 2 ? 1 : 0, 2] : [0, 1];
      const { by, guides } = snapBox(b, axes, othersThan(p.move ? [p.move] : []), room, snapping(), pixels(9, V(b.min)));
      const back = intoRoom({ min: b.min.map((v, k) => v + by[k]!) as Vec3, max: b.max.map((v, k) => v + by[k]!) as Vec3 }, room);
      const r = (v: number, k: Axis) => Math.round((v + (axes.includes(k) ? by[k] + back[k] : 0)) * 1000) / 1000;
      return { at: { x: r(at.x, 0), y: r(at.y, 1), z: r(at.z, 2), turns: at.turns, angle: at.angle }, guides };
    };
    /** Mirror plane through a drawn line. Products turn only in steps of 90°, so the plane is x = or y = constant. */
    const planeOf = (a: Vec3, b: Vec3): { k: 0 | 1; at: number } => {
      const { preset: p } = live.current;
      const [dx, dy] = [Math.abs(b[0] - a[0]), Math.abs(b[1] - a[1])];
      const look = camera.getWorldDirection(new THREE.Vector3());
      const k = p === 'front' || p === 'back' || p === 'section' ? 0 : p === 'left' || p === 'right' ? 1 : Math.max(dx, dy) < 0.02 ? (Math.abs(look.z) >= Math.abs(look.x) ? 0 : 1) : dy >= dx ? 0 : 1;
      return { k, at: Math.round(a[k] * 1000) / 1000 };
    };
    /** Second point of the mirror line. Beside the room it lies in the plane of the picture. */
    const lineEnd = (e: MouseEvent, start: Vec3): { at: THREE.Vector3; held: boolean } | null => {
      const q = pointAt(e);
      if (q) return q;
      const at = ray.ray.intersectPlane(new THREE.Plane().setFromNormalAndCoplanarPoint(camera.getWorldDirection(new THREE.Vector3()), V(start)), new THREE.Vector3());
      return at && { at, held: false };
    };
    /** Object, wall or floor under the pointer that a distance can start from. */
    const thingAt = (e: MouseEvent): { id: string; box: Box } | null => {
      const { sol: s } = live.current;
      const all = withRoom(s.design, boxes(s.design, s.geo));
      for (const h of hitsAt(e)) { const id = idOf(h) ?? (h.object.userData.face as string | undefined); const box = id && all.get(id); if (box) return { id: id!, box }; }
      return null;
    };
    let last: PointerEvent | null = null;
    const hover = (e: PointerEvent | null) => {
      last = e;
      if (drag || frame) return;
      const { spot: p, tool: now, measure, from: start, movable: ids, sol: s } = live.current;
      if (overlay.children.length) { wipe(); render(); }
      if (!e) return;
      if (now === 'objects') {
        const x = thingAt(e);
        const { first: f } = live.current;
        const all = withRoom(s.design, boxes(s.design, s.geo));
        const a = f && all.get(f);
        if (a) drawBoxes([a]);
        if (x && x.id !== f) {
          if (!x.id.startsWith('room:')) drawBoxes([x.box]);
          if (a) drawLines(between(a, x.box, f!.startsWith('room:') || x.id.startsWith('room:') ? 'clear' : live.current.dim.mode).lines.map((l) => [l.from, l.to]));
        }
        render();
        return;
      }
      if (now === 'points' || now === 'mirror' || measure) {
        const q = start && now === 'mirror' ? lineEnd(e, start) : pointAt(e);
        if (!q) return;
        if (start && now === 'points') {
          const by = E(q.at).map((v, k) => v - start[k]!) as Vec3;
          const all = axisBoxes(s.design, s.geo);
          drawBoxes(ids.map((x) => all.get(x)!).map((b) => ({ min: b.min.map((v, k) => v + by[k]!) as Vec3, max: b.max.map((v, k) => v + by[k]!) as Vec3 })));
          drawLines([[start, E(q.at)]]);
        }
        if (start && now === 'mirror') {
          const { k, at } = planeOf(start, E(q.at));
          const { room } = s.design;
          drawBoxes((s.design.free ?? []).filter((x) => ids.includes(x.id)).map((x) => freeBox({ ...x, ...mirrored(k, at)(x) })));
          const p = (v: number, z: number): Vec3 => (k ? [v, at, z] : [at, v, z]);
          const size = k ? room.length : room.width;
          drawLines([[p(0, 0.01), p(size, 0.01)], [p(0, 0.01), p(0, room.height)]]);
        }
        drawPoint(q.at, q.held);
        render();
        return;
      }
      const at = p && snappedSpot(e, p);
      if (!p || !at) return;
      drawBoxes([freeBox({ ...p, ...at.at })]);
      drawLines(at.guides);
      render();
    };
    api.current.ghost = () => hover(last);
    renderer.domElement.addEventListener('pointermove', hover);
    renderer.domElement.addEventListener('pointerleave', () => hover(null));
    renderer.domElement.addEventListener('click', (e) => {
      if (handled || Math.hypot(e.clientX - down[0]!, e.clientY - down[1]!) > 4) { handled = false; return; }
      const p = live.current.spot;
      if (p) {
        const at = snappedSpot(e, p)?.at;
        if (!at) return;
        const { mode: _, mount: _m, move, ...item } = p;
        live.current.change(move ? editFree(live.current.sol.design, move, at) : addFree(live.current.sol.design, { ...item, ...at }));
        if (move) live.current.place(null);
        return;
      }
      const now = live.current;
      if (now.tool === 'points') {
        const q = pointAt(e);
        if (!q) return;
        if (!now.from) { setFrom(E(q.at)); return; }
        now.change(arranged(now.sol.design, now.sol.geo, now.movable, (d) => moveBy(d, now.movable, E(q.at).map((v, k) => v - now.from![k]!) as Vec3)));
        now.setTool(null);
        return;
      }
      if (now.tool === 'mirror') {
        const q = now.from ? lineEnd(e, now.from) : pointAt(e);
        if (!q) return;
        if (!now.from) { setFrom(E(q.at)); return; }
        const { k, at } = planeOf(now.from, E(q.at));
        const loose = now.movable.filter((id) => now.sol.design.free?.some((x) => x.id === id));
        if (e.ctrlKey || e.metaKey) now.change(mirror(now.sol.design, loose, k, at));
        else { const { design, added } = copies(now.sol.design, loose, [mirrored(k, at)]); now.change(design); now.pick(added); }
        now.setTool(null);
        return;
      }
      if (now.tool === 'objects') {
        const x = thingAt(e);
        if (!x || x.id === now.first) return;
        if (!now.first) { setFirst(x.id); setTemp(null); return; }
        const d = { a: now.first, b: x.id, mode: now.dim.mode };
        if (now.dim.keep) now.change(addDimension(now.sol.design, d)); else setTemp(d);
        setFirst(null);
        return;
      }
      if (now.measure) {
        const q = pointAt(e);
        if (!q) return;
        const start = now.points.length === 1 ? now.points[0]! : null;
        setPoints(start ? [start, q.at] : [q.at]);
        if (start && now.dim.keep && start.distanceTo(q.at) > 1e-4) now.change(addDimension(now.sol.design, { points: [E(start), E(q.at)], mode: 'clear' }));
        return;
      }
      const id = idAt(e);
      const { design } = now.sol;
      if (e.ctrlKey || e.metaKey) { if (id && !now.sol.net.pipes.has(id)) now.pick(toggle(design, id, now.picked)); return; }
      if (id && (design.free?.some((x) => x.id === id) || groupsOf(design, id).length)) now.pick(clickSelects(design, id, now.picked));
      else now.select(id ?? null);
    });
    return () => { el.removeEventListener('pointerdown', press, true); removeEventListener('keydown', cancel, true); wipe(); ro.disconnect(); cancelAnimationFrame(queued); controls.dispose(); renderer.dispose(); renderer.domElement.remove(); api.current = null; };
  }, []);

  useEffect(() => {
    const a = api.current;
    if (!a) return;
    const free = (g: THREE.Object3D) => g.traverse((o) => { const m = o as THREE.Mesh; if (!o.userData.shared) m.geometry?.dispose(); (m.material as THREE.Material | undefined)?.dispose?.(); });
    if (a.group) { a.scene.remove(a.group); free(a.group); }
    a.group = buildScene(sol, vis, ink, project.drawings);
    a.scene.add(a.group);
    a.render();
  }, [sol, vis, ink, project.drawings]);

  useEffect(() => { api.current?.view(preset); }, [preset, fit, vis.only, !!sol.design.building]);
  useEffect(() => { api.current?.steer(); }, [vis.orbit]);
  // A new camera brings a new control, so the turning starts again with it.
  useEffect(() => (vis.spin && api.current ? turning(api.current.controls()) : undefined), [vis.spin, preset, fit, vis.only]);
  useEffect(() => { api.current?.ghost(); }, [placing, tool, from, movable]);
  useEffect(() => { setFrom(null); setFirst(null); setTemp(null); }, [tool]);
  // Dimensions of the project and the one that was just measured.
  useEffect(() => {
    const a = api.current;
    if (!a) return;
    const all = withRoom(sol.design, boxes(sol.design, sol.geo));
    const list = [...(dim.show ? sol.design.dimensions ?? [] : []), ...(temp ? [{ ...temp, id: '' }] : [])];
    const lines = list.flatMap((x) => { const m = dimensionOf(x, all); return m ? dimLines(m, dim) : []; });
    const pts: THREE.Vector3[] = [];
    for (const l of lines) {
      const [p, q] = [V(l.from), V(l.to)];
      const dir = q.clone().sub(p).normalize();
      const side = new THREE.Vector3().crossVectors(dir, Math.abs(dir.y) > 0.9 ? new THREE.Vector3(1, 0, 0) : new THREE.Vector3(0, 1, 0)).normalize().multiplyScalar(0.04);
      pts.push(p, q);
      for (const v of [p, q]) pts.push(v.clone().add(side), v.clone().sub(side));
    }
    const g = new THREE.LineSegments(new THREE.BufferGeometry().setFromPoints(pts), new THREE.LineBasicMaterial({ color: 0x1257b8, depthTest: false }));
    g.renderOrder = 28;
    a.scene.add(g);
    a.tag('dims', lines.map((l) => ({ at: l.from.map((v, k) => (v + l.to[k]!) / 2) as Vec3, text: dimText(lang, dim, l.value), kind: dim.large ? 'dim large' : 'dim' })));
    a.render();
    return () => { a.scene.remove(g); g.geometry.dispose(); g.material.dispose(); };
  }, [sol, dim, temp, lang]);
  useEffect(() => {
    const { room } = sol.design;
    const row = (on: boolean, size: number, at: (v: number) => Vec3) => (on ? Array.from({ length: Math.floor(size + 1e-6) + 1 }, (_, i) => ({ at: at(i), text: `${i}`, kind: 'gridno' })) : []);
    api.current?.tag('grid', [
      ...row(vis.grid || vis.gridBack, room.length, (v) => (vis.grid ? [v, room.width + 0.12, 0] : [v, 0, -0.1])), ...row(vis.grid || vis.gridLeft, room.width, (v) => [vis.grid ? room.length + 0.12 : 0, v, vis.grid ? 0 : -0.1]),
      ...row(vis.gridBack || vis.gridLeft, room.height, (v) => (vis.gridBack ? [room.length + 0.12, 0, v] : [0, room.width + 0.12, v])),
    ]);
    api.current?.render();
  }, [sol.design, vis.grid, vis.gridBack, vis.gridLeft]);
  // Clear spaces come and go without building the whole scene again.
  const allAreas = useMemo(() => (vis.spaces ? spaces(sol.design, sol.net, sol.geo) : []), [sol, vis.spaces]);
  const areas = useMemo(() => {
    const b = sol.design.building;
    const [f, i] = b && vis.only !== 'house' ? [frameOf(b), vis.only === 'plant' ? frameOf(b).plant : vis.only] : [null, 0];
    return vis.spaces ? shownSpaces(allAreas, { ...vis, owners: vis.spacesPicked ? picked : null, level: f && f.levels[i] !== undefined ? [f.levels[i]!, f.levels[i]! + b!.storeys[i]!.height] : null }) : [];
  }, [allAreas, sol, vis.spaces, vis.hideSpaces, vis.spacesPicked, vis.only, vis.spacesPicked && picked]);
  useEffect(() => {
    const a = api.current;
    if (!a || !areas.length) return;
    const g = new THREE.Group();
    for (const s of areas) { const device = DEVICE_SPACES.includes(s.kind); hull(g, s, SPACE_COLOUR[s.kind], device ? 0.3 : 0.16, device); }
    a.scene.add(g);
    a.render();
    return () => { a.scene.remove(g); g.traverse((o) => { if (o instanceof THREE.Mesh || o instanceof THREE.LineSegments) { o.geometry.dispose(); (o.material as THREE.Material).dispose(); } }); a.render(); };
  }, [areas]);
  useEffect(() => {
    const a = api.current;
    if (!a || !ghosts.length) return;
    const g = new THREE.Group();
    for (const b of ghosts) { const m = mesh({ type: 'box', ...b }, new THREE.MeshBasicMaterial({ color: 0x1fae96, transparent: true, opacity: 0.4, depthTest: false })); m.renderOrder = 29; g.add(m); }
    a.scene.add(g);
    a.render();
    return () => { a.scene.remove(g); g.traverse((o) => { const m = o as THREE.Mesh; m.geometry?.dispose(); (m.material as THREE.Material | undefined)?.dispose(); }); a.render(); };
  }, [ghosts]);
  const zoomed = useRef(zoomStep.n);
  useEffect(() => { if (zoomStep.n !== zoomed.current) api.current?.zoom(zoomStep.k, zoomStep.at); zoomed.current = zoomStep.n; }, [zoomStep]);
  const focused = useRef(focus);
  useEffect(() => { if (focus !== focused.current && live.current.picked.length) api.current?.focus(live.current.picked, focusAt?.current); focused.current = focus; }, [focus]);
  useEffect(() => { if (!vis.measure) setPoints([]); }, [vis.measure]);
  useEffect(() => {
    const a = api.current;
    if (!a || !points.length) return;
    const g = new THREE.Group();
    const m = new THREE.LineBasicMaterial({ color: 0xd4380d, depthTest: false });
    if (points[1]) g.add(new THREE.Line(new THREE.BufferGeometry().setFromPoints(points), m));
    g.add(new THREE.Points(new THREE.BufferGeometry().setFromPoints(points), new THREE.PointsMaterial({ color: 0xd4380d, size: 9, sizeAttenuation: false, depthTest: false })));
    g.traverse((o) => { o.renderOrder = 20; });
    a.scene.add(g);
    a.render();
    return () => { a.scene.remove(g); a.render(); };
  }, [points]);
  useEffect(() => { const a = api.current; if (a) { a.clip.constant = cut; a.render(); } }, [cut, preset]);

  useEffect(() => {
    const a = api.current;
    // With several parts selected, the reference for aligning has its own colour.
    const units = unitsOf(sol.design, picked);
    const ref = units.length > 1 ? units[0]!.ids : null;
    a?.group?.traverse((o) => {
      const m = (o as THREE.Mesh).material;
      if (m instanceof THREE.MeshStandardMaterial && !o.userData.ghost) { const id = o.userData.id as string; m.emissive.setHex(!picked.includes(id) ? 0 : ref?.includes(id) ? 0xd98a2b : 0x1fae96); m.emissiveIntensity = 0.75;
        // Bodies without colour show up while they are selected.
        if (m.userData.lines) { const on = picked.includes(id); m.colorWrite = on; m.transparent = on; m.opacity = on ? 0.35 : 1; m.needsUpdate = true; } }
    });
    // In a large building the parts are merged; the selected ones are drawn on top.
    const marks = a?.group ? marksOf(a.group, (id) => (!picked.includes(id) ? null : ref?.includes(id) ? 0xd98a2b : 0x1fae96)) : null;
    if (marks?.children.length) a!.scene.add(marks);
    a?.render();
    return () => { if (!marks?.children.length) return; marks.removeFromParent(); marks.traverse((o) => { if (o instanceof THREE.Mesh) { o.geometry.dispose(); (o.material as THREE.Material).dispose(); } }); };
  }, [picked, sol, vis, ink]);

  const refit = () => { api.current?.view(preset); if (vis.spin) { setVis({ spin: false }); } };
  const n = detailCount(sol, vis.detail);
  const [this_, that] = vis.detail === 'coarse' ? [t('Grob', 'coarse'), t('Fein', 'fine')] : [t('Fein', 'fine'), t('Grob', 'coarse')];
  const note = [
    n.shown && t(`${n.shown} Bauteil${n.shown === 1 ? '' : 'e'} in ${this_}`, `${n.shown} component${n.shown === 1 ? '' : 's'} ${this_}`),
    n.other && t(`${n.other} nur in ${that} vorhanden`, `${n.other} available only ${that}`),
    n.symbols && t(`${n.symbols} als Symbol, ohne passende Herstellergeometrie`, `${n.symbols} as symbols, without usable manufacturer geometry`),
  ].filter(Boolean).join(' · ');
  const mm = (x: number) => (x * 1000).toLocaleString(lang, { maximumFractionDigits: 1 });
  const d = points[1] && points[1].clone().sub(points[0]!);
  const measured = d ? `${mm(d.length())} mm   (Δx ${mm(d.x)}, Δy ${mm(d.z)}, Δz ${mm(d.y)})` : points.length ? t('Zweiten Punkt wählen', 'Pick the second point') : t('Ersten Punkt wählen. Ecken werden gefangen.', 'Pick the first point. Corners snap.');

  return (
    <div className="canvas-wrap">
      <div ref={host} className="three" aria-label={t('3D-Installation', '3D installation')} />
      <div ref={tags} className="tags" />
      {sol.design.building && <StoreyBar all />}
      {vis.spaces && <SpaceLegend areas={areas} all={allAreas} />}
      {vis.legend && !vis.spaces && <SystemLegend solid />}
      {failed && <div className="empty">{t('Dieser Browser stellt kein WebGL bereit. Schema und Berechnung funktionieren weiter.', 'This browser does not provide WebGL. The schematic and calculation still work.')}</div>}
      <div className="canvas-tools">
        <DetailSwitch />
        {preset === 'section' && <label>{t('Schnitttiefe', 'Cut depth')} <input type="range" min={sol.design.building ? -frameOf(sol.design.building).oy - 0.2 : 0.1} max={sol.design.building ? sol.design.building.width - frameOf(sol.design.building).oy : sol.design.room.width} step={0.05} value={cut} onChange={(e) => setCut(Number(e.target.value))} /></label>}
        <button onClick={() => refit()}>{t('Einpassen', 'Fit')}</button>
      </div>
      <ViewStyle className="tall" orbit={vis.orbit} setOrbit={(orbit) => setVis({ orbit })} spin={vis.spin} setSpin={(spin) => setVis({ spin })} />
      {vis.detail !== 'envelope' && <p className="canvas-note">{note}</p>}
      {spot ? <div className="hint" role="status">{`${fullName(spot.product)}: `}{spot.mount === 'wall' ? t('Platz an der Wand anklicken. Esc beendet.', 'click a place on the wall. Esc ends.') : spot.mount === 'ceiling' ? t('Platz unter der Decke anklicken. R dreht, Esc beendet.', 'click a place below the ceiling. R turns it, Esc ends.') : t('Platz im Raum anklicken. R dreht, Esc beendet.', 'click a place in the room. R turns it, Esc ends.')}</div>  : way ? <div className="hint" role="status">{`Δx ${mm(way[0])}, Δy ${mm(way[1])}, Δz ${mm(way[2])} mm`}</div>
        : tool === 'points' ? <div className="hint" role="status">{from ? t('Zielpunkt wählen. Esc bricht ab.', 'Pick the target point. Esc cancels.') : t('Punkt am Objekt wählen, der verschoben wird. Ecken und Mitten werden gefangen.', 'Pick the point on the object to move. Corners and centres snap.')}</div>
        : tool === 'mirror' ? <div className="hint" role="status">{from ? t('Zweiten Punkt der Spiegellinie wählen. Mit Strg wird das Original verschoben statt kopiert.', 'Pick the second point of the mirror line. With Ctrl the original is moved instead of copied.') : t('Ersten Punkt der Spiegellinie wählen. Ecken und Mitten werden gefangen.', 'Pick the first point of the mirror line. Corners and centres snap.')}</div>
        : tool === 'objects' ? <div className="hint" role="status">{first ? t('Zweites Objekt, Wand oder Boden anklicken. Esc beendet.', 'Click the second object, a wall or the floor. Esc ends.') : t('Erstes Objekt, Wand oder Boden anklicken. Esc beendet.', 'Click the first object, a wall or the floor. Esc ends.')}</div>
        : tool === 'window' ? <div className="hint" role="status">{t('Fenster aufziehen. Nach rechts: ganz Umschlossenes. Nach links: auch Berührtes.', 'Drag a window. To the right: what is fully inside. To the left: also what it touches.')}</div>
        : vis.measure ? <div className="hint" role="status">{measured}</div> : selected && nameOf(sol, selected, lang) !== selected ? <div className="hint">{nameOf(sol, selected, lang)}</div> : picked.length > 1 && <div className="hint">{t(`${picked.length} Objekte gewählt`, `${picked.length} objects selected`)}</div>}
      {rubber && <div className={`rubber${rubber.touch ? ' touch' : ''}`} style={{ left: rubber.x, top: rubber.y, width: rubber.w, height: rubber.h }} />}
    </div>
  );
}
