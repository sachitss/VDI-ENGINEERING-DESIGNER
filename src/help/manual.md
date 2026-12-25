# First steps {#start}
The VDI 3805 BIM Engineering Designer, powered by BIMDAS, plans the heating of a building with real manufacturer products from VDI 3805 catalogues. You can plan a single plant room, or a whole house with rooms, doors, stairs, roof, solar fields and electrical layout. Pipes, pipe sizes, schematic, 3D model, clash test and bill of materials follow from your input.

![A finished house project in 3D](house3d)

## Start the program
| Edition | How to start |
| HTML file | Double-click it. Use Microsoft Edge or Google Chrome: only these two can write backups to a folder. No installation, no server and no internet connection are needed. |
| Windows program | Run the setup file, then start the program from the Start menu. The setup file is not signed, so Windows may ask before it runs. |

Both editions are the same program. Projects of the HTML file and of the Windows program are stored in separate places. Use a project file to move a project from one to the other.

## Your first project in seven steps
1. Type a project name in the title bar.
2. For a house, open the tab **Building** and click **New house**. For a single plant room, enter generator, circuits and room on the left, in the tab **System**.
3. Open the product database: tab **VDI 3805**, button **Open product database** or **Main database**.
4. Assign products to the components, or insert new ones from the tab **Insert**.
5. Work through the list **Checks** at the bottom until only points remain that you accept.
6. Look at the list **Clashes** and solve each entry.
7. Export drawings, model, lists and report from the tab **Import / Export**.

> Tip: The program always starts with a complete example plant or with your last project. You can try every step at once.

## Where the data come from
The VDI DMS Kit (Microsoft Access) imports and maintains the VDI 3805 catalogues. The designer opens the databases of the kit read-only. Nothing is written to them, and nothing leaves your computer.

> Careful: Results are preliminary engineering values. The program is not certified against any standard. A qualified engineer must review the design before construction.

# The screen {#screen}
The drawing is in the middle. Everything around it can be folded away.

![The screen with ribbon, left panel, drawing, properties and bottom panel](screen)

| Area | What it is for |
| Title bar | Project name, and the time of the last save. A click on the time opens the backups. |
| Quick access | Open, save, undo and redo. Always visible, in every tab. |
| Ribbon | All tools, sorted into tabs. The arrow on the right or **Ctrl+F1** hides it. |
| Left panel | System or House (data of the project), Components, Products (search in the database), Groups |
| Drawing | Schematic, Floor plan, 3D, Isometric, From above and Section of the same model |
| Right panel | Properties of what is selected. With nothing selected, a summary. Drag its left edge to change the width. |
| Bottom panel | Checks, clashes, pumps, balancing, pipe sections, lists, revisions and summary |

## Tool tips
Rest the mouse on a button of the ribbon. The tool tip shows the name, the shortcut and what the button does. If a button is grey, the tool tip also says what is missing, for example **Select an object first**. Press **F1** to open the chapter for the tab you see.

![A tool tip explains a button and why it is grey](tooltip)

## Fold panels and move windows
- The small double arrow in the head of a panel folds it to a narrow strip. A click on the strip brings it back.
- Headings with a triangle fold one section. The program remembers both.
- Windows such as **Assign products** move by their title bar, so you can see the project behind them. **Own window** opens the product selection in a window of its own, for example on a second monitor.
- A double-click on the dots in the title bar centres the window again.

## One selection for everything
Click a part in the schematic, in the plan, in 3D or in a table, and it is selected everywhere.

> Tip: On a small screen, hide the ribbon with **Ctrl+F1** and fold the bottom panel while you draw.

# Projects, saving and backup {#home}
Tab: **Home**. Every change is stored at once. You never have to save by hand, but you should set up a backup folder.

![The tab Home](rib-start)

| Button | What it does |
| New | Starts a new example project. The previous one stays stored. |
| Open (Ctrl+O) | Opens a project file (.ved.json). The open project is backed up first. |
| Save project file (Ctrl+S) | Writes the project to a file, to send or to archive |
| Back up now | Makes a backup that is kept until you delete it |
| Backups, projects | Opens the backup window |
| Clean up project | Finds unused data and leftovers, see below |
| Undo, Redo (Ctrl+Z, Ctrl+Y) | Up to 100 steps |
| Delete (Del) | Removes the selection |

## The backup window
![Backups and projects](backup)

- **Automatic backup** runs when something has changed: every 5, 10, 15, 30 or 60 minutes, or off. The default is 10 minutes.
- **Kept copies:** the last 20 automatic backups of each project, and the last one of each day for 14 days.
- **Backup folder:** choose a folder on your computer (Edge and Chrome). Without it, the backups exist only in the browser and disappear when its site data are cleared.
- **Restore** brings a backup back. The current state is backed up first.
- **All projects to one file** and **Read archive** move everything to another computer. Existing projects are not overwritten.
- **Projects in this browser** lists all projects, to open or delete them. Deleting keeps one backup.

The browser may ask again for access to the folder after a restart. The title bar then shows that the folder is not available. Open the backup window and choose **Allow access again**.

## Clean up a project
At the end of a project, click **Clean up project**. The window lists unused data, duplicate and lost objects and old states, with the space they take. Nothing is ticked and nothing is removed until you choose it. Approved revisions always stay.

![Clean up project shows what can go](purge)

> Do: Save a project file at the end of every working day, and give each state that you send out its own revision.
> Don't: Don't rely on the browser storage alone. Clearing the browser data deletes the projects stored there.

# Building: rooms and storeys {#building}
Tab: **Building**. Here you plan a house with several storeys. Pipes, schematic, 3D model and lists follow from the floor plans.

![The tab Building](rib-building)

## Start a house
1. Click **New house**. You get a cellar, a ground floor and two upper floors, all still empty.
2. Enter length, width and wall thickness on the right. All sizes of the building are inner sizes.
3. On the left, each storey has the button **Heights** for its clear height and slab. You can add, rename or remove storeys there.

## Draw rooms
1. Choose the storey in the small list beside the drawing.
2. Choose the **use** of the room and type a **name**.
3. Click **Draw room** and drag a rectangle. The size in metres is shown while you drag, and the edges snap to walls and rooms.
4. The tool stays active. Change the name and draw the next room. **Esc** ends the tool.

![Drawing a room in the floor plan](drawroom)

The use sets the room temperature and the estimated heat demand per square metre. One room of a heated house must have the use **Plant room**: the distributor stands there.

Select a room to see its area and heat demand. Replace the estimate with the value from the heat load calculation to DIN EN 12831.

![The floor plan of the first floor](floor1)

> Tip: Work from large to small. Draw all rooms first, then doors and windows, then stairs, then heating, and choose the products last.
> Careful: If a room overlaps another one, the program refuses it and says why. The outline of the house is one rectangle.

## Appliances
**Washing machine**, **Dryer**, **Sink**, **Freezer** and **Shelf** snap to the wall that you click next to. They are obstacles for the clash test. Their sizes are usual values, not manufacturer data. Type the real sizes on the right.

# Doors, windows, stairs and garages {#openings}
Tab: **Building**.

## Doors and windows
1. Choose a type under **Doors and gates** or **Window types**, or use the plain buttons **Door** and **Window**.
2. Click next to a wall. The program refuses a place that is too short or already taken. Front doors, lift-and-slide doors and garage doors go in outer walls only.
3. Set width, height, sill, hinge side and sun protection on the right. Fire class, burglary class and U-value are your own entries, not proof.
4. **Round to brick module** sets the width to steps of 12.5 cm plus 1 cm.
5. The button at the end copies sizes and data to all openings of the same type.

![Properties of a window](window)

Drag a door or a window along its wall to move it. **Opens to the other side** changes the side of a door. **Del** removes the selected one.

**Door and window list** shows every opening with its number, rooms and sizes, and saves it as CSV. The checks report openings that overlap, openings higher than the room, and living rooms with a window area below 1/8 of the floor area.

![The door and window list](openings)

## Stairs
1. Choose a type: straight, with landing, L or U with landing, with winders, or spiral.
2. Click in the room where the stair starts. Rise, going and number of steps follow from the storey height.
3. On the right, change width, direction, side of the turn and number of steps.
4. **Stair manager** lists all stairs of the house with sizes and checks.

![The stair manager](stairs)

The opening in the slab is made automatically. Pipes go around it where a way exists, and the headroom is checked. This is not a structural calculation, and the building regulation of your state counts.

> Tip: Place the stairs before the radiators. The pipes then find their way around the stair openings from the start.

## Garages
**New garage** starts a separate project in one of four sizes, with gate, side door, window, parking spaces, light, sockets and a distribution board. A garage has no heating. A room used as plant room, or a heating circuit, adds the plant.

![A double garage in 3D](garage)

The list **Garage** adds parts such as a workbench, shelves, a floor drain or a gate drive. The checks compare each parking space with the German model garage regulation: 5.00 m long, and 2.30 to 2.50 m wide depending on the walls beside it.

# Heating in the house {#heating}
Tab: **Building**, group **Heating**.

## The right order
1. **Riser shaft:** all pipes to the other storeys run through this one place. Put it near the middle of the house, and keep it free on every storey.
2. **Hot water tank:** click a place in the technical room.
3. **Floor zone:** choose the pipe spacing, then click the rooms. Each click makes one zone with its own loop.
4. **Manifold:** click next to a wall, near the heated rooms. The loops appear at once.
5. **Radiator:** choose length and height, and click next to a wall. A good place is below a window.
6. **Outdoor unit:** click beside the house. The heat pump becomes a split unit with its indoor unit in the technical room.

![Ground floor with six floor heating zones](floorheat)

After every click the program finds the pipe routes again.

## Valves, safety and controls
**Add what is missing** adds the usual valves, safety parts, sensors, actuators, air vents, drain valves and the controller. A message lists every part. Nothing that exists is changed, and one **Ctrl+Z** takes it all back.

![Add what is missing lists every new part](missing)

The tab **Controls** at the bottom is the list for the electrician: tag, room, signal and a proposal for the cable.

## Are the radiators large enough?
Assign a product to the radiators. The program converts the output of the manufacturer to your supply temperature. If a radiator is too small, a warning names the room. Choose a longer one under **Length in the catalogue**.

> Do: Check every radiator again when you lower the supply temperature. With a heat pump this is the most common mistake.
> Don't: Don't order material as long as the bill of materials still shows placeholders.

**Length by demand** in the properties of a radiator takes the shortest length of the catalogue that covers the heat demand at the temperatures of its circuit. With several radiators selected it works for all of them.

# Plant data and sizing rules {#system}
The tab **System** in the left panel holds the input for the plant. After each entry, network, pipe sizes, schematic, 3D model and checks are calculated again.

![The plant data in the left panel](system)

## Generation
- **Generator:** heat pump, boiler or district heating, with output, supply temperature and spread.
- **Pressure loss:** the value from the data sheet. It shows “missing” until you enter it. The program does not make one up, and until then the head of the pump is incomplete.
- **Decoupling:** hydraulic separator or buffer tank. For the tank, enter its volume.

## Circuits
The buttons with a plus add radiators, floor heating, an air handling unit, fan coils or domestic hot water. Click a circuit to edit it on the right: name, consumer type, supply and return temperature, return layout, consumers, and the position on the distributor. A mixing valve is needed when the circuit is colder than the header. The checks tell you.

## Sizing rules
| Rule | Meaning |
| Pipe | Steel EN 10255 / 10220 or copper EN 1057 |
| Max. friction | Highest pipe friction in Pa/m. The program takes the smallest size that meets this and the velocity. |
| Velocity | Highest velocity in m/s |
| Insulation | Thickness in mm, used in 3D and in the clash test |
| Clearance | Distance in mm between parts of the distributor. It changes the pipe routing. |

## Room
For a single plant room, enter length, depth and height in metres. **+ Beam** adds a beam under the ceiling. The clash test includes beams and walls. In a house, the room follows from the floor plan.

> Tip: Hot water usually has priority over heating. The program then does not add its power to the heating load. Compare the generator output with the load at your own design temperature.

# Schematic and components {#schematic}
The schematic shows the whole network, supply in red and return in blue. The mouse wheel zooms, dragging the background moves the picture, and **F** shows everything.

![The schematic of the house](schematic)

## Read values
Click a component or a pipe. The right panel shows flow, temperature, pressure loss, position and size. A label tells where a value comes from:
| Label | Meaning |
| Calculated | Follows from your input |
| Estimate | Uses a generic value, for example for bends and tees |
| Catalogue | Comes from the assigned product |
| Missing | A value is needed that nobody has entered. Results that depend on it are marked with “>”. |

## Add and change components
- **Add:** open the tab **Components** on the left and drag a component onto a pipe. Or click it, and then click a highlighted pipe. **Esc** cancels.
- **Pipe size:** automatic, or fixed by hand.
- **Own values:** your own kvs or ζ as long as no product is assigned. An empty field means automatic.
- **Label:** a short name such as MV-01. It replaces the standard name in the lists.
- **Installed against the flow** turns the component.
- **Change type** in the right-click menu turns a component into another type, for example a boiler into a heat pump.
- **Del** takes a component out. The pipe closes again.

> Careful: Assign the product after you have chosen the type. The type is locked while a product is assigned.

# VDI 3805: catalogues and real products {#vdi}
Tab: **VDI 3805**. An assigned product replaces the estimates of a component with the values of the manufacturer: kvs, size, pressure rating, temperature limits, dimensions and shape.

![The tab VDI 3805](rib-vdi)

## Open the products
| What you have | What to do |
| Main database (.vedcat) | Click **Open product database** and select the file. It is stored and loads again at every start. |
| One database of the kit (.accdb) | Click **Open product database**. It is used on its own, and you open it again after each start. |
| Several databases of the kit | Select them all at once. They are joined into the main database. |

You can also drag the files into the window. Products that are already assigned stay in the project without the database.

## Product groups
![The main database with its product groups](maindb)

The catalogues are sorted into ten product groups. In the window **Main database**, tick the groups that this project needs. Only those are loaded and searched, so the program needs less memory and the lists stay short.
| Group | VDI 3805 parts |
| Heat generators and heat pumps | 3, 22 |
| Storage tanks and solar | 19, 20 |
| Radiators and convectors | 6 |
| Surface heating and manifolds | 18, 32 |
| Heating valves | 2 |
| Pumps | 4 |
| Ventilation and fire protection | 5, 14, 16, 23, 35 |
| Drinking water and sanitary | 17, 21 |
| Pipes and fittings | 29 |
| Controls and general | 24, 99 |

- The choice is saved in the project. A new project starts with all groups.
- **Only those in use** keeps the groups of products that are already assigned.
- A click on a grey part in the ribbon switches its group on.
- **Save only the project groups** writes a smaller .vedcat file, for example for a colleague.

## Assign a product
1. Select a component. For several of a kind, use **Select similar** or **Same product** first.
2. Press **T**, or choose **Assign product** in the right-click menu.
3. Narrow the list: manufacturer, catalogue, article number, **DN** and **PN**. The number beside each size tells how many products there are.
4. Look at the shape and the data, and click the assign button.

![Assign products, with filters for DN and PN](assign)

The window stays open beside the drawing. Drag it away by its title bar when it covers the project. The right panel then shows all technical data of the product, with the source file and its date. **Remove assigned product** takes it away again.

A filter hides products whose catalogue gives no DN or PN. The window says how many. **Clear filters** shows them again.

## Connections of the product
Pipes end at the connections of the assigned product. A generator with several connections shows a warning: the catalogue does not say what flows where. Choose supply and return in the properties.

## Level of detail
| Button | Drawn shape |
| Symbol | Simplified body, the fastest choice |
| Coarse [970.02] (key G) | Coarse geometry of the manufacturer |
| Fine [970.03] (key D) | Fine geometry of the manufacturer |
If a manufacturer supplies only one level, that one is drawn.

> Tip: Work with **Symbol** or **Coarse**, and switch to **Fine** only for pictures and for checking the space around a device.

# Insert new products {#insert}
Tab: **Insert**, or the key **I**. One button per VDI 3805 part, grouped by heating, ventilation, sanitary and controls.

![The tab Insert](rib-insert)

## Place a product
- **In a pipe:** valves and pumps go into the pipework. Click **Insert**, and then a highlighted pipe in the schematic. If you click a component of the same kind instead, that component gets the product.
- **As the generator:** heat generators and heat pumps can become the generator of the plant.
- **Free in the room:** everything else stands free. Choose the mounting: on the floor, on the wall or on the ceiling. Move the mouse to the place and click. **R** turns the product by 90° clockwise, **Shift+R** anticlockwise, **Esc** ends placing.

![The product window with preview and filters](insertwin)

Free products appear in 3D, plan, bill of materials, IFC and the clash test. They are not part of the calculation. Lay pipes to them with **Connect**, see the chapter on selecting and moving.

Most radiators (part 6) are described only by formulas in the catalogues. They are drawn as a box from height, depth and the length you choose.

# Select, move and connect {#modify}
Tab: **Modify**. These tools work on free products and on plant components. Copying, mirroring and arrays are for free products only.

![The tab Modify](rib-modify)

## Select
| Action | Result |
| Click | Selects one object |
| Ctrl+click, or Ctrl+right-click | Adds an object to the selection, or takes it out |
| Ctrl+click, Shift+click on rows of a list | In the bottom panel: collects single rows, or all rows in between, for example ten sensors that get the same product |
| Window | Drag to the right: only what is fully inside. Drag to the left: also what the window touches. |
| Select similar | Every object of the same type |
| Same product | Everything with the same product |
| Whole circuit | All components of the same heating circuit |
| Ctrl+A | Everything |
| Esc | Ends the tool, then clears the selection |

The object selected first is the reference for aligning and for fixed distances. Click another one in the list on the right to make it the reference.

## Move and turn
- **Drag moves** is on by default. Drag a component in 3D or in the plan. Only this component moves, and its pipes follow.
- Hold **Shift** while you drag in 3D to move only up or down.
- The **arrow keys** move by the grid step, with **Shift** by 1 cm. **Page up** and **Page down** change the height.
- **K** tilts a component on a pipe.
- **By distance** moves by exact values. **Point to point** picks a point on the object and then the target.
- **Automatic position** puts a component back to the place the program chose.

![Several components are selected and moved together](moved)

## Rotate
All directions are seen from above. Several objects turn together around the centre of the selection.
| Tool | What it does |
| Turn 90° right (**R**) | A quarter turn clockwise |
| Turn 90° left (**Shift+R**) | A quarter turn anticlockwise |
| Rotate by angle | Your own angle, clockwise or anticlockwise, with a preview |
| Angle, left and right arrow in the properties | Type the angle, then click the side |
| Direction in the properties | Sets the direction of one free product, from 0 to 360° |

Free products take any angle, for example 12.5°. Components on a pipe turn in steps of 90°, because their pipes run at right angles. The clash test, the floor plan and the exports use the real direction. Clear space around a turned product is tested with the box around its corners.

> Careful: A pipe leaves a turned product along the wall direction that is closest to its connection.

Radiators, floor zones and appliances of a house belong to their rooms. Move them in the floor plan.

## Snap
Switch on what an object snaps to while you drag: **Objects**, **Walls** or **Grid**, with the step beside it.

## Connect components
1. Select two or more components, for example with **Ctrl** and the right mouse button.
2. Right-click and choose **Connect**, or use the button in the tab **Modify**.

The program lays pipes between the connections, around other parts. One selected product is connected to the plant. Assumed connection points are marked. These pipes are in the bill of materials, but not in the pressure loss calculation.

![Connect lays the pipes between selected products](connect)

## Align, spread and repeat
- **Align:** choose an edge or a centre line. The first object stays.
- **Spread:** equal clear gaps between three or more objects.
- **Array:** rows, columns and layers, or a circle. The count includes the original.
- **Symmetry:** mirrors at a plane, for example the centre of the room.
- **Mirror:** mirrors at a line that you draw with two clicks. Hold **Ctrl** on the second click to move the original.

A preview shows the result before you apply it.

> Careful: Mirroring changes place and direction, not the product. Left and right versions are separate articles and must be chosen separately.

## Groups
| Kind | Meaning |
| Group | Objects that are selected and moved together |
| Subgroup | A group inside a group |
| Bundle | A fixed unit. Its parts cannot be moved one by one, and in IFC it becomes one assembly. |
**Dissolve** removes the group and keeps the objects. **List** shows all groups on the left.

# Roof and solar {#roof}
Tab: **Roof and solar**. It puts a roof on the house, places photovoltaic and solar thermal fields, connects the collectors to the tank, and tests the roof for clashes.

![The tab Roof and solar](rib-roof)

## Put up a roof
1. Click a roof type: flat, mono-pitch, gable, hip, half-hip, tent or mansard. A click on another type changes the roof.
2. Click **Sizes, structure** to set pitch, ridge direction, overhang, build-up, and the sizes and spacings of the timber.
3. Look at the result with **Roof plan** or **Roof in 3D**. **Solid covering** hides the rafters.
4. **Roof window**, **Chimney** and **Vent pipe** are placed with a click in the roof plan. **Cut the rafters in the way and add trimmers** makes the opening in the structure.

![The roof with its structure and solar fields](roof3d)

## Location and sun
Enter the latitude and longitude of the site, on either hemisphere, and the compass direction of the plan. The program shows the path of the sun, the best tilt and direction for the site, and the light on each slope compared with the best plane.

![Location, path of the sun and best tilt](sun)

> Tip: South of the equator the noon sun stands in the north. Enter a negative latitude, and the program turns its proposals around.

## Lay modules and collectors
- By hand: choose rows, columns and the long side, click **Photovoltaics** or **Solar thermal**, and click in the roof plan. Drag a field to move it.
- **Automatic layout** fills one slope or all suitable ones. It keeps the distance to the edge, chimneys and windows. On flat roofs, the rows stand far enough apart for the shortest day of the year.
- In the properties of a field, a click on a single place takes one module out or puts it back.
- **PV strings** finds the modules per string from the voltages of module and inverter. Enter them from the data sheets.

![Roof plan with modules and collectors](roofplan)

The PV yield is an estimate from climate data. Hills, trees and neighbouring houses are not included.

## Connect the collectors to the tank
**Connect to tank** lays supply and return through roof and shaft to a solar station and the hot water tank. Choose the glycol share and the flow per m². The program sizes the pipe and calculates its pressure loss. Enter the losses of collector, coil and station from the data sheets. Until then the required pump head is a minimum.

![The solar circuit from the roof to the tank](solarloop)

## Lay out equipment on a flat roof
**Lay out the roof** places the plant of a larger building on its flat roof: the outdoor units of the heat pumps in one row, an air handling unit at the shaft head, photovoltaics on the free areas, and collectors connected to the hot water tank.

1. Choose the flat roof. The automatic layout needs at least 24 × 12 m. On a smaller roof, place the parts one by one.
2. Click **Lay out the roof** and tick what you want: heat pumps, air handling unit, PV, collectors.
3. Read the numbers in the properties: units, air flows, modules, collector area, supports and walkways.
4. Drag a unit in the roof plan to move it. Pipes, ducts and supports follow.
5. Read the clash test. A unit or a field on a walkway is a separate message.

![Heat pumps, air handling unit, PV and collectors on the roof](roofplant)

- Units stand on frames 0.4 m above the covering. Pipes run on roof supports to the shaft head and down the shaft.
- When there is a unit in the basement as well, it serves the basement and the ground floor. The roof unit serves the storeys above.
- The photovoltaics cover part of the electricity of the heat pumps. In winter, when the heat demand is highest, the yield is lowest.

> Tip: Ask the structural engineer for the load of the units and of the ballast, and check wind, noise, lightning protection and fall protection. The program does not calculate them.

> Don't: Don't order by the placeholder sizes. Assign the real products, then test for clashes again.

## Clash test of the roof
| Tested | Reported as |
| Pipes, components and products in rafters, purlins, covering or panels | Hard clash, or soft clash when too close |
| Roof windows and chimneys in rafters, purlins or collar beams | Hard clash until the rafters are trimmed |
| Panels on windows, chimneys, vent pipes or other panels | Hard clash |
| Panels beyond the edge or too close to it | Separate message in the checks |

> Don't: Don't take the timber sizes as a structural design. They are starting values for coordination.

# Electrical and automation {#electric}
Tab: **Electrical and automation**. It covers sockets, switches, lights, distribution boards, building automation, security, cameras and the data network.

![The tab Electrical and automation](rib-electric)

1. **Equip rooms** places sockets, switches, lights, data outlets and smoke alarms by the use of the rooms. The quantities are starting values.
2. Place a **Main distribution board**, and a **Network cabinet** or an **Automation station** if you need one.
3. Add single parts from the lists. Cameras show their field of view.
4. Read the results in the bottom panel.

![Electrical parts in the floor plan](electric)

| List | Content |
| Circuits | Load, fuse, conductor size, length and voltage drop of each circuit |
| Data points | Inputs and outputs of the building automation, with type and station |
| Cables | Data and control cables with their lengths |

**Electrical planning** holds the settings, and shows which functions of the building automation still miss a part. The storage time of video, data volume and network ports are calculated there too.

![Circuits with conductor size and voltage drop](circuits)

> Careful: This is a preliminary design. Short-circuit current, selectivity, shutdown times, earthing and lightning protection are not calculated. A qualified electrician must check it.

# Services: air, sprinklers, trays and hangers {#services}
Tab: **Services**. It lays air ducts, sprinkler pipes, water pipes and cable trays, hangs them from the slab and tests them against each other. The same tab starts a whole office building.

![The tab Services](rib-services)

## Start an office building
1. Click **Office building**.
2. Enter the number of upper floors (1 to 12), the width of one office and the number of heat pumps in the cascade.
3. Leave **Heating**, **Services** and **Furniture** switched on, or switch off what you want to plan yourself.
4. If the present project holds an imported drawing, **Keep the imported drawing under the ground floor** takes it along.
5. Click **Create building**. The present project stays saved.

![The window for a new office building](office)

| Storey | Rooms |
| Basement | Underground parking, storage, packing area, heating plant, HVAC room, fire safety room, electrical room |
| Ground floor | Conference hall, reception, offices, technical room, server room, separate restrooms; 24 zones of floor heating |
| Upper floors | 24 offices each, meeting room, copy room, technical room, separate restrooms; two radiators per floor |

> Careful: The building is a first draft. From about 22 m to the top floor a building counts as a high-rise in Germany and needs its own fire protection concept. The upper offices have no heating in the draft; the checks say so.

A single storey can also be repeated: in the panel **House**, **Copy storey with everything** takes rooms, doors, windows, devices, electrical parts and services from the storey below. The numbers of the rooms follow the storey.

## Lay the services of a storey
1. Click **Plan services** and choose the storey in the properties.
2. Tick air, sprinklers, cable trays or water. A trade that is there already is marked **planned**.
3. Click **Plan storey**, then **Risers** for the shaft. Below the buttons you read what was laid, and why a room was left out.
4. **Remove** takes one trade of the storey away again, so that you can plan it anew with other rules.

![Automatic layout and its rules](services)

The runs follow the corridor, in layers: ducts on top, crossings below them, cable trays at the bottom. Power and data have separate trays. The server room and the electrical rooms get no sprinklers, because water does harm there.

## Draw a run by hand
1. Choose shape, size and system. Leave **Height** empty for a run below the ceiling, or enter the height of its axis above the floor.
2. Click **Draw run**, then click the points in the floor plan. The run turns at right angles.
3. Double click, **Enter** or the right mouse button creates it. **Esc** ends the tool.
4. Drag a run in the plan to move it. In the properties you change size, insulation, every point, or move it by a step, also up and down.

Heads, outlets, valves, fittings of the restrooms and furniture come from the lists of the ribbon: choose a part, then click in the plan.

## Hangers and passages
The program sets the hangers itself and calculates them again after every change.

- A single small pipe hangs on one rod, everything else on a trapeze of a channel and two rods.
- Every trade has its own trapeze: pipes with pipes, trays with trays, ducts with ducts. **Pipes and trays together on one trapeze** in the rules allows the mixture.
- A rod never passes through a pipe, a duct or a tray. If no free place is left within 0.6 m, the hanger is marked and listed in the checks.
- Pipes carry labels with system, size and flow direction in the colour of the system.
- Where a run passes a wall or a slab, a passage is listed.

![Trapezes in the corridor](hangers)

| List | Content |
| Services | Storey, system, size, length, height and flow of every run |
| Hangers | What each hanger carries, width of the trapeze, length of the rods, load per rod |

> Careful: Distances, loads, area per sprinkler and air speeds are starting values of the program. They are neither values of a standard nor a structural or hydraulic proof. The specialist sets them for the project.

# HVAC and room AC {#hvac}
The tab **HVAC and AC** plans room AC units, room controllers and air ducts. The panel on the right starts with the sums of the building: rooms with a cooling load, load, indoor units, outdoor units and rooms with a controller.

![Tab HVAC and AC](hvac)

## Plan the room AC of a storey
1. Click **Plan HVAC and AC** and choose the storey in the properties.
2. Click **Plan storey**, or **All storeys** for the whole building. Each room with a cooling load gets units by its area and use: ceiling cassettes where there is a suspended ceiling, otherwise wall units.
3. A room controller is placed beside the door. In a corridor building the refrigerant and condensate pipes are laid as well. The condensate goes to a waste pipe.
4. **Outdoor units on the roof** places one outdoor unit per storey on the flat roof and leads the refrigerant pipes through the shaft. Without a flat roof you place outdoor units one by one beside the house.
5. The table **Rooms** shows load, units, air and controller of each room. The list **Room AC** below the drawing holds all storeys.

> Tip: A unit that you place by hand gets the size its room still needs. You change the capacity afterwards in the properties of the unit.

## Rules for the sizes
Under **Cooling load by use** you enter the load in W/m² for each use of a room. **Running at the same time** makes the outdoor unit smaller than the sum of its indoor units.

> Careful: The loads per m² are own starting values for a preliminary design. They do not replace a cooling load calculation after VDI 2078 or the selection by the manufacturer. The units are placeholders without manufacturer data.

The check for rooms without a heater counts a room as heated when its AC units can heat it. The unit then heats with electricity through the outdoor unit and is not part of the heating circuits.

# Cable tray systems {#trays}
The tab **Cable trays** installs trays for power, data and automation, and shows how full they are.

![Tab Cable trays with system and filling](trays)

## Choose the system
| Entry | Meaning |
|---|---|
| Build | perforated tray, cable ladder, wire mesh tray or trunking with lid |
| Width for power, width for data | 100 to 600 mm, used for the next automatic layout |
| Side height | 35 to 110 mm |
| Filled at most | limit for the check, in percent of the cross-section |
| Power to data | distance between the two trays |
| Hanger every | largest distance of the hangers |

**Use this build for all trays** changes the build of the trays that are there already. Their size stays.

## Install trays
1. Click **Plan cable trays**, choose the storey and click **Plan storey** or **All storeys**. Power and data are laid in the corridor below the ducts, with hangers.
2. **Risers** connects the storeys through the shaft.
3. **Power**, **Data** and **Automation** in the ribbon draw a tray by hand: click the points in the floor plan, a double click ends the run.
4. The clash test covers trays and hangers.

## Filling
The table **Filling** counts the circuits and lines of the project at the fullest section of each tray, and proposes a width. **Use this width** takes it over. Fire detectors, call points and sirens count as ring lines with up to 60 parts.

> Careful: The cable diameters are own assumptions. Reserve, heating of the cables and fire load are checked by the electrical designer.

# Fire safety {#firesafe}
The tab **Fire safety** shows fire compartments and escape routes in the floor plan and places the parts that belong to them.

![Tab Fire safety with escape routes](firesafe)

## Plan a storey
1. Click **Plan fire safety** and choose the storey.
2. Choose what to plan: exit signs and escape plans, emergency lights, fire alarm system, fire extinguishers, fire ratings of the doors.
3. Click **Plan storey** or **All storeys**. Only missing parts are added. Existing parts and door ratings stay.
4. **Plan sprinklers** lays the sprinkler pipes and heads of the storey.

**Show escape routes** switches compartments, routes and fire dampers on and off for all views and exports.

## Escape routes
The program looks for the shortest way from the farthest corner of each room to a stairwell or to a door that leads outside. The way leads through the doors and around walls. Furniture is not taken into account. The table shows for each storey the number of ways out, the longest way, the longest way to an extinguisher and the rooms without a detector. The list **Escape routes** shows every room.

## Fire compartments
**Own fire compartments** lists the rooms that are separated: as a proposal stairwells, lifts, technical rooms, storage and garage. You change each room by its box. Where a duct passes such a wall, a fire damper is added; pipes and trays get fire stops.

## Limits
| Entry | Start value |
|---|---|
| Escape route up to | 35 m |
| Way to an extinguisher | 20 m |
| Area per detector | 60 m² |
| Distance of emergency lights | 8 m |
| Fire resistance of walls | 90 minutes |

> Careful: 35 m and 20 m are usual in Germany, the other values are own starting values. What applies to the project is laid down by the fire protection concept and the authority. The program does not replace either of them.

# Curves and operation {#curves}
The tab **Curves** shows how the heating works on a normal day, not only on the coldest one. One window holds the heating curve, the pump, the valves and the relief valve. You can also open it with **Curves and settings** in the right-click menu of a pump or valve, or from its properties. The window can stand beside the project or on the next monitor.

Orange values in the fields are starting values of the program. Enter your own values over them. Nothing in this window changes a pipe size. Only a kvs value that you choose changes the calculation of the design point.

## Heating curve
The heating curve tells the controller which supply temperature belongs to which outdoor temperature.

![Heating curve with a level that is 5 K too high](curveheat)

1. Choose the circuit.
2. Enter the design outdoor temperature of the site, the room temperature and the exponent of the emitters from the data sheet.
3. Set **Slope** and **Level**. The green line is your setting, the dashed line is what the emitters need.
4. Enter limits for the supply temperature if the floor or the heat pump needs them.

| Setting | Effect |
| Slope | Changes cold days more than mild days. Raise it if rooms are too cold only in frost. |
| Level | Moves the whole curve. Lower it if rooms are too warm all the time. |
| Supply at least, at most | Cuts the curve off at the bottom or the top. |

The column **Room, no control** shows the room temperature that this curve would give without thermostatic valves. **Curve from the design** goes back to the calculated curve. The slope here is the rise from room to design supply temperature, divided by the difference between room and design outdoor temperature. Controllers of some makers count it differently.

## Pump and operation
Choose how the pump is controlled: constant pressure, proportional pressure or fixed speed. The table shows flow, head, the pressure left at the valves and the lift of the mixing valve for each outdoor temperature. If the curve is higher than needed, the thermostatic valves throttle and the flow falls.

A fixed speed needs a pump curve or the head at zero flow from the data sheet. Without it the program shows no value.

![Pump with proportional pressure at part load](curvepump)

## Valve flow curve
The dashed line is the valve alone, the green line is the valve in your system. The smaller the authority, the more the green line bends up and the harder the control becomes. Choose equal percentage or linear, and the rangeability from the data sheet. If the catalogue holds a table over the lift, the program uses it.

For balancing and thermostatic valves with a **presetting**, the program reads the kv table of the manufacturer (VDI 3805 record 710.01), proposes the smallest setting that lets the needed flow through, and shows the flow for the setting you choose.

## Kvs diagram
Each line is one kvs value: pressure loss over flow, both axes in decades. The point is your design. The list beside it shows loss and authority for the next smaller and larger sizes; **choose** takes one over.

![Kvs diagram with the design point](curvekvs)

## Relief valve
The adjustable differential pressure relief valve opens when thermostatic valves close and the pressure rises. The program lays the pipe from the valve to the return by itself; it is in the schematic, the floor plan, 3D, the clash test and the bill of materials. Click a circuit under **Add a valve**, then set the opening pressure. With a product from the catalogue, the slider covers its range and the scale of the manufacturer appears if the catalogue has one.

- Set the opening pressure above the pump head of the design. Otherwise water always bypasses the radiators and the return gets warm.
- With a pressure-controlled pump the valve often never opens. The checks tell you.
- The range up to fully open comes from the data sheet of the valve. 10 kPa is only a starting value.

> Do: Print the report. It holds the heating curve and the operation for each circuit.
> Don't: Don't mix up this valve with the safety valve. The safety valve protects against too much pressure in the system and is still needed.

# Measure and clear spaces {#measure}
Tab: **Measure**.

![The tab Measure](rib-measure)

## Distances and dimensions
- **Point to point** (key **M**): click two points. Corners snap.
- **Object to object:** click two objects, or an object and a wall or the floor. You get the distance along each axis.
- **Dimension selection** adds dimensions between all selected objects.
- With **Keep dimensions** on, every measured distance stays in the project and follows when an object moves.
- Choose the unit, clear distance or centre to centre, and the kind of lines.

![Distance between two components](dimension)

## Place at a fixed distance
1. Select the reference first, then the objects to move with **Ctrl+click**.
2. Click **Fixed distance**.
3. Choose where it starts: at the first object, or at a wall, the floor or the ceiling.
4. Choose the direction and a distance from 0 to 1000 mm, or type your own.
5. Check the preview and click **Apply**.

## Envelopes and clear spaces
**Envelopes** shows the boxes used for distances and clashes. **Clear spaces** shows the areas that must stay free, in 3D and in the plan: service, mounting, delivery and product spaces of VDI 3805, the areas at doors and windows, the headroom of stairs, and your own.

To see only one kind, use the switches in the tab **View** or **Clear areas** in the right-click menu. See the section on service, mounting and maintenance areas in the chapter on views.

Many catalogues do not contain these spaces. Select the object, click **Enter clear space**, type the distances for each side in mm, and choose what the space is for: service, mounting or maintenance.

![Clear spaces of doors and windows in the plan](spaces)

# Clash test {#clash}
The clash test runs by itself after every change. The tab **Clashes** in the bottom panel shows the settings and the results.

![The list of clashes](clashes)

| Kind | A clash is reported when |
| Hard | Two bodies overlap by more than the tolerance |
| Soft | Two bodies are closer than the minimum distance |
| Space | A body stands in the clear space of another object |
| Doors and windows | A part stands in the opening (hard) or in front of it (space) |
| Roof | A part touches the structure, the covering or a solar field |
| Only the envelopes overlap | The catalogue boxes overlap, but the drawn parts of the products do not touch. A warning, with the real distance |

## Work through the list
1. Click a row. Both objects are selected and shown in 3D.
2. If other storeys hide the place, show only one storey in the list beside the drawing.
3. Look for the common cause. One door in the wrong place can cause many entries.
4. Move one of the objects. The list follows at once.

![A clash marked in 3D](clash3d)

## Settings
- Tolerance for hard clashes and minimum distance for soft ones. An empty minimum distance uses the clearance from the sizing rules.
- The free area is 600 mm deep at doors and 300 mm at windows. These are planning values, not values of a standard.
- Insulation counts for the minimum distance, also as a hard body, or not at all.
- For each pair, such as pipe and free product, switch the test off or set an own distance.

**Effect of the tolerance** shows how many hard findings remain at 0, 5, 10, 25 and 50 mm. Click **Count findings per tolerance**, then **Use** to take over a value.

- A tolerance of 0 also lists parts that only touch. Such entries are often no real clash.
- A large tolerance hides real overlaps. A pipe that lies 20 mm inside a duct vanishes from the list at 25 mm, but not from the building.

![Effect of the tolerance](tolerance)

The settings change only the test. They never move a pipe or a product.

> Do: Repeat the test after each change of product. Real products are often larger than the placeholders.
> Don't: Don't switch a test off to get an empty list. Solve the cause, or write down why you accept it.
> Careful: Boilers, heat pumps, tanks and other standing products are tested with a box around every drawn part, everything else with its envelope. The test knows only what is in the model. It does not replace the coordination in your BIM program.

# View, display and colours {#view}
Tab: **View**.

![The tab View](rib-view)

## Move around in 3D
Left button: turn. Right button: move the picture. Wheel: zoom. **F** shows everything, **Z** goes to the selected object, **+** and **−** zoom in steps.
| View | Key |
| Front, Back, Left, Right | 1, 2, 3, 4 |
| Top, Bottom | 5, 6 |
| Isometric | 7 |
| Perspective | P |
| Section | in the ribbon, with a slider for the depth of the cut |

## Service, mounting and maintenance areas
The tab **View** has one switch for each kind of clear area. The same switches are in the right-click menu under **Clear areas**. They work in 3D and in the floor plan.

![The mounting area of a heat pump, as the manufacturer supplies it](areas)

| Switch | Shows |
| All areas | Everything at once, or nothing |
| Service area | Space for operating the device, record 970.12, or your own |
| Mounting area | Space for mounting, record 970.14, or your own |
| Maintenance area | Your own spaces for maintenance |
| Delivery area, Product area | Records 970.13 and 970.11 of the manufacturer |
| Own clear spaces | Your own spaces without a stated purpose |
| Doors and windows | The free areas in front of them |
| Headroom of stairs | The free height above the treads |
| Only selected objects | Limits the areas to the objects you selected |
| Areas for devices | Enters areas for many devices at once |

If all areas are off, a click on one switch shows only this kind. More clicks add or hide other kinds.

> Careful: VDI 3805 has no record of its own for maintenance, and many catalogues contain no clear spaces at all. Take the distances from the installation manual and enter them yourself.

> Tip: The switches change only the display. The clash test always checks all clear spaces while **Space** is switched on in the tab **Measure**.

## Nothing to see?
An area can only appear where a device has data for it. If no device has any, a message in the viewer says so.

1. Click **Enter areas for devices** in the message, or **Areas for devices** in the tab **View** or in the right-click menu.
2. Tick service, mounting and maintenance area, and type the distances in front, at the sides and on top.
3. Tick the devices. Devices that already have areas stay as they are.
4. Click **Enter and show**.

![Areas for many devices at once](areasentry)

> Careful: The numbers in this window are starting values of the program. They come from no manufacturer and no standard. Replace them with the values of the installation manual.

If areas exist but are hidden by a switch, the storey or the selection, the message has the button **Show all**. For one device, use **Enter clear space**: every purpose has its own distances.

## Display styles
![Six display styles](styles)

| Style | Good for |
| Shaded | A quiet overall picture |
| Shaded + edges | Everyday work |
| Wireframe | Seeing all edges, also hidden ones |
| Wireframe, facets | Checking how the surfaces of the manufacturer are built |
| Wireframe, outlines | A light contour drawing |
| Hidden line | Printed drawings and reports |

**Transparency** shows parts behind others. **Orbit** turns every view with the mouse, also plan and section; objects cannot be dragged meanwhile. **Automatic** turns the model by itself.

## System colours
Every pipe belongs to a system with a code and a colour, and every part has a type with its own colour and IFC class. **Colour and system library** opens the lists.

![The colour and system library](colours)

| Choice | Result |
| Drawing (as delivered) | Supply red and solid, return blue and dashed, with a shade for each type of circuit |
| Plain | One red and one blue for all heating circuits |
| DIN 2403 | Colour by medium: heating supply and return are both water and therefore both green |

- Click the colour field in a row to pick a colour. Type a new code in the same row. The code is also the layer name in DXF.
- **Save library** and **Load library** move your office standard to other projects.
- **Legend** shows the systems of the project in the drawing. **By material** colours by steel, copper, brass and insulation.

> Careful: The colours come from public tables and CAD rules, not from the text of the standards. A drawing colour does not replace the marking of the pipes on site.

# Checks and lists {#checks}
The bottom panel is calculated again after every change. A click on a row selects the part in the drawing.

![Checks with errors, warnings and notes](checks)

| Tab | Content |
| Checks | Errors, warnings and notes, each with a suggestion |
| Clashes | Settings and results of the clash test |
| Pumps and valves | Flow, head and critical consumer of each pump; kvs, pressure loss and authority of each control valve |
| Balancing | Pressure loss, excess pressure and required valve setting per consumer |
| Sections | Size, flow, temperature, velocity, friction and pressure loss of every pipe section |
| Controls | Sensors, actuators and controllers with signal and cable |
| Doors and windows | Numbered list of all openings |
| Services, Hangers | All ducts, pipes and trays with their lengths, and what holds them |
| Circuits, Data points, Cables | Results of the electrical planning |
| Bill of materials | Pipes, insulation, fittings, components and free products |
| Product changes | Differences between assigned products and the opened database |
| Revisions | Saved states of the project |
| Summary | Key figures, points to remember, possible error sources and next steps |

## Errors, warnings, notes
- **Error:** the design cannot work or cannot be built like this. Solve it.
- **Warning:** something is outside the usual range, or a value is missing. Solve it, or accept it with a reason.
- **Note:** an assumption you should know.

## Repair with one click
Some findings have a button on the right.
| Button | What it does |
| Lengthen, raise or deepen the room | Sets the missing size of the plant room, rounded up to 10 cm |
| Move to a free place | Moves the free product to the closest place without a clash. Connected pipes follow |

**Ctrl+Z** takes the change back. Without your click the program changes nothing. No findings does not mean that the design is approved.

## Bill of materials
![The bill of materials](bom)

The list always matches the model. Pipes are listed by size with their length. Assigned products show the manufacturer and the article number, if the catalogue contains one. Other parts are marked as placeholders.

> Tip: Add an allowance for waste, hangers and small material. The program counts exactly what is in the model.

## Product changes and revisions
Open a newer database, and **Product changes** lists every assigned product that has changed or no longer exists. Nothing is changed before you accept it. Under **Revisions**, type a note and choose **Save revision** or **Save as approved**. **Restore** brings a revision back as a new change.

## Summary
![The summary of the project](summary)

The summary is written from the current project. Read the points to remember to your client: they are the assumptions of the design. If one is wrong, the result is wrong as well.

# Import and export {#io}
Tab: **Import / Export**. Files go to the download folder. Their language follows the language of the program.

![The tab Import / Export](rib-io)

| Export | File | Use |
| Floor plans DXF, DWG | .dxf, .dwg | All storeys in one drawing at true size, with layers for walls, pipes, devices and text |
| Floor plan SVG | .svg | The storey on the screen, for documents |
| 3D DXF, DWG | .dxf, .dwg | The whole model as 3D drawing |
| STL, OBJ | .stl, .obj | Surface models for viewers, rendering and 3D printers |
| IFC4 | .ifc | BIM model with storeys, rooms, walls, pipes, devices and their data |
| Schematic DXF, DWG, SVG | .dxf, .dwg, .svg | The schematic, without scale |
| Report | .html | Data, schematic, results, findings and lists. Print it from the browser to get a PDF. |
| Lists | .csv | Bill of materials, sections, controls, doors and windows, for Excel |
| Project file | .ved.json | The whole project, with its products and revisions |

## DWG
Floor plans, schematic and 3D model can be saved as DWG, in the AutoCAD 2000 format. Lines, layers and texts are the same as in the DXF file. A whole house as a 3D model takes some seconds. A message shows when the file is ready.

Check scale and layers after opening a file for the first time. The unit is millimetres. DWG files from other programs can be opened as a layout, see the next chapter.

## Import
The designer opens drawings in the formats DWG, DXF and IFC, the databases of the VDI DMS Kit, main database files and project files. New VDI 3805 catalogues are imported in the kit. The next two chapters describe drawings, sheets and printing.

> Do: After the first export, open the file in the target program and check scale, units and layers once.

# Import a drawing {#drawings}
Tab **Import / Export**, button **Import drawing**. The drawing of the architect lies under your floor plan. Rooms, walls and appliances snap to its lines.

## Import in five steps
1. Click **Import drawing** and choose the file, or drag it onto the window.
2. The window lists the plans found: one for a DWG or DXF file, one per storey for an IFC file. Choose the storey of the house for each plan.
3. Check the scale. If the file names no unit that fits, the program estimates it and says so. Click **Measure a known length**, click two points and enter their true distance.
4. Check the position. The corner of the walls is placed at the corner of the house. **Set zero point**, **Move** and **Level** correct it.
5. Hide the layers you do not need. **Only walls** is a good start.

| Setting | What it does |
| Unit, correction | Unit of the file and a factor for wrong plots |
| Set zero point | Click the inner corner of the outer wall at the back left. It becomes the corner of the house. |
| Move | Click a point of the drawing, then its target |
| Level | Click two points of a wall. It then runs level or upright. |
| To house corner | Puts the corner of the drawn walls at the corner of the house |
| Take house size | Click two opposite inner corners. Length and width of the house follow. |
| Rooms from IFC | Rectangular rooms of the file become rooms of the house. Others are named, because the program does not bend them. |
| Opacity, colours | How strongly the drawing shows, in one colour or in the colours of the file |
| Pointer snaps to the lines | Corners first, then wall lines |
| Also show on the floor in 3D | Lays the lines on the floor of the storey |

The storeys of one IFC file belong together: moving, turning and scaling one of them changes all of them. The drawing is saved inside the project file.

## Revit
Revit files (.rvt) have a closed format, and only Revit itself can read the building from them. The program recognises such a file, shows its version, and describes the way: in Revit choose **File > Export > IFC**, include the rooms, and open the IFC file here. IFC brings storeys, heights and rooms along. For a single plan, export a DWG.

> Careful: Texts, blocks, arcs and hatch outlines are read. Embedded pictures, external references and special objects of other programs may be missing. Compare the plan with the original once.

# Drawing sheets, 3D PDF and printing {#sheets}
Tab **Import / Export**, group **PDF and print**.

![3D PDF and drawing sheets](sheets)

## Make a 3D PDF
1. Click **3D PDF, sheets**.
2. On the tab **Sheet and content** choose the size A4 to A0 and what to include: the 3D model, floor plans, elevations, sections and the bill of materials. The preview shows each sheet as it will be printed.
3. On the tab **Title block** enter client, title, drawing number, revision and names. These entries belong to the project.
4. On the tab **Your branding** choose your logo, a second logo, company, address and colour. These entries stay on this computer for all projects.
5. Click **Save 3D PDF**.

| Kind of sheet | What you can set |
| 3D model | Display, start view, building see-through or not, insulation, floor heating pipes |
| Floor plans | One sheet per storey, roof plan, scale, imported drawing below, section lines |
| Elevations | Four sides with the heights of the storeys and the terrain, scale |
| Sections | A-A along and B-B across the house, each at its own distance from the wall |
| Bill of materials | The whole list as a table, on as many sheets as it needs |

Every kind can have its own paper size: choose it in the small list beside its heading. The model may be on A3 and the bill of materials on A4. All sheets still go into one PDF.

The scale **as large as fits** is the largest usual scale for the sheet. If you choose a scale yourself and the drawing is larger than its place, the window warns you. For the floor plans, the button **Use size … for the floor plans** picks the smallest sheet on which all plans have room with their dimensions and section lines. Otherwise take a larger size or a smaller scale.

The model in the PDF can be turned in Adobe Acrobat or Acrobat Reader on a computer. Click the picture to start it; Acrobat may ask for permission first. The list of views offers the model without roof, services only, and all sides. Other PDF programs, phones and paper show the picture instead.

| Part of the sheet | Basis |
| Sizes, frame, centring marks and reference fields | EN ISO 5457 |
| Fields of the title block | EN ISO 7200 |
| Marks for folding to A4 with a filing edge | DIN 824, form A |

> Careful: The layout follows these standards from general knowledge and is not certified. Compare it with your office standard and fold one sheet as a test before you print a whole set.

## Printers
Click **Print** or press **Ctrl+P**. Choose the document, the paper and the printer.

| Setting | What it does |
| Default printer | The standard printer of Windows, or a fixed one for this program |
| PDF printer | Built in: saves the file directly. Or a PDF printer of Windows, which asks for the file name itself. |
| Copies, colour, both sides | Used for the next print jobs too |
| Show the print window of Windows | For trays and other options of the printer |

Printers can only be chosen in the installed Windows program. In the HTML file the print window of the browser opens, because a web page may not read the printers.

Sheets of different sizes come to the print window as groups, one for each paper size. Print them one after the other, so that every group gets the right paper.

> Tip: If a sheet is larger than the paper, it is made smaller. The scale in the title block is then no longer true on paper.

# Renderings, film and presentation {#present}
Tab **Import / Export**, group **Presentation**: pictures and a film of the house, and a PowerPoint file for the client.

![Rendering of the house](render)

## Rendering
1. Click **Rendering** and choose a viewpoint: the four corners of the house, from above, from the street, the services in the see-through house, or any room.
2. Drag in the picture to turn the view. The mouse wheel moves nearer or further away.
3. Choose the light: noon, morning, evening or cloudy.
4. Choose the picture size, up to 3840 × 2160, and click **Save picture**.

## Walk-through film
![Setting up the walk-through](film)

1. Click **Walk-through film**. The program finds a way through all rooms, up the stairs and through the technical room. Rooms without a free way are named: they usually lack a door.
2. Choose the scenes, the walking speed, and what is shown: room name, area and heating, a title and your logo.
3. Check the film with **Play**, or pull the slider to any moment.
4. Choose the film size and click **Record film**. The program draws the film picture by picture. It may take longer than the film lasts, but it never jerks.

In a building with many equal rooms **Visit only one of several equal rooms** keeps the film short, and storeys that repeat another one start switched off.

For a way of your own click **Walk yourself**, then **Record the walk**. Move with **W A S D** or the arrow keys, drag to look round, use **Page up** and **Page down** for the height and **Shift** to go faster. Your walk then is a scene like the others. **Esc** ends walking.

The film is an MP4 file where the computer offers H.264, which is usual for Windows. Otherwise it is a WebM file; PowerPoint cannot embed that one.

> Careful: Light and colours are an illustration. This is not a lighting calculation.

## PowerPoint presentation
![Making the presentation](deck)

1. Record the walk-through first if the film shall be in the file.
2. Click **PowerPoint**. Enter title, client and address for the title slide.
3. Choose the slides and click **Save PowerPoint**.

| Slide | Content |
| Title | Rendering, project, client, your logo and colour |
| Project at a glance | Area, heat demand, radiators, floor heating zones and key data |
| House and services | The house from outside and see-through |
| Storeys | Floor plan and a list of rooms with area and heating |
| Technical room | Rendering and the assigned products |
| Schematic, section | The drawings as pictures |
| Walk-through | The recorded film, embedded |
| Clash test and checks | Numbers of clashes, errors and warnings, and the most important ones |
| Bill of materials | Totals for every kind of part |
| Points to remember, potential error sources, next steps | From the summary of the project |

Texts and tables stay editable in PowerPoint. The notes under the slides help the speaker. All numbers are those of the design at the moment of saving: make the file again after a change.

> Do: Read the slide with the clash test before the meeting. It shows open clashes honestly, and the client will ask about them.

# Right-click menu {#context}
Click a component with the right mouse button in the schematic, the floor plan or 3D. The click also selects it. On empty space the menu shows only the commands for the view.

![The right-click menu](context)

| Entry | What it does | Key |
| Connect | Lays pipes between the selected objects, or to the plant |  |
| Assign product, Replace product | Opens the product selection at the present range. Position and settings stay. | T |
| Change type | Turns the component into another type. Locked while a product is assigned. |  |
| Remove assigned product | The component stays, without manufacturer data. |  |
| Product view, Properties | Shows the product large, or opens the right panel |  |
| Move and rotate | By distance, point to point, turn to both sides, rotate by angle, tilt, automatic position | R, Shift+R, K |
| Select similar, Select all, More selection | Extends the selection | Ctrl+A |
| Level of detail | Symbol, coarse or fine |  |
| View, Visual style | Cameras and display styles |  |
| Clear areas | Shows service, mounting, maintenance and other clear areas one by one. **Enter clear space** adds your own. |  |
| Zoom, Fit all | One step in or out, everything, or the selection | +, −, F, Z |

In 3D, dragging with the right button still moves the picture. While you place or draw something, a right click cancels it.

> Tip: Hold **Ctrl** and click objects with the right button to collect them. The menu stays closed until you right-click without **Ctrl**.

# Settings and help {#help}
**Settings** changes the language (German or English) and the colour theme: light, dark or like Windows. Reports and drawings always stay light.

![The help window in the program](helpwin)

The tab **Help** has four entries:
- **Manual** opens this text inside the program, with a search. **F1** opens the chapter for the tab you see.
- **Help file (.chm)** opens the Windows help file with all pictures. It is part of the Windows program. Manual and help file follow the language of the program.
- **Shortcuts** shows all keys at a glance.
- **About** shows the version.

## If the help file shows empty pages
Windows blocks .chm files that come from the internet or from a network drive. Right-click the file, choose **Properties**, tick **Unblock**, and open it again. Keep the file on a local drive.

# Example: a family house in fifteen steps {#example}
The video “A family house in fifteen steps” shows this project from the empty plan to the presentation for the client. The house has a cellar, a ground floor and two upper floors, a Bosch split heat pump, six floor heating zones and sixteen radiators.

## Step 1: create, save and import the drawing
**Building**, **New house**. Enter an inner length of 10.8 m and a width of 9 m. Type the project name, and save the project file with **Ctrl+S**. Save again after every step. Then load the ground floor plan of the architect with **Import / Export**, **Import drawing**.

## Step 2: upper floors
First floor: four bedrooms, two bathrooms and a landing. Second floor: three rooms, one bathroom and a landing. Add doors, windows and the stairs.

![First floor of the example](ex-floor1)

## Step 3: ground floor
Draw kitchen, dining room, living room, study, bedroom and hall on the lines of the imported plan. Hide the plan afterwards. Add the front door in the hall and the terrace door in the living room. Click each room with **Floor zone** to get six zones.

![Ground floor of the example](ex-ground)

## Step 4: cellar
Technical room with the use **Plant room**, storage, cellar store, cellar hall, and the wash room with washing machine and dryer.

![Cellar of the example](ex-cellar)

## Step 5: technical room
Riser shaft, hot water tank, manifold in the hall, outdoor unit beside the house, and sixteen radiators. Assign the heat pump and the radiators from the main database.

![The technical room of the example](ex-plant)

## Step 6: pipes and insulation
The pipes are routed by themselves. Check material, friction, velocity and insulation in the tab **System**. Click **Add what is missing**. Then add the roof, the solar fields and the electrical layout.

![The pipes of the example](ex-pipes)

## Step 7: clash test
Look for common causes. In the example, the door of the living room opens into the manifold. Moving the door solves all entries of this kind at once.

## Step 8: bill of materials
Open the list at the bottom, check the placeholders, and save it as CSV for Excel.

## Step 9: CAD formats
Export floor plans, schematic, 3D DXF, STL, OBJ and IFC4. Floor plans, schematic and 3D model are also available as DWG.

## Step 10: 3D PDF and print layouts
Open **3D PDF, sheets**. Fill in the title block, load your logo, and choose floor plans, four elevations, the sections A-A and B-B and the bill of materials.

## Step 11: print test
Choose the default printer in **Print** and print one sheet. Measure a known length on the paper with a ruler: 1 m must be 20 mm at a scale of 1:50.

## Step 12: rendering and walk-through setup
Choose viewpoints and light in **Rendering**. In **Walk-through film** choose scenes, speed and captions.

## Step 13: record the walk-through
Click **Record film**. Watch the film once from start to end before you show it.

## Step 14: presentation for the client
Click **PowerPoint**, choose the slides and save the file. The recorded film is embedded.

## Step 15: summary
Read the key figures, the points to remember and the possible error sources, and save the state as a revision.

# Example: an office building in fifteen steps {#office}
The video "Office building in fifteen steps" shows this way with a basement, a ground floor and eight upper floors.

1. **Create and import.** Start a new project, save it, and lay the DWG or DXF plan of the architect under the floor plan (**Import / Export**, **Import drawing**).
2. **Building.** Open **Services**, **Office building**, with eight upper floors. Each has 24 offices, a technical room, separate restrooms, a meeting room and a copy room.
3. **Ground floor.** Check conference hall, reception, technical room, server room and offices. The 24 zones of floor heating are in place.
4. **Basement.** Look through heating plant, HVAC room, fire safety room, storage, packing area and the parking lots.
5. **Heating plant.** Assign the heat pump from the catalogue, check the number of units in the cascade, and look at the outdoor units on the roof. Distributor, floor heating and 16 radiators follow.
6. **Services.** Lay air ducts, sprinklers, cable trays and water with their hangers. Check the room AC units and room controllers (**HVAC and AC**), the filling of the trays (**Cable trays**), and escape routes and compartments (**Fire safety**). Then place sensors, controllers and cameras (**Electrical and automation**). On the roof, check the air handling unit, the AC outdoor units, PV, collectors and walkways (**Roof and solar**, **Lay out the roof**).
7. **Clash test.** Work through the list, then look at the effect of the tolerance.
8. **Bill of materials.** Read the lists for components, services and hangers, and save them as CSV.
9. **CAD formats.** Export IFC, DXF, DWG, OBJ and STL.
10. **3D PDF and print layouts.** Choose sheets for floor plans, elevations, sections and the bill of materials.
11. **Print test.** Print one sheet in true size and measure the scale bar.
12. **Rendering.** Choose light, viewpoint and scenes.
13. **Walk-through.** Record the film. Equal rooms and equal storeys are left out.
14. **Presentation.** Save the PowerPoint file. Equal storeys share one slide.
15. **Summary.** Read the points to remember and the potential error sources with the client.

# Practical hints {#hints}
## Do
- Enter the real heat load to DIN EN 12831 before you choose the heat pump.
- Enter the pressure losses from the data sheets. Without them the pump head is only a minimum.
- Place the riser shaft and the stairs before the radiators.
- Load only the product groups you need.
- Check doors and windows again after every new appliance.
- Check the noise of the outdoor unit and its distance to the neighbour.
- Give a revision to every state that leaves your office.

## Don't
- Don't order from placeholders.
- Don't ignore warnings because the number of errors is zero.
- Don't take 600 mm as a rule for every door. Escape routes and wheelchair access need more.
- Don't tilt a pump without looking at its manual. The shaft must usually stay horizontal.
- Don't edit the databases of the kit while the designer reads them.

## Potential error sources
| Source | Effect | What to do |
| Heat demand from W/m² | Heat pump and radiators too large or too small | Enter the calculated heat load |
| Missing pressure losses | Pump head too low | Take them from the data sheets |
| Radiator output at the wrong temperature | Rooms stay cold | Assign a product and read the checks |
| Placeholder sizes | Clashes appear only after the real product is chosen | Repeat the clash test after assigning |
| Clear spaces missing in the catalogue | No room for service | Enter own clear spaces |
| Supply and return swapped at a generator | Wrong connection on site | Choose the connections in the properties, compare with the manual |
| Insulation thickness | Heat loss or no space | Check the building regulation, then repeat the clash test |
| Scale and units after export | Wrong sizes in CAD | Check one known length after opening |

## Before you send the project
1. No errors in **Checks**, and every warning solved or explained.
2. No clashes, or a written reason for each one.
3. No placeholders left in the bill of materials.
4. **Summary** read, and open points agreed with the client.
5. Project cleaned up, state saved as a revision, project file archived.

# Shortcuts {#keys}
| Key | Action |
| F1 | Manual, at the chapter for the tab you see |
| Ctrl+O, Ctrl+S | Open or save a project file |
| Ctrl+Z, Ctrl+Y | Undo, redo |
| Del | Delete the selection |
| Esc | End the current tool, then clear the selection |
| Ctrl+A | Select everything |
| Ctrl+click, Ctrl+right-click | Add to or take out of the selection |
| T | Assign or replace the product |
| I | Insert a product |
| R | Turn by 90° clockwise, also while placing a product |
| Shift+R | Turn by 90° anticlockwise, also while placing a product |
| K | Tilt a component on a pipe by 90° |
| Arrow keys | Move the selection by the grid step, with Shift by 1 cm |
| Page up, Page down | Move the selection up or down |
| Shift+drag | In 3D: move only up or down. In the schematic: selection window. |
| M | Measure point to point |
| G, D | Coarse, fine geometry |
| F, Z | Fit all, zoom to selection |
| +, − | Zoom in, zoom out |
| 1 to 7, P | Front, back, left, right, top, bottom, isometric, perspective |
| Ctrl+P | Print |
| Ctrl+F1 | Show or hide the ribbon |

# Limits and troubleshooting {#limits}
## Limits of this version
- It calculates water heating distributors. Air ducts, sprinkler and water pipes are laid out with simple speeds and areas; their pressure loss is not calculated.
- Losses of bends, tees and parts without a product use generic values, marked as estimates.
- The databases contain no pump curves. The program shows the required flow and head, but it cannot confirm that a pump reaches them.
- Shapes that a manufacturer describes only by formulas are drawn as a box or marked as a placeholder.
- Drinking water and drainage are only laid for the restrooms of an office building. Slopes and flushing are not checked, and the refrigerant limits are not planned.
- The outline of the house is one rectangle, and one roof covers it. Dormers, L-shaped roofs and attached garages are not modelled.
- Timber sizes and stairs are no structural calculation.
- The heat yield of solar collectors is not calculated. PV cables are not routed.
- Electrical cables are not part of the clash test.
- Part-load operation assumes that all consumers of a circuit throttle alike and that the header keeps its design temperature. The electric power of pumps is not calculated.
- The pipe from the relief valve to the return starts at an assumed point of the valve body, because few catalogues state the position of its outlet.

- DWG files are read by a library; very new or damaged files may fail. Save them as DXF then.
- The 3D PDF needs Adobe Acrobat or Acrobat Reader to turn the model.
- Renderings have no outdoor plants and no calculated light. The walk-through does not test whether a real person fits everywhere.

## Troubleshooting
| What you see | What to do |
| “Not saved here” in the title bar | Open the file directly in Edge or Chrome, not in a preview |
| “Saved, but backup folder not available” | Open the backup window and choose **Allow access again** |
| The database is the front end of the kit | Choose VDI_Backend.accdb, not the program file of the kit |
| The database is too large for this browser | Use the main database file and load only the groups you need |
| A part is grey in the tab Insert | It is not in the opened database. Open another one. |
| A product is not in the list | Clear the filters. Its catalogue may give no DN or PN. |
| The pump head shows “>” | Enter the missing pressure losses listed in the checks |
| An object cannot be moved | It belongs to a room of the house (move it in the plan) or to a bundle, **Drag moves** is off, or **Orbit** is on |
| The own window does not open | Allow pop-ups for this file in the browser |
| The drawing is empty or far away | Press **F** |
| The help file shows empty pages | Unblock it, see the chapter on settings and help |

# Glossary {#glossary}
| Term | Meaning |
| VDI 3805 | Guideline for the exchange of product data in building services. Each part (Blatt) covers one product group. |
| 970.02, 970.03 | Records of the coarse and the fine geometry in a catalogue |
| DN, PN | Nominal size and pressure rating |
| kvs, kv | Flow in m³/h through a fully open valve, or at the present setting, at a pressure loss of 1 bar |
| Authority | Share of the control valve in the pressure loss of its circuit. Higher means better control. |
| Spread | Difference between supply and return temperature |
| Head | Pressure a pump must deliver, in metres of water |
| Reverse return | Pipe layout with the same length for every consumer (Tichelmann) |
| Riser shaft | Place where all pipes pass through the storeys |
| Envelope | Box around an object, used for distances and clashes |
| Clear space | Area that must stay free for service, doors or windows |
| IFC | Open format for building models |
| Bundle | Fixed unit of several products |
| .vedcat | Main database file of the designer |
| .ved.json | Project file of the designer |
