"use strict";
const assert = require("node:assert"), SJ = require("../public/js/scenejson.js"), Dxf = require("../public/js/dxf.js");
// a 6 m x 4 m room drawn as four lines, one of them diagonal-free; plus a 45 degree wall
const room = [[0, 0, 6, 0], [6, 0, 6, 4], [6, 4, 0, 4], [0, 4, 0, 0]];
let r = SJ.sceneFromSegments(room);
assert.strictEqual(r.count, 4); assert.deepStrictEqual(r.size.map(v => +v.toFixed(2)), [6.6, 4.6]);
assert.deepStrictEqual(SJ.validate(r.doc), [], "the scene it makes is valid");
const walls = r.doc.prefabs.walls.parts;
// plan +y is the back of the model: the wall along y=4 sits at the smallest z, the one along y=0 at the largest
assert.ok(walls[2].at[2] < walls[0].at[2]); assert.ok(Math.abs(walls[0].at[0] - 3.3) < 1e-9 && Math.abs(walls[0].size[0] - 6.12) < 1e-9);
// bad and tiny lines are skipped and counted, never crash
r = SJ.sceneFromSegments([[0, 0, 0, 0], [0, 0, NaN, 1], "x", [0, 0, 3, 0]]); assert.strictEqual(r.count, 1); assert.strictEqual(r.skipped, 3);
assert.strictEqual(SJ.sceneFromSegments([]).doc, null); assert.strictEqual(SJ.sceneFromSegments(null).count, 0);
// a long diagonal wall: its corners in the OBJ must lie on the drawn line (turn direction is right)
r = SJ.sceneFromSegments([[0, 0, 4, 4]], { thickness: 0.1 });
const obj = SJ.toObj(r.doc), vs = obj.split("\n").filter(l => l.startsWith("v ")).map(l => l.split(" ").slice(1).map(Number));
const wall = vs.slice(8, 16); // second box = walls (first is the floor)
const base = wall.filter(v => v[1] < 0.01), mid = [base.reduce((a, v) => a + v[0], 0) / 4, base.reduce((a, v) => a + v[2], 0) / 4];
assert.ok(Math.abs(mid[0] - (2 + 0.3)) < 1e-3 && Math.abs(mid[1] - (2 + 0.3)) < 1e-3, "wall centre " + mid);
// diagonal runs from plan (0,0) [front-left] to (4,4) [back-right] => in 3D x grows while z shrinks along the wall
const xs = base.map(v => v[0]), zs = base.map(v => v[2]);
const far = base.reduce((a, v) => (v[0] - v[2] > a[0] - a[2] ? v : a)), near = base.reduce((a, v) => (v[0] - v[2] < a[0] - a[2] ? v : a));
assert.ok(far[0] > near[0] && far[2] < near[2], "the wall slopes the right way");
assert.strictEqual(obj.split("\n").filter(l => l.startsWith("f ")).length, 12, "two boxes, six faces each");
assert.ok(obj.split("\n").filter(l => l.startsWith("f ")).every(l => l.split(" ").slice(1).every(i => +i >= 1 && +i <= 16)), "face indexes in range");
// from a grid
const rows = ["#####", "#...#", "#####"], g = SJ.sceneFromSegments(Dxf.gridToSegments(rows, 0.5), { thickness: 0.5 });
assert.ok(g.count >= 3 && g.doc, "a grid of walls becomes a model");
// a lot of lines are capped, not hung
const many = []; for (let i = 0; i < 25000; i++) many.push([i * 0.1, 0, i * 0.1 + 0.05, 0]);
r = SJ.sceneFromSegments(many); assert.strictEqual(r.count, 20000); assert.strictEqual(r.skipped, 5000);
console.log("dxf 3d tests passed");
