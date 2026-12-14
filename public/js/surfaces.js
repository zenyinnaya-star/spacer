/* Surfaces: wall and floor looks (brick, concrete, plaster, wood panel, tile, carpet, painted floor lines) drawn in the browser
 * on small canvases, so there are no image files to make or ship. Texture coordinates are worked out from the model's own
 * x/y/z, so any scene built by SceneJson can be dressed: Surfaces.apply(THREE, group, {walls:"brick", floor:"concrete_lines"}).
 * Surfaces.lights(THREE, scene, renderer, box) adds soft sun shadows over a box {x0,z0,x1,z1}. Nothing here uses an image file or a key. */
(function (root) {
	"use strict";
	var WALLS = { plain: "Plain", concrete: "Concrete", brick: "Brick", plaster: "Painted plaster", panel: "Wood panelling", tile: "Tile" };
	var FLOORS = { plain: "Plain", concrete_lines: "Concrete with painted lines", concrete: "Concrete", wood: "Wood boards", tile: "Tile", carpet: "Carpet" };
	var cache = {};

	function rng(seed) { var s = seed >>> 0 || 1; return function () { s = (s * 1664525 + 1013904223) >>> 0; return s / 4294967296; }; }
	function canvas(n) { var c = document.createElement("canvas"); c.width = c.height = n; return c; }
	function speckle(g, n, r, a, light, dark) {
		for (var i = 0; i < a; i++) { var v = r(); g.fillStyle = v < 0.5 ? "rgba(" + dark + "," + (0.05 + r() * 0.08) + ")" : "rgba(" + light + "," + (0.05 + r() * 0.08) + ")"; g.fillRect(r() * n, r() * n, 1 + r() * 2, 1 + r() * 2); }
	}
	/** metres covered by one picture, so brick and boards come out at a believable size */
	var SCALE = { concrete: 3, brick: 1.2, plaster: 3, panel: 1.0, tile: 0.8, concrete_lines: 4, wood: 1.6, carpet: 2 };

	var DRAW = {
		concrete: function (g, n, r) { g.fillStyle = "#b9bcc2"; g.fillRect(0, 0, n, n); speckle(g, n, r, 2600, "255,255,255", "40,44,52");
			g.strokeStyle = "rgba(70,74,84,.35)"; g.lineWidth = 1; g.strokeRect(0.5, 0.5, n - 1, n - 1); },
		concrete_lines: function (g, n, r) { DRAW.concrete(g, n, r); g.fillStyle = "#e5c23a"; g.fillRect(0, n * 0.46, n, n * 0.04); g.fillStyle = "rgba(255,255,255,.5)"; for (var i = 0; i < 8; i++) g.fillRect(i * n / 8 + 4, n * 0.8, n / 16, 3); },
		brick: function (g, n, r) { g.fillStyle = "#6f5a50"; g.fillRect(0, 0, n, n); var rows = 8, bh = n / rows, bw = n / 4;
			for (var y = 0; y < rows; y++) for (var x = -1; x < 4; x++) { var off = (y % 2) * bw / 2, t = 150 + r() * 60;
				g.fillStyle = "rgb(" + (t | 0) + "," + ((t * 0.45) | 0) + "," + ((t * 0.34) | 0) + ")"; g.fillRect(x * bw + off + 2, y * bh + 2, bw - 4, bh - 4); }
			speckle(g, n, r, 1200, "255,230,210", "30,20,16"); },
		plaster: function (g, n, r) { g.fillStyle = "#e7e1d3"; g.fillRect(0, 0, n, n); speckle(g, n, r, 1800, "255,255,255", "90,80,60"); },
		panel: function (g, n, r) { var cols = 4, w = n / cols; for (var i = 0; i < cols; i++) { var t = 150 + r() * 40; g.fillStyle = "rgb(" + (t | 0) + "," + ((t * 0.72) | 0) + "," + ((t * 0.46) | 0) + ")"; g.fillRect(i * w, 0, w, n);
			for (var k = 0; k < 30; k++) { g.fillStyle = "rgba(60,35,15," + (0.04 + r() * 0.06) + ")"; g.fillRect(i * w + r() * w, 0, 1 + r() * 2, n); }
			g.fillStyle = "rgba(40,22,8,.6)"; g.fillRect(i * w, 0, 2, n); } },
		tile: function (g, n, r) { g.fillStyle = "#c9d6da"; g.fillRect(0, 0, n, n); var c = 4, s = n / c;
			for (var y = 0; y < c; y++) for (var x = 0; x < c; x++) { var t = 215 + r() * 25; g.fillStyle = "rgb(" + ((t * 0.92) | 0) + "," + (t | 0) + "," + (t | 0) + ")"; g.fillRect(x * s + 2, y * s + 2, s - 4, s - 4); } },
		wood: function (g, n, r) { var rows = 6, h = n / rows; for (var y = 0; y < rows; y++) { var t = 150 + r() * 50; g.fillStyle = "rgb(" + (t | 0) + "," + ((t * 0.7) | 0) + "," + ((t * 0.44) | 0) + ")"; g.fillRect(0, y * h, n, h);
			for (var k = 0; k < 14; k++) { g.fillStyle = "rgba(60,35,15," + (0.05 + r() * 0.07) + ")"; g.fillRect(0, y * h + r() * h, n, 1); }
			g.fillStyle = "rgba(30,16,6,.7)"; g.fillRect(0, y * h, n, 2); g.fillRect(((y * 37) % n), y * h, 2, h); } },
		carpet: function (g, n, r) { g.fillStyle = "#7d8aa3"; g.fillRect(0, 0, n, n); speckle(g, n, r, 6000, "255,255,255", "20,25,40"); }
	};
	function texture(THREE, kind) {
		if (kind === "plain" || !DRAW[kind] || typeof document === "undefined") return null;
		if (cache[kind]) return cache[kind];
		var n = 256, c = canvas(n), g = c.getContext("2d"), seed = 0; for (var i = 0; i < kind.length; i++) seed = seed * 31 + kind.charCodeAt(i);
		DRAW[kind](g, n, rng(seed));
		var t = new THREE.CanvasTexture(c); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = 4;
		return (cache[kind] = t);
	}
	/** Texture coordinates from position and normal: floors and tops use x and z, walls use the distance along the wall and the height. */
	function addUv(THREE, geo, metres) {
		var p = geo.attributes.position, nr = geo.attributes.normal, uv = new Float32Array(p.count * 2);
		for (var i = 0; i < p.count; i++) {
			var x = p.getX(i), y = p.getY(i), z = p.getZ(i), nx = nr.getX(i), ny = nr.getY(i), nz = nr.getZ(i);
			if (Math.abs(ny) > 0.5) { uv[i * 2] = x / metres; uv[i * 2 + 1] = z / metres; }
			else { var L = Math.hypot(nx, nz) || 1; uv[i * 2] = (x * -nz + z * nx) / L / metres; uv[i * 2 + 1] = y / metres; }
		}
		geo.setAttribute("uv", new THREE.BufferAttribute(uv, 2));
	}
	/** Put the chosen looks on the meshes named "walls" and "floor" in a group. Textured meshes turn white so the picture shows true. */
	function apply(THREE, group, look) {
		look = look || {};
		group.traverse(function (o) {
			if (!o.isMesh) return;
			var kind = o.name === "walls" ? look.walls : o.name === "floor" ? look.floor : null;
			if (!kind || kind === "plain") return;
			var tex = texture(THREE, kind); if (!tex) return;
			if (!o.geometry.attributes.uv) { o.geometry = o.geometry.clone(); addUv(THREE, o.geometry, SCALE[kind] || 2); }
			var col = o.geometry.attributes.color; if (col) { col = col.clone(); col.array.fill(1); o.geometry.setAttribute("color", col); }
			o.material = new THREE.MeshLambertMaterial({ map: tex, vertexColors: !!col });
		});
	}
	/** Soft shadows from one sun over a box {x0,z0,x1,z1}; every mesh in `group` casts and receives. Returns the light so the caller can remove it. */
	function lights(THREE, scene, renderer, group, box) {
		renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.PCFSoftShadowMap;
		var cx = (box.x0 + box.x1) / 2, cz = (box.z0 + box.z1) / 2, R = Math.hypot(box.x1 - box.x0, box.z1 - box.z0) / 2 + 1;
		var sun = new THREE.DirectionalLight(0xfff4e0, 0.55); sun.position.set(cx - R * 0.5, R * 1.4, cz + R * 0.6); sun.target.position.set(cx, 0, cz);
		sun.castShadow = true; sun.shadow.mapSize.set(2048, 2048); sun.shadow.bias = -0.0008;
		var c = sun.shadow.camera; c.left = -R; c.right = R; c.top = R; c.bottom = -R; c.near = 0.5; c.far = R * 4; c.updateProjectionMatrix();
		scene.add(sun); scene.add(sun.target);
		group.traverse(function (o) { if (o.isMesh) { o.castShadow = true; o.receiveShadow = true; } });
		return sun;
	}
	var api = { WALLS: WALLS, FLOORS: FLOORS, apply: apply, lights: lights, texture: texture };
	root.Surfaces = api;
	if (typeof module !== "undefined" && module.exports) module.exports = api;
})(typeof window !== "undefined" ? window : globalThis);
