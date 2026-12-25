/* Team-only reader for submitted problems. The server only answers from this computer or with the API key. */
(function () {
	"use strict";
	var $ = function (id) { return document.getElementById(id); };
	function esc(s) { return String(s == null ? "" : s).replace(/[&<>"]/g, function (c) { return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]; }); }
	function csvCell(v) { v = String(v == null ? "" : v); if (/^[=+\-@\t\r]/.test(v)) v = "'" + v; return '"' + v.replace(/"/g, '""') + '"'; } // stop spreadsheet formulas
	var rows = [];
	fetch("api/problems").then(function (r) { if (!r.ok) throw r.status; return r.json(); }).then(function (d) {
		rows = d; $("am").textContent = d.length + " answer" + (d.length === 1 ? "" : "s") + ". Contact details appear only where the person agreed.";
		if (!d.length) return;
		var by = {}; d.forEach(function (x) { by[x.group] = (by[x.group] || 0) + 1; });
		var h = "<p>" + Object.keys(by).map(function (k) { return esc(k) + ": " + by[k]; }).join(" &middot; ") + "</p><table class='plain'><thead><tr><th>When</th><th>Group</th><th>Role</th><th>Answers</th><th>Contact</th></tr></thead><tbody>";
		d.slice().reverse().forEach(function (x) { h += "<tr><td>" + esc((x.at || "").slice(0, 16).replace("T", " ")) + "</td><td>" + esc(x.group) + "</td><td>" + esc(x.role) + "</td><td>" + x.answers.map(function (a, i) { return "<b>" + (i + 1) + ".</b> " + esc(a); }).join("<br>") + "</td><td>" + esc(x.contact || "") + "</td></tr>"; });
		$("at").innerHTML = h + "</tbody></table>"; $("acsv").disabled = false;
	}).catch(function (e) { $("am").textContent = e === 403 ? "Only the computer running the Spacer server, or someone with the API key, can read these." : "Could not load. The Spacer server must be running."; });
	$("acsv").addEventListener("click", function () {
		var out = ["at,group,role,answer1,answer2,answer3,contact"];
		rows.forEach(function (x) { out.push([x.at, x.group, x.role, x.answers[0], x.answers[1], x.answers[2], x.contact].map(csvCell).join(",")); });
		var a = document.createElement("a"); a.href = URL.createObjectURL(new Blob([out.join("\n")], { type: "text/csv" })); a.download = "spacer-problems.csv"; a.click();
	});
})();
