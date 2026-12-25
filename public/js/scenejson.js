/* Scene documents: a 3D scene written as plain JSON and built in the browser, so no modelling program has to run.
 *
 *   { format: "spacer-scene", version: 1,
 *     materials: { name: "#rrggbb" },
 *     prefabs:   { name: { parts: [ { shape: "box"|"cylinder"|"sphere", at: [x,y,z], material, ...size, turn? } ] } },
 *     models?:   { name: { file: "models/car.glb" } }      detailed model files kept as they are (bevels, textures, baked light)
 *     place?:    [ { prefab, at: [x,y,z], turn?, scale? } | { model, at: [x,y,z], turn?, scale? } ] }
 *
 * Metres, y up. A prefab's base sits on y = 0. Box: size [x,y,z]. Cylinder: radius, height (centred on `at`). Sphere: radius.
 * `turn` is a turn about the up axis in radians. `scale` is one number (default 1). A model is only pointed at by name; the page loads the file.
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
		var models = doc.models || {};
		Object.keys(models).forEach(function (k) {
			var f = models[k] && models[k].file;
			if (typeof f !== "string" || !/^[\w\-./]+\.(glb|gltf)$/i.test(f) || /(^|\/)\.\.(\/|$)|^\//.test(f)) errs.push("Model " + k + " needs a file like models/car.glb (a relative .glb or .gltf path).");
		});
		(doc.place || []).forEach(function (pl, i) {
			var w = "Placement " + (i + 1) + ": ";
			if (pl.prefab != null && pl.model != null) errs.push(w + "give a prefab or a model, not both.");
			else if (pl.model != null) { if (!models[pl.model]) errs.push(w + "uses unknown model " + pl.model + "."); }
			else if (!prefabs[pl.prefab]) errs.push(w + "uses unknown prefab " + pl.prefab + ".");
			if (!vec3(pl.at)) errs.push(w + "at must be three numbers.");
			if (pl.turn != null && !num(pl.turn)) errs.push(w + "turn must be a number.");
			if (pl.scale != null && !(num(pl.scale) && pl.scale > 0)) errs.push(w + "scale must be a positive number.");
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

	/** Where a named model goes: { file, at, turn, scale } from its first placement (origin, no turn, scale 1 if it is not placed). */
	function modelSpec(doc, name) {
		var m = doc && doc.models && doc.models[name];
		if (!m) return null;
		var pl = (doc.place || []).filter(function (p) { return p.model === name; })[0] || {};
		return { file: m.file, at: pl.at || [0, 0, 0], turn: pl.turn || 0, scale: pl.scale || 1 };
	}

	/** Put a loaded model root where its placement says. */
	function applySpec(root, spec) {
		root.position.set(spec.at[0], spec.at[1], spec.at[2]);
		root.rotation.y = spec.turn;
		root.scale.setScalar(spec.scale);
		return root;
	}

	/** A whole scene: every placement of `doc.place` in one group. Prefabs are cloned at once. A placed model gets an empty holder
	 *  group straight away; opts.loadModel(file, ok(root), fail()) fills it, so the scene works with or without the model files.
	 *  opts.onModel(name, root, holder) and opts.onFail(name) are optional. */
	function buildScene(THREE, doc, opts) {
		opts = opts || {};
		var protos = buildPrefabs(THREE, doc), group = new THREE.Group();
		(doc.place || []).forEach(function (pl) {
			if (pl.model != null) {
				var holder = new THREE.Group();
				holder.name = pl.model;
				applySpec(holder, { at: pl.at, turn: pl.turn || 0, scale: pl.scale || 1 });
				group.add(holder);
				if (opts.loadModel) opts.loadModel(doc.models[pl.model].file, function (root) {
					holder.add(root);
					if (opts.onModel) opts.onModel(pl.model, root, holder);
				}, function () { if (opts.onFail) opts.onFail(pl.model); });
				return;
			}
			var m = protos[pl.prefab].clone();
			m.position.set(pl.at[0], pl.at[1], pl.at[2]);
			m.rotation.y = pl.turn || 0;
			if (pl.scale) m.scale.setScalar(pl.scale);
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

	/** A 3D scene from wall lines, for a CAD drawing: { segments: [[x1,y1,x2,y2]] in metres, y up }. Each line becomes a wall box of the
	 *  given thickness (default 0.12 m) and height (default 2.4 m); a floor slab sits under the lot. Plan north (+y) stays at the back
	 *  of the model. Returns { doc, count, skipped, size:[x,z] }. Nothing is guessed: doors, windows and curves are not in the lines, so they are not here. */
	function sceneFromSegments(segs, opts) {
		opts = opts || {};
		var t = opts.thickness > 0 ? opts.thickness : 0.12, h = opts.height > 0 ? opts.height : 2.4, MAX = 20000, m = 0.3;
		var use = [], skipped = 0, x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity;
		(segs || []).forEach(function (q) {
			if (!Array.isArray(q) || q.length !== 4 || !q.every(num) || Math.hypot(q[2] - q[0], q[3] - q[1]) < 0.02 || use.length >= MAX) { skipped++; return; }
			use.push(q);
			x0 = Math.min(x0, q[0], q[2]); x1 = Math.max(x1, q[0], q[2]); y0 = Math.min(y0, q[1], q[3]); y1 = Math.max(y1, q[1], q[3]);
		});
		if (!use.length) return { doc: null, count: 0, skipped: skipped, size: [0, 0] };
		var parts = use.map(function (q) {
			var dx = q[2] - q[0], dz = -(q[3] - q[1]), L = Math.hypot(dx, dz);
			return { shape: "box", size: [L + t, h, t], at: [(q[0] + q[2]) / 2 - x0 + m, h / 2, (y1 - (q[1] + q[3]) / 2) + m], turn: -Math.atan2(dz, dx), material: "wall" };
		});
		var W = x1 - x0 + 2 * m, D = y1 - y0 + 2 * m;
		var doc = { format: "spacer-scene", version: 1, materials: { floor: "#c9ccd2", wall: "#8d93a0" },
			prefabs: { floor: { parts: [{ shape: "box", size: [W, 0.02, D], at: [W / 2, -0.01, D / 2], material: "floor" }] }, walls: { parts: parts } },
			place: [{ prefab: "floor", at: [0, 0, 0] }, { prefab: "walls", at: [0, 0, 0] }] };
		return { doc: doc, count: use.length, skipped: skipped, size: [W, D], frame: { x0: x0, y1: y1, m: m },
			segs3: use.map(function (q) { return [q[0] - x0 + m, y1 - q[1] + m, q[2] - x0 + m, y1 - q[3] + m]; }) }; // segs3: the same lines in the model's own x/z metres
	}

	/** The scene as Wavefront OBJ text (opens in Blender and most 3D tools). Boxes only, quads, metres, y up. No 3D library needed. */
	function toObj(doc) {
		var out = ["# Spacer scene, metres, y up"], base = 0;
		Object.keys(doc.prefabs).forEach(function (name) {
			var placed = (doc.place || []).filter(function (p) { return p.prefab === name; });
			placed.forEach(function (pl) {
				out.push("o " + name);
				doc.prefabs[name].parts.forEach(function (p) {
					if (p.shape !== "box") return;
					var hx = p.size[0] / 2, hy = p.size[1] / 2, hz = p.size[2] / 2, c = Math.cos(p.turn || 0), s = Math.sin(p.turn || 0);
					[[-1, -1, -1], [1, -1, -1], [1, 1, -1], [-1, 1, -1], [-1, -1, 1], [1, -1, 1], [1, 1, 1], [-1, 1, 1]].forEach(function (k) {
						var lx = k[0] * hx, lz = k[2] * hz, x = lx * c + lz * s, z = -lx * s + lz * c; // rotation about y, same as three.js rotateY
						out.push("v " + [x + p.at[0] + pl.at[0], k[1] * hy + p.at[1] + pl.at[1], z + p.at[2] + pl.at[2]].map(function (n) { return +n.toFixed(4); }).join(" "));
					});
					[[1, 4, 3, 2], [5, 6, 7, 8], [1, 2, 6, 5], [2, 3, 7, 6], [3, 4, 8, 7], [4, 1, 5, 8]].forEach(function (f) { out.push("f " + f.map(function (i) { return base + i; }).join(" ")); });
					base += 8;
				});
			});
		});
		return out.join("\n") + "\n";
	}

	var api = { sceneFromSegments: sceneFromSegments, toObj: toObj, validate: validate, bounds: bounds, buildPrefabs: buildPrefabs, buildScene: buildScene, modelSpec: modelSpec, applySpec: applySpec, sceneFromGrid: sceneFromGrid };
	root.SceneJson = api;
	if (typeof module !== "undefined" && module.exports) module.exports = api;
})(typeof window !== "undefined" ? window : globalThis);
