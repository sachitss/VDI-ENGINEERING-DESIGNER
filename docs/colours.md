# System, object and material library

Code: `src/core/systems.ts` (64 systems), `src/core/objects.ts` (44 part types, 15 materials), `src/ui/Library.tsx`.
Own colours and codes are stored in the project as `design.library`, only where they differ from the delivered values. They never enter a calculation.

## Where the colours come from

| Subject | Basis | Status |
|---|---|---|
| Heating, cooling | Usual German drawing colours: supply red and solid, return blue and dashed. AutoCAD numbers follow the public CAD rules of German building authorities (Bavaria VHF, Saxony SIB, Rhineland-Palatinate LBB). | The authorities differ from each other. The shades per type of circuit are a choice of this program. |
| Marking by medium | DIN 2403, groups 0 to 9 with their RAL colours. A heating pipe is water, so supply and return are both green. | Taken from public tables, not from the text of the standard. RAL colours on a screen are approximations. |
| Drinking water | Cold green, hot red, circulation violet. | Trade press on DIN 2403. |
| Gas | Yellow; in DIN 2403 yellow with red. | as above |
| Air | Outdoor green, extract yellow, exhaust brown, recirculated and mixed orange. | Public summaries of DIN EN 12792 / DIN EN 16798-3. Supply air has several colours by treatment there; blue is used here. |
| Medical gases | Oxygen white, nitrous oxide blue, air white and black, vacuum yellow, carbon dioxide grey. | Tables of manufacturers and of EIGA Doc 177 (EN 1089-3, cylinders). No common colour was found for anaesthetic gas scavenging; violet is a choice of this program. |
| Electrical | Orange, red, blue and green shades close to the layer list of BLB NRW; protective conductor green and yellow. | No standard sets colours of cable routes. |
| Objects, materials | Choice of this program for readable pictures. | The material of a part type is only its look, not a statement about a product. |

A drawing colour does not replace the marking of the pipe on site.

## Rules

- A pipe gets its system from its circuit and side (`systemId`). It is not entered by hand.
- Layers: `PIPE_<code>`, `DUCT_<code>`, `CABLE_<code>`; pipe axes in the 3D DXF `AXIS_<code>`. DXF R12 knows colour numbers only, so an own colour gets the nearest AutoCAD number.
- IFC: one `IfcDistributionSystem` per circuit and one per system of the library, surface colours, `VED_System` property set and the pipe material.
- Values from project or library files are checked before use, because they end up in SVG and HTML.
