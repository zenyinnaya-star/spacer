/* Typed commands for the Lab (idea taken from Hearth, where the editor and the AI use the same typed commands).
 *
 * A command is a plain object. Shelf commands change the map and can be undone; the others change what is shown or move the visitor.
 *   { type: "addShelf",    cx, cy }              { type: "removeShelf", cx, cy }       { type: "moveShelf", from: [cx,cy], to: [cx,cy] }
 *   { type: "showLayer",   layer: "electrical"|"data", on: true|false }                  { type: "xray", on: true|false }
 *   { type: "goTo", room }                       { type: "routeTo", room }
 *
 * apply() checks a shelf command against a grid and says why not in plain words. parse() turns a typed sentence into commands
 * by matching a short list of phrases. It is phrase matching, NOT an AI model: a sentence it does not know gets a plain "I did not understand".
 * TOOLS lists the commands with descriptions so a real AI model could be given them as tools later.
 * Works in the browser (window.Commands) and in Node (require). */
(function (root) {
	"use strict";
	var SHELF = 3;
	var INT = { type: "integer" }, CELL = { type: "array", items: INT, minItems: 2, maxItems: 2 };
	var TOOLS = [
		{ name: "addShelf", description: "Put a shelf bay on a free map cell.", params: { cx: "cell column", cy: "cell row" }, schema: { type: "object", properties: { cx: INT, cy: INT }, required: ["cx", "cy"] } },
		{ name: "removeShelf", description: "Take the shelf bay off a cell.", params: { cx: "cell column", cy: "cell row" }, schema: { type: "object", properties: { cx: INT, cy: INT }, required: ["cx", "cy"] } },
		{ name: "moveShelf", description: "Move a shelf bay to a free cell.", params: { from: "[column,row]", to: "[column,row]" }, schema: { type: "object", properties: { from: CELL, to: CELL }, required: ["from", "to"] } },
		{ name: "showLayer", description: "Show or hide the wiring (electrical) or network (data) layer.", params: { layer: "electrical or data", on: "true or false" }, schema: { type: "object", properties: { layer: { type: "string", enum: ["electrical", "data"] }, on: { type: "boolean" } }, required: ["layer", "on"] } },
		{ name: "xray", description: "Make the walls see-through, or solid again.", params: { on: "true or false" }, schema: { type: "object", properties: { on: { type: "boolean" } }, required: ["on"] } },
		{ name: "goTo", description: "Walk the visitor to a named room.", params: { room: "room name" }, schema: { type: "object", properties: { room: { type: "string" } }, required: ["room"] } },
		{ name: "routeTo", description: "Draw the route to a named room without walking.", params: { room: "room name" }, schema: { type: "object", properties: { room: { type: "string" } }, required: ["room"] } }
	];

	/** A tool call from any model, checked strictly: only the listed commands, only whole numbers, true/false, and the listed words.
	 *  Returns { command } or { error }. Nothing else a model says is ever acted on. */
	function fromToolCall(name, input) {
		input = input && typeof input === "object" ? input : {};
		var tool = TOOLS.filter(function (t) { return t.name === name; })[0];
		if (!tool) return { error: "Unknown command " + String(name).slice(0, 40) + "." };
		var cell = function (c) { return Array.isArray(c) && c.length === 2 && c.every(Number.isInteger); };
		var ok = {
			addShelf: function () { return Number.isInteger(input.cx) && Number.isInteger(input.cy); },
			removeShelf: function () { return Number.isInteger(input.cx) && Number.isInteger(input.cy); },
			moveShelf: function () { return cell(input.from) && cell(input.to); },
			showLayer: function () { return (input.layer === "electrical" || input.layer === "data") && typeof input.on === "boolean"; },
			xray: function () { return typeof input.on === "boolean"; },
			goTo: function () { return typeof input.room === "string" && input.room.length > 0 && input.room.length <= 60; },
			routeTo: function () { return typeof input.room === "string" && input.room.length > 0 && input.room.length <= 60; }
		}[name];
		if (!ok()) return { error: "The arguments for " + name + " were not valid." };
		var c = { type: name };
		Object.keys(tool.schema.properties).forEach(function (k) { c[k] = input[k]; });
		return { command: c };
	}

	function inside(g, cx, cy) { return Number.isInteger(cx) && Number.isInteger(cy) && cx > 0 && cy > 0 && cx < g.W - 1 && cy < g.H - 1; }
	function at(g, cx, cy) { return g.cells[cy * g.W + cx]; }

	/** Checks one shelf command against { W, H, cells } and, when fine, returns the cell changes: { ok, changes: [{cx,cy,from,to}] }. Otherwise { ok:false, error }. */
	function apply(g, cmd, busy) {
		var isBusy = busy || function () { return false; };
		function cell(cx, cy, mustBe, label) {
			if (!inside(g, cx, cy)) return "Cell " + cx + "," + cy + " is not on the map's floor.";
			var v = at(g, cx, cy);
			if (v === 1) return "Cell " + cx + "," + cy + " is a wall.";
			if (isBusy(cx, cy)) return "A car or a delivery stop is on cell " + cx + "," + cy + ".";
			if (mustBe === "free" && v !== 0) return "Cell " + cx + "," + cy + " is not empty.";
			if (mustBe === "shelf" && v !== SHELF) return "There is no shelf on cell " + cx + "," + cy + ".";
			return null;
		}
		var e;
		if (cmd.type === "addShelf") { e = cell(cmd.cx, cmd.cy, "free"); return e ? { ok: false, error: e } : { ok: true, changes: [{ cx: cmd.cx, cy: cmd.cy, from: 0, to: SHELF }] }; }
		if (cmd.type === "removeShelf") { e = cell(cmd.cx, cmd.cy, "shelf"); return e ? { ok: false, error: e } : { ok: true, changes: [{ cx: cmd.cx, cy: cmd.cy, from: SHELF, to: 0 }] }; }
		if (cmd.type === "moveShelf") {
			var a = cmd.from || [], b = cmd.to || [];
			e = cell(a[0], a[1], "shelf") || cell(b[0], b[1], "free");
			if (e) return { ok: false, error: e };
			return { ok: true, changes: [{ cx: a[0], cy: a[1], from: SHELF, to: 0 }, { cx: b[0], cy: b[1], from: 0, to: SHELF }] };
		}
		return { ok: false, error: "That is not a shelf command." };
	}

	// ---- plain words ----
	var NUM = "(-?\\d+(?:\\.\\d+)?)";
	function position(t, cellM) {
		var m = new RegExp(NUM + "\\s*(?:m|metres|meters)\\b[\\s,and]*" + NUM + "\\s*(?:m|metres|meters)\\b").exec(t);
		if (m) return [Math.floor(+m[1] / cellM), Math.floor(+m[2] / cellM)];
		m = new RegExp("column\\s+(\\d+)[\\s,]*(?:and\\s+)?row\\s+(\\d+)").exec(t);
		if (m) return [+m[1], +m[2]];
		m = new RegExp("row\\s+(\\d+)[\\s,]*(?:and\\s+)?column\\s+(\\d+)").exec(t);
		if (m) return [+m[2], +m[1]];
		m = /(\d+)\s*[, ]\s*(\d+)/.exec(t);
		return m ? [+m[1], +m[2]] : null;
	}
	function findRoom(t, rooms) {
		var names = (rooms || []).slice().sort(function (a, b) { return b.length - a.length; });
		for (var i = 0; i < names.length; i++) if (t.indexOf(names[i].toLowerCase()) >= 0) return names[i];
		return null;
	}

	/** ctx: { rooms: [names], cell: metres per cell }. Returns { commands: [...] } or { error, examples }. */
	function parse(text, ctx) {
		ctx = ctx || {}; var cellM = ctx.cell || 0.5, t = String(text || "").toLowerCase().replace(/\s+/g, " ").trim();
		var examples = ["add a shelf at 5,3", "move the shelf from 3,2 to 6,2", "remove the shelf at 5,3", "show the wiring", "hide the network", "x-ray on", "take me to the cold room", "plan a route to the loading bay"];
		if (!t) return { error: "Type a command first.", examples: examples };
		var m, p;
		if ((m = /\bmove\b.*\bshelf\b.*?(?:from|at)\s+(.+?)\s+to\s+(.+)$/.exec(t))) {
			var f = position(m[1], cellM), to = position(m[2], cellM);
			if (!f || !to) return { error: "I could not read both positions. Try: move the shelf from 3,2 to 6,2.", examples: examples };
			return { commands: [{ type: "moveShelf", from: f, to: to }] };
		}
		if (/\b(add|put|place|build)\b.*\bshelf\b/.test(t)) {
			p = position(t, cellM);
			if (!p) return { error: "Where? Try: add a shelf at 5,3 (column, row) or at 2.5 m, 1.5 m.", examples: examples };
			return { commands: [{ type: "addShelf", cx: p[0], cy: p[1] }] };
		}
		if (/\b(remove|delete|take away|clear|get rid of)\b.*\bshelf\b/.test(t)) {
			p = position(t, cellM);
			if (!p) return { error: "Where? Try: remove the shelf at 5,3.", examples: examples };
			return { commands: [{ type: "removeShelf", cx: p[0], cy: p[1] }] };
		}
		if (/x-?ray|see.?through|see through/.test(t)) return { commands: [{ type: "xray", on: !/\b(off|hide|solid|stop|no)\b/.test(t) }] };
		if ((m = /\b(show|hide|turn on|turn off|display)\b.*\b(wiring|wires?|electric\w*|power|cables?|network|data|wi-?fi)\b/.exec(t))) {
			var on = /^(show|turn on|display)/.test(m[1]), data = /network|data|wi-?fi/.test(m[2]);
			return { commands: [{ type: "showLayer", layer: data ? "data" : "electrical", on: on }] };
		}
		if (/\b(route|path|plan)\b/.test(t) && (p = findRoom(t, ctx.rooms))) return { commands: [{ type: "routeTo", room: p }] };
		if (/\b(go to|take me to|walk me to|walk to|show me|bring me to|navigate to)\b/.test(t) && (p = findRoom(t, ctx.rooms))) return { commands: [{ type: "goTo", room: p }] };
		return { error: "I did not understand that. I only know a short list of phrases; I am not an AI model.", examples: examples };
	}

	var api = { TOOLS: TOOLS, apply: apply, parse: parse, fromToolCall: fromToolCall };
	root.Commands = api;
	if (typeof module !== "undefined" && module.exports) module.exports = api;
})(typeof window !== "undefined" ? window : globalThis);
