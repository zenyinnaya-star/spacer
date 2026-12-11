"use strict";
const { parseDxf, toDxf, gridToSegments } = require("../public/js/dxf");
let fails = 0;
const ok = (c, m) => { if (!c) { fails++; console.log("FAIL", m); } };
const throws = (f, re, m) => { try { f(); fails++; console.log("FAIL", m, "(no error)"); } catch (e) { ok(re.test(e.message), m + ": " + e.message); } };
const dxf = (units, body) => ["0","SECTION","2","HEADER","9","$INSUNITS","70",String(units),"0","ENDSEC","0","SECTION","2","ENTITIES"].concat(body, ["0","ENDSEC","0","EOF"]).join("\r\n");
const line = (l, a, b, c, d) => ["0","LINE","8",l,"10",String(a),"20",String(b),"11",String(c),"21",String(d)];

// 10 m x 6 m room in millimetres, as four LINEs on layer A-WALL
let r = parseDxf(dxf(4, [].concat(line("A-WALL",0,0,10000,0), line("A-WALL",10000,0,10000,6000), line("A-WALL",10000,6000,0,6000), line("A-WALL",0,6000,0,0))));
ok(r.units === "mm" && Math.abs(r.bounds.w - 10) < 1e-9 && Math.abs(r.bounds.h - 6) < 1e-9, "mm room is 10 x 6 m, got " + JSON.stringify(r.bounds));
// closed LWPOLYLINE
r = parseDxf(dxf(6, ["0","LWPOLYLINE","8","A-WALL","70","1","10","0","20","0","10","5","20","0","10","5","20","3","10","0","20","3"]));
ok(r.segments.length === 4, "closed LWPOLYLINE gives 4 segments, got " + r.segments.length);
// old POLYLINE with VERTEX
r = parseDxf(dxf(6, ["0","POLYLINE","8","0","70","0","0","VERTEX","8","0","10","0","20","0","0","VERTEX","8","0","10","2","20","0","0","VERTEX","8","0","10","2","20","2","0","SEQEND","8","0"]));
ok(r.segments.length === 2, "POLYLINE gives 2 segments, got " + r.segments.length);
// wall layers win over furniture; arcs skipped and counted
r = parseDxf(dxf(6, [].concat(line("A-WALL",0,0,4,0), line("FURNITURE",1,1,2,1), ["0","ARC","8","A-DOOR","10","1","20","0","40","1","50","0","51","90"])));
ok(r.segments.length === 1 && r.skipped === 1 && r.wallLayers.length === 1, "wall layer filter + skipped arc");
// no units: small numbers are metres, big numbers are mm
r = parseDxf(dxf(0, line("0",0,0,8,0)));
ok(r.units === "m" && r.unitsAssumed, "unitless small = metres");
r = parseDxf(dxf(0, line("0",0,0,1100,0).concat(line("0",1100,0,1100,820))));
ok(r.units === "cm" && Math.abs(r.bounds.w - 11) < 1e-9, "unitless 1100 wide = centimetres (11 m), got " + r.units);
r = parseDxf(dxf(0, line("0",0,0,8000,0)));
ok(r.units === "mm" && Math.abs(r.bounds.w - 8) < 1e-9, "unitless big = mm");
// bad input
throws(() => parseDxf(""), /empty/, "empty file");
throws(() => parseDxf("AutoCAD Binary DXF\r\n\x1a\0abc"), /binary/i, "binary DXF");
throws(() => parseDxf("hello\nworld\nthis is not\na dxf file at all\nreally\nno"), /DXF/, "not a DXF");
throws(() => parseDxf(dxf(6, ["0","CIRCLE","8","0","10","0","20","0","40","1"])), /No straight lines/, "only circles");

// round trip: grid -> DXF -> parse gives the same extent and the same wall cells
const rows = ["############","#..........#","#..####....#","#.......#..#","#..#....#..#","#..#....#..#","#.......#..#","############"];
const text = toDxf(gridToSegments(rows, 0.5));
r = parseDxf(text);
ok(r.units === "m" && Math.abs(r.bounds.w - 6) < 1e-9 && Math.abs(r.bounds.h - 4) < 1e-9, "round trip extent 6 x 4 m, got " + JSON.stringify(r.bounds));
// rasterise segments to cells (centre line sampling) and compare
const W = 12, H = 8, got = rows.map(() => new Array(W).fill("."));
r.segments.forEach(s => { const n = 200; for (let i = 0; i <= n; i++) { const t = 0.001 + 0.998 * i / n, x = s[0] + (s[2] - s[0]) * t, y = s[1] + (s[3] - s[1]) * t; const cx = Math.min(W - 1, Math.floor(x / 0.5)), cy = Math.min(H - 1, Math.floor((H * 0.5 - y) / 0.5)); got[cy][cx] = "#"; } });
let diff = 0; for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) if (got[y][x] !== rows[y][x]) diff++;
ok(diff === 0, "round trip wall cells identical, " + diff + " differ");
console.log(fails ? fails + " dxf checks failed" : "dxf checks passed");
process.exit(fails ? 1 : 0);
