/* "Ask AI" dock for the Lab and Dashboard: the same chat as the Designer.
 * Your key lives only in its box in memory. It is never saved and never goes through Spacer: the browser talks straight to the provider. */
(function () {
	"use strict";
	var DEF = { anthropic: "https://api.anthropic.com", openai: "https://api.openai.com/v1", mistral: "https://api.mistral.ai/v1", groq: "https://api.groq.com/openai/v1", openrouter: "https://openrouter.ai/api/v1", custom: "" };
	var NAME = { anthropic: "Claude (Anthropic)", openai: "OpenAI (ChatGPT)", mistral: "Mistral", groq: "Groq", openrouter: "OpenRouter (many models)", custom: "Other OpenAI style or local" };
	var SHORT = { anthropic: "Claude", openai: "OpenAI", mistral: "Mistral", groq: "Groq", openrouter: "OpenRouter", custom: "Custom" };
	var COLOR = { anthropic: "#d97757", openai: "#10a37f", mistral: "#fa520f", groq: "#f55036", openrouter: "#6467f2", custom: "#888888" };
	function base(b) { var u; try { u = new URL(b); } catch (e) { return null; } var local = /^(localhost|127\.0\.0\.1|\[::1\])$/.test(u.hostname); if (u.protocol !== "https:" && !(u.protocol === "http:" && local)) return null; if (u.username || u.password) return null; return b.replace(/\/+$/, ""); }
	function el(tag, cls, txt) { var e = document.createElement(tag); if (cls) e.className = cls; if (txt) e.textContent = txt; return e; }
	function redact(m) { return String(m).replace(/(sk|key|tok)[-_a-z0-9]{12,}/gi, "[hidden]").slice(0, 220); }

	function init(cfg) {
		var history = [], X = {};
		/* ---------- markup ---------- */
		var fab = el("button", "ad-fab", "Ask AI"); fab.type = "button"; fab.setAttribute("aria-expanded", "false"); fab.setAttribute("aria-controls", "adPanel");
		var panel = el("section", "ad-panel"); panel.id = "adPanel"; panel.hidden = true; panel.setAttribute("role", "dialog"); panel.setAttribute("aria-label", "Ask AI");
		var head = el("div", "ad-head"), h = el("h2", "", cfg.title || "Ask AI"), close = el("button", "ad-x", "Close"); close.type = "button"; head.appendChild(h); head.appendChild(close);
		var tabs = el("div", "ad-tabs"), tChat = el("button", "", "Chat"), tMcp = el("button", "", "Connections"); tChat.type = tMcp.type = "button"; tChat.setAttribute("aria-selected", "true"); tMcp.setAttribute("aria-selected", "false"); tabs.appendChild(tChat); tabs.appendChild(tMcp);
		var count = el("span", "ad-n", "0"); count.hidden = true; tMcp.appendChild(document.createTextNode(" ")); tMcp.appendChild(count);
		/* chat pane */
		var chat = el("div", "ad-pane");
		var conn = el("details", "ad-conn"), sum = el("summary", "", "Connect your AI "), bad = el("span", "ad-badge"), dot = el("i"), bt = el("b", "", "Claude"); bad.appendChild(dot); bad.appendChild(bt); sum.appendChild(bad); conn.appendChild(sum);
		conn.appendChild(el("p", "ad-note", "Use your own key. It stays in this box, is never saved and never goes through Spacer. It is cleared when you leave the page."));
		var lp = el("label", "", "Type"); lp.htmlFor = "adProv"; var sel = el("select"); sel.id = "adProv"; Object.keys(NAME).forEach(function (k) { var o = el("option", "", NAME[k]); o.value = k; sel.appendChild(o); });
		var lk = el("label", "", "Key"); lk.htmlFor = "adKey"; var key = el("input"); key.id = "adKey"; key.type = "password"; key.autocomplete = "off"; key.spellcheck = false; key.placeholder = "paste your key";
		var more = el("details", "ad-more"), ms = el("summary", "", "Different address (only for local or other services)"), lb = el("label", "", "Address"); lb.htmlFor = "adBase"; var addr = el("input"); addr.id = "adBase"; addr.type = "text"; addr.name = "ad-address-x"; addr.autocomplete = "off"; addr.placeholder = "Leave empty. The address for each provider is built in."; more.appendChild(ms); more.appendChild(lb); more.appendChild(addr);
		var btns = el("div", "ad-btns"), go = el("button", "ad-dark", "Connect"), forget = el("button", "", "Clear key and chat"); go.type = forget.type = "button"; btns.appendChild(go); btns.appendChild(forget);
		var stat = el("p", "ad-note"); stat.setAttribute("aria-live", "polite");
		[lp, sel, lk, key, more, btns, stat].forEach(function (n) { conn.appendChild(n); });
		var mrow = el("div", "ad-model"); mrow.hidden = true; var bad2 = el("span", "ad-badge"), dot2 = el("i"), bt2 = el("b", "", "Claude"); bad2.appendChild(dot2); bad2.appendChild(bt2);
		var ml = el("label", "ad-sr", "Model"); ml.htmlFor = "adModel"; var model = el("select"); model.id = "adModel"; mrow.appendChild(bad2); mrow.appendChild(ml); mrow.appendChild(model);
		var log = el("div", "ad-log"); log.setAttribute("aria-live", "polite");
		var form = el("form", "ad-form"), inp = el("input"); inp.type = "text"; inp.maxLength = 400; inp.autocomplete = "off"; inp.placeholder = cfg.placeholder || "Ask\u2026"; inp.setAttribute("aria-label", "Ask the AI"); var send = el("button", "ad-dark", "Send"); send.type = "submit"; form.appendChild(inp); form.appendChild(send);
		[conn, mrow, log, form].forEach(function (n) { chat.appendChild(n); });
		/* connections pane */
		var mcp = el("div", "ad-pane"); mcp.hidden = true;
		mcp.appendChild(el("p", "ad-note", "Connect your own MCP server so the AI can use its tools too. Spacer never sees it: your browser talks straight to that server, and the server must allow browser access."));
		var lu = el("label", "", "Server address"); lu.htmlFor = "adMcpUrl"; var murl = el("input"); murl.id = "adMcpUrl"; murl.type = "text"; murl.autocomplete = "off"; murl.placeholder = "https://your-server.example/mcp";
		var lt = el("label", "", "Token (optional, not saved)"); lt.htmlFor = "adMcpTok"; var mtok = el("input"); mtok.id = "adMcpTok"; mtok.type = "password"; mtok.autocomplete = "off";
		var mgo = el("button", "ad-dark", "Connect server"); mgo.type = "button"; var mst = el("p", "ad-note"); mst.setAttribute("aria-live", "polite");
		var ask = el("label", "ad-check"), askc = el("input"); askc.type = "checkbox"; askc.checked = true; ask.appendChild(askc); ask.appendChild(document.createTextNode(" Ask me before an external tool runs"));
		var mlist = el("div");
		[lu, murl, lt, mtok, mgo, mst, ask, mlist].forEach(function (n) { mcp.appendChild(n); });
		[head, tabs, chat, mcp].forEach(function (n) { panel.appendChild(n); });
		document.body.appendChild(fab); document.body.appendChild(panel);

		/* ---------- behaviour ---------- */
		function pid() { return DEF.hasOwnProperty(sel.value) ? sel.value : "anthropic"; }
		function logo(e, v) { var img = e.querySelector("img"), dot = e.querySelector("i"); if (!img) { img = document.createElement("img"); img.alt = ""; img.width = img.height = 14; img.hidden = true; e.insertBefore(img, e.firstChild); } img.onload = function () { img.hidden = false; dot.hidden = true; }; img.onerror = function () { img.hidden = true; dot.hidden = false; }; img.hidden = true; dot.hidden = false; img.src = "assets/logos/" + v + ".svg"; }
		function badge() { var v = pid(); [bad, bad2].forEach(function (b) { b.querySelector("b").textContent = SHORT[v]; b.querySelector("i").style.background = COLOR[v]; logo(b, v); }); }
		function fill(d, text) {
			d.textContent = ""; var parts = String(text).split(/```[a-z]*\n?/i);
			parts.forEach(function (p, i) {
				if (!p) return;
				if (i % 2 === 0) { d.appendChild(document.createTextNode(p)); return; }
				var box = el("div", "ad-code"), pre = el("pre"), code = el("code", "", p.replace(/\n$/, "")), cp = el("button", "", "Copy"); cp.type = "button"; pre.appendChild(code); box.appendChild(pre); box.appendChild(cp);
				cp.onclick = function () { var t = code.textContent; (navigator.clipboard ? navigator.clipboard.writeText(t) : Promise.reject()).then(function () { cp.textContent = "Copied"; }, function () { var r = document.createRange(); r.selectNodeContents(code); var sl = getSelection(); sl.removeAllRanges(); sl.addRange(r); cp.textContent = "Selected"; }); setTimeout(function () { cp.textContent = "Copy"; }, 1500); };
				d.appendChild(box);
			});
		}
		function bubble(cls, t) { var d = el("div", "ad-m " + cls, t); log.appendChild(d); log.scrollTop = 1e9; return d; }
		function open(on) { panel.hidden = !on; fab.setAttribute("aria-expanded", on ? "true" : "false"); fab.hidden = cfg.fab === false ? true : on; if (on) (key.value || mrow.hidden ? (mrow.hidden ? key : inp) : inp).focus(); else if (cfg.fab !== false) fab.focus(); }
		fab.onclick = function () { open(true); }; close.onclick = function () { open(false); };
		panel.addEventListener("keydown", function (e) { if (e.key === "Escape") open(false); });
		function tab(m) { mcp.hidden = !m; chat.hidden = m; tMcp.setAttribute("aria-selected", m); tChat.setAttribute("aria-selected", !m); }
		tChat.onclick = function () { tab(false); }; tMcp.onclick = function () { tab(true); };
		sel.onchange = function () { badge(); model.innerHTML = ""; mrow.hidden = true; stat.textContent = ""; };
		badge(); bubble("ai", cfg.hello || "Connect your AI above, then ask.");

		function listModels() {
			var pv = pid(), anth = pv === "anthropic", typed = addr.value.trim(), b = base(typed || DEF[pv]), k = key.value.trim();
			if (!b) return Promise.resolve({ error: pv === "custom" && !typed ? "For Other, open \u201cDifferent address\u201d and enter the service address." : "That address is not allowed. Use https (or http on this computer)." });
			if (!k && !/^http:/.test(b)) return Promise.resolve({ error: "Paste your key first." });
			var hd = {}, url; if (anth) { url = b + "/v1/models?limit=100"; hd["x-api-key"] = k; hd["anthropic-version"] = "2023-06-01"; hd["anthropic-dangerous-direct-browser-access"] = "true"; } else { url = b + "/models"; if (k) hd.authorization = "Bearer " + k; }
			return fetch(url, { headers: hd, credentials: "omit", referrerPolicy: "no-referrer" }).then(function (r) {
				if (r.status === 401 || r.status === 403) return { error: "The provider did not accept the key (" + r.status + ")." };
				if (!r.ok) return { error: "The provider answered with an error (" + r.status + ")." };
				return r.json().then(function (d) { var l = (d.data || []).map(function (m) { var id = String(m.id || "").replace(/^models\//, ""); return { id: id, name: m.display_name || id }; }).filter(function (m) { return m.id && !/embed|tts|whisper|dall|moderation|image|audio|realtime|transcribe/i.test(m.id); }); return l.length ? { models: l.slice(0, 100) } : { error: "Connected, but the provider listed no chat models." }; }, function () { return { error: "The provider sent something unreadable." }; });
			}, function () { return { error: "Could not reach the provider." }; });
		}
		go.onclick = function () {
			stat.textContent = "Connecting\u2026"; go.disabled = true;
			listModels().then(function (r) {
				go.disabled = false; if (r.error) { stat.textContent = r.error; return; }
				model.innerHTML = ""; r.models.forEach(function (m) { var o = el("option", "", m.name); o.value = m.id; model.appendChild(o); });
				var pick = r.models.filter(function (m) { return /sonnet/i.test(m.id); })[0] || r.models[0]; model.value = pick.id; mrow.hidden = false; conn.open = false;
				stat.textContent = "Connected. " + r.models.length + " models available."; bubble("ai", "Connected. Using " + pick.id + ". You can switch models above.");
			});
		};
		model.onchange = function () { bubble("ai", "Switched to " + model.value + "."); };
		forget.onclick = function () { key.value = ""; history = []; log.textContent = ""; model.innerHTML = ""; mrow.hidden = true; stat.textContent = ""; if (window.SpacerMCP) window.SpacerMCP.wipe(); mtok.value = ""; drawMcp(); };
		window.addEventListener("pagehide", function () { key.value = ""; });

		function tools() { return (cfg.tools || []).concat(window.SpacerMCP ? window.SpacerMCP.tools() : []); }
		function runAny(name, a) {
			if (/^mcp\d+_/.test(name) && window.SpacerMCP) {
				var f = window.SpacerMCP.find(name); if (!f) return Promise.resolve("That external tool is not connected.");
				if (askc.checked && !window.confirm("Run the external tool \u201c" + f.t.raw + "\u201d from " + f.s.name + "?\n\nInputs: " + JSON.stringify(a || {}).slice(0, 300))) return Promise.resolve("You said no to " + f.t.raw + ".");
				return window.SpacerMCP.call(name, a).then(function (t) { return f.t.raw + ": " + t; });
			}
			return Promise.resolve().then(function () { return cfg.run(name, a || {}); }).then(function (t) { return String(t); }, function () { return "That did not work."; });
		}
		function call(text) {
			var pv = pid(), anth = pv === "anthropic", m = model.value, k = key.value.trim(), typed = addr.value.trim(), b = base(typed || DEF[pv]);
			if (!m) return Promise.resolve({ error: "Connect first: open Connect your AI, paste your key and press Connect." });
			if (!b) return Promise.resolve({ error: "That provider address is not allowed." });
			if (!k && !/^http:/.test(b)) return Promise.resolve({ error: "Paste your key first. It is not saved." });
			return Promise.resolve(cfg.system ? cfg.system() : "").then(function (sys0) {
				var sys = sys0 + (window.SpacerMCP && window.SpacerMCP.tools().length ? " Tools starting with mcp are external tools the person connected; use them only when asked." : ""), ts = tools(), msgs = history.slice(-6).concat([{ role: "user", content: text }]), url, hd = { "content-type": "application/json" }, body;
				if (anth) { url = b + "/v1/messages"; hd["x-api-key"] = k; hd["anthropic-version"] = "2023-06-01"; hd["anthropic-dangerous-direct-browser-access"] = "true"; body = { model: m, max_tokens: 700, system: sys, messages: msgs }; if (ts.length) body.tools = ts.map(function (t) { return { name: t.name, description: t.description, input_schema: t.params }; }); }
				else { url = b + "/chat/completions"; if (k) hd.authorization = "Bearer " + k; body = { model: m, messages: [{ role: "system", content: sys }].concat(msgs) }; if (ts.length) body.tools = ts.map(function (t) { return { type: "function", function: { name: t.name, description: t.description, parameters: t.params } }; }); }
				var ctl = new AbortController(), timer = setTimeout(function () { ctl.abort(); }, 40000);
				return fetch(url, { method: "POST", headers: hd, body: JSON.stringify(body), signal: ctl.signal, credentials: "omit", referrerPolicy: "no-referrer" }).then(function (r) {
					clearTimeout(timer);
					if (r.status === 401 || r.status === 403) return { error: "The provider did not accept the key (" + r.status + ")." };
					if (r.status === 429) return { error: "Too many requests or out of credit (429)." };
					if (!r.ok) return r.text().then(function (t) { var e = ""; try { var j = JSON.parse(t); e = (j.error && (j.error.message || j.error)) || j.message || ""; } catch (x) {} return { error: "The provider answered with an error (" + r.status + ")." + (e ? " It says: " + redact(e) : "") }; }, function () { return { error: "The provider answered with an error (" + r.status + ")." }; });
					return r.json().then(function (d) {
						var calls = [], say = "";
						if (anth) (d.content || []).forEach(function (c) { if (c.type === "tool_use") calls.push({ name: c.name, args: c.input }); else if (c.type === "text") say += c.text; });
						else { var mm = (d.choices && d.choices[0] && d.choices[0].message) || {}; say = mm.content || ""; (mm.tool_calls || []).forEach(function (tc) { var a = tc.function && tc.function.arguments; try { a = typeof a === "string" ? JSON.parse(a) : a; } catch (x) { a = {}; } calls.push({ name: tc.function && tc.function.name, args: a }); }); }
						return { calls: calls.slice(0, 8), say: String(say).trim().slice(0, 900) };
					}, function () { return { error: "The provider sent something unreadable." }; });
				}, function (e) { clearTimeout(timer); return { error: e && e.name === "AbortError" ? "The provider took too long." : "Could not reach the provider." }; });
			});
		}
		form.onsubmit = function (ev) {
			ev.preventDefault(); var t = inp.value.trim().slice(0, 400); if (!t) return; inp.value = ""; bubble("me", t); var wait = bubble("ai", "Thinking\u2026"); send.disabled = true;
			call(t).then(function (r) {
				send.disabled = false; if (r.error) { wait.textContent = r.error; wait.classList.add("err"); return; }
				return Promise.all(r.calls.map(function (c) { return runAny(c.name, c.args); })).then(function (done) {
					var out = [r.say].concat(done).filter(Boolean).join("\n") || "I could not do that with the tools here."; fill(wait, out); history.push({ role: "user", content: t }, { role: "assistant", content: out }); log.scrollTop = 1e9;
				});
			});
		};
		/* connections */
		function drawMcp() {
			var M = window.SpacerMCP; mlist.textContent = ""; var n = 0; if (!M) return;
			M.servers().forEach(function (s) {
				var box = el("div", "ad-srv"), hd = el("div", "ad-srv-h"), nm = el("b", "", s.name), x = el("button", "", "Disconnect"); x.type = "button"; x.onclick = function () { M.disconnect(s.id); drawMcp(); }; hd.appendChild(nm); hd.appendChild(x); box.appendChild(hd);
				s.tools.forEach(function (t) { var l = el("label", "ad-tool"), c = el("input"); c.type = "checkbox"; c.checked = t.on; c.onchange = function () { t.on = c.checked; drawMcp(); }; var sp = el("span", "", t.raw); sp.title = t.description; l.appendChild(c); l.appendChild(sp); box.appendChild(l); if (t.on) n++; });
				mlist.appendChild(box);
			});
			count.textContent = n; count.hidden = !n;
		}
		mgo.onclick = function () {
			if (!window.SpacerMCP) { mst.textContent = "MCP is not available on this page."; return; } mst.textContent = "Connecting\u2026"; mgo.disabled = true;
			window.SpacerMCP.connect(murl.value.trim(), mtok.value.trim()).then(function (s) { mst.textContent = "Connected to " + s.name + ". " + s.tools.length + " tools available."; drawMcp(); }, function (e) { mst.textContent = e.message; }).then(function () { mgo.disabled = false; });
		};
		function dock(on) {
			var host = cfg.host && cfg.host(); panel.classList.toggle("ad-docked", !!on && !!host); close.hidden = !!on && !!host;
			if (on && host) { host.insertBefore(panel, host.firstChild); open(true); } else { document.body.appendChild(panel); open(false); }
		}
		return { open: open, dock: dock, panel: panel };
	}
	window.AIDock = { init: init };
})();
