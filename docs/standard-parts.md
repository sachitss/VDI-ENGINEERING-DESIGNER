# Standard parts

`parts.html` is a library of DIN/EN/ISO standard parts: choose a part and a size, see it in 3D, read its dimensions, save it as STL or CSV. `npm run build:parts` writes it as one file to `dist-parts/`.

| Group | Parts | Sizes |
|---|---|---|
| Flanges | welding neck EN 1092-1 type 11 B1, blind type 05 B1, gasket EN 1514-1 IBC, complete bolted joint | DN 15–300, PN 6/10/16/40 (blind PN 40 to DN 150) |
| Reducers | EN 10253-2 (DIN 2616), concentric and eccentric | DN 20–300 |
| Valves | gate EN 558-14, globe, check and Y-strainer EN 558-1, ball EN 558-27, wafer butterfly EN 558-20 | DN 15–300, depending on type |
| Fasteners | ISO 4014/4017 or DIN 931/933, ISO 4762, DIN 976-1, ISO 4032 or DIN 934, ISO 7089 | M8–M30 (ISO 4762: M5–M24) |

## How it is built

| File | Content |
|---|---|
| `src/parts/data.ts` | dimension tables, numbers only |
| `src/parts/parts.ts` | each part as a neutral list of solids; `flangedJoint()` selects gasket, bolts, nuts and washers |
| `src/parts/mesh.ts` | solids to triangles for view and STL |
| `tools/parts_step.py` | the same solids to STEP with CadQuery/OpenCascade |

```
node tools/export_parts.ts parts.json
pip install cadquery
python tools/parts_step.py parts.json out/
```

`flangedJoint(dn, pn, options)` has no interface or 3D dependency. The bill of materials can call it for each flanged connection.

Bolt length = both flange thicknesses + gasket + washers (upper limit) + nut + one thread pitch, rounded up to the next preferred length. Strength, preload and tightening torque are not calculated.

## Origin of the dimensions

Nothing was compared with the original standards, which are sold by DIN Media. Every table was compiled from public tables of manufacturers and dealers.

| Table | Source | Second source |
|---|---|---|
| Flanges PN 10, 16, 40 | wermac.org | K, L and n for PN 16 with hug-technik.com and k-vt.de |
| Flanges PN 6 | projectmaterials.com | D, K, L, n with k-vt.de, savoypipinginc.com, hug-technik.com |
| Blind flange thickness | projectmaterials.com, alleima.com | PN 16 in both |
| Gaskets | Weinmann & Schanz data sheet | outside diameter against bolt circle minus bolt, by test |
| Reducer lengths | butting.com | steeltube.sk up to DN 100 |
| Face-to-face, series 1, 14, 20 | — | KSB product data (series 1 and 20 to DN 300, 14 to DN 200), AVK (series 14 to DN 300) |
| Face-to-face, series 27 | barthel-armaturen.de | — |
| Bolts, nuts, washers, ISO | bd_warehouse (Apache-2.0) | bolts: westfieldfasteners.co.uk, wermac.org; washers M16, M20, M27: keller-kalmbach.de |
| DIN 934 nuts | westfieldfasteners.co.uk | — |
| ISO 4762 screws | fasten.it | bd_warehouse |

Two length ranges differ from bd_warehouse: ISO 4762 M20 (here 30–200 mm, there 16–100) and ISO 4017 M27 (here from 55 mm, there from 50).

DN 65 PN 16 has 8 bolts here; flanges with 4 bolts are also in use.

## Simplifications

- Threads are cylinders of nominal diameter. Fillet radii are not modelled.
- Reducers have a straight cone between two short cylindrical ends. Wall thicknesses are normal pipe walls.
- For valves only face-to-face length and flange connection come from standards. Body, bonnet, handwheel and lever are schematic; use the manufacturer's VDI 3805 product for clearances.
