"use strict";
const assert = require("node:assert");
const fs = require("node:fs"), path = require("node:path");
const THREE = require("../public/js/vendor/three.min.js");
const Sv = require("../public/js/services");
const doc = require("../public/assets/scenes/services.json");

// the stock Level C map, read from the Lab itself so the two cannot drift apart
const src = fs.readFileSync(path.join(__dirname, "../public/js/lab.js"), "utf8");
const rows = src.split("var MAZE=[")[1].split("];")[0].split("\n").map((r) => r.trim().replace(/^"|",?$/g, "")).filter(Boolean);
assert.equal(rows.length, 16);
const W = 24, H = 16, cells = new Uint8Array(W * H);
rows.forEach((r, y) => [...r].forEach((c, x) => { cells[y * W + x] = c === "#" ? 1 : c === "s" ? 3 : c === "b" ? 2 : c === "d" ? 4 : c === "c" ? 5 : c === "p" ? 6 : 0; }));
const grid = { W, H, cells };

// the shipped example is valid and clean on the stock map
assert.deepEqual(Sv.validate(doc), []);
const res = Sv.check(doc, grid);
assert.deepEqual(res.problems, []);
for (const k of Object.keys(doc.circuits)) assert.ok(res.loads[k].pct <= 100, k + " within its allowance");

// totals
const t = Sv.tally(doc);
assert.equal(t.kinds.light, 30); assert.equal(t.kinds.outlet, 8); assert.equal(t.kinds.charger, 2);
assert.ok(t.metres.electrical > 50 && t.metres.data > 5);
assert.equal(t.watts.C3, 8 * 180 + 60);

// a shelf put on a charger's cell is found; a wall too
const blocked = new Uint8Array(cells); blocked[3 * W + 1] = 3;
assert.match(Sv.check(doc, { W, H, cells: blocked }).problems.join(" "), /Charger R1 CHG1 is blocked/);
const walled = new Uint8Array(cells); walled[2 * W + 1] = 1;
assert.match(Sv.check(doc, { W, H, cells: walled }).problems.join(" "), /Outlet 1 OUT1 is inside a wall/);

// overload, missing circuit, unwired fitting
const over = JSON.parse(JSON.stringify(doc)); over.fittings.find((f) => f.id === "OUT1").watts = 5000;
assert.match(Sv.check(over, grid).problems.join(" "), /Circuit C3 .* over its 1920 W allowance/);
const nocirc = JSON.parse(JSON.stringify(doc)); delete nocirc.fittings.find((f) => f.id === "OUT2").circuit;
assert.match(Sv.check(nocirc, grid).problems.join(" "), /OUT2 is not on a circuit/);
const cut = JSON.parse(JSON.stringify(doc)); cut.lines = cut.lines.filter((l) => l.id !== "WF_OUT3");
assert.match(Sv.check(cut, grid).problems.join(" "), /OUT3 is not wired back to the panel/);
const nopanel = JSON.parse(JSON.stringify(doc)); nopanel.fittings = nopanel.fittings.filter((f) => f.id !== "P1");
assert.ok(Sv.validate(nopanel).length > 0);

// bad documents are named in plain words
const bad = (fn) => { const d = JSON.parse(JSON.stringify(doc)); fn(d); return Sv.validate(d).join(" "); };
assert.match(bad((d) => { d.fittings[0].kind = "toaster"; }), /kind must be one of/);
assert.match(bad((d) => { d.lines[0].to = "nowhere"; }), /ends at unknown fitting nowhere/);
assert.match(bad((d) => { d.fittings[1].id = d.fittings[0].id; }), /id is used twice/);
assert.match(bad((d) => { d.lines[0].path = [[0, 0, 0]]; }), /at least two points/);

// builds one mesh per layer with triangles in it
const g = Sv.build(THREE, doc);
assert.deepEqual(g.children.map((c) => c.name).sort(), ["data", "electrical"]);
for (const m of g.children) { const n = m.geometry.attributes.position.count; assert.ok(n > 0 && n % 3 === 0, m.name + " triangles"); }
console.log("services tests passed");
