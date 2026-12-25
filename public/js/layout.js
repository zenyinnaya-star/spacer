/* Layout editing helpers for the Lab: what each kind of cell is, how a layout is written as text, and how a click changes a cell.
   Works in the browser and in Node (tests). A layout is rows of characters: # wall, . floor, b crate, s shelf, d desk, c chair, p plant. */
(function (root) {
	"use strict";
	var KINDS = { 1: { ch: "#", h: 2.5, name: "wall" }, 2: { ch: "b", h: 0.8, name: "crate" }, 3: { ch: "s", h: 1.6, name: "shelf" }, 4: { ch: "d", h: 0.76, name: "desk" }, 5: { ch: "c", h: 0.9, name: "chair" }, 6: { ch: "p", h: 1.0, name: "plant" } };
	var BY_CH = { ".": 0 };
	Object.keys(KINDS).forEach(function (k) { BY_CH[KINDS[k].ch] = +k; });
	function heightOf(v) { return KINDS[v] ? KINDS[v].h : 0; }
	function nameOf(v) { return v === 0 ? "floor" : KINDS[v] ? KINDS[v].name : "?"; }
	/* a click with this tool on a cell holding `from`: the same kind again clears it, empty floor takes it, another kind is replaced */
	function nextValue(from, tool) { return from === tool ? 0 : tool; }
	function toRows(truth, W, H) {
		var rows = [];
		for (var y = 0; y < H; y++) { var s = ""; for (var x = 0; x < W; x++) { var v = truth[y * W + x]; s += v === 0 ? "." : KINDS[v] ? KINDS[v].ch : "."; } rows.push(s); }
		return rows;
	}
	/* text -> { ok, truth, errors[] }. Plain-sentence errors; the outer edge must be wall so cars cannot leave the map. */
	function fromText(text, W, H) {
		var errors = [], rows = String(text || "").split(/\r?\n/).map(function (r) { return r.replace(/\s+$/, ""); }).filter(function (r) { return r.length; });
		if (rows.length !== H) errors.push("The layout needs " + H + " rows; this has " + rows.length + ".");
		rows.forEach(function (r, y) {
			if (r.length !== W) errors.push("Row " + (y + 1) + " needs " + W + " characters; it has " + r.length + ".");
			for (var x = 0; x < r.length; x++) if (!(r[x] in BY_CH)) { errors.push("Row " + (y + 1) + " has an unknown character '" + r[x] + "'. Use # . b s d c p."); break; }
		});
		if (errors.length) return { ok: false, errors: errors.slice(0, 6) };
		var truth = new Uint8Array(W * H);
		for (var y = 0; y < H; y++) for (var x = 0; x < W; x++) {
			var v = BY_CH[rows[y][x]];
			if ((x === 0 || y === 0 || x === W - 1 || y === H - 1) && v !== 1) errors.push("The outer edge must be wall (row " + (y + 1) + ", column " + (x + 1) + ").");
			truth[y * W + x] = v;
		}
		return errors.length ? { ok: false, errors: errors.slice(0, 6) } : { ok: true, truth: truth, errors: [] };
	}
	var api = { KINDS: KINDS, heightOf: heightOf, nameOf: nameOf, nextValue: nextValue, toRows: toRows, fromText: fromText };
	if (typeof module !== "undefined" && module.exports) module.exports = api; else root.Layout = api;
})(typeof self !== "undefined" ? self : this);
