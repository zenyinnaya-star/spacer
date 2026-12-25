"use strict";
/**
 * Occupancy grid built on the server from car readings.
 * known: 0 unknown, 1 free, 2 wall.  owner: which car (1, 2, ...) first discovered the cell.
 * World frame: metres, +X right, +Y up, origin at the bottom-left of the grid.
 * Grid rows run top to bottom, so row 0 is the largest Y.
 */
class Mapper {
	constructor({ cellMm = 50, width = 80, height = 50 } = {}) {
		this.cellMm = cellMm;
		this.cell = cellMm / 1000;
		this.W = width;
		this.H = height;
		this.reset();
	}

	reset() {
		const n = this.W * this.H;
		this.known = new Uint8Array(n);
		this.owner = new Uint8Array(n);
		this.score = new Int8Array(n);
		this.free = 0;
		this.wall = 0;
		this.dirty = new Map();
	}

	idx(xm, ym) {
		const cx = Math.floor(xm / this.cell),
			cy = this.H - 1 - Math.floor(ym / this.cell);
		return cx < 0 || cy < 0 || cx >= this.W || cy >= this.H ? -1 : cy * this.W + cx;
	}

	/**
	 * Evidence per cell, so one noisy echo cannot draw a wall that later readings contradict.
	 * A hit adds 2, a ray passing through subtracts 1. Score >= 2 means wall.
	 */
	observe(i, hit, own, w = 1) {
		if (i < 0) return;
		// w is how much the source is trusted (1 = a normal car echo, up to 4). A stronger source moves the score further.
		const sc = hit ? Math.min(8, this.score[i] + 2 * w) : Math.max(-4, this.score[i] - w);
		this.score[i] = sc;
		const prev = this.known[i],
			next = sc >= 2 ? 2 : 1;
		if (prev === next) return;
		if (prev === 0) this.owner[i] = own;
		else prev === 2 ? this.wall-- : this.free--;
		next === 2 ? this.wall++ : this.free++;
		this.known[i] = next;
		this.dirty.set(i, [i, next, this.owner[i]]);
	}

	cast(x, y, ang, distM, hit, own, markWall) {
		const step = this.cell * 0.25,
			dx = Math.cos(ang),
			dy = Math.sin(ang);
		const stop = hit ? Math.max(0, distM - this.cell * 0.5) : distM;
		let last = -2;
		for (let s = 0; s <= stop; s += step) {
			const i = this.idx(x + dx * s, y + dy * s);
			if (i !== last) {
				this.observe(i, false, own);
				last = i;
			}
		} // once per cell per ray
		if (hit && markWall) this.observe(this.idx(x + dx * distM, y + dy * distM), true, own);
	}

	/**
	 * reading = { x, y, theta (rad), rel_deg: [], dist_mm: [], max_mm, beam_deg }
	 * Each ultrasonic reading is a cone: the centre ray can mark a wall, the edge rays only clear free space.
	 */
	apply(reading, own) {
		const { x, y, theta, rel_deg, dist_mm, max_mm = 4000, beam_deg = 20 } = reading;
		this.observe(this.idx(x, y), false, own);
		for (let i = 0; i < dist_mm.length; i++) {
			const d = dist_mm[i];
			if (!Number.isFinite(d) || d <= 0) continue; // invalid echo
			const ang = theta + (rel_deg[i] * Math.PI) / 180,
				dm = Math.min(d, max_mm) / 1000,
				hit = d < max_mm * 0.98;
			this.cast(x, y, ang, dm, hit, own, true);
			if (beam_deg > 0) for (const s of [-1, 1]) this.cast(x, y, ang + (s * beam_deg * Math.PI) / 360, dm, hit, own, false);
		}
	}

	takeDirty() {
		const out = Array.from(this.dirty.values());
		this.dirty.clear();
		return out;
	}

	frontierCount() {
		let n = 0;
		const { W, H, known: K } = this;
		for (let i = 0; i < W * H; i++) {
			if (K[i] !== 1) continue;
			const x = i % W,
				y = (i / W) | 0;
			if ((x > 0 && K[i - 1] === 0) || (x < W - 1 && K[i + 1] === 0) || (y > 0 && K[i - W] === 0) || (y < H - 1 && K[i + W] === 0)) n++;
		}
		return n;
	}

	// one digit per cell, row-major. Owners are 1..9.
	encode() {
		return { known: Array.from(this.known).join(""), owner: Array.from(this.owner).join("") };
	}
	rows(arr) {
		return Array.from({ length: this.H }, (_, y) => Array.from(arr.slice(y * this.W, (y + 1) * this.W)));
	}
}

module.exports = { Mapper };
