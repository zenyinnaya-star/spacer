/* "Tell us your problem" form. Questions come from the server so the wording lives in one place. */
(function () {
	"use strict";
	var $ = function (id) { return document.getElementById(id); };
	var groups = null;
	function say(t, bad) { var m = $("pm"); m.textContent = t; m.style.color = bad ? "#b3261e" : ""; }
	function draw() {
		var g = groups[$("pg").value], h = "";
		g.questions.forEach(function (q, i) {
			h += '<p><label for="pa' + i + '"><b>' + (i + 1) + ". </b>" + q.replace(/[&<>]/g, "") + '</label><textarea id="pa' + i + '" rows="3" maxlength="1200"></textarea></p>';
		});
		$("pq").innerHTML = h;
	}
	function load() {
		fetch("api/problems/groups").then(function (r) { if (!r.ok) throw 0; return r.json(); }).then(function (g) {
			groups = g;
			$("pg").innerHTML = Object.keys(g).map(function (k) { return '<option value="' + k + '">' + g[k].label.replace(/[&<>]/g, "") + "</option>"; }).join("");
			draw();
		}).catch(function () { say("The form needs the Spacer server. It is not available on this copy of the site.", true); $("ps").disabled = true; });
	}
	$("pg").addEventListener("change", draw);
	$("pc").addEventListener("change", function () { $("pcw").hidden = !$("pc").checked; });
	$("pf").addEventListener("submit", function (e) {
		e.preventDefault();
		if (!groups) return;
		var n = groups[$("pg").value].questions.length, a = [];
		for (var i = 0; i < n; i++) a.push($("pa" + i).value);
		if (!a[0].trim()) { say("Please answer the first question.", true); return; }
		$("ps").disabled = true; say("Sending...");
		fetch("api/problems", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ group: $("pg").value, role: $("pr").value, answers: a, consent: $("pc").checked, contact: $("pe").value, website: $("pw").value }) })
			.then(function (r) { return r.json().then(function (j) { return { ok: r.ok, j: j }; }); })
			.then(function (x) {
				if (x.ok) { say("Thank you. Your answer was saved."); $("pf").reset(); $("pcw").hidden = true; draw(); }
				else say(x.j.error || "Could not send.", true);
				$("ps").disabled = false;
			}).catch(function () { say("Could not reach the server.", true); $("ps").disabled = false; });
	});
	load();
})();
