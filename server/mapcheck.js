"use strict";
/**
 * Map checks, in the spirit of Hearth's validation step: before a robot drives a map, ask whether the map is safe to drive.
 *   - pockets: free space cut off from the main area (a car placed there could never leave)
 *   - tight:   free cells in the main area that a car with `clear` cells of margin cannot use (same margin A* uses)
 *   - openings: frontier cells, i.e. places where free space still touches unknown
 * Takes a Mapper (known: 0 unknown, 1 free, 2 wall). Returns metres in the world frame (+X right, +Y up).
 */
const DIRS = [[1, 0], [-1, 0], [0, 1], [0, -1]];

function worldOf(m, i) {
	return { x: ((i % m.W) + 0.5) * m.cell, y: (m.H - 1 - ((i / m.W) | 0) + 0.5) * m.cell };
}

/** Connected free regions, largest first. Each is { cells:[index], size }. */
function freeRegions(m) {
	const { W, H, known: K } = m, seen = new Uint8Array(W * H), out = [];
	for (let s = 0; s < W * H; s++) {
		if (K[s] !== 1 || seen[s]) continue;
		const cells = [s];
		seen[s] = 1;
		for (let h = 0; h < cells.length; h++) {
			const c = cells[h], x = c % W, y = (c / W) | 0;
			for (const [dx, dy] of DIRS) {
				const nx = x + dx, ny = y + dy;
				if (nx < 0 || ny < 0 || nx >= W || ny >= H) continue;
				const n = ny * W + nx;
				if (K[n] === 1 && !seen[n]) { seen[n] = 1; cells.push(n); }
			}
		}
		out.push({ cells, size: cells.length });
	}
	return out.sort((a, b) => b.size - a.size);
}

function nearWall(m, i, clear) {
	const { W, H, known: K } = m, x = i % W, y = (i / W) | 0;
	for (let dy = -clear; dy <= clear; dy++)
		for (let dx = -clear; dx <= clear; dx++) {
			const nx = x + dx, ny = y + dy;
			if (nx >= 0 && ny >= 0 && nx < W && ny < H && K[ny * W + nx] === 2) return true;
		}
	return false;
}

function checkMap(m, { clear = 1, minPocketCells = 4 } = {}) {
	const regions = freeRegions(m), total = regions.reduce((s, r) => s + r.size, 0), a = m.cell * m.cell;
	const warnings = [];
	if (!total) return { ok: false, free_cells: 0, regions: 0, reachable_pct: 0, pockets: [], tight: { cells: 0, at: [] }, openings: 0, warnings: ["The map has no free space yet."] };
	const main = regions[0];
	const pockets = regions.slice(1).filter(r => r.size >= minPocketCells).map(r => ({ cells: r.size, area_m2: +(r.size * a).toFixed(3), at: worldOf(m, r.cells[0]) }));
	const tightCells = main.cells.filter(i => nearWall(m, i, clear));
	const step = Math.max(1, Math.floor(tightCells.length / 5));
	const tight = { cells: tightCells.length, at: tightCells.filter((_, k) => k % step === 0).slice(0, 5).map(i => worldOf(m, i)) };
	const openings = m.frontierCount();
	const reachable_pct = +((100 * main.size) / total).toFixed(1);
	if (pockets.length) warnings.push(pockets.length + " area(s) cannot be reached from the main space.");
	if (tight.cells && tight.cells / main.size > 0.5) warnings.push("More than half of the free space is too close to a wall for a car; routes may fail.");
	if (openings) warnings.push(openings + " cells still touch unknown space, so the map is not closed.");
	return { ok: warnings.length === 0, free_cells: total, regions: regions.length, reachable_pct, pockets, tight, openings, warnings };
}

module.exports = { checkMap, freeRegions };
