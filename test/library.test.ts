import { describe, expect, it } from 'vitest';
import { solve } from '../src/core/engine';
import type { Kind } from '../src/core/model';
import { materialType, MATERIALS, objectColour, objectOf, objectOfPart, OBJECTS, objectType } from '../src/core/objects';
import { layoutSchematic } from '../src/core/schematic';
import { aciRgb, isColour, layerOf, nearestAci, readLibrary, rgbOf, SCHEMES, system, SYSTEMS, systemOf, usedSystems, type Library } from '../src/core/systems';
import { newProject } from '../src/core/template';
import { KIND } from '../src/i18n';
import { schematicDxf } from '../src/io/dxf';
import { exportIfc } from '../src/io/ifc';
import { dxf3d, meshes, obj } from '../src/io/mesh';
import { reportHtml } from '../src/io/report';
import { schematicSvg } from '../src/io/schematicSvg';
import { PARTS } from '../src/products/registry';

const project = newProject('Farben', 'de');
const sol = solve(project.design);
const withLib = (library: Library) => solve({ ...project.design, library });
/** IfcDistributionSystemEnum of IFC4. */
const ENUM = 'AIRCONDITIONING AUDIOVISUAL CHEMICAL CHILLEDWATER COMMUNICATION COMPRESSEDAIR CONDENSERWATER CONTROL CONVEYING DATA DISPOSAL DOMESTICCOLDWATER DOMESTICHOTWATER DRAINAGE EARTHING ELECTRICAL ELECTROACOUSTIC EXHAUST FIREPROTECTION FUEL GAS HAZARDOUS HEATING LIGHTING LIGHTNINGPROTECTION MUNICIPALSOLIDWASTE OIL OPERATIONAL POWERGENERATION RAINWATER REFRIGERATION SECURITY SEWAGE SIGNAL STORMWATER TELEPHONE TV VACUUM VENT VENTILATION WASTEWATER WATERSUPPLY USERDEFINED NOTDEFINED'.split(' ');
const hue = ([r, g, b]: number[]) => { const [a, z] = [Math.max(r!, g!, b!), Math.min(r!, g!, b!)]; const d = a - z; return d < 40 ? null : ((a === r ? (g! - b!) / d : a === g ? 2 + (b! - r!) / d : 4 + (r! - g!) / d) * 60 + 360) % 360; };

describe('system, object and material library', () => {
  it('is complete and has no doubles', () => {
    for (const list of [SYSTEMS.map((x) => x.id), SYSTEMS.map((x) => x.code), OBJECTS.map((x) => x.id), MATERIALS.map((x) => x.id)]) expect(new Set(list).size).toBe(list.length);
    for (const x of [...SYSTEMS, ...OBJECTS, ...MATERIALS]) { expect(isColour(x.colour), x.id).toBe(true); expect(x.name.every(Boolean)).toBe(true); }
    for (const x of SYSTEMS) { expect(ENUM, x.id).toContain(x.ifc); expect(layerOf(x)).toMatch(/^(PIPE|DUCT|CABLE)_[A-Z0-9_-]+$/); }
    for (const x of OBJECTS) expect(materialType(undefined, x.look).id).toBe(x.look);
    for (const k of Object.keys(KIND) as Kind[]) if (!['pipe', 'elbow', 'reducer', 'insulation', 'consumer'].includes(k)) expect(objectOf(project.design, { kind: k, circuit: null }), k).toBeDefined();
    for (const x of PARTS) expect(objectOfPart(x.no)).toBeDefined();
  });
  it('shows a similar colour on screen and in AutoCAD', () => {
    for (const x of SYSTEMS) {
      const [a, b] = [hue(rgbOf(x.colour)), hue(aciRgb(x.aci))];
      if (a === null || b === null) continue;
      const d = Math.abs(a - b);
      expect(Math.min(d, 360 - d), `${x.id} ${a} ${b}`).toBeLessThan(26);
    }
    expect(aciRgb(10)).toEqual([255, 0, 0]); expect(aciRgb(90)).toEqual([0, 255, 0]); expect(aciRgb(170)).toEqual([0, 0, 255]); expect(aciRgb(30)).toEqual([255, 128, 0]);
    expect(nearestAci('#ffff00')).toBe(2);
  });
  it('keeps supply red, return blue and gas yellow', () => {
    for (const x of SYSTEMS.filter((y) => y.trade === 'heat' && y.din === 1)) { const h = hue(rgbOf(x.colour))!; expect(x.dashed ? h > 195 && h < 240 : h < 18 || h > 330, x.id).toBe(true); }
    expect(hue(rgbOf(system(undefined, 'GAS').colour))).toBeGreaterThan(40);
    expect(system({ scheme: 'din' }, 'HZV').colour).toBe(system({ scheme: 'din' }, 'HZR').colour);
    expect(system({ scheme: 'din' }, 'GAS').stripe).toBeDefined();
    expect(system({ scheme: 'plain' }, 'FBV').colour).toBe(system(undefined, 'HZV').colour);
  });
  it('gives every pipe a system and changes no result', () => {
    for (const p of sol.net.pipes.values()) expect(systemOf(sol.design, p).dashed ?? false).toBe(p.side === 'r');
    for (const scheme of Object.keys(SCHEMES) as (keyof typeof SCHEMES)[]) {
      const other = withLib({ scheme, systems: { HZV: { colour: '#123456', code: 'VL' } }, objects: { pump: '#ff00ff' } });
      expect(other.hyd).toEqual(sol.hyd); expect(other.issues).toEqual(sol.issues); expect(other.geo).toEqual(sol.geo);
    }
  });
  it('uses the own colours and codes in all exports', () => {
    const used = usedSystems(sol.design, sol.net.pipes.values())[2]!;
    const s = withLib({ systems: { [used.id]: { colour: '#12ab34', code: 'Vörl 1' } }, objects: { pump: '#ff00ff' } });
    const dxf = schematicDxf(s, layoutSchematic(s), 'de');
    expect(dxf).toContain('PIPE_VOERL_1'); expect(dxf).toContain('DASHED');
    expect(schematicSvg(s, layoutSchematic(s), 'de')).toContain('#12ab34');
    expect(reportHtml(s, project, 'de', '')).toContain('Vörl 1');
    const list = meshes(s, (id) => id);
    expect(list.some((m) => m.layer === 'PIPE_VOERL_1' && m.rgb[1] === 0.671)).toBe(true);
    expect(obj(list)).toContain('1 0 1\n'); expect(dxf3d(s, list)).toContain('AXIS_VOERL_1');
    const ifc = exportIfc(s, project, 'de');
    expect(ifc).toContain('IFCCOLOURRGB($,0.070588,0.670588,0.203922)'); expect(ifc).toContain("'V\\X2\\00F6\\X0\\rl 1'"); expect(ifc).toContain('IFCRELASSOCIATESMATERIAL');
    expect(ifc).not.toContain('VDI Engineering Designer');
  });
  it('does not let damaged or hostile values through', () => {
    const bad = '"/><script>alert(1)</script>';
    const lib = { systems: { HZV: { colour: bad, code: bad } }, objects: { pump: bad }, materials: { steel: bad } } as Library;
    expect(system(lib, 'HZV').colour).toBe(system(undefined, 'HZV').colour);
    expect(objectColour(lib, objectType('pump'))).toBe(objectType('pump').colour);
    expect(isColour(materialType(lib, 'steel').colour)).toBe(true);
    const known = { objects: OBJECTS.map((x) => x.id), materials: MATERIALS.map((x) => x.id) };
    expect(readLibrary({ format: 'other' }, known)).toBeNull(); expect(readLibrary(null, known)).toBeNull();
    expect(readLibrary({ format: 'ved-library', library: { scheme: 'toString', systems: { HZV: { colour: '#00ff00' }, XX: {} }, objects: { pump: bad, buffer: '#010203' } } }, known)).toEqual({ systems: { HZV: { colour: '#00ff00' } }, objects: { buffer: '#010203' }, materials: {} });
    expect(reportHtml(withLib(lib), project, 'de', '')).not.toContain('<script>');
  });
});
