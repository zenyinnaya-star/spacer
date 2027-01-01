/* Designer chat: type what you want, an AI you connect with YOUR OWN key does it.
 * The key lives only in this input box in memory. It is never saved, never sent to Spacer's server, and goes straight to the provider you pick. */
(function () {
	"use strict";
	var $ = function (id) { return document.getElementById(id); };
	var DEF = { openai: "https://api.openai.com/v1", anthropic: "https://api.anthropic.com", mistral: "https://api.mistral.ai/v1", groq: "https://api.groq.com/openai/v1", openrouter: "https://openrouter.ai/api/v1", custom: "" };
	var LABEL = { anthropic: "Claude", openai: "OpenAI", mistral: "Mistral", groq: "Groq", openrouter: "OpenRouter", custom: "Custom" };
	var COLOR = { anthropic: "#d97757", openai: "#10a37f", mistral: "#fa520f", groq: "#f55036", openrouter: "#6467f2", custom: "#888888" };
	function pid() { var v = $("dcProv").value; return DEF.hasOwnProperty(v) ? v : "openai"; }
	var TOOLS = [
		{ name: "add_prop", description: "Place one or more props in the room. x and z are metres from the room's top-left corner.", params: { type: "object", properties: { name: { type: "string" }, x: { type: "number" }, z: { type: "number" }, turn: { type: "number", description: "degrees" }, count: { type: "integer", description: "how many in a row, default 1" }, spacing: { type: "number", description: "metres between copies, default 1.5" } }, required: ["name", "x", "z"] } },
		{ name: "remove_props", description: "Remove every unlocked prop of one kind.", params: { type: "object", properties: { name: { type: "string" } }, required: ["name"] } },
		{ name: "clear_all", description: "Remove every prop.", params: { type: "object", properties: {} } },
		{ name: "start_template", description: "Start again from a template room.", params: { type: "object", properties: { name: { type: "string" } }, required: ["name"] } },
		{ name: "set_view", description: "Camera view.", params: { type: "object", properties: { view: { type: "string", enum: ["top", "angled"] } }, required: ["view"] } },
		{ name: "simulate_cars", description: "Run, pause or reset the two simulated cars that map this room.", params: { type: "object", properties: { action: { type: "string", enum: ["start", "pause", "reset"] } }, required: ["action"] } },
		{ name: "undo", description: "Undo the last change.", params: { type: "object", properties: {} } },
		{ name: "redo", description: "Redo.", params: { type: "object", properties: {} } }
	];
	var history = [];
	function allTools() { return TOOLS.concat(window.SpacerMCP ? window.SpacerMCP.tools() : []); }
	function num(v, lo, hi, d) { v = Number(v); if (!isFinite(v)) return d; return Math.max(lo, Math.min(hi, v)); }
	function runAny(name, a) {
		if (/^mcp\d+_/.test(name) && window.SpacerMCP) {
			var f = window.SpacerMCP.find(name); if (!f) return Promise.resolve("That external tool is not connected.");
			if ($("mcpAsk").checked && !window.confirm("Run the external tool \u201c" + f.t.raw + "\u201d from " + f.s.name + "?\n\nInputs: " + JSON.stringify(a || {}).slice(0, 300))) return Promise.resolve("You said no to " + f.t.raw + ".");
			return window.SpacerMCP.call(name, a).then(function (t) { return f.t.raw + ": " + t; });
		}
		return Promise.resolve(run(name, a));
	}
	function run(name, a) {
		a = a || {}; var D = window.DesignerAPI, names = D.names();
		function match(n) { n = String(n || "").toLowerCase().replace(/\s+/g, "_"); return names.filter(function (x) { return x.toLowerCase() === n; })[0] || null; }
		if (name === "add_prop") {
			var nm = match(a.name); if (!nm) return "No prop called \u201c" + String(a.name).slice(0, 30) + "\u201d.";
			var c = Math.round(num(a.count, 1, 20, 1)), sp = num(a.spacing, 0.2, 10, 1.5), x = num(a.x, -5, 100, 1), z = num(a.z, -5, 100, 1), t = num(a.turn, -360, 360, 0);
			for (var i = 0; i < c; i++) D.add(nm, x + i * sp, z, t);
			return "Placed " + c + " \u00d7 " + nm.replace(/_/g, " ") + ".";
		}
		if (name === "remove_props") { var n2 = match(a.name); if (!n2) return "No prop called \u201c" + String(a.name).slice(0, 30) + "\u201d."; return "Removed " + D.remove(n2) + " \u00d7 " + n2.replace(/_/g, " ") + "."; }
		if (name === "clear_all") { $("clr").click(); return "Cleared the room."; }
		if (name === "start_template") {
			var btn = Array.prototype.filter.call(document.querySelectorAll("#tpls button"), function (b) { return b.textContent.toLowerCase() === String(a.name || "").toLowerCase(); })[0];
			if (!btn) return "No template called \u201c" + String(a.name).slice(0, 30) + "\u201d. Try: " + D.templates().join(", ") + ".";
			btn.click(); return "Started from " + btn.textContent + ".";
		}
		if (name === "set_view") { $(a.view === "top" ? "top" : "angle").click(); return "Switched to the " + (a.view === "top" ? "top" : "angled") + " view."; }
		if (name === "simulate_cars") { var ac = a.action; if (ac === "start") window.CarSim.start(); else if (ac === "pause") window.CarSim.stop(); else window.CarSim.reset(); return ac === "start" ? "Cars are mapping the room." : ac === "pause" ? "Paused the cars." : "Reset the simulation."; }
		if (name === "undo") { $("undo").click(); return "Undid the last change."; }
		if (name === "redo") { $("redo").click(); return "Redid it."; }
		return "Skipped something I cannot do.";
	}
	function system() {
		var D = window.DesignerAPI;
		return "You help a person lay out a room by calling the tools you are given. Tools starting with mcp are external tools the person connected; use them only when asked. Units are metres; x runs left to right and z runs top to bottom from the room's top-left corner. Prop names you may use: " + D.names().join(", ") + ". Template names: " + D.templates().join(", ") + ". The room now holds " + D.count() + " props. Use only the tools. Several calls are fine. If you cannot do it, answer in one short sentence and call no tool.";
	}
	function base(b) { var u; try { u = new URL(b); } catch (e) { return null; } var local = /^(localhost|127\.0\.0\.1|\[::1\])$/.test(u.hostname); if (u.protocol !== "https:" && !(u.protocol === "http:" && local)) return null; if (u.username || u.password) return null; return b.replace(/\/+$/, ""); }
	function send(text) {
		var pv = pid(), provider = pv === "anthropic" ? "anthropic" : "openai", model = $("dcModel").value.trim(), key = $("dcKey").value.trim();
		var typed = $("dcBase").value.trim(), b = base(typed || DEF[pv]);
		if (!b) return Promise.resolve({ error: pv === "custom" && !typed ? "For Other, open \u201cDifferent address\u201d and enter the service address (for example http://localhost:11434/v1)." : typed ? "The Address box holds something that is not a web address. Open \u201cDifferent address\u201d and clear it. You do not need one for the listed providers." : "Could not build the provider address." });
		if (!model) return Promise.resolve({ error: "Connect first: open Connect your AI, paste your key and press Connect." });
		if (!key && !/^http:/.test(b)) return Promise.resolve({ error: "Open Connect your AI and paste your key. It is not saved." });
		var msgs = history.slice(-6).concat([{ role: "user", content: text }]), url, headers = { "content-type": "application/json" }, body;
		if (provider === "anthropic") {
			url = b + "/v1/messages"; headers["x-api-key"] = key; headers["anthropic-version"] = "2023-06-01"; headers["anthropic-dangerous-direct-browser-access"] = "true";
			body = { model: model, max_tokens: 700, system: system(), messages: msgs, tools: allTools().map(function (t) { return { name: t.name, description: t.description, input_schema: t.params }; }) };
		} else {
			url = b + "/chat/completions"; if (key) headers.authorization = "Bearer " + key;
			body = { model: model, messages: [{ role: "system", content: system() }].concat(msgs), tools: allTools().map(function (t) { return { type: "function", function: { name: t.name, description: t.description, parameters: t.params } }; }) };
		}
		var ctl = new AbortController(), timer = setTimeout(function () { ctl.abort(); }, 40000);
		return fetch(url, { method: "POST", headers: headers, body: JSON.stringify(body), signal: ctl.signal, credentials: "omit", referrerPolicy: "no-referrer" }).then(function (r) {
			clearTimeout(timer);
			if (r.status === 401 || r.status === 403) return { error: "The provider did not accept the key (" + r.status + ")." };
			if (r.status === 429) return { error: "Too many requests or out of credit (429)." };
			if (!r.ok) return r.text().then(function (t) { var m = ""; try { var j = JSON.parse(t); m = (j.error && (j.error.message || j.error)) || j.message || ""; } catch (e) {} m = String(m).replace(/(sk|key)[-_a-z0-9]{12,}/gi, "[hidden]").slice(0, 220); return { error: "The provider answered with an error (" + r.status + ")." + (m ? " It says: " + m : "") }; }, function () { return { error: "The provider answered with an error (" + r.status + ")." }; });
			return r.json().then(function (d) {
				var calls = [], say = "";
				if (provider === "anthropic") (d.content || []).forEach(function (k) { if (k.type === "tool_use") calls.push({ name: k.name, args: k.input }); else if (k.type === "text") say += k.text; });
				else { var m = (d.choices && d.choices[0] && d.choices[0].message) || {}; say = m.content || ""; (m.tool_calls || []).forEach(function (tc) { var a = tc.function && tc.function.arguments; try { a = typeof a === "string" ? JSON.parse(a) : a; } catch (e) { a = {}; } calls.push({ name: tc.function && tc.function.name, args: a }); }); }
				return { calls: calls.slice(0, 8), say: String(say).trim().slice(0, 400) };
			}, function () { return { error: "The provider sent something unreadable." }; });
		}, function (e) { clearTimeout(timer); return { error: e && e.name === "AbortError" ? "The provider took too long." : "Could not reach the provider." }; });
	}
	function bubble(cls, text) { var d = document.createElement("div"); d.className = "dc-m " + cls; d.textContent = text; $("dcLog").appendChild(d); $("dcLog").scrollTop = 1e9; return d; }
	$("dcForm").onsubmit = function (ev) {
		ev.preventDefault(); var t = $("dcIn").value.trim().slice(0, 400); if (!t) return;
		$("dcIn").value = ""; bubble("me", t); var wait = bubble("ai", "Thinking\u2026"); $("dcSend").disabled = true;
		send(t).then(function (r) {
			$("dcSend").disabled = false;
			if (r.error) { wait.textContent = r.error; wait.classList.add("err"); return; }
			Promise.all(r.calls.map(function (c) { return runAny(c.name, c.args); })).then(function (done) {
				var out = [r.say].concat(done).filter(Boolean).join("\n") || "I could not do that with the tools here.";
				wait.textContent = out; history.push({ role: "user", content: t }, { role: "assistant", content: out });
			});
		});
	};
	["dcProv"].forEach(function (id) { try { var v = localStorage.getItem("spacer.dc." + id); if (v) $(id).value = v; } catch (e) {} $(id).onchange = function () { try { localStorage.setItem("spacer.dc." + id, $(id).value); } catch (e) {} }; });
	
	/* Connect: ask the provider which models this key can use, then let the person switch between them. */
	function listModels() {
		var pv = pid(), provider = pv === "anthropic" ? "anthropic" : "openai", key = $("dcKey").value.trim(), typed = $("dcBase").value.trim(), b = base(typed || DEF[pv]);
		if (!b) return Promise.resolve({ error: "The Address box holds something that is not a web address. Clear it." });
		if (!key && !/^http:/.test(b)) return Promise.resolve({ error: "Paste your key first." });
		var headers = {}, url;
		if (provider === "anthropic") { url = b + "/v1/models?limit=100"; headers["x-api-key"] = key; headers["anthropic-version"] = "2023-06-01"; headers["anthropic-dangerous-direct-browser-access"] = "true"; }
		else { url = b + "/models"; if (key) headers.authorization = "Bearer " + key; }
		return fetch(url, { headers: headers, credentials: "omit", referrerPolicy: "no-referrer" }).then(function (r) {
			if (r.status === 401 || r.status === 403) return { error: "The provider did not accept the key (" + r.status + ")." };
			if (!r.ok) return { error: "The provider answered with an error (" + r.status + ")." };
			return r.json().then(function (d) {
				var list = (d.data || []).map(function (m) { var id = String(m.id || "").replace(/^models\//, ""); return { id: id, name: m.display_name || id }; }).filter(function (m) { return m.id && !/embed|tts|whisper|dall|moderation|image|audio|realtime|transcribe/i.test(m.id); });
				if (!list.length) return { error: "Connected, but the provider listed no chat models." };
				return { models: list.slice(0, 100) };
			}, function () { return { error: "The provider sent something unreadable." }; });
		}, function () { return { error: "Could not reach the provider." }; });
	}
	$("dcConnect").onclick = function () {
		var st = $("dcStat"); st.textContent = "Connecting\u2026"; $("dcConnect").disabled = true;
		listModels().then(function (r) {
			$("dcConnect").disabled = false;
			if (r.error) { st.textContent = r.error; return; }
			var sel = $("dcModel"), prev = ""; try { prev = localStorage.getItem("spacer.dc.model." + $("dcProv").value) || ""; } catch (e) {}
			sel.innerHTML = ""; r.models.forEach(function (m) { var o = document.createElement("option"); o.value = m.id; o.textContent = m.name; sel.appendChild(o); });
			var pick = r.models.filter(function (m) { return m.id === prev; })[0] || r.models.filter(function (m) { return /sonnet/i.test(m.id); })[0] || r.models[0]; sel.value = pick.id;
			$("dcModelRow").hidden = false; st.textContent = "Connected. " + r.models.length + " models available. Switch any time from the Model box.";
			document.querySelector(".dc-conn").open = false; bubble("ai", "Connected. Using " + pick.id + ". You can switch models above.");
		});
	};
	$("dcModel").onchange = function () { try { localStorage.setItem("spacer.dc.model." + $("dcProv").value, $("dcModel").value); } catch (e) {} bubble("ai", "Switched to " + $("dcModel").value + "."); };
	function logo(e, v) { var img = e.querySelector("img"), dot = e.querySelector("i"); if (!img) { img = document.createElement("img"); img.alt = ""; img.width = img.height = 14; img.hidden = true; e.insertBefore(img, e.firstChild); } img.onload = function () { img.hidden = false; dot.hidden = true; }; img.onerror = function () { img.hidden = true; dot.hidden = false; }; img.hidden = true; dot.hidden = false; img.src = "assets/logos/" + v + ".svg"; }
	function badge() { var v = pid(); [$("dcBadge"), $("dcBadge2")].forEach(function (e) { if (!e) return; e.dataset.p = v; e.querySelector("b").textContent = LABEL[v]; e.querySelector("i").style.background = COLOR[v]; logo(e, v); }); }
	badge();
	$("dcProv").addEventListener("change", function () { badge(); $("dcModel").innerHTML = ""; $("dcModelRow").hidden = true; $("dcStat").textContent = ""; });
	$("dcForget").onclick = function () { $("dcKey").value = ""; history = []; $("dcLog").textContent = ""; $("dcModel").innerHTML = ""; $("dcModelRow").hidden = true; $("dcStat").textContent = ""; };
	window.addEventListener("pagehide", function () { $("dcKey").value = ""; });
})();

(function () {
	var b = document.body, man = document.getElementById("modeMan"), ai = document.getElementById("modeAi");
	function mode(isAi) {
		b.classList.toggle("mode-ai", isAi); man.classList.toggle("on", !isAi); ai.classList.toggle("on", isAi);
		man.setAttribute("aria-pressed", String(!isAi)); ai.setAttribute("aria-pressed", String(isAi));
		setTimeout(function () { window.dispatchEvent(new Event("resize")); }, 30);
		if (isAi) setTimeout(function () { var i = document.getElementById("dcIn"); if (i) i.focus(); }, 60);
	}
	man.onclick = function () { mode(false); }; ai.onclick = function () { mode(true); };

	/* Tabs + MCP connections */
	(function () {
		var $ = function (id) { return document.getElementById(id); }, M = window.SpacerMCP; if (!M) return;
		function tab(which) { var m = which === "mcp"; $("paneMcp").hidden = !m; $("paneChat").hidden = m; $("tabMcp").setAttribute("aria-selected", m); $("tabChat").setAttribute("aria-selected", !m); }
		$("tabChat").onclick = function () { tab("chat"); }; $("tabMcp").onclick = function () { tab("mcp"); };
		try { var u = localStorage.getItem("spacer.mcp.url"); if (u) $("mcpUrl").value = u; } catch (e) {}
		function draw() {
			var list = $("mcpList"); list.textContent = ""; var n = 0;
			M.servers().forEach(function (s) {
				var box = document.createElement("div"); box.className = "dc-srv";
				var hd = document.createElement("div"); hd.className = "dc-srv-h"; var nm = document.createElement("b"); nm.textContent = s.name; hd.appendChild(nm);
				var x = document.createElement("button"); x.type = "button"; x.textContent = "Disconnect"; x.onclick = function () { M.disconnect(s.id); draw(); }; hd.appendChild(x); box.appendChild(hd);
				s.tools.forEach(function (t) {
					var l = document.createElement("label"); l.className = "dc-tool"; var c = document.createElement("input"); c.type = "checkbox"; c.checked = t.on; c.onchange = function () { t.on = c.checked; draw(); };
					var sp = document.createElement("span"); sp.textContent = t.raw; sp.title = t.description; l.appendChild(c); l.appendChild(sp); box.appendChild(l); if (t.on) n++;
				});
				list.appendChild(box);
			});
			$("mcpCount").textContent = n; $("mcpCount").hidden = !n;
		}
		$("mcpGo").onclick = function () {
			var st = $("mcpStat"), url = $("mcpUrl").value.trim(); st.textContent = "Connecting\u2026"; $("mcpGo").disabled = true;
			M.connect(url, $("mcpTok").value.trim()).then(function (s) { st.textContent = "Connected to " + s.name + ". " + s.tools.length + " tools available."; try { localStorage.setItem("spacer.mcp.url", url); } catch (e) {} draw(); }, function (e) { st.textContent = e.message; }).then(function () { $("mcpGo").disabled = false; });
		};
		var f0 = $("dcForget").onclick; $("dcForget").onclick = function () { f0(); M.wipe(); $("mcpTok").value = ""; $("mcpStat").textContent = ""; draw(); };
	})();
	(function () { var b = document.getElementById("cliCopy"); if (!b) return; b.onclick = function () { var t = document.getElementById("cliCmd").textContent; (navigator.clipboard ? navigator.clipboard.writeText(t) : Promise.reject()).then(function () { b.textContent = "Copied"; }, function () { b.textContent = "Select it and copy"; }); setTimeout(function () { b.textContent = "Copy command"; }, 1800); }; })();
})();
