"use strict";
const assert = require("node:assert");
const { Mapper } = require("./mapper");
const { checkMap } = require("./mapcheck");

/** Build a Mapper from rows of '#' wall, '.' free, '?' unknown (row 0 is the top). */
function fromRows(rows, cellMm = 100) {
	const m = new Mapper({ cellMm, width: rows[0].length, height: rows.length });
	rows.forEach((r, y) => [...r].forEach((c, x) => { m.known[y * m.W + x] = c === "#" ? 2 : c === "." ? 1 : 0; }));
	return m;
}

// closed room, one open area
let r = checkMap(fromRows(["#######", "#.....#", "#.....#", "#.....#", "#######"]));
assert.equal(r.regions, 1);
assert.equal(r.pockets.length, 0);
assert.equal(r.reachable_pct, 100);
assert.equal(r.openings, 0);
assert.equal(r.ok, false, "a 3-row room is all within one cell of a wall for clear=1, so it is flagged tight");
assert.ok(r.tight.cells > 0);

// roomy closed room is fine
const big = ["#" .repeat(17), ...Array(11).fill("#" + ".".repeat(15) + "#"), "#".repeat(17)];
r = checkMap(fromRows(big));
assert.equal(r.ok, true, JSON.stringify(r.warnings));

// a sealed side room: unreachable pocket
r = checkMap(fromRows(["###########", "#.....#...#", "#.....#...#", "#.....#...#", "#.....#...#", "###########"]));
assert.equal(r.regions, 2);
assert.equal(r.pockets.length, 1);
assert.ok(r.reachable_pct < 100 && r.reachable_pct > 50);
assert.ok(r.warnings.some(w => /cannot be reached/.test(w)));

// open edge to unknown space is reported
r = checkMap(fromRows(["#########", "#.......?", "#.......?", "#.......?", "#########"]));
assert.ok(r.openings > 0);
assert.ok(r.warnings.some(w => /not closed/.test(w)));

// empty map
r = checkMap(fromRows(["???", "???"]));
assert.equal(r.ok, false);
assert.equal(r.free_cells, 0);

// pocket positions are in metres, +Y up: the right-hand room sits to the right of x = 0.7
r = checkMap(fromRows(["###########", "#.....#...#", "#.....#...#", "#.....#...#", "#.....#...#", "###########"]));
assert.ok(r.pockets[0].at.x > 0.7 && r.pockets[0].at.y > 0 && r.pockets[0].at.y < 0.6);
console.log("mapcheck tests passed");
