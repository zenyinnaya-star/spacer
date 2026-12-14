"""No-hardware dry run of pi/car_client.py against a local Spacer server.

Replaces the Raspberry Pi libraries (gpiod and the PWM files) with stand-ins, runs the REAL car_client main loop,
and checks the safety behaviour: drives when told to go, stops on pause, stops on an obstacle, stops when the
server link is lost, and resumes cleanly. The wheel threads and step-count odometry run for real, on fake coils.

What this does NOT prove: anything about real motors, the servo, the HC-SR04 timing or wiring. The ultrasonic
ranges are scripted here, not measured.

Run from the repo root:  python3 pi/dry_run.py        (needs Node, takes about a minute)
"""
import builtins, importlib.util, json, os, subprocess, sys, tempfile, threading, time, types, urllib.request

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
PORT = 3931
BASE = "http://127.0.0.1:%d" % PORT

# ---- stand-ins for the Pi hardware (installed before car_client is imported) ----
class _Line:
	def request(self, **k): pass
	def set_value(self, v): pass
	def set_values(self, v): pass
	def get_value(self): return 0
	def event_wait(self, **k): return False
	def event_read(self): raise RuntimeError("no hardware")
class _Chip:
	def __init__(self, *a): pass
	def get_line(self, n): return _Line()
	def get_lines(self, ns): return _Line()
fake = types.ModuleType("gpiod")
fake.Chip = _Chip
fake.LINE_REQ_DIR_OUT = fake.LINE_REQ_EV_BOTH_EDGES = 0
fake.LineEvent = types.SimpleNamespace(RISING_EDGE=1, FALLING_EDGE=2)
sys.modules["gpiod"] = fake

_real_open, _real_isdir = builtins.open, os.path.isdir
class _Sink:
	def write(self, s): return len(s)
	def __enter__(self): return self
	def __exit__(self, *a): pass
builtins.open = lambda p, *a, **k: _Sink() if str(p).startswith("/sys/class/pwm") else _real_open(p, *a, **k)
os.path.isdir = lambda p: True if str(p).startswith("/sys/class/pwm") else _real_isdir(p)

spec = importlib.util.spec_from_file_location("car_client", os.path.join(ROOT, "pi", "car_client.py"))
car = importlib.util.module_from_spec(spec)
spec.loader.exec_module(car)

# ---- scripted world ----
world = {"front": 2000}
def fake_scan():
	time.sleep(0.05)
	return [2000, 2000, world["front"], 2000, 2000]  # ANGLES = -60,-30,0,30,60
car.read_ultrasonic = fake_scan
car.SERVER, car.CAR_ID, car.API_KEY, car.BENCH = BASE, "DRY1", "", False
car.PERIOD, car.DRIVE_S, car.RECOVER_S, car.LINK_LOSS_S, car.TIMEOUT = 0.3, 0.6, 0.6, 3.0, 0.5

results = []
def check(name, ok, note=""):
	results.append(ok); print(("PASS  " if ok else "FAIL  ") + name + ((" - " + note) if note else ""))

def post(path, body):
	r = urllib.request.Request(BASE + path, json.dumps(body).encode(), {"Content-Type": "application/json"})
	return json.loads(urllib.request.urlopen(r, timeout=3).read())
def moving(): return car._rate[0] != 0.0 or car._rate[1] != 0.0
def sample(sec):  # True if the motors were commanded to move at any moment
	t = time.time() + sec; m = False
	while time.time() < t:
		m = m or moving(); time.sleep(0.02)
	return m
def wait_for(cond, sec):
	t = time.time() + sec
	while time.time() < t:
		if cond(): return True
		time.sleep(0.05)
	return False

srv = subprocess.Popen(["node", os.path.join(ROOT, "server", "server.js")], cwd=ROOT, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL,
	env={**os.environ, "PORT": str(PORT), "DB_PATH": os.path.join(tempfile.mkdtemp(), "dry.db")})
try:
	for _ in range(60):
		try: urllib.request.urlopen(BASE + "/api/config", timeout=1); break
		except Exception: time.sleep(0.2)
	threading.Thread(target=car.main, daemon=True).start()

	post("/api/mission/command", {"command": "pause"})
	time.sleep(1.5)
	check("held still while the server says pause", not sample(1.5))

	post("/api/mission/command", {"command": "start"})
	check("drives when the server says go", wait_for(moving, 6))
	check("odometry moved the pose", wait_for(lambda: abs(car._pose[0]) + abs(car._pose[1]) + abs(car._pose[2]) > 0.001, 6), "pose=%s" % [round(v, 4) for v in car._pose])
	st = json.loads(urllib.request.urlopen(BASE + "/api/state").read())
	cars = st.get("cars") or st.get("robots") or []
	check("server sees the car", any("DRY1" in json.dumps(c) for c in cars) or "DRY1" in json.dumps(st))

	post("/api/mission/command", {"command": "pause"})
	check("stops after pause", wait_for(lambda: not moving(), 3.0) and not sample(1.0))
	post("/api/mission/command", {"command": "resume"})
	check("resumes after resume", wait_for(moving, 6))

	world["front"] = 60
	hit = wait_for(lambda: not moving(), 3.0)
	check("stops for an obstacle 60 mm ahead", hit)
	world["front"] = 2000
	check("drives again once the way is clear", wait_for(moving, 8))

	car.SERVER = "http://127.0.0.1:1"  # link lost
	check("stops when the server link is lost", wait_for(lambda: not moving(), car.LINK_LOSS_S + 3) and not sample(2.0))
	car.SERVER = BASE
	check("recovers when the link returns", wait_for(moving, 10))
finally:
	car.drive(0, 0); srv.terminate()
print("\n%d of %d checks passed" % (sum(results), len(results)))
sys.exit(0 if all(results) else 1)
