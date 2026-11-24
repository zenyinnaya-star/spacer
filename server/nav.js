"use strict";
/**
 * Navigation on the server's occupancy grid: frontier exploration, A* routing, stop ordering.
 * All public functions take and return metres (world frame, +X right, +Y up).
 */
const DIRS = [
	[1, 0],
	[-1, 0],
	[0, 1],
	[0, -1]
];
const EXPLORE_PENALTY = 2.5,
	EXPLORE_RADIUS = 14; // same cost shape as the simulator, units: cells

const cellOf = (m, x, y) => {
	const cx = Math.floor(x / m.cell),
		cy = m.H - 1 - Math.floor(y / m.cell);
	return cx < 0 || cy < 0 || cx >= m.W || cy >= m.H ? -1 : cy * m.W + cx;
};
const toWorld = (m, i) => ({ x: ((i % m.W) + 0.5) * m.cell, y: (m.H - 1 - ((i / m.W) | 0) + 0.5) * m.cell });

/** Free cells at least `clear` cells from any wall; if that blocks everything, plain free cells. */
function passableMask(m, clear) {
	const { W, H, known: K } = m,
		ok = new Uint8Array(W * H);
	for (let i = 0; i < W * H; i++) {
		if (K[i] !== 1) continue;
		const x = i % W,
			y = (i / W) | 0;
		let good = true;
		for (let dy = -clear; dy <= clear && good; dy++)
			for (let dx = -clear; dx <= clear; dx++) {
				const nx = x + dx,
					ny = y + dy;
				if (nx >= 0 && ny >= 0 && nx < W && ny < H && K[ny * W + nx] === 2) {
					good = false;
					break;
				}
			}
		ok[i] = good ? 1 : 0;
	}
	return ok;
}

function nearestPassable(m, ok, i) {
	if (i < 0) return -1;
	if (ok[i]) return i;
	const { W, H } = m,
		seen = new Set([i]),
		q = [i];
	for (let h = 0; h < q.length && h < 400; h++) {
		const c = q[h],
			x = c % W,
			y = (c / W) | 0;
		for (const [dx, dy] of DIRS) {
			const nx = x + dx,
				ny = y + dy;
			if (nx < 0 || ny < 0 || nx >= W || ny >= H) continue;
			const n = ny * W + nx;
			if (seen.has(n)) continue;
			if (ok[n]) return n;
			seen.add(n);
			q.push(n);
		}
	}
	return -1;
}

/** Remove points that lie on a straight line so the car gets few waypoints. */
function simplify(cells, m) {
	if (cells.length < 3) return cells.map(i => toWorld(m, i));
	const out = [cells[0]];
	for (let k = 1; k < cells.length - 1; k++) {
		const a = cells[k - 1],
			b = cells[k],
			c = cells[k + 1];
		const d1 = [(b % m.W) - (a % m.W), ((b / m.W) | 0) - ((a / m.W) | 0)],
			d2 = [(c % m.W) - (b % m.W), ((c / m.W) | 0) - ((b / m.W) | 0)];
		if (d1[0] !== d2[0] || d1[1] !== d2[1]) out.push(b);
	}
	out.push(cells[cells.length - 1]);
	return out.map(i => toWorld(m, i));
}

/** A* between two world points over free cells (4-connected). Returns { path:[{x,y}], length_m } or null. */
function aStar(m, from, to) {
	let ok = passableMask(m, 1);
	let s = nearestPassable(m, ok, cellOf(m, from.x, from.y)),
		g = nearestPassable(m, ok, cellOf(m, to.x, to.y));
	if (s < 0 || g < 0) {
		ok = passableMask(m, 0);
		s = nearestPassable(m, ok, cellOf(m, from.x, from.y));
		g = nearestPassable(m, ok, cellOf(m, to.x, to.y));
	}
	if (s < 0 || g < 0) return null;
	const { W } = m,
		gx = g % W,
		gy = (g / W) | 0,
		heur = i => Math.abs((i % W) - gx) + Math.abs(((i / W) | 0) - gy);
	const gs = new Map([[s, 0]]),
		prev = new Map(),
		open = [[heur(s), s]],
		closed = new Set();
	while (open.length) {
		let bi = 0;
		for (let k = 1; k < open.length; k++) if (open[k][0] < open[bi][0]) bi = k; // grids are small, a linear scan is fine
		const [, cur] = open.splice(bi, 1)[0];
		if (closed.has(cur)) continue;
		closed.add(cur);
		if (cur === g) {
			const cells = [cur];
			for (let c = cur; prev.has(c); ) {
				c = prev.get(c);
				cells.push(c);
			}
			cells.reverse();
			return { path: simplify(cells, m), length_m: Math.round((cells.length - 1) * m.cell * 1000) / 1000 };
		}
		const x = cur % W,
			y = (cur / W) | 0;
		for (const [dx, dy] of DIRS) {
			const nx = x + dx,
				ny = y + dy;
			if (nx < 0 || ny < 0 || nx >= W || ny >= m.H) continue;
			const n = ny * W + nx;
			if (!ok[n] || closed.has(n)) continue;
			const ng = gs.get(cur) + 1;
			if (ng < (gs.get(n) ?? Infinity)) {
				gs.set(n, ng);
				prev.set(n, cur);
				open.push([ng + heur(n), n]);
			}
		}
	}
	return null;
}

/**
 * Pick the next frontier for a car. cost = steps to the frontier + a penalty for being close to the other cars' targets.
 * Returns { target:{x,y}, path:[{x,y}], cost } or null when nothing is left to explore.
 */
function nextFrontier(m, pos, otherTargets = []) {
	const ok = passableMask(m, 1),
		{ W, H, known: K } = m;
	const s = nearestPassable(m, ok, cellOf(m, pos.x, pos.y));
	if (s < 0) return null;
	const dist = new Int32Array(W * H).fill(-1),
		q = [s];
	dist[s] = 0;
	for (let h = 0; h < q.length; h++) {
		const c = q[h],
			x = c % W,
			y = (c / W) | 0;
		for (const [dx, dy] of DIRS) {
			const nx = x + dx,
				ny = y + dy;
			if (nx < 0 || ny < 0 || nx >= W || ny >= H) continue;
			const n = ny * W + nx;
			if (dist[n] >= 0 || !ok[n]) continue;
			dist[n] = dist[c] + 1;
			q.push(n);
		}
	}
	const others = otherTargets
		.map(t => cellOf(m, t.x, t.y))
		.filter(i => i >= 0)
		.map(i => [i % W, (i / W) | 0]);
	let best = -1,
		bestCost = Infinity;
	for (const i of q) {
		const x = i % W,
			y = (i / W) | 0;
		const edge = (x > 0 && K[i - 1] === 0) || (x < W - 1 && K[i + 1] === 0) || (y > 0 && K[i - W] === 0) || (y < H - 1 && K[i + W] === 0);
		if (!edge || dist[i] < 2) continue;
		let pen = 0;
		for (const [ox, oy] of others) pen += EXPLORE_PENALTY * Math.max(0, EXPLORE_RADIUS - Math.hypot(x - ox, y - oy));
		const cost = dist[i] + pen;
		if (cost < bestCost) {
			bestCost = cost;
			best = i;
		}
	}
	if (best < 0) return null;
	const target = toWorld(m, best),
		route = aStar(m, pos, target);
	return { target, path: route ? route.path : [target], cost: Math.round(bestCost * 10) / 10 };
}

/** Order stops (nearest neighbour, then 2-opt) and return the full path. `start` may be null. */
function planRoute(m, start, stops) {
	const pts = (start ? [start] : []).concat(stops),
		off = start ? 1 : 0,
		n = pts.length,
		D = Array.from({ length: n }, () => new Array(n).fill(Infinity)),
		legs = new Map();
	for (let a = 0; a < n; a++) {
		D[a][a] = 0;
		for (let b = a + 1; b < n; b++) {
			const r = aStar(m, pts[a], pts[b]);
			if (r) {
				D[a][b] = D[b][a] = r.length_m;
				legs.set(a + "," + b, r.path);
				legs.set(b + "," + a, r.path.slice().reverse());
			}
		}
	}
	const first = start ? 0 : 0,
		rest = pts.map((_, i) => i).filter(i => i !== first);
	let order = [first];
	while (rest.length) {
		const last = order[order.length - 1];
		let bi = 0;
		rest.forEach((c, k) => {
			if (D[last][c] < D[last][rest[bi]]) bi = k;
		});
		order.push(rest.splice(bi, 1)[0]);
	}
	const len = o => o.slice(1).reduce((s, c, k) => s + D[o[k]][c], 0);
	for (let improved = true; improved; ) {
		improved = false;
		for (let i = 1; i < order.length - 1 && !improved; i++)
			for (let j = i + 1; j < order.length; j++) {
				const cand = order.slice(0, i).concat(order.slice(i, j + 1).reverse(), order.slice(j + 1));
				if (len(cand) + 1e-9 < len(order)) {
					order = cand;
					improved = true;
					break;
				}
			}
	}
	const total = len(order);
	if (!Number.isFinite(total)) return { error: "some stops cannot be reached over known free space" };
	const path = [];
	order.slice(1).forEach((c, k) => {
		const leg = legs.get(order[k] + "," + c);
		leg.forEach((p, j) => {
			if (!(k && !j)) path.push(p);
		});
	});
	return { order: order.filter(i => i >= off).map(i => i - off), length_m: Math.round(total * 1000) / 1000, path };
}

module.exports = { cellOf, toWorld, aStar, nextFrontier, planRoute };
