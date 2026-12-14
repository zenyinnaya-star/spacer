const assert = require("assert"), C = require("../public/js/checks.js");
const it = (id, name, x, z, hx, hz, turn, y0, y1) => ({ id, name, x, z, hx, hz, c: Math.cos(turn || 0), s: Math.sin(turn || 0), y0: y0 || 0, y1: y1 || 1 });
const W = (r) => r.filter(x => x.level === "warn").length, OK = (r) => r.filter(x => x.level === "ok").length;
// healthcare: a bed in the open has clear sides; a cabinet beside it is flagged
let items = [it(1, "hospital_bed", 5, 5, 0.47, 1.01), it(2, "bath_sink", 7, 5, 0.3, 0.2)];
let r = C.run("healthcare", { items, walls: [] }); assert.strictEqual(W(r), 0, JSON.stringify(r));
items.push(it(3, "wardrobe", 5.9, 5, 0.3, 0.5)); r = C.run("healthcare", { items, walls: [] }); assert.ok(r.some(x => x.level === "warn" && /right side|left side/.test(x.text) && /wardrobe/.test(x.text)), "cabinet flagged");
r = C.run("healthcare", { items: [items[0]], walls: [] }); assert.ok(r.some(x => /no hand-wash sink/.test(x.text)), "no sink flagged");
r = C.run("healthcare", { items: [items[0], it(2, "bath_sink", 15, 5, 0.3, 0.2)], walls: [] }); assert.ok(r.some(x => /nearest sink/.test(x.text)), "far sink flagged");
// a wall at the foot
r = C.run("healthcare", { items: [items[0], items[1]], walls: [{ x: 5, z: 6.5, hx: 3, hz: 0.1, c: 1, s: 0 }] }); assert.ok(r.some(x => /foot end/.test(x.text) && x.level === "warn" && /wall/.test(x.text)), "wall at foot flagged");
// rotated bed: the zones turn with it
const bed90 = it(1, "hospital_bed", 5, 5, 0.47, 1.01, Math.PI / 2); r = C.run("healthcare", { items: [bed90, it(2, "bath_sink", 6, 5, 0.3, 0.2), it(3, "wardrobe", 5, 6.0, 0.3, 0.3)], walls: [] });
assert.ok(r.some(x => x.level === "warn" && /wardrobe/.test(x.text)), "rotated bed zones follow the bed");
r = C.run("healthcare", { items: [], walls: [] }); assert.strictEqual(r[0].level, "info");
// electrical
r = C.run("electrical", { items: [it(1, "hospital_bed", 1, 1, 0.47, 1), it(2, "outlet_double", 2, 1, 0.04, 0.02)], walls: [], floorArea: 100 });
assert.ok(r.some(x => /no distribution panel/.test(x.text)) && r.some(x => /outlet 1 m away|outlet 1.0* m away|outlet \d/.test(x.text) && x.level === "ok") && r.some(x => /detector/.test(x.text) && x.level === "warn"), JSON.stringify(r));
r = C.run("electrical", { items: [it(1, "hospital_bed", 1, 1, 0.47, 1), it(2, "outlet_double", 9, 9, 0.04, 0.02)], walls: [] }); assert.ok(r.some(x => /nearest outlet/.test(x.text) && x.level === "warn"));
r = C.run("electrical", { items: [it(1, "distribution_panel", 0, 0, 0.2, 0.05), it(2, "smoke_detector", 3, 3, 0.05, 0.05)], walls: [], floorArea: 40 }); assert.strictEqual(W(r), 0);
r = C.run("electrical", { items: [it(1, "hospital_bed", 1, 1, 0.47, 1), it(2, "outlet_double", 9, 9, 0.04, 0.02)], walls: [], settings: { reach: 20 } }); assert.ok(!r.some(x => x.level === "warn" && /nearest outlet/.test(x.text)), "settings change the limit");
// plumbing
r = C.run("plumbing", { items: [it(1, "toilet", 1, 1, 0.2, 0.4), it(2, "bath_sink", 2, 1, 0.3, 0.2), it(3, "shower_cabin", 4, 1, 0.45, 0.45)], walls: [] });
assert.ok(r.some(x => /Rough pipe length/.test(x.text)) && W(r) === 0, JSON.stringify(r));
r = C.run("plumbing", { items: [it(1, "toilet", 1, 1, 0.2, 0.4), it(2, "bath_sink", 30, 1, 0.3, 0.2)], walls: [] }); assert.ok(r.some(x => /long pipe run/.test(x.text)));
r = C.run("plumbing", { items: [it(1, "stove", 1, 1, 0.3, 0.3)], walls: [] }); assert.ok(r.some(x => /no range hood/.test(x.text)));
r = C.run("plumbing", { items: [it(1, "stove", 1, 1, 0.3, 0.3), it(2, "range_hood", 1, 1.1, 0.3, 0.3, 0, 1.6, 2.2)], walls: [] }); assert.ok(r.some(x => /hood 0.1 m away/.test(x.text) && x.level === "ok"), JSON.stringify(r));
assert.strictEqual(C.run("nope", {})[0].level, "warn");
Object.keys(C.PACKS).forEach(k => assert.ok(/Not a compliance check|not a compliance check/i.test(C.PACKS[k].standard), k + " names itself a planning aid"));
console.log("checks tests passed");
