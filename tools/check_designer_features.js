const { chromium } = require(process.env.PLAYWRIGHT || "playwright");
const BASE = process.env.BASE || "http://127.0.0.1:3000";
(async () => {
  const b = await chromium.launch({ executablePath: process.env.CHROME || undefined, args: ["--no-sandbox", "--use-gl=swiftshader"] });
  const ctx = await b.newContext({ viewport: { width: 1400, height: 850 } }); const p = await ctx.newPage(); const errs = [];
  p.on("pageerror", e => errs.push(e.message)); p.on("console", m => { if (m.type() === "error") errs.push(m.text()); });
  await p.addInitScript(() => { window.__spacersTest = true; });
  const ok = (c, m) => console.log(c ? "ok  " : "FAIL", m);
  await p.goto("" + BASE + "/designer.html"); await p.waitForTimeout(1500);
  await p.click("#tpls button:has-text('Two-bedroom home')"); await p.waitForTimeout(400); await p.evaluate(() => { window.__designer.adv(true); document.querySelectorAll("details.sec").forEach(d => d.open = true); });
  // sun
  const a = await p.evaluate(() => [window.__designer.sunAngles(51, 11, 12), window.__designer.sunAngles(51, 5, 12), window.__designer.sunAngles(51, 5, 0)]);
  ok(a[0].el > 10 && a[0].el < 20, "Calgary Dec noon sun ~15.5 deg: " + a[0].el.toFixed(1)); ok(a[1].el > 58 && a[1].el < 66, "June noon ~62: " + a[1].el.toFixed(1)); ok(a[2].el < 0, "midnight sun down");
  ok(Math.abs(a[0].az - 180) < 3, "noon sun due south " + a[0].az.toFixed(0));
  await p.check("#sunOn"); await p.fill("#q", "bed_double"); await p.click("#list button"); let pt = await p.evaluate(() => window.__designer.project(3, 2)); await p.mouse.click(pt.x, pt.y); await p.keyboard.press("Escape");
  await p.selectOption("#sunM", "11"); await p.evaluate(() => { const e = document.getElementById("sunT"); e.value = 15.5; e.dispatchEvent(new Event("input")); }); await p.evaluate(() => window.__designer.setView(1.0)); await p.waitForTimeout(500);
  ok((await p.textContent("#sunTxt")).includes("15:30"), "sun text " + await p.textContent("#sunTxt")); await p.screenshot({ path: "./sun.png" });
  // route: door gap between bedroom partitions: wheelchair 0.8 vs door 0.9
  const r1 = await p.evaluate(() => window.__designer.route([3, 7], [9, 7], 0.8)); console.log("route wheelchair:", r1);
  const r2 = await p.evaluate(() => window.__designer.route([3, 7], [9, 7], 1.3)); console.log("route forklift:", r2);
  ok(/Fits/.test(r1), "wheelchair fits template doors"); ok(/Does not fit|No way/.test(r2), "forklift does not fit door");
  // block door with a wardrobe
  const r3 = await p.evaluate(() => window.__designer.route([3, 1], [9, 1], 0.8)); console.log("route through gap:", r3);
  await p.screenshot({ path: "./route.png" });
  // before/after
  await p.click("#bSave"); await p.fill("#q", "sofa_3seat"); await p.click("#list button"); pt = await p.evaluate(() => window.__designer.project(9, 7)); await p.mouse.click(pt.x, pt.y); await p.keyboard.press("Escape");
  await p.check("#bOn"); await p.waitForTimeout(600); ok(await p.isVisible("#cmp"), "compare overlay shown"); await p.screenshot({ path: "./compare.png" });
  // sharing
  const p2 = await ctx.newPage(); await p2.addInitScript(() => { window.__spacersTest = true; });
  await p.click("#shShare"); await p.waitForTimeout(800); const code = await p.inputValue("#shCode"); ok(code.length === 6, "room code " + code);
  await p2.goto("" + BASE + "/designer.html#room=" + code); await p2.waitForTimeout(1500);
  ok((await p2.evaluate(() => window.__designer.count())) === 2, "second person sees the layout: " + await p2.evaluate(() => window.__designer.count()));
  await p2.fill("#q", "dining_table"); await p2.click("#list button"); pt = await p2.evaluate(() => window.__designer.project(3, 7)); await p2.mouse.click(pt.x, pt.y); await p2.waitForTimeout(600);
  ok((await p.evaluate(() => window.__designer.count())) === 3, "first person receives the new table");
  console.log("share text:", await p.evaluate(() => window.__designer.shareText()));
  console.log("errors:", JSON.stringify(errs.filter(e => !/accounts.google/.test(e)))); await b.close();
})();
