"use strict";
const assert = require("node:assert");
const fs = require("node:fs"), path = require("node:path");
const C = require("../public/js/counts"), Sv = require("../public/js/services");
const cat = require("../public/assets/catalogue.json"), doc = require("../public/assets/scenes/services.json");

const src = fs.readFileSync(path.join(__dirname, "../public/js/lab.js"), "utf8");
const rows = src.split("var MAZE=[")[1].split("];")[0].split("\n").map((r) => r.trim().replace(/^"|",?$/g, "")).filter(Boolean);
const W = 24, H = 16, cells = new Uint8Array(W * H);
rows.forEach((r, y) => [...r].forEach((c, x) => { cells[y * W + x] = c === "#" ? 1 : c === "s" ? 3 : c === "b" ? 2 : c === "d" ? 4 : c === "c" ? 5 : c === "p" ? 6 : 0; }));
const g = { W, H, cell: 0.5, cells };

// by hand from the map text: shelf cells, crates, desks, chairs
const n = (ch) => rows.join("").split(ch).length - 1;
const c = C.count(g);
assert.equal(c.shelf_bay, n("s")); assert.equal(c.crate, n("b")); assert.equal(c.desk, n("d")); assert.equal(c.chair, n("c")); assert.equal(c.plant, n("p"));
assert.equal(c.floor_m2, +((W * H - n("#")) * 0.25).toFixed(3));
assert.deepEqual(C.doorways(g).map((d) => [d.cx, d.cy, d.axis]), [[7, 4, "z"], [4, 5, "x"], [7, 8, "z"]]);
assert.equal(c.door, 3);
assert.ok(c.wall_m > 0 && c.aisle_m > 0);

// editing the map changes the counts
const more = new Uint8Array(cells); more[2 * W + 2] = 3;
assert.equal(C.count({ W, H, cell: 0.5, cells: more }).shelf_bay, c.shelf_bay + 1);

// pricing uses the catalogue only
const p = C.priced(c, Sv.tally(doc), cat);
const sum = p.lines.reduce((s, l) => s + l.total, 0);
assert.ok(Math.abs(sum - p.subtotal) < 0.01); assert.deepEqual(p.unpriced, []);
assert.equal(p.lines.find((l) => l.id === "light").qty, 30);
assert.equal(p.lines.find((l) => l.id === "shelf_bay").total, c.shelf_bay * cat.items.shelf_bay.price);
assert.ok(Math.abs(p.total - (p.subtotal + p.contingency)) < 0.01);
assert.equal(C.priced(c, null, cat, 0).contingency, 0);
const cat2 = JSON.parse(JSON.stringify(cat)); delete cat2.items.desk;
assert.deepEqual(C.priced(c, null, cat2).unpriced, ["desk"]);
assert.match(C.text(p), /Total .* USD/); assert.match(C.csv(p), /^section,item,quantity/);
console.log("counts tests passed");
