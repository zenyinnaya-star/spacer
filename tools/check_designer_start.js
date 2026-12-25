const { chromium } = require(process.env.PLAYWRIGHT || "playwright");
const BASE = process.env.BASE || "http://127.0.0.1:3000";
(async () => {
  const b = await chromium.launch({ executablePath: process.env.CHROME || undefined, args: ["--no-sandbox", "--use-gl=swiftshader"] });
  const ctx = await b.newContext({ viewport: { width: 1400, height: 850 } }); const p = await ctx.newPage(); const errs = [];
  p.on("pageerror", e => errs.push(e.message)); p.on("console", m => { if (m.type() === "error") errs.push(m.text()); });
  await p.addInitScript(() => { window.__spacersTest = true; });
  const ok = (c, m) => console.log(c ? "ok  " : "FAIL", m);
  await p.goto("" + BASE + "/designer.html"); await p.waitForTimeout(1500);
  ok(await p.isVisible("#start"), "start choice shown on first visit");
  ok((await p.locator("#tpls button").count()) === 7, "7 templates");
  await p.click("#tpls button:has-text('Restaurant')"); await p.waitForTimeout(500);
  ok(!(await p.isVisible("#start")) && await p.evaluate(() => window.__designer.hasStruct()), "restaurant template built a structure");
  await p.selectOption("#swall", "brick"); await p.selectOption("#sfloor", "wood");
  await p.evaluate(() => window.__designer.setView(1.0)); await p.waitForTimeout(400); await p.screenshot({ path: "./design_restaurant.png" });
  await p.fill("#q", "pizza_oven"); await p.click("#list button"); let pt = await p.evaluate(() => window.__designer.project(13, 2)); await p.mouse.click(pt.x, pt.y); ok((await p.evaluate(() => window.__designer.count())) === 1, "placed a prop on the template");
  const doc = await p.evaluate(() => window.__designer.doc()); ok(doc.prefabs.structure_walls && doc.place[0].prefab === "structure_floor", "export carries the structure");
  const re = await p.evaluate(d => window.__designer.load(JSON.stringify(d)), doc); ok(re && await p.evaluate(() => window.__designer.hasStruct() && window.__designer.count() === 1), "re-open export keeps structure and prop");
  // DXF
  await p.click("#restart"); const dxf = require("fs").readFileSync("" + __dirname + "/../server/fixtures/lshape_nounits_oldpoly.dxf", "utf8");
  const e1 = await p.evaluate(t => window.__designer.importFile("l.dxf", t), dxf); ok(e1 === "", "DXF import ok");
  // Lab map handoff
  const lab = await ctx.newPage(); await lab.addInitScript(() => { window.__spacersTest = true; }); await lab.goto("" + BASE + "/lab.html"); await lab.waitForTimeout(2500);
  const mapJson = await lab.evaluate(() => JSON.stringify(window.__spacers.exportMap()));
  await lab.evaluate(m => localStorage.setItem("spacer.designer.import", m), mapJson);
  await lab.evaluate(() => localStorage.removeItem("spacer.designer.v1"));
  await lab.goto("" + BASE + "/designer.html"); await lab.waitForTimeout(1500);
  ok(!(await lab.isVisible("#start")) && await lab.evaluate(() => window.__designer.hasStruct()), "Lab map handed to Designer (no start screen)");
  await lab.evaluate(() => window.__designer.setView(1.0)); await lab.waitForTimeout(400); await lab.screenshot({ path: "./design_labmap.png" });
  // bad file
  const bad = await lab.evaluate(() => window.__designer.importFile("x.json", '{"hello":1}')); ok(bad.length > 0, "bad JSON refused: " + bad);
  // server map (no mission may exist)
  const srv = await lab.evaluate(async () => { const r = await fetch("/api/map.json"); return r.status; }); console.log("server /api/map.json status", srv);
  console.log("errors:", JSON.stringify(errs.filter(e => !/accounts.google/.test(e)))); await b.close();
})();
