"use strict";
const http = require("http");
const { spawn } = require("child_process");
const { PhoneTrack } = require("./phone");
const { StepTracker } = require("../public/js/walk");
let fails = 0;
const ok = (c, m) => { if (!c) { fails++; console.log("FAIL", m); } };

// 1. step counting on synthetic accelerometer data: 20 steps at ~1.8 Hz, 50 Hz sampling, with noise
{
	const t = new StepTracker();
	t.setHeading(90); // east
	let n = 0, seed = 7;
	const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647 - 0.5);
	for (let ms = 0; ms < 11500; ms += 20) {
		const ph = (ms / 1000) * 1.8 * 2 * Math.PI;
		const az = 9.81 + 3.2 * Math.max(0, Math.sin(ph)) ** 2 * (ms < 11100 ? 1 : 0) + rnd() * 0.5;
		if (t.accel(0.3 * rnd(), 0.3 * rnd(), az, ms)) n++;
	}
	ok(Math.abs(t.steps - 20) <= 2, "step count near 20, got " + t.steps);
	ok(Math.abs(t.x - t.steps * 0.7) < 1e-6 && Math.abs(t.y) < 1e-6, "heading east moves along +x");
}
// 2. loop closes: square walk returns near the start
{
	const t = new StepTracker();
	[90, 0, 270, 180].forEach(h => { t.setHeading(h); for (let k = 0; k < 10; k++) t.stepOnce(); });
	ok(Math.hypot(t.x, t.y) < 1e-6, "square loop closes, off by " + Math.hypot(t.x, t.y));
	t.setHeading(0);
	ok(Math.abs(t.theta() - Math.PI / 2) < 1e-9, "north is +y (theta 90 deg)");
}
// 3. validation
{
	const p = new PhoneTrack();
	for (const bad of [null, {}, { pose: { x: "a", y: 1 } }, { pose: { x: 1e6, y: 0 } }, { pose: { x: NaN, y: 0 } }]) {
		let err = null;
		try { p.ingest(bad); } catch (e) { err = e; }
		ok(err && err.status === 400, "rejects " + JSON.stringify(bad));
	}
	p.ingest({ pose: { x: 0, y: 0, theta: 0 }, steps: 0 });
	p.ingest({ pose: { x: 3, y: 4, theta: 0 }, steps: 7, mode: "simulated" });
	const s = p.state();
	ok(s.connected && s.steps === 7 && Math.abs(s.distance_m - 5) < 1e-9 && s.mode === "simulated", "state after two points");
	p.reset();
	ok(p.state().points === 0 && !p.state().connected, "reset clears");
	for (let i = 0; i < 5000; i++) p.ingest({ pose: { x: i % 50, y: 0 } });
	ok(p.state().points === 4000 && p.state().path.length <= 301, "path capped and downsampled");
}
// 4. HTTP end to end
const port = 3800 + Math.floor(Math.random() * 150);
const srv = spawn("node", [__dirname + "/server.js"], { env: Object.assign({}, process.env, { PORT: String(port), DB_PATH: ":memory:" }), stdio: "ignore" });
const call = (method, path, body) => new Promise((res, rej) => {
	const r = http.request({ port, method, path, headers: { "content-type": "application/json" } }, x => { let d = ""; x.on("data", c => (d += c)); x.on("end", () => res({ status: x.statusCode, body: d ? JSON.parse(d) : null })); });
	r.on("error", rej);
	if (body) r.write(JSON.stringify(body));
	r.end();
});
(async () => {
	for (let i = 0; i < 40; i++) { try { await call("GET", "/api/phone/path"); break; } catch (e) { await new Promise(r => setTimeout(r, 150)); } }
	try {
		let r = await call("POST", "/api/phone/telemetry", { pose: { x: 1, y: 2, theta: 0.5 }, steps: 3, mode: "simulated" });
		ok(r.status === 200 && r.body.ack, "POST telemetry accepted");
		r = await call("POST", "/api/phone/telemetry", { pose: { x: "no" } });
		ok(r.status === 400, "POST bad telemetry gives 400, got " + r.status);
		r = await call("POST", "/api/phone/mark", { type: "wall", pose: { x: 1, y: 2, theta: 0 } });
		ok(r.status === 200 && r.body.at[0] === 1.5, "POST mark accepted, wall 0.5 m ahead");
		r = await call("POST", "/api/phone/mark", { type: "tree", pose: { x: 1, y: 2, theta: 0 } });
		ok(r.status === 400, "bad mark type gives 400");
		r = await call("GET", "/api/phone/path");
		ok(r.body.marks.length === 1, "mark shows in state");
		r = await call("POST", "/api/phone/undo");
		ok(r.status === 200 && r.body.removed === "wall", "undo removes the last mark");
		r = await call("GET", "/api/addresses");
		ok(r.status === 200 && r.body.port === port && Array.isArray(r.body.ips) && r.body.protocol === "http", "addresses endpoint");
		r = await call("GET", "/api/phone/path");
		ok(r.status === 200 && r.body.steps === 3 && r.body.connected, "GET path shows the walk");
	} catch (e) { fails++; console.log("FAIL http", e.message); }
	srv.kill();
	console.log(fails ? fails + " phone checks failed" : "phone checks passed");
	process.exit(fails ? 1 : 0);
})();
