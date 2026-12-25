"use strict";
/** The car and sensor input routes refuse a client that floods them, and normal use is unaffected. */
const { spawn } = require("node:child_process");
const path = require("node:path"), os = require("node:os"), fs = require("node:fs"), assert = require("node:assert");
const port = 3800 + Math.floor(Math.random() * 90), base = "http://127.0.0.1:" + port;
const dbPath = path.join(fs.mkdtempSync(path.join(os.tmpdir(), "spacer-rl-")), "t.db");
const srv = spawn(process.execPath, [path.join(__dirname, "server.js")], { env: { ...process.env, PORT: port, DB_PATH: dbPath, LIMIT_READINGS: "5", LIMIT_OBSERVATIONS: "3" }, stdio: "ignore" });
const sleep = ms => new Promise(r => setTimeout(r, ms));
const post = (p, b) => fetch(base + p, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(b) }).then(r => r.status);
(async () => {
	for (let i = 0; i < 40; i++) { try { await fetch(base + "/api/state"); break; } catch { await sleep(100); } }
	const reading = { car_id: "RL", timestamp: 1, status: "idle", pose: { x: 1, y: 1, theta: 0 }, ultrasonic: { angles_deg: [0], distances_mm: [500], max_range_mm: 2000, beam_deg: 15 } };
	const a = []; for (let i = 0; i < 8; i++) a.push(await post("/api/readings", reading));
	assert.deepStrictEqual(a.slice(0, 5), [200, 200, 200, 200, 200], "first 5 readings pass");
	assert.ok(a.slice(5).every(s => s === 429), "readings beyond the limit get 429: " + a);
	const o = []; for (let i = 0; i < 5; i++) o.push(await post("/api/observations", { v: 1 }));
	assert.ok(o.slice(0, 3).every(s => s === 400), "observations under the limit reach validation (400): " + o);
	assert.ok(o.slice(3).every(s => s === 429), "observations beyond the limit get 429: " + o);
	assert.strictEqual((await fetch(base + "/api/state")).status, 200, "reading the state is never limited");
	const net = require("node:net");
	const raw = path => new Promise(res => { const c = net.connect(port, "127.0.0.1", () => c.write("GET " + path + " HTTP/1.1\r\nHost: x\r\nConnection: close\r\n\r\n")); let d = ""; c.on("data", x => d += x); c.on("close", () => res(d.split(" ")[1])); c.on("error", () => res("down")); });
	for (const bad of ["//", "http://"]) assert.strictEqual(await raw(bad), "400", "malformed address " + bad + " is refused, not a crash");
	await raw("///x");
	assert.strictEqual((await fetch(base + "/api/state")).status, 200, "server is still up after bad addresses");
	console.log("rate limit checks passed"); srv.kill(); process.exit(0);
})().catch(e => { console.error("FAILED:", e.message); srv.kill(); process.exit(1); });
