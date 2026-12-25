/* Map checks: is this map safe to drive? Works in the browser (the Lab) and in Node (the server).
   Takes { W, H, cell, known } where known[i] is 0 unknown, 1 free, 2 wall, row 0 = top, cell in metres.
   Reports free space cut off from the main area, cells too close to a wall for a car, and open edges to unknown space.
   Positions come back in metres, +X right, +Y up. */
(function (root) {
	"use strict";
	var DIRS = [[1, 0], [-1, 0], [0, 1], [0, -1]];
	function worldOf(m, i) { return { x: ((i % m.W) + 0.5) * m.cell, y: (m.H - 1 - ((i / m.W) | 0) + 0.5) * m.cell }; }
	function freeRegions(m) {
		var W = m.W, H = m.H, K = m.known, seen = new Uint8Array(W * H), out = [];
		for (var s = 0; s < W * H; s++) {
			if (K[s] !== 1 || seen[s]) continue;
			var cells = [s]; seen[s] = 1;
			for (var h = 0; h < cells.length; h++) {
				var c = cells[h], x = c % W, y = (c / W) | 0;
				for (var d = 0; d < 4; d++) {
					var nx = x + DIRS[d][0], ny = y + DIRS[d][1];
					if (nx < 0 || ny < 0 || nx >= W || ny >= H) continue;
					var n = ny * W + nx;
					if (K[n] === 1 && !seen[n]) { seen[n] = 1; cells.push(n); }
				}
			}
			out.push({ cells: cells, size: cells.length });
		}
		return out.sort(function (a, b) { return b.size - a.size; });
	}
	function nearWall(m, i, clear) {
		var W = m.W, H = m.H, K = m.known, x = i % W, y = (i / W) | 0;
		for (var dy = -clear; dy <= clear; dy++) for (var dx = -clear; dx <= clear; dx++) {
			var nx = x + dx, ny = y + dy;
			if (nx >= 0 && ny >= 0 && nx < W && ny < H && K[ny * W + nx] === 2) return true;
		}
		return false;
	}
	function openEdges(m) {
		var W = m.W, H = m.H, K = m.known, n = 0;
		for (var i = 0; i < W * H; i++) {
			if (K[i] !== 1) continue;
			var x = i % W, y = (i / W) | 0;
			if ((x > 0 && K[i - 1] === 0) || (x < W - 1 && K[i + 1] === 0) || (y > 0 && K[i - W] === 0) || (y < H - 1 && K[i + W] === 0)) n++;
		}
		return n;
	}
	function checkMap(m, opt) {
		opt = opt || {};
		var clear = opt.clear == null ? 1 : opt.clear, minPocket = opt.minPocketCells || 4;
		var regions = freeRegions(m), total = 0, a = m.cell * m.cell, warnings = [];
		regions.forEach(function (r) { total += r.size; });
		if (!total) return { ok: false, free_cells: 0, regions: 0, reachable_pct: 0, pockets: [], tight: { cells: 0, at: [] }, openings: 0, warnings: ["The map has no free space yet."] };
		var main = regions[0];
		var pockets = regions.slice(1).filter(function (r) { return r.size >= minPocket; }).map(function (r) { return { cells: r.size, area_m2: +(r.size * a).toFixed(3), at: worldOf(m, r.cells[0]) }; });
		var tightCells = main.cells.filter(function (i) { return nearWall(m, i, clear); });
		var step = Math.max(1, Math.floor(tightCells.length / 5));
		var tight = { cells: tightCells.length, at: tightCells.filter(function (_, k) { return k % step === 0; }).slice(0, 5).map(function (i) { return worldOf(m, i); }) };
		var openings = openEdges(m), reach = +((100 * main.size) / total).toFixed(1);
		if (pockets.length) warnings.push(pockets.length + " area(s) cannot be reached from the main space.");
		if (tight.cells && tight.cells / main.size > 0.5) warnings.push("More than half of the free space is too close to a wall for a car; routes may fail.");
		if (openings) warnings.push(openings + " cells still touch unknown space, so the map is not closed.");
		return { ok: warnings.length === 0, free_cells: total, regions: regions.length, reachable_pct: reach, pockets: pockets, tight: tight, openings: openings, warnings: warnings };
	}
	var api = { checkMap: checkMap, freeRegions: freeRegions };
	root.MapCheck = api;
	if (typeof module !== "undefined" && module.exports) module.exports = api;
})(typeof window !== "undefined" ? window : globalThis);
