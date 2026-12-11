# Spacer: scope and testing plan

Demo: December 15, 2026. Written December 10, so there are five working days.
Owners: Zabdiel (software, integration), Daniil (hardware, if any returns), Olanrewaju (algorithms, testing).

## 1. What we are showing

Spacer turns distance readings from robots or drones into a live indoor floor plan. The demo is simulated because the cars, Raspberry Pis and sensors burned. We say this on screen and out loud. Nothing in the Lab is a real measurement.

One sentence for the audience: "Any robot or drone sends distance readings, and Spacer builds the indoor map, a 3D tour, and the best delivery routes."

## 2. Scope

### In scope (must work on December 15)

| # | Feature | Where | Status now |
|---|---|---|---|
| 1 | Simulated cars map a maze, live dashboard, replay, route planner | dashboard.html, server | Built, `npm test` passes |
| 2 | Lab in the browser: 2 cars and a drone map a warehouse | lab.html | Built, headless test passes |
| 3 | Views: flat, 2.5D, 3D, first-person tour | lab.html | Built, looked at in screenshots |
| 4 | Room search with distance, walking time and auto-walk | lab.html | Built, tested headless |
| 5 | Delivery routes, one robot against two, "% faster" | lab.html | Built, tested headless |
| 6 | What-if shelf edit and click-to-place stops | lab.html | Click runs without errors. Result not checked by eye |
| 7 | Savings estimate with editable inputs | lab.html | Built. Defaults are placeholders |
| 8 | Drone connector: standard message, height layer, import and export | server, drone/ | Built, tests pass |
| 9 | Landing page with the new story | index.html | Built |
| 10 | One-page PDF report | tools/make_report.py | Works from a script. Not in the page |
| 12 | Blender prop models (crate, shelf, desk, chair, plant) in 3D and tour | public/assets/models | Built, looked at in 3D and tour screenshots. Names are simulated, no recognizer |
| 13 | Accuracy score and run log (wall match, false walls, height error) | lab.html | Built. Three runs at noise 0, 0.2, 0.6 scored 99%, 99%, 95% wall match. Simulator only |
| 11 | Deployed on Vercel | vercel.json | Config written. Deploy failed (account permission), so run locally for now |
| 14 | Start page and six audience pages (architect, business, student, developer, robotics, curious) | start.html, for-*.html | Built, load without errors headless. Not looked at on a phone |
| 15 | Guided Lab per audience: steps with Show me buttons, only the relevant panels, collapsible panels | lab.html#for=NAME | Built, headless checks pass. Show me buttons for the later steps not clicked through by a human |
| 16 | Practice mode: levels A, B, C, your plan as D, strategies and your own pick() | lab.html | Built. Level A and D ran. B, random and custom error paths not fully checked |
| 17 | Floor plan import (picture to map, 50 cm grid) | lab.html | Built. Threshold changed after the last test, so retest with a photo and a clean plan |
| 18 | Motion: scan hero drawn in code, ambient background, card entrance, page transitions | index.html and all pages | Built. One desktop screenshot only. Not seen on a phone |
| 20 | Blender warehouse (3D and Tour, level C), car and drone models (all views), demo patrol, recorded voice line | public/models, tools/blender | Built, checked in desktop browser screenshots. Never run on a headset |
| 19 | Quest 2 connection over HTTPS or USB | docs/VR_QUEST2.md, npm run start:https | Server starts over HTTPS. Headset never tried |

### Stretch (only after section 3 gates pass)

- DXF import and export (on the build list, not built yet). Import reads wall lines (LINE and LWPOLYLINE) from an AutoCAD-style DXF, uses the drawing units for real scale, and turns them into the Lab grid, so there is no guessing from pixels. Export writes the finished map as a DXF that an architect can open in AutoCAD, SketchUp or similar. Pass: a known 10 m x 6 m DXF imports at that size within one grid cell, and an exported DXF opens in a free viewer with the walls in the right place. Coming next, not this week: IFC, Revit (RVT), DWG, and PDF plans (convert a page to an image first).
- Phone walk mode (built Dec 10; automated checks pass, real iPhone not tested yet). A web page on an iPhone 11 asks for motion access, then sends heading and step estimates to the server in the standard message format, and the dashboard draws the walker's path live next to the simulated cars. Purpose: prove the real-data path runs. Limits to say out loud: indoor position drifts, an iPhone 11 has no LiDAR so it cannot see walls, and any wall taps are manual, so this is a pipeline demo, not mapping. iPhone motion sensors need HTTPS, so run `npm run start:https` and open the printed address on the phone. Pass: a 20 m walk in a loop ends within 3 m of the start, no console errors, path appears within 2 s.
- Quest 2 headset view (code exists, never tried on a headset).
- Blender fly-through render (GLB export tested, render not).
- Toy drone video adapter on the real Ascend ASC-2680 (tested only on a synthetic clip).
- Phone check on a real iPhone (headless phone width only).
- Customer conversations.

### Out of scope

New hardware, computer vision, true 3D reconstruction from the toy drone, accounts or logins, cloud database, payments. Do not start any of these before December 15.

### Rules

1. A step is done only when its test below passes. Do not start the next step before.
2. Freeze features on December 13 evening. December 14 is test and fix only.
3. Every number on screen is labelled simulated or placeholder.
4. If a stretch item fails, cut it. Do not demo it.

## 3. Step-by-step plan

Each step has an owner, a test, and a pass condition. Log results in `docs/test-log.csv` (one row per measurement) and in the table in section 6.

### Step 0. Baseline (Dec 10, 30 min)

Owner: Zabdiel.

- `npm install && npm test`. Pass: prints "navigation checks passed", "drone checks passed", "all server checks passed".
- `npm start` and `npm run simulate`. Open `/dashboard.html`. Pass: both cars appear, map grows, no red errors in the browser console.

### Step 1. Core simulator and dashboard (Dec 10 to 11)

Owner: Zabdiel. Reviewer: Olanrewaju.

Tests:
1. Run `npm run simulate -- --once` three times with different `--seed`. Pass: every run reaches the "complete" state.
2. Press Pause, Resume, Stop. Pass: cars obey within 1 s.
3. Stop the simulator while the dashboard is open. Pass: both cars show as lost after 3 s.
4. Reset map. Pass: the map clears and a new mission number appears.
5. Replay a finished mission. Pass: both trails replay in order.
6. Wrong values: post a reading with a missing pose. Pass: server answers with an error and keeps running.

### Step 2. Lab (Dec 11)

Owner: Zabdiel. Reviewer: Daniil.

Tests, in a normal desktop Chrome:
1. Open `/lab.html` and press Run. Pass: both cars map the warehouse to 100% without freezing. Note the time.
2. Switch Flat, 2.5D, 3D, Tour. Pass: each draws, walls are visible, no black walls.
3. Props: after the map is done, shelves, crates, desk, chair and plants show as models in 3D and tour (not in Flat). Pass: none float or sit inside a wall.
4. Tour: move with the pad and with the arrow keys, look left and right. Pass: you cannot walk through walls, you can see walls in the dark.
5. Find a room: search "Cold room", press Walk me there. Pass: the route shows a distance and time, auto-walk ends with "Arrived."
5. Click mode "stops": click three floor cells, press Plan. Pass: three stops appear, one robot and two robots get a time each, "% faster" is shown.
6. Click mode "edit": click an open floor cell, then the same cell again. Pass: a shelf appears, then disappears. The map re-scans the cell and routes re-plan.
7. Noise slider to the maximum. Pass: the map is messier but still finishes (in an automated run it took about 1,400 simulated seconds, against about 42 at the default noise, so allow minutes at 1x speed). Kill R2. Pass: R1 finishes alone.
8. Savings: change area and wage. Pass: results change and the page says these are placeholders.
9. Copy map JSON. Pass: the JSON contains `stops`, `routes`, `rooms`, `savings`.
10. Browser console. Pass: no errors during all of the above.

#### Step 2b. New pages and practice mode (add to Step 2)

Owner: Zabdiel. Reviewer: Olanrewaju.

1. Open `/start.html`. Pass: six cards, each opens its own `for-*.html` page, and each page's button opens the Lab for that path.
2. In the Lab for each path, press every Show me button. Pass: it opens and highlights the right panel, no console errors. Check "Show all panels" and "Change who I am".
3. Practice: pick level A, press Start run for nearest, farthest, random. Pass: each finishes and adds a line to the run log with level, strategy and scores.
4. Practice level B and C. Pass: both load, rooms and stops change, the run finishes.
5. Own code: choose My own code, paste a `pick(frontiers, robot)` that returns one frontier. Pass: it runs. Paste broken code. Pass: a clear error and it falls back to nearest.
6. Floor plan import: use the sample, then a clean photo of a drawn plan, then a noisy phone photo. Pass: preview shows walls, Use as map D starts a run that finishes. Note how the noisy one looks and say so if it is poor.
7. Motion: reload each page. Pass: no flicker, nothing covers text, scrolling stays smooth on a laptop and on a phone. Turn on reduced motion in the system settings. Pass: motion stops.
8. Phone width (390 px): every page has no sideways scroll and the guide steps are readable.

Headless run already covers tests 4 and 10 on desktop and phone width with no errors. The rest need a human.

### Step 3. Drone connector (Dec 11 to 12)

Owner: Olanrewaju. Reviewer: Zabdiel.

Tests:
1. `npm test`. Pass: drone checks pass.
2. `node simulator/fake_cars.js --drone`. Then `GET /api/drone/heights`. Pass: `measured_cells` grows over time.
3. Wrong input: post a drone message with height 99 and a missing pose. Pass: rejected with an error.
4. `node drone/sdk_adapter.js --file sample_flight.jsonl` with a file of 20 lines in your own SDK format. Pass: server shows the readings.
5. Import a recorded flight with `POST /api/drone/import`, then reset the mission and import again. Pass: heights are back.
6. Toy adapter on a real clip: ask someone to walk a phone camera in a straight 3 m line over a floor, record 10 s, run `python3 drone/toy_adapter.py clip.mp4 --altitude 1.5 --fov 70`. Pass: the end point is within 30 percent of 3 m. If it fails, say "experimental" in the demo or leave it out.

Not tested: the real Ascend ASC-2680 video, any real SDK drone.

### Step 4. Landing page and deploy (Dec 12)

Owner: Zabdiel.

Tests:
1. Open `index.html`, `lab.html`, `dashboard.html` at 1400 px and 390 px wide. Pass: no sideways scroll, nothing overlaps, nav links work. The headless check already shows no sideways scroll.
2. Scroll the hero. The hero is now a scan drawn in code, so no video file is needed. Pass: the drawing does not cover the headline at 1400 px and 390 px.
3. Vercel deploy failed with a permission error. Import the repo in the Vercel dashboard (output folder `public`, set in vercel.json) or run everything locally. When it is up: Pass: `/` and `/lab.html` load from the Vercel URL on a phone. `/dashboard.html` is expected to show "no server" there. Say so in the demo or run the dashboard from a laptop.
4. Print or share the URL with two friends. Pass: both open it without help.

### Step 5. Report and Blender (Dec 12, only if steps 1 to 4 pass)

Owner: Olanrewaju.

1. `python3 tools/make_report.py docs/sample_map.json out.pdf`. Pass: one page, readable, labelled simulated.
2. `blender -b -P tools/blender_build.py -- docs/sample_map.json --glb out.glb`. Pass: file opens in Blender with walls and floor.
3. Render with `--render fly.mp4 --frames 240`. Pass: a video that shows the route. Not yet tested. If it fails, skip it.

### Step 6. Headset and phone (Dec 13, optional)

Owner: Zabdiel with the Quest 2.

1. Follow `docs/VR_QUEST2.md` (HTTPS on the same Wi-Fi, or USB with `adb reverse`). In the Quest browser, press the VR button. Pass: you enter the warehouse, left stick moves, right stick turns, you do not feel sick in 2 minutes.
2. iPhone Safari: open the Lab, switch to Tour, use the pad. Pass: smooth enough to use. Check the pad buttons are not covered.

If the headset fails, remove the VR button text from the demo script. Do not demo it.

### Step 7. Freeze and rehearse (Dec 13 evening to Dec 14)

Owner: all.

1. Freeze: no new features after Dec 13 evening.
2. Run the full demo script 10 times. Pass: at least 8 of 10 go through without a stop or restart. Write down every failure.
3. Fix only what failed. After each fix, run 3 more full runs.
4. Record a backup video of one clean run (screen recording). Pass: it plays on a different laptop.
5. Prepare a fallback: the Vercel URL on a phone hotspot, plus the video.
6. Test on the demo laptop and the room Wi-Fi, not just at home.

### Step 8. Demo day (Dec 15)

1. Arrive early. Open the Lab, press Run once, check sound and projector.
2. Say first: "This is a simulation. The cars burned, so we built the software around them."
3. Show: dashboard, Lab, tour, room search, route comparison, savings (placeholders), drone layer.
4. If something breaks, switch to the backup video. Do not debug on stage.

### Accuracy runs (add to Step 7)

Do ten Lab runs: three at noise 0.0, four at 0.2, three at 0.6. Press Copy run log (CSV) and paste it into `docs/test-log.csv` or the results table. Pass: average wall match at 0.2 noise is 95% or better. The scores compare the map with the simulator's own floor plan. Say that out loud. The Lab grid is 50 cm per cell, so do not quote centimetre position accuracy from the Lab. The server mapper uses 50 mm cells.

### Automated test results, Dec 10 (headless Chrome, simulator only)

Run: Lab run, four views, 3D canvas, room search, route planning, edit click, savings, JSON export, kill R2, max noise, practice levels A/B/C with strategies, custom pick(), bad code, plan import (sample and a clean thin-line JPG), all six guides, ten pages at 1400 and 390 px, reduced motion.
Result: all pass after one fix. The thin-line plan JPG showed 97% open floor at the old default wall sensitivity 10, so the default is now 4. Still needs a human: how it looks, touch use on a phone, Quest 2, a messy phone photo of a real plan.

## 4. Demo script (about 5 minutes)

1. 20 s. The problem: indoor maps are old or expensive. Robots need them.
2. 60 s. Lab: press Run, two cars and the drone map the floor. Point at the height colours.
3. 45 s. 3D, then the tour. Search "Cold room" and walk there.
4. 60 s. Delivery: place three stops, show one robot against two and the percentage.
5. 45 s. Savings: enter the audience's own numbers. Say these are placeholders.
6. 30 s. Any robot, any drone: show the telemetry message and the drone endpoint.
7. 30 s. What is real and what is not (copy from the landing page).

## 5. Open risks and what we have not proved

- Nobody has told us they want camera-free mapping. The research found buyers who want cheap, fresh indoor maps, not buyers who care about cameras. Ask at least three people (robot fleet operators or store managers) before claiming demand.
- Market size figures from research are not verified.
- Savings results depend entirely on placeholder inputs. Replace them with a real customer's numbers or keep the "placeholder" label.
- Heights from the toy drone cannot be measured from video alone. The height layer is real only for an SDK drone with a range sensor.
- Quest 2, a real iPhone, the Blender render and the real Ascend drone are untested.
- The dashboard needs a Node 22.13 or newer server. It will not run on Vercel.
- Hero video asset is missing from the repo; the hero is drawn in code instead. A Higgsfield hero image was generated but could not be downloaded into the site.

## 6. Results log

| Step | Date | Run by | Result | Notes |
|---|---|---|---|---|
| 0 Baseline | | | | |
| 1 Core | | | | |
| 2 Lab | | | | |
| 3 Drone | | | | |
| 4 Landing and deploy | | | | |
| 5 Report and Blender | | | | |
| 6 Headset and phone | | | | |
| 7 Ten full runs | | | x / 10 | target 8 |
| 8 Demo day | | | | |

## 7. If time runs out, cut in this order

1. Blender render
2. Quest 2 headset
3. Toy drone adapter
4. PDF report
5. Savings card (keep only if inputs are real)

Never cut: simulator and dashboard, Lab Run, 3D tour, routes, the "this is a simulation" statement.

## Phone walk results (Dec 10)

Automated, no real phone:
- `server/test_phone.js` (part of `npm test`): synthetic accelerometer data gives 20 steps within 2, a square walk closes to 0 m, north maps to +y, bad input gets HTTP 400, path is capped at 4,000 points, HTTP post and read work.
- Browser run: simulated demo walk (28 steps, 19.6 m) on the phone page, the dashboard card shows 28 steps, the path, "Phone connected" and "Simulated walk". No console errors. No sideways scroll at 390 px.

Not tested: a real iPhone 11 (motion permission, compass, step accuracy on real walking), HTTPS with the self-signed certificate on the phone, drift over a long walk. Step length is a fixed 0.7 m you can change on the phone page, so real distance will be off until it is tuned. How to run it: `npm run start:https`, open the printed https address plus `/phone.html` on the phone, tap Start walking.

## DXF results (Dec 10)

Built: Lab can import an ASCII DXF (LINE, LWPOLYLINE, POLYLINE; units from the file, or guessed if missing; wall-named layers preferred; arcs, doors, text skipped and counted) and download the current walls as `spacers-walls.dxf` (metres, layer A-WALL).
Automated: `server/test_dxf.js` (in `npm test`) checks a 10 m x 6 m millimetre room, closed and old-style polylines, layer filter, unit guessing, binary/empty/non-DXF files rejected, and a grid to DXF to grid round trip with 0 cells different. Browser run: a 10 x 6 m DXF loaded and became map D (62% open floor), a text file that is not a DXF was refused with a clear message, the exported DXF (27 lines) re-imported as 12 x 8 m. No console errors.
Not tested: a real DXF from AutoCAD, Revit or SketchUp (blocks, curved walls, double-line walls and 3D files are not handled), IFC, DWG, PDF. Double-line walls from real drawings may come in thick; use the sensitivity slider. The drawing is scaled to fit the 12 x 8 m simulator map, so sizes are not kept.

### Real DXF test (Dec 10, Giraffe360 demo files)

Three real DXF files (one residential, two commercial, from Giraffe360, kept private and not in the repo) were run through the import. All three parse. They have no units in the file and are drawn in centimetres; the reader now guesses units from the plan size (3 to 60 m longest side, tries m, then cm, then mm) and says "assumed" on screen. The wall layer ("Walls") is found and used alone, and text, circles and other items are skipped and counted. Imported as map D, the cars map them to 99% to 100% coverage and 99% to 100% wall match.
Two findings: (1) the residential file draws each room as a closed outline with no door gaps, so 96 cells of rooms the cars cannot enter are filled in, and the page now says so. (2) The scoreboard counted solid wall interiors that no sensor can see, which gave 44% on imported plans; it now scores only wall cells that touch open floor. The maze runs are unchanged (about 98%) and max noise went from 85% to 90%.
Still not tried: DWG, files with blocks or curved walls, double-line walls, Revit or SketchUp exports.

## Walked space from phone taps (Dec 10)

On the phone page, Wall, Obstacle and Door buttons drop a mark 0.5 m (adjustable) ahead in the compass direction. `public/js/space.js` links wall taps into walls (corners found where two wall lines meet), cuts doors as gaps, places obstacles, paints a 0.5 m floor band along the walked path, and `walked.html` shows it flat, 2.5D and 3D with assumed heights (walls 2.5 m, obstacles 0.8 m). Everything on the page is labelled an estimate.
Automated: `server/test_space.js` (in `npm test`) builds a 4 x 4 m room from four wall taps and checks all corners and side middles are wall, door gap opens, obstacle placed, lone tap becomes a short wall, empty input, mark validation, undo, cap of 500 marks, reset. `test_phone.js` checks the mark and undo endpoints. Browser run with the simulated demo walk (4 wall taps, 1 obstacle, 1 door): flat, 2.5D and 3D views all draw a closed room with the door gap and the obstacle, no console errors.
Not tested: real taps on a real iPhone, compass drift over a real walk (walls will be rough), a large or curved room, LiDAR (a web page cannot switch it on; Pro phones would need a scan app and an import that is not built).

## Blender scene results (Dec 10)

Everything here is simulated. Nothing was checked on a real Quest.

- Models: 29,770 triangles in total over seven `.glb` files, the largest 751 kB, baked textures 1024 px, no real-time shadows. The browser drew about 26,000 triangles in 3D and 22,000 in Tour.
- Frame rate: 60 fps in Tour on a laptop (Quadro T2000), which is the screen's limit. This says nothing about the Quest 2 or its 72 fps target.
- `npm test` passes. Browser checks: no console errors or outside requests; patrol stayed on open floor over 25 s; both doors can be walked through; with two model files blocked, the old look returns with a message.
- Not checked: the voice clip by ear, controller input in a headset, comfort, scale and brightness in VR.
