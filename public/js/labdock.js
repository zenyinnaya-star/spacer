/* Ask AI on the Lab: the model can only ask for the Lab's typed commands. Every call is re-checked by Commands.fromToolCall first. */
(function () {
	"use strict";
	if (!window.AIDock || !window.Commands || !window.LabAI) return;
	var dock = window.AIDock.init({
		fab: false,
		host: function () { return document.querySelector(".lab-grid"); },
		title: "Ask AI about this map",
		placeholder: "put a shelf at 5,3 and show the wiring",
		hello: "Connect your AI, then say what you want done on this map. For example: \u201cput a shelf at 5,3, then take me to the cold room.\u201d",
		tools: window.Commands.TOOLS.map(function (t) { return { name: t.name, description: t.description, params: t.schema }; }),
		system: function () { return window.AskAI.systemPrompt(window.LabAI.context()); },
		run: function (name, args) { var r = window.Commands.fromToolCall(name, args); return r.command ? window.LabAI.run(r.command) : r.error; }
	});
	if (window.ModeBar) window.ModeBar.init(dock, { devices: false });
})();
