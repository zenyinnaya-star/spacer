"use strict";
/** Drone connector checks: validation, fusion rules, and the HTTP endpoints. */
const assert = require("node:assert");
const { spawn } = require("node:child_process");
const path = require("node:path");
const os = require("node:os");
const fs = require("node:fs");
const { DroneLayer, normalize } = require("./drone");

// 1. validation
assert.throws(() => normalize({ source: "magic", pose: { x: 1, y: 1 }, height_below: 1 }), /source/);
assert.throws(() => normalize({ pose: { x: "a", y: 1 }, height_below: 1 }), /pose.x/);
assert.throws(() => normalize({ pose: { x: 1, y: 1 }, height_below: 99 }), /height_below/);
const ok = normalize({ source: "video-estimate", pose: { x: 1, y: 1 }, height_below: 1, confidence: 1 });
assert.strictEqual(ok.confidence, 0.8, "video estimates are capped below SDK readings");

// 2. layer: a better reading outweighs a worse one; unmeasured cells stay null
const L = new DroneLayer({ cellMm: 50, width: 40, height: 20 });
L.ingest({ source: "video-estimate", pose: { x: 1, y: 0.5 }, height_below: 2.0 });
const i = L.idx(1, 0.5);
assert.ok(L.n[i] > 0 && Math.abs(L.h[i] - 2.0) < 1e-6);
L.ingest({ source: "sdk", pose: { x: 1, y: 0.5 }, height_below: 1.0, confidence: 0.95 });
assert.ok(L.h[i] < 1.7 && L.h[i] > 1.0, "SDK reading pulls the value toward itself, weighted by confidence");
assert.strictEqual(L.heights()[0][0], null);
assert.ok(L.state().measured_cells > 0);
L.reset();
assert.strictEqual(L.state().measured_cells, 0);

// 3. HTTP
const port = 3800 + Math.floor(Math.random() * 90),
	base = "http://localhost:" + port;
const dbPath = path.join(fs.mkdtempSync(path.join(os.tmpdir(), "spacer-d-")), "t.db");
const srv = spawn(process.execPath, [path.join(__dirname, "server.js")], { env: { ...process.env, PORT: port, DB_PATH: dbPath }, stdio: "ignore" });
const sleep = ms => new Promise(r => setTimeout(r, ms));
const post = (p, b) => fetch(base + p, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(b) }).then(async r => ({ status: r.status, body: await r.json() }));
(async () => {
	for (let k = 0; k < 40; k++) {
		try {
			await fetch(base + "/api/state");
			break;
		} catch {
			await sleep(100);
		}
	}
	try {
		let r = await post("/api/drone/telemetry", { source: "sdk", pose: { x: 1.5, y: 1.0, z: 3 }, height_below: 1.6 });
		assert.strictEqual(r.status, 200);
		assert.ok(r.body.touched > 0 && r.body.measured_cells > 0);
		r = await post("/api/drone/telemetry", { source: "sdk", pose: { x: 1.5, y: 1.0 }, height_below: -1 });
		assert.strictEqual(r.status, 400);
		const h = await (await fetch(base + "/api/drone/heights")).json();
		assert.ok(h.heights.flat().some(v => v !== null));
		const flight = await (await fetch(base + "/api/drone/flight")).json();
		assert.strictEqual(flight.messages.length, 1);
		// reset the mission, import the saved flight back
		await post("/api/mission/new", {});
		assert.strictEqual((await (await fetch(base + "/api/drone/heights")).json()).measured_cells, 0);
		r = await post("/api/drone/import", { messages: flight.messages });
		assert.strictEqual(r.body.imported, 1);
		assert.ok(r.body.measured_cells > 0);
		console.log("drone checks passed");
	} finally {
		srv.kill();
	}
})().catch(e => {
	console.error(e);
	srv.kill();
	process.exit(1);
});

// 4. adapter mapping (pure function)
const { toStandard } = require("../drone/sdk_adapter");
const m = toStandard({ x: 2.4, y: 1.3, alt: 3.1, down_range: 1.5, yaw: 0.2 });
assert.strictEqual(m.height_below, 1.6);
assert.strictEqual(m.source, "sdk");
assert.strictEqual(toStandard({ x: 1 }), null);
