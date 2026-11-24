"use strict";
/** Smoke test: start the server on a temp port and database, send a few readings, check map + exports. */
const { spawn } = require("node:child_process");
const path = require("node:path");
const os = require("node:os");
const fs = require("node:fs");
const assert = require("node:assert");
const { WebSocket } = require("ws");

const port = 3900 + Math.floor(Math.random() * 90),
	base = "http://localhost:" + port;
const dbPath = path.join(fs.mkdtempSync(path.join(os.tmpdir(), "spacer-")), "test.db");
const srv = spawn(process.execPath, [path.join(__dirname, "server.js")], { env: { ...process.env, PORT: port, DB_PATH: dbPath }, stdio: "ignore" });
const sleep = ms => new Promise(r => setTimeout(r, ms));
const post = (p, b) => fetch(base + p, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(b) }).then(async r => ({ status: r.status, body: await r.json() }));

(async () => {
	for (let i = 0; i < 40; i++) {
		try {
			await fetch(base + "/api/state");
			break;
		} catch {
			await sleep(100);
		}
	}
	const updates = [];
	const ws = new WebSocket("ws://localhost:" + port + "/ws");
	ws.on("message", m => updates.push(JSON.parse(m)));
	await new Promise(r => ws.on("open", r));

	// a car at (1.0, 1.0) facing +X, wall 500 mm ahead, wall 300 mm to the left, nothing to the right
	const reading = { car_id: "R1", status: "exploring", battery: 90, pose: { x: 1.0, y: 1.0, theta: 0 }, ultrasonic: { angles_deg: [0, 90, -90], distances_mm: [500, 300, 4000], max_range_mm: 4000, beam_deg: 0 } };
	let r = await post("/api/readings", reading);
	assert.equal(r.status, 200);
	assert.equal(r.body.command, "go");
	await post("/api/readings", { ...reading, car_id: "R2", pose: { x: 2, y: 1, theta: Math.PI } });
	assert.equal((await post("/api/readings", { car_id: "bad id!", pose: {}, ultrasonic: {} })).status, 400);
	await sleep(300);

	const map = await (await fetch(base + "/api/map.json")).json();
	const row = y => map.grid[map.height - 1 - Math.floor(y / 0.05)],
		col = x => Math.floor(x / 0.05);
	assert.equal(row(1.0)[col(1.3)], 1, "free space ahead of the car");
	assert.equal(row(1.0)[col(1.5)], 2, "wall 500 mm ahead");
	assert.equal(row(1.3)[col(1.0)], 2, "wall 300 mm to the left");
	assert.equal(map.owner[map.height - 1 - Math.floor(1.0 / 0.05)][col(1.5)], 1, "R1 owns its wall");

	const csv = await (await fetch(base + "/api/readings?format=csv&car=R1")).text();
	assert.match(csv.split("\n")[0], /^t_s,car_id,x_m,y_m,heading_deg,battery,status,ultrasonic_0deg_mm/);
	assert.equal(csv.trim().split("\n").length, 2);
	const j = await (await fetch(base + "/api/readings?format=json")).json();
	assert.equal(j.readings.length, 2);
	assert.deepEqual(Object.keys(j.paths).sort(), ["R1", "R2"]);

	assert.equal((await post("/api/mission/command", { command: "pause" })).body.state, "paused");
	assert.equal((await post("/api/readings", reading)).body.command, "pause");
	await sleep(300);
	assert.equal(updates[0].type, "snapshot");
	assert.ok(
		updates.some(u => u.type === "update" && u.cells.length),
		"dashboard got live cell updates"
	);
	assert.ok("target" in r.body && "path" in r.body, "reply carries the server-planned target and path");
	const rt = await post("/api/route", { stops: [{ x: 1.3, y: 1.0 }] });
	assert.equal(rt.status, 200);
	assert.ok(rt.body.length_m > 0.1 && rt.body.path.length >= 1, "route endpoint plans a path");
	assert.equal((await post("/api/route", { stops: [] })).status, 400);
	const rp = await (await fetch(base + "/api/replay")).json();
	assert.ok(rp.cars.R1.length >= 1 && "duration_s" in rp, "replay endpoint returns car paths");
	assert.equal((await post("/api/mission/command", { command: "start" })).body.state, "running");
	// API key: a second server that requires one
	const port2 = port + 100,
		srv2 = spawn(process.execPath, [path.join(__dirname, "server.js")], { env: { ...process.env, PORT: port2, DB_PATH: dbPath + "2", API_KEY: "secret" }, stdio: "ignore" });
	for (let i = 0; i < 40; i++) {
		try {
			await fetch("http://localhost:" + port2 + "/api/state");
			break;
		} catch {
			await sleep(100);
		}
	}
	const send = h => fetch("http://localhost:" + port2 + "/api/readings", { method: "POST", headers: { "content-type": "application/json", ...h }, body: JSON.stringify(reading) }).then(x => x.status);
	assert.equal(await send({}), 401);
	assert.equal(await send({ "x-api-key": "nope" }), 401);
	assert.equal(await send({ "x-api-key": "secret" }), 200);
	srv2.kill();
	const html = await (await fetch(base + "/")).text();
	assert.match(html, /<title>Spacer/);
	console.log("all server checks passed");
	ws.close();
	srv.kill();
	process.exit(0);
})().catch(e => {
	console.error("FAILED:", e.message);
	srv.kill();
	process.exit(1);
});
