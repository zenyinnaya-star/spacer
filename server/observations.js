"use strict";
/* One standard message for any mapping source (version 1). Adapters turn their own data into this;
 * the map never learns where it came from. Evidence is weighted by trust, so a weak source cannot erase a strong one.
 *
 *   { v:1, source_id, source_type, kind:"wall_segments", segments:[{x1,y1,x2,y2}], sigma_mm, trust }
 *   { v:1, source_id, source_type, kind:"ranges", pose:{x,y,theta}, angles_deg:[], distances_mm:[], sigma_mm, trust }
 *
 * Units: metres for positions, radians for theta, millimetres for distances and sigma.
 * trust is 0..1 and is capped by the source type, so a source cannot give itself more trust than its type allows. */

const MAX_TRUST = { car: 0.25, drone: 0.25, "phone-lidar": 0.5, "laser-measurer": 1, vacuum: 0.4, "fixed-sensor": 0.5, other: 0.25 };
const ID_RE = /^[A-Za-z0-9_-]{1,32}$/;
const MAX_SEGMENTS = 2000, MAX_RANGES = 720;

function weightOf(type, trust) { // 0.25 -> 1 (same as a car echo) ... 1 -> 4
	const t = Math.min(Number.isFinite(trust) ? trust : 0.25, MAX_TRUST[type]);
	return Math.max(0, Math.min(4, Math.round(t * 4)));
}

function validate(b) {
	const bad = m => ({ error: m });
	if (!b || typeof b !== "object") return bad("Send a JSON object.");
	if (b.v !== 1) return bad("v must be 1.");
	if (typeof b.source_id !== "string" || !ID_RE.test(b.source_id)) return bad("source_id must be 1-32 letters, digits, _ or -.");
	if (!(b.source_type in MAX_TRUST)) return bad("source_type must be one of: " + Object.keys(MAX_TRUST).join(", ") + ".");
	const sigma = b.sigma_mm === undefined ? null : b.sigma_mm;
	if (sigma !== null && !(Number.isFinite(sigma) && sigma >= 0 && sigma <= 10000)) return bad("sigma_mm must be a number from 0 to 10000.");
	if (b.trust !== undefined && !(Number.isFinite(b.trust) && b.trust >= 0 && b.trust <= 1)) return bad("trust must be a number from 0 to 1.");
	const w = weightOf(b.source_type, b.trust === undefined ? MAX_TRUST[b.source_type] : b.trust);
	const base = { source_id: b.source_id, source_type: b.source_type, w, sigma_mm: sigma };
	if (b.kind === "wall_segments") {
		if (!Array.isArray(b.segments) || !b.segments.length || b.segments.length > MAX_SEGMENTS) return bad("segments must be a list of 1 to " + MAX_SEGMENTS + ".");
		for (const s of b.segments) if (!s || ![s.x1, s.y1, s.x2, s.y2].every(Number.isFinite)) return bad("every segment needs numbers x1, y1, x2, y2 (metres).");
		return { ok: { ...base, kind: "wall_segments", segments: b.segments.map(s => ({ x1: s.x1, y1: s.y1, x2: s.x2, y2: s.y2 })) } };
	}
	if (b.kind === "ranges") {
		const p = b.pose || {};
		if (![p.x, p.y, p.theta].every(Number.isFinite)) return bad("pose.x, pose.y and pose.theta (radians) must be numbers.");
		const a = b.angles_deg, d = b.distances_mm;
		if (!Array.isArray(a) || !Array.isArray(d) || a.length !== d.length || a.length < 1 || a.length > MAX_RANGES) return bad("angles_deg and distances_mm must be lists of the same length (1 to " + MAX_RANGES + ").");
		if (![...a, ...d].every(v => v === null || Number.isFinite(v))) return bad("angles_deg and distances_mm may hold only numbers or null.");
		return { ok: { ...base, kind: "ranges", pose: { x: p.x, y: p.y, theta: p.theta }, angles_deg: a, distances_mm: d.map(v => (v === null ? 0 : v)) } };
	}
	return bad('kind must be "wall_segments" or "ranges".');
}

/* Apply a validated observation to a Mapper. Returns what happened, including conflicts: wall cells that
 * land where the map already holds confident free space (score <= -2). Conflicts are reported, never silent. */
function apply(mapper, o, ownerId = 9) {
	const out = { source_id: o.source_id, weight: o.w, cells: 0, conflicts: [] };
	if (o.w === 0) return { ...out, ignored: "trust is 0" };
	if (o.kind === "wall_segments") {
		const seen = new Set(), step = mapper.cell * 0.25;
		for (const s of o.segments) {
			const len = Math.hypot(s.x2 - s.x1, s.y2 - s.y1), n = Math.max(1, Math.ceil(len / step));
			for (let k = 0; k <= n; k++) {
				const x = s.x1 + ((s.x2 - s.x1) * k) / n, y = s.y1 + ((s.y2 - s.y1) * k) / n, i = mapper.idx(x, y);
				if (i < 0 || seen.has(i)) continue;
				seen.add(i);
				if (mapper.score[i] <= -2) out.conflicts.push({ x: +x.toFixed(3), y: +y.toFixed(3) });
				mapper.observe(i, true, ownerId, o.w);
				out.cells++;
			}
		}
	} else {
		const { x, y, theta } = o.pose, own = ownerId;
		mapper.observe(mapper.idx(x, y), false, own, o.w);
		for (let i = 0; i < o.distances_mm.length; i++) {
			const d = o.distances_mm[i]; if (!(d > 0)) continue;
			const ang = theta + (o.angles_deg[i] * Math.PI) / 180, dm = d / 1000, step = mapper.cell * 0.25;
			let last = -2;
			for (let s2 = 0; s2 <= Math.max(0, dm - mapper.cell * 0.5); s2 += step) {
				const c = mapper.idx(x + Math.cos(ang) * s2, y + Math.sin(ang) * s2);
				if (c !== last) { mapper.observe(c, false, own, o.w); last = c; }
			}
			const h = mapper.idx(x + Math.cos(ang) * dm, y + Math.sin(ang) * dm);
			if (h >= 0 && mapper.score[h] <= -2) out.conflicts.push({ x: +(x + Math.cos(ang) * dm).toFixed(3), y: +(y + Math.sin(ang) * dm).toFixed(3) });
			mapper.observe(h, true, own, o.w); out.cells++;
		}
	}
	if (out.conflicts.length > 50) out.conflicts = out.conflicts.slice(0, 50);
	return out;
}
module.exports = { MAX_TRUST, weightOf, validate, apply };
