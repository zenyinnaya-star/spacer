/* Dressing: turns bare wall lines into a fuller, warehouse-style 3D scene, automatically.
   Input: wall lines in metres (from a DXF, or from a picture that has been traced into walls). Output: a scene document for SceneJson.
   What it adds, and how honest each part is:
     - floor that follows the inside of the walls (found by flood fill; if the outline has a gap it falls back to a plain slab)
     - baseboard trim along every wall
     - door frames where two collinear wall ends face each other 0.7 to 2.2 m apart (a gap in a wall)
     - ceiling light fixtures on a grid over the floor
     - OPTIONAL example shelves and crates along walls and in open floor. These are INVENTED for looks, not read from the drawing.
   Works in the browser (window.Dress) and in Node. Needs SceneJson loaded first. */
(function (root) {
	"use strict";
	var SJ = root.SceneJson || (typeof require !== "undefined" ? require("./scenejson.js") : null);
	function hash(a, b) { return (((a * 73856093) ^ (b * 19349663)) >>> 0) % 100; }

	function dressedScene(segs, opts) {
		opts = opts || {};
		var base = SJ.sceneFromSegments(segs, opts);
		if (!base.doc) return base;
		var t = opts.thickness > 0 ? opts.thickness : 0.12, h = opts.height > 0 ? opts.height : 2.4;
		var W3 = base.size[0], D3 = base.size[1], S3 = base.segs3;
		var cell = Math.max(0.5, Math.max(W3, D3) / 300), cols = Math.ceil(W3 / cell), rows = Math.ceil(D3 / cell);
		var wall = new Uint8Array(cols * rows), inside = new Uint8Array(cols * rows), occ = new Uint8Array(cols * rows);
		function at(c, r) { return r * cols + c; }
		function ok(c, r) { return c >= 0 && r >= 0 && c < cols && r < rows; }
		// 1. which cells hold wall
		S3.forEach(function (q) {
			var dx = q[2] - q[0], dz = q[3] - q[1], L = Math.hypot(dx, dz), n = Math.max(1, Math.ceil(L / (cell / 4))), px = -dz / L, pz = dx / L;
			for (var i = 0; i <= n; i++) {
				var x = q[0] + dx * i / n, z = q[1] + dz * i / n;
				var w = t < cell * 0.9 ? t / 2 : 0; /* thin walls: both faces; walls as thick as a cell: centre line only */ [-w, 0, w].forEach(function (o) { var c = Math.floor((x + px * o) / cell), r = Math.floor((z + pz * o) / cell); if (ok(c, r)) wall[at(c, r)] = 1; });
			}
		});
		// 2. inside = not wall and not reachable from the edge of the grid
		var out = new Uint8Array(cols * rows), stack = [], i2;
		function push(c, r) { if (ok(c, r) && !wall[at(c, r)] && !out[at(c, r)]) { out[at(c, r)] = 1; stack.push(c, r); } }
		for (var c0 = 0; c0 < cols; c0++) { push(c0, 0); push(c0, rows - 1); }
		for (var r0 = 0; r0 < rows; r0++) { push(0, r0); push(cols - 1, r0); }
		while (stack.length) { var rr = stack.pop(), cc = stack.pop(); push(cc + 1, rr); push(cc - 1, rr); push(cc, rr + 1); push(cc, rr - 1); }
		var nIn = 0;
		for (i2 = 0; i2 < cols * rows; i2++) if (!wall[i2] && !out[i2]) { inside[i2] = 1; nIn++; }
		var closed = nIn >= 4;
		if (!closed) { nIn = 0; for (i2 = 0; i2 < cols * rows; i2++) if (!wall[i2]) { inside[i2] = 1; nIn++; } } // outline has a gap: fall back to a slab over everything
		// 3. floor from row runs: the inside cells, plus the wall cells that touch them so the floor reaches the wall
		var floorCell = new Uint8Array(cols * rows), edgeCells = 0;
		for (var fr = 0; fr < rows; fr++) for (var fc = 0; fc < cols; fc++) {
			var fi = at(fc, fr);
			if (inside[fi]) floorCell[fi] = 1;
			else if (closed && wall[fi] && [[1, 0], [-1, 0], [0, 1], [0, -1]].some(function (d) { return ok(fc + d[0], fr + d[1]) && inside[at(fc + d[0], fr + d[1])]; })) { floorCell[fi] = 1; edgeCells++; }
		}
		var floorParts = [];
		for (var r = 0; r < rows; r++) for (var c = 0; c < cols; c++) {
			if (!floorCell[at(c, r)]) continue;
			var s = c; while (c < cols && floorCell[at(c, r)]) c++;
			floorParts.push({ shape: "box", size: [(c - s) * cell, 0.02, cell], at: [((s + c) / 2) * cell, -0.01, (r + 0.5) * cell], material: "floor" });
			c--;
		}
		// 4. trim and door frames
		var detail = [], doors = [];
		S3.forEach(function (q) {
			var dx = q[2] - q[0], dz = q[3] - q[1], L = Math.hypot(dx, dz);
			detail.push({ shape: "box", size: [L + t, 0.14, t + 0.05], at: [(q[0] + q[2]) / 2, 0.07, (q[1] + q[3]) / 2], turn: -Math.atan2(dz, dx), material: "trim" });
		});
		var ends = [];
		S3.forEach(function (q, k) {
			var dx = q[2] - q[0], dz = q[3] - q[1], L = Math.hypot(dx, dz), ux = dx / L, uz = dz / L;
			ends.push({ k: k, x: q[2], z: q[3], ox: ux, oz: uz }); // end point, outward direction along the wall
			ends.push({ k: k, x: q[0], z: q[1], ox: -ux, oz: -uz });
		});
		var used = {};
		for (var a = 0; a < ends.length; a++) for (var b = a + 1; b < ends.length; b++) {
			var e1 = ends[a], e2 = ends[b];
			if (e1.k === e2.k || used[a] || used[b]) continue;
			var vx = e2.x - e1.x, vz = e2.z - e1.z, d = Math.hypot(vx, vz);
			if (d < 0.7 || d > 2.2) continue;
			var ux = vx / d, uz = vz / d;
			if (Math.abs(e1.ox * uz - e1.oz * ux) > 0.15 || Math.abs(e2.ox * uz - e2.oz * ux) > 0.15) continue; // both walls run along the gap
			if (e1.ox * ux + e1.oz * uz < 0.9 || e2.ox * ux + e2.oz * uz > -0.9) continue;                         // and point at each other
			used[a] = used[b] = true;
			var turn = -Math.atan2(vz, vx), mx = (e1.x + e2.x) / 2, mz = (e1.z + e2.z) / 2;
			detail.push({ shape: "box", size: [d, 0.3, t + 0.04], at: [mx, h - 0.15, mz], turn: turn, material: "door" });
			[e1, e2].forEach(function (e) { detail.push({ shape: "box", size: [0.1, h - 0.3, t + 0.06], at: [e.x, (h - 0.3) / 2, e.z], material: "door", turn: turn }); });
			doors.push([mx, mz]);
		}
		// 5. lights
		var lights = [];
		for (var lr = 3; lr < rows; lr += 6) for (var lc = 3; lc < cols; lc += 6) if (inside[at(lc, lr)] && lights.length < 300) lights.push({ shape: "box", size: [0.9, 0.05, 0.14], at: [(lc + 0.5) * cell, h - 0.06, (lr + 0.5) * cell], material: "light" });
		// 6. example furniture (invented), only on a 0.5 m grid where the props fit a cell
		var shelves = 0, crates = 0, place = [];
		function nearDoor(c, r) { var x = (c + 0.5) * cell, z = (r + 0.5) * cell; return doors.some(function (d) { return Math.hypot(d[0] - x, d[1] - z) < 1.3; }); }
		function free(c, r) { return ok(c, r) && inside[at(c, r)] && !occ[at(c, r)]; }
		if (opts.props && opts.propsDoc && cell === 0.5) {
			var MAXP = 400, N4 = [[1, 0, 0], [-1, 0, 2], [0, 1, 1], [0, -1, 3]];
			for (var pr = 0; pr < rows && place.length < MAXP; pr++) for (var pc = 0; pc < cols && place.length < MAXP; pc++) {
				if (!free(pc, pr) || nearDoor(pc, pr) || (pc + pr) % 3 === 2 || hash(pc, pr) >= 75) continue;
				for (var k = 0; k < 4; k++) {
					var nx = pc + N4[k][0], nz = pr + N4[k][1];
					if (!ok(nx, nz) || !wall[at(nx, nz)]) continue;
					var ix = -N4[k][0], iz = -N4[k][1];                     // inward, away from the wall: keep two cells of aisle free
					if (!free(pc + ix, pr + iz) || !free(pc + 2 * ix, pr + 2 * iz)) continue;
					occ[at(pc, pr)] = 1; shelves++;
					place.push({ prefab: "shelf", at: [(pc + 0.5) * cell, 0, (pr + 0.5) * cell], turn: N4[k][2] * Math.PI / 2 });
					break;
				}
			}
			for (var qr = 1; qr < rows - 1 && place.length < MAXP; qr++) for (var qc = 1; qc < cols - 1 && place.length < MAXP; qc++) {
				if (!free(qc, qr) || nearDoor(qc, qr) || hash(qc + 7, qr + 3) >= 4) continue;
				var clear = true;
				for (var ar = -1; ar <= 1; ar++) for (var ac = -1; ac <= 1; ac++) if (!free(qc + ac, qr + ar) && !(ac === 0 && ar === 0)) clear = false;
				if (!clear) continue;
				occ[at(qc, qr)] = 1; crates++;
				place.push({ prefab: "crate", at: [(qc + 0.5) * cell, 0, (qr + 0.5) * cell], turn: (hash(qc, qr) % 4) * Math.PI / 2 });
			}
		}
		// 7. assemble
		var doc = base.doc, pd = opts.propsDoc;
		if (pd && opts.props) { Object.keys(pd.materials).forEach(function (m) { doc.materials[m] = pd.materials[m]; }); Object.keys(pd.prefabs).forEach(function (n) { if (!doc.prefabs[n]) doc.prefabs[n] = pd.prefabs[n]; }); }
		Object.assign(doc.materials, { floor: "#aeb3bd", wall: "#8f98a8", trim: "#566179", light: "#f4f4ec", door: "#2f7f8f" });
		doc.prefabs.floor = { parts: floorParts.length ? floorParts : doc.prefabs.floor.parts };
		doc.prefabs.detail = { parts: detail };
		if (lights.length) doc.prefabs.lights = { parts: lights };
		doc.place = [{ prefab: "floor", at: [0, 0, 0] }, { prefab: "walls", at: [0, 0, 0] }, { prefab: "detail", at: [0, 0, 0] }];
		if (lights.length) doc.place.push({ prefab: "lights", at: [0, 0, 0] });
		doc.place = doc.place.concat(place);
		if (!pd || !opts.props) ["desk", "chair", "plant", "shelf", "crate"].forEach(function (n) { if (doc.prefabs[n] && !place.some(function (p) { return p.prefab === n; })) delete doc.prefabs[n]; });
		base.stats = { walls: base.count, doors: doors.length, lights: lights.length, shelves: shelves, crates: crates, floorM2: +((nIn + edgeCells / 2) * cell * cell).toFixed(1), closed: closed, cell: cell };
		return base;
	}
	var api = { dressedScene: dressedScene };
	root.Dress = api;
	if (typeof module !== "undefined" && module.exports) module.exports = api;
})(typeof window !== "undefined" ? window : globalThis);
