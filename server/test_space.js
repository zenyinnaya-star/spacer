"use strict";
const { buildSpace, FLOOR, WALL, OBST } = require("../public/js/space");
const { PhoneTrack } = require("./phone");
let fails = 0;
const ok = (c, m) => { if (!c) { fails++; console.log("FAIL", m); } };
const mk = (type, x, y, theta, d) => { const t = new PhoneTrack(); t.addMark({ type, pose: { x, y, theta }, distance: d || 0.5 }); return t.marks[0]; };
const at = (S, x, y) => S.cells[Math.floor((y - S.y0) / S.cell) * S.w + Math.floor((x - S.x0) / S.cell)];

// 4 x 4 m room, walker taps the four walls from inside, anticlockwise
const marks = [mk("wall", 0.5, 2, Math.PI), mk("wall", 2, 3.5, Math.PI / 2), mk("wall", 3.5, 2, 0), mk("wall", 2, 0.5, -Math.PI / 2)];
const path = [[0.5, 2], [2, 3.5], [3.5, 2], [2, 0.5], [0.5, 2]];
let S = buildSpace(path, marks);
ok(marks[0].at[0] === 0 && marks[0].at[1] === 2, "wall mark lands 0.5 m ahead of the walker: " + marks[0].at);
// all four corners and the middle of each side are wall
[[0, 0], [4, 0], [4, 4], [0, 4], [0, 2], [4, 2], [2, 0], [2, 4]].forEach(p => ok(at(S, p[0] + 0.01, p[1] + 0.01) === WALL || at(S, p[0] - 0.01, p[1] - 0.01) === WALL || at(S, p[0] + 0.01, p[1] - 0.01) === WALL || at(S, p[0] - 0.01, p[1] + 0.01) === WALL, "room wall at " + p));
ok(S.counts.wall > 60 && S.counts.wall < 160, "about 16 m of wall, one to two cells thick, got " + S.counts.wall);
ok(at(S, 2, 2) !== WALL, "room middle is not wall");
// a door cuts a gap in the north wall
S = buildSpace(path, marks.concat([mk("door", 2, 3.5, Math.PI / 2)]));
ok(at(S, 2, 4) === FLOOR && S.counts.door === 1, "door opens the north wall");
ok(at(S, 0, 2.01) === WALL || at(S, -0.01, 2) === WALL, "west wall still there after the door");
// an obstacle
S = buildSpace(path, marks.concat([mk("obstacle", 1.5, 1.5, 0, 0.5)]));
ok(at(S, 2, 1.5) === OBST && S.counts.obstacle > 3, "obstacle marked");
// a lone tap is a short wall piece, no path is an empty space
S = buildSpace([[0, 0], [1, 0]], [mk("wall", 1, 0, 0)]);
ok(S.counts.wall >= 4 && S.counts.wall < 14, "lone wall tap is a short piece, got " + S.counts.wall);
S = buildSpace([], []);
ok(S.w === 0 && S.counts.floor === 0, "empty input");
// marks validation
const t = new PhoneTrack();
for (const bad of [null, { type: "tree", pose: { x: 0, y: 0, theta: 0 } }, { type: "wall", pose: { x: 0, y: 0 } }, { type: "wall", pose: { x: 0, y: 0, theta: 0 }, distance: 99 }, { type: "wall", pose: { x: 1e6, y: 0, theta: 0 } }]) {
	let e = null; try { t.addMark(bad); } catch (x) { e = x; } ok(e && e.status === 400, "rejects mark " + JSON.stringify(bad));
}
t.addMark({ type: "door", pose: { x: 0, y: 0, theta: 0 } });
ok(t.state().marks.length === 1 && t.undoMark().removed === "door" && t.state().marks.length === 0, "add and undo");
for (let i = 0; i < 600; i++) t.addMark({ type: "wall", pose: { x: i % 10, y: 0, theta: 0 } });
ok(t.marks.length === 500, "marks capped at 500");
t.addMark({ type: "wall", pose: { x: 0, y: 0, theta: 0 } }); t.reset();
ok(t.marks.length === 0, "reset clears marks");
console.log(fails ? fails + " space checks failed" : "space checks passed");
process.exit(fails ? 1 : 0);
