import * as THREE from 'three';
import type { View3 } from '../io/pdf';
import { netOf, type Part3 } from '../io/u3d';

/** Picture of the model from the camera of a PDF view, on white, as PNG. Null when the graphics card gives no picture. */
export function poster(parts: Part3[], v: View3, width: number, height: number): string | null {
  const canvas = document.createElement('canvas');
  let gl: THREE.WebGLRenderer;
  try { gl = new THREE.WebGLRenderer({ canvas, antialias: true, preserveDrawingBuffer: true }); } catch { return null; }
  const trash: { dispose(): void }[] = [];
  try {
    const top = Math.min(4096, gl.capabilities.maxTextureSize);
    const k = Math.min(1, top / width, top / height);
    const [w, h] = [Math.round(width * k), Math.round(height * k)];
    gl.setPixelRatio(1);
    gl.setSize(w, h, false);
    gl.setClearColor('#ffffff');
    const scene = new THREE.Scene();
    // Metres: the depth buffer has too few steps for a house in millimetres.
    const root = new THREE.Group();
    root.scale.setScalar(0.001);
    scene.add(root, new THREE.HemisphereLight('#ffffff', '#b9c4c9', 2.1));
    const eye = new THREE.Vector3(...v.eye).multiplyScalar(0.001);
    const aim = new THREE.Vector3(...v.target).multiplyScalar(0.001);
    const far = eye.distanceTo(aim);
    const camera = new THREE.PerspectiveCamera(v.angle, w / h, far / 50, far * 4);
    // The angle belongs to the shorter side, three.js counts it upright.
    if (w < h) camera.fov = (2 * Math.atan(Math.tan((v.angle * Math.PI) / 360) * (h / w)) * 180) / Math.PI;
    camera.up.set(...v.up);
    camera.position.copy(eye);
    camera.lookAt(aim);
    camera.updateProjectionMatrix();
    const sun = new THREE.DirectionalLight('#ffffff', 1.7);
    sun.position.copy(eye).add(new THREE.Vector3(-far * 0.3, 0, far * 0.6));
    sun.target.position.copy(aim);
    scene.add(sun, sun.target);
    const hidden = new Set(v.hidden ?? []);
    const [faces, lines] = [v.look !== 'wire', v.look !== 'solid'];
    const pen = new THREE.LineBasicMaterial({ color: '#37474f', transparent: true, opacity: v.look === 'wire' || v.look === 'drawing' ? 0.9 : 0.45 });
    trash.push(pen);
    for (const p of parts) {
      if (hidden.has(p.name)) continue;
      const net = netOf(p.solids);
      const g = new THREE.BufferGeometry();
      const pos = new Float32Array(net.faces.length * 9);
      const nor = new Float32Array(net.faces.length * 9);
      net.faces.forEach((f, i) => { for (let c = 0; c < 3; c++) { pos.set(net.positions[f.p[c]!]!, i * 9 + c * 3); nor.set(net.normals[f.n[c]!]!, i * 9 + c * 3); } });
      g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
      g.setAttribute('normal', new THREE.BufferAttribute(nor, 3));
      trash.push(g);
      const opacity = v.look === 'glass' ? Math.min(p.opacity, 0.5) : v.look === 'drawing' ? 1 : p.opacity;
      if (faces) {
        const [r, q, b] = v.look === 'drawing' ? [1, 1, 1] : p.rgb;
        const colour = new THREE.Color().setRGB(r, q, b, THREE.SRGBColorSpace);
        const m = v.look === 'drawing' ? new THREE.MeshBasicMaterial({ color: colour, side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: 1, polygonOffsetUnits: 1 })
          : new THREE.MeshLambertMaterial({ color: colour, side: THREE.DoubleSide, transparent: opacity < 1, opacity, depthWrite: opacity >= 1, polygonOffset: true, polygonOffsetFactor: 1, polygonOffsetUnits: 1 });
        trash.push(m);
        const mesh = new THREE.Mesh(g, m);
        mesh.renderOrder = opacity < 1 ? 1 : 0;
        root.add(mesh);
      }
      if (lines || opacity < 1) { const e = new THREE.EdgesGeometry(g, 35); trash.push(e); root.add(new THREE.LineSegments(e, pen)); }
    }
    gl.render(scene, camera);
    return canvas.toDataURL('image/png');
  } catch { return null; } finally {
    for (const x of trash) x.dispose();
    gl.dispose();
    gl.forceContextLoss();
  }
}
