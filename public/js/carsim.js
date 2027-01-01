/* Simulated cars that map the room designed in the Designer. The engine lives in carcore.js; this file is the buttons and the live map. */
(function () {
	"use strict";
	var $ = function (id) { return document.getElementById(id); };
	var core = null, cars = null, known, owner, CW, CH, MC = 0.25, run = false, raf = 0, last = 0, done = false;
	function setup() { core = window.CarCore.create(window.DesignerAPI.grid()); if (!core) return false; cars = core.cars; known = core.known; owner = core.owner; CW = core.CW; CH = core.CH; done = false; return true; }
	function coverage() { return core ? core.coverage() : 0; }
	function step(dt) { core.step(dt); }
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
