"""
SUPERSEDED: the Lab now builds these props from public/assets/scenes/props.json in the browser (no Blender needed).
Kept only as the original recipe and for ?props=glb.

Builds the prop models used by the Lab (crate, shelf, desk, chair, plant) and exports one GLB.
Each prop fits a 0.5 m x 0.5 m map cell, base on the floor, real height.

  pip install bpy        (or run inside Blender: blender -b -P tools/make_props.py)
  python3 tools/make_props.py public/assets/models/props.glb
"""
import sys, math
import bpy

out = sys.argv[1] if len(sys.argv) > 1 else "props.glb"
if "--" in sys.argv:
    out = sys.argv[sys.argv.index("--") + 1]

bpy.ops.wm.read_factory_settings(use_empty=True)
mats = {}


def mat(name, rgb, rough=0.7):
    if name not in mats:
        m = bpy.data.materials.new(name)
        m.use_nodes = True
        b = m.node_tree.nodes["Principled BSDF"]
        b.inputs["Base Color"].default_value = (rgb[0], rgb[1], rgb[2], 1)
        b.inputs["Roughness"].default_value = rough
        mats[name] = m
    return mats[name]


def box(parts, name, size, loc, m, rot_z=0.0):
    bpy.ops.mesh.primitive_cube_add(size=1, location=loc)
    o = bpy.context.active_object
    o.scale = size
    o.rotation_euler[2] = rot_z
    o.data.materials.append(m)
    parts.append(o)


def cyl(parts, name, r, h, loc, m, verts=16):
    bpy.ops.mesh.primitive_cylinder_add(radius=r, depth=h, vertices=verts, location=(loc[0], loc[1], loc[2] + h / 2))
    o = bpy.context.active_object
    o.data.materials.append(m)
    parts.append(o)


def ball(parts, r, loc, m):
    bpy.ops.mesh.primitive_ico_sphere_add(radius=r, subdivisions=2, location=loc)
    o = bpy.context.active_object
    o.data.materials.append(m)
    parts.append(o)


def finish(parts, name):
    bpy.ops.object.select_all(action="DESELECT")
    for o in parts:
        o.select_set(True)
    bpy.context.view_layer.objects.active = parts[0]
    bpy.ops.object.join()
    o = bpy.context.active_object
    o.name = name
    bpy.ops.object.shade_flat()
    return o


wood = mat("wood", (0.62, 0.45, 0.28))
card = mat("cardboard", (0.78, 0.62, 0.40))
card2 = mat("cardboard2", (0.70, 0.54, 0.34))
steel = mat("steel", (0.55, 0.60, 0.68), 0.4)
blue = mat("blue", (0.20, 0.45, 0.80))
white = mat("white", (0.92, 0.93, 0.95))
dark = mat("dark", (0.15, 0.17, 0.22))
pot = mat("pot", (0.75, 0.40, 0.25))
leaf = mat("leaf", (0.20, 0.60, 0.32))
leaf2 = mat("leaf2", (0.28, 0.70, 0.38))
soil = mat("soil", (0.25, 0.18, 0.12))

# crate: pallet with two stacked boxes (0.76 m)
p = []
box(p, "pallet", (0.48, 0.48, 0.10), (0, 0, 0.05), wood)
box(p, "b1", (0.44, 0.44, 0.34), (0, 0, 0.27), card)
box(p, "b2", (0.38, 0.38, 0.30), (0, 0, 0.59), card2, rot_z=0.15)
box(p, "tape", (0.45, 0.06, 0.345), (0, 0, 0.27), white)
finish(p, "crate")

# shelf: steel frame, four boards, a few boxes (1.6 m)
p = []
for sx in (-0.22, 0.22):
    for sy in (-0.21, 0.21):
        box(p, "post", (0.035, 0.035, 1.6), (sx, sy, 0.8), steel)
for z in (0.08, 0.58, 1.08, 1.56):
    box(p, "board", (0.50, 0.46, 0.03), (0, 0, z), blue)
box(p, "i1", (0.20, 0.30, 0.22), (-0.10, 0, 0.20), card)
box(p, "i2", (0.18, 0.26, 0.30), (0.12, 0, 0.25), card2)
box(p, "i3", (0.30, 0.30, 0.24), (0, 0, 0.72), card)
box(p, "i4", (0.16, 0.30, 0.20), (0.14, 0, 1.20), white)
box(p, "i5", (0.20, 0.24, 0.26), (-0.12, 0, 1.22), card2)
finish(p, "shelf")

# desk unit: top 0.72 m, legs, drawer (two units side by side make a 1 m desk)
p = []
box(p, "top", (0.50, 0.50, 0.04), (0, 0, 0.72), wood)
for sx in (-0.22, 0.22):
    for sy in (-0.22, 0.22):
        box(p, "leg", (0.04, 0.04, 0.70), (sx, sy, 0.35), dark)
box(p, "drawer", (0.40, 0.40, 0.14), (0, 0, 0.60), steel)
box(p, "mon", (0.30, 0.03, 0.20), (0, -0.10, 0.86), dark)
box(p, "monstand", (0.04, 0.04, 0.10), (0, -0.10, 0.78), dark)
finish(p, "desk")

# chair: faces +Y in Blender (-Z after export, toward the top of the map)
p = []
box(p, "seat", (0.36, 0.36, 0.05), (0, 0, 0.45), blue)
for sx in (-0.15, 0.15):
    for sy in (-0.15, 0.15):
        box(p, "leg", (0.035, 0.035, 0.43), (sx, sy, 0.215), dark)
box(p, "back", (0.36, 0.04, 0.40), (0, -0.17, 0.70), blue)
box(p, "backpost", (0.04, 0.04, 0.12), (0, -0.17, 0.52), dark)
finish(p, "chair")

# plant: pot, soil, stem, leaf balls (1.0 m)
p = []
cyl(p, "pot", 0.13, 0.26, (0, 0, 0), pot)
cyl(p, "soil", 0.115, 0.02, (0, 0, 0.26), soil)
cyl(p, "stem", 0.018, 0.55, (0, 0, 0.27), leaf)
ball(p, 0.17, (0, 0, 0.88), leaf)
ball(p, 0.12, (0.10, 0.04, 0.72), leaf2)
ball(p, 0.12, (-0.09, -0.05, 0.66), leaf2)
ball(p, 0.10, (0.02, 0.10, 0.98), leaf2)
finish(p, "plant")

bpy.ops.export_scene.gltf(filepath=out, export_format="GLB", export_yup=True, export_apply=True)
print("wrote", out)
