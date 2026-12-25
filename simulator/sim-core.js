const CW = 9,
	CH = 5,
	PITCH = 4,
	W = CW * PITCH + 1,
	H = CH * PITCH + 1,
	CELL_MM = 50,
	RANGE = 11,
	RAYS = 16,
	SPEED = 5;

function rng(a) {
	return function () {
		a |= 0;
		a = (a + 0x6d2b79f5) | 0;
		let t = Math.imul(a ^ (a >>> 15), 1 | a);
		t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
		return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
	};
}

function makeTruth(seed) {
	const rnd = rng(seed),
		truth = new Uint8Array(W * H).fill(1),
		seen = new Uint8Array(CW * CH);
	const room = (cx, cy) => {
		for (let dy = 1; dy < PITCH; dy++) for (let dx = 1; dx < PITCH; dx++) truth[(cy * PITCH + dy) * W + cx * PITCH + dx] = 0;
	};
	const link = (ax, ay, bx, by) => {
		if (bx !== ax) {
			const x = Math.max(ax, bx) * PITCH;
			for (let dy = 1; dy < PITCH; dy++) truth[(ay * PITCH + dy) * W + x] = 0;
		} else {
			const y = Math.max(ay, by) * PITCH;
			for (let dx = 1; dx < PITCH; dx++) truth[y * W + ax * PITCH + dx] = 0;
		}
	};
	const stack = [[0, 0]];
	seen[0] = 1;
	room(0, 0);
	const dirs = [
		[1, 0],
		[-1, 0],
		[0, 1],
		[0, -1]
	];
	while (stack.length) {
		const [x, y] = stack[stack.length - 1];
		const nb = dirs.map(d => [x + d[0], y + d[1]]).filter(([a, b]) => a >= 0 && b >= 0 && a < CW && b < CH && !seen[b * CW + a]);
		if (!nb.length) {
			stack.pop();
			continue;
		}
		const [nx, ny] = nb[Math.floor(rnd() * nb.length)];
		seen[ny * CW + nx] = 1;
		room(nx, ny);
		link(x, y, nx, ny);
		stack.push([nx, ny]);
	}
	for (let k = 0; k < 8; k++) {
		const x = Math.floor(rnd() * CW),
			y = Math.floor(rnd() * CH),
			d = dirs[Math.floor(rnd() * 4)],
			a = x + d[0],
			b = y + d[1];
		if (a >= 0 && b >= 0 && a < CW && b < CH) link(x, y, a, b);
	}
	return truth;
}

function newSim(seed) {
	const truth = makeTruth(seed);
	let totalFree = 0;
	for (let i = 0; i < truth.length; i++) if (truth[i] === 0) totalFree++;
	const sx = 2.5,
		sy = 2 * PITCH + 2.5;
	const mk = (id, n, h) => ({ id, n, x: sx, y: sy, hdg: h, path: [], target: -1, trail: [[sx, sy]], dist: 0, status: "scanning", ends: [], atCenter: true, lastTx: sx, lastTy: sy });
	const S = { seed, truth, known: new Uint8Array(W * H), owner: new Uint8Array(W * H), freeKnown: 0, totalFree, robots: [mk("R1", 1, 0), mk("R2", 2, Math.PI)], t: 0, done: false, doneT: 0, idleT: 0 };
	S.robots.forEach(r => scan(S, r));
	return S;
}

function markCell(S, i, v, own) {
	if (S.known[i] === 0) {
		S.known[i] = v;
		S.owner[i] = own;
		if (v === 1) S.freeKnown++;
	}
}

function scan(S, r) {
	const ends = r.ends;
	ends.length = 0;
	markCell(S, Math.floor(r.y) * W + Math.floor(r.x), 1, r.n);
	for (let k = 0; k < RAYS; k++) {
		const a = (k / RAYS) * Math.PI * 2,
			dx = Math.cos(a),
			dy = Math.sin(a);
		let pcx = Math.floor(r.x),
			pcy = Math.floor(r.y),
			d = 0;
		while (d < RANGE) {
			const nd = d + 0.2,
				cx = Math.floor(r.x + dx * nd),
				cy = Math.floor(r.y + dy * nd);
			if (cx < 0 || cy < 0 || cx >= W || cy >= H) break;
			if (cx !== pcx && cy !== pcy) {
				const aw = S.truth[pcy * W + cx] === 1,
					bw = S.truth[cy * W + pcx] === 1;
				if (aw && bw) break;
				markCell(S, aw ? cy * W + pcx : pcy * W + cx, 1, r.n);
			}
			const ci = cy * W + cx;
			if (S.truth[ci] === 1) {
				markCell(S, ci, 2, r.n);
				d = nd;
				break;
			}
			markCell(S, ci, 1, r.n);
			d = nd;
			pcx = cx;
			pcy = cy;
		}
		ends.push(r.x + dx * d, r.y + dy * d);
	}
}

function isFrontier(S, i) {
	if (i < 0 || S.known[i] !== 1) return false;
	const x = i % W,
		y = (i / W) | 0,
		K = S.known;
	return (x > 0 && K[i - 1] === 0) || (x < W - 1 && K[i + 1] === 0) || (y > 0 && K[i - W] === 0) || (y < H - 1 && K[i + W] === 0);
}

function bfs(S, sx, sy) {
	const dist = new Int16Array(W * H).fill(-1),
		prev = new Int32Array(W * H).fill(-1),
		q = [sy * W + sx];
	dist[q[0]] = 0;
	for (let h = 0; h < q.length; h++) {
		const i = q[h],
			x = i % W,
			y = (i / W) | 0;
		const nbs = [x > 0 ? i - 1 : -1, x < W - 1 ? i + 1 : -1, y > 0 ? i - W : -1, y < H - 1 ? i + W : -1];
		for (const n of nbs) {
			if (n >= 0 && S.known[n] === 1 && dist[n] < 0) {
				dist[n] = dist[i] + 1;
				prev[n] = i;
				q.push(n);
			}
		}
	}
	return { dist, prev };
}

function plan(S, r, o) {
	const sx = Math.floor(r.x),
		sy = Math.floor(r.y),
		start = sy * W + sx,
		{ dist, prev } = bfs(S, sx, sy);
	let best = -1,
		bc = 1e9;
	const ox = o.target >= 0 ? o.target % W : 0,
		oy = o.target >= 0 ? (o.target / W) | 0 : 0;
	for (let i = 0; i < W * H; i++) {
		if (dist[i] <= 0 || !isFrontier(S, i)) continue;
		let c = dist[i];
		if (o.target >= 0) {
			const m = Math.abs(ox - (i % W)) + Math.abs(oy - ((i / W) | 0));
			c += Math.max(0, 14 - m) * 2.5;
		}
		if (c < bc) {
			bc = c;
			best = i;
		}
	}
	if (best < 0) {
		r.path = [];
		r.target = -1;
		return false;
	}
	const p = [];
	for (let i = best; i !== -1 && i !== start; i = prev[i]) p.push(i);
	p.reverse();
	r.path = p;
	r.target = best;
	return p.length > 0;
}

function update(S, dt) {
	if (S.done) {
		S.doneT += dt;
		return;
	}
	S.t += dt;
	for (let ri = 0; ri < 2; ri++) {
		const r = S.robots[ri],
			o = S.robots[1 - ri];
		let move = SPEED * dt,
			guard = 0;
		while (move > 1e-6 && guard++ < 12) {
			if (r.atCenter) {
				scan(S, r);
				if (r.path.length === 0 || !isFrontier(S, r.target)) {
					if (!plan(S, r, o)) {
						r.status = "idle";
						break;
					}
				}
				r.atCenter = false;
			}
			r.status = "exploring";
			const tx = (r.path[0] % W) + 0.5,
				ty = ((r.path[0] / W) | 0) + 0.5,
				dx = tx - r.x,
				dy = ty - r.y,
				d = Math.hypot(dx, dy);
			if (d > 1e-9) r.hdg = Math.atan2(dy, dx);
			if (d <= move) {
				r.x = tx;
				r.y = ty;
				move -= d;
				r.dist += d;
				r.path.shift();
				r.atCenter = true;
			} else {
				r.x += (dx / d) * move;
				r.y += (dy / d) * move;
				r.dist += move;
				move = 0;
			}
		}
		scan(S, r);
		const tr = r.trail,
			l = tr[tr.length - 1];
		if (Math.hypot(r.x - l[0], r.y - l[1]) > 0.45) {
			tr.push([r.x, r.y]);
			if (tr.length > 900) tr.shift();
		}
	}
	if (S.robots[0].status === "idle" && S.robots[1].status === "idle") {
		S.idleT += dt;
		if (S.idleT > 0.4) {
			S.done = true;
			S.doneT = 0;
		}
	} else S.idleT = 0;
}
if (typeof module !== "undefined") module.exports = { newSim, update, W, H, CELL_MM, RANGE, RAYS, SPEED };
