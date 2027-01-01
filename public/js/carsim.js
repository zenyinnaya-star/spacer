/* Simulated cars that map the room designed in the Designer.
 * Two cars read four ultrasonic distances, mark what they see on a shared map, and drive to the nearest unexplored edge. Nothing here reaches a server. */
(function () {
	"use strict";
	var $ = function (id) { return document.getElementById(id); };
	var MC = 0.25, RANGE = 3, SPEED = 1.1, R = 0.16;
	var G, W, H, cell, blk, CW, CH, known, owner, bad, okc, cars, run = false, raf = 0, last = 0, total = 0, done = false;
	function free(x, z) { var ix = Math.floor(x / cell), iz = Math.floor(z / cell); return ix >= 0 && iz >= 0 && ix < W && iz < H && !blk[iz * W + ix]; }
	function roomy(x, z) { for (var a = 0; a < 8; a++) if (!free(x + Math.cos(a * 0.785) * R, z + Math.sin(a * 0.785) * R)) return false; return free(x, z); }
	function ray(x, z, ang) {
		var dx = Math.cos(ang), dz = Math.sin(ang), d = 0, step = cell;
		while (d < RANGE) { d += step; if (!free(x + dx * d, z + dz * d)) return { d: d, hit: true }; }
		return { d: RANGE, hit: false };
	}
	function ci(x) { return Math.floor(x / MC); }
	function mark(x, z, v, who) { var a = ci(x), b = ci(z); if (a < 0 || b < 0 || a >= CW || b >= CH) return; var k = b * CW + a; if (v === 2 || known[k] === 0) { known[k] = v; owner[k] = who; } }
	function sense(c) {
		[0, 1.5708, 3.1416, 4.7124].forEach(function (o) {
			var a = c.th + o + (Math.random() - 0.5) * 0.06, r = ray(c.x, c.z, a), dx = Math.cos(a), dz = Math.sin(a);
			for (var d = 0; d < r.d - MC * 0.5; d += MC * 0.5) mark(c.x + dx * d, c.z + dz * d, 1, c.id);
			if (r.hit) mark(c.x + dx * (r.d + 0.02), c.z + dz * (r.d + 0.02), 2, c.id);
		});
	}
	function cellFree(a, b) { if (a < 0 || b < 0 || a >= CW || b >= CH) return false; var k = b * CW + a; if (known[k] !== 1 || bad[k]) return false; if (!okc[k]) okc[k] = roomy((a + 0.5) * MC, (b + 0.5) * MC) ? 1 : 2; return okc[k] === 1; }
	function plan(c, taken) {
		var sa = ci(c.x), sb = ci(c.z), seen = new Int32Array(CW * CH).fill(-1), q = [sb * CW + sa], qi = 0; seen[q[0]] = q[0];
		while (qi < q.length) {
			var k = q[qi++], a = k % CW, b = (k - a) / CW, front = false;
			[[1, 0], [-1, 0], [0, 1], [0, -1]].forEach(function (d) { var na = a + d[0], nb = b + d[1]; if (na >= 0 && nb >= 0 && na < CW && nb < CH && known[nb * CW + na] === 0) front = true; });
			if (front && k !== q[0] && taken.every(function (t) { return Math.abs(t.a - a) + Math.abs(t.b - b) > 6; })) {
				var path = [], cur = k; while (cur !== q[0]) { path.push({ a: cur % CW, b: Math.floor(cur / CW) }); cur = seen[cur]; } path.reverse(); return { goal: { a: a, b: b }, path: path };
			}
			[[1, 0], [-1, 0], [0, 1], [0, -1]].forEach(function (d) { var na = a + d[0], nb = b + d[1], nk = nb * CW + na; if (cellFree(na, nb) && seen[nk] < 0) { seen[nk] = k; q.push(nk); } });
		}
		return null;
	}
	function startSpot(fx, fz) {
		var best = null, bd = 1e9;
		for (var z = 0.4; z < H * cell; z += 0.25) for (var x = 0.4; x < W * cell; x += 0.25) { if (!roomy(x, z)) continue; var d = Math.hypot(x - fx, z - fz); if (d < bd) { bd = d; best = { x: x, z: z }; } }
		return best;
	}
	function setup() {
		G = window.DesignerAPI.grid(); W = G.W; H = G.H; cell = G.cell; blk = G.blocked;
		CW = Math.ceil(W * cell / MC); CH = Math.ceil(H * cell / MC); known = new Uint8Array(CW * CH); owner = new Uint8Array(CW * CH); bad = new Uint8Array(CW * CH); okc = new Uint8Array(CW * CH);
		total = 0; for (var b = 0; b < CH; b++) for (var a = 0; a < CW; a++) if (roomy((a + 0.5) * MC, (b + 0.5) * MC)) total++;
		var s1 = startSpot(0.6, 0.6), s2 = startSpot(W * cell - 0.6, H * cell - 0.6);
		if (!s1) return false; if (!s2) s2 = s1;
		cars = [{ id: 1, x: s1.x, z: s1.z, th: 0, path: [], goal: null, col: "#2563eb" }, { id: 2, x: s2.x, z: s2.z, th: 3.14, path: [], goal: null, col: "#191a23" }];
		done = false; cars.forEach(sense); return true;
	}
	function coverage() { var n = 0; for (var i = 0; i < known.length; i++) if (known[i] === 1) n++; return total ? Math.min(100, Math.round(n / total * 100)) : 0; }
	function step(dt) {
		cars.forEach(function (c) {
			if (!c.path.length) {
				var other = cars.filter(function (o) { return o !== c && o.goal; }).map(function (o) { return o.goal; });
				var p = plan(c, other); if (!p) { c.goal = null; return; } c.path = p.path; c.goal = p.goal;
			}
			var t = c.path[0]; if (!t) return;
			var tx = (t.a + 0.5) * MC, tz = (t.b + 0.5) * MC, d = Math.hypot(tx - c.x, tz - c.z), mv = Math.min(d, SPEED * dt);
			if (d < 0.02) { c.path.shift(); return; }
			var nx = c.x + (tx - c.x) / d * mv, nz = c.z + (tz - c.z) / d * mv;
			if (roomy(nx, nz)) { c.x = nx; c.z = nz; c.th = Math.atan2(tz - c.z, tx - c.x); c.stuck = 0; } else { c.stuck = (c.stuck || 0) + 1; if (c.stuck > 3) { if (c.goal) bad[c.goal.b * CW + c.goal.a] = 1; bad[t.b * CW + t.a] = 1; c.path = []; c.stuck = 0; } }
			if (!c.path.length || (c.path.length && d - mv < 0.02)) { if (c.path.length) c.path.shift(); }
			sense(c); if (known[ci(c.z) * CW + ci(c.x)] === 2) c.path = [];
		});
	}
	function draw() {
		var cv = $("simMap"), sx = cv.width / CW, sz = cv.height / CH, g = cv.getContext("2d");
		cv.height = Math.round(cv.width * CH / CW); sz = cv.height / CH; g = cv.getContext("2d");
		g.fillStyle = "#e7e9ef"; g.fillRect(0, 0, cv.width, cv.height);
		for (var b = 0; b < CH; b++) for (var a = 0; a < CW; a++) { var v = known[b * CW + a]; if (!v) continue; g.fillStyle = v === 2 ? "#191a23" : (owner[b * CW + a] === 1 ? "#cfe0fd" : "#fff"); g.fillRect(a * sx, b * sz, Math.ceil(sx), Math.ceil(sz)); }
		cars.forEach(function (c) { g.fillStyle = c.col; g.strokeStyle = "#fff"; g.lineWidth = 2; g.beginPath(); g.arc(c.x / MC * sx, c.z / MC * sz, 5, 0, 6.3); g.fill(); g.stroke(); });
		var cov = coverage(); $("simCov").textContent = cov + "%"; $("simTxt").textContent = done ? "Done: " + cov + "% of the reachable floor mapped." : (run ? "Mapping: " + cov + "%" : "Paused at " + cov + "%.");
	}
	function loop(t) {
		if (!run) return; var dt = Math.min(0.05, (t - last) / 1000); last = t; var sp = +$("simSpeed").value || 3;
		for (var i = 0; i < sp; i++) step(dt);
		if (cars.every(function (c) { return !c.goal && !c.path.length; })) { done = true; run = false; }
		draw(); if (run) raf = requestAnimationFrame(loop);
	}
	$("simGo").onclick = function () {
		if (run) return; if (!cars || done) { if (!setup()) { $("simTxt").textContent = "No open floor to drive on. Start from a room first."; return; } }
		$("simBox").hidden = false; run = true; done = false; last = performance.now(); raf = requestAnimationFrame(loop);
	};
	$("simPause").onclick = function () { run = false; if (cars) draw(); };
	$("simReset").onclick = function () { run = false; cancelAnimationFrame(raf); cars = null; $("simBox").hidden = true; $("simTxt").textContent = "Ready."; };
	window.CarSim = { start: function () { $("simGo").click(); }, stop: function () { $("simPause").click(); }, reset: function () { $("simReset").click(); }, coverage: function () { return cars ? coverage() : 0; } };
})();
