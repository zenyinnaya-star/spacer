/* Light premium motion: card spotlight that follows the pointer, magnetic buttons. */
(function () {
	"use strict";
	if (matchMedia("(prefers-reduced-motion: reduce)").matches || matchMedia("(hover: none)").matches) return;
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
