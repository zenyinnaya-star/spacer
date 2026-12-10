/* Light premium motion: card spotlight that follows the pointer, magnetic buttons. */
(function () {
	"use strict";
	if (matchMedia("(prefers-reduced-motion: reduce)").matches) return;
	document.documentElement.classList.add("mo");
	/* ambient scan field behind every page */
	var cv = document.createElement("canvas");
	cv.className = "ambient";
	cv.setAttribute("aria-hidden", "true");
	document.body.insertBefore(cv, document.body.firstChild);
	var cx = cv.getContext("2d"), W = 0, H = 0, dpr = 1, last = 0, on = true;
	function sz() { dpr = Math.min(2, devicePixelRatio || 1); W = innerWidth; H = innerHeight; cv.width = W * dpr; cv.height = H * dpr; cv.style.width = W + "px"; cv.style.height = H + "px"; }
	sz(); addEventListener("resize", sz);
	document.addEventListener("visibilitychange", function () { on = !document.hidden; });
	var pts = [[0.2, 0.3, "18,163,107"], [0.8, 0.7, "232,137,12"], [0.55, 0.2, "29,120,214"]];
	function draw(now) {
		requestAnimationFrame(draw);
		if (!on || now - last < 33) return;
		last = now;
		var t = now / 1000;
		cx.setTransform(dpr, 0, 0, dpr, 0, 0);
		cx.clearRect(0, 0, W, H);
		cx.fillStyle = "rgba(29,120,214,.28)";
		var g = 36, ox = (t * 6) % g, oy = (t * 3) % g;
		for (var x = -g + ox; x < W + g; x += g) for (var y = -g + oy; y < H + g; y += g) cx.fillRect(x, y, 1.5, 1.5);
		pts.forEach(function (p, i) {
			var px = (p[0] + Math.sin(t * 0.08 + i * 2) * 0.18) * W, py = (p[1] + Math.cos(t * 0.06 + i * 3) * 0.2) * H;
			for (var k = 0; k < 3; k++) {
				var ph = ((t * 0.22 + k / 3 + i * 0.3) % 1), r = ph * Math.min(W, H) * 0.5;
				cx.strokeStyle = "rgba(" + p[2] + "," + (0.42 * (1 - ph)) + ")";
				cx.lineWidth = 1.2;
				cx.beginPath(); cx.arc(px, py, r, 0, 6.2832); cx.stroke();
			}
			cx.fillStyle = "rgba(" + p[2] + ",.45)"; cx.beginPath(); cx.arc(px, py, 3, 0, 6.2832); cx.fill();
		});
	}
	requestAnimationFrame(draw);
	if (matchMedia("(hover: none)").matches) return;
	document.addEventListener("pointermove", function (e) {
		var c = e.target.closest && e.target.closest(".card, .persona");
		if (c) {
			var r = c.getBoundingClientRect();
			c.style.setProperty("--mx", e.clientX - r.left + "px");
			c.style.setProperty("--my", e.clientY - r.top + "px");
		}
		var b = e.target.closest && e.target.closest(".btn");
		if (b) {
			var q = b.getBoundingClientRect();
			b.style.transform = "translate(" + (e.clientX - q.left - q.width / 2) * 0.12 + "px," + (e.clientY - q.top - q.height / 2) * 0.2 + "px)";
		}
	}, { passive: true });
	document.addEventListener("pointerout", function (e) {
		var b = e.target.closest && e.target.closest(".btn");
		if (b) b.style.transform = "";
	});
})();
