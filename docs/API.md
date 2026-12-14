# Spacer API (for developers)

Base URL: where you run `npm start` (default `http://localhost:3000`). Everything is JSON. If the server was started with `API_KEY`, every write (POST) needs the header `x-api-key: <key>`.

**In:** plain HTTP POST. **Out:** HTTP GET, plus a WebSocket that pushes live state to the dashboard. There is no WebSocket input channel.

## Send readings

| Route | Who | Body |
|---|---|---|
| `POST /api/observations` | any source (new) | observation v1, see `docs/schema/observation.v1.json` |
| `POST /api/readings` | the cars | `car_id`, `pose{x,y,theta}`, `ultrasonic{angles_deg,distances_mm,max_range_mm?,beam_deg?}` |
| `POST /api/heartbeat` | the cars | `car_id` |
| `POST /api/drone/telemetry` | drone | drone message, see `drone/` |
| `POST /api/phone/telemetry` | phone path | steps and compass |

### Observation example (wall segments from a room scan)
```bash
curl -s -X POST http://localhost:3000/api/observations -H 'content-type: application/json' -d '{
  "v":1,"source_id":"scan-1","source_type":"phone-lidar","kind":"wall_segments","sigma_mm":30,
  "segments":[{"x1":0.5,"y1":0.5,"x2":3.5,"y2":0.5},{"x1":3.5,"y1":0.5,"x2":3.5,"y2":2.0}]}'
```
Reply: `{"ack":true,"mission_id":1,"source_id":"scan-1","weight":2,"cells":...,"conflicts":[]}`.
`conflicts` lists wall cells that landed where the map already holds confident free space. They are reported, never hidden.

### How trust works
Each source type has a ceiling (`car`/`drone` 0.25, `vacuum` 0.4, `phone-lidar`/`fixed-sensor` 0.5, `laser-measurer` 1). Your `trust` is capped at it. Weight = round(trust x 4), 0 to 4; weight 0 is ignored. A weak source cannot erase a strong wall, a weak wrong wall cannot override confident free space, and a strong source can correct it (and is flagged). `sigma_mm` is stored for your own records and is not yet used to compute the weight.

## Read
`GET /api/state`, `/api/missions`, `/api/readings?...`, `/api/map.json`, `/api/map.dxf`, `/api/map/check`, `/api/replay?...`, `/api/drone/heights`, `/api/drone/flight`. `POST /api/route` plans routes. Live: WebSocket on the same host.

## Status of this API
Early. Not versioned beyond observation `v:1`, no OpenAPI file, one shared key. The input routes are limited per client: 300 requests a minute on readings, heartbeat and drone telemetry, 60 on observations (change with the `LIMIT_READINGS` and `LIMIT_OBSERVATIONS` environment variables); over the limit you get HTTP 429. All demo data is simulated. Owner id 9 is used for observation sources, so the dashboard may colour them as "other".

## Test without hardware
`npm run simulate` posts fake car readings to a running server. Replace it with your own sender; the server cannot tell the difference.
