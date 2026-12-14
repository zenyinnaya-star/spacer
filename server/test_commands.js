"use strict";
const assert = require("node:assert");
const Cm = require("../public/js/commands");
const W = 8, H = 6, cells = new Uint8Array(W * H);
for (let x = 0; x < W; x++) { cells[x] = 1; cells[(H - 1) * W + x] = 1; }
for (let y = 0; y < H; y++) { cells[y * W] = 1; cells[y * W + W - 1] = 1; }
cells[2 * W + 3] = 3; // a shelf at 3,2
const g = { W, H, cells };

// shelf commands: allowed and refused, each with a plain reason
assert.deepEqual(Cm.apply(g, { type: "addShelf", cx: 4, cy: 2 }).changes, [{ cx: 4, cy: 2, from: 0, to: 3 }]);
assert.match(Cm.apply(g, { type: "addShelf", cx: 3, cy: 2 }).error, /not empty/);
assert.match(Cm.apply(g, { type: "addShelf", cx: 0, cy: 2 }).error, /not on the map's floor/);
assert.match(Cm.apply(g, { type: "addShelf", cx: 4, cy: 2 }, (x, y) => x === 4 && y === 2).error, /car or a delivery stop/);
assert.deepEqual(Cm.apply(g, { type: "removeShelf", cx: 3, cy: 2 }).changes, [{ cx: 3, cy: 2, from: 3, to: 0 }]);
assert.match(Cm.apply(g, { type: "removeShelf", cx: 4, cy: 2 }).error, /no shelf/);
assert.equal(Cm.apply(g, { type: "moveShelf", from: [3, 2], to: [5, 2] }).changes.length, 2);
assert.match(Cm.apply(g, { type: "moveShelf", from: [3, 2], to: [3, 2] }).error, /not empty/);
assert.equal(cells[2 * W + 3], 3, "apply never changes the grid by itself");

// plain words
const ctx = { rooms: ["Entrance", "Storage", "Cold room", "Loading bay"], cell: 0.5 };
const one = (s) => Cm.parse(s, ctx).commands[0];
assert.deepEqual(one("Add a shelf at 5,3"), { type: "addShelf", cx: 5, cy: 3 });
assert.deepEqual(one("please put a shelf at column 6 row 2"), { type: "addShelf", cx: 6, cy: 2 });
assert.deepEqual(one("add a shelf at 2.5 m, 1.5 m"), { type: "addShelf", cx: 5, cy: 3 });
assert.deepEqual(one("remove the shelf at 3 2"), { type: "removeShelf", cx: 3, cy: 2 });
assert.deepEqual(one("move the shelf from 3,2 to 6,2"), { type: "moveShelf", from: [3, 2], to: [6, 2] });
assert.deepEqual(one("show the wiring"), { type: "showLayer", layer: "electrical", on: true });
assert.deepEqual(one("hide the network"), { type: "showLayer", layer: "data", on: false });
assert.deepEqual(one("x-ray on"), { type: "xray", on: true });
assert.deepEqual(one("turn the x-ray off"), { type: "xray", on: false });
assert.deepEqual(one("take me to the cold room"), { type: "goTo", room: "Cold room" });
assert.deepEqual(one("plan a route to the loading bay"), { type: "routeTo", room: "Loading bay" });
for (const bad of ["", "dance", "add a shelf", "move the shelf from 3,2", "take me to the moon"]) {
	const r = Cm.parse(bad, ctx); assert.ok(r.error && r.examples.length, "refuses: " + bad);
}
assert.ok(Cm.TOOLS.every((t) => t.name && t.description && t.params));
console.log("commands tests passed");
