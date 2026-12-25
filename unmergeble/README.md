# Spacer

Status: [WORK.md](WORK.md) · checklist [TODO.md](TODO.md)

Two cars (Raspberry Pi, Wi-Fi, ultrasonic sensors) post readings to a Node server. The server builds the map, stores everything in SQLite and pushes it to the dashboard. The browser only draws. How to run:

```bash
npm install
npm start                       # http://localhost:3000  (PORT, DB_PATH, CELL_MM, GRID_W, GRID_H, LOST_MS)
npm run simulate                # two fake cars -> server (options: --server --speed --seed --once)
npm test                        # navigation + server checks
API_KEY=secret npm start        # require x-api-key from the cars (simulator reads API_KEY too)
```

Pages:

- `/` - landing.
- `/dashboard.html` - live dashboard.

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
- `test-log.csv` is the template for logging actual vs estimated measurements per run.

Other endpoints: `POST /api/heartbeat`, `POST /api/mission/new`, `POST /api/mission/command {pause|resume|stop}`, `GET /api/state`, `/api/missions`, `/api/map.json`, `/api/readings?mission=&car=&from=&to=&format=csv|json` (JSON includes car paths). Live updates: WebSocket `/ws`.

A car with no reading for 3 s shows as lost. Pi client: `pi/car_client.py` — ABRA kit hardware edition (2x 28BYJ-48 + ULN2003 differential drive, SG90 pans the HC-SR04, step-count odometry). Edit the config block at the top (SERVER, CAR_ID, WHEEL_D, TRACK_W, BENCH). `BENCH=True` runs a hardware self-test and exits; `BENCH=False` explores. Wiring and power: `pi/HARDWARE.md`. Pi unlock, provision, course spec: `WORK.md`. Stdlib only on the car (urllib + gpiod); no requests needed.
