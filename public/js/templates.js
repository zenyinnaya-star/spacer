/* Room templates, shared by the Designer and the command line. */
(function (root) {
	"use strict";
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
	var api = { rect: rect, wallGap: wallGap, TEMPLATES: TEMPLATES };
	root.SpacerTemplates = api;
	if (typeof module !== "undefined" && module.exports) module.exports = api;
})(typeof window !== "undefined" ? window : globalThis);
