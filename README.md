# VDI Engineering Designer

Design tool for building services that works with real VDI 3805 manufacturer products.
Version 0.2 covers the first system: heating distributors (Verteiler) with plant room, from product selection to calculation, 3D, clash check, IFC and bill of materials. The interface is in German and English.

Products come from the **VDI DMS Kit** (MS Access). The kit imports, stores and maintains the catalogues; this application opens its database read-only.

## Run it

`npm install`, then

| Command | Result |
|---|---|
| `npm run dev` | development server |
| `npm run build` | `dist/index.html`, one file that opens by double-click, without a server or internet |
| `npm test` | automated tests |
| `KIT_DB=<path to .accdb> npm test` | also compares the product reader with a real kit database |

## Work with it

1. **System**: set generator, decoupling, circuits, consumers, pipe rules and room. The network, sizes, schematic and 3D model follow at once.
2. **Products**: open `VDI_Backend.accdb` or a project database (`VDI_DMS\Projekte\…`). Select a component in the schematic, then assign a product. Its kvs, size, temperature limit and dimensions replace the estimates.
3. **Components**: drag a component onto a pipe, or select one and drag, delete or relabel it.
4. **Checks**: every finding links to the component and says what to do. Nothing is changed automatically.
5. **Revisions** freeze a state; **Product changes** compares assigned products with the opened database and waits for your approval.
6. **Export**: report, IFC4, DXF, SVG, CSV, project file.
7. **Level of detail**: ribbon, group VDI 3805. *Coarse* (Grob, key G) draws record 970.02 of the manufacturer, *Fine* (Fein, key D) record 970.03, *Symbol* simplified bodies. If a manufacturer supplies only one level, that one is shown and counted above the 3D view. Products assigned before version 0.2 carry no geometry; assign them again.

Geometry limits: blocks whose size comes from a manufacturer formula and some transition pieces are not drawn, and cut-outs are not applied. The product view lists what is missing. The detailed shapes are for display; clash detection and IFC still use the envelopes.

## Limits of this version

- Results are preliminary engineering values and do not replace a review by a qualified engineer. No standard certifies this software.
- Water only. Losses of elbows, tees and unassigned fittings use generic ζ values and are marked as estimates.
- Pump curves are not in the kit's tables, so a pump product is not checked against the duty point. The required flow and head are shown.
- Components without a product have standard or placeholder dimensions; the clash check says how many.
- Angle valves and other shapes without two opposite connections get no installed length from the database.
- Other disciplines (ventilation, sanitary, cooling, electrical, fire protection) are planned, see [docs/architecture.md](docs/architecture.md).

Do not commit kit databases, VDI 3805 catalogues or guideline texts here; `.gitignore` excludes them.
