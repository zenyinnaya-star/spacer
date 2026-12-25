/* Spacer as an MCP server (Model Context Protocol), so ANY model or app that speaks MCP can read the map and check commands:
 * Claude, OpenAI's tools, Hermes, local models run through an MCP-capable client, and so on. MCP is an open standard, not tied to one company.
 *
 * No API keys, no hosted service: this file only answers JSON-RPC 2.0 messages. It talks to nothing outside Spacer.
 * Tools (all read-only or check-only; nothing here changes the map, the cars or a design):
 *   spacer_state         the live mission snapshot (cars, coverage, status)
 *   spacer_map           the live map as JSON
 *   spacer_check_map     problems found in the map (cut-off space, tight gaps, open edges)
 *   spacer_list_commands the typed commands the Lab understands
 *   spacer_check_command checks a command the same strict way the Lab does, returns the cleaned command or the reason it is refused
 * The Lab itself is where a command is carried out, because the Lab holds the shelf layout and the undo history.
 *
 * make({ get }) -> { handle(msg) -> reply|null }. get(name) returns the data for "state" | "map" | "check".
 * Spoken over HTTP at POST /mcp (server.js) and over stdio by tools/mcp_stdio.js. */
"use strict";
const Commands = require("../public/js/commands.js");
const VERSION = "2025-03-26", SUPPORTED = ["2025-03-26", "2024-11-05", "2025-06-18"];
const EMPTY = { type: "object", properties: {}, additionalProperties: false };
const TOOLS = [
	{ name: "spacer_state", description: "Live Spacer mission snapshot: cars, positions, coverage and status.", inputSchema: EMPTY, annotations: { readOnlyHint: true } },
	{ name: "spacer_map", description: "The live floor map as JSON (grid, walls, free space, objects).", inputSchema: EMPTY, annotations: { readOnlyHint: true } },
	{ name: "spacer_check_map", description: "Check the live map for problems: free space cut off from the main area, gaps too tight for a car, open edges.", inputSchema: EMPTY, annotations: { readOnlyHint: true } },
	{ name: "spacer_list_commands", description: "List the typed commands the Spacer Lab understands, with their arguments.", inputSchema: EMPTY, annotations: { readOnlyHint: true } },
	{
		name: "spacer_check_command",
		description: "Check one Lab command (strict: listed commands, whole numbers, true/false, listed words only). Returns the cleaned command, or why it was refused. Does not carry it out.",
		inputSchema: { type: "object", properties: { name: { type: "string", enum: Commands.TOOLS.map(t => t.name) }, arguments: { type: "object" } }, required: ["name"], additionalProperties: false },
		annotations: { readOnlyHint: true }
	}
];
const text = (t, err) => ({ content: [{ type: "text", text: typeof t === "string" ? t : JSON.stringify(t) }], isError: !!err });

function make(opts) {
	const get = (opts && opts.get) || (() => null);
	function call(name, args) {
		if (name === "spacer_state" || name === "spacer_map" || name === "spacer_check_map") {
			const r = get({ spacer_state: "state", spacer_map: "map", spacer_check_map: "check" }[name]);
			return r === null || r === undefined ? text("No data is available right now.", true) : text(r);
		}
		if (name === "spacer_list_commands") return text(Commands.TOOLS.map(t => ({ name: t.name, description: t.description, arguments: t.schema })));
		if (name === "spacer_check_command") {
			const r = Commands.fromToolCall(args && args.name, args && args.arguments);
			return r.error ? text({ ok: false, reason: r.error }, true) : text({ ok: true, command: r.command, note: "Checked only. Open the Spacer Lab to carry it out; it checks it against the map again." });
		}
		return null;
	}
	function handle(msg) {
		if (!msg || typeof msg !== "object" || Array.isArray(msg) || msg.jsonrpc !== "2.0" || typeof msg.method !== "string") return { jsonrpc: "2.0", id: msg && msg.id !== undefined ? msg.id : null, error: { code: -32600, message: "Invalid request" } };
		const id = msg.id, note = id === undefined || id === null;
		const ok = result => ({ jsonrpc: "2.0", id, result });
		const bad = (code, message) => ({ jsonrpc: "2.0", id, error: { code, message } });
		switch (msg.method) {
			case "initialize": {
				const want = msg.params && msg.params.protocolVersion;
				return ok({ protocolVersion: SUPPORTED.includes(want) ? want : VERSION, capabilities: { tools: { listChanged: false } }, serverInfo: { name: "spacer", version: "1.0.0" }, instructions: "Spacer maps indoor spaces. These tools read the live map and check commands; they never change anything." });
			}
			case "ping": return ok({});
			case "tools/list": return ok({ tools: TOOLS });
			case "tools/call": {
				const p = msg.params || {};
				if (typeof p.name !== "string") return bad(-32602, "Missing tool name");
				const r = call(p.name, p.arguments);
				return r ? ok(r) : bad(-32602, "Unknown tool " + p.name.slice(0, 40));
			}
			default:
				if (note) return null; // notifications (e.g. notifications/initialized) need no reply
				return bad(-32601, "Method not found");
		}
	}
	return { handle, TOOLS };
}
module.exports = { make, TOOLS, SUPPORTED };
