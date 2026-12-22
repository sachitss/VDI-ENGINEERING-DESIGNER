import { useEffect, useRef, useState } from 'react';
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { beams } from '../core/clash';
import type { Solution } from '../core/engine';
import type { Shape, Vec3 } from '../core/geometry';
import { nameOf } from '../i18n';
import { useApp } from './context';

export type Preset = 'persp' | 'iso' | 'plan' | 'section';

/** Engine coordinates are z-up; three.js is y-up. */
const V = (p: Vec3) => new THREE.Vector3(p[0], p[2], p[1]);
const COLOURS: Record<string, number> = {
  s: 0xc8402f, r: 0x2f69b3, generator: 0x5b7f86, separator: 0x7d929b, pump: 0x2f3b40, mix3: 0xd98a2b, shutoff: 0x8b9aa1, strainer: 0x8a7a55,
  check: 0x6f8f6a, balancing: 0x3f8f7a, sensor: 0xb9c2c6, safety: 0xb03a5b, expansion: 0xb0413e, flowmeter: 0x6c5fa8, bypassTee: 0x2f69b3, tee: 0x888888,
};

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

function buildScene(sol: Solution, insulation: boolean, structure: boolean): THREE.Group {
  const g = new THREE.Group();
  const mat = (c: number, o: Partial<THREE.MeshStandardMaterialParameters> = {}) => new THREE.MeshStandardMaterial({ color: c, roughness: 0.55, metalness: 0.15, side: THREE.DoubleSide, ...o });
  for (const [id, pts] of sol.geo.routes) {
    const p = sol.net.pipes.get(id);
    if (!p || pts.length < 2) continue;
    const r = sol.sizes.pipes.get(id)!.size.od / 2000;
    const n = Math.max(2, (pts.length - 1) * 14);
    const curve = pipeCurve(pts, r * 2);
    const tube = new THREE.Mesh(new THREE.TubeGeometry(curve, n, r, 18), mat(COLOURS[p.side]!));
    tube.userData.id = id;
    g.add(tube);
    if (insulation && sol.design.rules.insulationMm) {
      const t = new THREE.Mesh(new THREE.TubeGeometry(curve, n, r + sol.design.rules.insulationMm / 1000, 18), mat(0xdfe5e7, { transparent: true, opacity: 0.35, depthWrite: false }));
      t.userData.ghost = true;
      g.add(t);
    }
  }
  for (const b of sol.geo.bodies) {
    const c = sol.net.components.get(b.comp)!;
    const colour = c.kind === 'headerS' ? COLOURS.s! : c.kind === 'headerR' ? COLOURS.r! : COLOURS[c.kind] ?? 0x888888;
    const m = mesh(b.shape, mat(colour));
    m.userData.id = b.comp;
    g.add(m);
    if (b.shape.type === 'box' || c.kind === 'separator') {
      const e = new THREE.LineSegments(new THREE.EdgesGeometry(m.geometry, 30), new THREE.LineBasicMaterial({ color: 0x24333a }));
      e.position.copy(m.position); e.quaternion.copy(m.quaternion);
      g.add(e);
    }
  }
  const { room } = sol.design;
  if (structure) {
    const wall = mat(0xc9d1d3, { transparent: true, opacity: 0.28, depthWrite: false });
    const box = (min: Vec3, max: Vec3, id?: string, m: THREE.Material = wall) => { const x = mesh({ type: 'box', min, max }, m); if (id) x.userData.id = id; else x.userData.ghost = true; g.add(x); };
    box([-0.2, -0.2, -0.15], [room.length + 0.2, room.width, 0], undefined, mat(0xb9c3c6));
    box([-0.2, -0.2, 0], [room.length + 0.2, 0, room.height]);
    box([-0.2, 0, 0], [0, room.width, room.height]);
    for (const b of beams(sol.design)) if (b.shape.type === 'box') box(b.shape.min, b.shape.max, b.comp, mat(0x9aa6aa, { transparent: true, opacity: 0.75 }));
  }
  for (const c of sol.clashes) {
    const s = new THREE.Mesh(new THREE.SphereGeometry(0.07, 20, 14), new THREE.MeshBasicMaterial({ color: c.kind === 'hard' ? 0xff2d2d : 0xffa200, transparent: true, opacity: 0.8, depthTest: false }));
    s.position.copy(V(c.at)); s.renderOrder = 10; s.userData.id = c.a;
    g.add(s);
  }
  return g;
}

export function View3D({ preset }: { preset: Preset }) {
  const { sol, select, selected, lang, t } = useApp();
  const host = useRef<HTMLDivElement>(null);
  const api = useRef<{ scene: THREE.Scene; render: () => void; view: (p: Preset) => void; group: THREE.Group | null; clip: THREE.Plane } | null>(null);
  const [insulation, setInsulation] = useState(false);
  const [structure, setStructure] = useState(true);
  const [cut, setCut] = useState(0.9);
  const [failed, setFailed] = useState(false);
  const live = useRef({ sol, select, preset });
  live.current = { sol, select, preset };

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
    const clip = new THREE.Plane(new THREE.Vector3(0, 0, -1), 100);
    let queued = 0;
    const render = () => { queued ||= requestAnimationFrame(() => { queued = 0; renderer.render(scene, camera); }); };
    const resize = () => {
      const [w, h] = [Math.max(1, el.clientWidth), Math.max(1, el.clientHeight)];
      renderer.setSize(w, h);
      persp.aspect = w / h; persp.updateProjectionMatrix();
      const k = Math.max(half, (live.current.sol.geo.extent.x / 2 + 0.4) * h / w);
      ortho.left = -k * w / h; ortho.right = k * w / h; ortho.top = k; ortho.bottom = -k; ortho.updateProjectionMatrix();
      render();
    };
    const view = (p: Preset) => {
      const { extent, top } = live.current.sol.geo;
      const target = new THREE.Vector3(extent.x / 2, p === 'plan' ? 0 : top / 2, extent.y / 2);
      camera = p === 'persp' ? persp : ortho;
      half = p === 'plan' ? live.current.sol.design.room.width / 2 + 0.3 : p === 'iso' ? 2.6 : top / 2 + 0.35;
      const d = extent.x * 0.95 + 1.2;
      const off = { persp: [0.25 * d, 0.42 * d, 0.95 * d], iso: [10, 8.165, 10], plan: [0, 20, 0.0001], section: [0, 0, 20] }[p];
      camera.position.copy(target).add(new THREE.Vector3(...(off as Vec3)));
      controls.dispose();
      controls = new OrbitControls<THREE.PerspectiveCamera | THREE.OrthographicCamera>(camera, renderer.domElement);
      controls.target.copy(target);
      controls.enableRotate = p === 'persp' || p === 'iso';
      if (!controls.enableRotate) controls.mouseButtons.LEFT = THREE.MOUSE.PAN;
      ortho.zoom = 1;
      controls.addEventListener('change', render);
      controls.update();
      renderer.clippingPlanes = p === 'section' ? [clip] : [];
      resize();
    };
    api.current = { scene, render, view, group: null, clip };
    const ro = new ResizeObserver(resize); ro.observe(el);
    let down = [0, 0];
    const ray = new THREE.Raycaster();
    renderer.domElement.addEventListener('pointerdown', (e) => { down = [e.clientX, e.clientY]; });
    renderer.domElement.addEventListener('click', (e) => {
      if (Math.hypot(e.clientX - down[0]!, e.clientY - down[1]!) > 4) return;
      const r = renderer.domElement.getBoundingClientRect();
      ray.setFromCamera(new THREE.Vector2(((e.clientX - r.left) / r.width) * 2 - 1, 1 - ((e.clientY - r.top) / r.height) * 2), camera);
      const hit = ray.intersectObjects(api.current!.group?.children ?? []).find((h) => h.object.userData.id && !h.object.userData.ghost);
      live.current.select((hit?.object.userData.id as string | undefined) ?? null);
    });
    return () => { ro.disconnect(); cancelAnimationFrame(queued); controls.dispose(); renderer.dispose(); renderer.domElement.remove(); api.current = null; };
  }, []);

  useEffect(() => {
    const a = api.current;
    if (!a) return;
    const free = (g: THREE.Object3D) => g.traverse((o) => { const m = o as THREE.Mesh; m.geometry?.dispose(); (m.material as THREE.Material | undefined)?.dispose?.(); });
    if (a.group) { a.scene.remove(a.group); free(a.group); }
    a.group = buildScene(sol, insulation, structure);
    a.scene.add(a.group);
    a.render();
  }, [sol, insulation, structure]);

  useEffect(() => { api.current?.view(preset); }, [preset]);
  useEffect(() => { const a = api.current; if (a) { a.clip.constant = cut; a.render(); } }, [cut, preset]);

  useEffect(() => {
    const a = api.current;
    a?.group?.traverse((o) => {
      const m = (o as THREE.Mesh).material;
      if (m instanceof THREE.MeshStandardMaterial && !o.userData.ghost) { m.emissive.setHex(selected && o.userData.id === selected ? 0x1fae96 : 0); m.emissiveIntensity = 0.75; }
    });
    a?.render();
  }, [selected, sol, insulation, structure]);

  return (
    <div className="canvas-wrap">
      <div ref={host} className="three" aria-label={t('3D-Installation', '3D installation')} />
      {failed && <div className="empty">{t('Dieser Browser stellt kein WebGL bereit. Schema und Berechnung funktionieren weiter.', 'This browser does not provide WebGL. The schematic and calculation still work.')}</div>}
      <div className="canvas-tools">
        <label><input type="checkbox" checked={insulation} onChange={(e) => setInsulation(e.target.checked)} /> {t('Dämmung', 'Insulation')}</label>
        <label><input type="checkbox" checked={structure} onChange={(e) => setStructure(e.target.checked)} /> {t('Baukörper', 'Structure')}</label>
        {preset === 'section' && <label>{t('Schnitttiefe', 'Cut depth')} <input type="range" min={0.1} max={sol.design.room.width} step={0.05} value={cut} onChange={(e) => setCut(Number(e.target.value))} /></label>}
        <button onClick={() => api.current?.view(preset)}>{t('Einpassen', 'Fit')}</button>
      </div>
      {selected && <div className="hint">{nameOf(sol, selected, lang)}</div>}
    </div>
  );
}
