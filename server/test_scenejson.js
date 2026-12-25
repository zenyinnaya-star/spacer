"use strict";
const assert = require("node:assert");
const THREE = require("../public/js/vendor/three.min.js");
const S = require("../public/js/scenejson");
const props = require("../public/assets/scenes/props.json");

// the shipped props are a valid scene
assert.deepEqual(S.validate(props), []);
const names = Object.keys(props.prefabs).sort();
assert.deepEqual(names, ["chair", "crate", "desk", "plant", "shelf"]);

// each prop fits one 0.5 m map cell with its base on the floor, at the heights the Blender recipe gave
const heights = { crate: 0.74, shelf: 1.6, desk: 0.96, chair: 0.9, plant: 1.08 };
for (const n of names) {
	const b = S.bounds(props.prefabs[n]);
	assert.ok(Math.abs(b.min[1]) < 1e-9, n + " base is on the floor");
	assert.ok(b.size[0] <= 0.5 + 1e-9 && b.size[2] <= 0.5 + 1e-9, n + " fits a cell: " + b.size);
	assert.ok(Math.abs(b.size[1] - heights[n]) < 0.01, n + " height " + b.size[1]);
}

// building gives one mesh per prefab with the right size and one colour per part
const made = S.buildPrefabs(THREE, props);
for (const n of names) {
	const g = made[n].geometry;
	g.computeBoundingBox();
	const bb = g.boundingBox, want = S.bounds(props.prefabs[n]);
	assert.ok(Math.abs(bb.max.y - want.max[1]) < 0.01, n + " built top matches bounds");
	assert.ok(Math.abs(bb.min.y) < 0.01, n + " built base on the floor");
	assert.equal(g.attributes.color.count, g.attributes.position.count);
}

// bad documents say what is wrong
const bad = JSON.parse(JSON.stringify(props));
bad.prefabs.crate.parts[0].material = "nope";
bad.prefabs.shelf.parts[0].size = [0, 1, 1];
bad.materials.wood = "brown";
const errs = S.validate(bad);
assert.ok(errs.some(e => /unknown material nope/.test(e)));
assert.ok(errs.some(e => /box needs a size/.test(e)));
assert.ok(errs.some(e => /Material wood/.test(e)));
assert.throws(() => S.buildPrefabs(THREE, bad), /not valid/);
assert.ok(S.validate({}).length > 0 && S.validate(null).length > 0);

// a scene from a map: walls, floor and props placed on their cells
const cells = [1, 1, 1, 1, 0, "shelf", 1, "crate", 0];
const doc = S.sceneFromGrid(props, { W: 3, H: 3, cell: 0.5, cells });
assert.deepEqual(S.validate(doc), []);
assert.equal(doc.place.filter(p => p.prefab === "shelf").length, 1);
assert.equal(doc.place.filter(p => p.prefab === "crate").length, 1);
const shelf = doc.place.find(p => p.prefab === "shelf");
assert.deepEqual([shelf.at[0], shelf.at[2]], [1.25, 0.75], "cell (2,1) is centred at (1.25, 0.75) m");
assert.equal(S.buildScene(THREE, doc).children.length, doc.place.length);
console.log("scenejson tests passed");

// ---- model references: the cars and drone stay as model files, the JSON only says which file, where, how big
{
	const veh = require("../public/assets/scenes/vehicles.json");
	assert.deepEqual(S.validate(veh), []);
	const fs = require("node:fs"), path = require("node:path");
	for (const k of Object.keys(veh.models)) assert.ok(fs.existsSync(path.join(__dirname, "../public", veh.models[k].file)), k + " file exists");
	assert.deepEqual(S.modelSpec(veh, "drone"), { file: "models/drone.glb", at: [0, -0.1, 0], turn: 0, scale: 1 });
	assert.equal(S.modelSpec(veh, "nope"), null);

	// buildScene fills each model holder from the loader, places it, and reports a missing file
	const asked = [], failed = [], got = [];
	const doc = { format: "spacer-scene", version: 1, materials: {}, prefabs: {}, models: { car: { file: "models/car_r1.glb" }, gone: { file: "models/gone.glb" } },
		place: [{ model: "car", at: [1, 0, 2], turn: 0.5, scale: 2 }, { model: "gone", at: [0, 0, 0] }] };
	const grp = S.buildScene(THREE, doc, {
		loadModel(file, ok, fail) { asked.push(file); file.includes("gone") ? fail() : ok(new THREE.Group()); },
		onModel(n) { got.push(n); }, onFail(n) { failed.push(n); } });
	assert.deepEqual(asked, ["models/car_r1.glb", "models/gone.glb"]);
	assert.deepEqual(got, ["car"]); assert.deepEqual(failed, ["gone"]);
	const car = grp.children[0];
	assert.deepEqual([car.position.x, car.position.z, car.rotation.y, car.scale.x], [1, 2, 0.5, 2]);
	assert.equal(car.children.length, 1); assert.equal(grp.children[1].children.length, 0);
	// with no loader the holders are simply empty
	assert.equal(S.buildScene(THREE, doc).children.length, 2);

	// bad documents say what is wrong in plain words
	const bad = (patch) => S.validate(Object.assign({}, doc, patch));
	assert.match(bad({ models: { car: { file: "../secret.glb" } } }).join(" "), /Model car needs a file/);
	assert.match(bad({ models: { car: { file: "/etc/x.glb" } } }).join(" "), /Model car needs a file/);
	assert.match(bad({ models: { car: { file: "models/car.exe" } } }).join(" "), /Model car needs a file/);
	assert.match(bad({ place: [{ model: "ghost", at: [0, 0, 0] }] }).join(" "), /unknown model ghost/);
	assert.match(bad({ place: [{ model: "car", prefab: "x", at: [0, 0, 0] }] }).join(" "), /not both/);
	assert.match(bad({ place: [{ model: "car", at: [0, 0, 0], scale: 0 }] }).join(" "), /scale must be a positive/);
	console.log("model references ok");
}
