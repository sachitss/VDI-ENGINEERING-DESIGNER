import { useEffect, useRef, useState } from 'react';
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { beams } from '../core/clash';
import type { Solution } from '../core/engine';
import type { Shape, Vec3 } from '../core/geometry';
import { boxes, clickSelects, intoRoom, moveBy, snapBox, toggle, union, unitsOf, type Axis, type Box, type SnapOptions } from '../core/arrange';
import { addFree, editFree } from '../core/edit';
import { freeBox, onWall, supportOf } from '../core/geometry';
import { fullName, type FreeProduct, type ShapeLevel } from '../core/model';
import { nameOf } from '../i18n';
import { useApp, type Camera, type Placing, type Vis } from './context';
import { DetailSwitch } from './DetailSwitch';
import { edgesOf, inlineMatrix, levelGeometry, pickLevel, portMarks, UPRIGHT } from './solids';

/** Engine coordinates are z-up; three.js is y-up. */
const V = (p: Vec3) => new THREE.Vector3(p[0], p[2], p[1]);
const COLOURS: Record<string, number> = {
  s: 0xc8402f, r: 0x2f69b3, generator: 0x5b7f86, separator: 0x7d929b, pump: 0x2f3b40, mix3: 0xd98a2b, shutoff: 0x8b9aa1, strainer: 0x8a7a55,
  check: 0x6f8f6a, balancing: 0x3f8f7a, sensor: 0xb9c2c6, safety: 0xb03a5b, expansion: 0xb0413e, flowmeter: 0x6c5fa8, bypassTee: 0x2f69b3, tee: 0x888888,
};

const FREE_COLOUR = 0x6f8791;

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

function mesh(sh: Shape, mat: THREE.Material): THREE.Mesh {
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
function placed(sol: Solution, id: string, detail: Vis['detail']): { level: ShapeLevel; used: 'coarse' | 'fine'; matrix: THREE.Matrix4 } | null {
  const free = sol.design.free?.find((x) => x.id === id);
  const shape = (free ?? sol.design.overrides[id])?.product?.shape;
  const picked = pickLevel(shape, detail);
  const c = sol.net.components.get(id);
  if (free && (free.basis === 'dimensions' || !picked)) return null;
  if (free && picked) {
    const { min, max } = free.box;
    return { ...picked, matrix: new THREE.Matrix4().setPosition(V([free.x, free.y, free.z])).multiply(new THREE.Matrix4().makeRotationY(-free.turns * Math.PI / 2)).multiply(new THREE.Matrix4().makeScale(0.001, 0.001, 0.001)).multiply(UPRIGHT)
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
    return { ...picked, matrix: new THREE.Matrix4().setPosition(at).multiply(new THREE.Matrix4().makeScale(0.001, 0.001, 0.001)).multiply(UPRIGHT).multiply(new THREE.Matrix4().setPosition(centre.negate())) };
  }
  const [a, b] = [sol.geo.ports.get(`${id}|${c.kind === 'mix3' ? 'a' : 'in'}`), sol.geo.ports.get(`${id}|out`)];
  if (!shape.axis || !a || !b) return null;
  // The bypass reaches a mixing valve from the return pipe (+x); handles and drives point into the room (+y).
  const branch = c.kind === 'mix3' && !!shape.axis.branch;
  return { ...picked, matrix: inlineMatrix(shape.axis, V(a), V(b), V(branch ? [1, 0, 0] : [0, 1, 0]), branch) };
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

function buildScene(sol: Solution, vis: Vis): THREE.Group {
  const g = new THREE.Group();
  const mat = (c: number, o: Partial<THREE.MeshStandardMaterialParameters> = {}) => new THREE.MeshStandardMaterial({ color: c, roughness: 0.55, metalness: 0.15, side: THREE.DoubleSide, wireframe: vis.shade === 'wire', ...(vis.transparent ? { transparent: true, opacity: 0.35, depthWrite: false } : {}), polygonOffset: true, polygonOffsetFactor: 1, polygonOffsetUnits: 1, ...o });
  for (const [id, pts] of sol.geo.routes) {
    const p = sol.net.pipes.get(id);
    if (!p || pts.length < 2) continue;
    const r = sol.sizes.pipes.get(id)!.size.od / 2000;
    const n = Math.max(2, (pts.length - 1) * 14);
    const curve = pipeCurve(pts, r * 2);
    const tube = new THREE.Mesh(new THREE.TubeGeometry(curve, n, r, 18), mat(COLOURS[p.side]!));
    tube.userData.id = id;
    g.add(tube);
    if (vis.insulation && sol.design.rules.insulationMm) {
      const t = new THREE.Mesh(new THREE.TubeGeometry(curve, n, r + sol.design.rules.insulationMm / 1000, 18), mat(0xdfe5e7, { transparent: true, opacity: 0.35, depthWrite: false }));
      t.userData.ghost = true;
      g.add(t);
    }
  }
  const real = new Set<string>();
  const all = [...[...sol.net.components.values()].map((c) => ({ id: c.id, colour: COLOURS[c.kind], shape: sol.design.overrides[c.id]?.product?.shape })), ...(sol.design.free ?? []).map((x) => ({ id: x.id, colour: FREE_COLOUR, shape: x.product.shape }))];
  for (const c of all) {
    const p = placed(sol, c.id, vis.detail);
    if (!p) continue;
    real.add(c.id);
    const part = new THREE.Group();
    part.applyMatrix4(p.matrix);
    for (const [rgb, geometry] of levelGeometry(p.level)) {
      const m = new THREE.Mesh(geometry, mat(vis.colours ? rgb : c.colour ?? 0x888888));
      m.userData = { id: c.id, shared: true };
      part.add(m);
      if (vis.shade === 'edges') { const e = new THREE.LineSegments(edgesOf(geometry), new THREE.LineBasicMaterial({ color: 0x24333a, transparent: true, opacity: 0.55 })); e.userData = { shared: true }; part.add(e); }
    }
    if (vis.ports) part.add(portMarks(c.shape!));
    g.add(part);
  }
  for (const b of [...sol.geo.bodies, ...sol.geo.free]) {
    if (real.has(b.comp)) continue;
    const c = sol.net.components.get(b.comp);
    const colour = !c ? FREE_COLOUR : c.kind === 'headerS' ? COLOURS.s! : c.kind === 'headerR' ? COLOURS.r! : COLOURS[c.kind] ?? 0x888888;
    const m = mesh(b.shape, mat(colour));
    m.userData.id = b.comp;
    g.add(m);
    if (vis.shade === 'edges' && (b.shape.type === 'box' || c?.kind === 'separator')) {
      const e = new THREE.LineSegments(new THREE.EdgesGeometry(m.geometry, 30), new THREE.LineBasicMaterial({ color: 0x24333a }));
      e.position.copy(m.position); e.quaternion.copy(m.quaternion);
      g.add(e);
    }
  }
  const { room } = sol.design;
  if (vis.grid) { const size = Math.ceil(Math.max(room.length, room.width)); const h = new THREE.GridHelper(size, size * 2, 0x5f7680, 0xa9b8be); h.position.set(size / 2, 0.002, size / 2); g.add(h); }
  if (vis.structure) {
    const wall = mat(0xc9d1d3, { wireframe: false, transparent: true, opacity: 0.28, depthWrite: false });
    const box = (min: Vec3, max: Vec3, id?: string, m: THREE.Material = wall) => { const x = mesh({ type: 'box', min, max }, m); if (id) x.userData.id = id; else x.userData.ghost = true; g.add(x); };
    box([-0.2, -0.2, -0.15], [room.length + 0.2, room.width, 0], undefined, mat(0xb9c3c6));
    box([-0.2, -0.2, 0], [room.length + 0.2, 0, room.height]);
    box([-0.2, 0, 0], [0, room.width, room.height]);
    // The ceiling is only outlined so that it does not cover the plant.
    const [a, b, c, d] = [[0, 0], [room.length, 0], [room.length, room.width], [0, room.width]].map(([x, y]) => V([x!, y!, room.height])) as [THREE.Vector3, THREE.Vector3, THREE.Vector3, THREE.Vector3];
    g.add(new THREE.LineSegments(new THREE.BufferGeometry().setFromPoints([a, b, b, c, c, d, d, a]), new THREE.LineBasicMaterial({ color: 0x8fa1a8 })));
    for (const b of beams(sol.design)) if (b.shape.type === 'box') box(b.shape.min, b.shape.max, b.comp, mat(0x9aa6aa, { transparent: true, opacity: 0.75 }));
  }
  for (const c of sol.clashes) {
    const s = new THREE.Mesh(new THREE.SphereGeometry(0.07, 20, 14), new THREE.MeshBasicMaterial({ color: c.kind === 'hard' ? 0xff2d2d : 0xffa200, transparent: true, opacity: 0.8, depthTest: false }));
    s.position.copy(V(c.at)); s.renderOrder = 10; s.userData.id = c.a;
    g.add(s);
  }
  return g;
}

export function View3D({ preset, fit, focus }: { preset: Camera; fit: number; focus: number }) {
  const { sol, select, selected, picked, pick, movable, tool, setTool, snap, ghosts, lang, t, vis, placing, place, change } = useApp();
  const host = useRef<HTMLDivElement>(null);
  const api = useRef<{ scene: THREE.Scene; render: () => void; view: (p: Camera) => void; focus: (ids: string[]) => void; group: THREE.Group | null; clip: THREE.Plane; ghost: () => void } | null>(null);
  const [points, setPoints] = useState<THREE.Vector3[]>([]);
  const [cut, setCut] = useState(0.9);
  const [failed, setFailed] = useState(false);
  const [rubber, setRubber] = useState<{ x: number; y: number; w: number; h: number; touch: boolean } | null>(null);
  /** Way of the running drag, or the first point of point to point. */
  const [way, setWay] = useState<Vec3 | null>(null);
  const [from, setFrom] = useState<Vec3 | null>(null);
  const spot = placing?.mode === 'room' ? placing : null;
  const state = { sol, select, preset, measure: vis.measure, picked, pick, movable, tool, setTool, snap, from, spot, change, place };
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
    const render = () => { queued ||= requestAnimationFrame(() => { queued = 0; renderer.render(scene, camera); }); };
    const resize = () => {
      const [w, h] = [Math.max(1, el.clientWidth), Math.max(1, el.clientHeight)];
      renderer.setSize(w, h);
      persp.aspect = w / h; persp.updateProjectionMatrix();
      const k = Math.max(half, across * h / w);
      ortho.left = -k * w / h; ortho.right = k * w / h; ortho.top = k; ortho.bottom = -k; ortho.updateProjectionMatrix();
      render();
    };
    const view = (p: Camera) => {
      const { geo: { top, ...geo }, design: { room, free } } = live.current.sol;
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
      controls.enableRotate = p !== 'plan' && p !== 'section';
      if (!controls.enableRotate) controls.mouseButtons.LEFT = THREE.MOUSE.PAN;
      ortho.zoom = 1;
      controls.addEventListener('change', render);
      controls.update();
      renderer.clippingPlanes = p === 'section' ? [clip] : [];
      resize();
    };
    const focusOn = (ids: string[]) => {
      const box = new THREE.Box3();
      api.current?.group?.traverse((o) => { if (ids.includes(o.userData.id as string)) box.expandByObject(o); });
      if (box.isEmpty()) return;
      const ball = box.getBoundingSphere(new THREE.Sphere());
      const dir = camera.position.clone().sub(controls.target).normalize();
      const r = Math.max(0.12, ball.radius * 1.4);
      controls.target.copy(ball.center);
      if (camera instanceof THREE.PerspectiveCamera) camera.position.copy(ball.center).addScaledVector(dir, r / Math.sin(THREE.MathUtils.degToRad(21)) / Math.min(1, persp.aspect));
      else { camera.position.copy(ball.center).addScaledVector(dir, 20); camera.zoom = Math.min(ortho.top, ortho.right) / r; camera.updateProjectionMatrix(); }
      controls.update();
      render();
    };
    api.current = { scene, render, view, focus: focusOn, group: null, clip, ghost: () => {} };
    const ro = new ResizeObserver(resize); ro.observe(el);
    let down = [0, 0];
    const ray = new THREE.Raycaster();
    const canvas = renderer.domElement;
    /** Sets the ray through the pointer. */
    const aim = (e: MouseEvent) => {
      const r = canvas.getBoundingClientRect();
      ray.setFromCamera(new THREE.Vector2(((e.clientX - r.left) / r.width) * 2 - 1, 1 - ((e.clientY - r.top) / r.height) * 2), camera);
      return r;
    };
    const hitsAt = (e: MouseEvent) => { aim(e); return ray.intersectObjects(api.current!.group?.children ?? []).filter((h) => h.object instanceof THREE.Mesh); };
    const idAt = (e: MouseEvent) => hitsAt(e).find((h) => h.object.userData.id && !h.object.userData.ghost)?.object.userData.id as string | undefined;
    const screen = (v: THREE.Vector3) => { const q = v.clone().project(camera); return [((q.x + 1) * canvas.clientWidth) / 2, ((1 - q.y) * canvas.clientHeight) / 2] as const; };
    /** Size of n pixels at a place, m. */
    const pixels = (n: number, v: THREE.Vector3) => n / canvas.clientHeight * (camera instanceof THREE.PerspectiveCamera ? 2 * camera.position.distanceTo(v) * Math.tan(THREE.MathUtils.degToRad(camera.fov / 2)) : (camera.top - camera.bottom) / camera.zoom);
    /** Point of a surface under the pointer. Corners, edge centres and face centres of the hit triangle within 10 pixels are taken instead. */
    const pointAt = (e: MouseEvent): { at: THREE.Vector3; held: boolean } | null => {
      const hits = hitsAt(e);
      const h = hits.find((x) => !x.object.userData.ghost || x.object.userData.id) ?? hits[0];
      if (!h) return null;
      const pos = (h.object as THREE.Mesh).geometry.getAttribute('position');
      const [a, b, c] = [h.face!.a, h.face!.b, h.face!.c].map((i) => new THREE.Vector3().fromBufferAttribute(pos, i).applyMatrix4(h.object.matrixWorld)) as [THREE.Vector3, THREE.Vector3, THREE.Vector3];
      const [x, y] = screen(h.point);
      const near = [a, b, c, a.clone().lerp(b, 0.5), b.clone().lerp(c, 0.5), c.clone().lerp(a, 0.5)].map((v) => ({ v, d: Math.hypot(screen(v)[0] - x, screen(v)[1] - y) })).sort((p, q) => p.d - q.d)[0]!;
      return near.d < 10 ? { at: near.v, held: true } : { at: h.point.clone(), held: false };
    };
    const E = (v: THREE.Vector3): Vec3 => [v.x, v.z, v.y];
    const snapping = (): SnapOptions => { const o = live.current.snap; return { objects: o.objects, walls: o.walls, grid: o.grid ? o.step : 0 }; };
    const othersThan = (ids: string[]): Box[] => { const { sol: s } = live.current; return [...boxes(s.design, s.geo)].filter(([id]) => !ids.includes(id)).map(([, b]) => b); };

    // ---- Overlay: ghosts of moved products, snap lines and the snapped point ----
    const overlay = new THREE.Group();
    overlay.renderOrder = 30;
    scene.add(overlay);
    const wipe = () => { for (const o of [...overlay.children]) { overlay.remove(o); (o as THREE.Mesh).geometry.dispose(); ((o as THREE.Mesh).material as THREE.Material).dispose(); } };
    const drawBoxes = (list: Box[]) => { for (const b of list) { const m = mesh({ type: 'box', ...b }, new THREE.MeshBasicMaterial({ color: 0x1fae96, transparent: true, opacity: 0.5, depthTest: false })); m.renderOrder = 30; overlay.add(m); } };
    const drawLines = (list: [Vec3, Vec3][]) => { if (!list.length) return; const l = new THREE.LineSegments(new THREE.BufferGeometry().setFromPoints(list.flat().map(V)), new THREE.LineBasicMaterial({ color: 0xd4380d, depthTest: false })); l.renderOrder = 31; overlay.add(l); };
    const drawPoint = (v: THREE.Vector3, held: boolean) => { const p = new THREE.Points(new THREE.BufferGeometry().setFromPoints([v]), new THREE.PointsMaterial({ color: held ? 0xd4380d : 0x7d929b, size: held ? 11 : 7, sizeAttenuation: false, depthTest: false })); p.renderOrder = 31; overlay.add(p); };

    // ---- Dragging the selection and the selection window. Both start before the camera control sees the pointer. ----
    let drag: { ids: string[]; box: Box; items: Box[]; others: Box[]; plane: THREE.Plane; axes: Axis[]; start: THREE.Vector3; reach: number; by: Vec3 | null } | null = null;
    let frame: { x: number; y: number; add: boolean } | null = null;
    let handled = false;
    const press = (e: PointerEvent) => {
      if (e.target !== canvas || e.button !== 0) return;
      down = [e.clientX, e.clientY];
      handled = false;
      const s = live.current;
      if (s.tool === 'window') {
        const r = canvas.getBoundingClientRect();
        frame = { x: e.clientX - r.left, y: e.clientY - r.top, add: e.ctrlKey || e.metaKey };
      } else if (!s.tool && !s.spot && !s.measure && !e.ctrlKey && !e.metaKey && s.movable.length) {
        const hit = hitsAt(e).find((h) => h.object.userData.id && !h.object.userData.ghost);
        if (!hit || !s.movable.includes(hit.object.userData.id as string)) return;
        const items = s.sol.design.free!.filter((x) => s.movable.includes(x.id));
        // Seen from the side products move in the picture plane. In space they move level, or along the wall they hang on.
        const { room } = s.sol.design;
        const wall = s.preset === 'persp' || s.preset === 'iso' ? items.map((x) => (supportOf(room, x) !== 'wall' ? null : x.turns % 2 ? 0 : 1)).reduce((a, b) => (a === b ? a : null)) : null;
        const still: Axis = s.preset === 'left' || s.preset === 'right' ? 0 : s.preset === 'front' || s.preset === 'back' || s.preset === 'section' ? 1 : wall ?? 2;
        const plane = new THREE.Plane().setFromNormalAndCoplanarPoint(V([0, 1, 2].map((k) => (k === still ? 1 : 0)) as Vec3), hit.point);
        const list = items.map(freeBox);
        drag = { ids: s.movable, box: union(list), items: list, others: othersThan(s.movable), plane, axes: ([0, 1, 2] as Axis[]).filter((k) => k !== still), start: hit.point.clone(), reach: pixels(9, hit.point), by: null };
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
        const inside = (s.sol.design.free ?? []).filter((f) => {
          const b = freeBox(f);
          const c = [0, 1, 2, 3, 4, 5, 6, 7].map((i) => screen(V([i & 1 ? b.max[0] : b.min[0], i & 2 ? b.max[1] : b.min[1], i & 4 ? b.max[2] : b.min[2]])));
          const [x0, x1, y0, y1] = [Math.min(...c.map((q) => q[0])), Math.max(...c.map((q) => q[0])), Math.min(...c.map((q) => q[1])), Math.max(...c.map((q) => q[1]))];
          return touch ? x1 >= l && x0 <= rt && y1 >= o && y0 <= u : x0 >= l && x1 <= rt && y0 >= o && y1 <= u;
        }).map((f) => f.id);
        if (rt - l > 4 || u - o > 4) {
          handled = true;
          s.pick([...new Set([...(frame.add ? s.picked : []), ...inside.flatMap((id) => clickSelects(s.sol.design, id, []))])]);
          s.setTool(null);
        }
        stop();
      } else if (drag) {
        const { by, ids } = drag;
        if (by) { handled = true; if (by.some(Boolean)) s.change(moveBy(s.sol.design, ids, by)); }
        stop();
      }
    };
    const cancel = (e: KeyboardEvent) => { if (e.key === 'Escape' && (drag || frame)) { handled = true; stop(); } };
    el.addEventListener('pointerdown', press, true);
    canvas.addEventListener('pointermove', pull);
    canvas.addEventListener('pointerup', release);
    canvas.addEventListener('pointercancel', stop);
    addEventListener('keydown', cancel);
    /** Place under the pointer: on the wall it points at, or on the level where the product will stand. Null outside the room. */
    const spotAt = (e: MouseEvent, p: Extract<Placing, { mode: 'room' }>): Pick<FreeProduct, 'x' | 'y' | 'z' | 'turns'> | null => {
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
      return { x: inside(h.x, max[0], length), y: inside(h.z, max[1], width), z: p.z, turns: p.turns };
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
      return { at: { x: r(at.x, 0), y: r(at.y, 1), z: r(at.z, 2), turns: at.turns }, guides };
    };
    let last: PointerEvent | null = null;
    const hover = (e: PointerEvent | null) => {
      last = e;
      if (drag || frame) return;
      const { spot: p, tool: now, measure, from: start, movable: ids, sol: s } = live.current;
      if (overlay.children.length) { wipe(); render(); }
      if (!e) return;
      if (now === 'points' || measure) {
        const q = pointAt(e);
        if (!q) return;
        if (start && now === 'points') {
          const by = E(q.at).map((v, k) => v - start[k]!) as Vec3;
          drawBoxes(s.design.free!.filter((x) => ids.includes(x.id)).map((x) => freeBox({ ...x, x: x.x + by[0], y: x.y + by[1], z: x.z + by[2] })));
          drawLines([[start, E(q.at)]]);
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
        now.change(moveBy(now.sol.design, now.movable, E(q.at).map((v, k) => v - now.from![k]!) as Vec3));
        now.setTool(null);
        return;
      }
      if (now.measure) {
        const q = pointAt(e);
        if (q) setPoints((l) => (l.length === 1 ? [l[0]!, q.at] : [q.at]));
        return;
      }
      const id = idAt(e);
      const { design } = now.sol;
      if (e.ctrlKey || e.metaKey) { if (id && !now.sol.net.pipes.has(id)) now.pick(toggle(design, id, now.picked)); return; }
      if (id && design.free?.some((x) => x.id === id)) now.pick(clickSelects(design, id, now.picked));
      else now.select(id ?? null);
    });
    return () => { el.removeEventListener('pointerdown', press, true); removeEventListener('keydown', cancel); wipe(); ro.disconnect(); cancelAnimationFrame(queued); controls.dispose(); renderer.dispose(); renderer.domElement.remove(); api.current = null; };
  }, []);

  useEffect(() => {
    const a = api.current;
    if (!a) return;
    const free = (g: THREE.Object3D) => g.traverse((o) => { const m = o as THREE.Mesh; if (!o.userData.shared) m.geometry?.dispose(); (m.material as THREE.Material | undefined)?.dispose?.(); });
    if (a.group) { a.scene.remove(a.group); free(a.group); }
    a.group = buildScene(sol, vis);
    a.scene.add(a.group);
    a.render();
  }, [sol, vis]);

  useEffect(() => { api.current?.view(preset); }, [preset, fit]);
  useEffect(() => { api.current?.ghost(); }, [placing, tool, from, movable]);
  useEffect(() => { setFrom(null); }, [tool]);
  useEffect(() => {
    const a = api.current;
    if (!a || !ghosts.length) return;
    const g = new THREE.Group();
    for (const b of ghosts) { const m = mesh({ type: 'box', ...b }, new THREE.MeshBasicMaterial({ color: 0x1fae96, transparent: true, opacity: 0.4, depthTest: false })); m.renderOrder = 29; g.add(m); }
    a.scene.add(g);
    a.render();
    return () => { a.scene.remove(g); g.traverse((o) => { const m = o as THREE.Mesh; m.geometry?.dispose(); (m.material as THREE.Material | undefined)?.dispose(); }); a.render(); };
  }, [ghosts]);
  const focused = useRef(focus);
  useEffect(() => { if (focus !== focused.current && live.current.picked.length) api.current?.focus(live.current.picked); focused.current = focus; }, [focus]);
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
      if (m instanceof THREE.MeshStandardMaterial && !o.userData.ghost) { const id = o.userData.id as string; m.emissive.setHex(!picked.includes(id) ? 0 : ref?.includes(id) ? 0xd98a2b : 0x1fae96); m.emissiveIntensity = 0.75; }
    });
    a?.render();
  }, [picked, sol, vis]);

  const n = detailCount(sol, vis.detail);
  const [this_, that] = vis.detail === 'coarse' ? [t('Grob', 'coarse'), t('Fein', 'fine')] : [t('Fein', 'fine'), t('Grob', 'coarse')];
  const note = [
    n.shown && t(`${n.shown} Bauteile in ${this_}`, `${n.shown} components ${this_}`),
    n.other && t(`${n.other} nur in ${that} vorhanden`, `${n.other} available only ${that}`),
    n.symbols && t(`${n.symbols} als Symbol, ohne passende Herstellergeometrie`, `${n.symbols} as symbols, without usable manufacturer geometry`),
  ].filter(Boolean).join(' · ');
  const mm = (x: number) => (x * 1000).toLocaleString(lang, { maximumFractionDigits: 1 });
  const d = points[1] && points[1].clone().sub(points[0]!);
  const measured = d ? `${mm(d.length())} mm   (Δx ${mm(d.x)}, Δy ${mm(d.z)}, Δz ${mm(d.y)})` : points.length ? t('Zweiten Punkt wählen', 'Pick the second point') : t('Ersten Punkt wählen. Ecken werden gefangen.', 'Pick the first point. Corners snap.');

  return (
    <div className="canvas-wrap">
      <div ref={host} className="three" aria-label={t('3D-Installation', '3D installation')} />
      {failed && <div className="empty">{t('Dieser Browser stellt kein WebGL bereit. Schema und Berechnung funktionieren weiter.', 'This browser does not provide WebGL. The schematic and calculation still work.')}</div>}
      <div className="canvas-tools">
        <DetailSwitch />
        {preset === 'section' && <label>{t('Schnitttiefe', 'Cut depth')} <input type="range" min={0.1} max={sol.design.room.width} step={0.05} value={cut} onChange={(e) => setCut(Number(e.target.value))} /></label>}
        <button onClick={() => api.current?.view(preset)}>{t('Einpassen', 'Fit')}</button>
      </div>
      {vis.detail !== 'envelope' && <p className="canvas-note">{note}</p>}
      {spot ? <div className="hint" role="status">{`${fullName(spot.product)}: `}{spot.mount === 'wall' ? t('Platz an der Wand anklicken. Esc beendet.', 'click a place on the wall. Esc ends.') : spot.mount === 'ceiling' ? t('Platz unter der Decke anklicken. R dreht, Esc beendet.', 'click a place below the ceiling. R turns it, Esc ends.') : t('Platz im Raum anklicken. R dreht, Esc beendet.', 'click a place in the room. R turns it, Esc ends.')}</div>  : way ? <div className="hint" role="status">{`Δx ${mm(way[0])}, Δy ${mm(way[1])}, Δz ${mm(way[2])} mm`}</div>
        : tool === 'points' ? <div className="hint" role="status">{from ? t('Zielpunkt wählen. Esc bricht ab.', 'Pick the target point. Esc cancels.') : t('Punkt am Produkt wählen, der verschoben wird. Ecken und Mitten werden gefangen.', 'Pick the point on the product to move. Corners and centres snap.')}</div>
        : tool === 'window' ? <div className="hint" role="status">{t('Fenster aufziehen. Nach rechts: ganz Umschlossenes. Nach links: auch Berührtes.', 'Drag a window. To the right: what is fully inside. To the left: also what it touches.')}</div>
        : vis.measure ? <div className="hint" role="status">{measured}</div> : selected ? <div className="hint">{nameOf(sol, selected, lang)}</div> : picked.length > 1 && <div className="hint">{t(`${picked.length} Objekte gewählt`, `${picked.length} objects selected`)}</div>}
      {rubber && <div className={`rubber${rubber.touch ? ' touch' : ''}`} style={{ left: rubber.x, top: rubber.y, width: rubber.w, height: rubber.h }} />}
    </div>
  );
}
