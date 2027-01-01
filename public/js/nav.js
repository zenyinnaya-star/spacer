/* Shared top navigation. Replaces the icon-only side rail and the old search bar on every page. */
(function () {
	"use strict";
	var here = (location.pathname.split("/").pop() || "index.html").toLowerCase();
	var path = here === "" ? "index.html" : here;
	var MAIN = [
		["index.html", "Home"],
		["start.html", "Start"],
		["lab.html", "Lab"],
		["dashboard.html", "Dashboard"]
	];
	var FOR = [
		["for-architect.html", "Architects", "Turn a floor plan into a walkable 3D space"],
		["for-business.html", "Business", "Delivery routes and a savings estimate"],
		["for-robotics.html", "Robotics", "Coming soon", true],
		["for-developer.html", "Developers", "The message format and the API"],
		["for-student.html", "Students", "Practise exploration logic with a score"],
		["for-personal.html", "Just curious", "Walk a room with your phone, tour it in VR"],
		["problems.html", "Tell us your problem", "Three questions that decide what we build"]
	];
	var isFor = /^for-/.test(path);
	function esc(s) { return String(s).replace(/[&<>"]/g, function (c) { return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]; }); }

	var nav = document.createElement("header");
	nav.className = "topnav";
	var h = '<div class="tn-in"><a class="tn-logo" href="index.html" aria-label="Spacer home"><img src="assets/logo.png" alt="" width="32" height="32"><span>Spacer</span></a>';
	h += '<button class="tn-burger" type="button" aria-label="Menu" aria-expanded="false" aria-controls="tn-links"><i></i><i></i><i></i></button>';
	h += '<nav class="tn-links" id="tn-links" aria-label="Main">';
	MAIN.forEach(function (l) {
		h += '<a href="' + l[0] + '"' + (l[0] === path ? ' class="on" aria-current="page"' : "") + ">" + l[1] + "</a>";
	});
	h += '<div class="tn-drop' + (isFor ? " on" : "") + '"><button type="button" class="tn-dbtn" aria-expanded="false" aria-haspopup="true">For you<svg viewBox="0 0 24 24"><path d="M6 9l6 6 6-6"/></svg></button><div class="tn-menu" role="menu">';
	FOR.forEach(function (l) {
		if (l[3]) { h += '<span class="tn-locked" role="menuitem" aria-disabled="true"><b>' + esc(l[1]) + ' <em>locked</em></b><small>' + esc(l[2]) + "</small></span>"; return; }
		h += '<a role="menuitem" href="' + l[0] + '"' + (l[0] === path ? ' aria-current="page"' : "") + "><b>" + esc(l[1]) + "</b><small>" + esc(l[2]) + "</small></a>";
	});
	h += "</div></div>";
	h += '<a href="index.html#team">Team</a></nav><div class="tn-end" id="tn-end"></div></div>';
	nav.innerHTML = h;

	var rail = document.querySelector(".rail");
	var app = document.querySelector(".app");
	var bar = document.querySelector("header.bar");
	if (!app) return;
	document.body.classList.add("has-topnav");
	app.parentNode.insertBefore(nav, app);
	var mainEl = document.querySelector("main");
	if (mainEl) { if (!mainEl.id) mainEl.id = "main"; mainEl.setAttribute("tabindex", "-1"); var sk = document.createElement("a"); sk.className = "skip"; sk.href = "#" + mainEl.id; sk.textContent = "Skip to content"; document.body.insertBefore(sk, document.body.firstChild); }

	/* keep the working buttons from the old bar (reset, new mission); drop search, shortcut hint, bell and the profile chip. There is no sign-in. */
	var end = nav.querySelector("#tn-end");
	if (bar) {
		["#bNew2", "#bReset2"].forEach(function (s) {
			var b = bar.querySelector(s);
			if (b) { b.classList.add("tn-btn"); end.appendChild(b); }
		});
		var me = bar.querySelector(".me");
		var cta = bar.querySelector(".btn");
		if (cta) { cta.classList.add("tn-cta"); end.appendChild(cta); }
		bar.parentNode.removeChild(bar);
	}
	if (path !== "lab.html" && !end.querySelector(".tn-cta")) {
		var c = document.createElement("a");
		c.className = "btn solid slim tn-cta";
		c.href = "lab.html";
		c.textContent = "Open the Lab";
		end.insertBefore(c, end.firstChild);
	}
	if (rail) rail.parentNode.removeChild(rail);

	var burger = nav.querySelector(".tn-burger");
	burger.addEventListener("click", function () {
		var open = nav.classList.toggle("open");
		burger.setAttribute("aria-expanded", open ? "true" : "false");
	});
	var drop = nav.querySelector(".tn-drop"), dbtn = nav.querySelector(".tn-dbtn");
	function setDrop(on) { drop.classList.toggle("show", on); dbtn.setAttribute("aria-expanded", on ? "true" : "false"); }
	dbtn.addEventListener("click", function (e) { e.stopPropagation(); setDrop(!drop.classList.contains("show")); });
	document.addEventListener("click", function (e) { if (!drop.contains(e.target)) setDrop(false); });
	document.addEventListener("keydown", function (e) { if (e.key === "Escape") setDrop(false); });

	/* on the home page the Home link always goes to the very top, so it can never land mid-page */
	if (path === "index.html") {
		try { if ("scrollRestoration" in history) history.scrollRestoration = "manual"; } catch (e) {}
		nav.querySelector('.tn-links a[href="index.html"]').addEventListener("click", function (e) {
			e.preventDefault();
			window.scrollTo(0, 0);
			history.replaceState(null, "", "index.html");
		});
		if (!location.hash) window.scrollTo(0, 0);
	}
})();
(function () {
	var n = document.querySelector(".topnav");
	if (!n) return;
	function f() { n.classList.toggle("scrolled", window.scrollY > 4); }
	addEventListener("scroll", f, { passive: true });
	f();
})();

(function () {
	var calm = window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
	if (calm || !("IntersectionObserver" in window)) return;
	document.body.classList.add("pg-in");
	var sel = ".pv-card, .pv-acc details, .pv-stats > *, .pv-team > *, .pv-dark > *, .pv-cta, .pv-hero > *, main .card:not(#map-card):not(#iso-card), .persona";
	var items = Array.prototype.slice.call(document.querySelectorAll(sel)).filter(function (el) {
		return !el.closest(".film") && el.getBoundingClientRect().top > window.innerHeight * 0.9;
	});
	var io = new IntersectionObserver(function (es) {
		es.forEach(function (e) { if (e.isIntersecting) { e.target.classList.add("in"); io.unobserve(e.target); } });
	}, { threshold: 0.12 });
	items.forEach(function (el, i) { el.classList.add("rv"); el.style.transitionDelay = (i % 3) * 80 + "ms"; io.observe(el); });
	setTimeout(function () { items.forEach(function (el) { el.classList.add("in"); }); }, 6000);
	document.addEventListener("click", function (e) {
		var a = e.target.closest && e.target.closest("a[href]");
		if (!a || a.target || e.metaKey || e.ctrlKey || e.shiftKey) return;
		var h = a.getAttribute("href");
		if (!h || h.charAt(0) === "#" || /^(https?:|mailto:)/.test(h)) return;
		e.preventDefault(); document.body.classList.add("pg-out");
		setTimeout(function () { location.href = a.href; }, 180);
	});
})();
