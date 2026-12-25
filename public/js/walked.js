(function () {
	"use strict";
	var $ = function (id) { return document.getElementById(id); };
	var mode = "flat", S = null, lastKey = "", three = null;
	var COL = { floor: "#cfe3f7", wall: "#26364f", obst: "#e8890c", door: "#12a36b" };

	function fit(c) { var d = window.devicePixelRatio || 1, w = c.clientWidth, h = c.clientHeight; if (c.width !== w * d || c.height !== h * d) { c.width = w * d; c.height = h * d; } var g = c.getContext("2d"); g.setTransform(d, 0, 0, d, 0, 0); return { g: g, w: w, h: h }; }

	function drawFlat() {
		var c = $("cFlat"), f = fit(c), g = f.g;
		g.clearRect(0, 0, f.w, f.h);
		if (!S || !S.w) return;
		var k = Math.min(f.w / S.w, f.h / S.h) * 0.94, ox = (f.w - S.w * k) / 2, oy = (f.h - S.h * k) / 2;
		for (var j = 0; j < S.h; j++) for (var i = 0; i < S.w; i++) {
			var v = S.cells[j * S.w + i]; if (!v) continue;
			g.fillStyle = v === Space.WALL ? COL.wall : v === Space.OBST ? COL.obst : COL.floor;
			g.fillRect(ox + i * k, oy + (S.h - 1 - j) * k, k + 0.5, k + 0.5);
		}
		g.fillStyle = COL.door;
		(S.doors || []).forEach(function (d) { g.beginPath(); g.arc(ox + ((d[0] - S.x0) / S.cell) * k, oy + (S.h - (d[1] - S.y0) / S.cell) * k, Math.max(4, k * 1.5), 0, 7); g.fill(); });
	}

	function drawIso() {
		var c = $("cIso"), f = fit(c), g = f.g;
		g.clearRect(0, 0, f.w, f.h);
		if (!S || !S.w) return;
		// isometric: screen x = (i - j) * a, screen y = (i + j) * a / 2 - z
		var a = Math.min(f.w / (S.w + S.h), f.h / ((S.w + S.h) / 2 + 12)) * 0.95, zs = a * 2.4;
		var ox = f.w / 2 - 0 * a, oy = f.h * 0.5 - ((S.w + S.h) / 4) * a + a * 2;
		function P(i, j, z) { return [ox + (i - j) * a, oy + (i + j) * a / 2 - z]; }
		function poly(pts, col) { g.fillStyle = col; g.beginPath(); g.moveTo(pts[0][0], pts[0][1]); for (var q = 1; q < pts.length; q++) g.lineTo(pts[q][0], pts[q][1]); g.closePath(); g.fill(); }
		function shade(hex, f2) { var n = parseInt(hex.slice(1), 16), r = (n >> 16) & 255, gg = (n >> 8) & 255, b = n & 255; return "rgb(" + Math.round(r * f2) + "," + Math.round(gg * f2) + "," + Math.round(b * f2) + ")"; }
		// draw back to front, north is up-left
		var order = [];
		for (var jr = 0; jr < S.h; jr++) for (var ir = 0; ir < S.w; ir++) { var vv = S.cells[jr * S.w + ir]; if (vv) order.push([ir, S.h - 1 - jr, vv]); }
		order.sort(function (p, q) { return (p[0] + p[1]) - (q[0] + q[1]); });
		order.forEach(function (o) {
			var i2 = o[0], j2 = o[1], v2 = o[2], z2 = v2 === Space.WALL ? S.WALL_H * zs * 0.55 : v2 === Space.OBST ? S.OBST_H * zs * 0.55 : 0;
			var base = v2 === Space.WALL ? COL.wall : v2 === Space.OBST ? COL.obst : COL.floor;
			if (z2) {
				poly([P(i2 + 1, j2, 0), P(i2 + 1, j2 + 1, 0), P(i2 + 1, j2 + 1, z2), P(i2 + 1, j2, z2)], shade(base, 0.8));
				poly([P(i2, j2 + 1, 0), P(i2 + 1, j2 + 1, 0), P(i2 + 1, j2 + 1, z2), P(i2, j2 + 1, z2)], shade(base, 0.62));
			}
			poly([P(i2, j2, z2), P(i2 + 1, j2, z2), P(i2 + 1, j2 + 1, z2), P(i2, j2 + 1, z2)], base);
		});
	}

	function build3d() {
		var host = $("c3d");
		if (!three) {
			var r = new THREE.WebGLRenderer({ antialias: true });
			r.setPixelRatio(Math.min(2, window.devicePixelRatio || 1));
			r.setClearColor(0xf4f7fb);
			host.appendChild(r.domElement);
			var sc = new THREE.Scene(), cam = new THREE.PerspectiveCamera(45, 1, 0.1, 500);
			sc.add(new THREE.HemisphereLight(0xffffff, 0x8899aa, 0.9));
			var dl = new THREE.DirectionalLight(0xffffff, 0.6); dl.position.set(6, 10, 4); sc.add(dl);
			three = { r: r, sc: sc, cam: cam, az: 0.8, el: 0.9, dist: 14, group: null, cx: 0, cz: 0 };
			var drag = null;
			r.domElement.addEventListener("pointerdown", function (e) { drag = [e.clientX, e.clientY]; r.domElement.setPointerCapture(e.pointerId); });
			r.domElement.addEventListener("pointerup", function () { drag = null; });
			r.domElement.addEventListener("pointermove", function (e) { if (!drag) return; three.az -= (e.clientX - drag[0]) * 0.01; three.el = Math.max(0.15, Math.min(1.5, three.el + (e.clientY - drag[1]) * 0.01)); drag = [e.clientX, e.clientY]; render3d(); });
			r.domElement.addEventListener("wheel", function (e) { e.preventDefault(); three.dist = Math.max(3, Math.min(80, three.dist * (e.deltaY > 0 ? 1.1 : 0.9))); render3d(); }, { passive: false });
		}
		if (three.group) { three.sc.remove(three.group); three.group.traverse(function (o) { if (o.geometry) o.geometry.dispose(); }); }
		var g = new THREE.Group(), cnt = { f: 0, w: 0, o: 0 };
		if (S && S.w) {
			for (var q = 0; q < S.cells.length; q++) { var v = S.cells[q]; if (v === Space.FLOOR) cnt.f++; else if (v === Space.WALL) cnt.w++; else if (v === Space.OBST) cnt.o++; }
			function inst(n, geo, col) { var m = new THREE.InstancedMesh(geo, new THREE.MeshLambertMaterial({ color: col }), Math.max(1, n)); m.count = n; return m; }
			var fl = inst(cnt.f, new THREE.BoxGeometry(S.cell, 0.04, S.cell), 0xcfe3f7);
			var wl = inst(cnt.w, new THREE.BoxGeometry(S.cell, S.WALL_H, S.cell), 0x26364f);
			var ob = inst(cnt.o, new THREE.BoxGeometry(S.cell, S.OBST_H, S.cell), 0xe8890c);
			var a = 0, b = 0, c2 = 0, m4 = new THREE.Matrix4();
			for (var j = 0; j < S.h; j++) for (var i = 0; i < S.w; i++) {
				var v2 = S.cells[j * S.w + i]; if (!v2) continue;
				var x = S.x0 + (i + 0.5) * S.cell, z = -(S.y0 + (j + 0.5) * S.cell);
				if (v2 === Space.FLOOR) { m4.setPosition(x, 0.02, z); fl.setMatrixAt(a++, m4); }
				else if (v2 === Space.WALL) { m4.setPosition(x, S.WALL_H / 2, z); wl.setMatrixAt(b++, m4); }
				else { m4.setPosition(x, S.OBST_H / 2, z); ob.setMatrixAt(c2++, m4); }
			}
			g.add(fl, wl, ob);
			three.cx = S.x0 + (S.w * S.cell) / 2; three.cz = -(S.y0 + (S.h * S.cell) / 2);
			three.dist = Math.max(8, Math.max(S.w, S.h) * S.cell * 1.4);
		}
		three.group = g; three.sc.add(g);
		render3d();
	}
	function render3d() {
		if (!three) return;
		var host = $("c3d"), w = host.clientWidth, h = host.clientHeight;
		if (!w || !h) return;
		three.r.setSize(w, h); three.cam.aspect = w / h; three.cam.updateProjectionMatrix();
		var d = three.dist, e = three.el, az = three.az;
		three.cam.position.set(three.cx + d * Math.cos(e) * Math.sin(az), d * Math.sin(e), three.cz + d * Math.cos(e) * Math.cos(az));
		three.cam.lookAt(three.cx, 0.8, three.cz);
		three.r.render(three.sc, three.cam);
	}

	function show() {
		$("cFlat").hidden = mode !== "flat"; $("cIso").hidden = mode !== "iso"; $("c3d").hidden = mode !== "3d";
		["Flat", "Iso", "3d"].forEach(function (n) { $("t" + n).setAttribute("aria-pressed", String((n === "Flat" && mode === "flat") || (n === "Iso" && mode === "iso") || (n === "3d" && mode === "3d"))); });
		if (mode === "flat") drawFlat(); else if (mode === "iso") drawIso(); else build3d();
	}
	function update(p) {
		var key = p.points + ":" + p.marks.length + ":" + p.marks.map(function (m) { return m.type[0]; }).join("");
		if (key === lastKey) return;
		lastKey = key;
		S = Space.buildSpace(p.path, p.marks);
		var c = S.counts, area = (c.floor * S.cell * S.cell);
		$("info").textContent = p.points ? "Walked " + p.distance_m.toFixed(1) + " m in " + p.steps + " steps. Marks: " + c.door + " doors, " + p.marks.filter(function (m) { return m.type === "wall"; }).length + " wall taps, " + c.obstacle + " obstacle cells. Floor area walked about " + area.toFixed(0) + " m². " + (p.marks.length ? "" : "No marks yet, so there are no walls: tap Wall on the phone page when you face one.") : "Waiting for a walk. Start one on the phone page, or use its demo walk.";
		show();
	}
	function poll() { fetch("/api/phone/path").then(function (r) { return r.json(); }).then(function (p) { if (!p.marks) p.marks = []; update(p); }).catch(function () { }); }
	$("tFlat").onclick = function () { mode = "flat"; show(); };
	$("tIso").onclick = function () { mode = "iso"; show(); };
	$("t3d").onclick = function () { mode = "3d"; show(); };
	window.addEventListener("resize", function () { if (mode === "3d") render3d(); else show(); });
	window.__walked = function () { return S; };
	poll(); setInterval(poll, 2000);
})();
