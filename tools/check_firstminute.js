const { chromium } = require(process.env.PLAYWRIGHT || "playwright");
(async () => {
  const BASE = process.env.BASE || "http://127.0.0.1:3000";
  const b = await chromium.launch({ executablePath: process.env.CHROME || undefined, args: ["--no-sandbox", "--use-gl=swiftshader"] });
  const ctx = await b.newContext({ viewport: { width: 1400, height: 850 }, permissions: ["clipboard-read", "clipboard-write"] }), p = await ctx.newPage(); const errs = [];
  p.on("pageerror", e => errs.push(e.message)); p.on("console", m => { if (m.type() === "error") errs.push(m.text()); });
  await p.addInitScript(() => { window.__spacersTest = true; });
  const ok = (c, m) => console.log(c ? "ok  " : "FAIL", m);
  await p.goto(BASE + "/lab.html"); await p.waitForTimeout(2000);
  ok(await p.isVisible("#welcome"), "first visit shows Start here");
  await p.click("#wTour"); await p.waitForTimeout(400); ok(await p.getAttribute('.views button[data-v="tour"]', "aria-pressed") === "true", "Walk through it switches to Tour");
  await p.click("#wMove"); await p.waitForTimeout(200); ok(await p.inputValue("#clickMode") === "edit", "Move a shelf turns on layout editing");
  await p.click("#wAsk"); ok(await p.inputValue("#cmdIn") === "add a shelf at 5,3", "Ask in a sentence fills an example");
  await p.click("#cmdRun"); await p.waitForTimeout(300); ok(!/Not a command|Try:/.test(await p.textContent("#cmdOut")), "the example runs: " + (await p.textContent("#cmdOut")).slice(0, 70).replace(/\n/g, " "));
  const links = await p.$$eval("#welcome a", a => a.map(x => x.getAttribute("href"))); ok(links.includes("designer.html") && links.includes("problems.html"), "links to the Designer and the problem form");
  await p.click("#wHide"); ok(!(await p.isVisible("#welcome")), "can be hidden"); await p.reload(); await p.waitForTimeout(1500); ok(!(await p.isVisible("#welcome")), "stays hidden after reload");
  // designer fit check
  await p.goto(BASE + "/designer.html"); await p.waitForTimeout(1500); await p.click("#tpls button:has-text('Empty room')"); await p.waitForTimeout(300);
  await p.evaluate(() => { window.__designer.adv(true); document.querySelectorAll("details.sec").forEach(d => d.open = true); });
  ok(await p.$$eval("#fitItem option", o => o.length) > 200, "prop list filled");
  let t = await p.evaluate(() => window.__designer.fit("sofa_3seat", 0.81, 2.03)); ok(/fits/.test(t) && !/will not/.test(t), "3-seat sofa (2.4 x 0.75 x 0.9) through 81 cm: " + t.slice(0, 80));
  t = await p.evaluate(() => window.__designer.fit("wardrobe", 0.6, 2.03)); ok(/will not fit/.test(t), "wardrobe (1.2 x 2 x 0.64) does not fit a 60 cm door: " + t.slice(0, 70));
  t = await p.evaluate(() => window.__designer.fit("wardrobe", 0.7, 2.03)); ok(/fits/.test(t) && /tipped/.test(t), "wardrobe fits a 70 cm door only tipped over: " + t.slice(0, 90));
  t = await p.evaluate(() => window.__designer.fit("fridge_tall_double", 0.81, 2.03)); ok(/upright/.test(t), "tall fridge (0.9 x 1.85 x 0.76) fits an 81 cm door upright: " + t.slice(0, 100));
  await p.click("#fitRoute"); ok(await p.inputValue("#rW") === "0.86", "route check width set from the prop: " + await p.inputValue("#rW"));
  // share + copy link
  await p.click("#shShare"); await p.waitForTimeout(800); ok(await p.isVisible("#shCopy"), "Copy the link shows after sharing");
  await p.click("#shCopy"); await p.waitForTimeout(300); const clip = await p.evaluate(() => navigator.clipboard.readText()); ok(/designer\.html#room=[a-z0-9]{6}$/.test(clip), "link copied: " + clip);
  console.log("errors:", JSON.stringify(errs.filter(e => !/accounts.google|ERR_FAILED|net::|WebSocket/.test(e)))); await b.close();
})();
