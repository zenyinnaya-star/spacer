const { chromium } = require(process.env.PLAYWRIGHT || "playwright");
(async () => {
  const b = await chromium.launch({ executablePath: process.env.CHROME || undefined, args: ["--no-sandbox", "--use-gl=swiftshader"] });
  const p = await b.newPage({ viewport: { width: 1400, height: 850 } }); const errs = [];
  p.on("pageerror", e => errs.push(e.message)); p.on("console", m => { if (m.type() === "error") errs.push(m.text()); });
  await p.addInitScript(() => { window.__spacersTest = true; if(!sessionStorage.getItem('c')){localStorage.clear();sessionStorage.setItem('c','1')} });
  await p.goto("" + (process.env.BASE || "http://127.0.0.1:3000") + "/designer.html"); await p.waitForTimeout(1500);
  if (await p.isVisible("#start")) { await p.click("#tpls button:has-text('Empty room')"); await p.waitForTimeout(400); }
  const D = () => p.evaluate(() => ({ n: window.__designer.count(), it: window.__designer.items(), sel: window.__designer.selected(), ov: window.__designer.overlaps() }));
  const ok = (c, m) => console.log(c ? "ok  " : "FAIL", m);
  await p.evaluate(() => window.__designer.setView(1.5)); await p.waitForTimeout(300);
  ok(await p.evaluate(() => window.__designer.lib()) >= 200, "library loaded");
  await p.fill("#q", "bed_double"); await p.click("#list button"); 
  let pt = await p.evaluate(() => window.__designer.project(4, 4)); await p.mouse.click(pt.x, pt.y); let d = await D(); ok(d.n === 1 && Math.abs(d.it[0].x - 4) < 0.35, "placed a bed " + JSON.stringify(d.it[0]));
  await p.keyboard.press("Escape"); await p.fill("#q", "dining_table"); await p.click("#list button"); pt = await p.evaluate(() => window.__designer.project(4.2, 4.3)); await p.mouse.click(pt.x, pt.y);
  d = await D(); ok(d.n === 2 && d.ov === 1, "second item overlaps first -> overlap flagged (" + d.ov + ")");
  await p.keyboard.press("Escape"); await p.keyboard.press("e"); d = await D(); ok(Math.abs(d.it[1].turn - Math.PI / 12) < 0.01, "E turns 15 deg");
  await p.keyboard.press("Shift+E"); d = await D(); ok(Math.abs(d.it[1].turn - (Math.PI / 12 + Math.PI / 2)) < 0.01, "Shift+E turns 90");
  // drag second item away
  let a = await p.evaluate(() => window.__designer.project(4.2, 4.3)), c = await p.evaluate(() => window.__designer.project(9, 6));
  await p.mouse.move(a.x, a.y); await p.mouse.down(); await p.mouse.move((a.x + c.x) / 2, (a.y + c.y) / 2, { steps: 4 }); await p.mouse.move(c.x, c.y, { steps: 4 }); await p.mouse.up();
  d = await D(); ok(d.it[1].x > 7 && d.ov === 0, "dragged away: x=" + d.it[1].x.toFixed(2) + " overlaps=" + d.ov);
  // lock then try to move
  await p.keyboard.press("l"); await p.keyboard.press("ArrowRight"); const x1 = (await D()).it[1].x; ok(x1 === d.it[1].x && (await D()).it[1].locked, "locked item does not move with arrows");
  await p.mouse.move(c.x, c.y); await p.mouse.down(); await p.mouse.move(c.x - 80, c.y, { steps: 5 }); await p.mouse.up(); ok((await D()).it[1].x === x1, "locked item does not drag");
  await p.keyboard.press("l"); await p.keyboard.press("ArrowRight"); ok((await D()).it[1].x > x1, "unlocked: arrow nudges");
  await p.fill("#fx", "6.5"); await p.press("#fx", "Tab"); ok(Math.abs((await D()).it[1].x - 6.5) < 1e-6, "typed X sets position exactly");
  // undo / redo
  await p.evaluate(() => document.activeElement.blur()); await p.keyboard.press("Control+z"); await p.waitForTimeout(100); ok((await D()).it[1].x !== 6.5, "undo reverts typed X");
  await p.keyboard.press("Control+y"); ok(Math.abs((await D()).it[1].x - 6.5) < 1e-6, "redo restores");
  await p.keyboard.press("d"); ok((await D()).n === 3, "D duplicates"); await p.keyboard.press("Delete"); ok((await D()).n === 2, "Delete removes");
  // lamp: wall item keeps its height
  await p.fill("#q", "wall_sconce"); await p.click("#list button"); pt = await p.evaluate(() => window.__designer.project(1, 1)); await p.mouse.click(pt.x, pt.y); d = await D(); ok(Math.abs(d.it[2].y - 1.7) < 0.2 || d.it[2].y > 1, "wall light placed at its height " + d.it[2].y);
  const doc = await p.evaluate(() => window.__designer.doc()); ok(doc.place.filter(x => !/^structure_/.test(x.prefab || x.name || "")).length === 3 && doc.place.some(x => x.locked === undefined), "export has 3 placements");
  const re = await p.evaluate(doc => { const okk = window.__designer.load(JSON.stringify(doc)); return [okk, window.__designer.count()]; }, doc); ok(re[0] && re[1] === 3, "re-open own export");
  const bad = await p.evaluate(() => window.__designer.load('{"format":"nope"}')); ok(bad === false, "bad file refused");
  await p.reload(); await p.waitForTimeout(1200); ok((await D()).n === 3, "autosave survives reload");
  await p.evaluate(() => window.__designer.setView(0.95)); await p.waitForTimeout(400); await p.screenshot({ path: "designer.png" });
  console.log("errors:", JSON.stringify(errs.filter(e => !/accounts.google/.test(e)))); await b.close();
})();
