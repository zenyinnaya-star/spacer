/* Ask AI on the Dashboard: answers questions about the live mission. It can read, never change, anything. */
(function () {
	"use strict";
	if (!window.AIDock) return;
	function get(p) { return fetch(p).then(function (r) { return r.ok ? r.json() : null; }, function () { return null; }); }
	window.AIDock.init({
		title: "Ask AI about the mission",
		placeholder: "How much is mapped? Any problems?",
		hello: "Connect your AI, then ask about the live mission: coverage, where the cars are, or problems with the map. I can only read it, never change it.",
		tools: [],
		system: function () {
			return Promise.all([get("api/state"), get("api/map/check")]).then(function (r) {
				var st = r[0] ? JSON.stringify(r[0]).slice(0, 3500) : "no mission is running yet", ck = r[1] ? JSON.stringify(r[1]).slice(0, 1500) : "not available";
				return "You explain a Spacer mission to the person watching the dashboard. Two small cars map a building floor. Answer in a few plain sentences using only this data; if it is not in the data, say so. You cannot change anything. Live state: " + st + ". Map check: " + ck + ".";
			});
		},
		run: function () { return "Nothing to run here."; }
	});
})();
