/* Plain words: screen text without robot jargon (idea taken from Hearth's plain-words rule), with a switch back to the technical wording.
 * The page keeps the technical text as written; this file only lists the plain replacement for each piece. The first switch remembers the original.
 * Works in the browser (window.Words) and in Node (require, with a tiny fake page). */
(function (root) {
	"use strict";
	var TABLE = [
		{ sel: "label[for=noise]", plain: "Sensor fuzziness" },
		{ sel: "#strat option[value=nearest]", plain: "Closest unexplored edge (default)" },
		{ sel: "#strat option[value=farthest]", plain: "Farthest unexplored edge" },
		{ sel: "#strat option[value=random]", plain: "Random unexplored edge" },
		{ sel: "#src option[value=sdk]", plain: "Store-bought drone (knows where it is)" },
		{ sel: "#src option[value=toy]", plain: "Toy drone (guesses from its video)" },
		{ sel: "#honestNote", plain: "Everything the sensors report here is simulated. The real cars and their small computers burned, so this lab stands in for them. Objects such as chairs and shelves are built in your browser from a simple text file. Their names come from the simulation; a real system would work them out from what it sees. The same message format will carry real robots later." },
		{ sel: "#droneNote", plain: "The cars only see walls. The drone adds a height for each square, so boxes and shelves drop from the assumed 2.5 m to their real height." }
	];

	/** Switch every listed piece of text. doc: a page (defaults to the browser's). Returns how many pieces were found. */
	function apply(plain, doc) {
		doc = doc || root.document; var n = 0;
		TABLE.forEach(function (row) {
			var els = doc.querySelectorAll(row.sel);
			for (var i = 0; i < els.length; i++) {
				var e = els[i];
				if (e.children && e.children.length) continue;   // never replace text that has other controls inside it
				if (e.getAttribute("data-technical") == null) e.setAttribute("data-technical", e.textContent);
				e.textContent = plain ? row.plain : e.getAttribute("data-technical");
				n++;
			}
		});
		return n;
	}
	var api = { TABLE: TABLE, apply: apply };
	root.Words = api;
	if (typeof module !== "undefined" && module.exports) module.exports = api;
})(typeof window !== "undefined" ? window : globalThis);
