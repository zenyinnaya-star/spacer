/* Scene documents: a 3D scene written as plain JSON and built in the browser, so no modelling program has to run.
 *
 *   { format: "spacer-scene", version: 1,
 *     materials: { name: "#rrggbb" },
 *     prefabs:   { name: { parts: [ { shape: "box"|"cylinder"|"sphere", at: [x,y,z], material, ...size, turn? } ] } },
 *     place?:    [ { prefab, at: [x,y,z], turn? } ] }
 *
 * Metres, y up. A prefab's base sits on y = 0. Box: size [x,y,z]. Cylinder: radius, height (centred on `at`). Sphere: radius.
 * `turn` is a turn about the up axis in radians. Colours are hex and are shown exactly as written (the Lab renderer does no colour conversion).
 * Each prefab becomes ONE mesh (one draw call) with vertex colours and flat faces.
 * Works in the browser (window.SceneJson) and in Node (require). */
(function (root) {
	"use strict";
	var SHAPES = { box: 1, cylinder: 1, sphere: 1 };
	function num(v) { return typeof v === "number" && isFinite(v); }
	function vec3(v) { return Array.isArray(v) && v.length === 3 && v.every(num); }

	/** Every problem found, as plain sentences. Empty means the document is fine to build. */
	function validate(doc) {
		var errs = [];
		if (!doc || typeof doc !== "object") return ["The scene is not an object."];
		if (doc.format !== "spacer-scene") errs.push('format must be "spacer-scene".');
		if (doc.version !== 1) errs.push("version must be 1.");
		var mats = doc.materials || {}, prefabs = doc.prefabs || {};
		Object.keys(mats).forEach(function (k) { if (!/^#[0-9a-fA-F]{6}$/.test(mats[k])) errs.push("Material " + k + " needs a colour like #aabbcc."); });
		Object.keys(prefabs).forEach(function (name) {
			var parts = prefabs[name] && prefabs[name].parts;
			if (!Array.isArray(parts) || !parts.length) { errs.push("Prefab " + name + " has no parts."); return; }
			parts.forEach(function (p, i) {
				var w = "Prefab " + name + " part " + (i + 1) + ": ";
				if (!p || !SHAPES[p.shape]) return errs.push(w + "shape must be box, cylinder or sphere.");
				if (!vec3(p.at)) errs.push(w + "at must be three numbers.");
				if (!mats[p.material]) errs.push(w + "unknown material " + p.material + ".");
				if (p.turn != null && !num(p.turn)) errs.push(w + "turn must be a number.");
				if (p.shape === "box" && !(vec3(p.size) && p.size.every(function (s) { return s > 0; }))) errs.push(w + "a box needs a size of three positive numbers.");
				if (p.shape === "cylinder" && !(num(p.radius) && p.radius > 0 && num(p.height) && p.height > 0)) errs.push(w + "a cylinder needs a positive radius and height.");
				if (p.shape === "sphere" && !(num(p.radius) && p.radius > 0)) errs.push(w + "a sphere needs a positive radius.");
			});
		});
		(doc.place || []).forEach(function (pl, i) {
			if (!prefabs[pl.prefab]) errs.push("Placement " + (i + 1) + " uses unknown prefab " + pl.prefab + ".");
			if (!vec3(pl.at)) errs.push("Placement " + (i + 1) + ": at must be three numbers.");
		});
		return errs;
	}

	/** Size of a prefab without any 3D library: { min:[x,y,z], max:[x,y,z], size:[x,y,z] }. */
	function bounds(prefab) {
		var mn = [Infinity, Infinity, Infinity], mx = [-Infinity, -Infinity, -Infinity];
		prefab.parts.forEach(function (p) {
			var h;
			if (p.shape === "box") h = p.size.map(function (s) { return s / 2; });
			else if (p.shape === "cylinder") h = [p.radius, p.height / 2, p.radius];
			else h = [p.radius, p.radius, p.radius];
			var c = Math.cos(p.turn || 0), s = Math.sin(p.turn || 0);
			var hx = Math.abs(c) * h[0] + Math.abs(s) * h[2], hz = Math.abs(s) * h[0] + Math.abs(c) * h[2];
			var e = [hx, h[1], hz];
			for (var k = 0; k < 3; k++) { mn[k] = Math.min(mn[k], p.at[k] - e[k]); mx[k] = Math.max(mx[k], p.at[k] + e[k]); }
		});
		return { min: mn, max: mx, size: [mx[0] - mn[0], mx[1] - mn[1], mx[2] - mn[2]] };
	}

	function partGeometry(THREE, p) {
		var g = p.shape === "box" ? new THREE.BoxGeometry(p.size[0], p.size[1], p.size[2])
			: p.shape === "cylinder" ? new THREE.CylinderGeometry(p.radius, p.radius, p.height, 16)
			: new THREE.IcosahedronGeometry(p.radius, 2);
		if (p.turn) g.rotateY(p.turn);
		g.translate(p.at[0], p.at[1], p.at[2]);
		return g.index ? g.toNonIndexed() : g;
	}

	/** One merged mesh for a prefab, flat shaded, one vertex colour per part. */
	function buildPrefab(THREE, doc, name) {
		var prefab = doc.prefabs[name], pos = [], nor = [], col = [];
		prefab.parts.forEach(function (p) {
			var g = partGeometry(THREE, p), c = new THREE.Color(doc.materials[p.material]);
			g.computeVertexNormals();
			var a = g.attributes.position.array, n = g.attributes.normal.array;
			for (var i = 0; i < a.length; i++) { pos.push(a[i]); nor.push(n[i]); }
			for (var v = 0; v < a.length / 3; v++) col.push(c.r, c.g, c.b);
			g.dispose();
		});
		var geo = new THREE.BufferGeometry();
		geo.setAttribute("position", new THREE.BufferAttribute(new Float32Array(pos), 3));
		geo.setAttribute("normal", new THREE.BufferAttribute(new Float32Array(nor), 3));
		geo.setAttribute("color", new THREE.BufferAttribute(new Float32Array(col), 3));
		var mesh = new THREE.Mesh(geo, new THREE.MeshLambertMaterial({ vertexColors: true }));
		mesh.name = name;
		return mesh;
	}

	/** All prefabs as { name: mesh }, ready to clone. Throws with the list of problems if the document is not valid. */
	function buildPrefabs(THREE, doc) {
		var errs = validate(doc);
		if (errs.length) throw new Error("Scene is not valid: " + errs.join(" "));
		var out = {};
		Object.keys(doc.prefabs).forEach(function (n) { out[n] = buildPrefab(THREE, doc, n); });
		return out;
	}

	/** A whole scene: every placement of `doc.place` as a clone of its prefab, in one group. */
	function buildScene(THREE, doc) {
		var protos = buildPrefabs(THREE, doc), group = new THREE.Group();
		(doc.place || []).forEach(function (pl) {
			var m = protos[pl.prefab].clone();
			m.position.set(pl.at[0], pl.at[1], pl.at[2]);
			m.rotation.y = pl.turn || 0;
			group.add(m);
		});
		return group;
	}

	/** A scene document for a map: walls, floor, and the props on their cells.
	 *  grid: { W, H, cell, cells: [0 free, 1 wall, or a prop name] } row-major, row 0 at the top (z = 0). */
	function sceneFromGrid(propsDoc, grid) {
		var doc = { format: "spacer-scene", version: 1, materials: JSON.parse(JSON.stringify(propsDoc.materials)), prefabs: JSON.parse(JSON.stringify(propsDoc.prefabs)), place: [] };
		doc.materials.floor = "#c9ccd2"; doc.materials.wall = "#8d93a0";
		var c = grid.cell, parts;
		doc.prefabs.floor = { parts: [{ shape: "box", size: [grid.W * c, 0.02, grid.H * c], at: [grid.W * c / 2, -0.01, grid.H * c / 2], material: "floor" }] };
		parts = [];
		for (var i = 0; i < grid.W * grid.H; i++) {
			var v = grid.cells[i], x = i % grid.W, y = (i / grid.W) | 0;
			if (v === 1) parts.push({ shape: "box", size: [c, 2.4, c], at: [(x + 0.5) * c, 1.2, (y + 0.5) * c], material: "wall" });
			else if (typeof v === "string" && doc.prefabs[v]) doc.place.push({ prefab: v, at: [(x + 0.5) * c, 0, (y + 0.5) * c], turn: v === "chair" || v === "desk" ? 0 : ((x * 7 + y * 13) % 4) * Math.PI / 2 });
		}
		if (parts.length) doc.prefabs.walls = { parts: parts };
		doc.place.unshift({ prefab: "floor", at: [0, 0, 0] });
		if (parts.length) doc.place.unshift({ prefab: "walls", at: [0, 0, 0] });
		return doc;
	}

	var api = { validate: validate, bounds: bounds, buildPrefabs: buildPrefabs, buildScene: buildScene, sceneFromGrid: sceneFromGrid };
	root.SceneJson = api;
	if (typeof module !== "undefined" && module.exports) module.exports = api;
})(typeof window !== "undefined" ? window : globalThis);
