"use strict";
/** API keys. API_KEY is one shared key (as before). API_KEYS="r1:abc,r2:def,phone:xyz" gives each car or person its own,
 *  so one can be taken away without changing the others. Keys are compared in constant time. */
const crypto = require("node:crypto");
function parse(env) {
	const list = [];
	if (env.API_KEY) list.push({ name: "shared", key: String(env.API_KEY) });
	for (const part of String(env.API_KEYS || "").split(",")) {
		const t = part.trim(); if (!t) continue;
		const i = t.indexOf(":");
		const name = i > 0 ? t.slice(0, i).trim() : "key" + (list.length + 1), key = i > 0 ? t.slice(i + 1).trim() : t;
		if (key) list.push({ name, key });
	}
	return list;
}
function make(env) {
	const list = parse(env);
	const same = (a, b) => { const x = crypto.createHash("sha256").update(a).digest(), y = crypto.createHash("sha256").update(b).digest(); return crypto.timingSafeEqual(x, y); };
	return {
		on: list.length > 0,
		names: list.map(k => k.name),
		who(header) { // the name of the matching key, or null
			if (typeof header !== "string" || !header) return null;
			let hit = null;
			for (const k of list) if (same(header, k.key) && !hit) hit = k.name; // no early exit: same time whichever key matches
			return hit;
		},
		ok(header) { return !list.length || this.who(header) !== null; }
	};
}
module.exports = { parse, make };
