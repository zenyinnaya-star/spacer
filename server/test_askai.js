const assert = require("assert"), A = require("../public/js/askai.js");
const ctx = { W: 24, H: 16, cell: 0.5, rooms: [{ name: "Cold room", cx: 5, cy: 5 }], shelves: [[3, 3]] };
const seen = []; const fake = (reply, status) => async (url, init) => { seen.push({ url, init }); return { ok: (status || 200) < 400, status: status || 200, json: async () => reply }; };
(async () => {
	// openai wire
	let r = await A.ask({ provider: "openai", model: "m", key: "sk-test-123", text: "put shelves at 4,4 and show the wiring", ctx }, fake({ choices: [{ message: { content: "Done.", tool_calls: [{ function: { name: "addShelf", arguments: '{"cx":4,"cy":4}' } }, { function: { name: "showLayer", arguments: '{"layer":"electrical","on":true}' } }] } }] }));
	assert.deepStrictEqual(r.commands, [{ type: "addShelf", cx: 4, cy: 4 }, { type: "showLayer", layer: "electrical", on: true }], JSON.stringify(r));
	const s = seen[0]; assert.strictEqual(s.url, "https://api.openai.com/v1/chat/completions"); assert.strictEqual(s.init.headers.authorization, "Bearer sk-test-123"); assert.strictEqual(s.init.credentials, "omit");
	const sent = JSON.parse(s.init.body); assert.strictEqual(sent.tools.length, 7); assert.ok(!JSON.stringify(sent).includes("sk-test-123"), "key never in the body"); assert.ok(sent.messages[0].content.includes("Cold room"));
	// anthropic wire
	seen.length = 0; r = await A.ask({ provider: "anthropic", model: "m", key: "k-abc", text: "x-ray on", ctx }, fake({ content: [{ type: "text", text: "Ok" }, { type: "tool_use", name: "xray", input: { on: true } }] }));
	assert.deepStrictEqual(r.commands, [{ type: "xray", on: true }]); assert.strictEqual(seen[0].url, "https://api.anthropic.com/v1/messages"); assert.strictEqual(seen[0].init.headers["x-api-key"], "k-abc"); assert.ok(seen[0].init.headers["anthropic-dangerous-direct-browser-access"]);
	// strict: invented command / bad args refused, valid ones still go
	r = await A.ask({ provider: "openai", model: "m", key: "k", text: "t", ctx }, fake({ choices: [{ message: { tool_calls: [{ function: { name: "deleteEverything", arguments: "{}" } }, { function: { name: "addShelf", arguments: '{"cx":"1; drop","cy":2}' } }, { function: { name: "goTo", arguments: '{"room":"Cold room"}' } }] } }] }));
	assert.deepStrictEqual(r.commands, [{ type: "goTo", room: "Cold room" }]); assert.strictEqual(r.skipped.length, 2);
	r = await A.ask({ provider: "openai", model: "m", key: "k", text: "t", ctx }, fake({ choices: [{ message: { content: "I can only move shelves and walk you to rooms." } }] })); assert.ok(r.error && /only move shelves/.test(r.error) && !r.commands);
	// at most 6 calls acted on
	r = await A.ask({ provider: "openai", model: "m", key: "k", text: "t", ctx }, fake({ choices: [{ message: { tool_calls: Array(10).fill({ function: { name: "xray", arguments: '{"on":true}' } }) } }] })); assert.strictEqual(r.commands.length, 6);
	// guards on the address and key
	assert.ok((await A.ask({ provider: "openai", model: "m", key: "k", baseUrl: "http://evil.example/v1", text: "t", ctx }, fake({}))).error.match(/https/), "plain http to a remote host refused");
	assert.ok((await A.ask({ provider: "openai", model: "m", key: "k", baseUrl: "https://user:pw@x.example", text: "t", ctx }, fake({}))).error);
	seen.length = 0; r = await A.ask({ provider: "openai", model: "llama", baseUrl: "http://localhost:11434/v1", text: "x-ray on", ctx }, fake({ choices: [{ message: { tool_calls: [{ function: { name: "xray", arguments: '{"on":true}' } }] } }] })); assert.ok(r.commands && !seen[0].init.headers.authorization, "local model needs no key and sends none");
	assert.ok((await A.ask({ provider: "openai", model: "m", key: "", text: "t", ctx }, fake({}))).error.match(/key/));
	assert.ok((await A.ask({ provider: "openai", key: "k", text: "t", ctx }, fake({}))).error.match(/model/));
	assert.ok((await A.ask({ provider: "openai", model: "m", key: "k", text: "  ", ctx }, fake({}))).error.match(/Type/));
	// error messages never contain the key
	for (const st of [401, 429, 500]) { const e = (await A.ask({ provider: "openai", model: "m", key: "sk-SECRET", text: "t", ctx }, fake({}, st))).error; assert.ok(e && !e.includes("sk-SECRET"), "status " + st); }
	const e2 = (await A.ask({ provider: "openai", model: "m", key: "sk-SECRET", text: "t", ctx }, async () => { throw new Error("boom sk-SECRET"); })).error; assert.ok(!e2.includes("sk-SECRET"), "network error hides key");
	console.log("askai tests passed");
})().catch(e => { console.error(e); process.exit(1); });
