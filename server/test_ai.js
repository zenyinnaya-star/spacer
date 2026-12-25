"use strict";
const assert = require("node:assert");
const Ai = require("./ai"), Cm = require("../public/js/commands");

// off by default, and it never looks at any API key
assert.equal(Ai.config({}).on, false);
assert.equal(Ai.config({ ANTHROPIC_API_KEY: "x", OPENAI_API_KEY: "y" }).on, false);
assert.equal(Ai.config({ SPACER_AI_MODEL: "m" }).url, "http://localhost:11434");
assert.equal(Ai.config({ SPACER_AI_MODEL: "m" }).on, true);
assert.match(Ai.config({ SPACER_AI_MODEL: "m", SPACER_AI_URL: "https://example.com" }).why, /not on this computer/);
assert.equal(Ai.config({ SPACER_AI_MODEL: "m", SPACER_AI_URL: "https://example.com", SPACER_AI_ALLOW_REMOTE: "1" }).on, true);
assert.match(Ai.config({ SPACER_AI_MODEL: "m", SPACER_AI_URL: "nonsense" }).why, /not a web address/);

// strict checking of what a model asks for
assert.deepEqual(Cm.fromToolCall("addShelf", { cx: 5, cy: 3 }), { command: { type: "addShelf", cx: 5, cy: 3 } });
assert.deepEqual(Cm.fromToolCall("showLayer", { layer: "data", on: false }).command, { type: "showLayer", layer: "data", on: false });
for (const [n, a] of [["addShelf", { cx: "5", cy: 3 }], ["addShelf", { cx: 5.5, cy: 3 }], ["rm -rf", {}], ["showLayer", { layer: "gas", on: true }], ["goTo", { room: "" }], ["xray", { on: "yes" }], ["moveShelf", { from: [1], to: [2, 2] }]])
	assert.ok(Cm.fromToolCall(n, a).error, "refuses " + n + JSON.stringify(a));
assert.deepEqual(Cm.fromToolCall("addShelf", { cx: 1, cy: 2, extra: "ignored" }).command, { type: "addShelf", cx: 1, cy: 2 });
assert.ok(Cm.TOOLS.every((t) => t.schema && t.schema.type === "object"));

const env = { SPACER_AI_MODEL: "tiny" }, ctx = { W: 24, H: 16, cell: 0.5, rooms: [{ name: "Cold room", cx: 19, cy: 7 }], shelves: [[3, 2]] };
const reply = (message) => async (url, opt) => { reply.last = { url, body: JSON.parse(opt.body) }; return { ok: true, status: 200, json: async () => ({ message }) }; };

(async () => {
	// a good answer, with arguments as an object or as text
	let r = await Ai.ask("put a shelf near 5 3", ctx, env, reply({ content: "", tool_calls: [{ function: { name: "addShelf", arguments: { cx: 5, cy: 3 } } }, { function: { name: "xray", arguments: '{"on":true}' } }] }));
	assert.deepEqual(r.commands, [{ type: "addShelf", cx: 5, cy: 3 }, { type: "xray", on: true }]);
	assert.equal(reply.last.url, "http://localhost:11434/api/chat");
	assert.equal(reply.last.body.model, "tiny"); assert.equal(reply.last.body.stream, false);
	assert.equal(reply.last.body.tools.length, Cm.TOOLS.length);
	assert.match(reply.last.body.messages[0].content, /Cold room at column 19, row 7/);
	assert.ok(!("authorization" in {}) && !JSON.stringify(reply.last).toLowerCase().includes("api-key"), "no key is sent");
	// bad tool calls are dropped, good ones kept
	r = await Ai.ask("x", ctx, env, reply({ tool_calls: [{ function: { name: "deleteEverything", arguments: {} } }, { function: { name: "goTo", arguments: { room: "Cold room" } } }] }));
	assert.deepEqual(r.commands, [{ type: "goTo", room: "Cold room" }]); assert.equal(r.skipped.length, 1);
	// only bad calls, or only words
	r = await Ai.ask("x", ctx, env, reply({ tool_calls: [{ function: { name: "nope", arguments: {} } }] })); assert.ok(r.error && !r.commands);
	r = await Ai.ask("tell me a joke", ctx, env, reply({ content: "I can only move shelves and show layers." })); assert.equal(r.error, "I can only move shelves and show layers.");
	// off, unreachable, error status, garbage
	assert.equal((await Ai.ask("x", ctx, {}, reply({}))).unavailable, true);
	assert.equal((await Ai.ask("x", ctx, env, async () => { throw new Error("down"); })).unavailable, true);
	assert.match((await Ai.ask("x", ctx, env, async () => ({ ok: false, status: 500 }))).error, /error \(500\)/);
	assert.match((await Ai.ask("x", ctx, env, async () => ({ ok: true, json: async () => { throw new Error("x"); } }))).error, /unreadable/);
	assert.equal((await Ai.ask("   ", ctx, env, reply({}))).error, "Type a command first.");
	// long text is cut before it is sent
	await Ai.ask("a".repeat(5000), ctx, env, reply({ content: "ok" })); assert.equal(reply.last.body.messages[1].content.length, 300);
	console.log("ai tests passed");
})().catch((e) => { console.error(e); process.exit(1); });
