"""Generates the Spacer SVG art into public/assets/art. Run: python3 tools/gen_art.py"""
import os

OUT = os.path.join(os.path.dirname(__file__), "..", "public", "assets", "art")
CARS = {"r1": ("R1", "#62E0A4", "#2E9E6B", "#C9FFE5"), "r2": ("R2", "#FF8F4F", "#C75A1B", "#FFD9BF")}
BG, INK, MUTED = "#120D0A", "#F5EDE4", "#A59585"


def defs(k, hi, lo, glow):
	return f'''<defs>
<linearGradient id="body{k}" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="{hi}"/><stop offset="1" stop-color="{lo}"/></linearGradient>
<linearGradient id="deck{k}" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#2A1E16"/><stop offset="1" stop-color="#1A130F"/></linearGradient>
<radialGradient id="eye{k}" cx=".4" cy=".35" r=".8"><stop offset="0" stop-color="#6F665C"/><stop offset=".55" stop-color="#2B241E"/><stop offset="1" stop-color="#0F0B08"/></radialGradient>
<radialGradient id="led{k}"><stop offset="0" stop-color="{glow}"/><stop offset="1" stop-color="{hi}" stop-opacity="0"/></radialGradient>
<filter id="sh{k}" x="-30%" y="-30%" width="160%" height="160%"><feGaussianBlur stdDeviation="7"/></filter>
</defs>'''


def top_car(k, label, hi, lo, glow, ox=0, oy=0, scale=1.0, rot=0, shadow=True):
	"""Top-down car facing UP, drawn in a 160 x 240 box. Returns a <g>."""
	wheels = "".join(f'<g><rect x="{x}" y="{y}" width="24" height="52" rx="8" fill="#0F0B08"/><rect x="{x+4}" y="{y+5}" width="16" height="42" rx="5" fill="#1B1511"/>' + "".join(f'<rect x="{x+5}" y="{y+9+j*9}" width="14" height="3" rx="1.5" fill="#2E251D"/>' for j in range(4)) + '</g>' for x, y in ((8, 40), (128, 40), (8, 156), (128, 156)))
	gpio = "".join(f'<circle cx="{54+i*4.2}" cy="82" r="1.1" fill="#E8DCCE"/><circle cx="{54+i*4.2}" cy="86" r="1.1" fill="#E8DCCE"/>' for i in range(14))
	shadow_g = f'<ellipse cx="80" cy="132" rx="62" ry="112" fill="#000" opacity=".5" filter="url(#sh{k})"/>' if shadow else ""
	return f'''<g transform="translate({ox} {oy}) rotate({rot} {80*scale} {120*scale}) scale({scale})">
{shadow_g}
{wheels}
<rect x="26" y="18" width="108" height="206" rx="26" fill="url(#body{k})"/>
<rect x="26" y="18" width="108" height="206" rx="26" fill="none" stroke="#fff" stroke-opacity=".28" stroke-width="1.5"/>
<path d="M30 60 Q80 46 130 60" fill="none" stroke="#fff" stroke-opacity=".35" stroke-width="2"/>
<rect x="36" y="30" width="88" height="30" rx="14" fill="url(#deck{k})"/>
<circle cx="58" cy="45" r="12" fill="#0F0B08"/><circle cx="58" cy="45" r="9.5" fill="url(#eye{k})"/><circle cx="58" cy="45" r="4" fill="#0F0B08"/><circle cx="55.5" cy="42.5" r="1.8" fill="#fff" opacity=".7"/>
<circle cx="102" cy="45" r="12" fill="#0F0B08"/><circle cx="102" cy="45" r="9.5" fill="url(#eye{k})"/><circle cx="102" cy="45" r="4" fill="#0F0B08"/><circle cx="99.5" cy="42.5" r="1.8" fill="#fff" opacity=".7"/>
<circle cx="80" cy="45" r="3.2" fill="{hi}"/>
<rect x="19" y="120" width="9" height="16" rx="4" fill="url(#deck{k})"/><circle cx="23.5" cy="128" r="3" fill="#6F665C"/>
<rect x="132" y="120" width="9" height="16" rx="4" fill="url(#deck{k})"/><circle cx="136.5" cy="128" r="3" fill="#6F665C"/>
<rect x="46" y="70" width="68" height="96" rx="7" fill="#1F6B45"/><rect x="46" y="70" width="68" height="96" rx="7" fill="none" stroke="#7FE3B2" stroke-opacity=".5" stroke-width="1.2"/>
{gpio}
<rect x="62" y="96" width="30" height="30" rx="4" fill="#C9CED3"/><rect x="66" y="100" width="22" height="22" rx="3" fill="#8E959C"/>
<rect x="96" y="100" width="12" height="18" rx="2" fill="#0F0B08"/>
<g fill="#D9D2C8"><rect x="50" y="140" width="22" height="22" rx="2"/><rect x="76" y="140" width="22" height="22" rx="2"/></g>
<rect x="102" y="142" width="8" height="14" rx="1.5" fill="#E7B85C"/>
<path d="M52 128 h6 M52 133 h10" stroke="#7FE3B2" stroke-opacity=".6" stroke-width="1.2" stroke-linecap="round"/>
<rect x="40" y="176" width="80" height="38" rx="9" fill="url(#deck{k})"/><rect x="40" y="176" width="80" height="38" rx="9" fill="none" stroke="{hi}" stroke-opacity=".5" stroke-width="1.2"/>
<rect x="48" y="184" width="46" height="22" rx="4" fill="none" stroke="{hi}" stroke-opacity=".35"/><path d="M100 186 l6 10 h-4 l5 10" fill="none" stroke="{hi}" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"/>
<circle cx="112" cy="68" r="9" fill="url(#led{k})"/><circle cx="112" cy="68" r="3" fill="{glow}"/>
<g fill="none" stroke="{glow}" stroke-width="2" stroke-linecap="round" opacity=".9"><path d="M104 168 q10 -10 20 0" /><path d="M99 164 q15 -16 30 0" opacity=".6"/></g>
<circle cx="80" cy="206" r="12" fill="{BG}" opacity=".85"/><text x="80" y="211" text-anchor="middle" font-family="Manrope,Arial,sans-serif" font-weight="800" font-size="13" fill="{glow}">{label}</text>
</g>'''


def write(name, svg):
	with open(os.path.join(OUT, name), "w") as f:
		f.write(svg)


def cone(cx, cy, ang, length, spread, fill, op=0.35, gid="c"):
	import math
	a0, a1 = math.radians(ang - spread / 2), math.radians(ang + spread / 2)
	x0, y0, x1, y1 = cx + length * math.cos(a0), cy + length * math.sin(a0), cx + length * math.cos(a1), cy + length * math.sin(a1)
	arcs = "".join(f'<path d="M{cx+length*f*math.cos(a0):.1f} {cy+length*f*math.sin(a0):.1f} A{length*f:.1f} {length*f:.1f} 0 0 1 {cx+length*f*math.cos(a1):.1f} {cy+length*f*math.sin(a1):.1f}" fill="none" stroke="{fill}" stroke-opacity="{op*1.6/(1+i)}" stroke-width="2"/>' for i, f in enumerate((0.45, 0.7, 1.0)))
	return f'<defs><radialGradient id="{gid}" cx="{cx}" cy="{cy}" r="{length}" gradientUnits="userSpaceOnUse"><stop offset="0" stop-color="{fill}" stop-opacity="{op*1.5}"/><stop offset="1" stop-color="{fill}" stop-opacity="0"/></radialGradient></defs><path d="M{cx} {cy} L{x0:.1f} {y0:.1f} A{length} {length} 0 0 1 {x1:.1f} {y1:.1f} Z" fill="url(#{gid})"/>{arcs}'


for k, (label, hi, lo, glow) in CARS.items():
	# 1. top-down sprite (also drawn on the live map canvas)
	write(f"car-{k}.svg", f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 160 240" width="160" height="240" role="img" aria-label="Car {label}, top view">{defs(k, hi, lo, glow)}{top_car(k, label, hi, lo, glow, shadow=False)}</svg>')
	# 2. side view
	side = f'''<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 320 170" width="320" height="170" role="img" aria-label="Car {label}, side view">{defs(k, hi, lo, glow)}
<ellipse cx="160" cy="150" rx="132" ry="9" fill="#000" opacity=".45" filter="url(#sh{k})"/>
<path d="M34 108 Q34 84 60 80 L112 76 Q124 50 154 48 L206 48 Q232 52 246 78 L276 84 Q292 88 292 108 L292 126 L34 126 Z" fill="url(#body{k})"/>
<path d="M34 108 Q34 84 60 80 L112 76 Q124 50 154 48 L206 48 Q232 52 246 78 L276 84 Q292 88 292 108" fill="none" stroke="#fff" stroke-opacity=".3" stroke-width="1.5"/>
<rect x="128" y="22" width="86" height="34" rx="6" fill="#1F6B45"/><rect x="128" y="22" width="86" height="34" rx="6" fill="none" stroke="#7FE3B2" stroke-opacity=".5"/>
<rect x="138" y="28" width="26" height="22" rx="3" fill="#C9CED3"/><rect x="170" y="30" width="14" height="18" rx="2" fill="#0F0B08"/><rect x="194" y="30" width="14" height="8" rx="1.5" fill="#E7B85C"/>
<path d="M126 50 H214" stroke="#0F0B08" stroke-opacity=".35" stroke-width="3"/>
<path d="M228 22 V4" stroke="#D9D2C8" stroke-width="3" stroke-linecap="round"/><circle cx="228" cy="4" r="4" fill="{glow}"/>
<g fill="none" stroke="{glow}" stroke-width="2" stroke-linecap="round"><path d="M238 10 q8 -8 0 -16" opacity=".9"/><path d="M246 14 q13 -12 0 -24" opacity=".55"/></g>
<rect x="264" y="88" width="30" height="30" rx="9" fill="url(#deck{k})"/><circle cx="279" cy="103" r="10" fill="#0F0B08"/><circle cx="279" cy="103" r="7.5" fill="url(#eye{k})"/><circle cx="279" cy="103" r="3" fill="#0F0B08"/><circle cx="277" cy="101" r="1.4" fill="#fff" opacity=".7"/>
<rect x="104" y="92" width="92" height="24" rx="8" fill="url(#deck{k})"/><path d="M112 104 h56" stroke="{hi}" stroke-opacity=".6" stroke-width="3" stroke-linecap="round"/>
<text x="62" y="110" font-family="Manrope,Arial,sans-serif" font-weight="800" font-size="16" fill="{BG}" opacity=".75">{label}</text>
<g><circle cx="86" cy="128" r="22" fill="#0F0B08"/><circle cx="86" cy="128" r="14" fill="#2A1E16"/><circle cx="86" cy="128" r="5" fill="{hi}"/><path d="M86 114 V142 M72 128 H100" stroke="#0F0B08" stroke-width="2"/></g>
<g><circle cx="244" cy="128" r="22" fill="#0F0B08"/><circle cx="244" cy="128" r="14" fill="#2A1E16"/><circle cx="244" cy="128" r="5" fill="{hi}"/><path d="M244 114 V142 M230 128 H258" stroke="#0F0B08" stroke-width="2"/></g>
</svg>'''
	write(f"car-{k}-side.svg", side)

R1, R2 = (200, 265, -20), (560, 105, 180)


def cones(c, color, gid, lens):
	x, y, h = c
	import math
	ox, oy = x + 34 * math.cos(math.radians(h)), y + 34 * math.sin(math.radians(h))
	return "".join(cone(ox, oy, h + d, L, 22, color, gid=gid + str(i)) for i, (d, L) in enumerate(zip((-28, 0, 28), lens)))


def car_at(c, k, col):
	x, y, h = c
	return f'<g transform="translate({x} {y}) rotate({h + 90}) scale(.42) translate(-80 -120)">{top_car(k, CARS["r1" if k == "a" else "r2"][0], col[1], col[2], col[3], shadow=True)}</g>'


# 3. hero scene: floor plan with unexplored fog, both cars and their sonar cones
c1, c2 = CARS["r1"], CARS["r2"]
walls = "M60 60 H840 V360 H60 Z M60 200 H300 M300 200 V300 M440 60 V160 M440 160 H600 M600 160 V260 M600 260 H760 M300 300 H520"
scene = f'''<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 900 420" width="900" height="420" role="img" aria-label="Two Spacer cars exploring a floor plan with ultrasonic cones">
<defs>
<pattern id="grid" width="30" height="30" patternUnits="userSpaceOnUse"><path d="M30 0 H0 V30" fill="none" stroke="#F5EDE4" stroke-opacity=".05"/></pattern>
<linearGradient id="fog" x1="0" y1="0" x2="1" y2="0"><stop offset="0" stop-color="{BG}" stop-opacity="0"/><stop offset="1" stop-color="{BG}" stop-opacity=".95"/></linearGradient>
<radialGradient id="glow1" cx=".5" cy=".5" r=".5"><stop offset="0" stop-color="{c1[1]}" stop-opacity=".18"/><stop offset="1" stop-color="{c1[1]}" stop-opacity="0"/></radialGradient>
<radialGradient id="glow2" cx=".5" cy=".5" r=".5"><stop offset="0" stop-color="{c2[1]}" stop-opacity=".2"/><stop offset="1" stop-color="{c2[1]}" stop-opacity="0"/></radialGradient>
{defs('a', c1[1], c1[2], c1[3]).replace('<defs>','').replace('</defs>','')}
{defs('b', c2[1], c2[2], c2[3]).replace('<defs>','').replace('</defs>','')}
</defs>
<rect width="900" height="420" fill="{BG}"/><rect width="900" height="420" fill="url(#grid)"/>
<ellipse cx="250" cy="250" rx="230" ry="150" fill="url(#glow1)"/><ellipse cx="560" cy="130" rx="230" ry="130" fill="url(#glow2)"/>
<path d="{walls}" fill="none" stroke="#EADFD2" stroke-width="9" stroke-linecap="square" stroke-linejoin="miter"/>
<path d="{walls}" fill="none" stroke="#000" stroke-opacity=".3" stroke-width="2" transform="translate(3 4)"/>
<path d="M110 330 C140 300 150 280 {R1[0]} {R1[1]}" fill="none" stroke="{c1[1]}" stroke-width="3" stroke-dasharray="2 9" stroke-linecap="round"/>
<path d="M740 110 C700 100 660 120 620 108 C600 104 590 106 {R2[0]} {R2[1]}" fill="none" stroke="{c2[1]}" stroke-width="3" stroke-dasharray="2 9" stroke-linecap="round"/>
{cones(R1, c1[1], 'a', (110, 140, 110))}{cones(R2, c2[1], 'd', (100, 120, 100))}
{car_at(R1, 'a', c1)}{car_at(R2, 'b', c2)}
<rect x="740" y="0" width="160" height="420" fill="url(#fog)"/>
<g fill="{MUTED}" opacity=".55" font-family="ui-monospace,Menlo,monospace" font-size="11"><text x="64" y="52">0.0 m</text><text x="760" y="52">4.0 m</text><text x="64" y="378">free  wall  unknown</text></g>
</svg>'''
write("hero-scene.svg", scene)

# 4. blueprint tile (repeatable background)
write("blueprint.svg", f'''<svg xmlns="http://www.w3.org/2000/svg" width="240" height="240" viewBox="0 0 240 240"><rect width="240" height="240" fill="none"/>
<path d="M0 0 H240 M0 60 H240 M0 120 H240 M0 180 H240 M60 0 V240 M120 0 V240 M180 0 V240" stroke="#F5EDE4" stroke-opacity=".045"/>
<path d="M0 30 H240 M0 90 H240 M0 150 H240 M0 210 H240 M30 0 V240 M90 0 V240 M150 0 V240 M210 0 V240" stroke="#F5EDE4" stroke-opacity=".02"/>
<g fill="#F27A30" fill-opacity=".35"><circle cx="60" cy="60" r="1.6"/><circle cx="180" cy="180" r="1.6"/><circle cx="120" cy="120" r="1.6"/></g>
<path d="M20 20 h18 M20 20 v18 M220 220 h-18 M220 220 v-18" stroke="#F27A30" stroke-opacity=".4" stroke-width="1.5" fill="none"/></svg>''')

# 5. sonar emblem (icon)
write("sonar.svg", f'''<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 120 120" width="120" height="120" role="img" aria-label="Ultrasonic sensor waves">
<circle cx="60" cy="92" r="9" fill="#F27A30"/><circle cx="60" cy="92" r="3.5" fill="{BG}"/>
<g fill="none" stroke="#F27A30" stroke-linecap="round" stroke-width="5"><path d="M40 74 A28 28 0 0 1 80 74"/><path d="M28 58 A46 46 0 0 1 92 58" opacity=".7"/><path d="M16 42 A64 64 0 0 1 104 42" opacity=".4"/></g></svg>''')
print("art written to", os.path.abspath(OUT))
