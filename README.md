# VDI 3805 BIM Engineering Designer

Powered by BIMDAS. Formerly "VDI Engineering Designer".

Design tool for building services that works with real VDI 3805 manufacturer products.
It covers heating distributors (Verteiler) in a plant room and, since version 0.7, the heating of a whole house: floor plans, floor heating, radiators, automatic pipe routes, valves and controls, 3D, clash check, IFC, CAD exports and bill of materials. The interface is in German and English. Every pipe belongs to a system with its own code and colour; see [docs/colours.md](docs/colours.md) for the library of systems, part types and materials.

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
3. **Insert** (ribbon, key I): one button per VDI 3805 part, grouped by discipline. Pick manufacturer, range and variant, then place it: valves and pumps on a pipe of the schematic (or click a component of the same kind to give it the product), generators as the plant's generator, everything else free in the room. R turns a product, Esc ends placing. Free products appear in 3D, plan, bill of materials, IFC and clash check; they are not connected to pipes and not calculated. Parts missing in the opened database are greyed out. The ribbon tab *VDI 3805* offers the same browser narrowed by manufacturer, catalogue file and part; the product search on the left uses the same selection.
4. **Modify** (ribbon): works on free products and, since version 0.11, on every single component of the plant. A component is moved, turned (R) or tilted (K) by itself; its pipes are laid again along the axes, around other parts where a simple way exists, and the new length and elbows go into the calculation. “Automatic position” gives it back to the layout. Select all is Ctrl+A. Click selects, Ctrl+click adds, dragging moves with snapping to objects, walls or a grid; window selection, point to point, by distance, arrow keys. Align with the first selected object, equal spacing, array (rows, columns, layers, circle), mirroring of place and direction. Groups can hold subgroups; a bundle is a fixed unit and becomes one IfcElementAssembly in IFC. The mirror tool takes its line from two clicks in the drawing. Plant components can be selected and grouped, also with Ctrl+click or a window (Shift+drag) in the schematic. A bundle holds free products only.
5. **Components**: drag a component onto a pipe, or select one and drag, delete or relabel it.
6. **Checks**: every finding links to the component and says what to do. Nothing is changed automatically.
7. **Revisions** freeze a state; **Product changes** compares assigned products with the opened database and waits for your approval.
8. **Export**: report, IFC4, DXF, SVG, CSV, project file.
9. **Level of detail**: ribbon, group VDI 3805. *Coarse* (Grob, key G) draws record 970.02 of the manufacturer, *Fine* (Fein, key D) record 970.03, *Symbol* simplified bodies. If a manufacturer supplies only one level, that one is shown and counted above the 3D view. Products assigned before version 0.2 carry no geometry; assign them again.
10. **Colour theme**: light, dark or like the system, in the ribbon under View and Settings. Reports and drawings stay light.
11. **Auto save and backup** (ribbon Home, or the save state in the title bar): every change is stored in the browser. When something has changed, a copy is made every 10 minutes (adjustable); 20 copies per project and one per day for 14 days are kept, copies made by hand until you delete them. In Edge and Chrome copies can also go to a folder. All projects can be moved to another computer in one archive file.
12. **Measure** (ribbon): point to point or object to object, also to walls and the floor; dimensions stay in the project and follow their objects. *Fixed distance* places the selection at a given distance from the first object or a wall. Measuring grid on floor and walls, envelopes, and clear spaces from VDI 3805 records 970.11 to 970.14 or entered by hand.
13. **Clash test**: doors and windows (since 0.11: a body in the opening is a hard clash, a body in the free area in front of it is reported; depths are adjustable planning values), hard (overlap, with tolerance), soft (minimum distance) and clear space, each can be switched off; pairs can have their own distance. The settings change only the test, never the plant. It works on envelopes, not on the exact shape.
14. **Display and orbit**: icons in every 3D view for shaded, shaded with edges, wireframe, facets, outlines and hidden line; orbit turns any view, also the plan, and never moves products.
15. **Panels**: the left, right and bottom panels and their sections fold; the state is kept in the browser.
16. **Building** (ribbon): *New house* starts with four storeys. Drag rooms on the floor plan, place doors, windows, radiators, floor heating zones, manifold, tank, riser shaft, outdoor unit and appliances. Pipes find their way by themselves: below the ceiling in the plant storey, in the floor build-up on the others, risers in the shaft. *Add what is missing* adds the usual valves, safety parts, actuators, sensors and controllers and lists them; it never changes what exists.
    **Roof and solar** (ribbon, since 0.12): flat, mono-pitch, gable, hip, half-hip, tent and mansard roof with rafters, purlins, plates, collars, posts and covering. Photovoltaic fields and solar thermal collectors (own sizes or VDI 3805 part 19), roof windows, chimneys and vents are placed and moved in the roof plan. The clash test also covers the roof: structure and covering against everything else, panels against windows, chimneys and each other, and the distance of panels to the roof edge. It can be switched off.
    **Solar planning** (since 0.13): location by latitude and longitude in both hemispheres, path of the sun, best tilt and direction, light on every slope compared with the best plane. Automatic layout on every roof type for PV modules and collectors with edge distance, distance to chimneys and roof windows, rows on flat roofs without shade on the shortest day of the hemisphere, and single places that can be left out. Shade of chimneys and rows per module, estimated PV yield, and PV strings from the entered voltages of module and inverter.
    **Solar circuit** (since 0.16): "Connect to tank" lays supply and return from the collectors through the roof and the shaft to a solar station and the hot water tank. Glycol 0/30/40/50 %, flow per m², automatic nominal size, friction and elbows calculated; losses of collector, coil and station come from data sheets, and the head stays a minimum until they are entered. It is a circuit of its own beside the heating hydraulics
    **Stairs** (tab Building, since 0.15): stair types with steps, rise, going and width from the storey height, opening in the slab, headroom and clash test, drawn in plan, 3D, DXF and IFC. Sizes are compared with usual planning values; no structural calculation.
    **Electrical and automation** (since 0.16): 54 kinds of parts for power, automation, security, data and garage. "Equip rooms" sets starting quantities per room use; circuits, cable routes, conductor size and voltage drop, data points, functions, camera storage and PoE budget follow from the parts. Tables, CSV, plan, 3D, IFC and DXF.
    **Modular doors and windows** (since 0.16): 10 types of doors and gates and 6 types of windows with width, height, sill, hinge side, required fire and burglary class, U value and sun protection, a numbered list with CSV export, and IfcDoor/IfcWindow. The clash test knows the leaf, the sliding leaf and the way a garage door leaves the room.
    **Services** (since 0.24, `src/core/services.ts`): air ducts, sprinkler and water pipes, cable trays and busways as runs with system, size and height. Automatic layout along the corridor and in the shaft, drawing by hand, trapeze hangers per trade that avoid every other part, pipe labels with flow direction, wall and slab passages, lists, clash test with the effect of the tolerance, IFC and CAD export.
    **Office building** (since 0.24, `src/core/office.ts`): a new project with underground parking, ground floor and up to twelve upper floors with 24 offices each, heat pump cascade, floor heating, radiators and all services.
    **Equipment on the roof** (since 0.24, `src/core/roofPlant.ts`, `roofWay.ts`): heat pump outdoor units, a second air handling unit at the shaft head, PV and collectors on a flat roof, with frames, roof supports, walkways, pipes and ducts through the shaft, and clash test. Loads, wind, noise and lightning protection are not calculated.
    **HVAC and room AC** (since 0.24, `src/core/roomAc.ts`): indoor units sized by area and use of each room, room controllers, refrigerant and condensate pipes, one outdoor unit per storey. Loads per m² are own starting values; no cooling load calculation after VDI 2078.
    **Cable tray systems** (since 0.24, `src/core/trays.ts`): perforated tray, ladder, mesh and trunking, sizes, risers, and how full each tray gets with the cables of the project.
    **Fire safety** (since 0.24, `src/core/fireSafety.ts`): fire compartments, escape routes with their lengths, exit signs, emergency lights, alarm parts, extinguishers, door ratings, fire dampers and fire stops. Limits can be changed; this does not replace a fire protection concept.
    **Garage** (since 0.16): four sizes as a new project without heating, garage parts, and a check of the parking space.
17. **Summary**: project overview, points to remember, potential error sources and next steps, all taken from the current design; also part of the report.
18. **CAD**: floor plans as DXF and SVG, the model as 3D DXF, STL, OBJ and IFC4 with storeys, rooms, walls and field devices. Since 0.23 floor plans, schematic and 3D model are also written as DWG (AutoCAD 2000 format, checked with AutoCAD 2027).
    **Connect** (right mouse button with two or more objects selected, since 0.15): lays pipes between the selected products, or from a product to the plant, using the connections in the catalogue, stated flow directions, and branches on the pipes of the plant. The pipes avoid other parts where a simple way exists, follow moved products, and are clash tested, listed and exported. They are not part of the hydraulic calculation. Connections and sizes that no data state are marked as assumed. Ctrl + right mouse button adds or removes an object from the selection. *Select similar* takes every object of the same type on all storeys; *More selection* narrows it to the same product or size.

    **Curves and operation** (since 0.19, `src/core/curves.ts`): heating curve with slope, level and limits, part-load operation of pump and mixing valve, valve characteristics with authority, presettings from VDI 3805 record 710.01, Kvs diagram, and an adjustable differential pressure relief valve. Starting values are marked; the design point never changes by itself.

    **Clear areas** (since 0.18): one switch for each kind (service, mounting, maintenance, delivery, product, own, doors and windows, stairs) in the tab View and in the right-click menu. Spaces of the manufacturer come from the VDI 3805 records 970.11 to 970.14. Own distances have a purpose, one entry for each, and *Areas for devices* (since 0.18.1) enters them for many devices at once; its starting values come from no manufacturer and no standard.

    **Windows** (since 0.15): every window moves by its title bar. The product windows leave the project usable, can be resized and can stand in a window of their own, also on another monitor (*Own window*, or drag them out of the program).

    **Pipes at products** (since 0.15): pipes end at the connections of the catalogue, also at generators and at the third connection of mixing valves. The catalogue names inlets and outlets but not what flows; with several of them the generator asks for a check, and supply and return are chosen in the properties. Products of another DN are drawn with reducers.
19. **Right mouse button** in the schematic, the floor plan and 3D: assign or replace the product (key T), change the type of a component, level of detail, view direction, visual style, zoom. In 3D a drag with the right button still moves the picture. A type can only be changed while no product is assigned.
20. **Main database** (ribbon Insert or VDI 3805): joins several kit databases into one product selection. Access stops at 2 GB per file, so the kit spreads large catalogues over several databases; here they are searched together. Add `.accdb` files or a `.vedcat` file; it stays in the browser for the next start and can be saved as a `.vedcat` file. A catalogue held by several databases counts once.
21. **Product groups** (in the *Main database* dialog): ten groups by VDI 3805 part, such as radiators, pumps or pipes. Each project loads only the groups that are ticked, which saves memory and shortens every search. Groups with assigned products stay on; a click on a part in the ribbon switches its group on. The groups of a project can be saved as a smaller `.vedcat` file.

Radiators (part 6) are mostly described by formulas; they are inserted as a box from the stated height, depth and the length you choose.

Geometry limits: blocks whose size comes from a manufacturer formula and some transition pieces are not drawn, and cut-outs are not applied. The product view lists what is missing. The detailed shapes are for display; clash detection and IFC still use the envelopes.

- **Clean up project** (tabs Home and Import / Export): lists values, positions, dimensions, groups and colour entries that belong to nothing any more, and separately objects that are probably not wanted (duplicates, doors without a wall, appliances outside the rooms, circuits without consumers, empty storeys above the house, older revisions without approval). Nothing is removed until it is ticked. A backup is made first where the browser can store one; approved revisions and the latest one always stay. It also names open points for the data exchange, such as room names used twice.

## Windows setup

`desktop/` wraps the built single file in its own window (Electron) and makes a setup file for one user, without administrator rights: `npm ci && npm run build`, then in `desktop/` `npm ci && npm run installer` (needs `makensis`). The setup file is not signed, so Windows shows a warning. The workflow "Windows setup" builds it on Windows, installs it, opens a project, restarts the program and removes it again; it runs only when started by hand.

## Limits of this version

- Results are preliminary engineering values and do not replace a review by a qualified engineer. No standard certifies this software.
- Water only. Losses of elbows, tees and unassigned fittings use generic ζ values and are marked as estimates.
- Pump curves are not in the kit's tables, so a pump product is not checked against the duty point. The required flow and head are shown.
- Components without a product have standard or placeholder dimensions; the clash check says how many.
- Angle valves and other shapes without two opposite connections get no installed length from the database.
- Heat demand of a room is area times an entered value, not a heat load calculation to EN 12831. The output of a radiator at the chosen temperature is not checked.
- Roof: timber sizes and spacings are starting values and no structural calculation. One roof covers the whole house; dormers and L-shaped roofs are not modelled.
- Solar: module sizes are starting values unless a product is assigned. The PV yield is an estimate from a monthly model (isotropic sky, Erbs diffuse share); without entered climate data it assumes a clearness index of 0.45 everywhere. Hills, trees and neighbouring houses are not included. The heat yield of collectors is not calculated. Solar heat is not part of the heat balance, and no PV cable is routed.
- Solar circuit: connection points at collector and tank are assumed, the station is a starting size. Expansion vessel, stagnation, balancing between fields and the yield in the heat balance are not calculated. Glycol values come from CoolProp (INCOMP::MPG), not from a product.
- Electrical planning is a preliminary design: no short-circuit calculation, selectivity, earthing, lightning protection or shutdown times. Loads and starting quantities are own planning values. An electrician has to check it.
- Doors, windows and garages use own starting sizes, no manufacturer data. Fire and burglary classes are requirements that the user enters, not proof. The parking space follows the German model garage regulation and the window area § 47 of the model building code; the rules of the state count.
- The house outline is one rectangle, so a garage attached outside the outline cannot be drawn; plan it as a room or as a project of its own.
- Nominal sizes: where the kit has no field names (older editions, many VDI 3805 parts), DN and PN come from checked field positions, from the product name, or, for products with several connections, from the drawn connections. Nothing is converted from inches or outside diameters; products without a stated size are counted next to the filter.
- Rooms are rectangles; curved walls are not modelled. Drinking water and waste water are not planned.
- Other disciplines (ventilation, sanitary, cooling, fire protection) are planned, see [docs/architecture.md](docs/architecture.md).

Do not commit kit databases, VDI 3805 catalogues or guideline texts here; `.gitignore` excludes them.

Powered by BIMDAS | Ing.-Büro Sachit Shrestha. The logos in `src/assets` belong to their owner and are not covered by any licence of this code.
