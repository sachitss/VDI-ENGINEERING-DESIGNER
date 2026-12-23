// Writes the neutral description of every standard part for tools/parts_step.py.
import { writeFileSync } from 'node:fs';
import { allParts, FAMILIES, flangedJoint, jointPrims } from '../src/parts/parts.ts';
import { GASKETS } from '../src/parts/data.ts';

const out = allParts().map(({ family, part }) => ({ family, ...part }));
const joints = [6, 10, 16, 40].flatMap((pn) => GASKETS.map(({ dn }) => {
  const p = pn as 6;
  const j = flangedJoint(dn, p);
  return {
    family: 'joint', id: `Flanschverbindung_DN${dn}_PN${pn}`, standard: 'EN 1092-1', designation: `Flanschverbindung DN ${dn} PN ${pn}`, dims: [],
    schematic: [], items: j.items.map((i) => ({ qty: i.qty, designation: i.part.designation, standard: i.part.standard })), prims: jointPrims(dn, p),
  };
}));
const names = Object.fromEntries(FAMILIES.flatMap((g) => g.items.map((i) => [i.id, i.de])));
writeFileSync(process.argv[2] ?? 'parts.json', JSON.stringify({ names, parts: [...out, ...joints] }));
console.log(`${out.length} parts, ${joints.length} joints`);
