# Architecture

## Principle

A project stores only the **design**: inputs, component order and assigned products. Everything else (network, sizes, flows, geometry, losses, findings, bill of materials) is derived from it by pure functions. Schematic, 3D, IFC and lists therefore always describe the same system, and undo or a restored revision is exact.

```
VDI DMS Kit (.accdb) ──read-only──► products ──copy of one product──► design
design ► network ► flows ► sizes ► geometry ► hydraulics ► clashes ► checks
                                   └► schematic, 3D, IFC, DXF, report, lists
```

| Engine | Code |
|---|---|
| Data | `src/products/` (kit reader, field mapping, change comparison), `src/store/` (projects in the browser) |
| Component | `src/core/model.ts`, `schematic.ts` (symbols), `pipes.ts` (pipe tables) |
| System | `src/core/network.ts`, `template.ts`, `edit.ts` |
| Calculation | `src/core/flows.ts`, `sizing.ts`, `hydraulics.ts`, `fluid.ts` |
| 3D/BIM | `src/core/geometry.ts`, `clash.ts`, `src/io/ifc.ts`, `dxf.ts` |
| Documentation | `src/core/bom.ts`, `src/io/report.ts` |

`src/core` and `src/io` do not depend on the interface and can move to a server or a plug-in unchanged.

## Product data from MS Access

The kit owns import, product database and maintenance. This application reads the back-end file in a browser worker with `mdb-reader`; nothing is written, uploaded or stored apart from the products assigned to a project.

| Kit table | Use |
|---|---|
| `T_Hersteller`, `T_Import`, `T_Produkt` | manufacturer, source file, edition, data date, record version, status, QA |
| `T_Variante` | orderable size, article number, EAN, geometry index |
| `T_VDI_Daten` | technical fields by `Satzart`, `Feld_Nr`, name, value, unit; sorted by `Satz_Pos`, otherwise `VDI_Daten_ID`, as in the kit |
| `T_Geometry`, `T_Geometry_Object` | connection points (970.01) and envelope: installed length, body width, reach of the handle or actuator; shapes of records 970.02 (coarse) and 970.03 (fine), resolved in `src/products/bodies.ts`, drawn by `src/ui/solids.ts` |

Rules:

- **Mapping by name and unit.** `src/products/map.ts` uses the field names that the kit's own `T_VDI_Felddefinition` supplies. A field with another name or unit is ignored. The VDI code (e.g. `700-F06`) stays with each value.
- **No replacement values.** `0` counts as "not stated". Unreadable values are counted and shown, not guessed.
- **Variants without link.** For part 17 and manually entered data the kit does not link fields to `T_Variante`. Each record 700 is then one variant; its article comes from records 800/810, where digits 46 to 50 of the TGA number are the index of record 700.
- **Component type from the manufacturer's text.** Doubtful products (e.g. differential pressure regulators) get no type and appear only when the type filter is off.
- **Kit status counts.** Blocked or outdated products and products with QA "RED" raise a finding.
- **Copies in projects.** An assigned product is copied into the project. A changed database is only reported; you accept each change.

**Main database** (`src/products/catalogue.ts`): a compressed read-only copy of what the designer needs from several kit databases. Every database stays a part of its own with its own field names and geometry; shapes and technical data are unpacked only for the product that is looked at. It is a copy for reading: import and maintenance stay in the kit, and a changed kit database is added again and replaces its part.

**Product groups** (`PRODUCT_GROUPS` in `src/products/registry.ts`, `src/ui/useCatalogue.ts`): the header of each part lists its catalogues, so the application knows the contents without unpacking them. Only databases with a group that the project has chosen (`Project.groups`) are unpacked. This works best if every kit database holds one group; mixed databases also work, their other products are left out of the lists.

Limits: the whole file is loaded into memory, so large databases need a 64-bit browser with enough memory. Password-protected databases are refused. Saved Access queries are not used.

`src/products/nominal.ts` completes DN and PN after reading. Stored main catalogues carry a reading number in their header and are completed once when that number goes up.

## Connection logic

Components have named ports (`in`, `out`, `a`, `b`, `mid`); a pipe joins exactly two ports and its direction is the design flow. IDs are built from circuit and component (`c1.s.pump`), so assignments survive any recalculation. A component dropped on a pipe is inserted into the chain at that point. Mixing valve and bypass tee are joined by the bypass automatically; missing bypass, wrong order or reversed direction are findings, not silent repairs.

Objects that are neither plant nor house (stairs, pipes between free products, electrical and garage parts, doors and windows) are `Extra` objects (`src/core/extra.ts`): one list from the solver that plan, 3D, clash test, bill of materials, IFC, DXF and meshes all read. `src/core/links.ts` lays the pipes of the *Connect* command.

## Calculation

| Quantity | Method |
|---|---|
| Density | Kell |
| Mixing ratio, decoupler, return temperatures | energy and mass balance |
| Pipe size | smallest size within friction and velocity limits |
| Pipe friction | Darcy-Weisbach with Colebrook-White |
| Valves | kv law with catalogue or entered kvs |
| Fittings | generic ζ, marked as estimate |
| Pump head | least favourable loop; shown as ">" while a loss is missing |
| Balancing | excess pressure per consumer and required kv, direct or reverse return |
| Valve authority | valve loss against the loss of the variable-flow section |
| Own positions | `Design.places`: centre and quarter turns of a component that the engineer moved. The layout runs first, `src/core/place.ts` then sets these components down and lays their pipes. The network and the flows do not change |
| Doors and windows | `src/core/openings.ts`: opening and free area on both sides, for a building and for a plain room |
| Sun and layout | `src/core/sun.ts` (position of the sun, irradiation of planes, best plane), `src/core/layout.ts` (laying on a slope, shade by ray tests), `src/core/strings.ts` (PV strings). Pure functions, the laying returns a new design |
| Clean-up | `src/core/purge.ts` finds what a project carries without using it and removes only the chosen entries. Entries without an object never change a result; everything else needs a decision |
| Roof | `src/core/roof.ts`: the space below a few inclined planes. Members are upright prisms between two planes, cut by the neighbouring slopes. `src/core/solid.ts` holds convex bodies, their distance and penetration |
| Clashes | distance of insulated cylinders and boxes, hard clash or clearance |

Each number carries its origin: input, catalogue, calculated, estimate or missing.

## Phases

1. **Done:** architecture, kit connection, heating distributor end to end.
2. Pump curves (needs a table in the kit), actuators and accessories per valve, radiators from part 6 as consumers, detailed product geometry in IFC and clash detection.
3. Cooling and glycol, storage tanks, domestic hot water stations, further templates.
4. Ventilation with parts 5, 7, 16 and 35; sanitary with part 17.
5. IFC import and building context, multi-user projects, Revit and AutoCAD through the kit's plug-ins.
6. Electrical and fire protection systems, project approval workflow.

## Pipes and product connections

`src/core/joints.ts` turns the connections of a product (record 970.01) into places in the room. `geometry.ts` lays the plant first and then runs the pipes to the generator's own connections, leaving 0.3 m beside and behind it. Pipes laid with *Connect* move to the most similar connection when a product changes and never disappear. `test/joints.test.ts` checks that every pipe ends where the product has its connection.

A building with `unheated` set, no heating circuit and no plant room is solved as usual, but the solution carries an empty network, so no plant is drawn, listed, exported or reported. A plant room or a circuit brings it back.
