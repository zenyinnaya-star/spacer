"use strict";
// Commercial / SDK drone adapter. Reads one JSON object per line (from a file or stdin) in YOUR drone's own format,
// maps it to the standard Spacer drone message and posts it to the server.
//   node drone/sdk_adapter.js --server http://localhost:3000 [--file flight.jsonl] [--map map.json] [--rate 10]
// If the drone SDK already gives you x, y, z (metres) and a downward range, the default map below works:
//   {"x":2.4,"y":1.3,"alt":3.1,"down_range":1.5}  ->  height_below = alt - down_range
// Edit map.json to rename fields:  {"x":"pos_x","y":"pos_y","alt":"height_agl","down_range":"lidar_down"}
const fs = require("node:fs");
const readline = require("node:readline");
const args = process.argv.slice(2);
const opt = (k, d) => {
	const i = args.indexOf("--" + k);
	return i >= 0 ? args[i + 1] : d;
};
const SERVER = opt("server", "http://localhost:3000").replace(/\/$/, "");
const KEY = opt("key", process.env.API_KEY || "");
const RATE = parseFloat(opt("rate", "10")); // messages per second when replaying a file; 0 = as fast as possible
const F = { x: "x", y: "y", alt: "alt", down_range: "down_range", ...(opt("map") ? JSON.parse(fs.readFileSync(opt("map"), "utf8")) : {}) };

/** Pure mapping function, also used by the tests. */
function toStandard(line, id = "D1") {
	const x = line[F.x],
		y = line[F.y],
		alt = line[F.alt],
		down = line[F.down_range];
	if (![x, y, alt, down].every(Number.isFinite)) return null;
	return { type: "telemetry", robot_id: id, robot_type: "aerial", source: "sdk", pose: { x, y, z: alt, theta: Number.isFinite(line.yaw) ? line.yaw : 0 }, height_below: Math.max(0, +(alt - down).toFixed(2)), confidence: 0.95 };
}

async function post(msg) {
	const h = { "content-type": "application/json" };
	if (KEY) h["x-api-key"] = KEY;
	const r = await fetch(SERVER + "/api/drone/telemetry", { method: "POST", headers: h, body: JSON.stringify(msg) });
	if (!r.ok) throw new Error(r.status + " " + (await r.text()));
}

async function main() {
	const input = opt("file") ? fs.createReadStream(opt("file")) : process.stdin;
	let n = 0,
		skipped = 0;
	for await (const raw of readline.createInterface({ input })) {
		if (!raw.trim()) continue;
		let line;
		try {
			line = JSON.parse(raw);
		} catch {
			skipped++;
			continue;
		}
		const msg = toStandard(line);
		if (!msg) {
			skipped++;
			continue;
		}
		await post(msg);
		n++;
		if (RATE > 0) await new Promise(r => setTimeout(r, 1000 / RATE));
	}
	console.log(`sent ${n} messages, skipped ${skipped}`);
}
if (require.main === module) main().catch(e => (console.error(e.message), process.exit(1)));
module.exports = { toStandard };
