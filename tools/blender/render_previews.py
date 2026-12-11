"""
Renders the preview pictures of the "SpacerBuild" scene. Run spacer_scene.py first.

    exec(open(REPO + "/tools/blender/render_previews.py").read(), {"OUT": folder, "ONLY": None})

ONLY may be a list of view names to re-render.
"""
import math
import os

import bpy
from mathutils import Vector

scene = bpy.data.scenes["SpacerBuild"]
bpy.context.window.scene = scene
os.makedirs(OUT, exist_ok=True)
cols = {c.name.split(".")[0]: c for c in scene.collection.children}
WAREHOUSE = ["Floor", "WallsLow", "WallsUp", "Ceiling", "Props", "Doors", "Lights"]


def P(x, z, h=0.0):
    return Vector((x, -z, h))


scene.render.engine = "BLENDER_EEVEE"
scene.eevee.taa_render_samples = 48
scene.eevee.use_raytracing = True
scene.view_settings.exposure = 0.35
scene.render.resolution_x, scene.render.resolution_y = 1600, 900
scene.render.image_settings.file_format = "PNG"

cam = scene.objects.get("PreviewCam")
if not cam:
    cam = bpy.data.objects.new("PreviewCam", bpy.data.cameras.new("PreviewCam"))
    scene.collection.objects.link(cam)
scene.camera = cam

# studio set for the vehicle close-ups
studio = scene.collection.children.get("Studio")
if not studio:
    studio = bpy.data.collections.new("Studio")
    scene.collection.children.link(studio)
    me = bpy.data.meshes.new("StudioFloor")
    me.from_pydata([(-4, -4, 0), (4, -4, 0), (4, 4, 0), (-4, 4, 0)], [], [[0, 1, 2, 3]])
    m = bpy.data.materials.new("studio")
    m.use_nodes = True
    m.node_tree.nodes["Principled BSDF"].inputs["Base Color"].default_value = (0.32, 0.34, 0.37, 1)
    m.node_tree.nodes["Principled BSDF"].inputs["Roughness"].default_value = 0.5
    me.materials.append(m)
    studio.objects.link(bpy.data.objects.new("StudioFloor", me))
    for name, loc, power, size in (("Key", (0.9, -0.9, 1.3), 16, 0.7), ("Fill", (-1.2, -0.3, 0.7), 6, 1.0),
                                   ("Rim", (-0.2, 1.1, 0.9), 12, 0.6)):
        l = bpy.data.lights.new(name, "AREA")
        l.energy, l.size = power, size
        o = bpy.data.objects.new(name, l)
        o.location = loc
        o.rotation_euler = (-Vector(loc)).to_track_quat("-Z", "Y").to_euler()
        studio.objects.link(o)

car1, car2, drone = scene.objects["Car_R1"], scene.objects["Car_R2"], scene.objects["Drone"]


def show(names):
    for name, c in list(cols.items()) + [("Studio", studio)]:
        c.hide_render = name not in names
        c.hide_viewport = name not in names


def place(obj, loc, heading=0.0):
    obj.location = loc
    obj.rotation_euler = (0, 0, heading)


def shoot(name, loc, target, vfov=None, ortho=None, up="Y"):
    if ONLY and name not in ONLY:
        return
    d = cam.data
    cam.location = loc
    cam.rotation_euler = (Vector(target) - Vector(loc)).to_track_quat("-Z", up).to_euler()
    d.type = "ORTHO" if ortho else "PERSP"
    if ortho:
        d.ortho_scale = ortho
    else:
        d.sensor_fit = "VERTICAL"
        d.angle_y = math.radians(vfov)
    d.clip_start = 0.02
    scene.render.filepath = os.path.join(OUT, name + ".png")
    bpy.ops.render.render(write_still=True)


# ---- vehicles in the studio
show(["Studio", "CarR1"])
place(car1, (0, 0, 0))
shoot("car_front", (0.95, 0.0, 0.24), (0, 0, 0.15), vfov=24)
shoot("car_side", (0.0, -0.95, 0.2), (0, 0, 0.15), vfov=28)
shoot("car_top", (0.0, 0.0, 1.3), (0, 0, 0.1), ortho=0.7)
show(["Studio", "CarR1", "CarR2"])
place(car1, (0.05, -0.17, 0), math.radians(-20))
place(car2, (-0.05, 0.19, 0), math.radians(-20))
shoot("cars_both", (0.85, -0.75, 0.55), (0, 0, 0.12), vfov=30)
show(["Studio", "Drone"])
place(drone, (0, 0, 0.06), math.radians(-12))
shoot("drone", (0.72, -0.55, 0.46), (0, 0, 0.14), vfov=30)

# ---- warehouse
place(car1, P(2.75, 2.25), 0.0)
place(car2, P(10.5, 4.6), math.radians(90))
place(drone, P(4.6, 2.15, 1.75), math.radians(-15))
vehicles = ["CarR1", "CarR2", "Drone"]
show(WAREHOUSE + vehicles)
shoot("tour_start", P(1.25, 2.25, 1.55), P(3.25, 2.25, 1.5), vfov=70)
place(drone, P(6.6, 2.15, 1.85), math.radians(-15))
shoot("warehouse_aisle", P(4.15, 2.35, 1.85), P(7.4, 1.45, 0.8), vfov=68)
shoot("warehouse_exit", P(9.1, 2.25, 1.55), P(11.6, 1.95, 1.3), vfov=62)
shoot("warehouse_entrance", P(2.75, 2.1, 1.55), P(0.4, 1.95, 1.3), vfov=66)
shoot("warehouse_loading", P(11.25, 5.65, 1.9), P(9.4, 7.9, 0.55), vfov=66)
shoot("warehouse_office", P(0.8, 5.9, 1.8), P(3.2, 3.4, 0.6), vfov=62)

# ---- 3D view: roof off, walls cut to 1 m, same camera as the Lab
show([n for n in WAREHOUSE if n not in ("Ceiling", "WallsUp")] + vehicles)
shoot("top_3d", P(10.57, 13.47, 9.24), P(6, 4, 0), vfov=45)
show(WAREHOUSE + vehicles)
