/* Phone walk: step counting and dead reckoning. Works in the browser and in Node (for tests). */
(function (root) {
	"use strict";
	function StepTracker(opt) {
		opt = opt || {};
		this.stepLen = opt.stepLen || 0.7; // metres, adjustable
		this.minGap = opt.minGap || 300; // ms between steps
		this.thresh = opt.thresh || 1.6; // m/s^2 above the running average
		this.avg = 9.81;
		this.prev = 0;
		this.prev2 = 0;
		this.lastStep = -1e9;
		this.steps = 0;
		this.x = 0;
		this.y = 0;
		this.heading = 0; // compass degrees, 0 = north, clockwise
		this.path = [[0, 0]];
	}
	StepTracker.prototype.setHeading = function (deg) {
		if (Number.isFinite(deg)) this.heading = ((deg % 360) + 360) % 360;
	};
	// theta in the project's convention: radians, 0 = +X (east), counter-clockwise
	StepTracker.prototype.theta = function () {
		return ((90 - this.heading) * Math.PI) / 180;
	};
	// feed acceleration including gravity (m/s^2) with a time in ms. Returns true when a step was counted.
	StepTracker.prototype.accel = function (ax, ay, az, t) {
		const m = Math.sqrt(ax * ax + ay * ay + az * az);
		this.avg += 0.02 * (m - this.avg);
		const d = m - this.avg;
		let step = false;
		// peak: the previous sample was above the threshold and higher than both neighbours
		if (this.prev > this.thresh && this.prev >= this.prev2 && this.prev > d && t - this.lastStep >= this.minGap) {
			this.lastStep = t;
			this.stepOnce();
			step = true;
		}
		this.prev2 = this.prev;
		this.prev = d;
		return step;
	};
	StepTracker.prototype.stepOnce = function () {
		const th = this.theta();
		this.x += this.stepLen * Math.cos(th);
		this.y += this.stepLen * Math.sin(th);
		this.steps++;
		this.path.push([this.x, this.y]);
	};
	StepTracker.prototype.pose = function () {
		return { x: +this.x.toFixed(3), y: +this.y.toFixed(3), theta: +this.theta().toFixed(4) };
	};
	StepTracker.prototype.distance = function () {
		return this.steps * this.stepLen;
	};
	root.StepTracker = StepTracker;
	if (typeof module !== "undefined" && module.exports) module.exports = { StepTracker };
})(typeof window !== "undefined" ? window : globalThis);
