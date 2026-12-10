/* Scroll animations for the landing page. Plain JS, no libraries. */
(function () {
	var doc = document.documentElement;
	var reduce = window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
	var $ = function (s, r) {
		return (r || document).querySelector(s);
	};
	var $$ = function (s, r) {
		return Array.prototype.slice.call((r || document).querySelectorAll(s));
	};
	var clamp = function (v, a, b) {
		return Math.min(b, Math.max(a, v));
	};
	if (reduce) {
		doc.classList.add("still");
	} else {
		doc.classList.add("anim");
	}

	/* 1. scroll-scrubbed film in the hero */
	var film = $(".film");
	if (film) {
		var video = $("video", film),
			stage = $(".stage", film),
			caps = $$(".cap", film),
			copy = $(".copy", film);
		var bar = $(".film-bar i", film),
			target = 0,
			cur = 0,
			ready = false,
			hasVideo = !!video;
		if (video) {
			video.muted = true;
			video.pause();
			video.addEventListener("loadedmetadata", function () {
				ready = true;
			});
			var srcs = $$("source", video),
				lastSrc = srcs.length ? srcs[srcs.length - 1] : video;
			lastSrc.addEventListener("error", function () {
				video.style.display = "none";
				hasVideo = false;
			});
			if (video.readyState >= 1) ready = true;
		}
		var progress = function () {
			var r = film.getBoundingClientRect(),
				total = film.offsetHeight - window.innerHeight;
			return clamp(-r.top / Math.max(1, total), 0, 1);
		};
		var paint = function (p) {
			if (bar) bar.style.transform = "scaleX(" + p + ")";
			if (copy) {
				var fa = 1 - clamp((p - 0.1) / 0.16, 0, 1);
				copy.style.opacity = String(fa);
				copy.style.transform = "translateY(calc(-50% + " + -p * 80 + "px))";
				copy.style.pointerEvents = fa < 0.2 ? "none" : "";
			}
			caps.forEach(function (el) {
				var f = parseFloat(el.dataset.from),
					t = parseFloat(el.dataset.to);
				var inA = clamp((p - f) / 0.08, 0, 1),
					outA = clamp((t - p) / 0.08, 0, 1),
					a = Math.min(inA, outA);
				el.style.opacity = String(a);
				el.style.transform = "translateY(" + (1 - a) * 24 + "px)";
			});
			if (stage) stage.style.setProperty("--zoom", String(1 + p * 0.12));
			var hint = $(".hint", film);
			if (hint) hint.style.opacity = String(1 - clamp(p / 0.08, 0, 1));
		};
		var tick = function () {
			target = progress();
			cur += (target - cur) * 0.14;
			if (Math.abs(target - cur) < 0.0004) cur = target;
			paint(cur);
			if (window.__heroPaint) window.__heroPaint(cur);
			if (hasVideo && ready && video.duration) {
				var t = cur * (video.duration - 0.05);
				if (Math.abs(video.currentTime - t) > 0.02) {
					try {
						video.currentTime = t;
					} catch (e) {}
				}
			}
			requestAnimationFrame(tick);
		};
		if (reduce) {
			paint(0.1);
			caps.forEach(function (c) {
				c.style.opacity = c.dataset.from === "0.12" ? "1" : "0";
			});
		} else requestAnimationFrame(tick);
	}

	/* 2. reveal on scroll */
	var rev = $$(".reveal");
	if (!reduce && "IntersectionObserver" in window) {
		var io = new IntersectionObserver(
			function (es) {
				es.forEach(function (e) {
					if (!e.isIntersecting) return;
					var el = e.target,
						sibs = el.parentNode ? $$(".reveal", el.parentNode) : [el];
					el.style.transitionDelay = (Math.max(0, sibs.indexOf(el)) % 4) * 70 + "ms";
					el.classList.add("in");
					io.unobserve(el);
				});
			},
			{ rootMargin: "0px 0px -8% 0px", threshold: 0.08 }
		);
		rev.forEach(function (el) {
			io.observe(el);
		});
	} else {
		rev.forEach(function (el) {
			el.classList.add("in");
		});
	}

	/* 3. pipeline steps light up one after another, diagram draws, numbers count up */
	function once(sel, fn) {
		var els = $$(sel);
		if (!els.length) return;
		if (reduce || !("IntersectionObserver" in window)) {
			els.forEach(function (e) {
				fn(e, true);
			});
			return;
		}
		var o = new IntersectionObserver(
			function (es) {
				es.forEach(function (e) {
					if (e.isIntersecting) {
						fn(e.target, false);
						o.unobserve(e.target);
					}
				});
			},
			{ threshold: 0.35 }
		);
		els.forEach(function (e) {
			o.observe(e);
		});
	}
	once(".steps", function (ol, instant) {
		$$("li", ol).forEach(function (li, i) {
			setTimeout(
				function () {
					li.classList.add("lit");
				},
				instant ? 0 : 180 * i
			);
		});
	});
	once(".diagram", function (d) {
		d.classList.add("draw");
	});
	once(".nums", function (box, instant) {
		$$("strong", box).forEach(function (s) {
			var raw = s.textContent,
				m = raw.match(/-?\d+(\.\d+)?/);
			if (!m || instant) return;
			var end = parseFloat(m[0]),
				pre = raw.slice(0, m.index),
				post = raw.slice(m.index + m[0].length),
				t0 = performance.now(),
				dur = 1100;
			(function step(now) {
				var k = clamp((now - t0) / dur, 0, 1),
					e = 1 - Math.pow(1 - k, 3);
				s.textContent = pre + Math.round(end * e) + post;
				if (k < 1) requestAnimationFrame(step);
				else s.textContent = raw;
			})(t0);
		});
	});

	/* 4. page progress bar and rail scroll-spy */
	var pbar = $(".page-bar i");
	var links = $$(".rail nav a").filter(function (a) {
		return a.getAttribute("href").indexOf("#") > -1;
	});
	var secs = links.map(function (a) {
		return document.getElementById(a.getAttribute("href").split("#")[1]);
	});
	var ticking = false;
	function onScroll() {
		if (ticking) return;
		ticking = true;
		requestAnimationFrame(function () {
			ticking = false;
			var h = doc.scrollHeight - window.innerHeight;
			if (pbar) pbar.style.transform = "scaleX(" + (h > 0 ? window.scrollY / h : 0) + ")";
			var mid = window.innerHeight * 0.4,
				active = -1;
			secs.forEach(function (s, i) {
				if (s && s.getBoundingClientRect().top < mid) active = i;
			});
			links.forEach(function (a, i) {
				a.classList.toggle("spy", i === active);
			});
		});
	}
	window.addEventListener("scroll", onScroll, { passive: true });
	onScroll();
})();
