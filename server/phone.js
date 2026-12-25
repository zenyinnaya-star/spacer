"use strict";
/** Phone walk track: a handheld phone sends its estimated position (dead reckoning from steps and compass).
 *  It has no wall sensing. This keeps the walked path and basic stats for the dashboard. */
const MAX_PATH = 4000;
const bad = m => Object.assign(new Error(m), { status: 400 });

function normalize(b) {
	if (!b || typeof b !== "object") throw bad("send a JSON object");
	const p = b.pose;
	if (!p || !Number.isFinite(p.x) || !Number.isFinite(p.y)) throw bad("pose.x and pose.y must be numbers in metres");
	if (Math.abs(p.x) > 500 || Math.abs(p.y) > 500) throw bad("pose is out of range (500 m)");
	const theta = Number.isFinite(p.theta) ? p.theta : 0;
	const steps = Number.isInteger(b.steps) && b.steps >= 0 && b.steps < 1e6 ? b.steps : null;
	const id = typeof b.robot_id === "string" && /^[A-Za-z0-9_-]{1,16}$/.test(b.robot_id) ? b.robot_id : "P1";
	const conf = Number.isFinite(b.confidence) ? Math.max(0, Math.min(1, b.confidence)) : 0.5;
	const mode = b.mode === "simulated" ? "simulated" : "sensors";
	return { robot_id: id, x: p.x, y: p.y, theta, steps, confidence: conf, mode };
}

const MARK_TYPES = ["wall", "obstacle", "door"];
const MAX_MARKS = 500;
function normalizeMark(b) {
	if (!b || typeof b !== "object") throw bad("send a JSON object");
	if (!MARK_TYPES.includes(b.type)) throw bad("type must be wall, obstacle or door");
	const p = b.pose;
	if (!p || !Number.isFinite(p.x) || !Number.isFinite(p.y) || !Number.isFinite(p.theta)) throw bad("pose.x, pose.y and pose.theta must be numbers");
	if (Math.abs(p.x) > 500 || Math.abs(p.y) > 500) throw bad("pose is out of range (500 m)");
	const d = b.distance === undefined ? 0.5 : b.distance;
	if (!Number.isFinite(d) || d < 0.1 || d > 5) throw bad("distance must be between 0.1 and 5 m");
	return { type: b.type, x: p.x, y: p.y, theta: p.theta, distance: d, at: [+(p.x + d * Math.cos(p.theta)).toFixed(3), +(p.y + d * Math.sin(p.theta)).toFixed(3)] };
}

class PhoneTrack {
	constructor() {
		this.reset();
	}
	reset() {
		this.path = [];
		this.marks = [];
		this.last = null;
		this.steps = 0;
		this.dist = 0;
		this.seen = 0;
		this.dirty = true;
	}
	ingest(body) {
		const m = normalize(body);
		const prev = this.path[this.path.length - 1];
		if (prev) this.dist += Math.hypot(m.x - prev[0], m.y - prev[1]);
		this.path.push([+m.x.toFixed(3), +m.y.toFixed(3)]);
		if (this.path.length > MAX_PATH) this.path.shift();
		if (m.steps !== null) this.steps = m.steps;
		this.last = m;
		this.seen = Date.now();
		this.dirty = true;
		return { ack: true, points: this.path.length, distance_m: +this.dist.toFixed(2) };
	}
	addMark(body) {
		const m = normalizeMark(body);
		this.marks.push(m);
		if (this.marks.length > MAX_MARKS) this.marks.shift();
		this.dirty = true;
		return { ack: true, marks: this.marks.length, at: m.at };
	}
	undoMark() {
		const m = this.marks.pop();
		this.dirty = true;
		return { ack: true, removed: m ? m.type : null, marks: this.marks.length };
	}
	state() {
		const n = this.path.length,
			stride = Math.max(1, Math.ceil(n / 300));
		const path = this.path.filter((_, i) => i % stride === 0 || i === n - 1);
		return {
			connected: !!this.last && Date.now() - this.seen < 5000,
			robot_id: this.last ? this.last.robot_id : null,
			mode: this.last ? this.last.mode : null,
			x: this.last ? this.last.x : 0,
			y: this.last ? this.last.y : 0,
			theta: this.last ? this.last.theta : 0,
			steps: this.steps,
			distance_m: +this.dist.toFixed(2),
			points: n,
			marks: this.marks,
			path
		};
	}
}
module.exports = { PhoneTrack, normalize, normalizeMark };
