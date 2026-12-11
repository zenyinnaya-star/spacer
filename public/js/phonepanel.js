/* Dashboard card: shows the path a phone walked. Fed from the server's "phone" field. */
(function () {
	"use strict";
	const cv = document.getElementById("phoneCanvas");
	if (!cv) return;
	const ctx = cv.getContext("2d");
	const $ = id => document.getElementById(id);
	function css(n, f) {
		return getComputedStyle(document.documentElement).getPropertyValue(n).trim() || f;
	}
	function draw(p) {
		const dpr = window.devicePixelRatio || 1,
			W = cv.clientWidth,
			H = cv.clientHeight;
		if (cv.width !== W * dpr) {
			cv.width = W * dpr;
			cv.height = H * dpr;
		}
		ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
		ctx.clearRect(0, 0, W, H);
		const pts = p.path || [];
		if (pts.length < 1) {
			ctx.fillStyle = css("--muted", "#6b7280");
			ctx.font = "13px system-ui,sans-serif";
			ctx.textAlign = "center";
			ctx.fillText("No phone connected yet", W / 2, H / 2);
			return;
		}
		let x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity;
		pts.forEach(q => {
			x0 = Math.min(x0, q[0]); x1 = Math.max(x1, q[0]);
			y0 = Math.min(y0, q[1]); y1 = Math.max(y1, q[1]);
		});
		const span = Math.max(x1 - x0, y1 - y0, 4), pad = 24;
		const s = (Math.min(W, H) - pad * 2) / span;
		const cx = (x0 + x1) / 2, cy = (y0 + y1) / 2;
		const X = x => W / 2 + (x - cx) * s, Y = y => H / 2 - (y - cy) * s;
		ctx.strokeStyle = css("--line", "#e5e7eb");
		ctx.lineWidth = 1;
		ctx.strokeRect(0.5, 0.5, W - 1, H - 1);
		ctx.strokeStyle = css("--accent", "#1d78d6");
		ctx.lineWidth = 2.5;
		ctx.lineJoin = "round";
		ctx.beginPath();
		pts.forEach((q, i) => (i ? ctx.lineTo(X(q[0]), Y(q[1])) : ctx.moveTo(X(q[0]), Y(q[1]))));
		ctx.stroke();
		const a = pts[0], b = pts[pts.length - 1];
		ctx.fillStyle = "#12a36b";
		ctx.beginPath(); ctx.arc(X(a[0]), Y(a[1]), 5, 0, 7); ctx.fill();
		ctx.fillStyle = "#e8890c";
		ctx.beginPath(); ctx.arc(X(b[0]), Y(b[1]), 6, 0, 7); ctx.fill();
		ctx.fillStyle = css("--muted", "#6b7280");
		ctx.font = "11px system-ui,sans-serif";
		ctx.textAlign = "left";
		ctx.fillText("Scale: " + (span >= 10 ? Math.round(span) : span.toFixed(1)) + " m across", 8, H - 8);
	}
	window.__phone = function (p) {
		if (!p) return;
		$("phoneState").textContent = p.connected ? "Phone connected" : p.points ? "Phone idle" : "Waiting for a phone";
		$("phoneState").className = "pillbtn" + (p.connected ? " on" : "");
		$("phoneSteps").textContent = p.steps;
		$("phoneDist").textContent = p.distance_m.toFixed(1) + " m";
		$("phoneMode").textContent = p.mode === "simulated" ? "Simulated walk" : p.mode === "sensors" ? "Phone sensors" : "None";
		window.__phoneLast = p;
		draw(p);
	};
	window.addEventListener("resize", () => window.__phoneLast && draw(window.__phoneLast));
	draw({ path: [] });
})();
