import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { frameOf } from '../core/building';
import type { Solution } from '../core/engine';
import type { Vec3 } from '../core/geometry';
import type { Pose, Take } from '../core/walk';
import type { Vis } from './context';
import { buildScene } from './View3D';

/** Light of a rendering. The sun stands still during a film. */
export type Light = 'noon' | 'morning' | 'evening' | 'cloudy';
export interface StageOptions { light: Light; ground: boolean }
export const STAGE: StageOptions = { light: 'noon', ground: true };
const LIGHT: Record<Light, { sun: number; strength: number; colour: string; high: number; from: number; sky: [string, string]; fill: number }> = {
  noon: { sun: 1, strength: 2.6, colour: '#fff6e6', high: 52, from: 35, sky: ['#6ea7d8', '#e3eef5'], fill: 0.5 },
  morning: { sun: 1, strength: 2.5, colour: '#ffe3bd', high: 24, from: 75, sky: ['#86b3d9', '#fbead2'], fill: 0.45 },
  evening: { sun: 1, strength: 2.4, colour: '#ffcf9a', high: 16, from: -70, sky: ['#6d84ad', '#fbd3ae'], fill: 0.42 },
  cloudy: { sun: 0, strength: 0.5, colour: '#ffffff', high: 70, from: 20, sky: ['#b9c6cf', '#eceff1'], fill: 0.8 },
};

/** The rooms and the technical systems as a stage for still pictures and films. */
export class Stage {
  readonly gl: THREE.WebGLRenderer;
  readonly canvas = document.createElement('canvas');
  readonly camera = new THREE.PerspectiveCamera(58, 16 / 9, 0.05, 400);
  private scene = new THREE.Scene();
  private real: THREE.Group;
  private ghost: THREE.Group;
  private ground: THREE.Mesh;
  private sun = new THREE.DirectionalLight();
  /** Weak light without shadow from the other side, so that walls of one room differ in tone. */
  private fill = new THREE.DirectionalLight('#e8f0ff', 0.7);
  private lamp = new THREE.PointLight('#fff4e4', 0, 9, 1.2);
  private size: [number, number] = [0, 0];
  private open = '';
  readonly box: { min: Vec3; max: Vec3 };

  constructor(private sol: Solution, private vis: Vis, private o: StageOptions) {
    this.gl = new THREE.WebGLRenderer({ canvas: this.canvas, antialias: true, preserveDrawingBuffer: true, powerPreference: 'high-performance' });
    this.gl.shadowMap.enabled = true;
    this.gl.shadowMap.type = THREE.PCFShadowMap;
    this.gl.shadowMap.autoUpdate = false;
    this.gl.toneMapping = THREE.ACESFilmicToneMapping;
    this.gl.toneMappingExposure = 0.82;
    this.gl.setPixelRatio(1);
    const look: Vis = { ...vis, only: 'house', shade: 'plain', structure: true, cover: true, transparent: false, envelopes: false, ports: false, grid: false, gridBack: false, gridLeft: false, detail: vis.detail === 'envelope' ? 'coarse' : vis.detail };
    this.real = this.build(look, new Set());
    this.ghost = buildScene(sol, { ...look, cover: false }, '#24333a');
    this.ghost.visible = false;
    const all = new THREE.Box3().setFromObject(this.real);
    // Engine coordinates have z upwards, the scene has y upwards.
    this.box = { min: [all.min.x, all.min.z, all.min.y], max: [all.max.x, all.max.z, all.max.y] };
    const house = sol.design.building;
    const level = house ? frameOf(house).ground : all.min.y;
    this.ground = new THREE.Mesh(new THREE.CircleGeometry(150, 64).rotateX(-Math.PI / 2), new THREE.MeshStandardMaterial({ color: '#a3ae8f', roughness: 1 }));
    this.ground.position.y = level;
    this.ground.receiveShadow = true;
    const env = new THREE.PMREMGenerator(this.gl);
    this.scene.environment = env.fromScene(new RoomEnvironment(), 0.04).texture;
    env.dispose();
    this.sun.castShadow = true;
    this.sun.shadow.mapSize.setScalar(Math.min(4096, this.gl.capabilities.maxTextureSize));
    this.sun.shadow.bias = -0.0004;
    this.sun.shadow.normalBias = 0.03;
    this.scene.add(this.real, this.ghost, this.ground, this.sun, this.sun.target, this.lamp, this.fill, this.fill.target, new THREE.HemisphereLight('#ffffff', '#d8cfc2', 0.75));
    this.fill.position.set(-3, 2.2, 1.2);
    this.set(o);
  }

  private build(vis: Vis, open: Set<string>): THREE.Group {
    const g = buildScene(this.sol, vis, '#24333a', undefined, open);
    const lines: THREE.Object3D[] = [];
    g.traverse((x) => {
      if (x instanceof THREE.LineSegments || x instanceof THREE.Sprite) lines.push(x);
      if (!(x instanceof THREE.Mesh)) return;
      const m = x.material as THREE.MeshStandardMaterial;
      // Sunlight comes in through the windows.
      x.castShadow = !m.transparent;
      x.receiveShadow = true;
    });
    for (const l of lines) l.removeFromParent();
    return g;
  }

  set(o: StageOptions) {
    this.o = o;
    const l = LIGHT[o.light];
    const [a, h] = [THREE.MathUtils.degToRad(l.from), THREE.MathUtils.degToRad(l.high)];
    const { min, max } = this.box;
    const mid = new THREE.Vector3((min[0] + max[0]) / 2, (min[2] + max[2]) / 2, (min[1] + max[1]) / 2);
    const r = Math.hypot(max[0] - min[0], max[1] - min[1], max[2] - min[2]) / 2 + 1;
    // The front of the house lies towards +z.
    this.sun.position.copy(mid).add(new THREE.Vector3(Math.sin(a) * Math.cos(h), Math.sin(h), Math.cos(a) * Math.cos(h)).multiplyScalar(r * 3));
    this.sun.target.position.copy(mid);
    this.sun.color.set(l.colour);
    this.sun.intensity = l.strength;
    const c = this.sun.shadow.camera;
    [c.left, c.right, c.top, c.bottom, c.near, c.far] = [-r * 1.6, r * 1.6, r * 1.6, -r * 1.6, r, r * 6];
    c.updateProjectionMatrix();
    this.scene.environmentIntensity = l.fill;
    const sky = document.createElement('canvas');
    [sky.width, sky.height] = [4, 512];
    const x = sky.getContext('2d')!;
    const grad = x.createLinearGradient(0, 0, 0, 512);
    grad.addColorStop(0, l.sky[0]); grad.addColorStop(0.75, l.sky[1]); grad.addColorStop(1, l.sky[1]);
    x.fillStyle = grad;
    x.fillRect(0, 0, 4, 512);
    (this.scene.background as THREE.Texture | null)?.dispose();
    const t = new THREE.CanvasTexture(sky);
    t.colorSpace = THREE.SRGBColorSpace;
    this.scene.background = t;
    this.ground.visible = o.ground;
    this.gl.shadowMap.needsUpdate = true;
  }

  resize(w: number, h: number) {
    if (this.size[0] === w && this.size[1] === h) return;
    this.size = [w, h];
    this.gl.setSize(w, h, false);
    this.camera.aspect = w / h;
  }

  /** Doors of a take stand open, everything else stays as it is. */
  private doors(list: string[]) {
    const key = list.join();
    if (key === this.open) return;
    this.open = key;
    this.free(this.real);
    this.real.removeFromParent();
    this.real = this.build({ ...this.vis, only: 'house', shade: 'plain', structure: true, cover: true, transparent: false, envelopes: false, ports: false, grid: false, gridBack: false, gridLeft: false, detail: this.vis.detail === 'envelope' ? 'coarse' : this.vis.detail }, new Set(list));
    this.scene.add(this.real);
    this.gl.shadowMap.needsUpdate = true;
  }

  /** One picture. `take` tells what is shown: the house, or only its services. */
  draw(p: Pose, take: Pick<Take, 'kind' | 'doors'>, angle = take.kind === 'storey' ? 84 : 40) {
    this.doors(take.doors);
    const only = take.kind === 'services';
    if (this.ghost.visible !== only) { this.real.visible = !only; this.ghost.visible = only; this.gl.shadowMap.needsUpdate = true; }
    this.real.visible = !only;
    this.ground.visible = this.o.ground && !only;
    this.sun.castShadow = !only;
    const eye = new THREE.Vector3(p.eye[0], p.eye[2], p.eye[1]);
    const c = this.camera;
    // The angle counts across; narrow pictures keep the height.
    c.fov = THREE.MathUtils.radToDeg(2 * Math.atan(Math.tan(THREE.MathUtils.degToRad(angle) / 2) / Math.max(1, c.aspect) * 1.2));
    c.near = take.kind === 'storey' ? 0.04 : 0.5;
    c.updateProjectionMatrix();
    c.position.copy(eye);
    c.lookAt(eye.clone().add(new THREE.Vector3(Math.cos(p.yaw) * Math.cos(p.pitch), Math.sin(p.pitch), Math.sin(p.yaw) * Math.cos(p.pitch))));
    // Rooms without sun get a soft light at the camera.
    this.lamp.position.copy(eye).add(new THREE.Vector3(0, 0.35, 0));
    this.lamp.intensity = take.kind === 'storey' ? 2 : 0;
    this.gl.render(this.scene, c);
  }

  private free(g: THREE.Object3D) { g.traverse((x) => { if ((x instanceof THREE.Mesh || x instanceof THREE.LineSegments) && !x.userData.shared) { x.geometry.dispose(); for (const m of [x.material].flat() as THREE.Material[]) m.dispose(); } }); }
  dispose() {
    this.free(this.real); this.free(this.ghost);
    this.scene.environment?.dispose();
    (this.scene.background as THREE.Texture | null)?.dispose();
    this.gl.dispose();
    this.gl.forceContextLoss();
  }
}
