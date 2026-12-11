/* Minimal ASCII DXF reader and writer for floor plans. Works in the browser and in Node.
   Reads LINE, LWPOLYLINE and POLYLINE (straight segments only). Arcs, circles, splines, text and
   block inserts are skipped and counted, which also leaves out door swings. Units come from $INSUNITS. */
(function (root) {
	"use strict";
	var UNITS = { 1: ["in", 0.0254], 2: ["ft", 0.3048], 4: ["mm", 0.001], 5: ["cm", 0.01], 6: ["m", 1], 7: ["km", 1000] };

	function parseDxf(text) {
		if (typeof text !== "string" || !text.length) throw new Error("The file is empty.");
		if (/^AutoCAD Binary DXF/.test(text)) throw new Error("This is a binary DXF. Save it again as ASCII DXF (also called text DXF).");
		var lines = text.split(/\r?\n/), pairs = [], bad = 0, i;
		for (i = 0; i + 1 < lines.length; i += 2) {
			var c = parseInt(lines[i].trim(), 10);
			if (!isFinite(c) || String(c) !== lines[i].trim().replace(/^\+/, "")) { bad++; if (bad > 5 && pairs.length < 5) break; continue; }
			pairs.push([c, lines[i + 1].trim()]);
		}
		if (pairs.length < 4 || bad > pairs.length * 0.2) throw new Error("This does not look like a DXF text file.");
		var insunits = 0, section = "", ents = [], cur = null;
		for (i = 0; i < pairs.length; i++) {
			var code = pairs[i][0], val = pairs[i][1];
			if (code === 9 && val === "$INSUNITS" && pairs[i + 1] && pairs[i + 1][0] === 70) insunits = parseInt(pairs[i + 1][1], 10) || 0;
			if (code === 0 && val === "SECTION" && pairs[i + 1] && pairs[i + 1][0] === 2) { section = pairs[i + 1][1]; continue; }
			if (code === 0 && val === "ENDSEC") { section = ""; cur = null; continue; }
			if (section !== "ENTITIES") continue;
			if (code === 0) { cur = { type: val, items: [] }; ents.push(cur); } else if (cur) cur.items.push([code, val]);
		}
		if (!ents.length) throw new Error("No drawing entities found. The file may use only blocks or an unsupported format.");
		var raw = [], layers = {}, skipped = 0, poly = null;
		function layerOf(e) { for (var k = 0; k < e.items.length; k++) if (e.items[k][0] === 8) return e.items[k][1]; return "0"; }
		function add(layer, x1, y1, x2, y2) {
			if (![x1, y1, x2, y2].every(isFinite)) return;
			if (x1 === x2 && y1 === y2) return;
			layers[layer] = (layers[layer] || 0) + 1;
			raw.push({ l: layer, s: [x1, y1, x2, y2] });
		}
		function chain(layer, pts, closed) {
			for (var k = 0; k + 1 < pts.length; k++) add(layer, pts[k][0], pts[k][1], pts[k + 1][0], pts[k + 1][1]);
			if (closed && pts.length > 2) add(layer, pts[pts.length - 1][0], pts[pts.length - 1][1], pts[0][0], pts[0][1]);
		}
		ents.forEach(function (e) {
			var l = layerOf(e), v = {}, k;
			if (e.type === "LINE") {
				e.items.forEach(function (it) { if (!(it[0] in v)) v[it[0]] = parseFloat(it[1]); });
				add(l, v[10], v[20], v[11], v[21]);
			} else if (e.type === "LWPOLYLINE") {
				var pts = [], flags = 0, x = null;
				e.items.forEach(function (it) {
					if (it[0] === 70) flags = parseInt(it[1], 10) || 0;
					else if (it[0] === 10) x = parseFloat(it[1]);
					else if (it[0] === 20 && x !== null) { pts.push([x, parseFloat(it[1])]); x = null; }
				});
				chain(l, pts, flags & 1);
			} else if (e.type === "POLYLINE") {
				var fl = 0;
				e.items.forEach(function (it) { if (it[0] === 70) fl = parseInt(it[1], 10) || 0; });
				poly = { l: l, pts: [], closed: fl & 1 };
			} else if (e.type === "VERTEX" && poly) {
				var vx = null, vy = null;
				e.items.forEach(function (it) { if (it[0] === 10) vx = parseFloat(it[1]); else if (it[0] === 20) vy = parseFloat(it[1]); });
				if (isFinite(vx) && isFinite(vy)) poly.pts.push([vx, vy]);
			} else if (e.type === "SEQEND") {
				if (poly) { chain(poly.l, poly.pts, poly.closed); poly = null; }
			} else if (["ARC", "CIRCLE", "ELLIPSE", "SPLINE", "INSERT", "TEXT", "MTEXT", "HATCH", "DIMENSION", "POINT", "SOLID"].indexOf(e.type) >= 0) skipped++;
		});
		if (!raw.length) throw new Error("No straight lines or polylines found in this file.");
		// if some layers look like walls, use only those
		var wallLayers = Object.keys(layers).filter(function (n) { return /wall|wand|mur|a-wall/i.test(n); });
		var use = wallLayers.length ? raw.filter(function (r) { return wallLayers.indexOf(r.l) >= 0; }) : raw;
		var unitName, factor, assumed = false;
		if (UNITS[insunits]) { unitName = UNITS[insunits][0]; factor = UNITS[insunits][1]; }
		else {
			var lx0 = Infinity, lx1 = -Infinity, ly0 = Infinity, ly1 = -Infinity;
			use.forEach(function (r) { lx0 = Math.min(lx0, r.s[0], r.s[2]); lx1 = Math.max(lx1, r.s[0], r.s[2]); ly0 = Math.min(ly0, r.s[1], r.s[3]); ly1 = Math.max(ly1, r.s[1], r.s[3]); });
			var span = Math.max(lx1 - lx0, ly1 - ly0);
			assumed = true;
			// no units in the file: pick the unit that makes the longest side a plausible building, 3 to 60 m
			var guess = [["m", 1], ["cm", 0.01], ["mm", 0.001]].filter(function (u) { var m = span * u[1]; return m >= 3 && m <= 60; })[0];
			if (!guess) guess = span > 200 ? ["mm", 0.001] : ["m", 1];
			unitName = guess[0]; factor = guess[1];
		}
		var segs = use.map(function (r) { return [r.s[0] * factor, r.s[1] * factor, r.s[2] * factor, r.s[3] * factor]; });
		var x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
		segs.forEach(function (s) { x0 = Math.min(x0, s[0], s[2]); x1 = Math.max(x1, s[0], s[2]); y0 = Math.min(y0, s[1], s[3]); y1 = Math.max(y1, s[1], s[3]); });
		return { segments: segs, units: unitName, unitsAssumed: assumed, skipped: skipped, wallLayers: wallLayers, layerCount: Object.keys(layers).length,
			bounds: { x0: x0, y0: y0, x1: x1, y1: y1, w: x1 - x0, h: y1 - y0 } };
	}

	/* wall cells (rows of '#' and '.') to DXF text, metres, y up. Runs of 2+ cells become one line through their centres. */
	function gridToSegments(rows, cell) {
		var H = rows.length, W = rows[0].length, covered = [], segs = [], x, y, s;
		for (y = 0; y < H; y++) covered.push(new Array(W).fill(false));
		function Y(row) { return (H - (row + 0.5)) * cell; }
		for (y = 0; y < H; y++) for (x = 0; x < W; x++) {
			if (rows[y][x] !== "#") continue;
			s = x; while (x < W && rows[y][x] === "#") x++;
			if (x - s >= 2) { segs.push([s * cell, Y(y), x * cell, Y(y)]); for (var k = s; k < x; k++) covered[y][k] = true; }
			x--;
		}
		for (x = 0; x < W; x++) for (y = 0; y < H; y++) {
			if (rows[y][x] !== "#") continue;
			s = y; while (y < H && rows[y][x] === "#") y++;
			if (y - s >= 2) { segs.push([(x + 0.5) * cell, (H - s) * cell, (x + 0.5) * cell, (H - y) * cell]); for (var j = s; j < y; j++) covered[j][x] = true; }
			y--;
		}
		for (y = 0; y < H; y++) for (x = 0; x < W; x++) if (rows[y][x] === "#" && !covered[y][x]) segs.push([x * cell, Y(y), (x + 1) * cell, Y(y)]);
		return segs;
	}
	function toDxf(segs, layer) {
		layer = layer || "A-WALL";
		var o = ["0", "SECTION", "2", "HEADER", "9", "$ACADVER", "1", "AC1009", "9", "$INSUNITS", "70", "6", "0", "ENDSEC", "0", "SECTION", "2", "ENTITIES"];
		segs.forEach(function (s) {
			o.push("0", "LINE", "8", layer, "10", s[0].toFixed(4), "20", s[1].toFixed(4), "30", "0", "11", s[2].toFixed(4), "21", s[3].toFixed(4), "31", "0");
		});
		o.push("0", "ENDSEC", "0", "EOF");
		return o.join("\n") + "\n";
	}
	var api = { parseDxf: parseDxf, toDxf: toDxf, gridToSegments: gridToSegments };
	root.Dxf = api;
	if (typeof module !== "undefined" && module.exports) module.exports = api;
})(typeof window !== "undefined" ? window : globalThis);
