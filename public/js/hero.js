/* Hero: a floor plan that draws itself. Two robots sweep lidar rays and the walls they
   touch light up. Drawn in code (no video file), driven by scroll plus a slow intro. */
(function () {
	"use strict";
	var stage = document.querySelector(".film .stage");
	if (!stage) return;
	var reduce = window.matchMedia && matchMedia("(prefers-reduced-motion: reduce)").matches;
	var cv = document.createElement("canvas");
	cv.className = "heroscan";
	cv.setAttribute("aria-hidden", "true");
	stage.insertBefore(cv, stage.firstChild);
	var ctx = cv.getContext("2d"), W = 0, H = 0, dpr = 1;
	/* plan in a 100 x 60 unit box */
	var segs = [
		[0,0,100,0],[100,0,100,60],[100,60,0,60],[0,60,0,0],
		[30,0,30,26],[30,38,30,60],[0,26,18,26],[18,26,18,38],
		[60,0,60,20],[60,32,60,60],[60,32,82,32],[82,32,82,48],
		[44,14,44,22],[44,22,52,22],[74,12,92,12],[74,12,74,22]
	];
	var paths = [
		{c: "#12a36b", p: [[6,40],[24,40],[24,13],[40,10],[50,30],[48,46],[56,52]]},
		{c: "#e8890c", p: [[94,54],[70,54],[66,40],[66,10],[84,22],[90,8]]}
	];
	function at(path, u) {
		var L = [], tot = 0, i;
		for (i = 0; i < path.length - 1; i++) { var d = Math.hypot(path[i+1][0]-path[i][0], path[i+1][1]-path[i][1]); L.push(d); tot += d; }
		var s = u * tot;
		for (i = 0; i < L.length; i++) { if (s <= L[i]) { var f = L[i] ? s / L[i] : 0; return [path[i][0] + (path[i+1][0]-path[i][0]) * f, path[i][1] + (path[i+1][1]-path[i][1]) * f]; } s -= L[i]; }
		return path[path.length - 1];
	}
	/* when does each wall first get seen */
	var seen = segs.map(function (g) {
		var mx = (g[0]+g[2])/2, my = (g[1]+g[3])/2, best = 2;
		paths.forEach(function (pa) { for (var u = 0; u <= 1; u += 0.01) { var q = at(pa.p, u); if (Math.hypot(q[0]-mx, q[1]-my) < 16 && u < best) { best = u; break; } } });
		return best;
	});
	function ray(x, y, a) {
		var dx = Math.cos(a), dy = Math.sin(a), best = 70;
		segs.forEach(function (g) {
			var sx = g[2]-g[0], sy = g[3]-g[1], den = dx*sy - dy*sx;
			if (Math.abs(den) < 1e-6) return;
			var t = ((g[0]-x)*sy - (g[1]-y)*sx) / den, s = ((g[0]-x)*dy - (g[1]-y)*dx) / den;
			if (t > 0.5 && s >= 0 && s <= 1 && t < best) best = t;
		});
		return best;
	}
	function size() {
		dpr = Math.min(2, window.devicePixelRatio || 1);
		W = stage.clientWidth; H = stage.clientHeight;
		cv.width = W * dpr; cv.height = H * dpr; cv.style.width = W + "px"; cv.style.height = H + "px";
	}
	var prog = 0, t0 = performance.now(), visible = true;
	window.__heroPaint = function (p) { prog = p; };
	function frame(now) {
		requestAnimationFrame(frame);
		if (!visible) return;
		var t = (now - t0) / 1000;
		var intro = reduce ? 0.6 : Math.min(0.45, t * 0.07);
		var u = Math.min(1, intro + prog * 0.9);
		var sc = Math.min(W * 0.38 / 100, H * 0.62 / 60);
		var ox = W - 100 * sc - Math.max(24, W * 0.04), oy = (H - 60 * sc) / 2;
		ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
		ctx.clearRect(0, 0, W, H);
		ctx.save(); ctx.translate(ox, oy); ctx.scale(sc, sc);
		ctx.lineCap = "round";
		segs.forEach(function (g, i) {
			var a = Math.max(0, Math.min(1, (u - seen[i]) / 0.06));
			if (a <= 0) return;
			ctx.strokeStyle = "rgba(42,61,94," + (0.15 + 0.85 * a) + ")";
			ctx.lineWidth = 1.1 + (1 - a) * 1.6;
			ctx.beginPath(); ctx.moveTo(g[0], g[1]); ctx.lineTo(g[2], g[3]); ctx.stroke();
		});
		paths.forEach(function (pa, k) {
			var q = at(pa.p, u);
			/* trail */
			ctx.strokeStyle = pa.c; ctx.globalAlpha = 0.35; ctx.lineWidth = 0.5; ctx.setLineDash([1.2, 1.4]);
			ctx.beginPath(); ctx.moveTo(pa.p[0][0], pa.p[0][1]);
			for (var s = 0.02; s < u; s += 0.02) { var r = at(pa.p, s); ctx.lineTo(r[0], r[1]); }
			ctx.lineTo(q[0], q[1]); ctx.stroke(); ctx.setLineDash([]);
			/* rays */
			var N = 40, base = t * (k ? -0.9 : 0.9);
			ctx.lineWidth = 0.3;
			for (var n = 0; n < N; n++) {
				var ang = base + n / N * 6.2832, d = ray(q[0], q[1], ang);
				var g2 = ctx.createLinearGradient(q[0], q[1], q[0] + Math.cos(ang) * d, q[1] + Math.sin(ang) * d);
				g2.addColorStop(0, pa.c); g2.addColorStop(1, "rgba(29,120,214,0)");
				ctx.globalAlpha = 0.85; ctx.strokeStyle = g2;
				ctx.beginPath(); ctx.moveTo(q[0], q[1]); ctx.lineTo(q[0] + Math.cos(ang) * d, q[1] + Math.sin(ang) * d); ctx.stroke();
			}
			ctx.globalAlpha = 1;
			var pulse = 1.6 + Math.sin(t * 3 + k) * 0.35;
			ctx.fillStyle = pa.c; ctx.beginPath(); ctx.arc(q[0], q[1], 1.5, 0, 6.2832); ctx.fill();
			ctx.globalAlpha = 0.25; ctx.beginPath(); ctx.arc(q[0], q[1], 1.5 + pulse, 0, 6.2832); ctx.fill(); ctx.globalAlpha = 1;
		});
		ctx.restore();
	}
	size();
	window.addEventListener("resize", size);
	if ("IntersectionObserver" in window) new IntersectionObserver(function (e) { visible = e[0].isIntersecting; }).observe(stage);
	requestAnimationFrame(frame);
})();
