/* Dashboard client. It only draws: all mapping, storage and exports happen on the server. */
document.addEventListener("DOMContentLoaded", function () {
	const $ = id => document.getElementById(id);
	const canvas = $("map"),
		ctx = canvas.getContext("2d"),
		iso = $("iso"),
		ictx = iso.getContext("2d");
	let W = 80,
		H = 50,
		CELL = 50,
		known = new Uint8Array(W * H),
		owner = new Uint8Array(W * H);
	let robots = [],
		trails = {},
		liveRobots = [],
		liveTrails = {},
		stops = [],
		routePath = null,
		rp = { on: false, data: null, t: 0, playing: false, last: 0 },
		events = [],
		stats = null,
		mission = { id: 0, state: "running" };
	let cs = 10,
		C = {},
		sel = 0,
		yaw = 0.62,
		drag = null,
		ws = null,
		online = false,
		retry = 800,
		lastHud = 0,
		visible = true,
		frame2 = 0;
	let apiKey = sessionStorage.getItem("spacer-key") || "";
	async function setupKey() {
		try {
			const cfg = await fetch("/api/config").then(r => r.json());
			if (!cfg.key_required) return;
		} catch {
			return;
		}
		if (!apiKey) {
			const k = prompt("Server API key (matches API_KEY env var on the server):");
			if (k) {
				apiKey = k;
				sessionStorage.setItem("spacer-key", k);
			}
		}
	}
	const m2px = xm => (xm * 1000) / CELL; // metres -> cells

	const mmss = t => {
		t = Math.floor(t);
		return String(Math.floor(t / 60)).padStart(2, "0") + ":" + String(t % 60).padStart(2, "0");
	};
	const degOf = th => {
		let d = ((th * 180) / Math.PI) % 360;
		if (d < 0) d += 360;
		return d;
	};
	const readColors = () => {
		const st = getComputedStyle(document.documentElement),
			g = n => st.getPropertyValue(n).trim();
		C = { map: g("--map"), ink: g("--wall"), muted: g("--muted"), r1: g("--r1"), r2: g("--r2") };
	};
	const art = { r1: new Image(), r2: new Image() };
	art.r1.src = "assets/art/car-r1.svg";
	art.r2.src = "assets/art/car-r2.svg";
	const carColor = r => (r.n % 2 === 1 ? C.r1 : C.r2);
	const px = xm => m2px(xm) * cs,
		py = ym => (H - m2px(ym)) * cs;

	/* ---------- server connection ---------- */
	function setServer(state, text) {
		const s = $("srv");
		s.dataset.state = state;
		$("srvt").textContent = text;
	}
	function connect() {
		const proto = location.protocol === "https:" ? "wss://" : "ws://";
		try {
			ws = new WebSocket(proto + location.host + "/ws");
		} catch (e) {
			return later();
		}
		ws.onopen = () => {
			online = true;
			retry = 800;
			setServer("on", "Server connected");
		};
		ws.onmessage = e => {
			try {
				onMessage(JSON.parse(e.data));
			} catch (err) {
				console.error(err);
			}
		};
		ws.onclose = () => {
			online = false;
			setServer("off", "Server offline, retrying");
			later();
		};
		ws.onerror = () => {
			try {
				ws.close();
			} catch (e) {}
		};
	}
	function later() {
		setTimeout(connect, retry);
		retry = Math.min(5000, retry * 1.6);
	}

	function onMessage(msg) {
		if (msg.phone && window.__phone) window.__phone(msg.phone);
		if (msg.type === "snapshot") {
			W = msg.grid.width;
			H = msg.grid.height;
			CELL = msg.grid.cell_mm;
			vp = null;
			known = Uint8Array.from(msg.grid.known, Number);
			owner = Uint8Array.from(msg.grid.owner, Number);
			liveRobots = msg.robots;
			liveTrails = {};
			liveRobots.forEach(r => {
				liveTrails[r.id] = r.trail || [];
			});
			stops = [];
			routePath = null;
			stopReplay();
			renderStops();
			if (!rp.on) {
				robots = liveRobots;
				trails = liveTrails;
			}
			events = msg.events;
			stats = msg.stats;
			mission = msg.mission;
			$("gridinfo").textContent = W + " × " + H + " cells · " + CELL + " mm per cell";
			resize();
		} else if (msg.type === "update") {
			msg.cells.forEach(c => {
				known[c[0]] = c[1];
				owner[c[0]] = c[2];
			});
			liveRobots = msg.robots;
			stats = msg.stats;
			mission = msg.mission;
			Object.keys(msg.trail_new || {}).forEach(id => {
				liveTrails[id] = (liveTrails[id] || []).concat(msg.trail_new[id]).slice(-800);
			});
			if (!rp.on) {
				robots = liveRobots;
				trails = liveTrails;
			}
			if (msg.events.length) events = msg.events.slice().reverse().concat(events).slice(0, 30);
		}
		hud();
	}

	/* ---------- drawing ---------- */
	function resize() {
		const w = canvas.clientWidth || 1110,
			dpr = Math.min(window.devicePixelRatio || 1, 2);
		canvas.width = Math.round(w * dpr);
		canvas.height = Math.round((w * dpr * H) / W);
		cs = canvas.width / W;
		canvas.style.aspectRatio = W + "/" + H;
		const wi = iso.clientWidth || 1000;
		iso.width = Math.round(wi * dpr);
		iso.height = Math.round(wi * dpr * 0.42);
		readColors();
		draw();
		drawIso();
	}

	// viewport (in cells): fits what is mapped so far, only ever grows, same aspect as the grid
	let vp = null;
	function fitView() {
		let x0 = W,
			y0 = H,
			x1 = -1,
			y1 = -1;
		for (let i = 0; i < W * H; i++)
			if (known[i]) {
				const x = i % W,
					y = (i / W) | 0;
				if (x < x0) x0 = x;
				if (x > x1) x1 = x;
				if (y < y0) y0 = y;
				if (y > y1) y1 = y;
			}
		robots.forEach(r => {
			const x = m2px(r.x),
				y = H - m2px(r.y);
			x0 = Math.min(x0, x - 2);
			x1 = Math.max(x1, x + 2);
			y0 = Math.min(y0, y - 2);
			y1 = Math.max(y1, y + 2);
		});
		if (x1 < 0) {
			vp = null;
			return;
		}
		x0 = Math.max(0, x0 - 2);
		y0 = Math.max(0, y0 - 2);
		x1 = Math.min(W, x1 + 3);
		y1 = Math.min(H, y1 + 3);
		if (vp) {
			x0 = Math.min(x0, vp.x);
			y0 = Math.min(y0, vp.y);
			x1 = Math.max(x1, vp.x + vp.w);
			y1 = Math.max(y1, vp.y + vp.h);
		}
		let w = Math.max(32, x1 - x0),
			h = Math.max(20, y1 - y0);
		const ar = W / H;
		if (w / h < ar) w = h * ar;
		else h = w / ar;
		w = Math.min(w, W);
		h = Math.min(h, H);
		vp = { x: Math.max(0, Math.min(W - w, (x0 + x1) / 2 - w / 2)), y: Math.max(0, Math.min(H - h, (y0 + y1) / 2 - h / 2)), w, h };
	}

	function draw() {
		const c = ctx,
			s = cs;
		c.fillStyle = C.map;
		c.fillRect(0, 0, canvas.width, canvas.height);
		fitView();
		c.save();
		{
			const v = vp || { x: 0, y: 0, w: W, h: H },
				k0 = W / v.w;
			c.scale(k0, k0);
			c.translate(-v.x * s, -v.y * s);
		}
		c.strokeStyle = "rgba(20,40,80,.05)";
		c.lineWidth = 1;
		c.beginPath();
		for (let x = 0; x <= W; x += 2) {
			c.moveTo(x * s, 0);
			c.lineTo(x * s, H * s);
		}
		for (let y = 0; y <= H; y += 2) {
			c.moveTo(0, y * s);
			c.lineTo(W * s, y * s);
		}
		c.stroke();
		for (let i = 0; i < W * H; i++) {
			const k = known[i];
			if (!k) continue;
			c.fillStyle = k === 1 ? (owner[i] % 2 === 1 ? "rgba(18,163,107,.20)" : "rgba(232,137,12,.22)") : C.ink;
			c.fillRect((i % W) * s, ((i / W) | 0) * s, s + 0.5, s + 0.5);
		}
		if ($("bFront").checked) {
			c.fillStyle = C.muted;
			for (let i = 0; i < W * H; i++) {
				if (known[i] !== 1) continue;
				const x = i % W,
					y = (i / W) | 0;
				if ((x > 0 && !known[i - 1]) || (x < W - 1 && !known[i + 1]) || (y > 0 && !known[i - W]) || (y < H - 1 && !known[i + W])) c.fillRect((x + 0.5) * s - s * 0.14, (y + 0.5) * s - s * 0.14, s * 0.28, s * 0.28);
			}
		}
		robots.forEach(r => {
			const tr = trails[r.id] || [];
			if (!tr.length) return;
			c.strokeStyle = carColor(r);
			c.lineWidth = Math.max(1.5, s * 0.14);
			c.globalAlpha = 0.75;
			c.lineJoin = "round";
			c.beginPath();
			tr.forEach((p, j) => {
				j ? c.lineTo(px(p[0]), py(p[1])) : c.moveTo(px(p[0]), py(p[1]));
			});
			c.lineTo(px(r.x), py(r.y));
			c.stroke();
			c.globalAlpha = 1;
		});
		if (routePath && routePath.length) {
			c.strokeStyle = "#1d78d6";
			c.lineWidth = Math.max(1.5, s * 0.18);
			c.setLineDash([s * 0.5, s * 0.35]);
			c.beginPath();
			routePath.forEach((q, j) => {
				j ? c.lineTo(px(q.x), py(q.y)) : c.moveTo(px(q.x), py(q.y));
			});
			c.stroke();
			c.setLineDash([]);
		}
		stops.forEach((q, j) => {
			const x = px(q.x),
				y = py(q.y);
			c.fillStyle = "#1d78d6";
			c.beginPath();
			c.arc(x, y, s * 0.9, 0, Math.PI * 2);
			c.fill();
			c.fillStyle = "#f4f7fb";
			c.font = "800 " + Math.round(s * 1.1) + "px Manrope,sans-serif";
			c.textAlign = "center";
			c.textBaseline = "middle";
			c.fillText(String(q.n || j + 1), x, y + s * 0.06);
			c.textAlign = "start";
		});
		robots.forEach(r => {
			const col = carColor(r),
				x = px(r.x),
				y = py(r.y),
				u = r.ultrasonic;
			if ($("bBeams").checked && u && r.connected) {
				const half = ((u.beam_deg || 20) * Math.PI) / 360;
				for (let k = 0; k < u.dist_mm.length; k++) {
					const a = -(r.theta + (u.rel_deg[k] * Math.PI) / 180),
						d = (Math.min(u.dist_mm[k], u.max_mm) / CELL) * s;
					c.fillStyle = col;
					c.globalAlpha = 0.13;
					c.beginPath();
					c.moveTo(x, y);
					c.arc(x, y, d, a - half, a + half);
					c.closePath();
					c.fill();
					c.globalAlpha = 0.55;
					c.strokeStyle = col;
					c.lineWidth = Math.max(1, s * 0.08);
					c.beginPath();
					c.arc(x, y, d, a - half, a + half);
					c.stroke();
				}
				c.globalAlpha = 1;
			}
			if (r.target && r.connected) {
				c.strokeStyle = col;
				c.lineWidth = Math.max(1.5, s * 0.12);
				c.setLineDash([s * 0.3, s * 0.25]);
				c.beginPath();
				c.arc(px(r.target.x), py(r.target.y), s * 0.85, 0, Math.PI * 2);
				c.stroke();
				c.setLineDash([]);
			}
		});
		robots.forEach(r => {
			const col = carColor(r),
				x = px(r.x),
				y = py(r.y),
				a = -r.theta,
				im = art[r.n % 2 === 1 ? "r1" : "r2"];
			c.globalAlpha = r.connected ? 1 : 0.45;
			if (im.complete && im.naturalWidth) {
				// the SVG car sprite, nose pointing along the heading
				c.save();
				c.translate(x, y);
				c.rotate(a + Math.PI / 2);
				const h = s * 4.4,
					w = (h * 160) / 240;
				c.drawImage(im, -w / 2, -h / 2, w, h);
				c.restore();
			} else {
				c.fillStyle = col;
				c.strokeStyle = C.map;
				c.lineWidth = Math.max(2, s * 0.16);
				c.beginPath();
				c.arc(x, y, s * 0.95, 0, Math.PI * 2);
				c.fill();
				c.stroke();
				c.fillStyle = C.map;
				c.beginPath();
				c.moveTo(x + Math.cos(a) * s * 0.7, y + Math.sin(a) * s * 0.7);
				c.lineTo(x + Math.cos(a + 2.5) * s * 0.45, y + Math.sin(a + 2.5) * s * 0.45);
				c.lineTo(x + Math.cos(a - 2.5) * s * 0.45, y + Math.sin(a - 2.5) * s * 0.45);
				c.closePath();
				c.fill();
			}
			c.fillStyle = "#0e1a2b";
			c.font = "700 " + Math.round(s * 1.05) + "px Manrope,sans-serif";
			c.textBaseline = "bottom";
			c.fillText(r.id, x + s * 1.1, y - s * 0.5);
			c.globalAlpha = 1;
		});
		c.restore();
		if (!online) {
			c.fillStyle = "rgba(244,247,251,.65)";
			c.fillRect(0, 0, canvas.width, canvas.height);
		}
	}

	/* 2.5D reconstruction: the same grid, rotated and raised */
	function drawIso() {
		const c = ictx,
			cw = iso.width,
			ch = iso.height;
		c.clearRect(0, 0, cw, ch);
		// only draw the part of the grid that has been mapped, so the view is not mostly empty
		let x0 = W,
			x1 = 0,
			y0 = H,
			y1 = 0;
		for (let i = 0; i < W * H; i++)
			if (known[i]) {
				const x = i % W,
					y = (i / W) | 0;
				if (x < x0) x0 = x;
				if (x > x1) x1 = x;
				if (y < y0) y0 = y;
				if (y > y1) y1 = y;
			}
		if (x1 < x0) {
			c.fillStyle = C.muted;
			c.font = "600 " + Math.round(cw / 40) + "px Manrope,sans-serif";
			c.textAlign = "center";
			c.fillText("Waiting for readings", cw / 2, ch / 2);
			c.textAlign = "start";
			return;
		}
		x1++;
		y1++;
		const mx = (x0 + x1) / 2,
			my = (y0 + y1) / 2,
			cosY = Math.cos(yaw),
			sinY = Math.sin(yaw);
		const span = Math.hypot(x1 - x0, y1 - y0),
			u = Math.min(cw / (span * 1.1), ch / (span * 0.45 + 3)),
			ox = cw / 2,
			oy = ch * 0.64,
			WH = 1.25;
		const P = (x, y, z) => {
			const dx = x - mx,
				dy = y - my;
			return [ox + (dx * cosY - dy * sinY) * u, oy + (dx * sinY + dy * cosY) * u * 0.5 - z * u];
		};
		const cells = [];
		for (let i = 0; i < W * H; i++) {
			const k = known[i];
			if (k) {
				const dx = (i % W) + 0.5 - mx,
					dy = ((i / W) | 0) + 0.5 - my;
				cells.push([dx * sinY + dy * cosY, i, k]);
			}
		}
		cells.sort((a, b) => a[0] - b[0]);
		const poly = (pts, fill) => {
			c.beginPath();
			pts.forEach((p, j) => (j ? c.lineTo(p[0], p[1]) : c.moveTo(p[0], p[1])));
			c.closePath();
			c.fillStyle = fill;
			c.fill();
		};
		poly([P(x0, y0, 0), P(x1, y0, 0), P(x1, y1, 0), P(x0, y1, 0)], "rgba(20,40,80,.04)");
		cells.forEach(([, i, k]) => {
			const x = i % W,
				y = (i / W) | 0;
			if (k === 1) {
				poly([P(x, y, 0), P(x + 1, y, 0), P(x + 1, y + 1, 0), P(x, y + 1, 0)], owner[i] % 2 === 1 ? "rgba(18,163,107,.30)" : "rgba(232,137,12,.32)");
				return;
			}
			const a = P(x, y, 0),
				b = P(x + 1, y, 0),
				d = P(x + 1, y + 1, 0),
				e = P(x, y + 1, 0),
				a2 = P(x, y, WH),
				b2 = P(x + 1, y, WH),
				d2 = P(x + 1, y + 1, WH),
				e2 = P(x, y + 1, WH);
			poly([a, b, b2, a2], "#7a8caa");
			poly([b, d, d2, b2], "#5a6b82");
			poly([e, d, d2, e2], "#94a5c0");
			poly([a, e, e2, a2], "#6b7d99");
			poly([a2, b2, d2, e2], "#e6edf7");
		});
		robots.forEach(r => {
			const gx = m2px(r.x),
				gy = H - m2px(r.y),
				col = carColor(r),
				p = P(gx, gy, 0.55),
				g = P(gx, gy, 0);
			c.fillStyle = "rgba(0,0,0,.35)";
			c.beginPath();
			c.ellipse(g[0], g[1], u * 0.85, u * 0.42, 0, 0, Math.PI * 2);
			c.fill();
			c.fillStyle = col;
			c.beginPath();
			c.arc(p[0], p[1], u * 0.8, 0, Math.PI * 2);
			c.fill();
			c.fillStyle = "#f4f7fb";
			c.font = "800 " + Math.max(10, Math.round(u * 0.75)) + "px Manrope,sans-serif";
			c.textAlign = "center";
			c.textBaseline = "middle";
			c.fillText(String(r.n), p[0], p[1] + 1);
		});
		c.textAlign = "start";
	}

	/* ---------- panels ---------- */
	const el = (tag, cls, text) => {
		const e = document.createElement(tag);
		if (cls) e.className = cls;
		if (text !== undefined) e.textContent = text;
		return e;
	};
	const dirDist = (u, relDeg) => {
		if (!u || !u.rel_deg.length) return "-";
		let best = 0,
			bd = 999;
		u.rel_deg.forEach((a, i) => {
			let d = Math.abs(((a - relDeg + 540) % 360) - 180);
			if (d < bd) {
				bd = d;
				best = i;
			}
		});
		return Math.round(u.dist_mm[best]) + " mm";
	};
	const stateLabel = r => (r.connected ? r.status : "lost");

	function hud() {
		if (!stats) return;
		const pct = stats.coverage_pct !== null,
			bigTxt = pct ? Math.round(stats.coverage_pct) + "%" : stats.mapped_m2.toFixed(1) + " m²";
		$("cov").textContent = $("cov2").textContent = bigTxt;
		$("covlabel").textContent = pct ? "of free floor" : "mapped so far";
		const h = stats.history,
			dv = h.length > 1 ? h[h.length - 1].v - h[h.length - 2].v : 0;
		$("covd").textContent = "↑ " + Math.max(0, dv).toFixed(1) + (pct ? "%" : " m²");
		$("mtime").textContent = mmss(stats.t);
		$("mission").textContent = String(mission.id).padStart(3, "0");
		$("bStart").disabled = mission.state === "running" && robots.some(r => r.connected);
		$("bPause").disabled = mission.state !== "running";
		$("bStop").disabled = mission.state === "stopped";
		$("obst").textContent = stats.obstacles;
		$("rows").textContent = stats.readings;
		$("dist").textContent = stats.distance_m.toFixed(1) + " m";
		$("front").textContent = stats.frontiers;

		// who mapped what
		let c1 = 0,
			c2 = 0;
		for (let i = 0; i < W * H; i++) if (known[i] === 1) owner[i] % 2 === 1 ? c1++ : c2++;
		const tot = Math.max(1, c1 + c2);
		$("ct1").textContent = Math.round((c1 / tot) * 100) + "%";
		$("ct2").textContent = Math.round((c2 / tot) * 100) + "%";
		$("sp1").style.width = (c1 / tot) * 100 + "%";
		$("sp2").style.width = (c2 / tot) * 100 + "%";

		// cars deck
		const r = robots[Math.min(sel, robots.length - 1)],
			o = robots.length > 1 ? robots[1 - Math.min(sel, 1)] : null;
		if (r) {
			const st = stateLabel(r);
			$("front-card").dataset.car = r.n % 2 === 1 ? "R1" : "R2";
			{
				const u = "assets/art/car-r" + (r.n % 2 === 1 ? "1" : "2") + ".svg";
				if ($("f-art").getAttribute("src") !== u) $("f-art").src = u;
			}
			$("f-id").textContent = r.id;
			$("f-st").textContent = st;
			$("f-st").dataset.state = st;
			$("f-d").textContent = r.distance_m.toFixed(1) + " m";
			$("f-b").textContent = r.battery === null ? "battery n/a" : "↑ " + r.battery + "% battery";
			$("f-x").textContent = r.x.toFixed(2) + " m";
			$("f-y").textContent = r.y.toFixed(2) + " m";
			$("f-h").textContent = Math.round(degOf(r.theta)) + "°";
			$("tele").textContent = JSON.stringify({ type: "telemetry", robot_id: r.id, pose: { x: r.x, y: r.y, theta: r.theta }, battery: r.battery, status: st, ultrasonic_mm: r.ultrasonic ? r.ultrasonic.dist_mm.slice(0, 4) : [] });
		} else {
			$("f-id").textContent = "-";
			$("f-st").textContent = "no cars yet";
			$("tele").textContent = "Waiting for the cars to connect over Wi-Fi";
		}
		$("so-id").textContent = o ? o.id : "-";
		$("so-st").textContent = o ? stateLabel(o) : "not connected";

		// real-time position (GPS) and car connection, per car slot
		[1, 2].forEach(n => {
			const q = robots.find(x => x.n === n) || robots[n - 1];
			const ok = !!q;
			$("p" + n + "x").textContent = ok ? q.x.toFixed(2) : "-";
			$("p" + n + "y").textContent = ok ? q.y.toFixed(2) : "-";
			$("p" + n + "h").textContent = ok ? Math.round(degOf(q.theta)) + "°" : "-";
			const pl = $("l" + n + "s");
			pl.textContent = ok ? (q.connected ? "connected" : "lost") : "waiting";
			pl.dataset.state = ok ? (q.connected ? "exploring" : "idle") : "idle";
			$("l" + n + "n").textContent = ok ? q.readings : 0;
			$("l" + n + "a").textContent = ok && q.last_seen_ago_s !== null ? q.last_seen_ago_s.toFixed(1) : "-";
			const bars = $("s" + n);
			bars.textContent = "";
			const u = ok ? q.ultrasonic : null;
			if (u)
				u.dist_mm.forEach(d => {
					const i = el("i");
					i.style.height = Math.max(6, Math.min(100, (d / u.max_mm) * 100)) + "%";
					bars.append(i);
				});
			$("d" + n + "f").textContent = dirDist(u, 0);
			$("d" + n + "r").textContent = dirDist(u, -90);
			$("d" + n + "b").textContent = dirDist(u, 180);
			$("d" + n + "l").textContent = dirDist(u, 90);
		});
		$("gap").textContent = robots.length > 1 ? Math.hypot(robots[0].x - robots[1].x, robots[0].y - robots[1].y).toFixed(2) + " m" : "-";

		// events
		const ul = $("log"),
			top = events.slice(0, 3),
			sig = mission.id + ":" + events.length + ":" + (top[0] ? top[0].t + top[0].text : "");
		if (ul.dataset.sig !== sig) {
			ul.dataset.sig = sig;
			ul.textContent = "";
			top.forEach(e => {
				const li = el("li"),
					id = e.car_id || "SYS",
					tag = el("span", "tag " + (e.car_id ? (/(\d*[13579])$/.test(e.car_id) ? "r1" : "r2") : "sys"), id.length > 3 ? id.slice(0, 3) : id),
					mid = el("div"),
					b = el("b", "", e.text),
					sm = el("small", "", mmss(e.t) + (e.sub ? " · " + e.sub : ""));
				mid.append(b, sm);
				li.append(tag, mid, el("em"));
				ul.append(li);
			});
		}

		// coverage bars: last 6 samples, 5 s apart
		const bars = $("bars"),
			hs = stats.history,
			bsig = mission.id + ":" + hs.length + ":" + (hs.length ? hs[hs.length - 1].v : 0);
		if (bars.dataset.sig !== bsig) {
			bars.dataset.sig = bsig;
			bars.textContent = "";
			const max = pct ? 100 : Math.max(0.5, ...hs.map(x => x.v));
			for (let i = 0; i < 6; i++) {
				const s = hs[i],
					v = s ? s.v : 0,
					col = el("div", "bar-col" + (i === hs.length - 1 ? " last" : "")),
					bar = el("i");
				bar.style.height = Math.max(2, (v / max) * 78) + "%";
				if (i === hs.length - 1) col.append(el("em", "", pct ? Math.round(v) + "%" : v.toFixed(1) + " m²"));
				col.append(bar, el("span", "", s ? mmss(s.t) : ""));
				bars.append(col);
			}
		}
	}

	/* ---------- controls: all of these just ask the server ---------- */
	const api = (path, body) => {
		const h = { "content-type": "application/json" };
		if (apiKey) h["x-api-key"] = apiKey;
		return fetch(path, { method: "POST", headers: h, body: JSON.stringify(body || {}) }).catch(() => {});
	};
	$("bStart").addEventListener("click", () => api("/api/mission/command", { command: "start", simulate: true }));
	$("bPause").addEventListener("click", () => api("/api/mission/command", { command: "pause" }));
	$("bStop").addEventListener("click", () => api("/api/mission/command", { command: "stop" }));
	const newMission = () => api("/api/mission/new");
	$("bNew").addEventListener("click", newMission);
	$("bNew2").addEventListener("click", newMission);
	$("strip-other").addEventListener("click", () => {
		sel = 1 - Math.min(sel, 1);
		hud();
	});
	$("bRotL").addEventListener("click", () => {
		yaw -= 0.4;
		drawIso();
	});
	$("bRotR").addEventListener("click", () => {
		yaw += 0.4;
		drawIso();
	});
	$("bRotReset").addEventListener("click", () => {
		yaw = 0.62;
		drawIso();
	});
	iso.addEventListener("pointerdown", e => {
		drag = e.clientX;
		iso.setPointerCapture(e.pointerId);
	});
	iso.addEventListener("pointermove", e => {
		if (drag === null) return;
		yaw += (e.clientX - drag) * 0.01;
		drag = e.clientX;
		drawIso();
	});
	iso.addEventListener("pointerup", () => {
		drag = null;
	});

	const exportUrl = fmt => {
		const p = new URLSearchParams({ mission: "current", format: fmt, car: $("xCar").value });
		if ($("xFrom").value) p.set("from", $("xFrom").value);
		if ($("xTo").value) p.set("to", $("xTo").value);
		return "/api/readings?" + p;
	};
	const go = url => {
		const a = document.createElement("a");
		a.href = url;
		a.download = "";
		document.body.appendChild(a);
		a.click();
		a.remove();
	};
	$("bCsv").addEventListener("click", () => go(exportUrl("csv")));
	$("bRJson").addEventListener("click", () => go(exportUrl("json")));
	$("bPng").addEventListener("click", () => {
		const f0 = $("bFront").checked,
			b0 = $("bBeams").checked;
		$("bFront").checked = false;
		$("bBeams").checked = false;
		draw();
		canvas.toBlob(blob => {
			$("bFront").checked = f0;
			$("bBeams").checked = b0;
			draw();
			if (!blob) return;
			const a = document.createElement("a");
			a.href = URL.createObjectURL(blob);
			a.download = "spacer-mission-" + String(mission.id).padStart(3, "0") + "-floor-map.png";
			document.body.appendChild(a);
			a.click();
			a.remove();
			setTimeout(() => URL.revokeObjectURL(a.href), 2000);
		});
	});

	/* ---------- logistics route: the server plans it, this only draws ---------- */
	const cellAt = e => {
		const b = canvas.getBoundingClientRect(),
			v = vp || { x: 0, y: 0, w: W, h: H };
		return { cx: Math.floor(v.x + ((e.clientX - b.left) / b.width) * v.w), cy: Math.floor(v.y + ((e.clientY - b.top) / b.height) * v.h) };
	};
	function renderStops() {
		const ol = $("rList");
		ol.textContent = "";
		stops.forEach((q, j) => {
			const li = el("li"),
				b = el("button", "", "Remove");
			b.type = "button";
			b.addEventListener("click", () => {
				stops.splice(j, 1);
				stops.forEach((s2, k) => {
					s2.n = k + 1;
				});
				routePath = null;
				renderStops();
			});
			li.append(el("i", "", String(q.n || j + 1)), el("span", "", "(" + q.x.toFixed(2) + ", " + q.y.toFixed(2) + ") m"), b);
			ol.append(li);
		});
		$("rInfo").textContent = stops.length + (stops.length === 1 ? " stop" : " stops");
		$("bRoute").disabled = !stops.length;
	}
	canvas.addEventListener("click", e => {
		const { cx, cy } = cellAt(e);
		if (cx < 0 || cy < 0 || cx >= W || cy >= H) return;
		if (known[cy * W + cx] !== 1) {
			$("rMsg").textContent = "Pick a mapped free cell (not a wall or unknown space).";
			return;
		}
		if (stops.length >= 12) {
			$("rMsg").textContent = "Up to 12 stops.";
			return;
		}
		stops.push({ x: ((cx + 0.5) * CELL) / 1000, y: ((H - cy - 0.5) * CELL) / 1000, n: stops.length + 1 });
		routePath = null;
		$("rMsg").textContent = "Stop " + stops.length + " added.";
		renderStops();
	});
	$("bRoute").addEventListener("click", async () => {
		$("rMsg").textContent = "Planning...";
		try {
			const r = await fetch("/api/route", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ stops: stops.map(q => ({ x: q.x, y: q.y })) }) }),
				j = await r.json();
			if (!r.ok) {
				routePath = null;
				$("rMsg").textContent = j.error || "No route.";
				return;
			}
			stops = j.stops_ordered.map((q, k) => ({ x: q.x, y: q.y, n: k + 1 }));
			routePath = j.path;
			renderStops();
			$("rMsg").textContent = "Best order found: " + j.length_m.toFixed(2) + " m, about " + Math.round(j.est_seconds) + " s at 0.25 m/s.";
		} catch (err) {
			$("rMsg").textContent = "Server offline.";
		}
	});
	$("bRouteClear").addEventListener("click", () => {
		stops = [];
		routePath = null;
		$("rMsg").textContent = "No route yet.";
		renderStops();
	});
	renderStops();

	/* ---------- replay of saved car paths ---------- */
	function stopReplay() {
		rp.on = false;
		rp.playing = false;
		robots = liveRobots;
		trails = liveTrails;
		$("bReplay").textContent = "Replay";
		$("rpBar").value = 0;
		$("rpTime").textContent = "00:00 / 00:00";
	}
	function replayAt(t) {
		const d = rp.data;
		if (!d) return;
		rp.t = t;
		const rs = [],
			tr = {};
		let n = 0;
		Object.keys(d.cars)
			.sort()
			.forEach(id => {
				const pts = d.cars[id];
				if (!pts.length) return;
				n++;
				let k = 0;
				while (k < pts.length - 1 && pts[k + 1].t <= t) k++;
				const a = pts[k],
					b = pts[Math.min(k + 1, pts.length - 1)],
					f = b.t > a.t ? Math.min(1, Math.max(0, (t - a.t) / (b.t - a.t))) : 0;
				rs.push({ id, n: parseInt(id.replace(/\D/g, ""), 10) || n, x: a.x + (b.x - a.x) * f, y: a.y + (b.y - a.y) * f, theta: a.theta + (b.theta - a.theta) * f, connected: true, status: "replay", battery: null, distance_m: 0, readings: 0, last_seen_ago_s: null, ultrasonic: null, target: null });
				tr[id] = pts.slice(0, k + 1).map(p => [p.x, p.y]);
			});
		robots = rs;
		trails = tr;
		$("rpBar").value = d.duration_s ? Math.round((t / d.duration_s) * 1000) : 0;
		$("rpTime").textContent = mmss(t) + " / " + mmss(d.duration_s);
	}
	$("bReplay").addEventListener("click", async () => {
		if (rp.on && rp.playing) {
			rp.playing = false;
			$("bReplay").textContent = "Resume replay";
			return;
		}
		if (rp.on) {
			rp.playing = true;
			rp.last = performance.now();
			$("bReplay").textContent = "Pause replay";
			return;
		}
		try {
			rp.data = await (await fetch("/api/replay?mission=current")).json();
		} catch (e) {
			return;
		}
		if (!rp.data.duration_s) {
			$("rpTime").textContent = "nothing saved yet";
			return;
		}
		rp.on = true;
		rp.playing = true;
		rp.last = performance.now();
		$("bReplay").textContent = "Pause replay";
		replayAt(0);
	});
	$("rpBar").addEventListener("input", e => {
		if (!rp.data) return;
		rp.on = true;
		rp.playing = false;
		$("bReplay").textContent = "Resume replay";
		replayAt((e.target.value / 1000) * rp.data.duration_s);
	});

	// hover tooltip on the map
	const tip = $("tip");
	canvas.addEventListener("mousemove", e => {
		const b = canvas.getBoundingClientRect(),
			v = vp || { x: 0, y: 0, w: W, h: H },
			cx = Math.floor(v.x + ((e.clientX - b.left) / b.width) * v.w),
			cy = Math.floor(v.y + ((e.clientY - b.top) / b.height) * v.h);
		if (cx < 0 || cy < 0 || cx >= W || cy >= H) {
			tip.hidden = true;
			return;
		}
		const k = known[cy * W + cx],
			state = k === 2 ? "Wall" : k === 1 ? "Free, mapped by car " + owner[cy * W + cx] : "Unknown";
		tip.hidden = false;
		tip.style.left = e.clientX - b.left + "px";
		tip.style.top = e.clientY - b.top + "px";
		tip.textContent = "";
		tip.append(el("span", "", state), el("small", "", "x " + (((cx + 0.5) * CELL) / 1000).toFixed(2) + " m, y " + (((H - cy - 0.5) * CELL) / 1000).toFixed(2) + " m"));
	});
	canvas.addEventListener("mouseleave", () => {
		tip.hidden = true;
	});

	if ("IntersectionObserver" in window)
		new IntersectionObserver(
			es => {
				visible = es[0].isIntersecting;
			},
			{ rootMargin: "120px" }
		).observe(canvas);
	if ("ResizeObserver" in window) {
		const ro = new ResizeObserver(resize);
		ro.observe(canvas);
		ro.observe(iso);
	} else window.addEventListener("resize", resize);

	// redraw loop; the server pushes ~10 updates a second, this just paints them
	(function loop(now) {
		if (rp.on && rp.playing) {
			const dt = ((now - rp.last) / 1000) * (+$("rpSpeed").value || 1);
			rp.last = now;
			if (rp.t + dt >= rp.data.duration_s) {
				replayAt(rp.data.duration_s);
				stopReplay();
			} else replayAt(rp.t + dt);
		}
		if (visible) {
			draw();
			if ((frame2++ & 1) === 0) drawIso();
			if (now - lastHud > 1000) {
				lastHud = now;
				hud();
			}
		}
		requestAnimationFrame(loop);
	})(performance.now());

	readColors();
	resize();
	setupKey().then(connect);
});
