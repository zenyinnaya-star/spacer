# Spacer

**Live site: https://spacer-2uwp.onrender.com**

Spacer maps the inside of a building with cheap hardware, shows the map live, and lets you design and test a space before anyone walks into it. Cars, a drone or just a phone can be the mapper. You can work by hand (Manual) or tell an AI what you want (AI).

## The problem

Most buildings have no usable map. Old floor plans are wrong or missing, and a proper LiDAR scan needs expensive gear and a trained operator. Without a map you cannot plan a route, place shelves, check that a bed fits through a door, or send a robot anywhere safely.

Spacer solves that in three steps:

1. **Map it.** Two small cars (Raspberry Pi, ultrasonic sensor) explore a floor and share one map. A drone adds heights. If you have no cars or no drone, walk the room with a phone: it counts steps and reads the compass. A phone with LiDAR gives better depth, but it is a bonus, not a requirement.
2. **See it.** The Dashboard draws the map live as the cars build it, with Start, Pause, Stop and a safety stop if a car goes quiet.
3. **Use it.** The Lab (a simulated warehouse) and the Designer (build a room, place props, run the cars through it) let you plan routes, test layouts and try what-ifs before real hardware is involved.

## How it fits together

![Spacer architecture: cars, drone and phone send readings over Wi-Fi to one Node server, which builds the map, stores it in SQLite and pushes it to the browser pages](docs/architecture.svg)

Everything is on one Wi-Fi network. Cars, the drone and the phone post readings to the Node server. The server builds the 5 cm map, plans where each car goes next, stores every reading in SQLite, and pushes updates to the browser over a WebSocket. The browser only draws.

## What is in it

Each page has two modes, switched with the Manual / AI bar: **Manual** is buttons and panels, **AI** docks a chat next to the 3D map.

### Lab: simulated warehouse

Two cars and a drone map a warehouse in the browser, no hardware needed. Views: flat, 2.5D, 3D and a first-person tour. Also routes, what-if shelves and a savings estimate.

| Manual | AI |
| --- | --- |
| ![Lab, manual mode](docs/screenshots/lab-manual.png) | ![Lab, AI mode](docs/screenshots/lab-ai.png) |

In AI mode you type things like "put a shelf at 5,3, then take me to the cold room". The AI can only use the Lab's own commands, and each one is checked before it runs.

### Dashboard: the live map

The real server's map, the cars' positions and paths, battery, events, and Start / Pause / Stop / Reset. "Connect devices" gives copy-paste lines to put a real car or drone on the same Wi-Fi, and a red Stop All Cars button. "Open map in Lab" sends the live map to the Lab as map D.

| Manual | AI |
| --- | --- |
| ![Dashboard, manual mode](docs/screenshots/dashboard-manual.png) | ![Dashboard, AI mode](docs/screenshots/dashboard-ai.png) |

![Dashboard, Connect devices](docs/screenshots/dashboard-connect-devices.png)

The Dashboard AI answers questions about the live map and cars and can write Python car scripts in a code block for you to copy. It cannot send anything to the cars itself.

### Designer: build a room, then map it

Pick a starter (empty room, studio flat, two-bedroom home, office) or a real mapped floor, place props, then run the simulated cars through it to check they can map it. Scenes save as `spacer-scene` JSON.

| Manual | AI |
| --- | --- |
| ![Designer, manual mode](docs/screenshots/designer-manual.png) | ![Designer, AI mode](docs/screenshots/designer-ai.png) |

In AI mode you say "start from the office and put four desks in a row" and the AI places the props.

### Using your own AI

Bring your own key for Claude, OpenAI, Mistral, Groq, OpenRouter or any OpenAI-style address. Press Connect to list the models on your account, then pick one. The key stays in your browser tab, is never saved, is never sent to Spacer's server and is cleared when you close the tab. The Connections tab lets the chat use tools from an MCP server you add (https only; it asks before each external tool runs).

### Command line

Build and map a room from a terminal. See [Command line](#command-line) below.

## Tech stack

| Part | What it uses | How it works |
| --- | --- | --- |
| Server | Node.js 22.13+, `ws`, built-in `node:sqlite` | One process: HTTP API, WebSocket push, static pages. `server/mapper.js` turns readings into a 5 cm grid, `server/nav.js` picks frontiers and plans paths (A\*, 2-opt for stop order). Only dependency is `ws`. |
| Database | SQLite | Every reading, mission and path is stored, so a mission can be replayed and exported as CSV or JSON. |
| Cars | Raspberry Pi, Python (standard library plus `gpiod`), HC-SR04 ultrasonic on an SG90 servo, 2x 28BYJ-48 steppers | Sweeps the sensor, counts steps for position, posts to `/api/readings`, and stops on any reply other than `go` or when the server is unreachable. |
| Drone | Node or Python adapters | Posts height readings to `/api/drone/telemetry`. SDK readings are trusted more than video estimates. |
| Phone | Browser page (`phone.html`) | Counts steps and reads the compass, posts an estimated walk. Drifts, so it is marked as an estimate. |
| Dashboard | Plain HTML, CSS and JavaScript | Draws what the server pushes over the WebSocket. |
| Lab and Designer | Three.js, plain JavaScript | 3D scene in the browser. The car engine (`public/js/carcore.js`) is shared by the Designer and the command line. |
| AI | Browser `fetch` straight to your provider | Only a fixed set of tool calls can run, with clamped values. No key is stored or proxied. |
| MCP | `public/js/mcp.js` (browser client) and `tools/mcp_stdio.js` (server) | Lets an AI read Spacer's state and use its tools. |
| Command line | `tools/spacer.js` | Headless version of the Designer and simulator. |
| Tests | `npm test` | Chain of `server/test_*.js` checks. |

## Illustrations

The site's drawings are hand-made SVGs in `public/assets/art/`: the cars (`car-r1.svg`, `car-r2.svg`), the drone (`pv-drone.svg`), the room plan (`pv-plan.svg`), the route (`pv-route.svg`), the sonar beam (`sonar.svg`), the safety shield (`pv-shield.svg`), the Lab (`pv-lab.svg`) and the hero scenes. The logos of AI providers are not drawn; if you want them in the provider badge, add the official files to `public/assets/logos/` (see the README there).


Two cars (Raspberry Pi, Wi-Fi, ultrasonic sensors) post readings to a Node server. The server builds the map, stores everything in SQLite and pushes it to the dashboard. The browser only draws. How to run:

```bash
npm install
npm start                       # http://localhost:3000  (PORT, DB_PATH, CELL_MM, GRID_W, GRID_H, LOST_MS)
npm run simulate                # two fake cars -> server (options: --server --speed --seed --once)
npm test                        # navigation + server checks
API_KEY=secret npm start        # require x-api-key from the cars (simulator reads API_KEY too)
```

Pages (live on the site above, or run locally):

- `/` - landing.
- `/dashboard.html` - live dashboard (needs the Node server).
- `/lab.html` - simulated Lab: two cars and a drone map a warehouse, with 2D / 2.5D / 3D views, a first-person tour, room search, delivery routes (1 vs 2 robots), what-if shelves, a savings estimate and a WebXR button (headset view not tested). Runs in the browser alone.

Everything in the Lab is simulated. The savings numbers use placeholder inputs, not measured results.

## Car API

`POST /api/readings`

```json
{ "car_id": "R1", "timestamp": 1734289200000, "status": "exploring", "battery": 82, "pose": { "x": 2.41, "y": 1.27, "theta": 0.82 }, "ultrasonic": { "angles_deg": [-40, 0, 40], "distances_mm": [820, 640, 1100], "max_range_mm": 2000, "beam_deg": 25 } }
```

Reply: `{ack, mission_id, command: "go"|"pause"|"stop"}`. Stop the motors on anything but `go`, or when the server is unreachable. World frame: metres, +X right, +Y up. Angles are relative to heading, CCW positive.

Reply also carries `target` and `path` (list of `{x,y}` waypoints in metres). If a car does not send its own `target`, the server picks its next frontier (cheapest, keeping clear of the other cars' targets) and sends the path to it. Send `x-api-key` on `/api/readings` and `/api/heartbeat` when the server runs with `API_KEY=...`.

New in this version:

- `POST /api/route {stops:[{x,y}], from?}` -> best stop order (A\* + 2-opt), full path, length. The dashboard's Logistics route card uses it.
- `GET /api/replay?mission=current|N` -> every car's timestamped path. The dashboard's Replay card plays it.
- `POST /api/mission/command {start|pause|resume|stop}`; Reset map = `POST /api/mission/new`.
- `docs/test-log.csv` is the template for logging actual vs estimated measurements per run.

Other endpoints: `POST /api/heartbeat`, `POST /api/mission/new`, `POST /api/mission/command {pause|resume|stop}`, `GET /api/state`, `/api/missions`, `/api/map.json`, `/api/readings?mission=&car=&from=&to=&format=csv|json` (JSON includes car paths). Live updates: WebSocket `/ws`.

A car with no reading for 3 s shows as lost. Pi client: `pi/car_client.py` — ABRA kit hardware edition (2x 28BYJ-48 + ULN2003 differential drive, SG90 pans the HC-SR04, step-count odometry). Set the server address and car id from the environment (`SPACER_SERVER=http://<laptop-ip>:3000 CAR_ID=R2 SPACER_BENCH=0 python3 pi/car_client.py`) or edit the config block at the top (WHEEL_D, TRACK_W and the rest). The kit has no battery gauge, so the car reports battery as n/a and the low-battery stop is off until you add one. No IMU is used. `python3 pi/dry_run.py` tests the safety logic with no hardware. `BENCH=True` runs a hardware self-test and exits; `BENCH=False` explores. Wiring and power: `pi/HARDWARE.md`. Stdlib only on the car (urllib + gpiod); no requests needed.

## Drone connector

Drones send the same kind of message as cars, to `POST /api/drone/telemetry` (send `x-api-key` if the server has `API_KEY`).

```json
{ "type": "telemetry", "robot_id": "D1", "robot_type": "aerial", "source": "sdk", "pose": { "x": 2.4, "y": 1.3, "z": 3.1, "theta": 0 }, "height_below": 1.6, "confidence": 0.95 }
```

- `source: "sdk"` (confidence up to 1.0, default 0.95): drones with a real height or range reading.
- `source: "video-estimate"` (confidence capped at 0.8, default 0.5): height guessed from a video feed.
- `POST /api/drone/import {messages: [...]}` loads a recorded flight; `GET /api/drone/heights` returns the height grid; `GET /api/drone/flight?mission=` returns what was stored.
- Cars see walls only. Cells with no drone reading are drawn at an assumed 2.5 m and marked as assumed.

Adapters:

- `node drone/sdk_adapter.js --server http://localhost:3000 --file flight.jsonl` maps your SDK log lines (`x, y, alt, down_range`) to the standard message. Use `--map map.json` to rename fields.
- `python3 drone/toy_adapter.py clip.mp4 --altitude 2 --fov 80 --start 1,1` is experimental. It estimates the drone's track from the video and sends low-confidence readings. It does not measure object heights. Only tested on a synthetic clip, not on the Ascend ASC-2680.
- `node simulator/fake_cars.js --drone` runs a simulated drone sweep next to the simulated cars.

## Tools

- `tools/make_props.py` builds the Blender models (crate, shelf, desk, chair, plant) into `public/assets/models/props.glb`. The Lab loads them in the 3D view and tour. Object names come from the simulation, not from a recognizer.
- `tools/blender/` builds the warehouse, the two cars and the drone in Blender (`spacer_scene.py`), bakes the lighting and exports `public/models/*.glb` (`export_models.py`); `render_previews.py` makes still pictures. The Lab shows the warehouse in the 3D view and Tour on level C only, and the car and drone models in every view. In Tour and VR, a demo patrol keeps them moving when no mapping run is active; it is decoration, not mapping data. Textures (`public/textures/`) and the voice clip (`public/audio/mapping.mp3`) were generated with Higgsfield. Not tried on a headset.
- `tools/make_report.py` makes a one-page PDF from a map exported with the Lab's "Copy map JSON".
- `tools/blender_build.py` builds a 3D scene (GLB or .blend, optional fly-through render) from the same JSON. The GLB export is tested; the render is not.

## Deploy

- Static pages (landing, Lab): Vercel serves `public/` using `vercel.json`. Vercel cannot run the WebSocket server, so the dashboard and the car API need a host that runs Node 22.13 or newer (a laptop, a Pi, or a small VM).
- Scope and testing plan: `docs/SCOPE_AND_TESTING.md`.

## Start page, guides and practice mode

- `public/start.html` asks who you are (architect, business, student, developer, robotics, personal) and opens `lab.html#for=<type>`.
- The Lab then shows a short guide with "Show me" buttons and only the panels that type needs. Panels are collapsible; "Show all panels" brings back the rest.
- Practice panel: pick a level (A empty room, B rooms and corridors, C maze, D your imported plan) and an exploration strategy, or write your own `pick(frontiers, robot)` function. It runs in your own browser tab only.
- Floor plan import: upload a picture of a plan; it becomes a 50 cm grid layout sketch (not a drawing-grade model).

## Phone walk

`phone.html` turns a phone into a walking tracker. It counts steps and reads the compass, then posts its estimated position to `POST /api/phone/telemetry`. The dashboard has a Phone walk card with the path. The path drifts and a phone without LiDAR sees no walls, so this shows the real-data pipeline, not mapping. iPhone needs HTTPS: run `npm run start:https` and open the printed address. The "Demo walk (simulated)" button works on any device and is labelled as simulated.

## DXF

In the Lab, Import a floor plan also accepts an ASCII `.dxf` (straight walls). Export has Download walls as DXF. Code is in `public/js/dxf.js`, tests in `server/test_dxf.js`.

The Lab Phone walk card shows a QR code for the phone page using the laptop network address (`GET /api/addresses`), so scanning it with the phone camera opens the page. The QR library is `public/js/vendor/qrcode.js` (qrcode-generator 1.4.4, MIT).

`walked.html` turns a phone walk plus Wall, Obstacle and Door taps into an estimated room, shown flat, 2.5D and 3D. It is an estimate: compass drift and assumed heights apply. Code: `public/js/space.js`, tests: `server/test_space.js`.

## Command line

Build and map a room without opening the website:

```
npx github:zenyinnaya-star/spacer new office room.json
npx github:zenyinnaya-star/spacer add room.json bed_single 3 2 0 2 1.5
npx github:zenyinnaya-star/spacer map room.json      # two simulated cars map it, prints the map
```

Or install it once: `npm i -g github:zenyinnaya-star/spacer`, then use `spacer new office room.json`. (`node tools/spacer.js ...` also works from a clone.)

`room.json` opens in the Designer (File, Open scene). `node tools/spacer.js help` lists everything, including `ask` (an AI edits the room with your own key from `SPACER_PROVIDER`, `SPACER_KEY`, `SPACER_MODEL`; never saved) and `live state|map|check` for the real cars.
