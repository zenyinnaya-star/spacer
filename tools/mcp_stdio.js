#!/usr/bin/env node
/* Spacer MCP server over stdio, for any MCP client (Claude Desktop, Claude Code, OpenAI-compatible agents, Hermes, local-model clients...).
 * Needs a running Spacer server. No API key, nothing leaves this computer unless you point SPACER_URL elsewhere.
 *   SPACER_URL=http://localhost:3000 node tools/mcp_stdio.js
 * Client config example:  { "command": "node", "args": ["/path/to/spacer/tools/mcp_stdio.js"], "env": { "SPACER_URL": "http://localhost:3000" } } */
"use strict";
const BASE = (process.env.SPACER_URL || "http://localhost:3000").replace(/\/$/, "");
const PATH = { state: "/api/state", map: "/api/map.json", check: "/api/map/check" };
const mcp = require("../server/mcp.js").make({ get: () => null });
const real = require("../server/mcp.js");
let buf = "";
async function reply(msg) {
	let out;
	if (msg && msg.method === "tools/call" && msg.params && { spacer_state: 1, spacer_map: 1, spacer_check_map: 1 }[msg.params.name]) {
		const k = { spacer_state: "state", spacer_map: "map", spacer_check_map: "check" }[msg.params.name];
		let data = null;
		try { const r = await fetch(BASE + PATH[k]); data = r.ok ? await r.json() : null; } catch (e) { data = null; }
		out = real.make({ get: () => data }).handle(msg);
	} else out = mcp.handle(msg);
	if (out) process.stdout.write(JSON.stringify(out) + "\n");
}
process.stdin.setEncoding("utf8");
process.stdin.on("data", d => {
	buf += d; let i;
	while ((i = buf.indexOf("\n")) >= 0) {
		const line = buf.slice(0, i).trim(); buf = buf.slice(i + 1); if (!line) continue;
		let m; try { m = JSON.parse(line); } catch (e) { process.stdout.write(JSON.stringify({ jsonrpc: "2.0", id: null, error: { code: -32700, message: "Parse error" } }) + "\n"); continue; }
		(Array.isArray(m) ? m : [m]).forEach(x => reply(x));
	}
});
