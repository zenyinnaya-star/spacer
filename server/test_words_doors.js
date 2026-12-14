"use strict";
const assert = require("node:assert");
const fs = require("node:fs"), path = require("node:path");
const THREE = require("../public/js/vendor/three.min.js");
const S = require("../public/js/scenejson"), Wd = require("../public/js/words");
const doors = require("../public/assets/scenes/doors.json");

// the door is a valid scene and fits its 0.5 m doorway, base on the floor, 2 m tall
assert.deepEqual(S.validate(doors), []);
const b = S.bounds(doors.prefabs.door);
assert.ok(Math.abs(b.min[1]) < 1e-9 && Math.abs(b.size[1] - 2) < 1e-9);
assert.ok(b.size[0] <= 0.5 + 1e-9, "fits the doorway: " + b.size[0]);
assert.equal(S.buildPrefabs(THREE, doors).door.name, "door");

// plain words: every listed piece exists in the page, and the switch is reversible
const html = fs.readFileSync(path.join(__dirname, "../public/lab.html"), "utf8");
for (const row of Wd.TABLE) {
	let ok;
	if (row.sel.startsWith("label[for=")) ok = html.includes('for="' + row.sel.slice(10, -1) + '"');
	else if (row.sel.includes(" option[value=")) { const m = /#(\w+) option\[value=(\w+)\]/.exec(row.sel); ok = new RegExp('id="' + m[1] + '"[^>]*>.*?<option value="' + m[2] + '"').test(html); }
	else ok = html.includes('id="' + row.sel.slice(1) + '"');
	assert.ok(ok, "page has " + row.sel);
}
// a label that holds a control must never be rewritten (it would delete the control)
const holder = { sel: Wd.TABLE[0].sel, children: [{}], textContent: "keep", getAttribute: () => null, setAttribute() {} };
Wd.apply(true, { querySelectorAll: (sel) => (sel === Wd.TABLE[0].sel ? [holder] : []) }); assert.equal(holder.textContent, "keep");
const fake = []; const page = { querySelectorAll: (sel) => fake.filter((e) => e.sel === sel) };
Wd.TABLE.forEach((row) => { const attrs = {}; fake.push({ sel: row.sel, textContent: "TECH " + row.sel, getAttribute: (k) => (k in attrs ? attrs[k] : null), setAttribute: (k, v) => { attrs[k] = v; } }); });
assert.equal(Wd.apply(true, page), Wd.TABLE.length);
assert.equal(fake[0].textContent, Wd.TABLE[0].plain);
Wd.apply(false, page); assert.equal(fake[0].textContent, "TECH " + Wd.TABLE[0].sel);
Wd.apply(true, page); Wd.apply(false, page); assert.equal(fake[3].textContent, "TECH " + Wd.TABLE[3].sel, "original kept through repeated switches");
console.log("words and doors tests passed");
