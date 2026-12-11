(function () {
	"use strict";
	const $ = id => document.getElementById(id);
	const msg = t => ($("msg").textContent = t);
	const tr = new StepTracker({ stepLen: 0.7 });
	let mode = "sensors", running = false, timer = null, demoTimer = null, sendBusy = false;
	const cv = $("cv"), ctx = cv.getContext("2d");

	function draw() {
		const dpr = window.devicePixelRatio || 1, W = cv.clientWidth, H = cv.clientHeight;
		if (cv.width !== W * dpr) { cv.width = W * dpr; cv.height = H * dpr; }
		ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
		ctx.clearRect(0, 0, W, H);
		const pts = tr.path;
		let x0 = 1e9, x1 = -1e9, y0 = 1e9, y1 = -1e9;
		pts.forEach(q => { x0 = Math.min(x0, q[0]); x1 = Math.max(x1, q[0]); y0 = Math.min(y0, q[1]); y1 = Math.max(y1, q[1]); });
		const span = Math.max(x1 - x0, y1 - y0, 6), s = (Math.min(W, H) - 40) / span;
		const cx = (x0 + x1) / 2, cy = (y0 + y1) / 2;
		const X = x => W / 2 + (x - cx) * s, Y = y => H / 2 - (y - cy) * s;
		ctx.strokeStyle = "#1d78d6"; ctx.lineWidth = 3; ctx.lineJoin = "round"; ctx.beginPath();
		pts.forEach((q, i) => (i ? ctx.lineTo(X(q[0]), Y(q[1])) : ctx.moveTo(X(q[0]), Y(q[1]))));
		ctx.stroke();
		const b = pts[pts.length - 1];
		ctx.fillStyle = "#e8890c"; ctx.beginPath(); ctx.arc(X(b[0]), Y(b[1]), 7, 0, 7); ctx.fill();
	}
	function ui() {
		$("st").textContent = tr.steps;
		$("ds").textContent = tr.distance().toFixed(1);
		$("hd").textContent = Math.round(tr.heading);
		draw();
	}
	const counts = { wall: 0, obstacle: 0, door: 0 };
	function markUi() {
		const n = counts.wall + counts.obstacle + counts.door;
		$("markCount").textContent = n ? "Marks: " + counts.wall + " wall, " + counts.obstacle + " obstacle, " + counts.door + " door." : "Facing a wall, a box or a doorway? Tap it. Marks: none yet.";
		["mWall", "mObst", "mDoor"].forEach(id => ($(id).disabled = !running));
		$("mUndo").disabled = !running || !n;
	}
	async function postMark(type, pose, dist) {
		try {
			const key = new URLSearchParams(location.search).get("key");
			const r = await fetch("/api/phone/mark", { method: "POST", headers: Object.assign({ "content-type": "application/json" }, key ? { "x-api-key": key } : {}), body: JSON.stringify({ type, pose, distance: dist }) });
			if (!r.ok) return msg("Mark not saved: server said " + r.status + ".");
			counts[type]++;
			markUi();
			if (navigator.vibrate) navigator.vibrate(30);
		} catch (e) { msg("Cannot reach the server."); }
	}
	function tap(type) { postMark(type, Object.assign({}, tr.pose(), { theta: tr.theta() }), Math.min(3, Math.max(0.2, parseFloat($("md").value) || 0.5))); }
	async function undo() {
		try {
			const key = new URLSearchParams(location.search).get("key");
			const r = await fetch("/api/phone/undo", { method: "POST", headers: key ? { "x-api-key": key } : {} });
			const j = await r.json();
			if (j.removed) counts[j.removed]--;
			markUi();
		} catch (e) { msg("Cannot reach the server."); }
	}
	async function send() {
		if (sendBusy) return;
		sendBusy = true;
		try {
			const key = new URLSearchParams(location.search).get("key");
			const r = await fetch("/api/phone/telemetry", {
				method: "POST",
				headers: Object.assign({ "content-type": "application/json" }, key ? { "x-api-key": key } : {}),
				body: JSON.stringify({ type: "telemetry", robot_id: "P1", source: "phone", mode, steps: tr.steps, pose: tr.pose(), confidence: 0.4 })
			});
			if (!r.ok) msg("Server said " + r.status + (r.status === 401 ? ". Add ?key=YOUR_KEY to the address." : "."));
		} catch (e) {
			msg("Cannot reach the server. Is it running, and are you on the same Wi-Fi?");
		}
		sendBusy = false;
	}
	function stop() {
		running = false;
		clearInterval(timer); clearInterval(demoTimer);
		window.removeEventListener("devicemotion", onMotion);
		window.removeEventListener("deviceorientation", onOri);
		window.removeEventListener("deviceorientationabsolute", onOri);
		$("go").disabled = false; $("demo").disabled = false; $("stop").disabled = true;
		markUi();
	}
	function onMotion(e) {
		const a = e.accelerationIncludingGravity;
		if (!a || a.x == null) return;
		if (tr.accel(a.x, a.y, a.z, e.timeStamp || performance.now())) ui();
	}
	function onOri(e) {
		const h = typeof e.webkitCompassHeading === "number" ? e.webkitCompassHeading : e.absolute && e.alpha != null ? 360 - e.alpha : null;
		if (h != null) { tr.setHeading(h); $("hd").textContent = Math.round(tr.heading); }
	}
	async function start() {
		mode = "sensors";
		tr.stepLen = Math.min(1.1, Math.max(0.4, parseFloat($("sl").value) || 0.7));
		if (!window.isSecureContext) return msg("This page is not secure, so the phone will not give motion data. Use the https address from npm run start:https.");
		if (typeof DeviceMotionEvent === "undefined") return msg("This device has no motion sensors. Try the demo walk.");
		try {
			if (typeof DeviceMotionEvent.requestPermission === "function") {
				const r = await DeviceMotionEvent.requestPermission();
				if (r !== "granted") return msg("Motion access was refused. On iPhone: Settings, Safari, Motion & Orientation Access.");
				if (typeof DeviceOrientationEvent.requestPermission === "function") await DeviceOrientationEvent.requestPermission();
			}
		} catch (e) {
			return msg("Could not ask for motion access: " + e.message);
		}
		window.addEventListener("devicemotion", onMotion);
		window.addEventListener("deviceorientation", onOri);
		window.addEventListener("deviceorientationabsolute", onOri);
		running = true;
		$("go").disabled = true; $("demo").disabled = true; $("stop").disabled = false;
		markUi();
		msg("Walking. Keep the phone flat and steady.");
		timer = setInterval(send, 500);
	}
	// A made up 20 m square loop, one step per tick. No sensors involved.
	function demo() {
		mode = "simulated";
		tr.stepLen = 0.7;
		let i = 0;
		const per = 7, legs = [90, 0, 270, 180]; // compass degrees: east, north, west, south
		const seq = [];
		legs.forEach(h => { for (let k = 0; k < per; k++) seq.push(h); });
		$("go").disabled = true; $("demo").disabled = true; $("stop").disabled = false;
		msg("Demo walk (simulated). Nothing here comes from the phone's sensors.");
		timer = setInterval(send, 500);
		// taps for the demo: a wall at the end of each leg, a door in the north wall, a box in the room
		const taps = { 7: ["wall", 0], 14: ["wall", Math.PI / 2], 21: ["wall", Math.PI], 28: ["wall", -Math.PI / 2] };
		demoTimer = setInterval(() => {
			if (i >= seq.length) { msg("Demo walk finished."); setTimeout(stop, 700); clearInterval(demoTimer); return; }
			tr.setHeading(seq[i++]);
			tr.stepOnce();
			ui();
			const t = taps[i];
			if (t) postMark(t[0], Object.assign({}, tr.pose(), { theta: t[1] }), 0.5);
			if (i === 10) postMark("obstacle", { x: 3.0, y: 1.8, theta: 0 }, 0.5);
			if (i === 15) postMark("door", { x: 2.45, y: 4.9, theta: Math.PI / 2 }, 0.5);
		}, 350);
		running = true; markUi();
	}
	$("go").addEventListener("click", start);
	$("demo").addEventListener("click", demo);
	$("stop").addEventListener("click", stop);
	$("mWall").onclick = () => tap("wall");
	$("mObst").onclick = () => tap("obstacle");
	$("mDoor").onclick = () => tap("door");
	$("mUndo").onclick = undo;
	window.addEventListener("resize", draw);
	ui();
})();
