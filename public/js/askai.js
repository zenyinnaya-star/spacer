/* "Ask Spacer": turn a plain sentence into the Lab's typed commands using an AI the PERSON chooses and connects with THEIR OWN key.
 * Runs in the browser. The key goes straight from the browser to the provider's address and nowhere else: never to Spacer's server, never logged.
 * Two wire formats cover most models: "openai" (OpenAI, and the many services and local servers that copy it: OpenRouter, Ollama, LM Studio, Hermes behind one of them...)
 * and "anthropic" (Claude). The model can only ask for the commands in commands.js; every call is re-checked by Commands.fromToolCall before anything happens.
 * ask(opts, fetchImpl) -> Promise<{ commands, say } | { error }> */
(function (root) {
	"use strict";
	var Commands = (typeof module !== "undefined" && module.exports) ? require("./commands.js") : root.Commands;
	var DEFAULTS = { openai: "https://api.openai.com/v1", anthropic: "https://api.anthropic.com" };

	function systemPrompt(ctx) {
		ctx = ctx || {};
		var rooms = (ctx.rooms || []).slice(0, 20).map(function (r) { return String(r.name).slice(0, 40) + " at column " + r.cx + ", row " + r.cy; }).join("; ");
		var shelves = (ctx.shelves || []).slice(0, 60).map(function (c) { return c.join(","); }).join(" ");
		return "You control a small warehouse map by calling the tools you are given. Cells are whole numbers: column then row, counted from 0 at the top-left. " +
			"The map is " + ctx.W + " columns by " + ctx.H + " rows, each cell " + ctx.cell + " metres. Rooms: " + (rooms || "none") + ". Shelf cells (column,row): " + (shelves || "none") + ". " +
			"Use only the tools. You may call several tools for one request. If the request cannot be done with them, reply in one short plain sentence and call no tool. Never invent room names.";
	}
	/** A base address is only accepted if it is https, or plain http on this computer (local models). The key is never sent over plain http to anywhere else. */
	function checkBase(base) {
		var u; try { u = new URL(base); } catch (e) { return { error: "That is not a web address." }; }
		var local = u.hostname === "localhost" || u.hostname === "127.0.0.1" || u.hostname === "[::1]" || u.hostname === "::1";
		if (u.protocol !== "https:" && !(u.protocol === "http:" && local)) return { error: "The address must start with https:// (plain http is only allowed for a model on this computer)." };
		if (u.username || u.password) return { error: "Do not put a name or password in the address." };
		return { url: base.replace(/\/+$/, "") };
	}
	function collect(calls) {
		var commands = [], problems = [];
		calls.slice(0, 6).forEach(function (c) {
			var args = c.args; if (typeof args === "string") { try { args = JSON.parse(args); } catch (e) { args = null; } }
			var r = Commands.fromToolCall(c.name, args); if (r.command) commands.push(r.command); else problems.push(r.error);
		});
		return { commands: commands, problems: problems };
	}
	function ask(o, fetchImpl) {
		o = o || {};
		var provider = o.provider === "anthropic" ? "anthropic" : "openai", text = String(o.text || "").slice(0, 400).trim();
		if (!text) return Promise.resolve({ error: "Type what you want first." });
		if (!o.model || !String(o.model).trim()) return Promise.resolve({ error: "Enter the model name to use." });
		var b = checkBase((o.baseUrl && String(o.baseUrl).trim()) || DEFAULTS[provider]); if (b.error) return Promise.resolve(b);
		var key = String(o.key || "").trim(), isLocal = /^http:/.test(b.url);
		if (!key && !isLocal) return Promise.resolve({ error: "Paste your key first. (A model on this computer does not need one.)" });
		var sys = systemPrompt(o.ctx), tools = Commands.TOOLS, url, headers = { "content-type": "application/json" }, body;
		if (provider === "anthropic") {
			url = b.url + "/v1/messages"; headers["x-api-key"] = key; headers["anthropic-version"] = "2023-06-01"; headers["anthropic-dangerous-direct-browser-access"] = "true";
			body = { model: o.model, max_tokens: 600, temperature: 0, system: sys, messages: [{ role: "user", content: text }], tools: tools.map(function (t) { return { name: t.name, description: t.description, input_schema: t.schema }; }) };
		} else {
			url = b.url + "/chat/completions"; if (key) headers.authorization = "Bearer " + key;
			body = { model: o.model, temperature: 0, messages: [{ role: "system", content: sys }, { role: "user", content: text }], tools: tools.map(function (t) { return { type: "function", function: { name: t.name, description: t.description, parameters: t.schema } }; }), tool_choice: "auto" };
		}
		var f = fetchImpl || (typeof fetch !== "undefined" ? fetch : null); if (!f) return Promise.resolve({ error: "This browser cannot make the request." });
		var ctl = typeof AbortController !== "undefined" ? new AbortController() : null, timer = ctl ? setTimeout(function () { ctl.abort(); }, 40000) : null;
		return f(url, { method: "POST", headers: headers, body: JSON.stringify(body), signal: ctl ? ctl.signal : undefined, credentials: "omit", referrerPolicy: "no-referrer" }).then(function (res) {
			if (timer) clearTimeout(timer);
			if (res.status === 401 || res.status === 403) return { error: "The provider did not accept the key (" + res.status + "). Check it and the model name." };
			if (res.status === 429) return { error: "The provider says too many requests or out of credit (429)." };
			if (!res.ok) return { error: "The provider answered with an error (" + res.status + ")." };
			return res.json().then(function (d) {
				var calls = [], say = "";
				if (provider === "anthropic") (d && Array.isArray(d.content) ? d.content : []).forEach(function (blk) { if (blk && blk.type === "tool_use") calls.push({ name: blk.name, args: blk.input }); else if (blk && blk.type === "text" && typeof blk.text === "string") say += blk.text; });
				else { var m = d && d.choices && d.choices[0] && d.choices[0].message || {}; (Array.isArray(m.tool_calls) ? m.tool_calls : []).forEach(function (tc) { var fn = (tc && tc.function) || {}; calls.push({ name: fn.name, args: fn.arguments }); }); if (typeof m.content === "string") say = m.content; }
				say = say.trim().slice(0, 300); var r = collect(calls);
				if (!r.commands.length) return { error: say || r.problems[0] || "The model did not suggest anything Spacer can do.", say: say };
				return { commands: r.commands, say: say, skipped: r.problems };
			}, function () { return { error: "The provider sent something unreadable." }; });
		}, function (e) {
			if (timer) clearTimeout(timer);
			return { error: e && e.name === "AbortError" ? "The provider took too long." : "Could not reach the provider. Check the address and your connection. (A model on this computer may need to allow requests from this page.)" };
		});
	}
	var api = { ask: ask, systemPrompt: systemPrompt, checkBase: checkBase, DEFAULTS: DEFAULTS };
	if (typeof module !== "undefined" && module.exports) module.exports = api; else root.AskAI = api;
})(typeof window !== "undefined" ? window : this);
