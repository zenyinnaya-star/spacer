# Spacer prop library

`public/assets/scenes/library.json` holds 140 props in 12 categories as a plain JSON scene (real sizes in metres, base on y = 0, fronts face +z). No Blender, no key, works in the browser and in VR. Rebuild it with `python3 tools/make_library.py`; edit that script, not the JSON. `node server/test_library.js` checks it.

Use a prop by name in any scene document: `{ "prefab": "bed_double", "at": [x, 0, z], "turn": 0 }` after merging the library's `materials` and `prefabs` (see `Dress` for how props.json is merged).

## What is in it

**bedroom** (9): bed_single 0.95x1.0x2.0, bed_double 1.6x1.0x2.05, bed_king 1.95x1.0x2.1, bunk_bed 1.12x1.8x2.0, cot 0.7x0.9x1.3, nightstand 0.45x0.6x0.43, dresser 1.1x0.9x0.52, wardrobe 1.2x2.0x0.64, mirror_standing 0.55x1.7x0.3

**living** (14): sofa_2seat 1.7x0.75x0.9, sofa_3seat 2.4x0.75x0.9, armchair 0.85x0.8x0.85, coffee_table 1.0x0.45x0.55, side_table 0.5x0.54x0.5, tv_stand_tv 1.5x1.24x0.4, bookshelf 0.9x1.9x0.31, floor_lamp 0.4x1.7x0.4, table_lamp 0.24x0.4x0.24, rug_round 2.0x0.03x2.0, rug_rect 2.0x0.03x1.4, fireplace 1.7x1.28x0.5, curtain 1.6x2.13x0.06, bean_bag 0.8x0.9x0.8

**kitchen** (15): kitchen_counter 1.0x0.9x0.64, kitchen_wall_cabinet 1.0x0.7x0.35, kitchen_sink 1.2x1.16x0.62, stove 0.6x0.93x0.64, fridge 0.7x1.8x0.73, fridge_tall_double 0.9x1.85x0.76, microwave 0.5x0.3x0.41, range_hood 0.6x0.62x0.5, dining_table 1.6x0.77x0.9, dining_table_round 1.1x0.76x1.1, dining_chair 0.42x0.95x0.42, bar_stool 0.4x0.75x0.4, kitchen_island 1.9x0.95x1.0, washing_machine 0.6x0.85x0.81, dishwasher 0.6x0.85x0.62

**bathroom** (6): toilet 0.4x0.8x0.54, bathtub 1.7x0.75x0.75, bath_sink 0.6x1.0x0.48, shower_cabin 0.9x2.12x0.9, towel_rail 0.6x0.37x0.08, bathroom_mirror 0.74x0.84x0.03

**office** (13): office_desk 1.4x0.76x0.7, desk_computer 1.4x1.3x0.7, office_chair 0.57x0.87x0.5, filing_cabinet 0.45x1.3x0.62, meeting_table 2.8x0.77x1.2, whiteboard 1.86x1.16x0.05, reception_desk 2.2x1.1x0.9, printer 0.5x0.35x0.45, water_cooler 0.35x1.35x0.38, cubicle_wall 1.64x1.43x0.08, server_rack 0.6x2.0x0.93, lobby_sofa 1.8x0.85x0.8, coat_stand 0.4x1.73x0.4

**school** (11): school_desk 0.65x0.75x0.51, blackboard 2.48x1.26x0.06, locker 0.35x1.8x0.52, bench 1.5x0.48x0.4, waiting_chairs 1.8x0.9x0.45, bookshelf_library 1.0x2.0x0.35, vending_machine 0.9x1.8x0.82, trash_bin 0.42x0.73x0.42, recycling_bin 0.46x0.84x0.46, drinking_fountain 0.4x1.0x0.34, projector_screen 2.06x1.55x0.06

**retail** (13): shelf_gondola 1.2x1.6x0.5, display_table 1.0x0.95x0.8, checkout_counter 1.7x1.3x0.8, clothes_rack 1.6x1.53x0.5, mannequin 0.34x1.75x0.28, shopping_cart 0.5x0.99x0.93, fridge_display 1.2x2.1x0.72, produce_stand 1.2x0.94x0.8, restaurant_booth 1.4x0.9x1.8, bar_counter 2.5x1.1x0.77, cafe_table 0.6x0.75x0.6, menu_board 0.84x1.9x0.04, atm 0.6x1.4x0.52

**warehouse** (30): pallet 1.2x0.16x0.8, pallet_boxes_small 1.2x0.75x0.8, pallet_boxes_tall 1.2x1.35x0.8, pallet_wrapped 1.24x1.36x0.84, crate_wood 0.86x0.82x0.86, crate_plastic 0.6x0.32x0.4, carton 0.42x0.32x0.4, drum_barrel 0.6x0.88x0.6, gas_cylinder 0.22x1.38x0.22, rack_bay_empty 2.7x3.0x1.08, rack_bay_loaded 2.7x3.0x1.08, shelving_unit_steel 1.15x2.0x0.45, forklift 1.54x1.8x3.4, pallet_jack 0.55x0.99x1.13, hand_truck 0.7x1.15x0.34, conveyor 2.0x0.82x0.68, workbench 1.6x0.91x0.7, tool_cabinet 0.7x1.4x0.52, roller_door 3.0x3.0x0.12, dock_leveller 2.4x1.25x1.5, safety_barrier 2.08x1.0x0.08, bollard 0.16x1.0x0.16, traffic_cone 0.36x0.53x0.36, fire_extinguisher 0.14x0.45x0.15, exit_sign 0.4x0.15x0.08, ladder 0.45x2.5x0.04, generator 1.0x0.9x0.6, hvac_unit 1.2x0.83x0.8, column 0.5x3.0x0.5, scissor_lift 1.0x2.25x2.0

**medical** (4): hospital_bed 0.94x0.9x2.02, exam_table 0.65x0.8x1.8, iv_stand 0.4x1.93x0.4, wheelchair 1.2x1.0x0.78

**structure** (11): door_single 1.1x2.2x0.14, door_double 2.0x2.2x0.1, window 1.3x1.32x0.1, stairs_straight 1.0x2.52x3.92, ramp 1.5x1.05x3.0, railing 2.0x1.04x0.05, ceiling_light_panel 1.2x0.05x0.6, ceiling_fan 1.3x0.15x0.8, radiator 1.0x0.6x0.08, pipe_run 0.2x3.0x0.15, sign_post 0.5x2.0x0.06

**outdoor** (11): tree_round 1.9x3.1x1.8, tree_tall 0.9x3.8x0.9, hedge 1.6x0.9x0.6, bush 1.2x1.0x1.0, plant_pot 0.54x1.02x0.5, plant_tall 0.62x2.02x0.6, park_bench 1.6x0.9x0.51, street_lamp 0.65x4.06x0.2, parked_car 2.44x1.34x4.2, delivery_van 2.72x2.25x4.83, pallet_stack_outdoor 1.2x0.64x0.8

**people** (3): person_adult 0.59x1.74x0.23, person_worker 0.59x1.74x0.23, person_child 0.59x1.19x0.22

## Looks (no image files)

`public/js/surfaces.js` draws wall and floor looks on small canvases and puts them on any scene built by SceneJson: walls `concrete, brick, plaster, panel, tile`; floors `concrete_lines` (painted yellow lines), `concrete, wood, tile, carpet`. It also adds soft sun shadows. In the Lab the 3D model card has Walls, Floor and Soft shadows controls. In the main Lab views the dressed walls take the Walls choice; the Lab floor keeps its map colours.

## What still needs Blender (GLB)

Everything above is boxes, cylinders and spheres, so it is blocky by design. Worth modelling properly in Blender and exporting as GLB, referenced under `models` in a scene document:

- Hero vehicles and machines: forklift, pallet jack, delivery van, car, scissor lift (the JSON ones are stand-ins).
- Soft or curved furniture: sofas, armchairs, beds with real cushions, bean bag, office chair.
- Curved fittings: toilet, bath, basins, taps, kitchen sinks.
- Organic things: trees, plants, people (with a few poses), food and produce.
- Detailed signature pieces: the warehouse racking with real beams, shop displays, a reception desk, a bar.
- Baked lighting and bevels for the warehouse look (what the original Blender map C has). Bake into textures once, keep them as GLB.

Prompt for each Blender item: name, real size in metres, origin at the base centre, front toward +z, under 5000 triangles, bevelled edges, one material set, baked ambient occlusion, export GLB.

## Designer

`public/designer.html` (with `public/js/designer.js`) places library props freely: pick a prop, click the floor, drag to move, Q/E to turn 15 degrees (Shift 90), arrows to nudge, PageUp/PageDown for height, L to lock a prop in place, D to duplicate, Delete, Ctrl+Z / Ctrl+Y. X, Z, height and turn can be typed exactly. Props that overlap at the same height turn red. The layout autosaves in the browser and downloads as a spacer-scene JSON (or OBJ).

In a headset: trigger picks up or places, right stick left/right turns, right stick up/down changes the prop, grip locks, left stick walks, B/Y deletes, X undoes, A redoes. The VR path is written but has not been tried on a headset yet. `tools/check_designer.js` drives the page with a real browser (set BASE, PLAYWRIGHT and CHROME).

## Starting a design

The Designer asks what to design on. A real map: the map the cars are building (`/api/map.json`), a Spacer map file (.json from the Lab or dashboard), a CAD drawing (.dxf), or the Lab's own map through its "Design on this map" button. Wall cells become the structure, unknown cells stay empty, and the Lab's shelves, crates, desks, chairs and plants arrive as one-cell props you can move. Or a starter template: empty room, studio flat, two-bedroom home, office, restaurant, school classroom, warehouse. Wall and floor looks can be changed on any structure. `tools/check_designer_start.js` checks it in a real browser.

## Sunlight, route check, before and after, shared rooms

- **Sunlight:** time, month, latitude and which way north points move a sun and soft shadows across the design. It is computed from latitude, month and clock time (solar time, no daylight-saving shift), with no roof, windows or outside buildings.
- **Route check:** pick a start and an end, choose what is moving (person, wheelchair, trolley, pallet jack, forklift or a width). It finds the route with the widest narrowest point and says whether it fits, to within one grid cell (5 cm, or 10 cm in rooms over 30 m). It counts walls and anything at floor level up to 1.7 m. `public/js/route.js`.
- **Before and after:** save a layout as "before" (or compare with the bare structure) and drag a slider between the two.
- **Shared rooms:** "Share this design" makes a 6-character room code and a link (`designer.html#room=code`); two or more people (up to 8) in the same room see each other's layout when someone finishes a move. The server (`server/rooms.js`, path `/rooms/<code>`) only relays and keeps the last layout in memory. Last change wins; there are no live cursors. When API keys are on, joining needs the key.

Browser checks: `tools/check_designer_features.js`.

## MCP (any model)

Spacer speaks MCP, the open Model Context Protocol, so any MCP client can use it, not only Claude: Claude, OpenAI-style agents, Hermes, or a local model behind an MCP-capable client.

- **HTTP:** `POST /mcp` on the Spacer server (JSON-RPC 2.0, read-only, rate limited, no key).
- **stdio:** `SPACER_URL=http://localhost:3000 node tools/mcp_stdio.js`; point a client's MCP config at that command.
- **Tools** (all read-only or check-only): `spacer_state`, `spacer_map`, `spacer_check_map`, `spacer_list_commands`, `spacer_check_command`. A command is only checked, not carried out: the Lab holds the shelf layout and undo history, so it does that.
- No API keys, no hosted service. Not tried with a real MCP client app yet; `server/test_mcp.js` drives the protocol directly.

## Planning checks: healthcare, electrical, plumbing and mechanical

Designer panel "Checks" (`public/js/checks.js`). Pick a pack, set your own numbers, press Run; click a result to select the object it is about.

- **Healthcare:** clear space beside and at the foot of each hospital bed (walls and objects count), and a hand-wash sink within a distance you set. Use the route check with a bed or stretcher width for doors and corridors.
- **Electrical:** a distribution panel exists, an outlet is within reach of beds, desks and appliances, and enough smoke detectors for the floor area.
- **Plumbing and mechanical:** wet fixtures close together, clear space in front of toilets, a range hood by each stove, and a rough pipe length estimate.

These are planning aids. Each pack names the kind of standard it is loosely inspired by (CSA Z8000, the Canadian Electrical Code, the National Plumbing Code of Canada) but is **not a compliance check**: the numbers are starting values you set, not the codes' numbers, and sizing (watts, breakers, pipes, vents, ducts) is left to a professional. Tests: `server/test_checks.js`, plus a browser run.

## Simple and advanced

Both pages start simple. The Lab shows five panels (Simulation, Mission, Import a floor plan, Find a room, Export) and tucks the layout editing and long notes into "Edit the layout" and "More about this". A "Show advanced tools" tick adds the rest (wiring, counts and cost, commands, practice, sensors, robots, scoreboard, VR, savings, routes, telemetry, phone walk), each folded to one line. The Designer shows Selected, Edit and Save and open; the "Advanced tools" tick adds sunlight, route check, checks, before and after, and sharing. The choice is remembered per browser. If you opened the Lab from a "for me" guide, that guide's own panel list is used instead.

## Ask Spacer (prompt box)

The Lab's "Ask Spacer" card turns a sentence into the typed commands (add, move or remove a shelf, show wiring or network, x-ray, go to or route to a room). Order: the built-in phrase list first (free, offline), then an AI you connect, then the optional local model the server can run.

- **Connect an AI (optional):** pick OpenAI-style (OpenAI, OpenRouter, Ollama, LM Studio, Hermes behind any of them) or Claude, give the model name and your own key. `public/js/askai.js` calls the provider straight from the browser. The key is never sent to Spacer's server, never logged, and lives only in that tab unless you tick "Remember"; "Forget the key" removes it everywhere. Plain http is refused except for a model on this computer, which needs no key.
- The AI can only call the seven commands. Every call is re-checked by `Commands.fromToolCall`, at most 6 per request, and the Lab re-checks each shelf command against the map.
- It cannot yet build anything beyond those commands (no new rooms or props from a prompt) and no connection scripts.
- Tests: `server/test_askai.js` (fake providers) and `tools/check_askai.js` (browser, fake provider: key never reaches Spacer's server). **Not tried with a real provider or key.** A provider may block browser calls (CORS); a local server may need to allow this page.

## First minute and everyday tools

- **Start here (Lab):** a first-visit strip over the already-loaded sample warehouse: Walk through it (Tour view), Move a shelf (turns on layout editing), Ask in a sentence (fills an example), Design your own room, and Tell us what you need (the problem form). "Hide this" remembers per browser.
- **Will it fit? (Designer, Advanced):** pick a prop and a door opening (default 81 cm by 203 cm, change it). It checks whether the prop can be carried through, upright or tipped, with 5 cm to spare each side, and can set the route check to the prop's width. It does not check corners, stairs or turns, or weight.
- **Share link:** after "Share this design", "Copy the link" copies `designer.html#room=code`. Anyone opening it joins that room. Rooms live in server memory and are forgotten an hour after the last person leaves, so this is for showing a friend now, not a permanent link.
- Tests: `tools/check_firstminute.js` (browser).
- **Not built:** scanning your own room with a phone. For now an ordinary person can photograph a floor plan and use the picture import, or draw an empty room of the right size in the Designer.
