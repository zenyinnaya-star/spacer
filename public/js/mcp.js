/* Tiny MCP client for the Designer chat (Streamable HTTP). The person adds their own MCP server address.
 * Nothing goes through Spacer: the browser talks straight to that server. A token, if used, stays in memory only. */
(function () {
	"use strict";
	var servers = [], nid = 1;
	function okUrl(s) {
		var u; try { u = new URL(s); } catch (e) { return null; }
		var local = /^(localhost|127\.0\.0\.1|\[::1\])$/.test(u.hostname);
		if (u.protocol !== "https:" && !(u.protocol === "http:" && local)) return null;
		if (u.username || u.password) return null;
		return u.href;
	}
	function parseBody(r) {
		var ct = r.headers.get("content-type") || "";
		return r.text().then(function (t) {
			if (/text\/event-stream/.test(ct)) {
				var out = null; t.split(/\r?\n\r?\n/).forEach(function (blk) {
					var data = blk.split(/\r?\n/).filter(function (l) { return l.indexOf("data:") === 0; }).map(function (l) { return l.slice(5).trim(); }).join("");
					if (data) { try { var j = JSON.parse(data); if (j && (j.result !== undefined || j.error)) out = j; } catch (e) {} }
				});
				return out;
			}
			try { return JSON.parse(t); } catch (e) { return null; }
		});
	}
	function rpc(s, method, params, note) {
		var body = { jsonrpc: "2.0", method: method }; if (params) body.params = params; if (!note) body.id = nid++;
		var h = { "content-type": "application/json", accept: "application/json, text/event-stream", "mcp-protocol-version": "2025-06-18" };
		if (s.token) h.authorization = "Bearer " + s.token; if (s.session) h["mcp-session-id"] = s.session;
		var ctl = new AbortController(), timer = setTimeout(function () { ctl.abort(); }, 20000);
		return fetch(s.url, { method: "POST", headers: h, body: JSON.stringify(body), signal: ctl.signal, credentials: "omit", referrerPolicy: "no-referrer" }).then(function (r) {
			clearTimeout(timer);
			var sid = r.headers.get("mcp-session-id"); if (sid) s.session = sid;
			if (r.status === 401 || r.status === 403) throw new Error("The server did not accept the token (" + r.status + ").");
			if (!r.ok) throw new Error("The server answered with an error (" + r.status + ").");
			if (note) return null;
			return parseBody(r).then(function (j) { if (!j) throw new Error("The server sent something unreadable."); if (j.error) throw new Error(String(j.error.message || "The server refused.").slice(0, 200)); return j.result; });
		}, function (e) { clearTimeout(timer); throw new Error(e && e.name === "AbortError" ? "The server took too long." : "Could not reach the server. It may need to allow browser access (CORS)."); });
	}
	function clean(n) { return String(n).toLowerCase().replace(/[^a-z0-9_-]+/g, "_").slice(0, 24); }
	function connect(url, token, label) {
		var u = okUrl(url); if (!u) return Promise.reject(new Error("Use an https address (or http for localhost)."));
		var s = { id: servers.length ? servers[servers.length - 1].id + 1 : 1, url: u, token: token || "", session: "", name: label || new URL(u).hostname, tools: [] };
		return rpc(s, "initialize", { protocolVersion: "2025-06-18", capabilities: {}, clientInfo: { name: "spacer-designer", version: "1" } }).then(function (res) {
			if (res && res.serverInfo && res.serverInfo.name) s.name = String(res.serverInfo.name).slice(0, 40);
			return rpc(s, "notifications/initialized", null, true);
		}).then(function () { return rpc(s, "tools/list", {}); }).then(function (res) {
			s.tools = ((res && res.tools) || []).slice(0, 40).map(function (t) {
				return { raw: String(t.name), name: "mcp" + s.id + "_" + clean(t.name), description: String(t.description || t.name).slice(0, 300), params: (t.inputSchema && t.inputSchema.type === "object") ? t.inputSchema : { type: "object", properties: {} }, on: true };
			});
			if (!s.tools.length) throw new Error("Connected, but the server lists no tools.");
			servers.push(s); return s;
		});
	}
	function disconnect(id) { servers = servers.filter(function (s) { return s.id !== id; }); }
	function tools() { var all = []; servers.forEach(function (s) { s.tools.forEach(function (t) { if (t.on) all.push(t); }); }); return all; }
	function find(name) { var r = null; servers.forEach(function (s) { s.tools.forEach(function (t) { if (t.name === name && t.on) r = { s: s, t: t }; }); }); return r; }
	function call(name, args) {
		var f = find(name); if (!f) return Promise.resolve("That external tool is not connected.");
		return rpc(f.s, "tools/call", { name: f.t.raw, arguments: args && typeof args === "object" ? args : {} }).then(function (res) {
			var txt = ((res && res.content) || []).map(function (c) { return c.type === "text" ? c.text : "[" + c.type + "]"; }).join("\n");
			txt = String(txt).replace(/(sk|key|tok)[-_a-z0-9]{16,}/gi, "[hidden]").slice(0, 500);
			return (res && res.isError ? "Tool error: " : "") + (txt || "Done.");
		}, function (e) { return "Could not run it: " + e.message; });
	}
	function wipe() { servers.forEach(function (s) { s.token = ""; s.session = ""; }); servers = []; }
	window.SpacerMCP = { connect: connect, disconnect: disconnect, tools: tools, call: call, find: find, servers: function () { return servers; }, wipe: wipe, okUrl: okUrl };
	window.addEventListener("pagehide", wipe);
})();
