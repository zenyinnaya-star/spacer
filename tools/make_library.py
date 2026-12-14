#!/usr/bin/env python3
"""Builds public/assets/scenes/library.json: the Spacer prop library as a JSON scene (real sizes, metres, y up, base on y = 0).
Run: python3 tools/make_library.py   (no Blender, no extra packages)"""
import json, math, os

M = {  # materials
 "wood": "#9e7347", "woodDark": "#6b4a2b", "woodLight": "#c9a46e", "pine": "#d9bb85", "cardboard": "#c79e66", "steel": "#8c99ad", "steelDark": "#5d6677",
 "blue": "#3373cc", "white": "#ebedf2", "offwhite": "#d8dbe2", "dark": "#262b38", "black": "#15171d", "grey": "#9aa1ad", "lightGrey": "#c7ccd5",
 "red": "#c4403a", "orange": "#e0842e", "yellow": "#e5c23a", "green": "#3f9a55", "leaf": "#339952", "leaf2": "#47b261", "pot": "#bf6640", "soil": "#402e1f",
 "fabric": "#6f86a8", "fabric2": "#b5695c", "fabric3": "#8f9a82", "bed": "#e6e1d6", "pillow": "#f3efe6", "glass": "#a9d4e6", "screen": "#1b2a3a",
 "porcelain": "#f2f3f5", "tile": "#d7e3e8", "rubber": "#2a2a2e", "concrete": "#b4b7bd", "skin": "#d9b08c", "water": "#7bb8d6", "paper": "#f4f1e8",
}

def box(w, h, d, x, y, z, m, turn=None):  # y = bottom of the box
    p = {"shape": "box", "size": [w, h, d], "at": [x, y + h / 2, z], "material": m}
    if turn: p["turn"] = turn
    return p

def cyl(r, h, x, y, z, m):  # y = bottom
    return {"shape": "cylinder", "radius": r, "height": h, "at": [x, y + h / 2, z], "material": m}

def sph(r, x, y, z, m):  # y = centre height
    return {"shape": "sphere", "radius": r, "at": [x, y, z], "material": m}

def legs(w, d, h, t, m, inset=0.0):
    return [box(t, h, t, sx * (w / 2 - t / 2 - inset), 0, sz * (d / 2 - t / 2 - inset), m) for sx in (-1, 1) for sz in (-1, 1)]

P = {}      # name -> parts
CAT = {}    # name -> (category, tags)
def add(cat, name, parts, tags=""):
    P[name] = parts; CAT[name] = (cat, tags)

# ---------------- bedroom ----------------
def bed(w, l, name, pillows):
    parts = [box(w, 0.25, l, 0, 0.15, 0, "woodDark"), box(w - 0.06, 0.2, l - 0.1, 0, 0.4, 0.02, "bed"), box(w, 0.9, 0.06, 0, 0.1, -l / 2 + 0.03, "woodDark"), box(w, 0.45, 0.06, 0, 0.1, l / 2 - 0.03, "woodDark")]
    parts += legs(w, l, 0.15, 0.06, "woodDark")
    n = 2 if pillows == 2 else 1
    for i in range(n):
        px = (i - (n - 1) / 2) * (w / n)
        parts.append(box(w / n - 0.1, 0.12, 0.35, px, 0.6, -l / 2 + 0.3, "pillow"))
    parts.append(box(w - 0.08, 0.04, l * 0.55, 0, 0.6, l * 0.2, "fabric"))
    return parts
add("bedroom", "bed_single", bed(0.95, 2.0, "s", 1), "bed sleep")
add("bedroom", "bed_double", bed(1.6, 2.05, "d", 2), "bed sleep queen")
add("bedroom", "bed_king", bed(1.95, 2.1, "k", 2), "bed sleep king")
add("bedroom", "bunk_bed", [box(0.06, 1.8, 0.06, sx * 0.47, 0, sz * 0.97, "woodDark") for sx in (-1, 1) for sz in (-1, 1)] + [box(0.9, 0.2, 1.95, 0, 0.25, 0, "bed"), box(0.9, 0.2, 1.95, 0, 1.2, 0, "bed"), box(0.04, 0.2, 1.95, 0.45, 1.4, 0, "woodDark"), box(0.04, 0.2, 1.95, -0.45, 1.4, 0, "woodDark"), box(0.04, 1.2, 0.05, 0.47, 0.25, 0.8, "wood"), box(0.3, 0.08, 0.05, 0.47, 0.5, 0.8, "wood"), box(0.3, 0.08, 0.05, 0.47, 0.8, 0.8, "wood")], "bed kids")
add("bedroom", "cot", [box(0.7, 0.04, 1.3, 0, 0.3, 0, "bed")] + [box(0.04, 0.9, 1.3, s * 0.33, 0.3, 0, "woodLight") for s in (-1, 1)] + [box(0.7, 0.9, 0.04, 0, 0.3, s * 0.63, "woodLight") for s in (-1, 1)], "baby")
add("bedroom", "nightstand", [box(0.45, 0.5, 0.4, 0, 0.1, 0, "wood"), box(0.4, 0.14, 0.02, 0, 0.3, 0.2, "woodDark"), box(0.06, 0.02, 0.02, 0, 0.36, 0.22, "steel")] + legs(0.45, 0.4, 0.1, 0.04, "woodDark"), "bedside")
add("bedroom", "dresser", [box(1.1, 0.8, 0.5, 0, 0.1, 0, "wood")] + [box(0.5, 0.2, 0.02, sx * 0.26, 0.15 + i * 0.25, 0.26, "woodDark") for sx in (-1, 1) for i in range(3)] + legs(1.1, 0.5, 0.1, 0.05, "woodDark"), "drawers")
add("bedroom", "wardrobe", [box(1.2, 2.0, 0.6, 0, 0, 0, "woodLight"), box(0.01, 1.8, 0.02, 0, 0.1, 0.31, "woodDark"), box(0.03, 0.2, 0.03, -0.08, 1.0, 0.32, "steel"), box(0.03, 0.2, 0.03, 0.08, 1.0, 0.32, "steel")], "closet")
add("bedroom", "mirror_standing", [box(0.55, 1.6, 0.04, 0, 0.1, 0, "woodDark"), box(0.45, 1.45, 0.02, 0, 0.18, 0.03, "glass"), box(0.04, 0.3, 0.3, 0, 0, -0.1, "woodDark")], "mirror")

# ---------------- living ----------------
def sofa(seats, name, mat):
    w = 0.7 * seats + 0.3
    parts = [box(w, 0.25, 0.9, 0, 0.12, 0, "dark"), box(w - 0.3, 0.2, 0.62, 0, 0.37, 0.12, mat), box(w, 0.5, 0.2, 0, 0.37, -0.35, mat), box(0.15, 0.25, 0.85, -w / 2 + 0.075, 0.37, 0, mat), box(0.15, 0.25, 0.85, w / 2 - 0.075, 0.37, 0, mat)]
    for i in range(seats): parts.append(box(0.62, 0.12, 0.5, (i - (seats - 1) / 2) * 0.68, 0.57, 0.12, mat))
    return parts
add("living", "sofa_2seat", sofa(2, "s2", "fabric"), "couch")
add("living", "sofa_3seat", sofa(3, "s3", "fabric2"), "couch")
add("living", "armchair", [box(0.85, 0.25, 0.85, 0, 0.12, 0, "dark"), box(0.55, 0.2, 0.6, 0, 0.37, 0.1, "fabric3"), box(0.85, 0.55, 0.2, 0, 0.37, -0.32, "fabric3"), box(0.15, 0.25, 0.8, -0.35, 0.37, 0, "fabric3"), box(0.15, 0.25, 0.8, 0.35, 0.37, 0, "fabric3")], "chair lounge")
add("living", "coffee_table", [box(1.0, 0.05, 0.55, 0, 0.4, 0, "wood")] + legs(1.0, 0.55, 0.4, 0.05, "woodDark"), "table")
add("living", "side_table", [cyl(0.25, 0.04, 0, 0.5, 0, "wood"), cyl(0.03, 0.5, 0, 0, 0, "steelDark"), cyl(0.18, 0.02, 0, 0, 0, "steelDark")], "table")
add("living", "tv_stand_tv", [box(1.5, 0.45, 0.4, 0, 0, 0, "woodDark"), box(1.1, 0.62, 0.05, 0, 0.62, 0, "black"), box(1.04, 0.56, 0.02, 0, 0.65, 0.03, "screen"), box(0.2, 0.17, 0.12, 0, 0.45, 0, "black")], "television")
add("living", "bookshelf", [box(0.9, 1.9, 0.3, 0, 0, 0, "wood")] + [box(0.84, 0.02, 0.28, 0, 0.35 + i * 0.38, 0.02, "woodDark") for i in range(4)] + [box(0.12, 0.28, 0.2, -0.3 + i * 0.15, 0.37 + (i % 4) * 0.38, 0.0, ["red", "blue", "green", "yellow"][i % 4]) for i in range(5)], "books")
add("living", "floor_lamp", [cyl(0.15, 0.03, 0, 0, 0, "steelDark"), cyl(0.015, 1.4, 0, 0.03, 0, "steelDark"), cyl(0.2, 0.3, 0, 1.4, 0, "paper")], "light")
add("living", "table_lamp", [cyl(0.1, 0.02, 0, 0, 0, "steelDark"), cyl(0.02, 0.2, 0, 0.02, 0, "steelDark"), cyl(0.12, 0.18, 0, 0.22, 0, "paper")], "light")
add("living", "rug_round", [cyl(1.0, 0.02, 0, 0, 0, "fabric2"), cyl(0.7, 0.025, 0, 0, 0, "fabric3")], "rug carpet")
add("living", "rug_rect", [box(2.0, 0.02, 1.4, 0, 0, 0, "fabric"), box(1.7, 0.025, 1.1, 0, 0, 0, "paper")], "rug carpet")
add("living", "fireplace", [box(1.5, 1.2, 0.4, 0, 0, 0, "concrete"), box(0.8, 0.7, 0.1, 0, 0.05, 0.16, "black"), box(1.7, 0.08, 0.5, 0, 1.2, 0, "woodDark")], "")
add("living", "curtain", [box(1.6, 0.03, 0.03, 0, 2.2, 0, "steelDark"), box(0.5, 2.1, 0.06, -0.55, 0.1, 0, "fabric2"), box(0.5, 2.1, 0.06, 0.55, 0.1, 0, "fabric2")], "")
add("living", "bean_bag", [sph(0.4, 0, 0.4, 0, "fabric2"), sph(0.28, 0, 0.62, -0.1, "fabric2")], "")

# ---------------- kitchen & dining ----------------
add("kitchen", "kitchen_counter", [box(1.0, 0.86, 0.6, 0, 0, 0, "woodLight"), box(1.0, 0.04, 0.62, 0, 0.86, 0, "concrete"), box(0.45, 0.6, 0.02, -0.25, 0.1, 0.31, "wood"), box(0.45, 0.6, 0.02, 0.25, 0.1, 0.31, "wood"), box(0.2, 0.02, 0.02, 0, 0.8, 0.32, "steel")], "cabinet")
add("kitchen", "kitchen_wall_cabinet", [box(1.0, 0.7, 0.33, 0, 1.45, 0, "woodLight"), box(0.46, 0.64, 0.02, -0.25, 1.48, 0.17, "wood"), box(0.46, 0.64, 0.02, 0.25, 1.48, 0.17, "wood")], "cupboard")
add("kitchen", "kitchen_sink", [box(1.2, 0.86, 0.6, 0, 0, 0, "woodLight"), box(1.2, 0.04, 0.62, 0, 0.86, 0, "concrete"), box(0.5, 0.02, 0.38, -0.2, 0.88, 0, "steel"), cyl(0.02, 0.25, 0.2, 0.9, -0.2, "steel"), box(0.04, 0.04, 0.16, 0.2, 1.12, -0.12, "steel")], "tap")
add("kitchen", "stove", [box(0.6, 0.9, 0.62, 0, 0, 0, "white"), box(0.5, 0.02, 0.5, 0, 0.9, 0, "black"), box(0.5, 0.35, 0.02, 0, 0.1, 0.32, "dark")] + [cyl(0.09, 0.01, sx * 0.14, 0.92, sz * 0.14, "steelDark") for sx in (-1, 1) for sz in (-1, 1)], "cooker oven")
add("kitchen", "fridge", [box(0.7, 1.8, 0.7, 0, 0, 0, "offwhite"), box(0.68, 0.02, 0.02, 0, 1.05, 0.36, "steelDark"), box(0.03, 0.35, 0.03, 0.3, 1.2, 0.37, "steel"), box(0.03, 0.5, 0.03, 0.3, 0.4, 0.37, "steel")], "refrigerator")
add("kitchen", "fridge_tall_double", [box(0.9, 1.85, 0.72, 0, 0, 0, "steel"), box(0.01, 1.8, 0.02, 0, 0.02, 0.37, "steelDark"), box(0.03, 0.5, 0.03, -0.05, 0.9, 0.38, "dark"), box(0.03, 0.5, 0.03, 0.05, 0.9, 0.38, "dark")], "refrigerator")
add("kitchen", "microwave", [box(0.5, 0.3, 0.4, 0, 0, 0, "offwhite"), box(0.32, 0.22, 0.02, -0.06, 0.04, 0.2, "black"), box(0.08, 0.22, 0.02, 0.17, 0.04, 0.2, "grey")], "")
add("kitchen", "range_hood", [box(0.6, 0.12, 0.5, 0, 1.9, 0, "steel"), box(0.2, 0.5, 0.2, 0, 2.02, -0.1, "steel")], "extractor")
add("kitchen", "dining_table", [box(1.6, 0.05, 0.9, 0, 0.72, 0, "wood")] + legs(1.6, 0.9, 0.72, 0.07, "woodDark", 0.05), "table")
add("kitchen", "dining_table_round", [cyl(0.55, 0.04, 0, 0.72, 0, "wood"), cyl(0.06, 0.72, 0, 0, 0, "woodDark"), cyl(0.28, 0.03, 0, 0, 0, "woodDark")], "table")
add("kitchen", "dining_chair", [box(0.42, 0.04, 0.42, 0, 0.45, 0, "wood")] + legs(0.42, 0.42, 0.45, 0.04, "woodDark") + [box(0.42, 0.45, 0.04, 0, 0.5, -0.19, "wood")], "chair seat")
add("kitchen", "bar_stool", [cyl(0.17, 0.05, 0, 0.7, 0, "dark"), cyl(0.025, 0.7, 0, 0, 0, "steel"), cyl(0.2, 0.03, 0, 0, 0, "steel"), cyl(0.15, 0.015, 0, 0.3, 0, "steel")], "seat")
add("kitchen", "kitchen_island", [box(1.8, 0.9, 0.9, 0, 0, 0, "woodLight"), box(1.9, 0.05, 1.0, 0, 0.9, 0, "concrete")], "")
add("kitchen", "washing_machine", [box(0.6, 0.85, 0.6, 0, 0, 0, "white"), cyl(0.2, 0.02, 0, 0.3, 0.31, "glass"), box(0.5, 0.06, 0.02, 0, 0.75, 0.31, "grey")], "laundry")
add("kitchen", "dishwasher", [box(0.6, 0.85, 0.6, 0, 0, 0, "steel"), box(0.56, 0.06, 0.02, 0, 0.75, 0.31, "black")], "")

# ---------------- bathroom ----------------
add("bathroom", "toilet", [box(0.4, 0.4, 0.5, 0, 0, 0.0, "porcelain"), box(0.4, 0.4, 0.18, 0, 0.4, -0.2, "porcelain"), box(0.38, 0.03, 0.4, 0, 0.4, 0.04, "white")], "wc")
add("bathroom", "bathtub", [box(1.7, 0.55, 0.75, 0, 0, 0, "porcelain"), box(1.5, 0.04, 0.55, 0, 0.53, 0, "water"), cyl(0.02, 0.2, 0.75, 0.55, -0.3, "steel")], "bath")
add("bathroom", "bath_sink", [box(0.55, 0.8, 0.45, 0, 0, 0, "woodLight"), box(0.6, 0.06, 0.48, 0, 0.8, 0, "porcelain"), cyl(0.015, 0.14, 0, 0.86, -0.15, "steel")], "basin vanity")
add("bathroom", "shower_cabin", [box(0.9, 0.08, 0.9, 0, 0, 0, "tile")] + [box(0.02, 2.0, 0.9, 0.44, 0.08, 0, "glass"), box(0.9, 2.0, 0.02, 0, 0.08, 0.44, "glass"), cyl(0.04, 0.02, -0.3, 2.1, -0.3, "steel"), cyl(0.012, 0.3, -0.42, 1.8, -0.42, "steel")], "")
add("bathroom", "towel_rail", [box(0.6, 0.02, 0.06, 0, 1.1, 0, "steel"), box(0.5, 0.35, 0.02, 0, 0.75, 0.04, "fabric")], "")
add("bathroom", "bathroom_mirror", [box(0.7, 0.8, 0.03, 0, 1.3, 0, "glass"), box(0.74, 0.04, 0.03, 0, 2.1, 0, "steel")], "")

# ---------------- office ----------------
add("office", "office_desk", [box(1.4, 0.04, 0.7, 0, 0.72, 0, "woodLight"), box(0.04, 0.72, 0.65, -0.68, 0, 0, "steelDark"), box(0.04, 0.72, 0.65, 0.68, 0, 0, "steelDark"), box(1.3, 0.3, 0.02, 0, 0.42, -0.32, "steelDark")], "workstation")
add("office", "desk_computer", [box(1.4, 0.04, 0.7, 0, 0.72, 0, "woodLight"), box(0.04, 0.72, 0.65, -0.68, 0, 0, "steelDark"), box(0.04, 0.72, 0.65, 0.68, 0, 0, "steelDark"), box(0.55, 0.32, 0.03, 0, 0.98, -0.15, "black"), box(0.5, 0.28, 0.01, 0, 1.0, -0.13, "screen"), box(0.04, 0.2, 0.04, 0, 0.76, -0.15, "black"), box(0.4, 0.02, 0.14, 0, 0.76, 0.12, "dark"), box(0.1, 0.03, 0.06, 0.25, 0.76, 0.12, "dark")], "pc monitor")
add("office", "office_chair", [cyl(0.25, 0.03, 0, 0.45, 0, "dark"), box(0.45, 0.4, 0.06, 0, 0.5, -0.22, "dark"), cyl(0.03, 0.4, 0, 0.05, 0, "steelDark")] + [box(0.3, 0.03, 0.04, math.cos(a) * 0.15, 0.03, math.sin(a) * 0.15, "steelDark", -a) for a in (0, 1.256, 2.513, 3.77, 5.03)], "chair swivel")
add("office", "filing_cabinet", [box(0.45, 1.3, 0.6, 0, 0, 0, "grey")] + [box(0.4, 0.28, 0.02, 0, 0.05 + i * 0.32, 0.31, "lightGrey") for i in range(4)], "drawers")
add("office", "meeting_table", [box(2.8, 0.05, 1.2, 0, 0.72, 0, "woodDark"), box(0.1, 0.72, 0.9, -1.1, 0, 0, "steelDark"), box(0.1, 0.72, 0.9, 1.1, 0, 0, "steelDark")], "conference")
add("office", "whiteboard", [box(1.8, 1.1, 0.04, 0, 0.9, 0, "white"), box(1.86, 0.03, 0.05, 0, 0.87, 0, "steelDark"), box(1.86, 0.03, 0.05, 0, 2.0, 0, "steelDark")], "board")
add("office", "reception_desk", [box(2.0, 1.05, 0.7, 0, 0, 0, "woodLight"), box(2.2, 0.05, 0.9, 0, 1.05, 0, "white"), box(2.0, 0.3, 0.02, 0, 0.5, 0.36, "blue")], "counter")
add("office", "printer", [box(0.5, 0.3, 0.45, 0, 0, 0, "lightGrey"), box(0.4, 0.03, 0.25, 0, 0.3, 0, "dark"), box(0.3, 0.02, 0.2, 0, 0.33, 0.05, "paper")], "copier")
add("office", "water_cooler", [box(0.35, 0.95, 0.35, 0, 0, 0, "offwhite"), cyl(0.15, 0.4, 0, 0.95, 0, "water"), box(0.1, 0.05, 0.04, 0, 0.7, 0.18, "blue")], "")
add("office", "cubicle_wall", [box(1.6, 1.4, 0.06, 0, 0, 0, "fabric3"), box(1.64, 0.03, 0.08, 0, 1.4, 0, "steelDark")], "partition divider")
add("office", "server_rack", [box(0.6, 2.0, 0.9, 0, 0, 0, "black")] + [box(0.5, 0.06, 0.02, 0, 0.1 + i * 0.12, 0.46, "steelDark") for i in range(14)] + [box(0.04, 0.02, 0.02, 0.2, 0.12 + i * 0.12, 0.47, "green") for i in range(14)], "server")
add("office", "lobby_sofa", [box(1.8, 0.4, 0.8, 0, 0, 0, "dark"), box(1.8, 0.45, 0.2, 0, 0.4, -0.3, "dark"), box(1.7, 0.12, 0.6, 0, 0.4, 0.05, "blue")], "")
add("office", "coat_stand", [cyl(0.2, 0.03, 0, 0, 0, "steelDark"), cyl(0.02, 1.7, 0, 0.03, 0, "steelDark")] + [box(0.2, 0.02, 0.02, math.cos(a) * 0.1, 1.65, math.sin(a) * 0.1, "steelDark") for a in (0, 1.57, 3.14, 4.71)], "")

# ---------------- school & public ----------------
add("school", "school_desk", [box(0.65, 0.03, 0.5, 0, 0.72, 0, "woodLight"), box(0.04, 0.72, 0.04, -0.28, 0, -0.2, "steelDark"), box(0.04, 0.72, 0.04, 0.28, 0, -0.2, "steelDark"), box(0.04, 0.72, 0.04, -0.28, 0, 0.2, "steelDark"), box(0.04, 0.72, 0.04, 0.28, 0, 0.2, "steelDark"), box(0.65, 0.2, 0.02, 0, 0.3, -0.25, "steelDark")], "student")
add("school", "blackboard", [box(2.4, 1.2, 0.04, 0, 0.9, 0, "green"), box(2.48, 0.04, 0.06, 0, 0.88, 0, "woodDark"), box(2.48, 0.04, 0.06, 0, 2.1, 0, "woodDark")], "chalkboard")
add("school", "locker", [box(0.35, 1.8, 0.5, 0, 0, 0, "blue"), box(0.3, 0.02, 0.02, 0, 1.4, 0.26, "dark"), box(0.03, 0.2, 0.02, 0.08, 1.1, 0.26, "steel")], "")
add("school", "bench", [box(1.5, 0.05, 0.4, 0, 0.43, 0, "wood"), box(0.06, 0.43, 0.35, -0.65, 0, 0, "steelDark"), box(0.06, 0.43, 0.35, 0.65, 0, 0, "steelDark")], "seat")
add("school", "waiting_chairs", [box(1.8, 0.05, 0.45, 0, 0.45, 0, "blue"), box(1.8, 0.4, 0.05, 0, 0.5, -0.2, "blue"), box(0.05, 0.45, 0.4, -0.85, 0, 0, "steelDark"), box(0.05, 0.45, 0.4, 0.85, 0, 0, "steelDark"), box(0.05, 0.45, 0.4, 0, 0, 0, "steelDark")], "row seats")
add("school", "bookshelf_library", [box(1.0, 2.0, 0.35, 0, 0, 0, "wood")] + [box(0.94, 0.02, 0.33, 0, 0.3 + i * 0.34, 0.01, "woodDark") for i in range(5)] + [box(0.8, 0.22, 0.2, 0, 0.32 + i * 0.34, 0.0, ["red", "blue", "green", "yellow", "orange"][i]) for i in range(5)], "books")
add("school", "vending_machine", [box(0.9, 1.8, 0.8, 0, 0, 0, "red"), box(0.6, 1.2, 0.02, -0.1, 0.4, 0.41, "glass"), box(0.2, 0.4, 0.02, 0.3, 0.9, 0.41, "dark")], "drinks snacks")
add("school", "trash_bin", [cyl(0.2, 0.7, 0, 0, 0, "steelDark"), cyl(0.21, 0.03, 0, 0.7, 0, "dark")], "bin")
add("school", "recycling_bin", [cyl(0.22, 0.8, 0, 0, 0, "green"), cyl(0.23, 0.04, 0, 0.8, 0, "dark")], "bin")
add("school", "drinking_fountain", [box(0.4, 0.95, 0.3, 0, 0, 0, "steel"), box(0.38, 0.1, 0.34, 0, 0.9, 0.02, "steel")], "")
add("school", "projector_screen", [box(2.0, 1.5, 0.03, 0, 1.0, 0, "white"), box(2.06, 0.05, 0.06, 0, 2.5, 0, "steelDark")], "")

# ---------------- retail & food ----------------
add("retail", "shelf_gondola", [box(1.2, 1.6, 0.5, 0, 0, 0, "steel")] + [box(1.14, 0.03, 0.44, 0, 0.3 + i * 0.35, 0, "lightGrey") for i in range(4)] + [box(0.18, 0.2, 0.2, -0.45 + (i % 4) * 0.3, 0.33 + (i // 4) * 0.35, 0.0, ["red", "blue", "yellow", "green", "orange"][i % 5]) for i in range(12)], "store aisle")
add("retail", "display_table", [box(1.0, 0.05, 0.8, 0, 0.8, 0, "woodLight"), box(0.9, 0.8, 0.7, 0, 0, 0, "white"), box(0.9, 0.1, 0.6, 0, 0.85, 0, "fabric2")], "")
add("retail", "checkout_counter", [box(1.6, 0.95, 0.7, 0, 0, 0, "woodLight"), box(1.7, 0.05, 0.8, 0, 0.95, 0, "dark"), box(0.35, 0.3, 0.3, 0.3, 1.0, 0, "black"), box(0.3, 0.03, 0.6, -0.4, 1.0, 0, "rubber")], "till cashier")
add("retail", "clothes_rack", [box(0.05, 1.5, 0.05, -0.55, 0, 0, "steel"), box(0.05, 1.5, 0.05, 0.55, 0, 0, "steel"), box(1.15, 0.03, 0.03, 0, 1.5, 0, "steel"), box(0.5, 0.05, 0.5, -0.55, 0, 0, "steelDark"), box(0.5, 0.05, 0.5, 0.55, 0, 0, "steelDark")] + [box(0.04, 0.6, 0.35, -0.4 + i * 0.16, 0.85, 0, ["fabric", "fabric2", "fabric3", "red"][i % 4]) for i in range(6)], "clothing")
add("retail", "mannequin", [cyl(0.14, 0.03, 0, 0, 0, "dark"), box(0.06, 0.9, 0.06, 0, 0.03, 0, "grey"), box(0.34, 0.6, 0.2, 0, 0.9, 0, "offwhite"), sph(0.1, 0, 1.65, 0, "offwhite")], "")
add("retail", "shopping_cart", [box(0.5, 0.35, 0.9, 0, 0.45, 0, "steel"), box(0.5, 0.04, 0.05, 0, 0.95, -0.45, "red")] + [cyl(0.04, 0.03, sx * 0.2, 0, sz * 0.35, "black") for sx in (-1, 1) for sz in (-1, 1)], "trolley")
add("retail", "fridge_display", [box(1.2, 2.0, 0.7, 0, 0, 0, "white"), box(1.1, 1.8, 0.02, 0, 0.1, 0.36, "glass"), box(1.2, 0.1, 0.7, 0, 2.0, 0, "blue")], "cooler")
add("retail", "produce_stand", [box(1.2, 0.7, 0.8, 0, 0, 0, "wood"), box(1.1, 0.12, 0.7, 0, 0.7, 0, "soil")] + [sph(0.09, -0.4 + (i % 5) * 0.2, 0.85, -0.2 + (i // 5) * 0.2, ["red", "orange", "green", "yellow"][i % 4]) for i in range(10)], "market fruit")
add("retail", "restaurant_booth", [box(1.4, 0.45, 0.6, 0, 0, -0.55, "red"), box(1.4, 0.9, 0.1, 0, 0, -0.85, "red"), box(1.4, 0.45, 0.6, 0, 0, 0.55, "red"), box(1.4, 0.9, 0.1, 0, 0, 0.85, "red"), box(1.1, 0.04, 0.6, 0, 0.72, 0, "woodLight"), box(0.1, 0.72, 0.1, 0, 0, 0, "steelDark")], "diner")
add("retail", "bar_counter", [box(2.4, 1.05, 0.6, 0, 0, 0, "woodDark"), box(2.5, 0.05, 0.75, 0, 1.05, 0, "black"), box(2.4, 0.04, 0.1, 0, 0.2, 0.34, "steel")], "pub")
add("retail", "cafe_table", [cyl(0.3, 0.03, 0, 0.72, 0, "wood"), cyl(0.025, 0.72, 0, 0, 0, "steelDark"), cyl(0.2, 0.02, 0, 0, 0, "steelDark")], "table")
add("retail", "menu_board", [box(0.8, 1.0, 0.04, 0, 0.9, 0, "black"), box(0.04, 0.9, 0.04, -0.4, 0, 0, "woodDark"), box(0.04, 0.9, 0.04, 0.4, 0, 0, "woodDark")], "sign")
add("retail", "atm", [box(0.6, 1.4, 0.5, 0, 0, 0, "steelDark"), box(0.4, 0.3, 0.02, 0, 1.0, 0.26, "screen"), box(0.3, 0.05, 0.02, 0, 0.8, 0.26, "black")], "cash machine")

# ---------------- warehouse & industrial ----------------
add("warehouse", "pallet", [box(1.2, 0.04, 0.8, 0, 0.12, 0, "pine")] + [box(0.12, 0.12, 0.8, x, 0, 0, "pine") for x in (-0.54, 0, 0.54)] + [box(1.2, 0.02, 0.1, 0, 0.1, z, "pine") for z in (-0.35, 0, 0.35)], "skid wooden")
def boxes_on_pallet(rows, cols, layers, bw, bh, bd, mat):
    parts = list(P["pallet"])
    for l in range(layers):
        for r in range(rows):
            for c in range(cols):
                parts.append(box(bw - 0.01, bh - 0.01, bd - 0.01, (c - (cols - 1) / 2) * bw, 0.16 + l * bh, (r - (rows - 1) / 2) * bd, mat if (l + r + c) % 2 else "cardboard"))
    return parts
add("warehouse", "pallet_boxes_small", boxes_on_pallet(2, 3, 2, 0.4, 0.3, 0.4, "cardboard"), "cartons")
add("warehouse", "pallet_boxes_tall", boxes_on_pallet(2, 3, 4, 0.4, 0.3, 0.4, "cardboard"), "cartons")
add("warehouse", "pallet_wrapped", list(P["pallet"]) + [box(1.2, 1.2, 0.8, 0, 0.16, 0, "cardboard"), box(1.24, 0.9, 0.84, 0, 0.2, 0, "glass")], "stretch wrap")
add("warehouse", "crate_wood", [box(0.8, 0.8, 0.8, 0, 0, 0, "wood")] + [box(0.86, 0.06, 0.06, 0, 0.05 + i * 0.35, 0.43, "woodDark") for i in range(3)] + [box(0.06, 0.82, 0.06, x, 0, 0.43, "woodDark") for x in (-0.38, 0.38)], "box")
add("warehouse", "crate_plastic", [box(0.6, 0.3, 0.4, 0, 0, 0, "blue"), box(0.54, 0.02, 0.34, 0, 0.3, 0, "dark")], "tote bin")
add("warehouse", "carton", [box(0.4, 0.3, 0.4, 0, 0, 0, "cardboard"), box(0.42, 0.02, 0.06, 0, 0.3, 0, "pine")], "box")
add("warehouse", "drum_barrel", [cyl(0.29, 0.88, 0, 0, 0, "blue"), cyl(0.3, 0.04, 0, 0.3, 0, "steelDark"), cyl(0.3, 0.04, 0, 0.6, 0, "steelDark")], "oil")
add("warehouse", "gas_cylinder", [cyl(0.11, 1.2, 0, 0, 0, "red"), sph(0.11, 0, 1.2, 0, "red"), cyl(0.04, 0.1, 0, 1.28, 0, "steel")], "tank")
add("warehouse", "rack_bay_empty", [box(0.08, 3.0, 0.08, sx * 1.3, 0, sz * 0.5, "blue") for sx in (-1, 1) for sz in (-1, 1)] + [box(2.7, 0.1, 0.08, 0, 0.3 + i * 0.9, sz * 0.5, "orange") for i in range(3) for sz in (-1, 1)] + [box(0.04, 0.04, 1.0, x, 0.3 + i * 0.9, 0, "steelDark") for i in range(3) for x in (-0.9, 0, 0.9)], "racking shelving")
def loaded_rack():
    parts = list(P["rack_bay_empty"])
    for lv in range(3):
        for k, x in enumerate((-0.65, 0.65)):
            if (lv + k) % 4 == 3: continue
            parts += [box(1.1, 0.04, 0.8, x, 0.4 + lv * 0.9, 0, "pine"), box(0.5, 0.5, 0.7, x - 0.25, 0.44 + lv * 0.9, 0, "cardboard"), box(0.5, 0.4, 0.7, x + 0.3, 0.44 + lv * 0.9, 0, "cardboard2" if "cardboard2" in M else "cardboard")]
    return parts
add("warehouse", "rack_bay_loaded", loaded_rack(), "racking shelving")
add("warehouse", "shelving_unit_steel", [box(0.05, 2.0, 0.05, sx * 0.55, 0, sz * 0.2, "steelDark") for sx in (-1, 1) for sz in (-1, 1)] + [box(1.1, 0.03, 0.45, 0, 0.1 + i * 0.45, 0, "steel") for i in range(5)] + [box(0.3, 0.25, 0.3, -0.3 + (i % 3) * 0.3, 0.13 + (i // 3) * 0.45, 0, "cardboard") for i in range(9)], "")
add("warehouse", "forklift", [box(1.1, 0.5, 2.0, 0, 0.2, 0.2, "yellow"), box(0.9, 0.04, 0.3, 0, 1.55, 0.1, "dark"), box(0.06, 1.35, 0.06, -0.45, 0.2, -0.4, "dark"), box(0.06, 1.35, 0.06, 0.45, 0.2, -0.4, "dark"), box(0.06, 1.35, 0.06, -0.45, 0.2, 0.6, "dark"), box(0.06, 1.35, 0.06, 0.45, 0.2, 0.6, "dark"), box(0.9, 0.4, 0.25, 0, 0.7, 0.9, "yellow"), box(0.5, 0.1, 0.4, 0, 0.75, 0.2, "dark"), box(0.08, 1.8, 0.1, -0.3, 0, -1.1, "steelDark"), box(0.08, 1.8, 0.1, 0.3, 0, -1.1, "steelDark"), box(0.1, 0.05, 1.1, -0.3, 0.05, -1.65, "steel"), box(0.1, 0.05, 1.1, 0.3, 0.05, -1.65, "steel")] + [cyl(0.22, 0.2, sx * 0.55, 0, sz * 0.6 + 0.2, "rubber") for sx in (-1, 1) for sz in (-1, 1)], "truck lift")
add("warehouse", "pallet_jack", [box(0.55, 0.1, 1.1, 0, 0.05, 0.0, "red"), box(0.06, 0.9, 0.06, 0, 0.1, 0.55, "red"), box(0.4, 0.04, 0.04, 0, 1.0, 0.55, "black")], "")
add("warehouse", "hand_truck", [box(0.05, 1.1, 0.04, -0.2, 0.05, 0, "steelDark"), box(0.05, 1.1, 0.04, 0.2, 0.05, 0, "steelDark"), box(0.4, 0.04, 0.25, 0, 0.05, 0.12, "steel"), cyl(0.1, 0.04, -0.25, 0.0, 0.0, "black"), cyl(0.1, 0.04, 0.25, 0.0, 0.0, "black")], "dolly")
add("warehouse", "conveyor", [box(2.0, 0.08, 0.6, 0, 0.7, 0, "rubber")] + [box(2.0, 0.12, 0.04, 0, 0.7, s * 0.32, "steel") for s in (-1, 1)] + [box(0.05, 0.7, 0.5, x, 0, 0, "steelDark") for x in (-0.9, 0.9)], "belt")
add("warehouse", "workbench", [box(1.6, 0.06, 0.7, 0, 0.85, 0, "wood"), box(1.5, 0.02, 0.6, 0, 0.3, 0, "steelDark")] + legs(1.6, 0.7, 0.85, 0.06, "steelDark"), "")
add("warehouse", "tool_cabinet", [box(0.7, 1.4, 0.5, 0, 0, 0, "red")] + [box(0.6, 0.02, 0.02, 0, 0.1 + i * 0.22, 0.26, "dark") for i in range(6)], "toolbox")
add("warehouse", "roller_door", [box(3.0, 3.0, 0.1, 0, 0, 0, "lightGrey")] + [box(2.9, 0.02, 0.02, 0, 0.1 + i * 0.25, 0.06, "grey") for i in range(11)], "garage dock")
add("warehouse", "dock_leveller", [box(2.4, 1.2, 1.5, 0, 0, 0, "concrete"), box(2.0, 0.05, 1.0, 0, 1.2, 0, "yellow")], "loading bay")
add("warehouse", "safety_barrier", [box(0.08, 1.0, 0.08, x, 0, 0, "yellow") for x in (-1.0, 1.0)] + [box(2.0, 0.1, 0.04, 0, 0.5, 0, "yellow"), box(2.0, 0.1, 0.04, 0, 0.85, 0, "yellow")], "guard rail")
add("warehouse", "bollard", [cyl(0.08, 1.0, 0, 0, 0, "yellow"), cyl(0.082, 0.1, 0, 0.5, 0, "black")], "post")
add("warehouse", "traffic_cone", [cyl(0.18, 0.03, 0, 0, 0, "black"), cyl(0.12, 0.2, 0, 0.03, 0, "orange"), cyl(0.06, 0.3, 0, 0.23, 0, "orange"), cyl(0.07, 0.05, 0, 0.3, 0, "white")], "")
add("warehouse", "fire_extinguisher", [cyl(0.07, 0.4, 0, 0.9, 0, "red"), box(0.03, 0.05, 0.03, 0, 1.3, 0, "dark"), box(0.1, 0.04, 0.02, 0, 1.0, 0.07, "black")], "safety")
add("warehouse", "exit_sign", [box(0.4, 0.15, 0.05, 0, 2.3, 0, "green"), box(0.3, 0.07, 0.02, 0, 2.34, 0.04, "white")], "")
add("warehouse", "ladder", [box(0.05, 2.5, 0.04, -0.2, 0, 0, "steel"), box(0.05, 2.5, 0.04, 0.2, 0, 0, "steel")] + [box(0.4, 0.03, 0.04, 0, 0.3 + i * 0.3, 0, "steel") for i in range(8)], "")
add("warehouse", "generator", [box(1.0, 0.7, 0.6, 0, 0.1, 0, "orange"), box(0.9, 0.1, 0.5, 0, 0.8, 0, "steelDark"), box(0.9, 0.1, 0.55, 0, 0, 0, "dark")], "")
add("warehouse", "hvac_unit", [box(1.2, 0.8, 0.8, 0, 0, 0, "lightGrey"), cyl(0.3, 0.03, 0, 0.8, 0, "steelDark")], "ac air conditioner")
add("warehouse", "column", [box(0.4, 3.0, 0.4, 0, 0, 0, "concrete"), box(0.5, 0.15, 0.5, 0, 0, 0, "grey")], "pillar post")
add("warehouse", "scissor_lift", [box(1.0, 0.4, 2.0, 0, 0.1, 0, "green"), box(0.9, 0.05, 0.1, 0, 0.5, 0, "steelDark"), box(1.0, 0.05, 1.8, 0, 1.4, 0, "steel"), box(0.04, 0.9, 0.04, -0.48, 1.45, 0.88, "steelDark"), box(0.04, 0.9, 0.04, 0.48, 1.45, 0.88, "steelDark")], "")

# ---------------- medical ----------------
add("medical", "hospital_bed", [box(0.9, 0.12, 2.0, 0, 0.45, 0, "bed"), box(0.9, 0.3, 0.05, 0, 0.45, -1.0, "steel"), box(0.04, 0.35, 1.2, 0.45, 0.55, 0.1, "steel"), box(0.04, 0.35, 1.2, -0.45, 0.55, 0.1, "steel"), box(0.5, 0.07, 0.3, 0, 0.57, -0.85, "pillow")] + [cyl(0.05, 0.04, sx * 0.4, 0, sz * 0.9, "black") for sx in (-1, 1) for sz in (-1, 1)] + [box(0.8, 0.35, 1.8, 0, 0.12, 0, "steelDark")], "ward")
add("medical", "exam_table", [box(0.65, 0.1, 1.8, 0, 0.7, 0, "fabric3"), box(0.4, 0.7, 0.4, 0, 0, 0, "steelDark"), box(0.55, 0.05, 0.5, 0, 0, 0, "steel")], "clinic")
add("medical", "iv_stand", [cyl(0.2, 0.03, 0, 0, 0, "steel"), cyl(0.015, 1.9, 0, 0.03, 0, "steel"), box(0.25, 0.02, 0.02, 0, 1.9, 0, "steel"), box(0.1, 0.2, 0.04, 0, 1.65, 0, "glass")], "drip")
add("medical", "wheelchair", [box(0.5, 0.05, 0.45, 0, 0.5, 0, "dark"), box(0.5, 0.45, 0.04, 0, 0.55, -0.22, "dark"), cyl(0.3, 0.04, -0.3, 0.0, -0.1, "black"), cyl(0.3, 0.04, 0.3, 0.0, -0.1, "black"), cyl(0.08, 0.03, -0.25, 0, 0.3, "black"), cyl(0.08, 0.03, 0.25, 0, 0.3, "black")], "")

# ---------------- outdoor, structure, plants ----------------
add("structure", "door_single", [box(0.1, 2.1, 0.1, -0.5, 0, 0, "woodDark"), box(0.1, 2.1, 0.1, 0.5, 0, 0, "woodDark"), box(1.1, 0.1, 0.1, 0, 2.1, 0, "woodDark"), box(0.9, 2.0, 0.04, 0, 0, 0.02, "woodLight"), box(0.04, 0.12, 0.08, 0.35, 1.0, 0.05, "steel")], "doorway")
add("structure", "door_double", [box(0.1, 2.1, 0.1, -0.95, 0, 0, "woodDark"), box(0.1, 2.1, 0.1, 0.95, 0, 0, "woodDark"), box(2.0, 0.1, 0.1, 0, 2.1, 0, "woodDark"), box(0.9, 2.0, 0.04, -0.45, 0, 0.02, "woodLight"), box(0.9, 2.0, 0.04, 0.45, 0, 0.02, "woodLight")], "doorway")
add("structure", "window", [box(1.2, 1.2, 0.06, 0, 0.9, 0, "glass"), box(1.3, 0.06, 0.1, 0, 0.84, 0, "white"), box(1.3, 0.06, 0.1, 0, 2.1, 0, "white"), box(0.06, 1.26, 0.1, -0.62, 0.87, 0, "white"), box(0.06, 1.26, 0.1, 0.62, 0.87, 0, "white"), box(0.03, 1.2, 0.08, 0, 0.9, 0, "white")], "glass")
add("structure", "stairs_straight", [box(1.0, 0.18 * (i + 1), 0.28, 0, 0, i * 0.28, "concrete") for i in range(14)], "steps")
add("structure", "ramp", [box(1.5, 0.15, 3.0, 0, 0, 0, "concrete")] + [box(1.5, 0.15 + i * 0.1, 0.3, 0, 0, 1.35 - i * 0.3, "concrete") for i in range(10)], "")
add("structure", "railing", [box(0.05, 1.0, 0.05, x, 0, 0, "steel") for x in (-0.95, 0, 0.95)] + [box(2.0, 0.04, 0.04, 0, 1.0, 0, "steel"), box(2.0, 0.03, 0.03, 0, 0.5, 0, "steel")], "")
add("structure", "ceiling_light_panel", [box(1.2, 0.05, 0.6, 0, 2.7, 0, "white")], "")
add("structure", "ceiling_fan", [cyl(0.05, 0.15, 0, 2.5, 0, "steelDark")] + [box(0.6, 0.02, 0.1, math.cos(a) * 0.35, 2.5, math.sin(a) * 0.35, "wood", -a) for a in (0, 1.57, 3.14, 4.71)], "")
add("structure", "radiator", [box(1.0, 0.6, 0.08, 0, 0.15, 0, "white")] + [box(0.02, 0.58, 0.08, -0.45 + i * 0.1, 0.16, 0, "offwhite") for i in range(10)], "heater")
add("structure", "pipe_run", [cyl(0.06, 3.0, 0, 0, 0, "steel"), box(0.2, 0.04, 0.15, 0, 1.0, 0, "steelDark"), box(0.2, 0.04, 0.15, 0, 2.0, 0, "steelDark")], "")
add("structure", "sign_post", [cyl(0.03, 2.0, 0, 0, 0, "steelDark"), box(0.5, 0.4, 0.03, 0, 1.6, 0, "blue")], "")
add("outdoor", "tree_round", [cyl(0.12, 1.4, 0, 0, 0, "woodDark"), sph(0.9, 0, 2.0, 0, "leaf"), sph(0.6, 0.4, 2.5, 0.2, "leaf2")], "")
add("outdoor", "tree_tall", [cyl(0.1, 2.2, 0, 0, 0, "woodDark"), box(0.9, 0.9, 0.9, 0, 2.2, 0, "leaf"), box(0.6, 0.7, 0.6, 0, 3.1, 0, "leaf2")], "")
add("outdoor", "hedge", [box(1.6, 0.9, 0.6, 0, 0, 0, "leaf")], "")
add("outdoor", "bush", [sph(0.5, 0, 0.5, 0, "leaf"), sph(0.35, 0.35, 0.35, 0.1, "leaf2")], "")
add("outdoor", "plant_pot", [cyl(0.2, 0.4, 0, 0, 0, "pot"), sph(0.25, 0, 0.65, 0, "leaf"), sph(0.17, 0.12, 0.85, 0.05, "leaf2")], "houseplant")
add("outdoor", "plant_tall", [cyl(0.25, 0.4, 0, 0, 0, "pot"), cyl(0.03, 0.9, 0, 0.4, 0, "woodDark"), sph(0.3, 0, 1.45, 0, "leaf"), sph(0.22, 0.1, 1.8, 0, "leaf2")], "")
add("outdoor", "park_bench", [box(1.6, 0.05, 0.5, 0, 0.45, 0, "wood"), box(1.6, 0.4, 0.04, 0, 0.5, -0.24, "wood"), box(0.06, 0.45, 0.45, -0.7, 0, 0, "steelDark"), box(0.06, 0.45, 0.45, 0.7, 0, 0, "steelDark")], "")
add("outdoor", "street_lamp", [cyl(0.05, 4.0, 0, 0, 0, "steelDark"), box(0.6, 0.06, 0.2, 0.25, 4.0, 0, "steelDark"), box(0.3, 0.04, 0.15, 0.45, 3.96, 0, "yellow")], "")
add("outdoor", "parked_car", [box(1.8, 0.5, 4.2, 0, 0.3, 0, "blue"), box(1.5, 0.5, 2.1, 0, 0.8, -0.2, "glass"), box(1.5, 0.04, 2.0, 0, 1.3, -0.2, "blue")] + [cyl(0.32, 0.22, sx * 0.9, 0, sz * 1.3, "rubber") for sx in (-1, 1) for sz in (-1, 1)], "vehicle")
add("outdoor", "delivery_van", [box(2.0, 1.9, 4.8, 0, 0.35, 0, "white"), box(1.8, 0.7, 0.04, 0, 1.2, 2.4, "glass"), box(2.02, 0.2, 4.82, 0, 0.5, 0, "blue")] + [cyl(0.36, 0.25, sx * 1.0, 0, sz * 1.5, "rubber") for sx in (-1, 1) for sz in (-1, 1)], "truck vehicle")
add("outdoor", "pallet_stack_outdoor", [box(1.2, 0.04, 0.8, 0, 0.12 + i * 0.15, 0, "pine") for i in range(5)], "")

# ---------------- people (simple stand-ins for scale) ----------------
def person(h, shirt, name):
    legs_h = h * 0.47
    return [box(0.13, legs_h, 0.14, -0.09, 0, 0, "dark"), box(0.13, legs_h, 0.14, 0.09, 0, 0, "dark"), box(0.4, h * 0.33, 0.22, 0, legs_h, 0, shirt), box(0.09, h * 0.3, 0.1, -0.25, legs_h + h * 0.03, 0, shirt), box(0.09, h * 0.3, 0.1, 0.25, legs_h + h * 0.03, 0, shirt), sph(h * 0.065, 0, h * 0.93, 0, "skin")]
add("people", "person_adult", person(1.75, "blue", "a"), "human scale")
add("people", "person_worker", person(1.75, "orange", "w"), "human scale hi-vis")
add("people", "person_child", person(1.2, "green", "c"), "human scale")

# ---------------- output ----------------
SIZE_NOTE = "Real sizes in metres. Every prefab sits on y = 0, is centred on x/z = 0 and faces +z (fronts, doors and screens point to +z)."
doc = {"format": "spacer-scene", "version": 1, "units": "metres, y up, base of each prefab on y = 0",
       "about": "Spacer prop library. " + SIZE_NOTE + " Built by tools/make_library.py; edit that file and run it again, do not hand-edit this one.",
       "materials": M, "prefabs": {k: {"parts": v} for k, v in P.items()}}
def bnd(parts):
    lo = [9e9] * 3; hi = [-9e9] * 3
    for p in parts:
        s = p.get("size") or ([p["radius"] * 2, p["height"], p["radius"] * 2] if p["shape"] == "cylinder" else [p["radius"] * 2] * 3)
        for i in range(3):
            lo[i] = min(lo[i], p["at"][i] - s[i] / 2); hi[i] = max(hi[i], p["at"][i] + s[i] / 2)
    return [round(hi[i] - lo[i], 2) for i in range(3)]
doc["catalog"] = [{"name": n, "category": CAT[n][0], "tags": CAT[n][1].split(), "size": bnd(P[n]), "parts": len(P[n])} for n in P]
here = os.path.dirname(os.path.abspath(__file__))
out = os.path.join(here, "..", "public", "assets", "scenes", "library.json")
json.dump(doc, open(out, "w"), separators=(",", ":"))
print(len(P), "props,", sum(len(v) for v in P.values()), "parts ->", os.path.relpath(out))
