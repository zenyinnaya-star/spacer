"use strict";
/** Checks for frontier choice, A* and stop ordering on a small synthetic room. */
const assert = require("node:assert");
const { Mapper } = require("./mapper");
const nav = require("./nav");

// room x 0.5..3.0, y 0.5..2.0 with a vertical inner wall at x=1.75 from y 0.5 to 1.5 (gap above it)
const wall = (x, y) => x < 0.5 || x > 3.0 || y < 0.5 || y > 2.0 || (Math.abs(x - 1.75) < 0.03 && y < 1.5);
function scan(m, x, y, range, own = 1) {
	const angles = [...Array(24).keys()].map(k => k * 15),
		dist = angles.map(a => {
			const c = Math.cos((a * Math.PI) / 180),
				s = Math.sin((a * Math.PI) / 180);
			for (let d = 0; d < range; d += 0.005) if (wall(x + c * d, y + s * d)) return d * 1000;
			return range * 1000;
		});
	m.apply({ x, y, theta: 0, rel_deg: angles, dist_mm: dist, max_mm: range * 1000, beam_deg: 0 }, own);
}

const m = new Mapper({ cellMm: 50, width: 80, height: 50 });
scan(m, 1.0, 1.0, 1.2);
const f = nav.nextFrontier(m, { x: 1.0, y: 1.0 });
assert.ok(f, "partially mapped room has a frontier");
assert.ok(f.path.length >= 1);
const f2 = nav.nextFrontier(m, { x: 1.0, y: 1.0 }, [f.target]);
assert.ok(f2 && Math.hypot(f2.target.x - f.target.x, f2.target.y - f.target.y) > 0.2, "second car is sent somewhere else");

// map the whole room, then route around the inner wall
for (let x = 0.7; x < 3.0; x += 0.3) for (let y = 0.7; y < 2.0; y += 0.3) if (!wall(x, y)) scan(m, x, y, 1.5, 2);
const r = nav.aStar(m, { x: 1.2, y: 1.0 }, { x: 2.5, y: 1.0 });
assert.ok(r, "a route exists");
assert.ok(r.length_m > 2.0, "goes around the wall, not through it: " + r.length_m);
assert.ok(
	r.path.some(p => p.y > 1.45),
	"path passes the gap above the inner wall"
);
assert.equal(nav.aStar(m, { x: 1.2, y: 1.0 }, { x: 9, y: 9 }), null, "unreachable target gives null");

const stops = [
	{ x: 2.8, y: 1.0 },
	{ x: 1.2, y: 1.7 },
	{ x: 1.2, y: 0.8 },
	{ x: 2.8, y: 1.8 }
];
const plan = nav.planRoute(m, { x: 1.0, y: 1.0 }, stops);
assert.deepEqual([...plan.order].sort(), [0, 1, 2, 3], "every stop visited once");
assert.ok(plan.length_m > 0 && plan.path.length > 3);
const naive = nav.planRoute(m, { x: 1.0, y: 1.0 }, [stops[0], stops[2], stops[1], stops[3]]);
assert.ok(plan.length_m <= naive.length_m + 1e-6, "optimised order is not longer than a fixed order");
console.log("navigation checks passed");
