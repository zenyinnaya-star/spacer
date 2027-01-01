/* Manual / AI switch and the "Connect devices" panel for the Lab and Dashboard.
 * Manual is the page exactly as it was. AI puts the chat beside the 3D map. Devices shows how to connect real cars and a drone on the same Wi-Fi, and has a stop button. */
(function () {
	"use strict";
	function el(tag, cls, txt) { var e = document.createElement(tag); if (cls) e.className = cls; if (txt) e.textContent = txt; return e; }
	function get(p) { return fetch(p).then(function (r) { return r.ok ? r.json() : null; }, function () { return null; }); }
	var isLocal = /^(localhost|127\.|10\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.|\[::1\])/.test(location.hostname);

	function init(dock, opt) {
		opt = opt || {};
		var bar = el("div", "mb"), seg = el("div", "mb-seg"), man = el("button", "", "Manual"), ai = el("button", "", "AI"), dev = el("button", "mb-dev", "Connect devices");
		seg.setAttribute("role", "group"); seg.setAttribute("aria-label", "Mode"); man.type = ai.type = dev.type = "button"; seg.appendChild(man); seg.appendChild(ai); bar.appendChild(seg); if (opt.devices !== false) bar.appendChild(dev);
		if (opt.toLab) { var lab = el("button", "mb-dev", "Open map in Lab"); lab.type = "button"; bar.appendChild(lab); var lm = el("span", "ad-sr", ""); lm.setAttribute("role", "status"); bar.appendChild(lm);
			lab.onclick = function () { get("api/map.json").then(function (m) { if (!m || !m.grid || !(m.wall_cells > 0)) { lm.textContent = "No walls are mapped yet, so there is nothing to open."; lab.textContent = "No walls mapped yet"; setTimeout(function () { lab.textContent = "Open map in Lab"; }, 2500); return; } try { localStorage.setItem("spacer.lab.import", JSON.stringify({ grid: m.grid, width: m.width, height: m.height, at: Date.now() })); } catch (e) {} location.href = "lab.html#from=dashboard"; }); }; }
		document.body.appendChild(bar);
		function mode(m) {
			var on = m === "ai"; man.setAttribute("aria-pressed", !on); ai.setAttribute("aria-pressed", on);
			document.body.classList.toggle("mode-ai", on); dock.dock(on); try { localStorage.setItem("spacer.mode", m); } catch (e) {}
			setTimeout(function () { window.dispatchEvent(new Event("resize")); }, 60);
		}
		man.onclick = function () { mode("manual"); }; ai.onclick = function () { mode("ai"); }; mode("manual");

		/* ---- devices ---- */
		var box = el("div", "dv"); box.hidden = true; var d = el("div", "dv-box"); d.setAttribute("role", "dialog"); d.setAttribute("aria-label", "Connect devices"); box.appendChild(d); document.body.appendChild(box);
		var timer = 0, addr = null, needKey = false;
		function cmd(text) { var r = el("div", "dv-row"), p = el("pre", "dv-cmd", text), b = el("button", "", "Copy"); b.type = "button"; b.onclick = function () { (navigator.clipboard ? navigator.clipboard.writeText(text) : Promise.reject()).then(function () { b.textContent = "Copied"; }, function () { b.textContent = "Select it"; }); setTimeout(function () { b.textContent = "Copy"; }, 1500); }; r.appendChild(p); r.appendChild(b); return r; }
		var list = el("ul", "dv-list"), stopMsg = el("p", "", ""); stopMsg.setAttribute("aria-live", "polite"); var keyIn = el("input"); keyIn.type = "password"; keyIn.autocomplete = "off"; keyIn.placeholder = "Server key (only if your server needs one, not saved)"; keyIn.hidden = true; keyIn.setAttribute("aria-label", "Server key");
		function build() {
			d.textContent = ""; var url = addr ? addr.protocol + "://" + addr.ips[0] + ":" + addr.port : "http://<this computer's Wi-Fi address>:3000", k = needKey ? " SPACER_API_KEY=<your key>" : "";
			d.appendChild(el("h2", "", "Connect cars and a drone"));
			d.appendChild(el("p", "", "Keep the computer, the cars and the drone on the same Wi-Fi. That is fastest and avoids dropouts."));
			if (!isLocal) d.appendChild(el("p", "", "You are on the hosted website, which cannot reach robots on your Wi-Fi. Run Spacer on a computer on that Wi-Fi (npm start), open this page from it, and the address below will be right."));
			d.appendChild(el("h3", "", "Cars (Raspberry Pi)")); d.appendChild(el("p", "", "Run this on each car. Car 1 first as a wheel and sensor self-test, then the same line with the test turned off to explore. Use CAR_ID=R2 on the second car."));
			d.appendChild(cmd("SPACER_SERVER=" + url + " CAR_ID=R1" + k + " python3 pi/car_client.py")); d.appendChild(cmd("SPACER_SERVER=" + url + " CAR_ID=R1 SPACER_BENCH=0" + k + " python3 pi/car_client.py"));
			d.appendChild(el("h3", "", "Drone")); d.appendChild(el("p", "", "A drone with a video feed can report its track with the drone adapter. Any drone software can also post its position to " + url + "/api/drone/telemetry."));
			d.appendChild(cmd("python3 drone/toy_adapter.py clip.mp4 --server " + url + " --altitude 2.0 --fov 80 --start 1.0,1.0"));
			d.appendChild(el("h3", "", "Connected now")); d.appendChild(list);
			d.appendChild(el("h3", "", "Emergency stop")); d.appendChild(el("p", "", "Tells every connected car to stop. Cars also stop by themselves if they lose the Wi-Fi link. Keep your hand near the power switch as well."));
			d.appendChild(keyIn); var st = el("button", "dv-stop", "STOP ALL CARS"); st.type = "button"; d.appendChild(st); d.appendChild(stopMsg);
			st.onclick = function () {
				stopMsg.textContent = "Sending\u2026"; var h = { "content-type": "application/json" }; if (keyIn.value) h["x-api-key"] = keyIn.value;
				fetch("api/mission/command", { method: "POST", headers: h, body: JSON.stringify({ command: "stop" }) }).then(function (r) { stopMsg.textContent = r.ok ? "Stop sent to all cars." : r.status === 401 ? "The server needs its key. Type it above and press stop again." : "The server did not accept it (" + r.status + ")."; }, function () { stopMsg.textContent = "Could not reach the server. Use the car's power switch."; });
			};
			var cl = el("button", "", "Close"); cl.type = "button"; cl.onclick = shut; d.appendChild(cl); return cl;
		}
		function poll() {
			get("api/state").then(function (s) {
				list.textContent = ""; var rs = (s && s.robots) || [];
				rs.forEach(function (r) { var li = el("li"); li.appendChild(el("span", "", "Car " + r.id)); li.appendChild(el("span", "", (r.connected ? "online" : "lost") + (r.battery != null ? ", battery " + r.battery : ""))); list.appendChild(li); });
				if (s && s.drone && s.drone.last) { var dl = el("li"); dl.appendChild(el("span", "", "Drone")); dl.appendChild(el("span", "", "sending position")); list.appendChild(dl); }
				if (!list.children.length) list.appendChild(el("li", "", "No car or drone connected yet."));
			});
		}
		function shut() { box.hidden = true; clearInterval(timer); dev.focus(); }
		box.addEventListener("keydown", function (e) { if (e.key === "Escape") shut(); });
		box.addEventListener("click", function (e) { if (e.target === box) shut(); });
		dev.onclick = function () {
			Promise.all([get("api/addresses"), get("api/config")]).then(function (r) { addr = r[0] && r[0].ips && r[0].ips.length ? r[0] : null; needKey = !!(r[1] && r[1].key_required); keyIn.hidden = !needKey; var cl = build(); keyIn.hidden = !needKey; box.hidden = false; poll(); clearInterval(timer); timer = setInterval(poll, 3000); cl.focus(); });
		};
	}
	window.ModeBar = { init: init };
})();
