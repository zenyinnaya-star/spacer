"use strict";
/**
 * Drone connector. Any drone that can send the standard message adds a height layer to the map.
 *
 *   commercial drone (SDK)  ->  adapter  ->  POST /api/drone/telemetry  ->  this module
 *   toy drone (video only)  ->  adapter  ->  same message, lower confidence
 *
 * Standard message:
 *   { "type": "telemetry", "robot_id": "D1", "robot_type": "aerial",
 *     "source": "sdk" | "video-estimate",
 *     "pose": { "x": 2.4, "y": 1.3, "z": 3.1, "theta": 0.8 },      // metres, same world frame as the cars
 *     "height_below": 1.6,                                         // metres: height of whatever is under the drone (0 = bare floor)
 *     "confidence": 0.95 }                                         // 0..1, optional
 *
 * An SDK source measures; a video-estimate source guesses from the picture, so it is capped lower
 * and a measurement never overwrites a better one.
 */

const SOURCES = {
	sdk: { cap: 1, def: 0.95 },
	"video-estimate": { cap: 0.8, def: 0.5 }
};
const MAX_HEIGHT = 12;

function bad(msg) {
	return Object.assign(new Error(msg), { status: 400 });
}
const num = (v, name) => {
	if (typeof v !== "number" || !Number.isFinite(v)) throw bad(name + " must be a number");
	return v;
};

/** Validate one standard message and return a clean copy. */
function normalize(body) {
	if (!body || typeof body !== "object") throw bad("body must be a JSON object");
	if (body.type !== undefined && body.type !== "telemetry") throw bad('type must be "telemetry"');
	const source = body.source || "sdk";
	const spec = SOURCES[source];
	if (!spec) throw bad("source must be one of: " + Object.keys(SOURCES).join(", "));
	const p = body.pose || {};
	const out = {
		type: "telemetry",
		robot_id: String(body.robot_id || "D1").slice(0, 16),
		robot_type: "aerial",
		source,
		pose: { x: num(p.x, "pose.x"), y: num(p.y, "pose.y"), z: num(p.z ?? 0, "pose.z"), theta: p.theta === undefined ? 0 : num(p.theta, "pose.theta") },
		height_below: num(body.height_below, "height_below"),
		confidence: body.confidence === undefined ? spec.def : num(body.confidence, "confidence")
	};
	if (out.height_below < 0 || out.height_below > MAX_HEIGHT) throw bad("height_below must be between 0 and " + MAX_HEIGHT + " m");
	out.confidence = Math.min(spec.cap, Math.max(0, out.confidence));
	return out;
}

class DroneLayer {
	constructor({ cellMm = 50, width = 80, height = 50 } = {}) {
		this.cell = cellMm / 1000;
		this.cellMm = cellMm;
		this.W = width;
		this.H = height;
		this.reset();
	}

	reset() {
		const n = this.W * this.H;
		this.h = new Float32Array(n);
		this.conf = new Float32Array(n);
		this.n = new Uint16Array(n);
		this.measured = 0;
		this.last = null;
		this.dirty = false;
	}

	idx(xm, ym) {
		const cx = Math.floor(xm / this.cell),
			cy = this.H - 1 - Math.floor(ym / this.cell);
		return cx < 0 || cy < 0 || cx >= this.W || cy >= this.H ? -1 : cy * this.W + cx;
	}

	/** Add one reading to the height layer. Returns how many cells it touched. */
	ingest(msg) {
		const m = normalize(msg);
		const { x, y } = m.pose;
		const cx = Math.floor(x / this.cell),
			cy = this.H - 1 - Math.floor(y / this.cell);
		const rad = m.source === "sdk" ? 2 : 1; // cells around the point straight below the drone
		let touched = 0;
		for (let dy = -rad; dy <= rad; dy++)
			for (let dx = -rad; dx <= rad; dx++) {
				const ax = cx + dx,
					ay = cy + dy;
				if (ax < 0 || ay < 0 || ax >= this.W || ay >= this.H || dx * dx + dy * dy > rad * rad + 1) continue;
				const i = ay * this.W + ax;
				if (this.n[i] === 0) {
					this.h[i] = m.height_below;
					this.conf[i] = m.confidence;
					this.measured++;
				} else {
					const c0 = this.conf[i],
						c1 = m.confidence;
					this.h[i] = (this.h[i] * c0 + m.height_below * c1) / (c0 + c1 || 1);
					this.conf[i] = Math.max(c0, c1);
				}
				this.n[i] = Math.min(65535, this.n[i] + 1);
				touched++;
			}
		this.last = { robot_id: m.robot_id, source: m.source, pose: m.pose, confidence: m.confidence };
		this.dirty = true;
		return touched;
	}

	/** Rows top to bottom like the occupancy grid; null where the drone has not measured. */
	heights() {
		const rows = [];
		for (let r = 0; r < this.H; r++) {
			const row = [];
			for (let c = 0; c < this.W; c++) {
				const i = r * this.W + c;
				row.push(this.n[i] ? Math.round(this.h[i] * 100) / 100 : null);
			}
			rows.push(row);
		}
		return rows;
	}

	state() {
		return { measured_cells: this.measured, measured_pct: Math.round((this.measured / (this.W * this.H)) * 1000) / 10, last: this.last };
	}
}

module.exports = { DroneLayer, normalize, SOURCES };
