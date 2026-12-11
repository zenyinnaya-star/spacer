/* Turn a walked path plus tapped marks (wall, obstacle, door) into a flat grid, then heights.
   This is an estimate from taps and a compass, not a measurement. Works in the browser and in Node. */
(function (root) {
	"use strict";
	var WALL_H = 2.5, OBST_H = 0.8; // assumed heights in metres
	var FLOOR = 1, WALL = 2, OBST = 3;

	function buildSpace(path, marks, opt) {
		opt = opt || {};
		var cell = opt.cell || 0.25, pad = 1.5;
		path = path || [];
		marks = marks || [];
		var xs = [], ys = [];
		path.forEach(function (p) { xs.push(p[0]); ys.push(p[1]); });
		marks.forEach(function (m) { xs.push(m.at[0], m.x); ys.push(m.at[1], m.y); });
		if (!xs.length) return { cell: cell, x0: 0, y0: 0, w: 0, h: 0, cells: new Uint8Array(0), counts: { floor: 0, wall: 0, obstacle: 0, door: 0 }, WALL_H: WALL_H, OBST_H: OBST_H };
		var x0 = Math.min.apply(null, xs) - pad, y0 = Math.min.apply(null, ys) - pad;
		var x1 = Math.max.apply(null, xs) + pad, y1 = Math.max.apply(null, ys) + pad;
		var w = Math.min(800, Math.ceil((x1 - x0) / cell)), h = Math.min(800, Math.ceil((y1 - y0) / cell));
		var cells = new Uint8Array(w * h);
		function ix(x) { return Math.floor((x - x0) / cell); }
		function iy(y) { return Math.floor((y - y0) / cell); }
		function disc(cx, cy, r, v, only) {
			var a = ix(cx - r), b = ix(cx + r), c = iy(cy - r), d = iy(cy + r);
			for (var j = c; j <= d; j++) for (var i = a; i <= b; i++) {
				if (i < 0 || j < 0 || i >= w || j >= h) continue;
				var px = x0 + (i + 0.5) * cell, py = y0 + (j + 0.5) * cell;
				if ((px - cx) * (px - cx) + (py - cy) * (py - cy) <= r * r && (!only || cells[j * w + i] === only)) cells[j * w + i] = v;
			}
		}
		function line(ax, ay, bx, by, r, v) {
			var len = Math.hypot(bx - ax, by - ay), n = Math.max(1, Math.ceil(len / (cell / 2)));
			for (var k = 0; k <= n; k++) disc(ax + (bx - ax) * k / n, ay + (by - ay) * k / n, r, v);
		}
		// floor: a 0.5 m wide band along the walked path
		for (var i = 0; i + 1 < path.length; i++) line(path[i][0], path[i][1], path[i + 1][0], path[i + 1][1], 0.5, FLOOR);
		if (path.length === 1) disc(path[0][0], path[0][1], 0.5, FLOOR);

		// walls: link wall taps in the order they were made
		var walls = marks.filter(function (m) { return m.type === "wall"; });
		var R = cell * 0.6;
		function dir(m) { return [-Math.sin(m.theta), Math.cos(m.theta)]; } // along the wall, perpendicular to facing
		function corner(a, b) {
			var da = dir(a), db = dir(b), det = da[0] * db[1] - da[1] * db[0];
			if (Math.abs(det) < 0.5) return null; // nearly parallel: not a corner
			var dx = b.at[0] - a.at[0], dy = b.at[1] - a.at[1];
			var t = (dx * db[1] - dy * db[0]) / det;
			var c = [a.at[0] + t * da[0], a.at[1] + t * da[1]];
			if (Math.hypot(c[0] - a.at[0], c[1] - a.at[1]) > 4 || Math.hypot(c[0] - b.at[0], c[1] - b.at[1]) > 4) return null;
			return c;
		}
		function link(a, b) {
			if (Math.hypot(b.at[0] - a.at[0], b.at[1] - a.at[1]) > 8) return false;
			var c = corner(a, b);
			if (c) { line(a.at[0], a.at[1], c[0], c[1], R, WALL); line(c[0], c[1], b.at[0], b.at[1], R, WALL); }
			else line(a.at[0], a.at[1], b.at[0], b.at[1], R, WALL);
			return true;
		}
		var linked = walls.map(function () { return false; });
		for (var k = 0; k + 1 < walls.length; k++) if (link(walls[k], walls[k + 1])) linked[k] = linked[k + 1] = true;
		if (walls.length >= 3 && corner(walls[walls.length - 1], walls[0]) && link(walls[walls.length - 1], walls[0])) linked[0] = linked[walls.length - 1] = true;
		walls.forEach(function (m, n) { // a lone tap becomes a short wall piece
			if (linked[n]) return;
			var d = dir(m);
			line(m.at[0] - d[0] * 0.6, m.at[1] - d[1] * 0.6, m.at[0] + d[0] * 0.6, m.at[1] + d[1] * 0.6, R, WALL);
		});
		// obstacles, then doors cut gaps in walls
		marks.forEach(function (m) { if (m.type === "obstacle") disc(m.at[0], m.at[1], 0.25, OBST); });
		var doors = marks.filter(function (m) { return m.type === "door"; });
		doors.forEach(function (m) { disc(m.at[0], m.at[1], 0.5, FLOOR, WALL); });

		var counts = { floor: 0, wall: 0, obstacle: 0, door: doors.length };
		for (var q = 0; q < cells.length; q++) { if (cells[q] === FLOOR) counts.floor++; else if (cells[q] === WALL) counts.wall++; else if (cells[q] === OBST) counts.obstacle++; }
		return { cell: cell, x0: x0, y0: y0, w: w, h: h, cells: cells, counts: counts, doors: doors.map(function (m) { return m.at; }), WALL_H: WALL_H, OBST_H: OBST_H };
	}
	var api = { buildSpace: buildSpace, FLOOR: FLOOR, WALL: WALL, OBST: OBST, WALL_H: WALL_H, OBST_H: OBST_H };
	root.Space = api;
	if (typeof module !== "undefined" && module.exports) module.exports = api;
})(typeof window !== "undefined" ? window : globalThis);
