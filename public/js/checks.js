/* Planning checks for the Designer: healthcare, electrical, and plumbing/mechanical.
 *
 * These are PLANNING AIDS. Each pack names the kind of standard it is loosely inspired by, but none of them is a code-compliance check:
 * the numbers are starting values the person sets, not the numbers of any code. A professional and the authority for the site decide what applies.
 * Pure geometry on a list of items, so it runs in the browser (window.Checks) and in Node (require).
 *
 * item: { id, name, category, x, z, y0, y1, hx, hz, c, s }   (the Designer's footprint: local u = (c,-s), v = (s,c))
 * ctx:  { items, walls: [{x,z,hx,hz,c,s}], floorArea (m2, optional), settings: { key: number } }
 * run(pack, ctx) -> [{ level: "ok"|"warn"|"info", text, ids: [item ids] }] */
(function (root) {
	"use strict";
	function corners(f) { var o = []; [[-1, -1], [1, -1], [1, 1], [-1, 1]].forEach(function (q) { var u = q[0] * f.hx, v = q[1] * f.hz; o.push([f.x + u * f.c + v * f.s, f.z - u * f.s + v * f.c]); }); return o; }
	function hit(a, b) {
		var A = corners(a), B = corners(b), axes = [[a.c, -a.s], [a.s, a.c], [b.c, -b.s], [b.s, b.c]];
		for (var i = 0; i < 4; i++) {
			var u = axes[i][0], v = axes[i][1], a0 = 1e9, a1 = -1e9, b0 = 1e9, b1 = -1e9;
			A.forEach(function (p) { var d = p[0] * u + p[1] * v; if (d < a0) a0 = d; if (d > a1) a1 = d; });
			B.forEach(function (p) { var d = p[0] * u + p[1] * v; if (d < b0) b0 = d; if (d > b1) b1 = d; });
			if (a1 <= b0 + 0.02 || b1 <= a0 + 0.02) return false;
		}
		return true;
	}
	function dist(a, b) { return Math.hypot(a.x - b.x, a.z - b.z); }
	function nearest(it, list) { var best = null; list.forEach(function (o) { if (o !== it) { var d = dist(it, o); if (best === null || d < best.d) best = { d: d, o: o }; } }); return best; }
	var by = function (items, re) { return items.filter(function (i) { return re.test(i.name); }); };
	var m = function (v) { return (Math.round(v * 100) / 100) + " m"; };
	var floorLevel = function (i) { return i.y1 > 0.1 && i.y0 < 1.7; };

	var PACKS = {
		healthcare: {
			title: "Healthcare",
			standard: "Loosely inspired by health-care facility planning guidance such as CSA Z8000 in Canada. Not a compliance check: the numbers are yours; the authority for the site decides.",
			settings: [{ key: "side", label: "Clear space beside a bed, m", def: 1.0 }, { key: "foot", label: "Clear space at foot of a bed, m", def: 1.2 }, { key: "sink", label: "Hand-wash sink within, m", def: 6 }],
			run: function (ctx, s) {
				var out = [], beds = by(ctx.items, /^hospital_bed$/), sinks = by(ctx.items, /sink/), solid = ctx.items.filter(function (i) { return floorLevel(i) && !/iv_stand/.test(i.name); });
				if (!beds.length) return [{ level: "info", text: "No hospital beds in this design yet, so there is nothing to check.", ids: [] }];
				beds.forEach(function (b, n) {
					var label = "Bed " + (n + 1);
					[["left", -1, "side"], ["right", 1, "side"], ["foot", 0, "foot"]].forEach(function (z) {
						var w = z[2] === "side" ? s.side : s.foot, zone;
						if (z[2] === "side") zone = { x: b.x + z[1] * (b.hx + w / 2) * b.c, z: b.z - z[1] * (b.hx + w / 2) * b.s, hx: w / 2, hz: b.hz, c: b.c, s: b.s };
						else zone = { x: b.x + (b.hz + w / 2) * b.s, z: b.z + (b.hz + w / 2) * b.c, hx: b.hx, hz: w / 2, c: b.c, s: b.s };
						var blockers = solid.filter(function (o) { return o !== b && hit(zone, o); }).map(function (o) { return o.name.replace(/_/g, " "); });
						var wall = ctx.walls.some(function (w2) { return hit(zone, w2); });
						if (wall) blockers.push("a wall");
						if (z[2] === "foot") { /* the head end is against a wall in most layouts, only the foot end is checked */ }
						out.push(blockers.length ? { level: "warn", text: label + ": the " + (z[2] === "foot" ? "foot end" : z[0] + " side") + " needs " + m(w) + " clear, but " + blockers.filter(function (v, i, a) { return a.indexOf(v) === i; }).join(" and ") + " is in the way.", ids: [b.id] } : { level: "ok", text: label + ": " + (z[2] === "foot" ? "foot end" : z[0] + " side") + " has " + m(w) + " clear.", ids: [b.id] });
					});
					if (!sinks.length) out.push({ level: "warn", text: label + ": there is no hand-wash sink in the design.", ids: [b.id] });
					else { var n2 = nearest(b, sinks), d = n2 ? n2.d : 1e9; out.push(d <= s.sink ? { level: "ok", text: label + ": a sink is " + m(d) + " away (limit " + m(s.sink) + ").", ids: [b.id] } : { level: "warn", text: label + ": the nearest sink is " + m(d) + " away; you asked for " + m(s.sink) + " or less.", ids: [b.id] }); }
				});
				out.push({ level: "info", text: "Use the route check with a bed or stretcher width to test the doors and corridors.", ids: [] });
				return out;
			}
		},
		electrical: {
			title: "Electrical",
			standard: "Loosely inspired by wiring-layout practice such as the Canadian Electrical Code. Not a compliance check and not an electrician's design: it only checks where things sit.",
			settings: [{ key: "reach", label: "Outlet within (of a bed, desk, fridge...), m", def: 2.5 }, { key: "smoke", label: "One smoke detector per m2 of floor", def: 60 }],
			run: function (ctx, s) {
				var out = [], panels = by(ctx.items, /distribution_panel/), outlets = by(ctx.items, /^outlet_/), users = by(ctx.items, /^(hospital_bed|exam_table|desk|office_desk|workstation|fridge|fridge_tall_double|microwave|washing_machine|dishwasher|stove|network_rack_wall|ups_cabinet)/), smoke = by(ctx.items, /smoke_detector/);
				out.push(panels.length ? { level: "ok", text: panels.length + " distribution panel" + (panels.length > 1 ? "s" : "") + " placed.", ids: panels.map(function (p) { return p.id; }) } : { level: "warn", text: "There is no distribution panel, so nothing is wired back to a source.", ids: [] });
				if (!users.length) out.push({ level: "info", text: "No beds, desks or appliances that need power were found.", ids: [] });
				users.forEach(function (u) {
					if (!outlets.length) { out.push({ level: "warn", text: u.name.replace(/_/g, " ") + " has no outlet: there are no outlets in the design.", ids: [u.id] }); return; }
					var n = nearest(u, outlets), d = n.d;
					out.push(d <= s.reach ? { level: "ok", text: u.name.replace(/_/g, " ") + ": outlet " + m(d) + " away.", ids: [u.id] } : { level: "warn", text: u.name.replace(/_/g, " ") + ": nearest outlet is " + m(d) + " away; you asked for " + m(s.reach) + " or less.", ids: [u.id] });
				});
				if (ctx.floorArea) { var need = Math.max(1, Math.ceil(ctx.floorArea / s.smoke)); out.push(smoke.length >= need ? { level: "ok", text: smoke.length + " smoke detector" + (smoke.length > 1 ? "s" : "") + " for about " + Math.round(ctx.floorArea) + " m2 (you asked for one per " + s.smoke + " m2).", ids: smoke.map(function (p) { return p.id; }) } : { level: "warn", text: "About " + Math.round(ctx.floorArea) + " m2 of floor and one detector per " + s.smoke + " m2 means " + need + ", but there " + (smoke.length === 1 ? "is 1" : "are " + smoke.length) + ".", ids: smoke.map(function (p) { return p.id; }) }); }
				out.push({ level: "info", text: "Watts and breaker sizes are not worked out here. Wiring sizes are for an electrician.", ids: [] });
				return out;
			}
		},
		plumbing: {
			title: "Plumbing and mechanical",
			standard: "Loosely inspired by plumbing and ventilation layout practice (for example the National Plumbing Code of Canada). Not a compliance check and not a plumber's or engineer's design.",
			settings: [{ key: "close", label: "Wet fixtures within each other, m", def: 6 }, { key: "wc", label: "Clear space in front of a toilet, m", def: 0.6 }, { key: "hood", label: "Range hood within (of the stove), m", def: 0.4 }],
			run: function (ctx, s) {
				var out = [], wet = by(ctx.items, /^(toilet|bath_sink|bathtub|shower_cabin|kitchen_sink|washing_machine|dishwasher)$|sink/), toilets = by(ctx.items, /^toilet$/), stoves = by(ctx.items, /^stove$/), hoods = by(ctx.items, /range_hood/), solid = ctx.items.filter(function (i) { return floorLevel(i); });
				if (!wet.length && !stoves.length) return [{ level: "info", text: "No plumbing fixtures or stoves in this design yet.", ids: [] }];
				wet.forEach(function (f) { if (wet.length > 1) { var n = nearest(f, wet); out.push(n.d <= s.close ? { level: "ok", text: f.name.replace(/_/g, " ") + ": the next fixture is " + m(n.d) + " away.", ids: [f.id] } : { level: "warn", text: f.name.replace(/_/g, " ") + " is " + m(n.d) + " from the next fixture; you asked for " + m(s.close) + " or less, so it needs a long pipe run.", ids: [f.id] }); } });
				toilets.forEach(function (t, i) {
					var zone = { x: t.x + (t.hz + s.wc / 2) * t.s, z: t.z + (t.hz + s.wc / 2) * t.c, hx: t.hx, hz: s.wc / 2, c: t.c, s: t.s };
					var b = solid.filter(function (o) { return o !== t && hit(zone, o); }).map(function (o) { return o.name.replace(/_/g, " "); }), wall = ctx.walls.some(function (w) { return hit(zone, w); }); if (wall) b.push("a wall");
					out.push(b.length ? { level: "warn", text: "Toilet " + (i + 1) + ": the space in front needs " + m(s.wc) + ", but " + b.join(" and ") + " is in the way. (The tank end is assumed to be the back.)", ids: [t.id] } : { level: "ok", text: "Toilet " + (i + 1) + ": " + m(s.wc) + " clear in front.", ids: [t.id] });
				});
				stoves.forEach(function (st, i) {
					if (!hoods.length) out.push({ level: "warn", text: "Stove " + (i + 1) + " has no range hood.", ids: [st.id] });
					else { var n = nearest(st, hoods); out.push(n.d <= s.hood ? { level: "ok", text: "Stove " + (i + 1) + ": hood " + m(n.d) + " away.", ids: [st.id] } : { level: "warn", text: "Stove " + (i + 1) + ": the nearest hood is " + m(n.d) + " away; you asked for " + m(s.hood) + " or less.", ids: [st.id] }); }
				});
				if (wet.length > 1) { // rough pipe length: nearest-neighbour joining of all fixtures, straight along the walls (x then z)
					var inT = [wet[0]], rest = wet.slice(1), len = 0;
					while (rest.length) { var bd = 1e9, bi = 0; rest.forEach(function (r, i) { inT.forEach(function (t) { var d = Math.abs(r.x - t.x) + Math.abs(r.z - t.z); if (d < bd) { bd = d; bi = i; } }); }); len += bd; inT.push(rest.splice(bi, 1)[0]); }
					out.push({ level: "info", text: "Rough pipe length to join " + wet.length + " fixtures: about " + Math.round(len * 10) / 10 + " m. An estimate, not a take-off.", ids: [] });
				}
				out.push({ level: "info", text: "Pipe sizes, vents, drain slope and duct sizing are not worked out here. They are for a plumber or mechanical engineer.", ids: [] });
				return out;
			}
		}
	};
	function defaults(pack) { var o = {}; PACKS[pack].settings.forEach(function (x) { o[x.key] = x.def; }); return o; }
	function run(pack, ctx) {
		if (!PACKS[pack]) return [{ level: "warn", text: "Unknown check pack.", ids: [] }];
		var s = defaults(pack), given = (ctx && ctx.settings) || {}; Object.keys(s).forEach(function (k) { if (Number.isFinite(given[k]) && given[k] >= 0) s[k] = given[k]; });
		return PACKS[pack].run({ items: (ctx && ctx.items) || [], walls: (ctx && ctx.walls) || [], floorArea: ctx && ctx.floorArea }, s);
	}
	var api = { PACKS: PACKS, run: run, defaults: defaults, hit: hit };
	if (typeof module !== "undefined" && module.exports) module.exports = api; else root.Checks = api;
})(typeof window !== "undefined" ? window : this);
