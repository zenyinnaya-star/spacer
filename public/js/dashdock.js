/* Ask AI on the Dashboard: answers questions about the live mission. It can read, never change, anything. */
(function () {
	"use strict";
	if (!window.AIDock) return;
	function get(p) { return fetch(p).then(function (r) { return r.ok ? r.json() : null; }, function () { return null; }); }
	var dock = window.AIDock.init({
		fab: false,
		host: function () { return document.querySelector("main.grid"); },
		title: "Ask AI about the mission",
		placeholder: "How much is mapped? Any problems?",
		hello: "Connect your AI, then ask about the live mission: coverage, where the cars are, or problems with the map. I can only read it. I can also write car scripts for you to copy.",
		tools: [],
		system: function () {
			return Promise.all([get("api/state"), get("api/map/check")]).then(function (r) {
				var st = r[0] ? JSON.stringify(r[0]).slice(0, 3500) : "no mission is running yet", ck = r[1] ? JSON.stringify(r[1]).slice(0, 1500) : "not available";
				return "You explain a Spacer mission to the person watching the dashboard. Two small cars map a building floor. Answer in a few plain sentences using only this data; if it is not in the data, say so. You cannot change anything or send anything to the cars. If asked to write or change a script for the cars, write a short complete Python script in a fenced code block for a Raspberry Pi car like pi/car_client.py (it posts readings to /api/readings and obeys the go, pause or stop reply), keep safety stops in it, and say the person must read it and copy it onto the car themselves. Live state: " + st + ". Map check: " + ck + ".";
			});
		},
		run: function () { return "Nothing to run here."; }
	});
	if (window.ModeBar) window.ModeBar.init(dock, { toLab: true });
})();
