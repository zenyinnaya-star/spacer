"use strict";
// Fake cars. Drives two simulated cars through a random maze and sends their readings to the Spacer server over HTTP, exactly the way real cars will. Use it to test car -> server -> dashboard before the hardware works. node simulator/fake_cars.js [--server http://localhost:3000] [--speed 1] [--seed 1037] [--once]
const sim = require("./sim-core");
const args = process.argv.slice(2);
const opt = (k, d) => {
	const i = args.indexOf("--" + k);
	return i >= 0 ? args[i + 1] : d;
};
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
		if (now - sentAt >= SEND_MS) {
			sentAt = now;
			try {
				await sendReadings();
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
