const assert = require("assert"), { spawn } = require("child_process");
const PORT = 3978, srv = spawn("node", [__dirname + "/server.js"], { env: { ...process.env, PORT, DB_PATH: "/tmp/test_mcp.db" }, stdio: "ignore" });
const wait = ms => new Promise(r => setTimeout(r, ms)), U = "http://127.0.0.1:" + PORT;
const rpc = async (body) => { const r = await fetch(U + "/mcp", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) }); return { status: r.status, body: r.status === 202 ? null : await r.json() }; };
(async () => {
	await wait(1500);
	try {
		let r = await rpc({ jsonrpc: "2.0", id: 1, method: "initialize", params: { protocolVersion: "2025-03-26", capabilities: {}, clientInfo: { name: "t", version: "0" } } });
		assert.strictEqual(r.body.result.serverInfo.name, "spacer"); assert.ok(r.body.result.capabilities.tools);
		r = await rpc({ jsonrpc: "2.0", method: "notifications/initialized" }); assert.strictEqual(r.status, 202);
		r = await rpc({ jsonrpc: "2.0", id: 2, method: "tools/list" }); const names = r.body.result.tools.map(t => t.name);
		["spacer_state", "spacer_map", "spacer_check_map", "spacer_list_commands", "spacer_check_command"].forEach(n => assert.ok(names.includes(n), n));
		assert.ok(r.body.result.tools.every(t => t.annotations.readOnlyHint && t.inputSchema.type === "object"), "all read-only, with schemas");
		r = await rpc({ jsonrpc: "2.0", id: 3, method: "tools/call", params: { name: "spacer_state" } }); assert.ok(!r.body.result.isError && JSON.parse(r.body.result.content[0].text), "state is JSON");
		r = await rpc({ jsonrpc: "2.0", id: 4, method: "tools/call", params: { name: "spacer_map" } }); assert.ok(!r.body.result.isError, "map"); const map = JSON.parse(r.body.result.content[0].text); assert.ok(map && typeof map === "object", "map parses");
		r = await rpc({ jsonrpc: "2.0", id: 5, method: "tools/call", params: { name: "spacer_check_map" } }); assert.ok(!r.body.result.isError, "check");
		r = await rpc({ jsonrpc: "2.0", id: 6, method: "tools/call", params: { name: "spacer_check_command", arguments: { name: "addShelf", arguments: { cx: 4, cy: 5 } } } }); assert.deepStrictEqual(JSON.parse(r.body.result.content[0].text).command, { type: "addShelf", cx: 4, cy: 5 });
		r = await rpc({ jsonrpc: "2.0", id: 7, method: "tools/call", params: { name: "spacer_check_command", arguments: { name: "addShelf", arguments: { cx: "4; rm -rf", cy: 5 } } } }); assert.ok(r.body.result.isError, "bad arguments refused");
		r = await rpc({ jsonrpc: "2.0", id: 8, method: "tools/call", params: { name: "drop_tables" } }); assert.ok(r.body.error, "unknown tool refused");
		r = await rpc({ jsonrpc: "2.0", id: 9, method: "nope" }); assert.strictEqual(r.body.error.code, -32601);
		r = await rpc({ nonsense: true }); assert.strictEqual(r.body.error.code, -32600);
		r = await rpc([{ jsonrpc: "2.0", id: 10, method: "ping" }, { jsonrpc: "2.0", id: 11, method: "tools/list" }]); assert.strictEqual(r.body.length, 2, "batch");
		const g = await fetch(U + "/mcp"); assert.strictEqual(g.status, 405);
		// stdio bridge
		const child = spawn("node", [__dirname + "/../tools/mcp_stdio.js"], { env: { ...process.env, SPACER_URL: U } });
		const lines = []; let b = ""; child.stdout.on("data", d => { b += d; let i; while ((i = b.indexOf("\n")) >= 0) { lines.push(JSON.parse(b.slice(0, i))); b = b.slice(i + 1); } });
		child.stdin.write(JSON.stringify({ jsonrpc: "2.0", id: 1, method: "tools/list" }) + "\n" + JSON.stringify({ jsonrpc: "2.0", id: 2, method: "tools/call", params: { name: "spacer_state" } }) + "\n"); await wait(800);
		assert.strictEqual(lines.length, 2); assert.ok(lines.find(l => l.id === 1).result.tools.length === 5); assert.ok(JSON.parse(lines.find(l => l.id === 2).result.content[0].text), "stdio state");
		child.kill();
		console.log("mcp tests passed");
	} finally { srv.kill(); }
})().catch(e => { console.error(e); srv.kill(); process.exit(1); });
