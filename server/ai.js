"use strict";
/* Optional plain-words control by a model running on YOUR OWN computer (for example Ollama). No API key, no hosted service.
 * Off unless SPACER_AI_MODEL is set. Nothing leaves the machine unless you point SPACER_AI_URL somewhere else on purpose
 * (a non-local address is refused unless SPACER_AI_ALLOW_REMOTE=1).
 * The model can only ask for the commands in public/js/commands.js, and every call is re-checked there before the Lab does anything. */
const Commands = require("../public/js/commands");

function config(env) {
	const model = (env.SPACER_AI_MODEL || "").trim();
	const url = (env.SPACER_AI_URL || "http://localhost:11434").replace(/\/+$/, "");
	if (!model) return { on: false, why: "No local model is set up. Set SPACER_AI_MODEL (for example to the name of a model you run in Ollama) to turn this on." };
	let host;
	try { host = new URL(url).hostname; } catch { return { on: false, why: "SPACER_AI_URL is not a web address." }; }
	const local = host === "localhost" || host === "127.0.0.1" || host === "[::1]" || host === "::1";
	if (!local && env.SPACER_AI_ALLOW_REMOTE !== "1") return { on: false, why: "The model address is not on this computer. Set SPACER_AI_ALLOW_REMOTE=1 if that is really what you want." };
	return { on: true, model, url };
}

function systemPrompt(ctx) {
	const rooms = (ctx.rooms || []).slice(0, 20).map((r) => `${String(r.name).slice(0, 40)} at column ${r.cx}, row ${r.cy}`).join("; ");
	const shelves = (ctx.shelves || []).slice(0, 60).map((c) => c.join(",")).join(" ");
	return "You control a small warehouse map by calling the tools you are given. Cells are whole numbers: column then row, counted from 0 at the top-left. " +
		`The map is ${ctx.W} columns by ${ctx.H} rows, each cell ${ctx.cell} metres. Rooms: ${rooms || "none"}. Shelf cells (column,row): ${shelves || "none"}. ` +
		"Use only the tools. If the request cannot be done with them, reply in one short plain sentence and call no tool. Never invent room names.";
}

/** Ask the local model. fetchImpl is injectable for tests. Returns { commands, say } or { error }. */
async function ask(text, ctx, env, fetchImpl) {
	const cfg = config(env);
	if (!cfg.on) return { error: cfg.why, unavailable: true };
	text = String(text || "").slice(0, 300);
	if (!text.trim()) return { error: "Type a command first." };
	const body = {
		model: cfg.model, stream: false, options: { temperature: 0 },
		messages: [{ role: "system", content: systemPrompt(ctx || {}) }, { role: "user", content: text }],
		tools: Commands.TOOLS.map((t) => ({ type: "function", function: { name: t.name, description: t.description, parameters: t.schema } }))
	};
	let res;
	try {
		const ctl = new AbortController(), timer = setTimeout(() => ctl.abort(), 30000);
		res = await (fetchImpl || fetch)(cfg.url + "/api/chat", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body), signal: ctl.signal });
		clearTimeout(timer);
	} catch { return { error: "Could not reach the local model at " + cfg.url + ". Is it running?", unavailable: true }; }
	if (!res.ok) return { error: "The local model answered with an error (" + res.status + ")." };
	let data;
	try { data = await res.json(); } catch { return { error: "The local model sent something unreadable." }; }
	const msg = (data && data.message) || {}, commands = [], problems = [];
	(Array.isArray(msg.tool_calls) ? msg.tool_calls : []).slice(0, 6).forEach((tc) => {
		const f = tc && tc.function || {};
		let args = f.arguments;
		if (typeof args === "string") { try { args = JSON.parse(args); } catch { args = null; } }
		const r = Commands.fromToolCall(f.name, args);
		if (r.command) commands.push(r.command); else problems.push(r.error);
	});
	const say = typeof msg.content === "string" ? msg.content.trim().slice(0, 300) : "";
	if (!commands.length) return { error: say || (problems[0] || "The model did not suggest anything I can do."), say };
	return { commands, say, skipped: problems };
}

module.exports = { config, ask, systemPrompt };
