// The prop library: valid scene, sensible sizes, every prop catalogued, none under the floor.
const assert = require("assert"), fs = require("fs"), path = require("path"), SceneJson = require("../public/js/scenejson.js");
const doc = JSON.parse(fs.readFileSync(path.join(__dirname, "../public/assets/scenes/library.json"), "utf8"));
assert.deepStrictEqual(SceneJson.validate(doc), []);
const names = Object.keys(doc.prefabs);
assert.ok(names.length >= 200, "at least 100 props, got " + names.length);
assert.strictEqual(doc.catalog.length, names.length);
const cats = new Set(doc.catalog.map(c => c.category));
["bedroom", "living", "kitchen", "bathroom", "office", "school", "retail", "warehouse", "medical", "structure", "outdoor", "people", "restaurant", "lighting", "electrical"].forEach(c => assert.ok(cats.has(c), "category " + c));
doc.catalog.forEach(c => {
  assert.ok(doc.prefabs[c.name], c.name);
  const b = SceneJson.bounds(doc.prefabs[c.name]);
  assert.ok(b.min[1] >= -0.011, c.name + " goes under the floor: " + b.min[1]);
  assert.ok(b.size[0] < 6.5 && b.size[2] < 6.5 && b.size[1] < 4.6, c.name + " is too big: " + b.size);
  assert.ok(Math.max(...b.size) > 0.08, c.name + " is too small");
});
assert.ok(SceneJson.bounds(doc.prefabs.person_adult).size[1] > 1.6 && SceneJson.bounds(doc.prefabs.person_adult).size[1] < 1.9);
assert.ok(SceneJson.bounds(doc.prefabs.bed_double).size[0] > 1.4);
console.log("library tests passed (" + names.length + " props, " + cats.size + " categories)");
