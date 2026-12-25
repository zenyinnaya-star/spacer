"""Spacer car client — ABRA kit hardware edition. Runs on each Raspberry Pi 4 (Ubuntu 24.04).
Same file on both cars; only CAR_ID differs. Edit the config block below, never CLI args.

Hardware per car (2x ABRA PI4B-DEV-KIT, differential drive):
  2x 28BYJ-48 stepper + 2x ULN2003 = left/right drive wheels (plastic/tape wheels on 5mm D-shaft)
  1x SG90 servo pans the HC-SR04 through ANGLES each scan (hardware PWM0 on GPIO12)
  HC-SR04 ECHO through 1k/2k divider (5V->3.33V), TRIG direct 3.3V
  caster: bottle cap / marble. No encoders: odometry = step counting.

Wiring (BCM): stepperL IN1-4 = 17,27,22,5 | stepperR IN1-4 = 6,13,19,26
              HC-SR04 TRIG=23 ECHO=24 | SG90 signal=12 (pin 32)
Pi power: own 5V/3A USB-C. Motors+servo: own 5V rail (PSM-297 or 2A charger), COMMON GROUND with Pi.
config.txt needs: dtparam=audio=off + dtoverlay=pwm,pin=12,func=4 (reboot). Single channel ONLY: pwm-2chan pin2=13 would fight stepperR IN2 on GPIO13 (EBUSY crash).
sysfs PWM needs root or the pwm udev rule (see WORK.md deploy runbook).

Server protocol unchanged (Zabdiel): POST /api/readings, reply {command, target, path}.
Safety layer unchanged: speed cap, obstacle e-stop, stuck recovery, link-loss stop, pause/stop.
BENCH=True runs a hardware self-test (servo sweep, 5 ranges, wheels fwd/back) and exits — no server needed.
"""
import json
import math
import os
import random
import signal
import sys
import threading
import time
import urllib.request

sys.setswitchinterval(0.001)  # default 5ms GIL slice can stall a stepper thread mid-move; 1ms is cheap insurance

# ---------------- config: edit here ----------------
# Each of these can be set from the environment instead of editing the file (so one file works on any network):
#   SPACER_SERVER=http://192.168.1.50:3000  CAR_ID=R2  SPACER_API_KEY=...  SPACER_BENCH=0
SERVER = os.environ.get("SPACER_SERVER", "http://10.0.0.207:3000")  # laptop running `npm start`; use its LAN or hotspot IP
CAR_ID = os.environ.get("CAR_ID", "R1")  # R2 on the second car
API_KEY = os.environ.get("SPACER_API_KEY", "")  # must match server API_KEY env if set
BENCH = os.environ.get("SPACER_BENCH", "1") not in ("0", "false", "no")  # True = hardware self-test then exit; False = full exploration loop

TRIG_PIN = 23  # BCM, HC-SR04 TRIG
ECHO_PIN = 24  # BCM, HC-SR04 ECHO via 1k/2k divider
STEPPER_L = (17, 27, 22, 5)  # BCM, ULN2003 left IN1..IN4
STEPPER_R = (6, 13, 19, 26)  # BCM, ULN2003 right IN1..IN4
PWM_CHIP, PWM_CHAN = 0, 0  # /sys/class/pwm/pwmchip0/pwm0 = GPIO12 (single-channel pwm overlay)
PWM_PERIOD_NS = 20000000  # 50 Hz servo frame

WHEEL_D = 0.06  # m, wheel diameter — CALIBRATE: drive 1 m measured, adjust
TRIM_L, TRIM_R = 1.0, 1.0  # per-wheel rate trim from the 2m L/R drift test (HARDWARE.md step 3): scales commanded rate of the LARGER wheel down so equal commands = equal ground speed; odometry uses actual steps, no double-compensation
TRACK_W = 0.12  # m, wheel contact center-to-center — measure your chassis (3-spin test, HARDWARE.md step 4)
STEPS_PER_REV = 4076  # TRUE half-steps/rev (gearbox 63.68395:1, not nominal 64:1=4096); calibrate per unit
STEP_DELAY = 0.002  # s per half-step at full rate (~500 pps = 2.3 cm/s with 6cm wheels; pull-in ~600, ceiling ~1000)
RAMP_PER_S = 3.3  # rate units/s: 0->full in ~0.3s (stepper pull-in torque needs a ramp; e-stop still snaps to 0)
MAX_SPEED = 0.025  # m/s cap; hardware full rate ~0.023 (6cm wheels, 500pps) so scale caps at 1.0

ANGLES = (-60, -30, 0, 30, 60)  # servo pan angles relative to heading, deg CCW
SERVO_MIN_US, SERVO_MAX_US = 800, 2200  # SOFT limits: full +-60deg fits (833-2167us at 11.11us/deg) with 33us margin to SG90 typical 500-2500 hard stops; bench-calibrate endpoints, never buzz
SERVO_SETTLE = 0.22  # s to let servo reach angle + stop ringing before pinging (30 deg slew 50ms + margin; bench-tune down)
PING_GAP = 0.06  # s between pings (echo decay, no cross-hearing)
MAX_RANGE_MM = 2000
BEAM_DEG = 15  # HC-SR04 cone ~15 deg
ECHO_TIMEOUT = 0.03  # s per edge wait (~5 m round trip cap; genuine no-echo pulse is 38ms so timeout returns MAX_RANGE first — correct)

PERIOD = 1.2  # s MINIMUM cycle time; real sweep is ~1.4-1.7s (5x settle+ping) so loop usually never sleeps — that's fine
DRIVE_S = 1.0  # s of actual driving per explore cycle (scan ~1.5s stop + drive 1.0s = ~2.5s cadence, ~2.3cm/cycle); obstacle margin: 2.3cm/s x ~3.5s worst reaction = 8cm < STOP_MM 12cm
RECOVER_S = 2.5  # s of EXECUTED back-away (reverse arc ~1.5cm back + ~8deg turn); ran inline, not as a window that expires between cycles
TIMEOUT = 1.0  # HTTP timeout s
MAX_FAILS = 3  # consecutive POST fails before printing; actual stop is wall-time LINK_LOSS_S below
LINK_LOSS_S = 5.0  # s without a successful POST -> stop motors (real cycle ~1.6s: 3 cycles; server lostMs=3000 flickers earlier, that's cosmetic)
STOP_MM = 120  # closer than this in front -> e-stop + back away
SLOW_MM = 300  # slow below this
LOW_BATTERY = 15  # percent; only checked when battery_percent() returns a number (the kit has no gauge, so it returns None and the check is skipped)
STUCK_S = 4.0  # no movement this long while driving -> reverse+turn
STUCK_MOVE_M = 0.008  # m per cycle below which we count as not moving (slow creep 0.92cm/s x 1s drive = 0.92cm clears it; spins count via rotation)
MAX_DISTANCE_M = 200.0  # stop after this far in one run
SOUND = 343.0  # m/s at 20 C

# ---------------- hardware: gpiod + sysfs PWM ----------------
import gpiod  # python3-libgpiod v1.6.3 (apt, system python3 ONLY); kernel edge timestamps .sec/.nsec = CLOCK_MONOTONIC ns

_chip = gpiod.Chip("gpiochip0")
_trig = _chip.get_line(TRIG_PIN)
_trig.request(consumer="spacer-trig", type=gpiod.LINE_REQ_DIR_OUT, default_val=0)
_echo = _chip.get_line(ECHO_PIN)
_echo.request(consumer="spacer-echo", type=gpiod.LINE_REQ_EV_BOTH_EDGES)
_coil_l = _chip.get_lines(list(STEPPER_L))
_coil_l.request(consumer="spacer-stepL", type=gpiod.LINE_REQ_DIR_OUT, default_vals=[0, 0, 0, 0])
_coil_r = _chip.get_lines(list(STEPPER_R))
_coil_r.request(consumer="spacer-stepR", type=gpiod.LINE_REQ_DIR_OUT, default_vals=[0, 0, 0, 0])
_HALF = ((1, 0, 0, 0), (1, 1, 0, 0), (0, 1, 0, 0), (0, 1, 1, 0), (0, 0, 1, 0), (0, 0, 1, 1), (0, 0, 0, 1), (1, 0, 0, 1))
_M_PER_STEP = math.pi * WHEEL_D / STEPS_PER_REV
_HW_FULL_SPEED = math.pi * WHEEL_D / (STEPS_PER_REV * STEP_DELAY)  # m/s at drive value 1.0 (~0.023 with 6cm wheels)
_SPEED_SCALE = min(1.0, MAX_SPEED / _HW_FULL_SPEED)  # follow()'s 1.0 -> MAX_SPEED m/s, never above hardware full rate

_pwm_base = f"/sys/class/pwm/pwmchip{PWM_CHIP}"
if not os.path.isdir(f"{_pwm_base}/pwm{PWM_CHAN}"):
	open(f"{_pwm_base}/export", "w").write(str(PWM_CHAN))  # EBUSY-safe: only export when absent; permission errors crash loud
	time.sleep(0.05)  # let udev apply group perms on the freshly exported pwm0
open(f"{_pwm_base}/pwm{PWM_CHAN}/enable", "w").write("0")  # disable first: polarity is only writable while disabled, and a crashed prior run may have left it enabled
open(f"{_pwm_base}/pwm{PWM_CHAN}/polarity", "w").write("normal")  # servo needs normal (high for duty, then low)
open(f"{_pwm_base}/pwm{PWM_CHAN}/period", "w").write(str(PWM_PERIOD_NS))  # period BEFORE duty (duty must stay <= period)
open(f"{_pwm_base}/pwm{PWM_CHAN}/duty_cycle", "w").write(str(1500000))  # center BEFORE enable (duty 0 = invalid servo pulse)
open(f"{_pwm_base}/pwm{PWM_CHAN}/enable", "w").write("1")


def _pwm_write_us(us):
	open(f"{_pwm_base}/pwm{PWM_CHAN}/duty_cycle", "w").write(str(int(us * 1000)))


def steer(deg):
	"""Pan servo to deg relative to straight ahead (0 = forward, + = CCW/left)."""
	deg = max(-90, min(90, deg))
	us = 1500 + deg * (1000 / 90)  # 11.11 us/deg over 0.5-2.5ms=180deg (common SG90 clone); narrow 1-2ms units are 5.56us/deg — bench-calibrate, reported angles must match physical
	_pwm_write_us(max(SERVO_MIN_US, min(SERVO_MAX_US, us)))


def ping_mm():
	"""One HC-SR04 reading in mm, or MAX_RANGE_MM when no echo. libgpiod v1: event_wait(sec=,nsec=), LineEvent.sec/.nsec, CLOCK_MONOTONIC."""
	t_drain = time.monotonic()
	while _echo.get_value() == 1:  # drain stale high from previous ping (clones hold up to 200ms)
		if time.monotonic() - t_drain > 0.25:
			return MAX_RANGE_MM
		time.sleep(0.0005)
	while _echo.event_wait(sec=0, nsec=0):  # flush queued edges so rise/fall belong to THIS ping
		_echo.event_read()
	t_ns = time.monotonic_ns()  # kernel event stamps are same CLOCK_MONOTONIC domain — filter stale edges by time
	_trig.set_value(1)
	time.sleep(0.00001)  # 10 us trig pulse (Python yields ~50-90us, harmless)
	_trig.set_value(0)
	deadline = time.monotonic() + ECHO_TIMEOUT
	rise_ns = None
	while time.monotonic() < deadline:  # rising edge; skip any queued pre-trigger events (kernel FIFO is 16 deep)
		if _echo.event_wait(sec=0, nsec=2000000):
			ev = _echo.event_read()
			ns = ev.sec * 1000000000 + ev.nsec
			if ev.type == gpiod.LineEvent.RISING_EDGE and ns >= t_ns:
				rise_ns = ns
				break
	if rise_ns is None:
		return MAX_RANGE_MM
	deadline = time.monotonic() + ECHO_TIMEOUT
	while time.monotonic() < deadline:  # falling edge after the rise
		if _echo.event_wait(sec=0, nsec=2000000):
			ev = _echo.event_read()
			ns = ev.sec * 1000000000 + ev.nsec
			if ev.type == gpiod.LineEvent.FALLING_EDGE and ns > rise_ns:
				return min(MAX_RANGE_MM, round((ns - rise_ns) * 1e-9 * SOUND / 2 * 1000))
	return MAX_RANGE_MM


_scan_rev = False
_last_scan = {}  # previous scan's ranges per angle, for the temporal cross-talk guard


def read_ultrasonic():
	"""Distances mm, one per ANGLES: serpentine pan (no 120 deg wrap), settle, ping. PWM stays enabled (~10 mA hold keeps sensor rigid while driving)."""
	global _scan_rev
	_scan_rev = not _scan_rev
	order = list(ANGLES)[::-1] if _scan_rev else list(ANGLES)
	res = {}
	for a in order:
		steer(a)
		time.sleep(SERVO_SETTLE)
		d = ping_mm()
		prev = _last_scan.get(a)
		if prev is not None and d < prev - 500:  # same angle jumped >0.5m closer in one ~1.6s cycle (car moves <=4cm): likely foreign echo -> confirm
			time.sleep(PING_GAP)
			d2 = ping_mm()
			if abs(d - d2) > 100:
				d = max(d, d2)  # disagreement -> farther reading (false-short echoes draw phantom walls + trigger false e-stops)
		res[a] = d
		time.sleep(PING_GAP)
	_last_scan.clear()
	_last_scan.update(res)
	return [res[a] for a in ANGLES]  # server contract: distances aligned to ANGLES order regardless of sweep direction


# ---------------- differential drive: two stepper threads + step-count odometry ----------------
_pose = [0.0, 0.0, 0.0]  # x m, y m, theta rad (CCW from +X)
_pose_lock = threading.Lock()
_rate = [0.0, 0.0]  # target signed rates, -1..1 as fraction of full step rate
_effective = [0.0, 0.0]  # ramped actual rates the wheel threads step at (0->full in ~0.3s; pull-in torque needs the ramp)
_rate_lock = threading.Lock()
_coil_locks = (threading.Lock(), threading.Lock())  # serialize drive() e-stop writes vs wheel-thread step writes
_steps_done = [0, 0]  # cumulative signed half-steps per wheel
_steps_lock = threading.Lock()


def _wheel(idx, coils):
	phase = 0
	next_t = time.monotonic()
	last_ramp = time.monotonic()
	while True:
		now = time.monotonic()
		with _rate_lock:
			target = _rate[idx]
			cur = _effective[idx]
			if target == 0.0 or (cur != 0.0 and (target > 0) != (cur > 0)):
				cur = 0.0  # stop or reversal: snap to rest, re-ramp (pull-in torque limit)
			elif abs(target) > abs(cur):
				cur = math.copysign(min(abs(target), abs(cur) + RAMP_PER_S * (now - last_ramp)), target)  # WALL-TIME ramp: 0->full ~0.3s regardless of step rate
			else:
				cur = target  # decel instant (safe); only accel needs the ramp
			_effective[idx] = cur
		last_ramp = now
		if cur == 0.0:
			with _coil_locks[idx]:
				coils.set_values([0, 0, 0, 0])  # de-energize: no heat, no hold when idle
			next_t = time.monotonic()
			time.sleep(0.005)
			continue
		dirn = 1 if cur > 0 else -1
		phase = (phase + dirn) % 8
		with _coil_locks[idx]:
			with _rate_lock:
				still = _rate[idx] != 0.0
			if still:
				coils.set_values(list(_HALF[phase]))
		if still:
			with _steps_lock:
				_steps_done[idx] += dirn
		next_t += STEP_DELAY / min(1.0, abs(cur))
		dt = next_t - time.monotonic()
		if dt > 0:
			time.sleep(min(dt, 0.02))  # cap sleep so ramp re-evaluates ~50x/s even at crawl rates
		else:
			next_t = time.monotonic()  # fell behind (load/jitter): skip catch-up, odometry counts only real steps


threading.Thread(target=_wheel, args=(0, _coil_l), daemon=True).start()
threading.Thread(target=_wheel, args=(1, _coil_r), daemon=True).start()


def drive(left, right):
	"""Set wheel speeds -1..1 each. drive(0,0) stops and de-energizes NOW (e-stop must not wait a step). Idempotent. TRIM scales the larger wheel down so equal commands = equal ground speed."""
	l = max(-1.0, min(1.0, left)) * TRIM_L
	r = max(-1.0, min(1.0, right)) * TRIM_R
	with _coil_locks[0]:
		with _rate_lock:
			_rate[0] = l
		if l == 0.0:
			_coil_l.set_values([0, 0, 0, 0])
	with _coil_locks[1]:
		with _rate_lock:
			_rate[1] = r
		if r == 0.0:
			_coil_r.set_values([0, 0, 0, 0])


def get_pose():
	"""(x, y, theta) from step-count differential odometry, EXACT constant-curvature arc. +X right, +Y up, theta CCW wrapped to (-pi, pi]."""
	with _steps_lock:
		sl, sr = _steps_done
		_steps_done[0] = 0
		_steps_done[1] = 0
	with _pose_lock:
		x, y, th = _pose
		dl, dr = sl * _M_PER_STEP, sr * _M_PER_STEP  # steps already reflect TRIM via drive(); true diameter here, no double-compensation
		ds = (dl + dr) / 2
		dth = (dr - dl) / TRACK_W
		if abs(dth) < 1e-9:
			x += ds * math.cos(th)
			y += ds * math.sin(th)
		else:
			r = ds / dth  # arc radius; spin-in-place ds=0 -> x,y unchanged, only heading moves
			x += r * (math.sin(th + dth) - math.sin(th))
			y += r * (math.cos(th) - math.cos(th + dth))
		th_new = math.atan2(math.sin(th + dth), math.cos(th + dth))  # wrap to (-pi, pi]
		_pose[0], _pose[1], _pose[2] = x, y, th_new
	return x, y, th_new


def battery_percent():
	"""None = no gauge fitted. Do not invent a number: the dashboard shows a dash and the low-battery stop is skipped.
	If you add an ADC (e.g. ADS1115 on a voltage divider), return a 0-100 value here and the stop starts working."""
	return None


# ---------------- driving (Zabdiel's follow + spin hysteresis) ----------------
def wrap(a):
	return (a + math.pi) % (2 * math.pi) - math.pi


_spinning = False  # hysteresis: enter spin at |err|>0.6, exit at <0.3 (no chatter at the boundary)


def follow(pose, path, front_mm):
	"""Return (left, right) toward the next waypoint, slowing near obstacles."""
	global _spinning
	x, y, th = pose
	while len(path) > 1 and math.hypot(path[0]["x"] - x, path[0]["y"] - y) < 0.08:
		path.pop(0)
	if not path:
		_spinning = False
		return 0.0, 0.0
	wp = path[0]
	err = wrap(math.atan2(wp["y"] - y, wp["x"] - x) - th)
	speed = 1.0 if front_mm > SLOW_MM else 0.4
	turn = max(-1.0, min(1.0, err * 1.5))
	if abs(err) > 0.6 or (_spinning and abs(err) > 0.3):  # mostly pointing the wrong way: spin on the spot (differential can)
		_spinning = True
		sign = 1.0 if err > 0 else -1.0
		return -0.5 * sign, 0.5 * sign
	_spinning = False
	return max(-1.0, min(1.0, speed - 0.5 * turn)), max(-1.0, min(1.0, speed + 0.5 * turn))


def post_reading(body):
	req = urllib.request.Request(SERVER + "/api/readings", json.dumps(body).encode(), {"Content-Type": "application/json"})
	if API_KEY:
		req.add_header("x-api-key", API_KEY)
	with urllib.request.urlopen(req, timeout=TIMEOUT) as r:
		return json.loads(r.read())


def main():
	fails, command, path, driven, last_pose = 0, "go", [], 0.0, None
	still_since, recover_until = None, 0.0
	last_ok = time.time()  # wall-time of last successful POST
	last_th, last_cmd = 0.0, (0.0, 0.0)  # for rotation-aware stuck detection
	status = "idle"
	while True:
		t0 = time.time()
		drive(0, 0)  # STOP-AND-SCAN: all 5 ranges measured from one pose (no motion smear)
		pose = get_pose()
		dists = read_ultrasonic()
		front = min([d for a, d in zip(ANGLES, dists) if abs(a) <= 30] or [MAX_RANGE_MM])
		battery = battery_percent()
		if last_pose:
			driven += math.hypot(pose[0] - last_pose[0], pose[1] - last_pose[1])
		body = {"car_id": CAR_ID, "timestamp": t0, "status": status, "battery": battery, "pose": {"x": pose[0], "y": pose[1], "theta": pose[2]}, "ultrasonic": {"angles_deg": list(ANGLES), "distances_mm": dists, "max_range_mm": MAX_RANGE_MM, "beam_deg": BEAM_DEG}}
		try:
			reply = post_reading(body)
			fails, command = 0, reply.get("command", "go")
			last_ok = time.time()
			t = reply.get("target")
			path = [t] if t else (list(reply.get("path") or []))
		except (OSError, ValueError) as e:
			fails += 1
			command = "pause"
			if fails == MAX_FAILS:
				print("server unreachable, stopping:", e)
		# ---- safety layer: any of these stops the motors ----
		reason = None
		if time.time() - last_ok > LINK_LOSS_S:  # wall-time link loss, not fail count (real cycle ~1.6s, not PERIOD)
			reason = "server unreachable"
		elif command != "go":
			reason = "server says " + command
		elif battery is not None and battery < LOW_BATTERY:
			reason = "low battery"
		elif driven > MAX_DISTANCE_M:
			reason = "max distance reached"
		elif front < STOP_MM and time.time() > recover_until:
			reason = "obstacle"
		if reason and reason != "obstacle":
			drive(0, 0)
			status = "stopped"
			recover_until = 0.0  # a hard stop cancels any pending back-away so it can't resume blind after link/command recovery
			last_cmd = (0.0, 0.0)
		elif time.time() < recover_until:  # stuck recovery / obstacle back-away: reverse + turn for RECOVER_S of ACTUAL driving
			drive(-0.4, -0.1)
			status = "recovering"
			last_cmd = (-0.4, -0.1)
			time.sleep(RECOVER_S)  # execute the back-away HERE (windows checked once/cycle would expire before next eval); then rescan fresh
			drive(0, 0)
			recover_until = 0.0
		elif reason == "obstacle":
			drive(0, 0)
			status = "blocked"
			recover_until = time.time() + 1.0  # armed now; next cycle's recovery branch executes the full RECOVER_S back-away
		elif not path:
			drive(0, 0)
			status = "complete" if command == "go" else "idle"  # server returns null target only when no frontier remains
			last_cmd = (0.0, 0.0)
		else:
			status = "exploring"
			dth = abs(wrap(pose[2] - last_th))
			moved = last_pose is None or math.hypot(pose[0] - last_pose[0], pose[1] - last_pose[1]) > STUCK_MOVE_M or dth > 0.05  # rotation counts as motion (spins translate zero)
			if moved or last_cmd == (0.0, 0.0):
				still_since = None
			elif still_since is None:
				still_since = time.time()
			elif time.time() - still_since > STUCK_S:
				recover_until, still_since = time.time() + 1.0, None
			left, right = follow(pose, path, front)
			left, right = left * _SPEED_SCALE, right * _SPEED_SCALE
			drive(left, right)
			last_cmd = (left, right)
			time.sleep(DRIVE_S)  # drive segment AFTER the decision: scan-stop-drive-scan; without this the next loop's stop cancels the command instantly
		last_pose, last_th = pose, pose[2]
		time.sleep(max(0, PERIOD - (time.time() - t0)) + random.uniform(0, 0.1))  # jitter breaks two-car cadence phase-lock (cross-talk)


def bench():
	"""Hardware self-test: servo sweep, 5 ranges, wheels fwd/back. No server needed."""
	print("bench: servo sweep", ANGLES)
	for a in ANGLES:
		steer(a)
		time.sleep(0.4)
		print("servo at", a)
	steer(0)
	time.sleep(0.4)
	print("bench: 5 ranges (mm) + cycle time")
	t0 = time.monotonic()
	for d in read_ultrasonic():
		print(" range:", d)
	print(" scan cycle s:", round(time.monotonic() - t0, 3), "(target ~1.2-1.7; drives PERIOD/MAX_FAILS margin)")
	print("bench: wheels fwd 1/4 rev, back 1/4 rev (+0.4s ramp allowance each)")
	drive(0.5, 0.5)
	time.sleep(STEPS_PER_REV / 4 * STEP_DELAY / 0.5 + 0.4)
	drive(0, 0)
	time.sleep(0.5)
	drive(-0.5, -0.5)
	time.sleep(STEPS_PER_REV / 4 * STEP_DELAY / 0.5 + 0.4)
	drive(0, 0)
	print("bench: pose after fwd+back (should be ~0,0,0):", get_pose())
	print("BENCH DONE")


if __name__ == "__main__":
	signal.signal(signal.SIGTERM, lambda *_: sys.exit(0))  # systemd stop must run the finally (de-energize coils) — default SIGTERM skips it and coils hold ~200mA/phase heating
	try:
		bench() if BENCH else main()
	finally:
		drive(0, 0)
		_pwm_write_us(1500000)
		time.sleep(0.3)
		open(f"{_pwm_base}/pwm{PWM_CHAN}/enable", "w").write("0")
