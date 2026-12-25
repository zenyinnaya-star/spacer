"""
Spacers: one-page PDF report from a map.json saved in the Mapping Lab.
  python3 make_report.py map.json spacers_report.pdf
Needs: pip install matplotlib
"""
import json, sys, datetime
import matplotlib
matplotlib.use("Agg")
import matplotlib.pyplot as plt
from matplotlib.patches import Rectangle

src = sys.argv[1] if len(sys.argv) > 1 else "map.json"
dst = sys.argv[2] if len(sys.argv) > 2 else "spacers_report.pdf"
m = json.load(open(src))
cs, W, H = m["cell_size"], m["width"], m["height"]
grid, heights = m["grid"], m["heights"]
st, rt = m.get("stats", {}), m.get("routes")

fig = plt.figure(figsize=(8.5, 11))
fig.text(0.07, 0.95, "Spacers indoor mapping report", fontsize=20, fontweight="bold")
fig.text(0.07, 0.925, "Camera-free multi-robot mapping  |  " + datetime.date.today().isoformat() + "  |  simulated data",
         fontsize=9, color="#566872")

ax = fig.add_axes([0.07, 0.50, 0.86, 0.40])
ax.set_xlim(0, W * cs); ax.set_ylim(H * cs, 0); ax.set_aspect("equal"); ax.axis("off")
for r in range(H):
    for c in range(W):
        ch = grid[r][c]
        h = heights[r][c]
        if ch == "#":
            t = 0.55 if h is None else min(1.0, h / 2.5)
            col = "#9aa8af" if h is None else (0.65 - 0.45 * t, 0.78 - 0.45 * t, 0.85 - 0.42 * t)
        elif ch == ".":
            col = "#f4f7f8"
        else:
            col = "#c3ced4"
        ax.add_patch(Rectangle((c * cs, r * cs), cs, cs, facecolor=col, edgecolor="#d9e1e5", linewidth=0.3))
if rt:
    for key, color in (("r1", "#1f6feb"), ("r2", "#e8590c")):
        pts = rt[key]["path"]
        ax.plot([p[0] for p in pts], [p[1] for p in pts], color=color, linewidth=1.6, label=key.upper())
    for i, s in enumerate(m.get("stops", [])):
        ax.text((s[0] + .5) * cs, (s[1] + .5) * cs, chr(65 + i), ha="center", va="center", fontsize=8, color="white",
                bbox=dict(boxstyle="circle,pad=0.25", fc="#14212a", ec="none"))
    d = m.get("depot", [1, 4])
    ax.text((d[0] + .5) * cs, (d[1] + .5) * cs, "D", ha="center", va="center", fontsize=8, color="white",
            bbox=dict(boxstyle="square,pad=0.25", fc="#1a8f55", ec="none"))
    ax.legend(loc="lower right", fontsize=8, frameon=False)

meas = sum(1 for row in heights for v in row if v is not None)
walls = sum(r.count("#") for r in grid)
lines = [
    ("Floor mapped", f"{round(st.get('coverage', 0) * 100)}%"),
    ("Mission time", f"{st.get('time_s', 0):.0f} s"),
    ("Wall height measured by drone", f"{meas} of {walls} wall cells  ({st.get('drone_source', 'n/a')})"),
]
if rt:
    lines += [
        ("One robot, all stops", f"{rt['single']['m']:.1f} m, {rt['single']['t']:.0f} s"),
        ("Two robots, longest route", f"{rt['finish_time_s']:.0f} s"),
        ("Time saved with two robots", f"{round(rt['time_saved'] * 100)}%"),
        ("R1 route", f"{rt['r1']['m']:.1f} m   stops {' '.join(rt['r1']['order']) or '-'}"),
        ("R2 route", f"{rt['r2']['m']:.1f} m   stops {' '.join(rt['r2']['order']) or '-'}"),
    ]
sv = m.get("savings")
if sv:
    a = sv["assumptions"]
    lines += [("Estimated saving per year", f"${sv['per_year']:,}  (mapping ${sv['mapping_per_year']:,}, delivery ${sv['delivery_per_year']:,})"),
              ("System cost / payback", f"${sv['system_cost']:,}  /  {sv['payback_months']} months" if sv['payback_months'] is not None else "n/a"),
              ("Assumed", f"{a['sites']:.0f} sites x {a['area_m2']:.0f} m2, {a['remaps_per_year']:.0f} re-maps/yr, ${a['labour_per_hour']:.0f}/h labour")]
y = 0.46
fig.text(0.07, y, "Results", fontsize=13, fontweight="bold"); y -= 0.035
for k, v in lines:
    fig.text(0.07, y, k, fontsize=10, color="#566872"); fig.text(0.50, y, v, fontsize=10, fontweight="bold"); y -= 0.03
y -= 0.02
fig.text(0.07, y, "Method", fontsize=13, fontweight="bold"); y -= 0.03
for t in ("Occupancy grid built from LiDAR rays (log-odds), shared by both cars.",
          "Frontier exploration assigns each car the nearest unexplored boundary.",
          "Drone adds a height per cell; unmeasured walls are drawn at an assumed 2.5 m (grey).",
          f"Routes are shortest paths over mapped floor cells at {rt['speed_mps'] if rt else 1.3} m/s."):
    fig.text(0.07, y, "- " + t, fontsize=9); y -= 0.024
fig.savefig(dst)
print("wrote", dst)
