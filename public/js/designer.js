/* Spacer Designer: free placement of library props. Mouse and keyboard on a page, controllers in VR.
 * The scene is plain data: items = [{ prefab, x, z, y, turn, locked }]. Export writes a spacer-scene JSON (works in the Lab loaders). */
(function () {
	"use strict";
	var $ = function (id) { return document.getElementById(id); };
	var lib = null, protos = {}, items = [], nextId = 1, sel = null, placing = null, hist = [], fut = [], room = { w: 14, d: 9, walls: true };
	var snapStep = 0.1, bounds = {};
	var scene = new THREE.Scene(), cv = $("cv"), renderer = new THREE.WebGLRenderer({ canvas: cv, antialias: true });
	renderer.setClearColor(0xf2f4f8, 1); renderer.xr.enabled = true; renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.PCFSoftShadowMap;
	var camera = new THREE.PerspectiveCamera(50, 1, 0.1, 400), rig = new THREE.Group(); rig.add(camera); scene.add(rig);
	scene.add(new THREE.HemisphereLight(0xffffff, 0x8892a6, 0.95)); var sun = new THREE.DirectionalLight(0xffffff, 0.6); sun.position.set(-6, 12, 8); scene.add(sun);
	var roomG = new THREE.Group(), itemG = new THREE.Group(); scene.add(roomG, itemG);
	var ghost = null, box = null, struct = null, structG = null;
	var orb = { th: 0.6, ph: 0.95, d: 16, tx: 7, tz: 4.5 };

	function msg(t) { $("msg").textContent = t; }
	function snap(v) { return snapStep ? Math.round(v / snapStep) * snapStep : v; }
	function r3(v) { return Math.round(v * 1000) / 1000; }

	/* ---------- room ---------- */
	function buildRoom() {
		while (roomG.children.length) { var o = roomG.children.pop(); if (o.geometry) o.geometry.dispose(); }
		var fl = new THREE.Mesh(new THREE.PlaneGeometry(room.w, room.d), new THREE.MeshLambertMaterial({ color: 0xdfe3ea })); fl.rotation.x = -Math.PI / 2; fl.position.set(room.w / 2, 0, room.d / 2); fl.name = "floor"; fl.visible = !struct; fl.receiveShadow = true; roomG.add(fl);
		var gr = new THREE.GridHelper(Math.max(room.w, room.d), Math.max(room.w, room.d), 0x9aa3b4, 0xc3c9d6); gr.position.set(room.w / 2, 0.005, room.d / 2); roomG.add(gr);
		if (room.walls) [[room.w, 0.15, room.w / 2, 0, 0], [room.w, 0.15, room.w / 2, room.d, 0], [0.15, room.d, 0, room.d / 2, 1], [0.15, room.d, room.w, room.d / 2, 1]].forEach(function (s) {
			var w = new THREE.Mesh(new THREE.BoxGeometry(s[4] ? 0.15 : s[0], 2.4, s[4] ? s[1] : 0.15), new THREE.MeshLambertMaterial({ color: 0xb9c0cd, transparent: true, opacity: 0.35 })); w.position.set(s[2], 1.2, s[3]); roomG.add(w); });
		orb.tx = room.w / 2; orb.tz = room.d / 2; orb.d = Math.max(room.w, room.d) * 1.3;
	}

	/* ---------- items ---------- */
	function it(id) { for (var i = 0; i < items.length; i++) if (items[i].id === id) return items[i]; return null; }
	function mesh(item) { var m = protos[item.prefab].clone(); m.userData.id = item.id; m.traverse(function (o) { o.userData.id = item.id; o.castShadow = o.receiveShadow = true; }); return m; }
	function place(item) { var m = item.mesh; m.position.set(item.x, item.y, item.z); m.rotation.y = item.turn; }
	function addItem(prefab, x, z, extra) {
		var c = lib.catalog.filter(function (c) { return c.name === prefab; })[0] || {}, o = { id: nextId++, prefab: prefab, x: x, z: z, y: c.lift || 0, turn: 0, locked: false };
		if (extra) for (var k in extra) o[k] = extra[k];
		o.mesh = mesh(o); place(o); itemG.add(o.mesh); items.push(o); return o;
	}
	function removeItem(o) { itemG.remove(o.mesh); items.splice(items.indexOf(o), 1); if (sel === o.id) sel = null; }
	function plain() { return items.map(function (o) { return { prefab: o.prefab, x: o.x, z: o.z, y: o.y, turn: o.turn, locked: o.locked }; }); }
	function snapshot() { return JSON.stringify({ items: plain(), room: room, struct: struct, sel: sel === null ? -1 : items.indexOf(it(sel)) }); }
	function restore(s) {
		var d = JSON.parse(s); while (items.length) removeItem(items[0]);
		struct = d.struct || null; buildStruct(); room = d.room; $("rw").value = room.w; $("rd").value = room.d; $("rwalls").checked = room.walls; buildRoom();
		d.items.forEach(function (p) { if (protos[p.prefab]) addItem(p.prefab, p.x, p.z, { y: p.y, turn: p.turn, locked: p.locked }); });
		sel = d.sel >= 0 && items[d.sel] ? items[d.sel].id : null; refresh();
	}
	function commit() { shareSend(); hist.push(snapshot()); if (hist.length > 200) hist.shift(); fut = []; try { localStorage.setItem("spacer.designer.v1", snapshot()); } catch (e) {} refresh(); }
	function undo() { if (hist.length < 2) return; fut.push(hist.pop()); restore(hist[hist.length - 1]); try { localStorage.setItem("spacer.designer.v1", hist[hist.length - 1]); } catch (e) {} }
	function redo() { if (!fut.length) return; var s = fut.pop(); hist.push(s); restore(s); }

	/* ---------- overlap check: turned rectangles, only where heights meet ---------- */
	function footprint(o) {
		var b = bounds[o.prefab], c = Math.cos(o.turn), s = Math.sin(o.turn), cx = (b.min[0] + b.max[0]) / 2, cz = (b.min[2] + b.max[2]) / 2;
		return { x: o.x + cx * c + cz * s, z: o.z - cx * s + cz * c, hx: b.size[0] / 2, hz: b.size[2] / 2, c: c, s: s, y0: o.y + b.min[1], y1: o.y + b.max[1] };
	}
	function hit(a, b) {
		if (a.y1 - a.y0 < 0.03 || b.y1 - b.y0 < 0.03 || a.y1 <= b.y0 + 0.01 || b.y1 <= a.y0 + 0.01) return false;
		var ax = [[a.c, -a.s], [a.s, a.c]], bx = [[b.c, -b.s], [b.s, b.c]], dx = b.x - a.x, dz = b.z - a.z;
		function proj(f, ax2, ax3) { return Math.abs(f.c * ax2 + (-f.s) * ax3) * f.hx + Math.abs(f.s * ax2 + f.c * ax3) * f.hz; }
		var axes = [ax[0], ax[1], bx[0], bx[1]];
		for (var i = 0; i < 4; i++) { var u = axes[i][0], v = axes[i][1]; if (Math.abs(dx * u + dz * v) > proj(a, u, v) + proj(b, u, v) - 0.02) return false; }
		return true;
	}
	function overlaps() { var out = {}, n = 0, fp = items.map(footprint); for (var i = 0; i < items.length; i++) for (var j = i + 1; j < items.length; j++) if (hit(fp[i], fp[j])) { out[items[i].id] = out[items[j].id] = true; n++; } return { ids: out, count: n }; }

	/* ---------- selection and panels ---------- */
	function select(id) { sel = id; refresh(); }
	function refresh() {
		var o = sel === null ? null : it(sel), ov = overlaps();
		items.forEach(function (x) { x.mesh.traverse(function (m) { if (m.isMesh) { if (!m.userData.mat) m.userData.mat = m.material; m.material = ov.ids[x.id] ? redMat(m.userData.mat) : m.userData.mat; } }); });
		if (box) { scene.remove(box); box = null; }
		if (o) { box = new THREE.BoxHelper(o.mesh, o.locked ? 0x1f9d55 : 0xe6a700); scene.add(box); }
		$("fields").hidden = !o; $("sel").textContent = o ? o.prefab.replace(/_/g, " ") + (o.locked ? " (locked in place)" : "") : "Nothing selected. Click an object.";
		if (o) { $("fx").value = r3(o.x); $("fz").value = r3(o.z); $("fy").value = r3(o.y); $("ft").value = Math.round(o.turn * 180 / Math.PI * 100) / 100; $("lock").textContent = o.locked ? "Unlock" : "Lock in place"; $("lock").classList.toggle("on", o.locked); }
		$("stats").innerHTML = items.length + " objects" + (ov.count ? ' <span class="warn">, ' + ov.count + " overlap" + (ov.count > 1 ? "s" : "") + " (shown red)</span>" : "");
		hud();
	}
	var redCache = {}; function redMat(m) { var k = m.uuid; if (!redCache[k]) { redCache[k] = m.clone(); redCache[k].emissive = new THREE.Color(0x992222); } return redCache[k]; }
	function selItem() { return sel === null ? null : it(sel); }

	/* ---------- changes (all go through here so locked items stay put) ---------- */
	function move(o, x, z) { if (o.locked) return false; o.x = snap(x); o.z = snap(z); place(o); return true; }
	function turnBy(o, deg) { if (o.locked) return false; o.turn += deg * Math.PI / 180; o.turn = Math.round(o.turn * 1e4) / 1e4; place(o); return true; }
	function lockToggle(o) { o.locked = !o.locked; }


	/* ---------- structure: a mapped floor, a drawing or a starter template ---------- */
	var PROPMAP = { crate: "map_crate", shelf: "map_shelf", desk: "map_desk", chair: "map_chair", plant: "map_plant" };
	function structDoc(sr) {
		if (sr.kind === "segs") { var r = SceneJson.sceneFromSegments(sr.segs, { thickness: 0.12 }); return r.doc ? { doc: r.doc, size: r.size } : null; }
		var rows = sr.rows, c = sr.cell, W = rows[0].length, H = rows.length, fl = [], wl = [];
		function runs(ch, f) { for (var y = 0; y < H; y++) for (var x = 0; x < W; x++) { if (rows[y][x] !== ch) continue; var a = x; while (x < W && rows[y][x] === ch) x++; f(a, x, y); x--; } }
		runs(".", function (a, b, y) { fl.push({ shape: "box", size: [(b - a) * c, 0.02, c], at: [(a + b) / 2 * c, -0.01, (y + 0.5) * c], material: "floor" }); });
		runs("#", function (a, b, y) { fl.push({ shape: "box", size: [(b - a) * c, 0.02, c], at: [(a + b) / 2 * c, -0.01, (y + 0.5) * c], material: "floor" }); wl.push({ shape: "box", size: [(b - a) * c, 2.4, c], at: [(a + b) / 2 * c, 1.2, (y + 0.5) * c], material: "wall" }); });
		if (!wl.length) return null; if (!fl.length) fl.push({ shape: "box", size: [W * c, 0.02, H * c], at: [W * c / 2, -0.01, H * c / 2], material: "floor" });
		return { doc: { format: "spacer-scene", version: 1, materials: { floor: "#c9ccd2", wall: "#8d93a0" }, prefabs: { floor: { parts: fl }, walls: { parts: wl } }, place: [{ prefab: "floor", at: [0, 0, 0] }, { prefab: "walls", at: [0, 0, 0] }] }, size: [W * c, H * c] };
	}
	function buildStruct() {
		if (structG) { scene.remove(structG); structG = null; }
		$("structlook").hidden = !struct; if (!struct) return;
		var d = structDoc(struct); if (!d) return;
		structG = SceneJson.buildScene(THREE, d.doc); Surfaces.apply(THREE, structG, { walls: $("swall").value, floor: $("sfloor").value }); scene.add(structG); structG.traverse(function (o) { if (o.isMesh) { o.castShadow = o.receiveShadow = true; } }); sunUpdate();
	}
	function useStruct(sr, objects) {
		var d = structDoc(sr); if (!d) return false;
		while (items.length) removeItem(items[0]); sel = null; struct = sr;
		room = { w: Math.round(d.size[0] * 100) / 100, d: Math.round(d.size[1] * 100) / 100, walls: false }; $("rw").value = room.w; $("rd").value = room.d; $("rwalls").checked = false;
		buildRoom(); buildStruct();
		(objects || []).forEach(function (o) { var n = PROPMAP[o.type]; if (n && protos[n]) addItem(n, o.x, o.y, {}); });
		commit(); return true;
	}
	function mapFromJson(m) {
		var rows = m.grid, cell = m.cell_size || (m.cell_mm ? m.cell_mm / 1000 : 0);
		if (!Array.isArray(rows) || !rows.length || typeof rows[0] !== "string" || !(cell > 0)) return null;
		if (m.origin && /bottom-left/.test(m.origin)) rows = rows.slice().reverse();   /* server maps count rows from the bottom */
		rows = rows.map(function (r) { return r.replace(/[^#.]/g, "?"); });
		(m.objects || []).forEach(function (o) { var c = Math.floor(o.x / cell), r = Math.floor(o.y / cell); if (rows[r] && rows[r][c] === "#") rows[r] = rows[r].slice(0, c) + "." + rows[r].slice(c + 1); });   /* an object's cell is occupied on the map, but it is a prop, not a wall */
		return { sr: { kind: "grid", rows: rows, cell: cell }, objects: m.objects || [] };
	}
	function importFile(name, text) {
		if (/\.dxf$/i.test(name)) { var r = Dxf.parseDxf(text); if (!r.segments || !r.segments.length) return "No wall lines found in that drawing."; return useStruct({ kind: "segs", segs: r.segments.map(function (q) { return q.slice(); }) }) ? "" : "Could not build a floor from that drawing."; }
		var j; try { j = JSON.parse(text); } catch (e) { return "That file is not JSON or DXF."; }
		if (j.format === "spacer-scene") return loadDoc(text) ? "" : "Could not open that scene.";
		var m = mapFromJson(j); if (!m) return "That JSON is not a Spacer map (it needs a grid and a cell size).";
		return useStruct(m.sr, m.objects) ? "" : "That map has no walls yet.";
	}
	function rect(x0, y0, x1, y1) { return [[x0, y0, x1, y0], [x1, y0, x1, y1], [x1, y1, x0, y1], [x0, y1, x0, y0]]; }
	function wallGap(x0, y0, x1, y1, gaps) {   /* a wall with door gaps: gaps are [start, end] distances along it */
		var L = Math.hypot(x1 - x0, y1 - y0), ux = (x1 - x0) / L, uy = (y1 - y0) / L, out = [], at = 0;
		gaps.map(function (g) { return [g[0] - 0.06, g[1] + 0.06]; }).sort(function (a, b) { return a[0] - b[0]; }).concat([[L, L]]).forEach(function (g) { if (g[0] > at + 0.05) out.push([x0 + ux * at, y0 + uy * at, x0 + ux * g[0], y0 + uy * g[0]]); at = g[1]; });
		return out;
	}
	var TEMPLATES = {
		"Empty room": function () { return rect(0, 0, 12, 8); },
		"Studio flat": function () { return rect(0, 0, 8, 6).concat(wallGap(6, 0, 6, 3.5, [[1.2, 2.1]])); },
		"Two-bedroom home": function () { return rect(0, 0, 12, 9).concat(wallGap(6, 0, 6, 9, [[1.5, 2.4], [6, 6.9]]), wallGap(0, 4.5, 6, 4.5, [[2.2, 3.1]]), wallGap(6, 4.5, 12, 4.5, [[2.5, 3.4]])); },
		"Office": function () { return rect(0, 0, 16, 10).concat(wallGap(0, 4, 7, 4, [[2.5, 3.4]]), wallGap(7, 0, 7, 4, [[1.5, 2.4]]), wallGap(11, 4, 16, 4, [[1.5, 2.4]]), wallGap(11, 0, 11, 4, [[1.5, 2.4]])); },
		"Restaurant": function () { return rect(0, 0, 16, 10).concat(wallGap(11, 0, 11, 10, [[2.5, 3.5], [6.5, 7.5]]), wallGap(11, 5, 16, 5, [[1.5, 2.4]])); },
		"School classroom": function () { return rect(0, 0, 10, 8).concat(wallGap(0, 8, 0, 8, [])).filter(function (s) { return true; }); },
		"Warehouse": function () { return rect(0, 0, 30, 20).concat(wallGap(0, 14, 8, 14, [[3, 4]]), wallGap(8, 14, 8, 20, [[2.5, 3.4]])); }
	};
	function buildStart() {
		var T = $("tpls"); T.innerHTML = "";
		Object.keys(TEMPLATES).forEach(function (n) { var b = document.createElement("button"); b.textContent = n; b.onclick = function () { var segs = TEMPLATES[n]().filter(function (q) { return Math.hypot(q[2] - q[0], q[3] - q[1]) > 0.02; }); useStruct({ kind: "segs", segs: segs }); $("start").hidden = true; msg("Started from the " + n.toLowerCase() + " template. Pick a prop and place it."); }; T.appendChild(b); });
	}
	$("restart").onclick = function () { $("stMsg").textContent = ""; $("start").hidden = false; };
	$("stClose").onclick = function () { $("start").hidden = true; };
	$("stFile").onclick = function () { $("stFileIn").click(); };
	$("stFileIn").onchange = function () { var f = this.files[0]; if (!f) return; var r = new FileReader(); r.onload = function () { var e = importFile(f.name, String(r.result)); $("stMsg").textContent = e; if (!e) { $("start").hidden = true; msg("Opened " + f.name + ". The walls are the structure; place props on top."); } }; r.readAsText(f); this.value = ""; };
	$("stSrv").onclick = function () { fetch("/api/map.json").then(function (r) { if (!r.ok) throw new Error(r.status === 404 ? "no mission yet" : "server said " + r.status); return r.text(); }).then(function (t) { var e = importFile("map.json", t); $("stMsg").textContent = e || ""; if (!e) { $("start").hidden = true; msg("Using the map the cars are building. Place props on top."); } }).catch(function (e) { $("stMsg").textContent = "Could not get the map: " + e.message + ". Is the server running with a mission?"; }); };
	$("swall").onchange = $("sfloor").onchange = function () { buildStruct(); };


	/* ---------- sunlight ---------- */
	var DAYS = [17, 47, 75, 105, 135, 162, 198, 228, 258, 288, 318, 344], rad = Math.PI / 180;
	function sunAngles(lat, month, hour) {
		var dec = 23.45 * Math.sin(rad * 360 / 365 * (284 + DAYS[month])), H = 15 * (hour - 12);
		var se = Math.sin(rad * lat) * Math.sin(rad * dec) + Math.cos(rad * lat) * Math.cos(rad * dec) * Math.cos(rad * H), el = Math.asin(Math.max(-1, Math.min(1, se)));
		var ca = (Math.sin(rad * dec) - Math.sin(el) * Math.sin(rad * lat)) / (Math.cos(el) * Math.cos(rad * lat) || 1e-9), az = Math.acos(Math.max(-1, Math.min(1, ca))) / rad;
		if (H > 0) az = 360 - az; return { el: el / rad, az: az };
	}
	function sunUpdate() {
		var on = $("sunOn").checked; $("sunBox").hidden = !on; sun.castShadow = on;
		if (!on) { sun.position.set(-6, 12, 8); sun.intensity = 0.6; sun.target.position.set(0, 0, 0); renderer.setClearColor(0xf2f4f8, 1); return; }
		var h = +$("sunT").value, a = sunAngles(+$("sunLat").value, +$("sunM").value, h), az = (a.az + (+$("sunN").value)) * rad, el = Math.max(a.el, 0) * rad, R = Math.hypot(room.w, room.d) / 2 + 3;
		var cx = room.w / 2, cz = room.d / 2, L = Math.max(R, 10);
		sun.target.position.set(cx, 0, cz); scene.add(sun.target);
		sun.position.set(cx + L * 2 * Math.sin(az) * Math.cos(el), L * 2 * Math.sin(Math.max(el, 0.02)), cz - L * 2 * Math.cos(az) * Math.cos(el));
		var c = sun.shadow.camera; c.left = -R; c.right = R; c.top = R; c.bottom = -R; c.near = 1; c.far = L * 6; c.updateProjectionMatrix(); sun.shadow.mapSize.set(2048, 2048); sun.shadow.bias = -0.0006;
		sun.intensity = a.el > 0 ? 0.35 + 0.65 * Math.min(1, a.el / 30) : 0; renderer.setClearColor(a.el > 0 ? 0xf2f4f8 : 0x2a3142, 1);
		var hh = Math.floor(h), mm = Math.round((h - hh) * 60);
		$("sunTxt").textContent = (hh < 10 ? "0" : "") + hh + ":" + (mm < 10 ? "0" : "") + mm + (a.el > 0 ? ", sun " + Math.round(a.el) + "° high" : ", the sun is down");
	}
	sun.shadow.radius = 3;
	["sunOn", "sunT", "sunM", "sunLat", "sunN"].forEach(function (id) { $(id).oninput = $(id).onchange = sunUpdate; });

	/* ---------- route check: can a wheelchair, trolley or forklift get from A to B? ---------- */
	var rMode = null, rA = null, rB = null, rLine = null, rMarks = [];
	function wallRects() {
		var out = [];
		if (struct) {
			var d = structDoc(struct);
			if (d) d.doc.prefabs.walls.parts.forEach(function (p) { var t = p.turn || 0; out.push({ x: p.at[0], z: p.at[2], hx: p.size[0] / 2, hz: p.size[2] / 2, c: Math.cos(t), s: Math.sin(t) }); });
		} else if (room.walls) [[room.w / 2, 0, room.w / 2, 0.075], [room.w / 2, room.d, room.w / 2, 0.075], [0, room.d / 2, 0.075, room.d / 2], [room.w, room.d / 2, 0.075, room.d / 2]].forEach(function (q) { out.push({ x: q[0], z: q[1], hx: q[2], hz: q[3], c: 1, s: 0 }); });
		return out;
	}
	function rects() {
		var out = wallRects();
		items.forEach(function (o) { var f = footprint(o); if (f.y0 < 1.7 && f.y1 > 0.1) out.push({ x: f.x, z: f.z, hx: f.hx, hz: f.hz, c: f.c, s: f.s }); });
		return out;
	}
	function routeGrid() {
		var cell = Math.max(room.w, room.d) > 30 ? 0.1 : 0.05, W = Math.ceil(room.w / cell), H = Math.ceil(room.d / cell), b = new Uint8Array(W * H);
		rects().forEach(function (r) {
			var ex = Math.abs(r.c) * r.hx + Math.abs(r.s) * r.hz, ez = Math.abs(r.s) * r.hx + Math.abs(r.c) * r.hz;
			for (var y = Math.max(0, Math.floor((r.z - ez) / cell)); y <= Math.min(H - 1, Math.ceil((r.z + ez) / cell)); y++) for (var x = Math.max(0, Math.floor((r.x - ex) / cell)); x <= Math.min(W - 1, Math.ceil((r.x + ex) / cell)); x++) {
				var dx = (x + 0.5) * cell - r.x, dz = (y + 0.5) * cell - r.z, u = dx * r.c - dz * r.s, v = dx * r.s + dz * r.c;
				if (Math.abs(u) <= r.hx && Math.abs(v) <= r.hz) b[y * W + x] = 1; } });
		if (struct && struct.kind === "grid") for (var y2 = 0; y2 < H; y2++) for (var x2 = 0; x2 < W; x2++) { var rr = struct.rows[Math.min(struct.rows.length - 1, Math.floor((y2 + 0.5) * cell / struct.cell))], ch = rr && rr[Math.min(rr.length - 1, Math.floor((x2 + 0.5) * cell / struct.cell))]; if (ch === "?") b[y2 * W + x2] = 1; }
		for (var x3 = 0; x3 < W; x3++) { b[x3] = 1; b[(H - 1) * W + x3] = 1; } for (var y3 = 0; y3 < H; y3++) { b[y3 * W] = 1; b[y3 * W + W - 1] = 1; }
		return { W: W, H: H, cell: cell, blocked: b };
	}
	function carrierW() { var v = +$("rCar").value; return v > 0 ? v : (+$("rW").value || 0.9); }
	function routeClear() { rMode = null; rA = rB = null; if (rLine) { scene.remove(rLine); rLine = null; } rMarks.forEach(function (m) { scene.remove(m); }); rMarks = []; $("rTxt").textContent = "Pick a start and an end on the floor. The check uses walls and objects at floor level, and finds the widest way through."; $("rPick").classList.remove("on"); }
	function mark(p, col) { var m = new THREE.Mesh(new THREE.CylinderGeometry(0.2, 0.2, 0.05, 20), new THREE.MeshBasicMaterial({ color: col })); m.position.set(p.x, 0.03, p.z); scene.add(m); rMarks.push(m); }
	function routeRun() {
		if (!rA || !rB) return; var g = routeGrid(), c = g.cell, w = carrierW();
		var r = Route.fit(g, [Math.floor(rA.x / c), Math.floor(rA.z / c)], [Math.floor(rB.x / c), Math.floor(rB.z / c)]);
		if (rLine) { scene.remove(rLine); rLine = null; }
		var tol = " (measured to about " + Math.round(c * 100) + " cm)";
		if (!r.found) { $("rTxt").innerHTML = '<span class="warn">No way through.</span> ' + (r.why || ""); return; }
		var ok = r.width >= w - 1e-6, pts = r.path.filter(function (q, i) { return i % 4 === 0 || i === r.path.length - 1; }).map(function (q) { return new THREE.Vector3((q[0] + 0.5) * c, 0.08, (q[1] + 0.5) * c); });
		rLine = new THREE.Line(new THREE.BufferGeometry().setFromPoints(pts), new THREE.LineBasicMaterial({ color: ok ? 0x1f9d55 : 0xc4403a })); scene.add(rLine);
		var gap = Math.round(r.width * 100), need = Math.round(w * 100);
		$("rTxt").innerHTML = ok ? "Fits. The tightest gap on the widest route is " + gap + " cm; it needs " + need + " cm" + tol + "." : '<span class="warn">Does not fit.</span> Even the widest route has a gap of ' + gap + " cm; it needs " + need + " cm" + tol + ".";
	}
	$("rPick").onclick = function () { routeClear(); rMode = "A"; $("rPick").classList.add("on"); stopPlacing(); $("rTxt").textContent = "Click the start point on the floor."; };
	$("rClear").onclick = routeClear;
	$("rCar").onchange = function () { $("rCustom").hidden = $("rCar").value !== "0"; routeRun(); }; $("rW").onchange = routeRun;
	function routeClick(p) { var q = { x: p.x, z: p.z }; if (rMode === "A") { rA = q; mark(q, 0x2a5db0); rMode = "B"; $("rTxt").textContent = "Now click the end point."; } else if (rMode === "B") { rB = q; mark(q, 0xe6a700); rMode = null; $("rPick").classList.remove("on"); routeRun(); } }


	/* ---------- simple or advanced ---------- */
	function advApply() { var on = $("advOn").checked; document.body.classList.toggle("adv", on); try { localStorage.setItem("spacer.designer.adv", on ? "1" : "0"); } catch (e) {} }
	try { $("advOn").checked = localStorage.getItem("spacer.designer.adv") === "1"; } catch (e) {}
	$("advOn").onchange = advApply; advApply();

	/* ---------- planning checks (healthcare, electrical, plumbing and mechanical) ---------- */
	function floorAreaM2() {
		if (struct && struct.kind === "grid") { var n = 0; struct.rows.forEach(function (r) { for (var i = 0; i < r.length; i++) if (r[i] === ".") n++; }); if (n) return n * struct.cell * struct.cell; }
		return room.w * room.d;
	}
	function checkItems() { return items.map(function (o) { var f = footprint(o); return { id: o.id, name: o.prefab, x: f.x, z: f.z, hx: f.hx, hz: f.hz, c: f.c, s: f.s, y0: f.y0, y1: f.y1 }; }); }
	function checksSettings() { var o = {}; Checks.PACKS[$("kPack").value].settings.forEach(function (x) { var el = $("k_" + x.key); if (el) o[x.key] = parseFloat(el.value); }); return o; }
	function checksDraw() {
		var pk = $("kPack").value, P = Checks.PACKS[pk]; $("kStd").textContent = P.standard;
		$("kSet").innerHTML = P.settings.map(function (x) { return '<div class="row"><label for="k_' + x.key + '">' + x.label + '</label><input id="k_' + x.key + '" type="number" min="0" step="0.1" value="' + x.def + '" /></div>'; }).join("");
		$("kOut").innerHTML = "";
	}
	function checksRun() {
		var pk = $("kPack").value, res = Checks.run(pk, { items: checkItems(), walls: wallRects(), floorArea: floorAreaM2(), settings: checksSettings() }), box = $("kOut"); box.innerHTML = "";
		var w = res.filter(function (r) { return r.level === "warn"; }).length, head = document.createElement("p"); head.className = "note"; head.textContent = w ? w + " thing" + (w > 1 ? "s" : "") + " to look at." : "Nothing flagged with these numbers."; box.appendChild(head);
		res.forEach(function (r) { var d = document.createElement("div"); d.className = "chk " + r.level; d.textContent = (r.level === "warn" ? "Look: " : r.level === "ok" ? "OK: " : "Note: ") + r.text; if (r.ids.length) { d.style.cursor = "pointer"; d.title = "Select it"; d.onclick = function () { select(r.ids[0]); }; } box.appendChild(d); });
		return res;
	}
	$("kPack").innerHTML = Object.keys(Checks.PACKS).map(function (k) { return '<option value="' + k + '">' + Checks.PACKS[k].title + "</option>"; }).join("");
	$("kPack").onchange = checksDraw; $("kRun").onclick = checksRun; checksDraw();


	/* ---------- will it fit through a door? ---------- */
	var fitC = null;
	function fitCheck(size, W, H, m) { // size = [width, height, depth]; m = room on each side
		var w = size[0], h = size[1], dp = size[2], up = (w + m <= W && h + m <= H) || (dp + m <= W && h + m <= H);
		var s = size.slice().sort(function (x, y) { return x - y; }), a = s[0] + m, b = s[1] + m, tip = (a <= W && b <= H) || (b <= W && a <= H); // carried lengthwise, any way up
		return { ok: up || tip, how: up ? "upright" : (tip ? "tipped onto its side or back" : ""), smallest: s[0], middle: s[1], largest: s[2] };
	}
	function fitFill() { var sel = $("fitItem"); lib.catalog.forEach(function (c) { var o = document.createElement("option"); o.value = c.name; o.textContent = c.name.replace(/_/g, " "); sel.appendChild(o); }); }
	function fitRun() {
		var n = $("fitItem").value; $("fitRow").hidden = !n; $("fitRoute").hidden = !n; if (!n) { $("fitTxt").textContent = "Pick a prop (a sofa, a fridge, a bed) and the door opening."; return null; }
		var c = lib.catalog.filter(function (x) { return x.name === n; })[0]; if (!c) return null; fitC = c;
		var W = +$("fitDoor").value, H = +$("fitH").value, r = fitCheck([c.size[0], c.size[1], c.size[2] || 0.5], W, H, 0.05), cm = function (v) { return Math.round(v * 100) + " cm"; };
		$("fitTxt").innerHTML = (r.ok ? "It fits through a " + cm(W) + " by " + cm(H) + " opening, " + r.how + " (with 5 cm of room on each side)." : '<span class="warn">It will not fit through a ' + cm(W) + " by " + cm(H) + " opening.</span>") + " Sides: " + cm(r.smallest) + ", " + cm(r.middle) + ", " + cm(r.largest) + ". Corners, stairs and turns in the hall are not checked: use the route check for the way there. Carried by two people it needs more room.";
		return r;
	}
	["fitItem", "fitDoor", "fitH"].forEach(function (id) { $(id).onchange = fitRun; });
	$("fitRoute").onclick = function () { if (!fitC) return; $("rCar").value = "0"; $("rCustom").hidden = false; $("rW").value = (Math.round((Math.min(fitC.size[0], fitC.size[2]) + 0.1) * 100) / 100).toString(); $("rTxt").textContent = "Route check set to " + $("rW").value + " m wide (its narrower side plus room for hands). Pick a start and an end."; if (rA && rB) routeRun(); };

	/* ---------- before and after ---------- */
	var beforeG = new THREE.Group(), beforeItems = null, cmp = false; beforeG.visible = false; scene.add(beforeG);
	function buildBefore() { while (beforeG.children.length) beforeG.remove(beforeG.children[0]); (beforeItems || []).forEach(function (p) { if (!protos[p.prefab]) return; var m = protos[p.prefab].clone(); m.position.set(p.x, p.y, p.z); m.rotation.y = p.turn; m.traverse(function (o) { o.castShadow = o.receiveShadow = true; }); beforeG.add(m); }); }
	$("bSave").onclick = function () { beforeItems = plain(); buildBefore(); msg("Saved the current layout as \"before\" (" + beforeItems.length + " objects)."); };
	$("bOn").onchange = function () { cmp = $("bOn").checked; $("cmp").hidden = !cmp; if (cmp) buildBefore(); };
	function renderCompare() {
		var w = cv.clientWidth, h = cv.clientHeight, x = Math.round(w * (+$("cmpS").value) / 100); $("cmpLine").style.left = x - 1 + "px";
		if (box) box.visible = false; renderer.setScissorTest(true);
		itemG.visible = false; beforeG.visible = true; renderer.setScissor(0, 0, x, h); renderer.setViewport(0, 0, w, h); renderer.render(scene, camera);
		itemG.visible = true; beforeG.visible = false; renderer.setScissor(x, 0, w - x, h); renderer.render(scene, camera);
		renderer.setScissorTest(false); if (box) box.visible = true;
	}

	/* ---------- shared rooms ---------- */
	var ws = null, shareCode = "", applying = false;
	function shareText(t) { $("shTxt").textContent = t; }
	function shareSend() { if (ws && ws.readyState === 1 && !applying) { try { ws.send(JSON.stringify({ type: "state", data: snapshot() })); } catch (e) {} } }
	function shareJoin(code) {
		code = String(code || "").toLowerCase().replace(/[^a-z0-9]/g, ""); if (code.length < 4) { shareText("A room code has 4 to 12 letters or numbers."); return; }
		if (ws) { try { ws.close(); } catch (e) {} }
		try { ws = new WebSocket((location.protocol === "https:" ? "wss://" : "ws://") + location.host + "/rooms/" + code); } catch (e) { shareText("Could not connect: " + e.message); return; }
		var mine = ws, got = false; shareCode = code; shareText("Connecting to room " + code + "...");
		mine.onopen = function () { got = true; };
		mine.onmessage = function (ev) {
			var m; try { m = JSON.parse(ev.data); } catch (e) { return; }
			if (m.type === "hello") { if (m.state) { applying = true; try { restore(m.state); hist = [m.state]; } catch (e) {} applying = false; } else { applying = false; shareSend(); } shareText("Room " + code + ": " + m.people + " here."); $("shCopy").hidden = false; }
			else if (m.type === "people") shareText("Room " + code + ": " + m.people + " here.");
			else if (m.type === "state") { applying = true; try { restore(m.data); hist.push(m.data); try { localStorage.setItem("spacer.designer.v1", m.data); } catch (e) {} } catch (e) {} applying = false; }
			else if (m.type === "error") msg(m.error);
		};
		mine.onclose = function () { if (ws === mine) { shareText(got ? "Left room " + code + "." : "Could not join room " + code + ". Is the Spacer server running, and is the room full or the code wrong?"); ws = null; } };
		mine.onerror = function () {};
		try { history.replaceState(null, "", "#room=" + code); } catch (e) {}
	}
	$("shShare").onclick = function () { var c = ""; for (var i = 0; i < 6; i++) c += "abcdefghjkmnpqrstuvwxyz23456789"[Math.floor(Math.random() * 31)]; $("shCode").value = c; shareJoin(c); };
	$("shCopy").onclick = function () { var link = location.origin + location.pathname + "#room=" + shareCode; var done = function () { shareText("Link copied. Anyone who opens it joins room " + shareCode + " and sees the design. Rooms are forgotten after an hour with nobody in them."); }; if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(link).then(done, function () { shareText("Copy this: " + link); }); else shareText("Copy this: " + link); };
	$("shJoin").onclick = function () { shareJoin($("shCode").value); };

	/* ---------- palette ---------- */
	function cats() { return Array.from(new Set(lib.catalog.map(function (c) { return c.category; }))); }
	function drawList() {
		var c = $("cat").value, q = $("q").value.toLowerCase().trim(), L = $("list"); L.innerHTML = "";
		lib.catalog.filter(function (x) { return (q ? (x.name + " " + x.tags.join(" ")).toLowerCase().indexOf(q) >= 0 : x.category === c); }).forEach(function (x) {
			var b = document.createElement("button"); b.innerHTML = x.name.replace(/_/g, " ") + "<small>" + x.size[0] + "x" + x.size[2] + "</small>"; b.dataset.name = x.name; b.className = placing === x.name ? "on" : "";
			b.onclick = function () { startPlacing(x.name); }; L.appendChild(b); });
	}
	function startPlacing(name) {
		placing = name; if (ghost) { scene.remove(ghost); ghost = null; }
		ghost = protos[name].clone(); ghost.traverse(function (m) { if (m.isMesh) { m.material = m.material.clone(); m.material.transparent = true; m.material.opacity = 0.5; } }); ghost.visible = false; scene.add(ghost);
		select(null); msg("Placing " + name.replace(/_/g, " ") + ": click the floor. Q/E turns it. Esc stops."); drawList(); hud();
	}
	function stopPlacing() { placing = null; if (ghost) { scene.remove(ghost); ghost = null; } drawList(); msg("Click an object to select it."); hud(); }
	var ghostTurn = 0;

	/* ---------- mouse ---------- */
	var ray = new THREE.Raycaster(), mouse = new THREE.Vector2(), plane = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0), drag = null;
	function floorPoint(ev) {
		var r = cv.getBoundingClientRect(); mouse.set(((ev.clientX - r.left) / r.width) * 2 - 1, -((ev.clientY - r.top) / r.height) * 2 + 1);
		ray.setFromCamera(mouse, camera); var p = new THREE.Vector3(); return ray.ray.intersectPlane(plane, p) ? p : null;
	}
	function pickItem(ev) { var r = cv.getBoundingClientRect(); mouse.set(((ev.clientX - r.left) / r.width) * 2 - 1, -((ev.clientY - r.top) / r.height) * 2 + 1); ray.setFromCamera(mouse, camera);
		var h = ray.intersectObjects(itemG.children, true); return h.length ? h[0].object.userData.id : null; }
	cv.addEventListener("contextmenu", function (e) { e.preventDefault(); });
	cv.addEventListener("pointerdown", function (e) {
		cv.setPointerCapture(e.pointerId);
		if (e.button === 2) { drag = { kind: "orbit", x: e.clientX, y: e.clientY }; return; }
		if (rMode) { var rp = floorPoint(e); if (rp) routeClick(rp); return; }
		if (placing) { var p = floorPoint(e); if (p) { var o = addItem(placing, snap(p.x), snap(p.z), { turn: ghostTurn }); commit(); select(o.id); } return; }
		var id = pickItem(e);
		if (id !== null) { select(id); var o2 = it(id), p2 = floorPoint(e); if (!o2.locked && p2) drag = { kind: "item", o: o2, dx: o2.x - p2.x, dz: o2.z - p2.z, moved: false }; else if (o2.locked) msg("This object is locked in place. Unlock it to move it."); }
		else { select(null); drag = { kind: "orbit", x: e.clientX, y: e.clientY }; }
	});
	cv.addEventListener("pointermove", function (e) {
		if (placing && ghost) { var p = floorPoint(e); if (p) { var g = items.length; ghost.visible = true; var c = lib.catalog.filter(function (c) { return c.name === placing; })[0]; ghost.position.set(snap(p.x), c.lift || 0, snap(p.z)); ghost.rotation.y = ghostTurn; } }
		if (!drag) return;
		if (drag.kind === "orbit") { orb.th -= (e.clientX - drag.x) * 0.008; orb.ph = Math.max(0.05, Math.min(1.5, orb.ph + (e.clientY - drag.y) * 0.008)); drag.x = e.clientX; drag.y = e.clientY; }
		else { var p2 = floorPoint(e); if (p2 && move(drag.o, p2.x + drag.dx, p2.z + drag.dz)) { drag.moved = true; if (box) box.update(); } }
	});
	cv.addEventListener("pointerup", function () { if (drag && drag.kind === "item" && drag.moved) commit(); drag = null; });
	cv.addEventListener("wheel", function (e) { e.preventDefault(); orb.d = Math.max(2, Math.min(120, orb.d * (e.deltaY > 0 ? 1.1 : 0.9))); }, { passive: false });

	/* ---------- keyboard and buttons ---------- */
	function step(o, dx, dz) { var s = snapStep || 0.05; if (move(o, o.x + dx * s, o.z + dz * s)) { commit(); } else msg("Locked: unlock it first."); }
	window.addEventListener("keydown", function (e) {
		var t = e.target.tagName; if (t === "INPUT" || t === "SELECT" || t === "TEXTAREA") return;
		var o = selItem(), k = e.key.toLowerCase(), big = e.shiftKey ? 5 : 1;
		if ((e.ctrlKey || e.metaKey) && k === "z") { e.preventDefault(); e.shiftKey ? redo() : undo(); return; }
		if ((e.ctrlKey || e.metaKey) && k === "y") { e.preventDefault(); redo(); return; }
		if (k === "escape") { placing ? stopPlacing() : select(null); return; }
		if (placing && (k === "q" || k === "e")) { ghostTurn += (k === "q" ? -1 : 1) * (e.shiftKey ? 90 : 15) * Math.PI / 180; if (ghost) ghost.rotation.y = ghostTurn; return; }
		if (!o) return;
		if (k === "q" || k === "e" || k === "r") { var deg = (k === "q" ? -1 : 1) * (e.shiftKey || k === "r" ? 90 : 15); if (turnBy(o, deg)) commit(); else msg("Locked: unlock it first."); }
		else if (k === "arrowleft") { e.preventDefault(); step(o, -big, 0); } else if (k === "arrowright") { e.preventDefault(); step(o, big, 0); }
		else if (k === "arrowup") { e.preventDefault(); step(o, 0, -big); } else if (k === "arrowdown") { e.preventDefault(); step(o, 0, big); }
		else if (k === "pageup" || k === "pagedown") { if (!o.locked) { o.y = Math.max(0, r3(o.y + (k === "pageup" ? 0.05 : -0.05) * big)); place(o); commit(); } }
		else if (k === "l") { lockToggle(o); commit(); }
		else if (k === "d") { var n = addItem(o.prefab, o.x + 0.5, o.z + 0.5, { y: o.y, turn: o.turn }); commit(); select(n.id); }
		else if (k === "delete" || k === "backspace") { e.preventDefault(); removeItem(o); commit(); }
		if (box && selItem()) box.update();
	});
	function fieldApply() { var o = selItem(); if (!o) return; if (o.locked) { refresh(); msg("Locked: unlock it first."); return; }
		o.x = +$("fx").value; o.z = +$("fz").value; o.y = Math.max(0, +$("fy").value); o.turn = (+$("ft").value) * Math.PI / 180; place(o); commit(); }
	["fx", "fz", "fy", "ft"].forEach(function (id) { $(id).onchange = fieldApply; });
	$("rl").onclick = function () { var o = selItem(); if (o && turnBy(o, -15)) commit(); }; $("rr").onclick = function () { var o = selItem(); if (o && turnBy(o, 15)) commit(); }; $("r90").onclick = function () { var o = selItem(); if (o && turnBy(o, 90)) commit(); };
	$("lock").onclick = function () { var o = selItem(); if (o) { lockToggle(o); commit(); } };
	$("dup").onclick = function () { var o = selItem(); if (o) { var n = addItem(o.prefab, o.x + 0.5, o.z + 0.5, { y: o.y, turn: o.turn }); commit(); select(n.id); } };
	$("del").onclick = function () { var o = selItem(); if (o) { removeItem(o); commit(); } };
	$("undo").onclick = undo; $("redo").onclick = redo;
	$("top").onclick = function () { orb.ph = 1.5; orb.th = 0; }; $("angle").onclick = function () { orb.ph = 0.95; orb.th = 0.6; };
	$("snap").onchange = function () { snapStep = +$("snap").value; hud(); };
	function roomChange() { room = { w: Math.max(3, Math.min(80, +$("rw").value || 14)), d: Math.max(3, Math.min(80, +$("rd").value || 9)), walls: $("rwalls").checked }; buildRoom(); commit(); }
	["rw", "rd", "rwalls"].forEach(function (id) { $(id).onchange = roomChange; });
	$("cat").onchange = function () { $("q").value = ""; drawList(); }; $("q").oninput = drawList;
	$("clr").onclick = function () { if (!items.length) return; while (items.length) removeItem(items[0]); commit(); };

	/* ---------- save and open ---------- */
	function toDoc() {
		var used = {}; items.forEach(function (o) { used[o.prefab] = 1; });
		var doc = { format: "spacer-scene", version: 1, units: lib.units, about: "Made in the Spacer Designer. Planning layout, not a survey.", materials: lib.materials, prefabs: {}, place: [], designer: { room: room, struct: struct } };
		Object.keys(used).forEach(function (n) { doc.prefabs[n] = lib.prefabs[n]; });
		if (struct) { var sd = structDoc(struct); if (sd) { Object.keys(sd.doc.materials).forEach(function (k) { doc.materials[k] = sd.doc.materials[k]; }); doc.prefabs.structure_floor = sd.doc.prefabs.floor; doc.prefabs.structure_walls = sd.doc.prefabs.walls; } }
		doc.place = (struct ? [{ prefab: "structure_floor", at: [0, 0, 0] }, { prefab: "structure_walls", at: [0, 0, 0] }] : []).concat(items.map(function (o) { var p = { prefab: o.prefab, at: [r3(o.x), r3(o.y), r3(o.z)], turn: o.turn }; if (o.locked) p.locked = true; return p; }));
		return doc;
	}
	function download(name, text, type) { var a = document.createElement("a"); a.href = URL.createObjectURL(new Blob([text], { type: type })); a.download = name; document.body.appendChild(a); a.click(); a.remove(); }
	$("exp").onclick = function () { download("spacer-layout.json", JSON.stringify(toDoc()), "application/json"); };
	$("obj").onclick = function () { download("spacer-layout.obj", SceneJson.toObj(toDoc()), "text/plain"); };
	$("imp").onclick = function () { $("impf").click(); };
	$("impf").onchange = function () { var f = this.files[0]; if (!f) return; var r = new FileReader(); r.onload = function () { loadDoc(String(r.result)); }; r.readAsText(f); this.value = ""; };
	function loadDoc(text) {
		var d; try { d = JSON.parse(text); } catch (e) { msg("That file is not JSON."); return false; }
		var errs = SceneJson.validate(d); if (errs.length) { msg("Cannot open it: " + errs[0]); return false; }
		var isStruct = function (p) { return p.prefab === "structure_floor" || p.prefab === "structure_walls"; }, missing = (d.place || []).filter(function (p) { return !protos[p.prefab] && !isStruct(p); }).length;
		while (items.length) removeItem(items[0]);
		struct = (d.designer && d.designer.struct) || null; buildStruct();
		if (d.designer && d.designer.room) { room = d.designer.room; $("rw").value = room.w; $("rd").value = room.d; $("rwalls").checked = room.walls; buildRoom(); }
		(d.place || []).forEach(function (p) { if (protos[p.prefab]) addItem(p.prefab, p.at[0], p.at[2], { y: p.at[1], turn: p.turn || 0, locked: !!p.locked }); });
		commit(); msg("Opened " + items.length + " objects" + (missing ? "; " + missing + " were not in the library and were skipped." : ".")); return true;
	}

	/* ---------- camera loop ---------- */
	function frame() {
		if (!renderer.xr.isPresenting) {
			var w = cv.clientWidth, h = cv.clientHeight; if (cv.width !== w || cv.height !== h) { renderer.setSize(w, h, false); camera.aspect = w / h; camera.updateProjectionMatrix(); }
			camera.position.set(orb.tx + orb.d * Math.cos(orb.ph) * Math.sin(orb.th), orb.d * Math.sin(orb.ph), orb.tz + orb.d * Math.cos(orb.ph) * Math.cos(orb.th)); camera.lookAt(orb.tx, 0, orb.tz);
		} else vrStep();
		if (box) box.update();
		if (cmp && !renderer.xr.isPresenting) renderCompare(); else renderer.render(scene, camera);
	}

	/* ---------- VR ---------- */
	var ctl = [], hudMesh = null, hudCv = null, held = null, stickT = [0, 0], prevB = {};
	var vrRay = new THREE.Raycaster(), tmpM = new THREE.Matrix4(), tmpV = new THREE.Vector3();
	function hud() {
		if (!hudCv) return; var g = hudCv.getContext("2d"), o = selItem(); g.fillStyle = "rgba(20,26,40,.88)"; g.fillRect(0, 0, 512, 256); g.fillStyle = "#fff"; g.font = "28px sans-serif";
		var l = ["Prop: " + (placing || "none").replace(/_/g, " "), o ? "Selected: " + o.prefab.replace(/_/g, " ") : "Selected: none", o ? "Turn " + Math.round(o.turn * 180 / Math.PI) + "°  " + (o.locked ? "LOCKED" : "free") : "", "Snap " + (snapStep ? snapStep * 100 + " cm" : "free"), items.length + " objects"];
		l.forEach(function (t, i) { g.fillText(t, 16, 44 + i * 42); }); if (hudMesh) hudMesh.material.map.needsUpdate = true;
	}
	function setupVR() {
		if (ctl.length) return;
		for (var i = 0; i < 2; i++) {
			(function (i) {
				var c = renderer.xr.getController(i); c.userData = { i: i, hand: "", gp: null, held: null };
				var line = new THREE.Line(new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(), new THREE.Vector3(0, 0, -6)]), new THREE.LineBasicMaterial({ color: 0x2a5db0 })); c.add(line);
				c.addEventListener("connected", function (e) { c.userData.hand = e.data.handedness; c.userData.gp = e.data.gamepad; if (e.data.handedness === "left") c.add(hudMesh); });
				c.addEventListener("selectstart", function () { vrSelect(c); }); c.addEventListener("selectend", function () { vrDrop(c); });
				c.addEventListener("squeezestart", function () { var o = vrHover(c) || selItem(); if (o) { lockToggle(o); commit(); } });
				rig.add(c); ctl.push(c);
			})(i);
		}
		hudCv = document.createElement("canvas"); hudCv.width = 512; hudCv.height = 256;
		hudMesh = new THREE.Mesh(new THREE.PlaneGeometry(0.24, 0.12), new THREE.MeshBasicMaterial({ map: new THREE.CanvasTexture(hudCv), transparent: true })); hudMesh.position.set(0, 0.08, -0.1); hudMesh.rotation.x = -0.9; hud();
	}
	function vrRayFrom(c) { tmpM.identity().extractRotation(c.matrixWorld); vrRay.ray.origin.setFromMatrixPosition(c.matrixWorld); vrRay.ray.direction.set(0, 0, -1).applyMatrix4(tmpM); return vrRay; }
	function vrHover(c) { var h = vrRayFrom(c).intersectObjects(itemG.children, true); return h.length ? it(h[0].object.userData.id) : null; }
	function vrFloor(c) { var p = new THREE.Vector3(); return vrRayFrom(c).ray.intersectPlane(plane, p) ? p : null; }
	function vrSelect(c) {
		var o = vrHover(c), p = vrFloor(c);
		if (o) { select(o.id); if (o.locked) return; c.userData.held = { o: o, dx: p ? o.x - p.x : 0, dz: p ? o.z - p.z : 0, moved: false }; }
		else if (placing && p) { var n = addItem(placing, snap(p.x), snap(p.z), { turn: ghostTurn }); commit(); select(n.id); }
		else select(null);
	}
	function vrDrop(c) { var h = c.userData.held; c.userData.held = null; if (h && h.moved) commit(); }
	function vrStep() {
		var now = performance.now();
		ctl.forEach(function (c) {
			var u = c.userData, h = u.held, gp = u.gp; if (!gp) return;
			if (h) { var p = vrFloor(c); if (p && move(h.o, p.x + h.dx, p.z + h.dz)) h.moved = true; }
			var ax = gp.axes, sx = ax[2] || 0, sy = ax[3] || 0;
			if (u.hand === "left") { camera.getWorldDirection(tmpV); tmpV.y = 0; tmpV.normalize(); rig.position.addScaledVector(tmpV, -sy * 0.04); tmpV.set(-tmpV.z, 0, tmpV.x); rig.position.addScaledVector(tmpV, sx * 0.04); }
			else if (now - stickT[0] > 280) {
				var o = h ? h.o : selItem();
				if (Math.abs(sx) > 0.7 && o) { if (turnBy(o, sx > 0 ? 15 : -15)) commit(); stickT[0] = now; }
				else if (Math.abs(sy) > 0.7) { var names = lib.catalog.map(function (c2) { return c2.name; }), i = Math.max(0, names.indexOf(placing)); startPlacing(names[(i + (sy > 0 ? 1 : -1) + names.length) % names.length]); stickT[0] = now; }
			}
			var b = gp.buttons, k = u.hand;
			function press(n) { var on = b[n] && b[n].pressed, was = prevB[k + n]; prevB[k + n] = on; return on && !was; }
			if (press(5)) { var d = selItem(); if (d && !d.locked) { removeItem(d); commit(); } }
			if (press(4)) { k === "left" ? undo() : redo(); }
		});
		if (placing && ghost && ctl[1]) { var fp = vrFloor(ctl[1]) || vrFloor(ctl[0]); if (fp) { ghost.visible = true; ghost.position.set(snap(fp.x), 0, snap(fp.z)); } }
	}
	var vrBtn = $("vr");
	if (navigator.xr && navigator.xr.isSessionSupported) navigator.xr.isSessionSupported("immersive-vr").then(function (ok) { vrBtn.hidden = !ok; }).catch(function () {});
	var xrSession = null;
	vrBtn.onclick = function () {
		if (xrSession) { xrSession.end(); return; }
		navigator.xr.requestSession("immersive-vr", { optionalFeatures: ["local-floor"] }).then(function (s) {
			xrSession = s; setupVR(); renderer.xr.setReferenceSpaceType("local-floor"); renderer.xr.setSession(s); rig.position.set(room.w / 2, 0, room.d + 2); vrBtn.textContent = "Leave VR";
			s.addEventListener("end", function () { xrSession = null; vrBtn.textContent = "Enter VR"; rig.position.set(0, 0, 0); });
		}).catch(function (e) { msg("Could not start VR: " + e.message); });
	};

	/* ---------- start ---------- */
	function start(doc) {
		lib = doc; protos = SceneJson.buildPrefabs(THREE, lib);
		lib.catalog.forEach(function (c) { bounds[c.name] = SceneJson.bounds(lib.prefabs[c.name]); });
		var c = $("cat"); cats().forEach(function (k) { var o = document.createElement("option"); o.value = k; o.textContent = k[0].toUpperCase() + k.slice(1); c.appendChild(o); });
		fitFill(); buildRoom(); drawList(); hist = [snapshot()]; buildStart(); var had = false;
		try { var s = localStorage.getItem("spacer.designer.v1"); if (s) { restore(s); hist = [s]; had = true; } } catch (e) {}
		try { var hand = localStorage.getItem("spacer.designer.import"); if (hand) { localStorage.removeItem("spacer.designer.import"); var er = importFile("map.json", hand); if (!er) had = true; else $("stMsg").textContent = er; } } catch (e2) {}
		if (!had) $("start").hidden = false;
		refresh(); sunUpdate(); renderer.setAnimationLoop(frame);
		var hm = /room=([a-z0-9]{4,12})/.exec(location.hash); if (hm) { $("shCode").value = hm[1]; shareJoin(hm[1]); }
		window.DesignerAPI = {
			names: function () { return lib.catalog.map(function (c) { return c.name; }); },
			templates: function () { return Object.keys(TEMPLATES); },
			add: function (name, x, z, turnDeg) { if (!lib.catalog.some(function (c) { return c.name === name; })) return false; var o = addItem(name, x, z); o.turn = (turnDeg || 0) * Math.PI / 180; place(o); commit(); return true; },
			remove: function (name) { var n = 0; items.slice().forEach(function (o) { if (o.prefab === name && !o.locked) { removeItem(o); n++; } }); if (n) commit(); return n; },
			count: function () { return items.length; },
			grid: function () { return routeGrid(); }
		};
		if (window.__spacersTest) window.__designer = { items: function () { return plain(); }, selected: function () { return sel; }, count: function () { return items.length; }, overlaps: function () { return overlaps().count; }, doc: toDoc, load: loadDoc, lib: function () { return lib.catalog.length; }, setView: function (ph) { orb.ph = ph; }, project: function (x, z) { var v = new THREE.Vector3(x, 0, z).project(camera), r = cv.getBoundingClientRect(); return { x: r.left + (v.x + 1) / 2 * r.width, y: r.top + (1 - v.y) / 2 * r.height }; }, hist: function () { return hist.length; }, importFile: importFile, sunAngles: sunAngles, fit: function (n, w, h) { $("fitItem").value = n; $("fitDoor").value = w; $("fitH").value = h; fitRun(); return $("fitTxt").textContent; }, adv: function (v) { $("advOn").checked = v; advApply(); }, checks: function (pk, set) { $("kPack").value = pk; checksDraw(); Object.keys(set || {}).forEach(function (k) { $("k_" + k).value = set[k]; }); return checksRun(); }, sunOn: function (v) { $("sunOn").checked = v; sunUpdate(); }, route: function (a, b, w) { routeClear(); $("rCar").value = "0"; $("rW").value = w; rA = { x: a[0], z: a[1] }; rB = { x: b[0], z: b[1] }; routeRun(); return $("rTxt").textContent; }, shareJoin: shareJoin, shareText: function () { return $("shTxt").textContent; }, hasStruct: function () { return !!struct; }, templates: function () { return Object.keys(TEMPLATES); }, setSel: select };
	}
	fetch("assets/scenes/library.json").then(function (r) { return r.json(); }).then(start).catch(function (e) { msg("Could not load the prop library: " + e.message); });
})();
