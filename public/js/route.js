/* Route fit: can something of a given width get from A to B? Works on a grid of blocked cells.
 * Finds the route whose narrowest point is as wide as possible (widest-path search on the distance to the nearest obstacle),
 * so the answer is both "does it fit" and "how tight is the tightest spot". Works in the browser and in Node.
 *   Route.fit({ W, H, cell, blocked: Uint8Array(W*H) }, [cx, cy], [cx, cy]) -> { found, width, path: [[cx, cy]...] } width in metres. */
(function (root) {
	"use strict";
	function clearance(g) {   /* distance (metres) from each free cell centre to the nearest blocked cell, chamfer 3-4 */
		var W = g.W, H = g.H, INF = 1e9, d = new Float32Array(W * H), i, x, y;
		for (i = 0; i < W * H; i++) d[i] = g.blocked[i] ? 0 : INF;
		for (y = 0; y < H; y++) for (x = 0; x < W; x++) { i = y * W + x; if (!d[i]) continue; var v = d[i];
			if (x > 0) v = Math.min(v, d[i - 1] + 3); if (y > 0) { v = Math.min(v, d[i - W] + 3); if (x > 0) v = Math.min(v, d[i - W - 1] + 4); if (x < W - 1) v = Math.min(v, d[i - W + 1] + 4); } d[i] = v; }
		for (y = H - 1; y >= 0; y--) for (x = W - 1; x >= 0; x--) { i = y * W + x; if (!d[i]) continue; var w = d[i];
			if (x < W - 1) w = Math.min(w, d[i + 1] + 3); if (y < H - 1) { w = Math.min(w, d[i + W] + 3); if (x < W - 1) w = Math.min(w, d[i + W + 1] + 4); if (x > 0) w = Math.min(w, d[i + W - 1] + 4); } d[i] = w; }
		for (i = 0; i < W * H; i++) d[i] = d[i] >= INF ? 1e6 : d[i] * g.cell / 3;   /* chamfer units: 3 per cell */
		return d;
	}
	function Heap() { this.a = []; }
	Heap.prototype.push = function (k, v) { var a = this.a, i = a.length; a.push([k, v]); while (i > 0) { var p = (i - 1) >> 1; if (a[p][0] >= a[i][0]) break; var t = a[p]; a[p] = a[i]; a[i] = t; i = p; } };
	Heap.prototype.pop = function () { var a = this.a, top = a[0], last = a.pop(); if (a.length) { a[0] = last; var i = 0, n = a.length; for (;;) { var l = 2 * i + 1, r = l + 1, m = i; if (l < n && a[l][0] > a[m][0]) m = l; if (r < n && a[r][0] > a[m][0]) m = r; if (m === i) break; var t = a[m]; a[m] = a[i]; a[i] = t; i = m; } } return top; };
	function fit(g, from, to) {
		var W = g.W, H = g.H, d = clearance(g), s = from[1] * W + from[0], e = to[1] * W + to[0];
		if (from[0] < 0 || from[1] < 0 || from[0] >= W || from[1] >= H || to[0] < 0 || to[1] < 0 || to[0] >= W || to[1] >= H) return { found: false, width: 0, path: [], why: "A point is outside the room." };
		if (g.blocked[s] || g.blocked[e]) return { found: false, width: 0, path: [], why: "A point sits on a wall or an object." };
		var best = new Float32Array(W * H).fill(-1), prev = new Int32Array(W * H).fill(-1), h = new Heap(); best[s] = d[s]; h.push(d[s], s);
		while (h.a.length) { var top = h.pop(), c = top[1]; if (top[0] < best[c]) continue; if (c === e) break;
			var cx = c % W, cy = (c / W) | 0;
			for (var dy = -1; dy <= 1; dy++) for (var dx = -1; dx <= 1; dx++) { if (!dx && !dy) continue; var nx = cx + dx, ny = cy + dy; if (nx < 0 || ny < 0 || nx >= W || ny >= H) continue;
				var n = ny * W + nx; if (g.blocked[n]) continue; if (dx && dy && (g.blocked[cy * W + nx] || g.blocked[ny * W + cx])) continue;
				var w = Math.min(top[0], d[n]); if (w > best[n]) { best[n] = w; prev[n] = c; h.push(w, n); } } }
		if (best[e] < 0) return { found: false, width: 0, path: [], why: "There is no way through." };
		var path = []; for (var k = e; k >= 0; k = prev[k]) path.push([k % W, (k / W) | 0]); path.reverse();
		return { found: true, width: best[e] * 2, path: path };   /* clearance is to the nearest wall from the centre, so the gap is twice it */
	}
	var api = { fit: fit, clearance: clearance };
	root.Route = api; if (typeof module !== "undefined" && module.exports) module.exports = api;
})(typeof window !== "undefined" ? window : globalThis);
