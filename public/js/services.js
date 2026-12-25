/* Services layer: the wiring behind the walls, written as plain JSON (idea taken from Hearth's services x-ray).
 *
 *   { format: "spacer-services", version: 1, cell: 0.5,
 *     circuits: { C1: { panel, label, breaker_a, volts } },
 *     fittings: [ { id, kind, system, at: [x,y,z], cell?: [cx,cy], watts?, circuit?, label? } ],
 *     lines:    [ { id, system, from, to, path: [[x,y,z],...], circuits? } ] }
 *
 * kind: panel, junction, light, outlet, charger, rack, access-point.  system: electrical or data.
 * Metres, y up, x east, z south. `cell` is the map cell a person or car stands in to reach the fitting.
 * Everything here that is a number is an EXAMPLE, not an electrician's design.
 * Works in the browser (window.Services) and in Node (require). */
(function (root) {
	"use strict";
	var KINDS = { panel: 1, junction: 1, light: 1, outlet: 1, charger: 1, rack: 1, "access-point": 1 };
	var SYSTEMS = { electrical: 1, data: 1 };
	var COLOURS = { electrical: "#e0c35a", data: "#5eb8c8", panel: "#9aa0a8", light: "#fff2a8", outlet: "#f4f4f4", charger: "#58c27d", rack: "#444b57", "access-point": "#8fe3f2", junction: "#e0c35a" };
	function num(v) { return typeof v === "number" && isFinite(v); }
	function vec3(v) { return Array.isArray(v) && v.length === 3 && v.every(num); }

	/** Every problem in the document itself, as plain sentences. */
	function validate(doc) {
		var errs = [];
		if (!doc || typeof doc !== "object") return ["The services file is not an object."];
		if (doc.format !== "spacer-services") errs.push('format must be "spacer-services".');
		if (doc.version !== 1) errs.push("version must be 1.");
		var ids = {}, circuits = doc.circuits || {};
		Object.keys(circuits).forEach(function (k) {
			var c = circuits[k];
			if (!c || !num(c.breaker_a) || c.breaker_a <= 0 || !num(c.volts) || c.volts <= 0) errs.push("Circuit " + k + " needs a breaker size and volts above zero.");
		});
		(doc.fittings || []).forEach(function (f, i) {
			var w = "Fitting " + (f && f.id || i + 1) + ": ";
			if (!f || typeof f.id !== "string") return errs.push("Fitting " + (i + 1) + " needs an id.");
			if (ids[f.id]) errs.push(w + "id is used twice."); ids[f.id] = f;
			if (!KINDS[f.kind]) errs.push(w + "kind must be one of " + Object.keys(KINDS).join(", ") + ".");
			if (!SYSTEMS[f.system]) errs.push(w + "system must be electrical or data.");
			if (!vec3(f.at)) errs.push(w + "at must be three numbers.");
			if (f.cell != null && !(Array.isArray(f.cell) && f.cell.length === 2 && f.cell.every(Number.isInteger))) errs.push(w + "cell must be two whole numbers.");
			if (f.watts != null && !(num(f.watts) && f.watts >= 0)) errs.push(w + "watts must be zero or more.");
		});
		(doc.lines || []).forEach(function (l, i) {
			var w = "Line " + (l && l.id || i + 1) + ": ";
			if (!l || typeof l.id !== "string") return errs.push("Line " + (i + 1) + " needs an id.");
			if (!SYSTEMS[l.system]) errs.push(w + "system must be electrical or data.");
			if (!ids[l.from]) errs.push(w + "starts at unknown fitting " + l.from + ".");
			if (!ids[l.to]) errs.push(w + "ends at unknown fitting " + l.to + ".");
			if (!(Array.isArray(l.path) && l.path.length >= 2 && l.path.every(vec3))) errs.push(w + "path needs at least two points of three numbers.");
		});
		return errs;
	}

	function lineLength(path) {
		var m = 0;
		for (var i = 1; i < path.length; i++) m += Math.hypot(path[i][0] - path[i - 1][0], path[i][1] - path[i - 1][1], path[i][2] - path[i - 1][2]);
		return m;
	}

	/** Totals from the document alone: fittings per kind, metres of line per system, watts per circuit. */
	function tally(doc) {
		var kinds = {}, metres = { electrical: 0, data: 0 }, watts = {};
		(doc.fittings || []).forEach(function (f) {
			kinds[f.kind] = (kinds[f.kind] || 0) + 1;
			if (f.circuit && f.watts) watts[f.circuit] = (watts[f.circuit] || 0) + f.watts;
		});
		(doc.lines || []).forEach(function (l) { metres[l.system] += lineLength(l.path); });
		return { kinds: kinds, metres: metres, watts: watts };
	}

	/** Checks against the document and the map. grid: { W, H, cells } with 0 free, 1 wall, anything else something standing there.
	 *  Returns { problems: [plain sentences], loads: { C1: { watts, limit, pct } } }. */
	function check(doc, grid) {
		var problems = validate(doc);
		if (problems.length) return { problems: problems, loads: {} };
		var byId = {}, circuits = doc.circuits || {};
		doc.fittings.forEach(function (f) { byId[f.id] = f; });
		var name = function (f) { return (f.label || f.kind) + " " + f.id; };
		doc.fittings.forEach(function (f) {
			if (f.kind !== "panel" && f.kind !== "junction" && f.kind !== "access-point" && f.system === "electrical" && !f.circuit) problems.push(name(f) + " is not on a circuit.");
			if (f.circuit && !circuits[f.circuit]) problems.push(name(f) + " is on circuit " + f.circuit + ", which does not exist.");
			if (f.cell && grid) {
				var cx = f.cell[0], cy = f.cell[1];
				if (cx < 0 || cy < 0 || cx >= grid.W || cy >= grid.H) problems.push(name(f) + " is outside the map.");
				else {
					var v = grid.cells[cy * grid.W + cx];
					if (v === 1) problems.push(name(f) + " is inside a wall.");
					else if (v !== 0) problems.push(name(f) + " is blocked by something standing in front of it.");
				}
			}
		});
		Object.keys(circuits).forEach(function (k) { if (!byId[circuits[k].panel] || byId[circuits[k].panel].kind !== "panel") problems.push("Circuit " + k + " has no panel called " + circuits[k].panel + ".") });
		// load against the breaker, with the usual 80% allowance for a continuous load
		var loads = {}, t = tally(doc);
		Object.keys(circuits).forEach(function (k) {
			var limit = circuits[k].breaker_a * circuits[k].volts * 0.8, w = t.watts[k] || 0;
			loads[k] = { watts: w, limit: limit, pct: Math.round(w / limit * 100) };
			if (w > limit) problems.push("Circuit " + k + " (" + circuits[k].label + ") carries " + w + " W, over its " + limit + " W allowance.");
		});
		// every fitting must be wired back to a source: the panel for electrical, the rack for data
		var roots = { electrical: doc.fittings.filter(function (f) { return f.kind === "panel"; }), data: doc.fittings.filter(function (f) { return f.kind === "rack"; }) };
		["electrical", "data"].forEach(function (sys) {
			var adj = {};
			doc.lines.forEach(function (l) { if (l.system !== sys) return; (adj[l.from] = adj[l.from] || []).push(l.to); (adj[l.to] = adj[l.to] || []).push(l.from); });
			var seen = {}, q = roots[sys].map(function (f) { return f.id; });
			q.forEach(function (id) { seen[id] = 1; });
			for (var h = 0; h < q.length; h++) (adj[q[h]] || []).forEach(function (n) { if (!seen[n]) { seen[n] = 1; q.push(n); } });
			doc.fittings.forEach(function (f) { if (f.system === sys && !seen[f.id] && !(sys === "data" && !adj[f.id] && f.kind === "rack")) problems.push(name(f) + " is not wired back to the " + (sys === "data" ? "network rack" : "panel") + "."); });
			if (!roots[sys].length && doc.fittings.some(function (f) { return f.system === sys; })) problems.push("There is " + sys + " equipment but no " + (sys === "data" ? "network rack" : "panel") + ".");
		});
		return { problems: problems, loads: loads };
	}

	function addBox(out, a, b, thick, col) {
		// a thin box from point a to point b, as triangles with one colour; no 3D library needed for the maths
		var dx = b[0] - a[0], dy = b[1] - a[1], dz = b[2] - a[2], len = Math.hypot(dx, dy, dz);
		if (len < 1e-6) return;
		var d = [dx / len, dy / len, dz / len], up = Math.abs(d[1]) > 0.9 ? [1, 0, 0] : [0, 1, 0];
		var u = cross(d, up); u = norm(u); var v = norm(cross(d, u)), h = thick / 2;
		var corner = function (p, su, sv) { return [p[0] + u[0] * su * h + v[0] * sv * h, p[1] + u[1] * su * h + v[1] * sv * h, p[2] + u[2] * su * h + v[2] * sv * h]; };
		var A = [corner(a, -1, -1), corner(a, 1, -1), corner(a, 1, 1), corner(a, -1, 1)], B = [corner(b, -1, -1), corner(b, 1, -1), corner(b, 1, 1), corner(b, -1, 1)];
		for (var i = 0; i < 4; i++) { var j = (i + 1) % 4; quad(out, A[i], A[j], B[j], B[i], col); }
	}
	function cross(a, b) { return [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]]; }
	function norm(a) { var l = Math.hypot(a[0], a[1], a[2]) || 1; return [a[0] / l, a[1] / l, a[2] / l]; }
	function quad(out, p, q, r, s, col) { [p, q, r, p, r, s].forEach(function (pt) { out.pos.push(pt[0], pt[1], pt[2]); out.col.push(col[0], col[1], col[2]); }); }
	function hex(h) { return [parseInt(h.slice(1, 3), 16) / 255, parseInt(h.slice(3, 5), 16) / 255, parseInt(h.slice(5, 7), 16) / 255]; }
	function addCube(out, c, sx, sy, sz, col) {
		var x = sx / 2, y = sy / 2, z = sz / 2, P = function (a, b, d) { return [c[0] + a * x, c[1] + b * y, c[2] + d * z]; };
		[[P(-1, -1, 1), P(1, -1, 1), P(1, 1, 1), P(-1, 1, 1)], [P(1, -1, -1), P(-1, -1, -1), P(-1, 1, -1), P(1, 1, -1)], [P(-1, 1, 1), P(1, 1, 1), P(1, 1, -1), P(-1, 1, -1)],
			[P(-1, -1, -1), P(1, -1, -1), P(1, -1, 1), P(-1, -1, 1)], [P(1, -1, 1), P(1, -1, -1), P(1, 1, -1), P(1, 1, 1)], [P(-1, -1, -1), P(-1, -1, 1), P(-1, 1, 1), P(-1, 1, -1)]]
			.forEach(function (f) { quad(out, f[0], f[1], f[2], f[3], col); });
	}
	var SIZE = { panel: [0.06, 0.6, 0.4], junction: [0.1, 0.1, 0.1], light: [0.3, 0.05, 0.3], outlet: [0.04, 0.1, 0.1], charger: [0.1, 0.25, 0.3], rack: [0.1, 0.9, 0.5], "access-point": [0.22, 0.05, 0.22] };

	/** The raw triangles, split by layer: { electrical: {pos,col}, data: {pos,col} }. Fittings go with their own system. */
	function geometry(doc) {
		var out = { electrical: { pos: [], col: [] }, data: { pos: [], col: [] } };
		doc.lines.forEach(function (l) { for (var i = 1; i < l.path.length; i++) addBox(out[l.system], l.path[i - 1], l.path[i], 0.04, hex(COLOURS[l.system])); });
		doc.fittings.forEach(function (f) { var s = SIZE[f.kind]; addCube(out[f.system], f.at, s[0], s[1], s[2], hex(COLOURS[f.kind])); });
		return out;
	}

	/** A THREE group with one mesh per layer, named "electrical" and "data". Colours are shown as written. */
	function build(THREE, doc) {
		var g = new THREE.Group(), geo = geometry(doc);
		Object.keys(geo).forEach(function (sys) {
			var b = new THREE.BufferGeometry();
			b.setAttribute("position", new THREE.BufferAttribute(new Float32Array(geo[sys].pos), 3));
			b.setAttribute("color", new THREE.BufferAttribute(new Float32Array(geo[sys].col), 3));
			var m = new THREE.Mesh(b, new THREE.MeshBasicMaterial({ vertexColors: true, side: THREE.DoubleSide }));
			m.name = sys; m.frustumCulled = false; g.add(m);
		});
		return g;
	}

	var api = { validate: validate, check: check, tally: tally, geometry: geometry, build: build, lineLength: lineLength };
	root.Services = api;
	if (typeof module !== "undefined" && module.exports) module.exports = api;
})(typeof window !== "undefined" ? window : globalThis);
