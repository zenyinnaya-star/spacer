"use strict";
// Fake cars (and, with --drone, a fake drone). Drives two simulated cars through a random maze and sends their readings to the Spacer server over HTTP, exactly the way real cars will. Use it to test car -> server -> dashboard before the hardware works. node simulator/fake_cars.js [--server http://localhost:3000] [--speed 1] [--seed 1037] [--once] [--drone] [--toy]  (--drone adds a drone that sweeps the maze and sends height readings; --toy makes it a noisy video-estimate source)
const sim = require("./sim-core");
const args = process.argv.slice(2);
const opt = (k, d) => {
	const i = args.indexOf("--" + k);
	return i >= 0 ? args[i + 1] : d;
};
const DRONE = args.includes("--drone") || args.includes("--toy"),
	TOY = args.includes("--toy");
const SERVER = opt("server", "http://localhost:3000").replace(/\/$/, "");
const KEY = opt("key", process.env.API_KEY || "");
const SPEED = parseFloat(opt("speed", "1")),
	ONCE = args.includes("--once"),
	SEND_MS = 250;
let seed = parseInt(opt("seed", "1037"), 10);

const { newSim, update, H, CELL_MM, RANGE, RAYS } = sim;
const norm = deg => {
	deg %= 360;
	if (deg > 180) deg -= 360;
	if (deg <= -180) deg += 360;
	return deg;
};
const noise = () => (Math.random() + Math.random() + Math.random() - 1.5) * 6; // about +/- 5 mm

let S,
	serverMission = null,
	sentAt = 0,
	command = "go",
	failing = 0;

async function post(path, body) {
	const h = { "content-type": "application/json" };
	if (KEY) h["x-api-key"] = KEY;
	const res = await fetch(SERVER + path, { method: "POST", headers: h, body: JSON.stringify(body) });
	if (!res.ok) throw new Error(path + " -> " + res.status + " " + (await res.text()));
	return res.json();
}

async function startMission() {
	S = newSim(seed);
	// Do not pass expected_free_cells: the server's beam-spreading ray-caster marks more cells free than the simulator's discrete grid, so coverage_pct would hit 100% prematurely. Without it the dashboard shows actual mapped area (m²) which is more accurate here.
	const r = await post("/api/mission/new", {});
	serverMission = r.mission_id;
	D = null;
	console.log(`mission ${serverMission}: maze seed ${seed}, ${S.totalFree} free cells`);
}

function readingFor(r) {
	// simulator rays are in world (canvas) angles, y down. Convert to the real-car convention: pose in metres with +Y up, theta in radians CCW, ray angles in degrees relative to the car heading.
	const theta = -r.hdg,
		angles = [],
		dists = [],
		max = RANGE * CELL_MM;
	for (let k = 0; k < RAYS; k++) {
		const a = (k / RAYS) * Math.PI * 2;
		angles.push(+norm(((-a - theta) * 180) / Math.PI).toFixed(1));
		const d = Math.hypot(r.ends[k * 2] - r.x, r.ends[k * 2 + 1] - r.y) * CELL_MM;
		dists.push(d >= max - 1 ? max : Math.max(20, Math.round(d + noise())));
	}
	const t = r.target;
	return {
		car_id: r.id,
		timestamp: Date.now() / 1000,
		status: S.done ? "complete" : r.status,
		battery: Math.max(20, Math.round(100 - ((r.dist * CELL_MM) / 1000) * 1.2)),
		pose: { x: +((r.x * CELL_MM) / 1000).toFixed(3), y: +(((H - r.y) * CELL_MM) / 1000).toFixed(3), theta: +theta.toFixed(4) },
		target: t >= 0 && !S.done ? { x: +((((t % sim.W) + 0.5) * CELL_MM) / 1000).toFixed(3), y: +(((H - ((t / sim.W) | 0) - 0.5) * CELL_MM) / 1000).toFixed(3) } : undefined,
		ultrasonic: { angles_deg: angles, distances_mm: dists, max_range_mm: max, beam_deg: 360 / RAYS }
	};
}

// Fake drone: flies a lawnmower pattern over the whole floor and reports the height of whatever is below it.
let D = null;
function newDrone() {
	const wp = [];
	for (let r = 0, y = 2; y < H; y += 4, r++) wp.push(r % 2 ? [sim.W - 2, y] : [2, y], r % 2 ? [2, y] : [sim.W - 2, y]);
	D = { x: 2, y: 2, wp };
}
function heightBelow(cx, cy) {
	if (S.truth[cy * sim.W + cx] === 0) return 0;
	let walls = 0;
	for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) if (S.truth[(cy + dy) * sim.W + cx + dx] !== 0) walls++;
	return walls <= 2 ? 0.8 : 2.5; // short stubs read as low obstacles, long runs as full walls
}
function stepDrone(dt) {
	if (!D.wp.length) return;
	const [tx, ty] = D.wp[0],
		d = Math.hypot(tx - D.x, ty - D.y),
		st = 6 * dt * SPEED;
	if (d <= st) {
		D.x = tx;
		D.y = ty;
		D.wp.shift();
	} else {
		D.x += ((tx - D.x) / d) * st;
		D.y += ((ty - D.y) / d) * st;
	}
}
async function sendDrone() {
	if (!D) newDrone();
	const cx = Math.max(1, Math.min(sim.W - 2, Math.floor(D.x))),
		cy = Math.max(1, Math.min(H - 2, Math.floor(D.y)));
	const sigma = TOY ? 0.25 : 0.03;
	const gauss = () => (Math.random() + Math.random() + Math.random() - 1.5) * 1.4;
	const hb = heightBelow(cx, cy);
	await post("/api/drone/telemetry", {
		type: "telemetry",
		robot_id: "D1",
		robot_type: "aerial",
		source: TOY ? "video-estimate" : "sdk",
		pose: { x: +((D.x * CELL_MM) / 1000).toFixed(3), y: +(((H - D.y) * CELL_MM) / 1000).toFixed(3), z: 3, theta: 0 },
		height_below: Math.max(0, +(hb + (hb > 0 ? gauss() * sigma : 0)).toFixed(2)),
		confidence: TOY ? 0.5 : 0.95
	});
}

async function sendReadings() {
	const results = await Promise.all(S.robots.map(r => post("/api/readings", readingFor(r))));
	failing = 0;
	const ack = results[0];
	command = ack.command;
	if (ack.mission_id !== serverMission) {
		// someone pressed "New mission" on the dashboard
		serverMission = ack.mission_id;
		seed += 37;
		S = newSim(seed);
		D = null;
		console.log(`dashboard started mission ${serverMission}, new maze seed ${seed}`);
	}
}

async function main() {
	await startMission();
	let last = Date.now(),
		doneAt = 0;
	for (;;) {
		const now = Date.now(),
			dt = Math.min(0.1, (now - last) / 1000);
		last = now;
		// cars obey the server: pause / stop means stand still
		if (command === "go" && !S.done) update(S, dt * SPEED);
		if (DRONE && command === "go") {
			if (!D) newDrone();
			stepDrone(dt);
		}
		if (now - sentAt >= SEND_MS) {
			sentAt = now;
			try {
				await sendReadings();
				if (DRONE) await sendDrone();
			} catch (e) {
				if (!failing++) console.error("server unreachable: " + e.message);
				if (failing > 12) {
					command = "stop";
				}
			} // safe state if the link is lost
		}
		if (S.done) {
			if (!doneAt) {
				doneAt = now;
				console.log("exploration finished");
				if (ONCE) {
					await sendReadings().catch(() => {});
					return;
				}
			}
			if (now - doneAt > 6000) {
				seed += 37;
				doneAt = 0;
				await startMission().catch(e => console.error(e.message));
			}
		}
		await new Promise(r => setTimeout(r, 33));
	}
}

main().catch(e => {
	console.error(e);
	process.exit(1);
});
