const { chromium } = require(process.env.PLAYWRIGHT || "playwright");
(async () => {
  const BASE = process.env.BASE || "http://127.0.0.1:3000";
  const b = await chromium.launch({ executablePath: process.env.CHROME || undefined, args: ["--no-sandbox", "--use-gl=swiftshader"] });
  const ctx = await b.newContext({ viewport: { width: 1400, height: 850 } }), p = await ctx.newPage(); const errs = [], reqs = [];
  p.on("pageerror", e => errs.push(e.message)); p.on("console", m => { if (m.type() === "error") errs.push(m.text()); });
  p.on("request", r => reqs.push({ url: r.url(), headers: r.headers(), body: r.postData() || "" }));
  await p.addInitScript(() => { window.__spacersTest = true; });
  const ok = (c, m) => console.log(c ? "ok  " : "FAIL", m);
  const KEY = "sk-TEST-KEY-12345", hits = [];
  await p.route("https://llm.test/**", async route => { const rq = route.request(); hits.push({ url: rq.url(), auth: rq.headers().authorization, body: rq.postData() });
    await route.fulfill({ status: 200, contentType: "application/json", headers: { "access-control-allow-origin": "*", "access-control-allow-headers": "*" }, body: JSON.stringify({ choices: [{ message: { content: "Turning on the see-through walls.", tool_calls: [{ function: { name: "xray", arguments: '{"on":true}' } }] } }] }) }); });
  await p.goto(BASE + "/lab.html"); await p.waitForTimeout(2000);
  ok(await p.isVisible("#cmdIn"), "Ask Spacer is visible in Simple mode");
  // phrases work with no AI
  await p.fill("#cmdIn", "x-ray on"); await p.click("#cmdRun"); await p.waitForTimeout(300); ok(!/Not a command|Try:/.test(await p.textContent("#cmdOut")), "phrase works with no AI: " + (await p.textContent("#cmdOut")).slice(0, 60));
  await p.fill("#cmdIn", "could you open up some room near the cold area for me"); await p.click("#cmdRun"); await p.waitForTimeout(300); ok(/Try:|Free-form/.test(await p.textContent("#cmdOut")), "free sentence says what to do when no AI is on");
  // connect
  await p.click("#aiBox summary"); await p.selectOption("#aiProv", "openai"); ok(await p.inputValue("#aiBase") === "https://api.openai.com/v1", "default address filled");
  await p.fill("#aiBase", "https://llm.test/v1"); await p.fill("#aiModel", "test-model"); await p.fill("#aiKey", KEY); await p.waitForTimeout(200);
  ok(/Ready/.test(await p.textContent("#aiState")), "state says ready");
  await p.fill("#cmdIn", "could you open up some room near the cold area for me"); await p.click("#cmdRun"); await p.waitForTimeout(800);
  const out = await p.textContent("#cmdOut"); ok(hits.length === 1 && hits[0].auth === "Bearer " + KEY, "the provider got one call with the key"); ok(/see-through|X-ray/i.test(out) && !/Try:/.test(out), "AI sentence ran a command: " + out.replace(/\n/g, " | ").slice(0, 100));
  // key hygiene
  const toServer = reqs.filter(r => r.url.startsWith(BASE)); ok(toServer.every(r => !r.url.includes(KEY) && !r.body.includes(KEY) && !JSON.stringify(r.headers).includes(KEY)), "the key was never sent to Spacer's server (" + toServer.length + " requests checked)");
  const st = await p.evaluate(() => ({ s: sessionStorage.getItem("spacer.ai.key"), l: localStorage.getItem("spacer.ai.key"), cfg: localStorage.getItem("spacer.ai.cfg") }));
  ok(st.s === KEY && st.l === null, "key is in this tab only by default"); ok(!st.cfg.includes(KEY), "settings saved without the key");
  await p.reload(); await p.waitForTimeout(1500); ok(await p.inputValue("#aiKey") === KEY && await p.inputValue("#aiModel") === "test-model", "same tab keeps it across a reload");
  // remember
  await p.click("#aiBox summary"); await p.check("#aiKeep"); const st2 = await p.evaluate(() => ({ s: sessionStorage.getItem("spacer.ai.key"), l: localStorage.getItem("spacer.ai.key") })); ok(st2.l === KEY && st2.s === null, "remember moves it to the browser");
  // forget
  await p.click("#aiForget"); const st3 = await p.evaluate(() => ({ s: sessionStorage.getItem("spacer.ai.key"), l: localStorage.getItem("spacer.ai.key"), cfg: localStorage.getItem("spacer.ai.cfg") })); ok(st3.s === null && st3.l === null && !st3.cfg.includes(KEY) && await p.inputValue("#aiKey") === "", "forget removes it everywhere");
  // bad inputs
  await p.fill("#aiBase", "http://evil.example/v1"); await p.fill("#aiKey", KEY); await p.fill("#cmdIn", "do something odd"); await p.click("#cmdRun"); await p.waitForTimeout(500); ok(/https/.test(await p.textContent("#cmdOut")), "plain http to a remote host refused");
  ok(hits.length === 1, "no call was made to the bad address");
  // advanced tools tick still hides the rest
  ok(!(await p.isVisible("#wireOn")), "advanced panels still hidden in Simple mode");
  console.log("errors:", JSON.stringify(errs.filter(e => !/accounts.google|ERR_FAILED|net::/.test(e)))); await b.close();
})();
