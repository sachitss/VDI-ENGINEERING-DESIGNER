import { useContext, useEffect, useRef, useState } from 'react';
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import type { ProductSnapshot } from '../core/model';
import { useApp, type Vis } from './context';
import { DetailSwitch } from './DetailSwitch';
import { Dialog, WindowCtx } from './Dialog';
import { Row } from './fields';
import { bodyMaterial, levelGeometry, linesOf, lineStyle, pickLevel, portMarks, UPRIGHT } from './solids';
import { turning, useInk, ViewStyle } from './ViewStyle';

const levelOf = (product: ProductSnapshot, vis: Vis) => pickLevel(product.shape, vis.detail === 'envelope' ? 'coarse' : vis.detail);

/** Turntable picture of one product. */
export function ProductCanvas({ product }: { product: ProductSnapshot }) {
  const { t, vis, setVis } = useApp();
  const host = useRef<HTMLDivElement>(null);
  const api = useRef<{ root: THREE.Group; render: () => void; fit: () => void; resize: () => void; wake: () => void; controls: OrbitControls } | null>(null);
  const ink = useInk();
  const [orbit, setOrbit] = useState(true);
  const [spin, setSpin] = useState(false);
  const [failed, setFailed] = useState(false);
  const shape = product.shape;
  const picked = levelOf(product, vis);
  const home = useContext(WindowCtx);
  const shownIn = useRef(home);
  shownIn.current = home;

  useEffect(() => {
    const el = host.current!;
    let renderer: THREE.WebGLRenderer;
    try { renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true, preserveDrawingBuffer: true }); } catch { setFailed(true); return; }
    el.appendChild(renderer.domElement);
    const scene = new THREE.Scene();
    scene.add(new THREE.HemisphereLight(0xffffff, 0x9fb0b6, 2.2));
    const sun = new THREE.DirectionalLight(0xffffff, 2); sun.position.set(4, 8, 7); scene.add(sun);
    const root = new THREE.Group();
    root.applyMatrix4(UPRIGHT);
    scene.add(root);
    const camera = new THREE.PerspectiveCamera(35, 1, 1, 1e5);
    const controls = new OrbitControls(camera, renderer.domElement);
    let queued = 0;
    const render = () => { queued ||= shownIn.current.requestAnimationFrame(() => { queued = 0; if (api.current) renderer.render(scene, camera); }); };
    controls.addEventListener('change', render);
    const fit = () => {
      const box = new THREE.Box3().setFromObject(root);
      if (box.isEmpty()) return;
      const ball = box.getBoundingSphere(new THREE.Sphere());
      const d = (ball.radius * 1.25) / Math.sin(THREE.MathUtils.degToRad(17.5)) / Math.min(1, camera.aspect);
      camera.near = d / 100; camera.far = d * 20; camera.updateProjectionMatrix();
      controls.target.copy(ball.center);
      camera.position.copy(ball.center).add(new THREE.Vector3(0.62, 0.45, 1).normalize().multiplyScalar(d));
      controls.update();
      render();
    };
    const resize = () => { const [w, h] = [Math.max(1, el.clientWidth), Math.max(1, el.clientHeight)]; renderer.setPixelRatio(Math.min(2, shownIn.current.devicePixelRatio)); renderer.setSize(w, h); camera.aspect = w / h; camera.updateProjectionMatrix(); render(); };
    api.current = { root, render, fit, resize, wake: () => { queued = 0; render(); }, controls };
    return () => { controls.dispose(); renderer.dispose(); renderer.domElement.remove(); api.current = null; };
  }, []);

  // The picture follows into another window: a frame asked for in the old one may never come.
  useEffect(() => {
    api.current?.wake();
    const ro = new (home as Window & typeof globalThis).ResizeObserver(() => api.current?.resize());
    ro.observe(host.current!);
    return () => ro.disconnect();
  }, [home]);
  useEffect(() => { const c = api.current?.controls; if (c) { c.mouseButtons.LEFT = orbit ? THREE.MOUSE.ROTATE : THREE.MOUSE.PAN; c.touches.ONE = orbit ? THREE.TOUCH.ROTATE : THREE.TOUCH.PAN; } }, [orbit]);
  useEffect(() => (spin && api.current ? turning(api.current.controls) : undefined), [spin]);
  const first = useRef(true);
  useEffect(() => { first.current = true; }, [product]);
  useEffect(() => {
    const a = api.current;
    if (!a) return;
    a.root.clear();
    if (picked) for (const [rgb, g] of levelGeometry(picked.level)) {
      a.root.add(new THREE.Mesh(g, bodyMaterial(vis.colours ? rgb : 0x9aa7ad, vis)), ...linesOf(g, vis.shade, lineStyle(vis.shade) ? ink : 0x24333a));
    }
    if (vis.ports && shape) a.root.add(portMarks(shape));
    if (first.current) { first.current = false; a.fit(); }
    a.render();
  }, [picked?.level, shape, vis, ink]);
  return (
    <div className="pcanvas"><div ref={host} className="three" aria-label={t('Produktgeometrie', 'Product geometry')} />
      {failed && <div className="empty">{t('Dieser Browser stellt kein WebGL bereit.', 'This browser does not provide WebGL.')}</div>}
      <div className="canvas-tools"><label><input type="checkbox" checked={vis.ports} onChange={(e) => setVis({ ports: e.target.checked })} /> {t('Anschlüsse', 'Connections')}</label><button onClick={() => api.current?.fit()}>{t('Einpassen', 'Fit')}</button></div>
      <ViewStyle orbit={orbit} setOrbit={setOrbit} spin={spin} setSpin={setSpin} />
    </div>
  );
}

/** The manufacturer's geometry of one product with the switch between record 970.02 and 970.03. */
export function ProductView({ product, onClose }: { product: ProductSnapshot; onClose: () => void }) {
  const { t, vis, lang } = useApp();
  const shape = product.shape;
  const picked = levelOf(product, vis);

  const l = picked?.level;
  const omitted = Object.entries(l?.omitted ?? {});
  const box = shape?.box;
  const f = (x: number) => x.toLocaleString(lang, { maximumFractionDigits: 1 });
  return (
    <Dialog id="product" title={product.name} cls="pview" free header={<DetailSwitch shape={shape} />} onClose={onClose}>
        <div className="pbody">
          <ProductCanvas product={product} />
          <div className="scroll"><section>
            <Row label={t('Hersteller', 'Manufacturer')}>{product.manufacturer}</Row>
            {product.articleNo && <Row label={t('Artikelnummer', 'Article number')}>{product.articleNo}</Row>}
            <Row label={t('Geometrie', 'Geometry')}>970/{shape?.geometry}</Row>
            <Row label={t('Gezeigt', 'Shown')}>{picked ? picked.used === 'coarse' ? t('Grob (970.02)', 'Coarse (970.02)') : t('Fein (970.03)', 'Fine (970.03)') : '–'}</Row>
            <Row label={t('Grob, Bausteine', 'Coarse, blocks')}>{shape?.coarse ? shape.coarse.solids.length : t('nicht geliefert', 'not supplied')}</Row>
            <Row label={t('Fein, Bausteine', 'Fine, blocks')}>{shape?.fine ? shape.fine.solids.length : t('nicht geliefert', 'not supplied')}</Row>
            {box && <Row label={t('Hüllmaß', 'Envelope')}>{box.max.map((v, i) => f(v - box.min[i]!)).join(' × ')} mm</Row>}
            <Row label={t('Anschlüsse', 'Connections')}>{shape?.ports.length ?? 0}</Row>
            {l && (omitted.length > 0 || l.formulas > 0 || l.untrimmed > 0) && <div className="note warning"><b>{t('Darstellung unvollständig', 'Incomplete picture')}</b>
              {l.formulas > 0 && <div>{t(`${l.formulas} Bausteine fehlen: Maße oder Konturen kommen aus Formeln des Herstellers oder sind unvollständig.`, `${l.formulas} blocks are missing: their sizes or contours come from formulas of the manufacturer or are incomplete.`)}</div>}
              {omitted.length > 0 && <div>{t('Nicht gezeichnete Bausteine: ', 'Blocks not drawn: ')}{omitted.map(([k, n]) => `${k} (${n})`).join(', ')}</div>}
              {l.untrimmed > 0 && <div>{t(`${l.untrimmed} Bausteine sind ohne die vorgesehenen Ausschnitte gezeichnet.`, `${l.untrimmed} blocks are drawn without their cut-outs.`)}</div>}
            </div>}
          </section></div>
        </div>
    </Dialog>
  );
}
