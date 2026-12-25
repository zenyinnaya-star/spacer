"use strict";
const assert = require("assert");
const { Mapper } = require("./mapper"), O = require("./observations");
const seg = (x1, y1, x2, y2) => ({ x1, y1, x2, y2 });
const msg = (type, trust, segs) => ({ v: 1, source_id: "s1", source_type: type, kind: "wall_segments", segments: segs, trust, sigma_mm: 20 });

// validation
for (const b of [null, { v: 2 }, { v: 1, source_id: "bad id!", source_type: "car" }, { v: 1, source_id: "a", source_type: "ufo" },
	msg("car", 2, [seg(0, 0, 1, 1)]), msg("car", 0.2, []), msg("car", 0.2, [{ x1: "a" }]), { v: 1, source_id: "a", source_type: "car", kind: "x" },
	{ v: 1, source_id: "a", source_type: "car", kind: "ranges", pose: { x: 0, y: 0 }, angles_deg: [0], distances_mm: [1] }]) assert(O.validate(b).error, JSON.stringify(b));
// trust is capped by source type: a car claiming 1.0 gets the car weight
assert.strictEqual(O.validate(msg("car", 1, [seg(0, 0, 1, 0)])).ok.w, 1);
assert.strictEqual(O.validate(msg("laser-measurer", 1, [seg(0, 0, 1, 0)])).ok.w, 4);
assert.strictEqual(O.validate(msg("phone-lidar", undefined, [seg(0, 0, 1, 0)])).ok.w, 2);

const wallAt = (m, x, y) => m.known[m.idx(x, y)] === 2, freeAt = (m, x, y) => m.known[m.idx(x, y)] === 1;
// 1. precise wall appears and a weak free-ray through it does not erase it
let m = new Mapper({ cellMm: 50, width: 80, height: 50 });
let r = O.apply(m, O.validate(msg("laser-measurer", 1, [seg(1, 1, 3, 1)])).ok);
assert(r.cells > 20 && wallAt(m, 2, 1), "precise wall drawn");
for (let k = 0; k < 4; k++) O.apply(m, O.validate({ v: 1, source_id: "car1", source_type: "car", kind: "ranges", pose: { x: 2, y: 0.4, theta: Math.PI / 2 }, angles_deg: [0], distances_mm: [1500] }).ok);
assert(wallAt(m, 2, 1), "weak source cannot erase a precise wall");
// 2. a weak wrong wall on confident free space does not win, and is not silent
m = new Mapper({ cellMm: 50, width: 80, height: 50 });
for (let k = 0; k < 4; k++) O.apply(m, O.validate({ v: 1, source_id: "lab", source_type: "laser-measurer", trust: 1, kind: "ranges", pose: { x: 1, y: 2, theta: 0 }, angles_deg: [0], distances_mm: [2000] }).ok);
assert(freeAt(m, 2, 2), "setup: free corridor");
r = O.apply(m, O.validate(msg("car", 1, [seg(2, 1.8, 2, 2.2)])).ok);
assert(r.conflicts.length > 0, "conflict reported");
assert(!wallAt(m, 2, 2), "weak wrong wall does not override confident free space");
// 3. a precise source can correct it, still flagged
r = O.apply(m, O.validate(msg("laser-measurer", 1, [seg(2, 1.8, 2, 2.2)])).ok);
assert(wallAt(m, 2, 2) && r.conflicts.length > 0, "precise source overrides and is flagged");
// 4. two noisy agreeing sources add up
m = new Mapper({ cellMm: 50, width: 80, height: 50 });
O.apply(m, O.validate(msg("car", 1, [seg(1, 2.025, 2, 2.025)])).ok);
const before = m.score[m.idx(1.5, 2.025)];
O.apply(m, O.validate({ ...msg("vacuum", 1, [seg(1, 2.025, 2, 2.025)]), source_id: "v1" }).ok);
assert(m.score[m.idx(1.5, 2.025)] > before, "agreeing sources add evidence");
// zero trust ignored; off-grid does not crash
assert(O.apply(new Mapper({}), O.validate(msg("phone-lidar", 0, [seg(0, 0, 1, 0)])).ok).ignored);
assert.doesNotThrow(() => O.apply(new Mapper({}), O.validate(msg("laser-measurer", 1, [seg(-50, -50, 900, 900)])).ok));
console.log("observation tests passed");
