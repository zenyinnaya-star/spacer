"use strict";
const assert = require("node:assert"), fs = require("node:fs"), SJ = require("../public/js/scenejson.js"), Dxf = require("../public/js/dxf.js");
globalThis.SceneJson = SJ; const Dress = require("../public/js/dress.js");
const props = JSON.parse(fs.readFileSync(__dirname + "/../public/assets/scenes/props.json", "utf8"));
const load = f => Dxf.parseDxf(fs.readFileSync(f, "utf8")).segments;
// 1. a closed room with a doorway: floor follows the walls, one door, lights, trim
const room = [[0, 0, 10, 0], [10, 0, 10, 6], [10, 6, 0, 6], [0, 6, 0, 0], [4, 0, 4, 2.2], [4, 3.2, 4, 6]];
let r = Dress.dressedScene(room, { props: false });
assert.deepStrictEqual(SJ.validate(r.doc), [], "dressed scene is valid");
assert.strictEqual(r.stats.closed, true); assert.strictEqual(r.stats.doors, 1, "the 1 m gap becomes a door");
assert.ok(r.stats.floorM2 > 50 && r.stats.floorM2 < 64, "floor area about the room's 60 m2 minus walls: " + r.stats.floorM2);
assert.ok(r.stats.lights > 0); assert.strictEqual(r.stats.shelves, 0, "no furniture unless asked");
assert.ok(!r.doc.prefabs.shelf, "unused prop prefabs are not carried along");
// 2. with example furniture: shelves only on floor cells, never in the door gap, always leaving an aisle
r = Dress.dressedScene(room, { props: true, propsDoc: props });
assert.deepStrictEqual(SJ.validate(r.doc), []);
assert.ok(r.stats.shelves > 5, "shelves placed: " + r.stats.shelves);
const doorX = 4, doorZ = (2.2 + 3.2) / 2;
r.doc.place.filter(p => p.prefab).forEach(p => { if (p.prefab === "shelf" || p.prefab === "crate") {
  assert.ok(p.at[0] > 0.3 && p.at[0] < 10.3 && p.at[2] > 0.3 && p.at[2] < 6.3, "inside the room");
} });
// door position in model frame: x shifted by 0.3, z flipped (y up in plan, z down in model): plan (4, 2.7) -> (4.3, 6-2.7+0.3)
const dm = [4 + 0.3, 6 - 2.7 + 0.3];
assert.ok(r.doc.place.filter(p => p.prefab === "shelf" || p.prefab === "crate").every(p => Math.hypot(p.at[0] - dm[0], p.at[2] - dm[1]) >= 1.2), "nothing blocks the doorway");
const cells = new Set(); r.doc.place.filter(p => p.prefab === "shelf" || p.prefab === "crate").forEach(p => { const k = Math.floor(p.at[0] / 0.5) + "," + Math.floor(p.at[2] / 0.5); assert.ok(!cells.has(k), "two props on one cell"); cells.add(k); });
// the same input twice gives the same scene (no randomness)
const r2 = Dress.dressedScene(room, { props: true, propsDoc: props }); assert.strictEqual(JSON.stringify(r2.doc), JSON.stringify(r.doc), "deterministic");
// 3. an outline with a gap falls back to a slab, not an empty floor
r = Dress.dressedScene([[0, 0, 5, 0], [5, 0, 5, 4], [5, 4, 0, 4]], { props: false });
assert.strictEqual(r.stats.closed, false); assert.ok(r.doc.prefabs.floor.parts.length >= 1 && r.stats.floorM2 > 10);
// 4. the real-looking files made for the last test
const flat = Dress.dressedScene(load(__dirname + "/fixtures/flat_mm_polyline.dxf"), { props: true, propsDoc: props });
assert.strictEqual(flat.stats.doors, 1); assert.ok(flat.stats.floorM2 > 40 && flat.stats.floorM2 < 54);
const ell = Dress.dressedScene(load(__dirname + "/fixtures/lshape_nounits_oldpoly.dxf").map(s => s.map(v => v / 1)), { props: true, propsDoc: props });
// L shape: 850 m2 total area; walls are thin, so the floor should be close to it and clearly less than the 1000 m2 bounding box
assert.ok(ell.stats.floorM2 > 780 && ell.stats.floorM2 < 870, "L floor " + ell.stats.floorM2); assert.ok(ell.stats.shelves > 20 && ell.doc.place.length <= 400 + 5, "props on the big hall, capped: " + ell.stats.shelves);
const huge = Dress.dressedScene([[0, 0, 200, 0], [200, 0, 200, 120], [200, 120, 0, 120], [0, 120, 0, 0]], { props: true, propsDoc: props });
assert.strictEqual(huge.stats.shelves, 0, "no props on a coarse grid"); assert.ok(huge.stats.cell > 0.5 && huge.stats.closed && huge.stats.floorM2 > 20000);
// 5. obj export still works on a dressed scene
assert.ok(SJ.toObj(flat.doc).split("\n").filter(l => l.startsWith("f ")).length > 50);
console.log("dress tests passed");
