"use strict";
const assert = require("assert"), fs = require("fs"), os = require("os"), path = require("path");
const cli = require("../tools/spacer.js"), SceneJson = require("../public/js/scenejson.js");
(async () => {
	const f = path.join(fs.mkdtempSync(path.join(os.tmpdir(), "spc-")), "room.json");
	assert((await cli.main(["templates"])).split("\n").includes("Office"));
	assert(/Made/.test(await cli.main(["new", "office", f])));
	assert(/Placed 2/.test(await cli.main(["add", f, "bed_single", "3", "2", "0", "2", "1.5"])));
	const doc = JSON.parse(fs.readFileSync(f, "utf8")); assert.deepStrictEqual(SceneJson.validate(doc), []); assert.strictEqual(doc.designer.struct.kind, "segs");
	const r = JSON.parse(await cli.main(["map", f, "--json"])); assert(r.coverage >= 90, "coverage " + r.coverage);
	assert(/Removed 2/.test(await cli.main(["remove", f, "bed_single"])));
	await assert.rejects(cli.main(["add", f, "no_such_prop", "1", "1"]));
	await assert.rejects(cli.main(["new", "castle", f]));
	await assert.rejects(cli.main(["ask", f, "put a bed"]), /SPACER_KEY/);
	/* ask with a fake provider: the key must only go to that provider, and tool calls are clamped */
	process.env.SPACER_KEY = "k-test"; process.env.SPACER_MODEL = "m"; process.env.SPACER_PROVIDER = "groq";
	let seen = null; global.fetch = async (url, o) => { seen = { url, h: o.headers, b: JSON.parse(o.body) }; return { ok: true, json: async () => ({ choices: [{ message: { content: "ok", tool_calls: [{ function: { name: "add_prop", arguments: JSON.stringify({ name: "bed_single", x: 2, z: 2, count: 999 }) } }, { function: { name: "rm_rf", arguments: "{}" } }] } }] }) }; };
	const out = await cli.main(["ask", f, "a lot of beds"]);
	assert(/^https:\/\/api\.groq\.com\/openai\/v1\/chat\/completions$/.test(seen.url) && seen.h.authorization === "Bearer k-test");
	assert(/Placed 20/.test(out) && /Skipped/.test(out) && !/k-test/.test(out) && !fs.readFileSync(f, "utf8").includes("k-test"));
	assert.strictEqual(Object.keys(seen.b).includes("temperature"), false);
	console.log("cli checks passed");
})().catch(e => { console.error(e); process.exit(1); });
