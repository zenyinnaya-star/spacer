/* Counts and cost: count what is on a map and in its wiring, then price it from a catalogue file (idea taken from Hearth's build sheet).
 * grid: { W, H, cell, cells } with 0 free, 1 wall, 2 crate, 3 shelf, 4 desk, 5 chair, 6 plant.
 * Prices come only from the catalogue file; nothing here makes up a price.
 * Works in the browser (window.Counts) and in Node (require). */
(function (root) {
	"use strict";
	var TYPES = { 2: "crate", 3: "shelf_bay", 4: "desk", 5: "chair", 6: "plant" };

	function blocked(g, x, y) { return x < 0 || y < 0 || x >= g.W || y >= g.H || g.cells[y * g.W + x] !== 0; }

	/** One-cell gaps in a wall line: a free cell with wall on both sides along one axis and open the other way. axis is the way the wall runs (x or z). */
	function doorways(g) {
		var out = [], wall = function (x, y) { return x < 0 || y < 0 || x >= g.W || y >= g.H || g.cells[y * g.W + x] === 1; };
		for (var y = 1; y < g.H - 1; y++) for (var x = 1; x < g.W - 1; x++) {
			if (g.cells[y * g.W + x] !== 0) continue;
			if (wall(x - 1, y) && wall(x + 1, y) && !wall(x, y - 1) && !wall(x, y + 1)) out.push({ cx: x, cy: y, axis: "x" });   // axis = the way the wall runs: walls left and right means it runs along x
			else if (wall(x, y - 1) && wall(x, y + 1) && !wall(x - 1, y) && !wall(x + 1, y)) out.push({ cx: x, cy: y, axis: "z" });
		}
		return out;
	}

	/** What is on the map. Lengths in metres, area in square metres. */
	function count(g) {
		var c = { shelf_bay: 0, crate: 0, desk: 0, chair: 0, plant: 0, floor_m2: 0, wall_m: 0, aisle_m: 0, door: 0 }, cs = g.cell;
		for (var y = 0; y < g.H; y++) for (var x = 0; x < g.W; x++) {
			var v = g.cells[y * g.W + x];
			if (v !== 1) c.floor_m2 += cs * cs;
			if (TYPES[v]) c[TYPES[v]]++;
			if (v === 1) {
				[[1, 0], [-1, 0], [0, 1], [0, -1]].forEach(function (d) {
					var nx = x + d[0], ny = y + d[1];
					if (nx >= 0 && ny >= 0 && nx < g.W && ny < g.H && g.cells[ny * g.W + nx] !== 1) c.wall_m += cs;
				});
			}
			if (v === 0 && ((blocked(g, x - 1, y) && blocked(g, x + 1, y) && !blocked(g, x, y - 1) && !blocked(g, x, y + 1)) ||
				(blocked(g, x, y - 1) && blocked(g, x, y + 1) && !blocked(g, x - 1, y) && !blocked(g, x + 1, y)))) c.aisle_m += cs;
		}
		c.door = doorways(g).length;
		c.floor_m2 = +c.floor_m2.toFixed(3); c.wall_m = +c.wall_m.toFixed(3); c.aisle_m = +c.aisle_m.toFixed(3);
		return c;
	}

	/** Priced lines. `services` is the tally from Services.tally (or null). Items missing from the catalogue are listed as unpriced, never guessed. */
	function priced(c, services, cat, contingencyPct) {
		var q = {
			shelf_bay: c.shelf_bay, crate: c.crate, desk: c.desk, chair: c.chair, plant: c.plant,
			aisle_marking: c.aisle_m, wall_finish: c.wall_m, door: c.door
		};
		if (services) {
			Object.keys(services.kinds).forEach(function (k) { q[k] = services.kinds[k]; });
			q.cable_electrical = services.metres.electrical; q.cable_data = services.metres.data;
		}
		var lines = [], unpriced = [], sub = 0;
		Object.keys(q).forEach(function (id) {
			var qty = +q[id].toFixed(2); if (!(qty > 0)) return;
			var item = cat.items[id];
			if (!item) { unpriced.push(id); return; }
			var total = Math.round(qty * item.price * 100) / 100;
			sub += total;
			lines.push({ id: id, section: item.section, name: item.name, qty: qty, unit: item.unit, unit_price: item.price, total: total });
		});
		var pct = contingencyPct == null ? cat.contingency_pct : contingencyPct, cont = Math.round(sub * pct) / 100;
		return { currency: cat.currency, lines: lines, unpriced: unpriced, subtotal: Math.round(sub * 100) / 100, contingency_pct: pct, contingency: cont, total: Math.round((sub + cont) * 100) / 100 };
	}

	/** Plain text for the Lab. */
	function text(p) {
		var out = [], sec = "";
		p.lines.forEach(function (l) {
			if (l.section !== sec) { sec = l.section; out.push(sec); }
			out.push("  " + l.name + ": " + l.qty + " " + l.unit + " x " + l.unit_price + " = " + l.total.toFixed(2));
		});
		out.push("Subtotal " + p.subtotal.toFixed(2) + " " + p.currency);
		out.push("Contingency " + p.contingency_pct + "% " + p.contingency.toFixed(2));
		out.push("Total " + p.total.toFixed(2) + " " + p.currency);
		if (p.unpriced.length) out.push("No price in the catalogue for: " + p.unpriced.join(", "));
		return out.join("\n");
	}
	function csv(p) {
		return "section,item,quantity,unit,unit_price,total\n" + p.lines.map(function (l) { return [l.section, '"' + l.name + '"', l.qty, l.unit, l.unit_price, l.total].join(","); }).join("\n");
	}

	var api = { count: count, doorways: doorways, priced: priced, text: text, csv: csv };
	root.Counts = api;
	if (typeof module !== "undefined" && module.exports) module.exports = api;
})(typeof window !== "undefined" ? window : globalThis);
