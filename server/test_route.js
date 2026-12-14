const assert = require("assert"), Route = require("../public/js/route.js");
function grid(rows, cell) { const H = rows.length, W = rows[0].length, b = new Uint8Array(W * H); rows.forEach((r, y) => [...r].forEach((c, x) => { if (c === "#") b[y * W + x] = 1; })); return { W, H, cell, blocked: b }; }
// a wall across the room with a 1.0 m door (10 cells at 0.1 m)
const rows = []; for (let y = 0; y < 40; y++) { let r = ""; for (let x = 0; x < 60; x++) r += (x === 30 && !(y >= 15 && y < 25)) || y === 0 || y === 39 || x === 0 || x === 59 ? "#" : "."; rows.push(r); }
const g = grid(rows, 0.1), r = Route.fit(g, [10, 20], [50, 20]);
assert.ok(r.found, "route through the door"); assert.ok(r.width > 0.9 && r.width < 1.1, "gap about 1.0 m, got " + r.width);
// closing the door leaves no way through
const g2 = grid(rows.map((row, y) => y >= 15 && y < 25 ? row.slice(0, 30) + "#" + row.slice(31) : row), 0.1);
const r2 = Route.fit(g2, [10, 20], [50, 20]); assert.ok(!r2.found && /no way/i.test(r2.why));
// a wider door is chosen over a narrow one
const rows3 = rows.map((row, y) => (y >= 5 && y < 8) ? row.slice(0, 30) + "." + row.slice(31) : row);   // extra 0.3 m gap
const r3 = Route.fit(grid(rows3, 0.1), [10, 20], [50, 20]); assert.ok(r3.width > 0.9, "takes the wide gap");
assert.ok(!Route.fit(g, [30, 5], [50, 20]).found, "start on a wall refused");
assert.ok(!Route.fit(g, [-1, 5], [50, 20]).found);
console.log("route tests passed");
