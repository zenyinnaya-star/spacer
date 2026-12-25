const assert = require("assert"), { spawn } = require("child_process"), WebSocket = require("ws");
const PORT = 3977, srv = spawn("node", [__dirname + "/server.js"], { env: { ...process.env, PORT, DB_PATH: "/tmp/test_rooms.db" }, stdio: "ignore" });
const wait = ms => new Promise(r => setTimeout(r, ms));
function client(path) { return new Promise((res, rej) => { const ws = new WebSocket("ws://127.0.0.1:" + PORT + path), got = []; ws.on("message", m => got.push(JSON.parse(m))); ws.on("open", () => res({ ws, got })); ws.on("error", rej); }); }
(async () => {
	await wait(1500);
	try {
		const a = await client("/rooms/abc123"), b = await client("/rooms/abc123"); await wait(200);
		assert.strictEqual(a.got[0].type, "hello"); assert.strictEqual(b.got[0].people, 2);
		a.ws.send(JSON.stringify({ type: "state", data: "{\"x\":1}" })); await wait(200);
		assert.ok(b.got.some(m => m.type === "state" && m.data === "{\"x\":1}"), "b receives a's layout");
		assert.ok(!a.got.some(m => m.type === "state"), "sender does not get its own layout back");
		const c = await client("/rooms/abc123"); await wait(200); assert.strictEqual(c.got[0].state, "{\"x\":1}", "late joiner gets the last layout");
		const d = await client("/rooms/other99"); await wait(200); assert.strictEqual(d.got[0].state, null, "rooms are separate");
		const bad = await new Promise(res => { const w = new WebSocket("ws://127.0.0.1:" + PORT + "/rooms/ab"); w.on("error", () => res("refused")); w.on("close", () => res("closed")); w.on("unexpected-response", () => res("refused")); }); assert.ok(bad, "short code refused");
		a.ws.send(JSON.stringify({ type: "state", data: "x".repeat(400000) })); await wait(300); assert.ok(a.got.some(m => m.type === "error"), "oversize layout refused");
		[a, b, c, d].forEach(x => x.ws.close());
		console.log("room tests passed");
	} finally { srv.kill(); }
})().catch(e => { console.error(e); srv.kill(); process.exit(1); });
