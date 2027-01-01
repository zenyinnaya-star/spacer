#!/usr/bin/env node
/* Spacer command line: build a room, map it with the simulated cars, and ask an AI (with your own key), all without the website.
 * Files it writes open in the Designer (File > Open scene). Run:  node tools/spacer.js help */
"use strict";
const fs = require("fs"), path = require("path");
const SceneJson = require("../public/js/scenejson.js");
const { TEMPLATES } = require("../public/js/templates.js");
const CarCore = require("../public/js/carcore.js");
const LIB = JSON.parse(fs.readFileSync(path.join(__dirname, "../public/assets/scenes/library.json"), "utf8"));
const BOUNDS = {}; Object.keys(LIB.prefabs).forEach(n => { BOUNDS[n] = SceneJson.bounds(LIB.prefabs[n]); });
const r3 = v => Math.round(v * 1000) / 1000;

function tplName(q) { const k = Object.keys(TEMPLATES).filter(n => n.toLowerCase() === String(q || "").toLowerCase().replace(/[-_]/g, " ") )[0] || Object.keys(TEMPLATES).filter(n => n.toLowerCase().includes(String(q || "").toLowerCase()))[0]; return k || null; }
function propName(q) { const n = String(q || "").toLowerCase().replace(/[\s-]+/g, "_"); return Object.keys(LIB.prefabs).filter(x => x === n)[0] || null; }

/* A room file is a normal Spacer scene. Walls are kept as line segments in designer.struct so the Designer opens it as a room. */
function build(segs, items) {
	const doc = { format: "spacer-scene", version: 1, units: LIB.units, about: "Made with the Spacer command line. Planning layout, not a survey.", materials: Object.assign({}, LIB.materials), prefabs: {}, place: [], designer: { room: null, struct: { kind: "segs", segs } } };
	const sd = SceneJson.sceneFromSegments(segs, { thickness: 0.12 }); if (!sd.doc) throw new Error("That room has no walls.");
	Object.assign(doc.materials, sd.doc.materials); doc.prefabs.structure_floor = sd.doc.prefabs.floor; doc.prefabs.structure_walls = sd.doc.prefabs.walls;
	doc.designer.room = { w: r3(sd.size[0]), d: r3(sd.size[1]), walls: false };
	const used = {}; items.forEach(o => { used[o.prefab] = 1; }); Object.keys(used).forEach(n => { doc.prefabs[n] = LIB.prefabs[n]; });
	doc.place = [{ prefab: "structure_floor", at: [0, 0, 0] }, { prefab: "structure_walls", at: [0, 0, 0] }].concat(items.map(o => ({ prefab: o.prefab, at: [r3(o.x), r3(o.y || 0), r3(o.z)], turn: o.turn || 0 })));
	const errs = SceneJson.validate(doc); if (errs.length) throw new Error(errs[0]);
	return doc;
}
function load(file) {
	let d; try { d = JSON.parse(fs.readFileSync(file, "utf8")); } catch (e) { throw new Error("Cannot read " + file + ": " + e.message); }
	if (d.format !== "spacer-scene" || !d.designer || !d.designer.struct || d.designer.struct.kind !== "segs") throw new Error(file + " is not a room made by the Designer or this tool (it needs wall lines).");
	const items = (d.place || []).filter(p => LIB.prefabs[p.prefab]).map(p => ({ prefab: p.prefab, x: p.at[0], y: p.at[1], z: p.at[2], turn: p.turn || 0 }));
	return { segs: d.designer.struct.segs, items };
}
function save(file, segs, items) { fs.writeFileSync(file, JSON.stringify(build(segs, items))); }

/* Floor grid the cars drive on: walls and anything between 0.1 m and 1.7 m high is blocked. Same rule as the Designer. */
function grid(segs, items) {
	const sd = SceneJson.sceneFromSegments(segs, { thickness: 0.12 }), w = sd.size[0], d = sd.size[1], cell = Math.max(w, d) > 30 ? 0.1 : 0.05, W = Math.ceil(w / cell), H = Math.ceil(d / cell), b = new Uint8Array(W * H);
	const rects = segs.map(q => { const L = Math.hypot(q[2] - q[0], q[3] - q[1]) || 0.01, a = Math.atan2(q[3] - q[1], q[2] - q[0]); return { x: (q[0] + q[2]) / 2, z: (q[1] + q[3]) / 2, hx: L / 2 + 0.06, hz: 0.06, c: Math.cos(-a), s: Math.sin(-a) }; });
	items.forEach(o => { const bb = BOUNDS[o.prefab]; if (!(o.y + bb.min[1] < 1.7 && o.y + bb.max[1] > 0.1)) return; const c = Math.cos(o.turn), s = Math.sin(o.turn), cx = (bb.min[0] + bb.max[0]) / 2, cz = (bb.min[2] + bb.max[2]) / 2; rects.push({ x: o.x + cx * c + cz * s, z: o.z - cx * s + cz * c, hx: bb.size[0] / 2, hz: bb.size[2] / 2, c, s }); });
	rects.forEach(r => {
		const ex = Math.abs(r.c) * r.hx + Math.abs(r.s) * r.hz, ez = Math.abs(r.s) * r.hx + Math.abs(r.c) * r.hz;
		for (let y = Math.max(0, Math.floor((r.z - ez) / cell)); y <= Math.min(H - 1, Math.ceil((r.z + ez) / cell)); y++) for (let x = Math.max(0, Math.floor((r.x - ex) / cell)); x <= Math.min(W - 1, Math.ceil((r.x + ex) / cell)); x++) {
			const dx = (x + 0.5) * cell - r.x, dz = (y + 0.5) * cell - r.z, u = dx * r.c - dz * r.s, v = dx * r.s + dz * r.c; if (Math.abs(u) <= r.hx && Math.abs(v) <= r.hz) b[y * W + x] = 1;
		}
	});
	for (let x = 0; x < W; x++) { b[x] = 1; b[(H - 1) * W + x] = 1; } for (let y = 0; y < H; y++) { b[y * W] = 1; b[y * W + W - 1] = 1; }
	return { W, H, cell, blocked: b };
}
function simulate(segs, items, maxSeconds) {
	const core = CarCore.create(grid(segs, items)); if (!core) throw new Error("There is no open floor to drive on.");
	let t = 0; const dt = 0.05; do { core.step(dt); t += dt; } while (t < (maxSeconds || 1800) && !core.finished());
	const lines = []; for (let b = 0; b < core.CH; b++) { let row = ""; for (let a = 0; a < core.CW; a++) { const v = core.known[b * core.CW + a]; row += v === 2 ? "#" : v === 1 ? (core.owner[b * core.CW + a] === 1 ? "a" : "b") : " "; } lines.push(row.replace(/\s+$/, "")); }
	return { coverage: core.coverage(), seconds: Math.round(t), map: lines.join("\n") };
}

/* ---- AI: your own key, read from the environment. Never written to disk. ---- */
const DEF = { openai: "https://api.openai.com/v1", anthropic: "https://api.anthropic.com", moonshot: "https://api.moonshot.ai/v1", deepseek: "https://api.deepseek.com", google: "https://generativelanguage.googleapis.com/v1beta/openai", xai: "https://api.x.ai/v1", mistral: "https://api.mistral.ai/v1", groq: "https://api.groq.com/openai/v1", openrouter: "https://openrouter.ai/api/v1" };
const TOOLS = [
	{ name: "add_prop", description: "Place props. x and z are metres from the room's top-left corner.", params: { type: "object", properties: { name: { type: "string" }, x: { type: "number" }, z: { type: "number" }, turn: { type: "number" }, count: { type: "number" }, spacing: { type: "number" } }, required: ["name", "x", "z"] } },
	{ name: "remove_props", description: "Remove every prop of one kind.", params: { type: "object", properties: { name: { type: "string" } }, required: ["name"] } },
	{ name: "clear_props", description: "Remove every prop.", params: { type: "object", properties: {} } },
	{ name: "start_template", description: "Start again from a template room.", params: { type: "object", properties: { name: { type: "string" } }, required: ["name"] } }
];
const num = (v, lo, hi, d) => { v = Number(v); return isFinite(v) ? Math.max(lo, Math.min(hi, v)) : d; };
function applyTool(st, name, a) {
	a = a || {};
	if (name === "add_prop") { const n = propName(a.name); if (!n) return "No prop called " + String(a.name).slice(0, 30) + "."; const c = Math.round(num(a.count, 1, 20, 1)), sp = num(a.spacing, 0.2, 10, 1.5); for (let i = 0; i < c; i++) st.items.push({ prefab: n, x: num(a.x, -5, 100, 1) + i * sp, y: 0, z: num(a.z, -5, 100, 1), turn: num(a.turn, -360, 360, 0) * Math.PI / 180 }); return "Placed " + c + " x " + n + "."; }
	if (name === "remove_props") { const n = propName(a.name); if (!n) return "No prop called " + String(a.name).slice(0, 30) + "."; const b = st.items.length; st.items = st.items.filter(o => o.prefab !== n); return "Removed " + (b - st.items.length) + " x " + n + "."; }
	if (name === "clear_props") { st.items = []; return "Cleared the props."; }
	if (name === "start_template") { const t = tplName(a.name); if (!t) return "No template called " + String(a.name).slice(0, 30) + "."; st.segs = TEMPLATES[t](); st.items = []; return "Started from " + t + "."; }
	return "Skipped something I cannot do.";
}
async function ask(text, st) {
	const pv = (process.env.SPACER_PROVIDER || "anthropic").toLowerCase(), key = process.env.SPACER_KEY || "", model = process.env.SPACER_MODEL || "";
	if (!DEF[pv] && !process.env.SPACER_URL_AI) throw new Error("SPACER_PROVIDER must be one of: " + Object.keys(DEF).join(", ") + ".");
	if (!key) throw new Error("Set SPACER_KEY to your own key (it is only read from the environment, never saved).");
	if (!model) throw new Error("Set SPACER_MODEL, for example claude-sonnet-5-6. Run 'models' to list what your key can use.");
	const b = (process.env.SPACER_URL_AI || DEF[pv]).replace(/\/$/, ""), anth = pv === "anthropic";
	const sys = "You lay out a room by calling the tools you are given. Metres; x runs left to right, z top to bottom. Props: " + Object.keys(LIB.prefabs).join(", ") + ". Templates: " + Object.keys(TEMPLATES).join(", ") + ". Room size is " + room(st.segs) + ". Do only what is asked.";
	const headers = { "content-type": "application/json" }; let url, body;
	if (anth) { url = b + "/v1/messages"; headers["x-api-key"] = key; headers["anthropic-version"] = "2023-06-01"; body = { model, max_tokens: 700, system: sys, messages: [{ role: "user", content: text }], tools: TOOLS.map(t => ({ name: t.name, description: t.description, input_schema: t.params })) }; }
	else { url = b + "/chat/completions"; headers.authorization = "Bearer " + key; body = { model, messages: [{ role: "system", content: sys }, { role: "user", content: text }], tools: TOOLS.map(t => ({ type: "function", function: { name: t.name, description: t.description, parameters: t.params } })) }; }
	const r = await fetch(url, { method: "POST", headers, body: JSON.stringify(body) });
	if (!r.ok) { let m = ""; try { const j = JSON.parse(await r.text()); m = (j.error && (j.error.message || j.error)) || j.message || ""; } catch (e) {} throw new Error("The provider answered " + r.status + (m ? ": " + String(m).replace(/(sk|key)[-_a-z0-9]{12,}/gi, "[hidden]").slice(0, 200) : "")); }
	const d = await r.json(), calls = []; let say = "";
	if (anth) (d.content || []).forEach(k => { if (k.type === "tool_use") calls.push([k.name, k.input]); else if (k.type === "text") say += k.text; });
	else { const m = (d.choices && d.choices[0] && d.choices[0].message) || {}; say = m.content || ""; (m.tool_calls || []).slice(0, 8).forEach(tc => { let a = tc.function && tc.function.arguments; try { a = typeof a === "string" ? JSON.parse(a) : a; } catch (e) { a = {}; } calls.push([tc.function && tc.function.name, a]); }); }
	return [say.trim()].concat(calls.slice(0, 8).map(c => applyTool(st, c[0], c[1]))).filter(Boolean);
}
async function models() {
	const pv = (process.env.SPACER_PROVIDER || "anthropic").toLowerCase(), key = process.env.SPACER_KEY || ""; if (!key) throw new Error("Set SPACER_KEY first."); if (!DEF[pv]) throw new Error("SPACER_PROVIDER must be one of: " + Object.keys(DEF).join(", ") + ".");
	const anth = pv === "anthropic", h = anth ? { "x-api-key": key, "anthropic-version": "2023-06-01" } : { authorization: "Bearer " + key };
	const r = await fetch(DEF[pv] + (anth ? "/v1/models?limit=100" : "/models"), { headers: h }); if (!r.ok) throw new Error("The provider answered " + r.status + ".");
	return ((await r.json()).data || []).map(m => String(m.id).replace(/^models\//, ""));
}
function room(segs) { const sd = SceneJson.sceneFromSegments(segs, { thickness: 0.12 }); return sd.size[0].toFixed(1) + " m by " + sd.size[1].toFixed(1) + " m"; }

/* ---- live server (the cars' real mission) ---- */
async function live(kind) {
	const base = (process.env.SPACER_URL || "http://localhost:3000").replace(/\/$/, ""), p = { state: "/api/state", map: "/api/map.json", check: "/api/map/check" }[kind];
	let r; try { r = await fetch(base + p); } catch (e) { throw new Error("Could not reach " + base + ". Set SPACER_URL to your Spacer server."); }
	if (!r.ok) throw new Error(base + " said " + r.status + (r.status === 404 ? " (no mission yet)." : "."));
	return r.json();
}

const HELP = `Spacer command line
  templates                         list room templates
  props                             list props you can place
  new <template> <file>             start a room file (open it in the Designer: File > Open scene)
  add <file> <prop> <x> <z> [turn] [count] [spacing]
  remove <file> <prop>              take every prop of one kind out
  show <file>                       size, props, and a quick text plan
  map <file> [--json]               run the two simulated cars and print the map they make
  ask <file> "<what you want>"      an AI edits the room. Uses SPACER_PROVIDER, SPACER_KEY, SPACER_MODEL
  models                            list the models your key can use
  live state|map|check              read the real cars' mission from SPACER_URL (default http://localhost:3000)
Your key is only read from the environment. It is never written to a file or sent anywhere but the provider.`;

async function main(argv) {
	const [cmd, ...a] = argv;
	if (!cmd || cmd === "help" || cmd === "--help") return HELP;
	if (cmd === "templates") return Object.keys(TEMPLATES).join("\n");
	if (cmd === "props") return Object.keys(LIB.prefabs).join("\n");
	if (cmd === "new") { const t = tplName(a[0]); if (!t || !a[1]) throw new Error("Usage: new <template> <file>. Templates: " + Object.keys(TEMPLATES).join(", ")); save(a[1], TEMPLATES[t](), []); return "Made " + a[1] + " from " + t + " (" + room(TEMPLATES[t]()) + ")."; }
	if (cmd === "add") { const st = load(a[0]), n = propName(a[1]); if (!n || a[2] === undefined || a[3] === undefined) throw new Error("Usage: add <file> <prop> <x> <z> [turn] [count] [spacing]"); const m = applyTool(st, "add_prop", { name: n, x: a[2], z: a[3], turn: a[4], count: a[5], spacing: a[6] }); save(a[0], st.segs, st.items); return m; }
	if (cmd === "remove") { const st = load(a[0]); const m = applyTool(st, "remove_props", { name: a[1] }); save(a[0], st.segs, st.items); return m; }
	if (cmd === "show") { const st = load(a[0]), c = {}; st.items.forEach(o => { c[o.prefab] = (c[o.prefab] || 0) + 1; }); return "Room " + room(st.segs) + "\n" + (Object.keys(c).map(k => c[k] + " x " + k).join("\n") || "No props yet."); }
	if (cmd === "map") { const st = load(a[0]), r = simulate(st.segs, st.items); return a.includes("--json") ? JSON.stringify({ coverage: r.coverage, seconds: r.seconds, rows: r.map.split("\n") }) : r.map + "\n\nMapped " + r.coverage + "% of the reachable floor in about " + r.seconds + " s (a = car 1, b = car 2, # = wall)."; }
	if (cmd === "ask") { const st = load(a[0]); if (!a[1]) throw new Error('Usage: ask <file> "<what you want>"'); const out = await ask(a.slice(1).join(" ").slice(0, 400), st); save(a[0], st.segs, st.items); return out.join("\n") || "Nothing changed."; }
	if (cmd === "models") return (await models()).join("\n");
	if (cmd === "live") { if (!["state", "map", "check"].includes(a[0])) throw new Error("Usage: live state|map|check"); return JSON.stringify(await live(a[0]), null, 2); }
	throw new Error("Unknown command " + cmd + ". Try: help");
}
if (require.main === module) main(process.argv.slice(2)).then(t => { console.log(t); }, e => { console.error("Error: " + e.message); process.exit(1); });
module.exports = { main, build, load, grid, simulate, applyTool, TEMPLATES };
