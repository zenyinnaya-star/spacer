"use strict";
/**
 * Spacer server.
 *   cars (Wi-Fi, HTTP)  ->  this server  ->  SQLite (every reading)
 *                                          ->  mapping engine (occupancy grid)
 *                                          ->  WebSocket  ->  dashboard (draws only)
 * Run:  npm install && npm start      (Node 22.13+)
 */
const http = require("node:http");
const fs = require("node:fs");
const path = require("node:path");
const { WebSocketServer } = require("ws");
const { Mapper } = require("./mapper");
const dbm = require("./db");
const nav = require("./nav");
const Ai = require("./ai");
const Problems = require("./problems");
const Observations = require("./observations");
const KEYS = require("./keys").make(process.env);
const ROOMS = require("./rooms").make();
const MCP = require("./mcp").make({ get: k => { // answers MCP tool calls from the live data; read-only
	if (k === "state") return snapshot();
	if (k === "check") return checkMap(mapper);
	if (k === "map") { let body = null; exportMap(new URLSearchParams(), { writeHead() {}, setHeader() {}, end(b) { body = b; } }); try { return JSON.parse(body); } catch (e) { return null; } }
	return null;
} });
const { checkMap } = require("./mapcheck");
const Dxf = require("../public/js/dxf");
const { DroneLayer } = require("./drone");
const { PhoneTrack } = require("./phone");
const { spawn } = require("node:child_process");

const CFG = {
	port: +process.env.PORT || 3000,
	dbPath: process.env.DB_PATH || path.join(__dirname, "..", "data", "spacer.db"),
	cellMm: +process.env.CELL_MM || 50,
	width: +process.env.GRID_W || 80, // 80 x 50 cells at 50 mm = 4.0 m x 2.5 m
	height: +process.env.GRID_H || 50,
	lostMs: +process.env.LOST_MS || 3000, // no reading for this long = car is "lost"
	apiKey: process.env.API_KEY || "", // if set, cars must send it as the x-api-key header
	publicDir: path.join(__dirname, "..", "public")
};

const db = dbm.open(CFG.dbPath);
const mapper = new Mapper(CFG);
const drone = new DroneLayer(CFG);
const phone = new PhoneTrack();
const PROBLEMS_FILE = process.env.PROBLEMS_FILE || path.join(__dirname, "..", "data", "problems.jsonl");
const HOSTED = process.env.HOSTED === "1"; // behind a hosting proxy: every request looks local, so never trust "local", and read the real client from x-forwarded-for
function clientIp(req) { const f = HOSTED && String(req.headers["x-forwarded-for"] || "").split(",").pop().trim(); return f || req.socket.remoteAddress || "?"; }
const ingestHits = new Map(); // "ip|bucket" -> recent request times, per-client limit on the car/sensor input routes
function tooMany(req, bucket, max) { // true when this client sent more than max requests to this bucket in the last minute
	const key = clientIp(req) + "|" + bucket, now = Date.now();
	const a = (ingestHits.get(key) || []).filter(t => now - t < 60000);
	a.push(now); ingestHits.set(key, a);
	if (ingestHits.size > 2000) for (const [k, v] of ingestHits) if (!v.length || now - v[v.length - 1] > 60000) ingestHits.delete(k);
	return a.length > max;
}
const LIMIT_READINGS = Number(process.env.LIMIT_READINGS) || 300, LIMIT_OBSERVATIONS = Number(process.env.LIMIT_OBSERVATIONS) || 60; // per client per minute; a car sends about 40
let aiHits = [], probHits = []; // times of recent /api/command calls, for a simple rate limit
let mission = null; // { id, startedMs, state: running|paused|stopped, expected, history: [] }
const robots = new Map(); // car_id -> state
const events = []; // newest first, current mission
let pendingEvents = [],
	dirtyRobots = false,
	lastSample = -1;

const now = () => Date.now();
const tNow = () => (mission ? (now() - mission.startedMs) / 1000 : 0);
const round = (v, d = 3) => Math.round(v * 10 ** d) / 10 ** d;

/* ---------- mission lifecycle ---------- */
function newMission(expected = null) {
	if (mission) db.q.endMission.run(new Date().toISOString(), mission.id);
	mapper.reset();
	drone.reset();
	phone.reset();
	robots.clear();
	events.length = 0;
	pendingEvents = [];
	lastSample = -1;
	const id = db.newMission({ cellMm: CFG.cellMm, width: CFG.width, height: CFG.height, expected });
	mission = { id, startedMs: now(), state: "running", expected, history: [] };
	logEvent(null, "mission", "Mission started", "#" + String(id).padStart(3, "0"));
	dirtyRobots = true;
	sendSnapshotToAll();
	return mission;
}

function logEvent(car, kind, text, sub = "") {
	const e = { t: round(tNow(), 1), car_id: car, kind, text, sub };
	events.unshift(e);
	if (events.length > 30) events.length = 30;
	pendingEvents.push(e);
	db.q.addEvent.run(mission.id, e.t, car, kind, text, sub);
}

function commandFor() {
	return mission.state === "running" ? "go" : mission.state === "paused" ? "pause" : "stop";
}

/* ---------- server-side frontier planner ---------- */
function isFrontierIdx(i) {
	const { W, H, known: K } = mapper;
	if (K[i] !== 1) return false;
	const x = i % W,
		y = (i / W) | 0;
	return (x > 0 && K[i - 1] === 0) || (x < W - 1 && K[i + 1] === 0) || (y > 0 && K[i - W] === 0) || (y < H - 1 && K[i + W] === 0);
}

// BFS from the car's grid cell; returns {x,y} metres of the best unexplored frontier,
// biased away from other cars' current server targets to spread the two cars apart.
function computeTarget(r, others) {
	const { W, H, cell, known } = mapper;
	const gx = Math.floor(r.x / cell),
		gy = H - 1 - Math.floor(r.y / cell);
	if (gx < 0 || gx >= W || gy < 0 || gy >= H) return r.target_server;

	// Reuse existing target while it is still a frontier and not yet reached
	if (r.target_server) {
		const tx = Math.floor(r.target_server.x / cell),
			ty = H - 1 - Math.floor(r.target_server.y / cell);
		const ti = ty * W + tx;
		if (ti >= 0 && ti < W * H && isFrontierIdx(ti) && Math.hypot(gx - tx, gy - ty) > 1.5) return r.target_server;
	}

	const start = gy * W + gx;
	if (known[start] !== 1) return r.target_server;

	const dist = new Int16Array(W * H).fill(-1);
	dist[start] = 0;
	const q = [start];
	for (let h = 0; h < q.length; h++) {
		const i = q[h],
			x = i % W,
			y = (i / W) | 0;
		for (const nb of [x > 0 ? i - 1 : -1, x < W - 1 ? i + 1 : -1, y > 0 ? i - W : -1, y < H - 1 ? i + W : -1]) {
			if (nb >= 0 && known[nb] === 1 && dist[nb] < 0) {
				dist[nb] = dist[i] + 1;
				q.push(nb);
			}
		}
	}

	let best = -1,
		bc = 1e9;
	for (let i = 0; i < W * H; i++) {
		if (dist[i] <= 0 || !isFrontierIdx(i)) continue;
		let c = dist[i];
		for (const o of others) {
			if (!o.target_server) continue;
			const ox = Math.floor(o.target_server.x / cell),
				oy = H - 1 - Math.floor(o.target_server.y / cell);
			c += Math.max(0, 14 - Math.abs(ox - (i % W)) - Math.abs(oy - ((i / W) | 0))) * 2.5;
		}
		if (c < bc) {
			bc = c;
			best = i;
		}
	}

	if (best < 0) return null;
	return { x: round(((best % W) + 0.5) * cell), y: round((H - ((best / W) | 0) - 0.5) * cell) };
}

/* ---------- car input ---------- */
const ID_RE = /^[A-Za-z0-9_-]{1,16}$/;
function robotFor(id) {
	let r = robots.get(id);
	if (!r) {
		const n = Math.min(9, parseInt(id.replace(/\D/g, ""), 10) || robots.size + 1);
		r = { id, n, x: 0, y: 0, theta: 0, battery: null, status: "idle", lastSeen: 0, connected: false, readings: 0, distance: 0, ultrasonic: null, target: null, target_server: null, trail: [], trailSent: 0 };
		robots.set(id, r);
	}
	return r;
}

function touch(r, body) {
	const wasLost = r.readings > 0 && !r.connected;
	if (!r.readings && !r.lastSeen) logEvent(r.id, "link", "Car connected", "Wi-Fi");
	else if (wasLost) logEvent(r.id, "link", "Car reconnected", "Wi-Fi");
	r.lastSeen = now();
	r.connected = true;
	if (Number.isFinite(body.battery)) r.battery = Math.round(body.battery);
	if (typeof body.status === "string") r.status = body.status.slice(0, 24);
	dirtyRobots = true;
}

function ingestReading(body) {
	const err = m => {
		const e = new Error(m);
		e.status = 400;
		throw e;
	};
	if (!body || typeof body.car_id !== "string" || !ID_RE.test(body.car_id)) err("car_id must be 1-16 letters, digits, _ or -");
	const p = body.pose || {};
	if (![p.x, p.y, p.theta].every(Number.isFinite)) err("pose.x, pose.y and pose.theta (radians) must be numbers");
	const u = body.ultrasonic || {};
	const rel = u.angles_deg,
		dist = u.distances_mm;
	if (!Array.isArray(rel) || !Array.isArray(dist) || rel.length !== dist.length || rel.length > 64) err("ultrasonic.angles_deg and ultrasonic.distances_mm must be arrays of the same length (max 64)");
	if (![...rel, ...dist].every(v => v === null || Number.isFinite(v))) err("ultrasonic values must be numbers or null");
	// imu field is optional: { accel: [ax,ay,az], gyro: [gx,gy,gz] } in m/s² and rad/s.
	// Not yet used for correction — encoders-only odometry is the current source. An EKF fusing
	// IMU + encoders would reduce position drift between the two cars' maps.
	const max = Number.isFinite(u.max_range_mm) ? u.max_range_mm : 4000,
		beam = Number.isFinite(u.beam_deg) ? u.beam_deg : 20;
	const d = dist.map(v => (v === null ? 0 : v));

	const r = robotFor(body.car_id);
	if (r.readings && r.connected) r.distance += Math.hypot(p.x - r.x, p.y - r.y);
	touch(r, body);
	const t = round(tNow(), 2);
	r.x = p.x;
	r.y = p.y;
	r.theta = p.theta;
	r.readings++;
	r.ultrasonic = { rel_deg: rel, dist_mm: d, max_mm: max, beam_deg: beam };
	const last = r.trail[r.trail.length - 1];
	if (!last || Math.hypot(last[0] - p.x, last[1] - p.y) >= 0.02) r.trail.push([round(p.x), round(p.y)]);
	if (body.target && Number.isFinite(body.target.x) && Number.isFinite(body.target.y)) {
		const key = round(body.target.x, 2) + "," + round(body.target.y, 2);
		if (!r.target || r.target.key !== key) logEvent(r.id, "target", "Heading to frontier", "(" + round(body.target.x, 2) + ", " + round(body.target.y, 2) + ") m");
		r.target = { x: body.target.x, y: body.target.y, key };
	} else r.target = planTarget(r, p);

	db.q.addReading.run(mission.id, t, Number.isFinite(body.timestamp) ? body.timestamp : null, r.id, p.x, p.y, p.theta, r.battery, r.status, JSON.stringify(rel), JSON.stringify(d), Math.round(max), beam);
	mapper.apply({ x: p.x, y: p.y, theta: p.theta, rel_deg: rel, dist_mm: d, max_mm: max, beam_deg: beam }, r.n);
	if (mission.state === "running") {
		const others = [...robots.values()].filter(o => o.id !== r.id);
		r.target_server = computeTarget(r, others);
		if (!body.target) r.target = r.target_server;
	}
	return { ack: true, mission_id: mission.id, command: commandFor(), target: r.target ? { x: r.target.x, y: r.target.y } : null, path: r.path || [] };
}

// Called when the car sends no target of its own; delegates to the BFS planner.
function planTarget(r, p) {
	if (mission.state !== "running") {
		r.path = [];
		return null;
	}
	const others = [...robots.values()].filter(o => o !== r && o.connected);
	const f = computeTarget(r, others);
	if (!f) {
		r.path = [];
		if (r.status !== "complete") r.status = "complete";
		return null;
	}
	r.path = [];
	return f;
}

/* ---------- stats and messages ---------- */
function stats() {
	const free = mapper.free,
		wall = mapper.wall,
		area = mapper.cell ** 2;
	const cov = mission.expected ? Math.min(100, (free / mission.expected) * 100) : null;
	let dist = 0,
		rows = 0;
	robots.forEach(r => {
		dist += r.distance;
		rows += r.readings;
	});
	const t = tNow();
	const idx = Math.floor(t / 5);
	if (idx > lastSample) {
		// one coverage sample every 5 s of mission time
		while (mission.history.length <= idx) mission.history.push(cov ?? round(free * area, 2));
		lastSample = idx;
	}
	return { t: round(t, 1), state: mission.state, free, wall, known: free + wall, frontiers: mapper.frontierCount(), obstacles: wall, mapped_m2: round((free + wall) * area, 2), coverage_pct: cov === null ? null : round(cov, 1), distance_m: round(dist, 2), readings: rows, history: mission.history.slice(-6).map((v, i, a) => ({ t: (mission.history.length - a.length + i) * 5, v: round(v, 2) })), history_unit: cov === null ? "m2" : "pct" };
}

function robotMsg(r, withTrail) {
	const ago = r.lastSeen ? (now() - r.lastSeen) / 1000 : null;
	const o = { id: r.id, n: r.n, x: round(r.x), y: round(r.y), theta: round(r.theta), battery: r.battery, status: r.connected ? r.status : "lost", connected: r.connected, readings: r.readings, distance_m: round(r.distance, 2), last_seen_ago_s: ago === null ? null : round(ago, 1), ultrasonic: r.ultrasonic, target: r.target ? { x: r.target.x, y: r.target.y } : null };
	if (withTrail) o.trail = r.trail.slice(-800);
	return o;
}

function snapshot() {
	const g = mapper.encode();
	return { type: "snapshot", mission: { id: mission.id, state: mission.state, started_at: new Date(mission.startedMs).toISOString() }, grid: { width: mapper.W, height: mapper.H, cell_mm: mapper.cellMm, known: g.known, owner: g.owner }, robots: [...robots.values()].sort((a, b) => a.n - b.n).map(r => robotMsg(r, true)), events, stats: stats(), drone: drone.state(), phone: phone.state(), server_time: now() };
}

const wss = new WebSocketServer({ noServer: true });
function sendSnapshotToAll() {
	const s = JSON.stringify(snapshot());
	wss.clients.forEach(c => c.readyState === 1 && c.send(s));
}

// batch changes and push them to the dashboard about 10 times a second
setInterval(() => {
	if (!mission) return;
	if (wss.clients.size === 0) {
		mapper.dirty.clear();
		pendingEvents = [];
		dirtyRobots = false;
		robots.forEach(r => {
			r.trailSent = r.trail.length;
		});
		return;
	}
	const cells = mapper.takeDirty();
	if (!cells.length && !dirtyRobots && !pendingEvents.length && !drone.dirty && !phone.dirty) return;
	drone.dirty = false;
	phone.dirty = false;
	const trail_new = {};
	robots.forEach(r => {
		if (r.trail.length > r.trailSent) {
			trail_new[r.id] = r.trail.slice(r.trailSent);
			r.trailSent = r.trail.length;
		}
	});
	const msg = JSON.stringify({ type: "update", mission: { id: mission.id, state: mission.state }, cells, robots: [...robots.values()].sort((a, b) => a.n - b.n).map(r => robotMsg(r, false)), trail_new, events: pendingEvents, stats: stats(), drone: drone.state(), phone: phone.state() });
	pendingEvents = [];
	dirtyRobots = false;
	wss.clients.forEach(c => c.readyState === 1 && c.send(msg));
}, 100);

// link supervision: no reading for lostMs -> the car is lost (the car itself must stop when it cannot reach us)
setInterval(() => {
	if (!mission) return;
	robots.forEach(r => {
		if (r.connected && now() - r.lastSeen > CFG.lostMs) {
			r.connected = false;
			dirtyRobots = true;
			logEvent(r.id, "link", "Car lost", "no reading for " + CFG.lostMs / 1000 + " s");
		}
	});
}, 500);

/* ---------- exports ---------- */
function resolveMission(v) {
	if (!v || v === "current") return mission.id;
	const id = parseInt(v, 10);
	return Number.isFinite(id) ? id : mission.id;
}

function exportReadings(q, res) {
	const id = resolveMission(q.get("mission")),
		car = q.get("car") && q.get("car") !== "all" ? q.get("car") : null;
	const from = q.get("from") === null || q.get("from") === "" ? NaN : parseFloat(q.get("from")),
		to = q.get("to") === null || q.get("to") === "" ? NaN : parseFloat(q.get("to"));
	const rows = db.readings({ mission: id, car, from, to }),
		fmt = (q.get("format") || "json").toLowerCase();
	const base = "spacer-mission-" + String(id).padStart(3, "0") + "-readings";
	if (fmt === "csv") {
		const angles = rows.length ? rows[0].angles : [];
		const head = ["t_s", "car_id", "x_m", "y_m", "heading_deg", "battery", "status", ...angles.map((a, i) => "ultrasonic_" + (Number.isFinite(a) ? Math.round(a) : i) + "deg_mm")];
		const lines = [head.join(",")].concat(rows.map(r => [r.t, r.car_id, round(r.x, 3), round(r.y, 3), round(((((r.theta * 180) / Math.PI) % 360) + 360) % 360, 1), r.battery ?? "", r.status ?? "", ...r.distances].join(",")));
		res.writeHead(200, { "content-type": "text/csv; charset=utf-8", "content-disposition": `attachment; filename="${base}.csv"` });
		return res.end(lines.join("\n") + "\n");
	}
	const paths = {};
	rows.forEach(r => (paths[r.car_id] = paths[r.car_id] || []).push({ t_s: r.t, x_m: round(r.x, 3), y_m: round(r.y, 3), heading_deg: round(((((r.theta * 180) / Math.PI) % 360) + 360) % 360, 1) }));
	const m = db.q.getMission.get(id);
	const body = { mission: { id, started_at: m && m.started_at, cell_mm: m && m.cell_mm }, sensor: "ultrasonic", link: "wifi", filter: { car, from_s: Number.isFinite(from) ? from : null, to_s: Number.isFinite(to) ? to : null }, readings: rows.map(r => ({ t_s: r.t, car_id: r.car_id, x_m: round(r.x, 3), y_m: round(r.y, 3), theta_rad: round(r.theta), battery: r.battery, status: r.status, angles_deg: r.angles, distances_mm: r.distances, max_range_mm: r.max_range_mm, beam_deg: r.beam_deg })), paths };
	res.writeHead(200, { "content-type": "application/json", "content-disposition": `attachment; filename="${base}.json"` });
	res.end(JSON.stringify(body));
}

function exportMap(q, res) {
	const id = resolveMission(q.get("mission"));
	let m = mapper,
		own = null;
	if (id !== mission.id) {
		// rebuild an older mission from its stored readings
		const meta = db.q.getMission.get(id);
		if (!meta) return json(res, 404, { error: "no such mission" });
		m = new Mapper({ cellMm: meta.cell_mm, width: meta.width, height: meta.height });
		const nums = new Map();
		db.readings({ mission: id }).forEach(r => {
			if (!nums.has(r.car_id)) nums.set(r.car_id, Math.min(9, parseInt(r.car_id.replace(/\D/g, ""), 10) || nums.size + 1));
			m.apply({ x: r.x, y: r.y, theta: r.theta, rel_deg: r.angles, dist_mm: r.distances, max_mm: r.max_range_mm, beam_deg: r.beam_deg }, nums.get(r.car_id));
		});
		own = m;
	}
	const out = { mission: id, cell_mm: m.cellMm, width: m.W, height: m.H, origin: "bottom-left, +Y up, metres", legend: { 0: "unknown", 1: "free", 2: "wall" }, free_cells: m.free, wall_cells: m.wall, mapped_m2: round((m.free + m.wall) * m.cell ** 2, 2), grid: m.rows(m.known), owner: m.rows(m.owner), robots: id === mission.id ? [...robots.values()].sort((a, b) => a.n - b.n).map(r => robotMsg(r, true)) : [] };
	res.writeHead(200, { "content-type": "application/json", "content-disposition": `attachment; filename="spacer-mission-${String(id).padStart(3, "0")}-floor-map.json"` });
	res.end(JSON.stringify(out));
}

/** Wall cells as an ASCII DXF in metres (layer A-WALL, y up). Hearth's "Import plan" reads this as walls. */
function exportDxf(res) {
	const rows = Array.from({ length: mapper.H }, (_, y) => Array.from(mapper.known.slice(y * mapper.W, (y + 1) * mapper.W), v => (v === 2 ? "#" : ".")).join(""));
	const segs = Dxf.gridToSegments(rows, mapper.cell);
	if (!segs.length) return json(res, 409, { error: "no walls mapped yet" });
	res.writeHead(200, { "content-type": "application/dxf", "content-disposition": `attachment; filename="spacer-mission-${String(mission.id).padStart(3, "0")}-walls.dxf"` });
	res.end(Dxf.toDxf(segs, "A-WALL"));
}

/* ---------- replay and routing ---------- */
function replay(q, res) {
	const id = resolveMission(q.get("mission")),
		cars = {};
	let end = 0;
	db.readings({ mission: id }).forEach(r => {
		(cars[r.car_id] = cars[r.car_id] || []).push({ t: r.t, x: round(r.x), y: round(r.y), theta: round(r.theta) });
		end = Math.max(end, r.t);
	});
	const meta = db.q.getMission.get(id);
	json(res, 200, { mission: id, duration_s: end, cell_mm: meta && meta.cell_mm, cars });
}

function ingestDrone(body, store = true) {
	const first = !drone.last;
	const touched = drone.ingest(body);
	if (store) db.q.addDrone.run(mission.id, round(tNow()), JSON.stringify(body));
	if (first) logEvent(drone.last.robot_id, "drone", "Drone online", drone.last.source);
	return { ack: true, mission_id: mission.id, touched, ...drone.state() };
}
/** Replay a saved flight (the array from GET /api/drone/flight) into the current mission. */
function importFlight(b) {
	if (!b || !Array.isArray(b.messages)) throw Object.assign(new Error("send {messages: [...]}"), { status: 400 });
	if (b.messages.length > 20000) throw Object.assign(new Error("too many messages"), { status: 413 });
	let ok = 0;
	for (const m of b.messages) {
		ingestDrone(m);
		ok++;
	}
	return { imported: ok, ...drone.state() };
}
function route(b, res) {
	const stops = Array.isArray(b.stops) ? b.stops : [];
	if (!stops.length || stops.length > 12 || !stops.every(s => s && Number.isFinite(s.x) && Number.isFinite(s.y))) return json(res, 400, { error: "stops must be 1-12 points like {x, y} in metres" });
	let start = b.from && Number.isFinite(b.from.x) && Number.isFinite(b.from.y) ? b.from : null;
	if (!start) {
		const r = [...robots.values()].sort((a, c) => a.n - c.n)[0];
		if (r) start = { x: r.x, y: r.y };
	}
	const out = nav.planRoute(
		mapper,
		start,
		stops.map(s => ({ x: s.x, y: s.y }))
	);
	if (out.error) return json(res, 422, out);
	json(res, 200, { start, order: out.order, stops_ordered: out.order.map(i => stops[i]), length_m: out.length_m, est_seconds: round(out.length_m / 0.25, 0), path: out.path.map(q => ({ x: round(q.x), y: round(q.y) })) });
}

/* ---------- http ---------- */
const MIME = { ".html": "text/html; charset=utf-8", ".css": "text/css", ".js": "text/javascript", ".json": "application/json", ".png": "image/png", ".svg": "image/svg+xml", ".mp4": "video/mp4", ".mp3": "audio/mpeg", ".jpg": "image/jpeg", ".glb": "model/gltf-binary", ".ico": "image/x-icon" };
const json = (res, code, obj) => {
	res.writeHead(code, { "content-type": "application/json" });
	res.end(JSON.stringify(obj));
};

function readBody(req) {
	return new Promise((resolve, reject) => {
		let n = 0;
		const chunks = [];
		req.on("data", c => {
			n += c.length;
			if (n > 1e6) {
				reject(Object.assign(new Error("body too large"), { status: 413 }));
				req.destroy();
			} else chunks.push(c);
		});
		req.on("end", () => {
			try {
				resolve(chunks.length ? JSON.parse(Buffer.concat(chunks).toString()) : {});
			} catch {
				reject(Object.assign(new Error("invalid JSON"), { status: 400 }));
			}
		});
		req.on("error", reject);
	});
}

function serveStatic(req, res, pathname) {
	let rel = decodeURIComponent(pathname);
	if (rel === "/") rel = "/index.html";
	const file = path.normalize(path.join(CFG.publicDir, rel));
	if (!file.startsWith(CFG.publicDir)) return json(res, 403, { error: "forbidden" });
	fs.stat(file, (e, st) => {
		if (e || !st.isFile()) return json(res, 404, { error: "not found" });
		res.writeHead(200, { "content-type": MIME[path.extname(file)] || "application/octet-stream", "cache-control": "no-cache" });
		fs.createReadStream(file).pipe(res);
	});
}

const TLS = process.env.TLS_CERT && process.env.TLS_KEY ? { cert: fs.readFileSync(process.env.TLS_CERT), key: fs.readFileSync(process.env.TLS_KEY) } : null;
const makeServer = TLS ? (h) => require("https").createServer(TLS, h) : (h) => http.createServer(h);

// Simulated cars for the dashboard Start button: only when the page asks for them and no real car is connected.
let simChild = null;
function startSimCars() {
	if (simChild && simChild.exitCode === null) return false;
	if ([...robots.values()].some(r => r.connected)) return false;
	const args = [path.join(__dirname, "..", "simulator", "fake_cars.js"), "--drone", "--server", `${TLS ? "https" : "http"}://127.0.0.1:${CFG.port}`];
	simChild = spawn(process.execPath, args, { stdio: "ignore", env: { ...process.env, ...(TLS ? { NODE_TLS_REJECT_UNAUTHORIZED: "0" } : {}) } });
	simChild.on("error", () => {});
	return true;
}
process.on("exit", () => { try { if (simChild) simChild.kill(); } catch (e) {} });

const server = makeServer(async (req, res) => {
	let url;
	try { url = new URL(req.url, "http://x"); } catch (e) { return json(res, 400, { error: "Bad address." }); } // a malformed address such as "//" must not crash the server
	const p = url.pathname;
	try {
		if (p === "/mcp") { // MCP over HTTP: read-only tools, so no key is needed; rate-limited
			if (req.method === "GET" || req.method === "DELETE") { res.writeHead(405, { allow: "POST" }); return res.end(); }
			if (req.method !== "POST") return json(res, 405, { error: "POST only" });
			if (tooMany(req, "mcp", 120)) return json(res, 429, { error: "Too many requests. Slow down." });
			const b = await readBody(req), outs = (Array.isArray(b) ? b : [b]).map(m => MCP.handle(m)).filter(Boolean);
			if (!outs.length) { res.writeHead(202); return res.end(); }
			return json(res, 200, Array.isArray(b) ? outs : outs[0]);
		}
		if (!p.startsWith("/api/")) return serveStatic(req, res, p);
		// Key check: all non-GET /api/ calls require the correct X-Api-Key header when API_KEY is set
		if (KEYS.on && req.method !== "GET" && p !== "/api/command" && p !== "/api/problems") { // /api/command only suggests commands; it changes nothing on the server
			if (!KEYS.ok(req.headers["x-api-key"])) return json(res, 401, { error: "missing or wrong X-Api-Key header" });
		}
		if (req.method === "GET" && p === "/api/problems/groups") return json(res, 200, Problems.GROUPS);
		if (p === "/api/problems" && req.method === "POST") { // public form: small, rate-limited, stored in a local file
			const now = Date.now(); probHits = probHits.filter(t => now - t < 60000);
			if (probHits.length >= 10) return json(res, 429, { error: "Too many submissions. Wait a minute." });
			probHits.push(now);
			const v = Problems.validate(await readBody(req));
			if (v.error) return json(res, 400, { error: v.error });
			Problems.save(PROBLEMS_FILE, v.ok);
			return json(res, 200, { ok: true });
		}
		if (p === "/api/problems" && req.method === "GET") { // reading answers: this computer only, or the API key
			const a = req.socket.remoteAddress || "", local = !HOSTED && (a === "127.0.0.1" || a === "::1" || a === "::ffff:127.0.0.1");
			if (!local && !(KEYS.on && KEYS.ok(req.headers["x-api-key"]))) return json(res, 403, { error: "Only this computer, or the API key, can read submissions." });
			return json(res, 200, Problems.list(PROBLEMS_FILE));
		}
		if (req.method === "GET" && p === "/api/command/status") { const c = Ai.config(process.env); return json(res, 200, { ai: c.on, why: c.on ? "" : c.why }); }
		if (req.method === "POST" && p === "/api/command") {
			const now = Date.now(); aiHits = aiHits.filter(t => now - t < 60000);
			if (aiHits.length >= 20) return json(res, 429, { error: "Too many requests. Wait a minute." });
			aiHits.push(now);
			const b = await readBody(req), c = b && typeof b.context === "object" && b.context ? b.context : {};
			const num = v => (Number.isFinite(v) ? v : 0), ctx = {
				W: num(c.W), H: num(c.H), cell: num(c.cell),
				rooms: (Array.isArray(c.rooms) ? c.rooms : []).slice(0, 20).map(r => ({ name: String(r && r.name || "").slice(0, 40), cx: num(r && r.cx), cy: num(r && r.cy) })),
				shelves: (Array.isArray(c.shelves) ? c.shelves : []).slice(0, 60).map(q => [num(q && q[0]), num(q && q[1])])
			};
			const r = await Ai.ask(b && b.text, ctx, process.env);
			return json(res, r.unavailable ? 503 : 200, r);
		}
		if (req.method === "GET" && p === "/api/config") return json(res, 200, { key_required: KEYS.on });
		if (req.method === "GET" && p === "/api/state") return json(res, 200, snapshot());
		if (req.method === "GET" && p === "/api/missions") return json(res, 200, db.q.missions.all());
		if (req.method === "GET" && p === "/api/readings") return exportReadings(url.searchParams, res);
		if (req.method === "GET" && p === "/api/map.json") return exportMap(url.searchParams, res);
		if (req.method === "GET" && p === "/api/map.dxf") return exportDxf(res);
		if (req.method === "GET" && p === "/api/map/check") return json(res, 200, checkMap(mapper));
		if (req.method === "POST" && (p === "/api/readings" || p === "/api/heartbeat" || p === "/api/drone/telemetry") && tooMany(req, "readings", LIMIT_READINGS)) return json(res, 429, { error: "Too many requests. Slow down." });
		if (req.method === "POST" && p === "/api/observations" && tooMany(req, "observations", LIMIT_OBSERVATIONS)) return json(res, 429, { error: "Too many requests. Slow down." });
		if (req.method === "POST" && (p === "/api/readings" || p === "/api/heartbeat" || p === "/api/observations") && KEYS.on && !KEYS.ok(req.headers["x-api-key"])) return json(res, 401, { error: "missing or wrong x-api-key" });
		if (req.method === "GET" && p === "/api/replay") return replay(url.searchParams, res);
		if (req.method === "POST" && p === "/api/drone/telemetry" && KEYS.on && !KEYS.ok(req.headers["x-api-key"])) return json(res, 401, { error: "missing or wrong x-api-key" });
		if (req.method === "POST" && p === "/api/drone/telemetry") return json(res, 200, ingestDrone(await readBody(req)));
		if (req.method === "POST" && p === "/api/phone/telemetry" && KEYS.on && !KEYS.ok(req.headers["x-api-key"])) return json(res, 401, { error: "missing or wrong x-api-key" });
		if (req.method === "POST" && p === "/api/phone/telemetry") return json(res, 200, phone.ingest(await readBody(req)));
		if (req.method === "POST" && (p === "/api/phone/mark" || p === "/api/phone/undo") && KEYS.on && !KEYS.ok(req.headers["x-api-key"])) return json(res, 401, { error: "missing or wrong x-api-key" });
		if (req.method === "POST" && p === "/api/phone/mark") return json(res, 200, phone.addMark(await readBody(req)));
		if (req.method === "POST" && p === "/api/phone/undo") return json(res, 200, phone.undoMark());
		if (req.method === "GET" && p === "/api/addresses") {
			const ips = [];
			for (const list of Object.values(require("os").networkInterfaces())) for (const a of list || []) if (a.family === "IPv4" && !a.internal) ips.push(a.address);
			return json(res, 200, { protocol: TLS ? "https" : "http", port: CFG.port, ips });
		}
		if (req.method === "GET" && p === "/api/phone/path") return json(res, 200, phone.state());
		if (req.method === "POST" && p === "/api/drone/import") return json(res, 200, importFlight(await readBody(req)));
		if (req.method === "GET" && p === "/api/drone/heights") return json(res, 200, { cell_mm: CFG.cellMm, width: CFG.width, height: CFG.height, ...drone.state(), heights: drone.heights() });
		if (req.method === "GET" && p === "/api/drone/flight") return json(res, 200, { mission: mission.id, messages: db.q.droneFlight.all(resolveMission(url.searchParams.get("mission")) ?? mission.id).map(r => JSON.parse(r.msg)) });
		if (req.method === "POST" && p === "/api/route") return route(await readBody(req), res);
		if (req.method === "POST" && p === "/api/observations") { // any source, one standard message (see docs/API.md)
			const v = Observations.validate(await readBody(req));
			if (v.error) return json(res, 400, { error: v.error });
			return json(res, 200, { ack: true, mission_id: mission.id, ...Observations.apply(mapper, v.ok) });
		}
		if (req.method === "POST" && p === "/api/readings") return json(res, 200, ingestReading(await readBody(req)));
		if (req.method === "POST" && p === "/api/heartbeat") {
			const b = await readBody(req);
			if (typeof b.car_id !== "string" || !ID_RE.test(b.car_id)) return json(res, 400, { error: "car_id required" });
			touch(robotFor(b.car_id), b);
			return json(res, 200, { ack: true, mission_id: mission.id, command: commandFor() });
		}
		if (req.method === "POST" && p === "/api/mission/new") {
			const b = await readBody(req);
			const m = newMission(Number.isFinite(b.expected_free_cells) ? b.expected_free_cells : null);
			return json(res, 200, { mission_id: m.id });
		}
		if (req.method === "POST" && p === "/api/mission/command") {
			const b = await readBody(req),
				map = { pause: "paused", resume: "running", start: "running", stop: "stopped" };
			if (!map[b.command]) return json(res, 400, { error: "command must be start, pause, resume or stop" });
			mission.state = map[b.command];
			if (b.command === "start" && b.simulate === true && startSimCars()) logEvent(null, "command", "Simulated cars started", "no real car was connected");
			logEvent(null, "command", { pause: "Mission paused", resume: "Mission resumed", start: "Mission started", stop: "Mission stopped" }[b.command], "sent to all cars");
			dirtyRobots = true;
			return json(res, 200, { state: mission.state });
		}
		json(res, 404, { error: "unknown endpoint" });
	} catch (e) {
		json(res, e.status || 500, { error: e.message });
	}
});

server.on("upgrade", (req, socket, head) => {
	let u; try { u = new URL(req.url, "http://x"); } catch { return socket.destroy(); }
	const rm = /^\/rooms\/([a-z0-9]{4,12})$/.exec(u.pathname);
	if (rm) {   // shared design room: anyone with the code can join; when keys are on, writing needs a key
		if (KEYS.on && !KEYS.ok(u.searchParams.get("key") || "")) { socket.write("HTTP/1.1 401 Unauthorized\r\n\r\n"); return socket.destroy(); }
		if (tooMany(req, "rooms", 30)) { socket.write("HTTP/1.1 429 Too Many Requests\r\n\r\n"); return socket.destroy(); }
		return wss.handleUpgrade(req, socket, head, ws => ROOMS.join(ws, rm[1]));
	}
	if (u.pathname !== "/ws") return socket.destroy();
	wss.handleUpgrade(req, socket, head, ws => {
		wss.emit("connection", ws);
		ws.send(JSON.stringify(snapshot()));
	});
});

newMission();
server.listen(CFG.port, () => console.log(`Spacer server on ${TLS ? "https" : "http"}://localhost:${CFG.port}  (db: ${CFG.dbPath}, grid ${CFG.width}x${CFG.height} @ ${CFG.cellMm} mm)`));
const stop = () => {
	try {
		db.q.endMission.run(new Date().toISOString(), mission.id);
		db.close();
	} catch {}
	process.exit(0);
};
process.on("SIGINT", stop);
process.on("SIGTERM", stop);
