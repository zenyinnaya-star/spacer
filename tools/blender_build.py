"""
Spacers: turn a saved map.json into a 3D building in Blender.

Run (headless):
  blender -b -P blender_build.py -- sample_map.json --glb spacers_map.glb
  blender -b -P blender_build.py -- sample_map.json --render flythrough.mp4 --frames 240
  blender -b -P blender_build.py -- --blend spacers_map.blend      (no map file = built-in demo floor plan)

Map JSON comes from the "Copy map JSON" button in the Mapping Lab.
Heights: cells the drone measured use the measured height; others use --assumed (default 2.5 m).
"""
import bpy, bmesh, json, sys, math, argparse
from mathutils import Vector

argv = sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else []
ap = argparse.ArgumentParser()
ap.add_argument("map", nargs="?", help="map.json from the Mapping Lab")
ap.add_argument("--glb", help="export a .glb model")
ap.add_argument("--blend", help="save a .blend file")
ap.add_argument("--render", help="render a fly-through video (.mp4)")
ap.add_argument("--frames", type=int, default=240)
ap.add_argument("--assumed", type=float, default=2.5)
ap.add_argument("--eye", type=float, default=1.5, help="camera height in metres")
a = ap.parse_args(argv)

DEMO = [
"########################", "#......#...............#", "#......#...ss...ss.....#", "#..b...#...ss...ss.....#",
"#......................#", "####.####.......########", "#......#.......#.......#", "#......#..b....#.......#",
"#..............#...bb..#", "#......#.......#.......#", "#......#########.......#", "#......................#",
"#..ss..........ss......#", "#..ss..........ss..b...#", "#......................#", "########################"]
DEMO_H = {"#": 2.5, "b": 0.8, "s": 1.6}

if a.map:
    m = json.load(open(a.map))
    cs, W, H = m["cell_size"], m["width"], m["height"]
    grid, heights, paths = m["grid"], m["heights"], m.get("paths", {})
    assumed = m.get("assumed_height", a.assumed) if a.assumed == 2.5 else a.assumed
else:
    cs, W, H, assumed, paths = 0.5, 24, 16, a.assumed, {}
    grid = ["".join("#" if c in DEMO_H else ("." ) for c in row) for row in DEMO]
    heights = [[DEMO_H.get(c) for c in row] for row in DEMO]

# ---- scene reset
bpy.ops.wm.read_factory_settings(use_empty=True)
scene = bpy.context.scene

def mat(name, rgb, rough=0.8):
    mt = bpy.data.materials.new(name)
    mt.use_nodes = True
    b = mt.node_tree.nodes["Principled BSDF"]
    b.inputs["Base Color"].default_value = (*rgb, 1)
    b.inputs["Roughness"].default_value = rough
    return mt

m_floor = mat("Floor", (0.85, 0.88, 0.89))
m_wall = mat("Wall", (0.20, 0.33, 0.40))
m_shelf = mat("Shelf", (0.33, 0.52, 0.62))
m_box = mat("Box", (0.53, 0.69, 0.77))
m_assumed = mat("AssumedHeight", (0.60, 0.66, 0.69))

# ---- geometry: one merged mesh of boxes. Map row 0 is the top, so Y = (H - row) * cs.
bm = bmesh.new()
mats = [m_wall, m_shelf, m_box, m_assumed]

def add_box(x0, y0, x1, y1, h, mi):
    v = [bm.verts.new(p) for p in ((x0, y0, 0), (x1, y0, 0), (x1, y1, 0), (x0, y1, 0),
                                  (x0, y0, h), (x1, y0, h), (x1, y1, h), (x0, y1, h))]
    for f in ((0, 3, 2, 1), (4, 5, 6, 7), (0, 1, 5, 4), (1, 2, 6, 5), (2, 3, 7, 6), (3, 0, 4, 7)):
        face = bm.faces.new([v[i] for i in f])
        face.material_index = mi

free_cells = []
for r in range(H):
    for c in range(W):
        ch = grid[r][c]
        if ch == ".":
            free_cells.append((c, r))
        if ch != "#":
            continue
        h = heights[r][c]
        measured = h is not None
        h = h if measured else assumed
        mi = 3 if not measured else (0 if h >= 2.0 else (1 if h >= 1.0 else 2))
        x0, y0 = c * cs, (H - r - 1) * cs
        add_box(x0, y0, x0 + cs, y0 + cs, max(0.05, h), mi)

me = bpy.data.meshes.new("Walls")
bm.to_mesh(me); bm.free()
for mt in mats:
    me.materials.append(mt)
walls = bpy.data.objects.new("Walls", me)
scene.collection.objects.link(walls)

bpy.ops.mesh.primitive_plane_add(size=1, location=(W * cs / 2, H * cs / 2, 0))
fl = bpy.context.active_object
fl.name = "Floor"; fl.scale = (W * cs, H * cs, 1); fl.data.materials.append(m_floor)

# ---- light + world
bpy.ops.object.light_add(type="SUN", location=(W * cs / 2, H * cs / 2, 10))
bpy.context.active_object.data.energy = 3.0
bpy.context.active_object.rotation_euler = (math.radians(40), math.radians(15), math.radians(30))
scene.world = bpy.data.worlds.new("World")
scene.world.use_nodes = True
scene.world.node_tree.nodes["Background"].inputs[0].default_value = (0.72, 0.78, 0.82, 1)
scene.world.node_tree.nodes["Background"].inputs[1].default_value = 0.9

# ---- fly-through path: robot trail if present, else a loop through the free cells
def to_xy(p):  # trail points are metres with y down, same as map rows
    return Vector((p[0], H * cs - p[1], a.eye))

route = []
if paths:
    longest = max(paths.values(), key=len)
    route = [to_xy(p) for p in longest]
if len(route) < 8:
    pts = sorted(free_cells, key=lambda t: (t[1] // 3, t[0] if (t[1] // 3) % 2 == 0 else -t[0]))
    route = [Vector(((c + .5) * cs, (H - r - .5) * cs, a.eye)) for c, r in pts]
step = max(1, len(route) // 160)
route = route[::step]

def at(t):  # t in 0..1 along the route
    f = t * (len(route) - 1)
    i = min(int(f), len(route) - 2)
    return route[i].lerp(route[i + 1], f - i)

bpy.ops.object.camera_add()
cam = bpy.context.active_object
cam.data.lens = 22
scene.camera = cam
bpy.ops.object.empty_add(type="PLAIN_AXES")
look = bpy.context.active_object
tc = cam.constraints.new("TRACK_TO")
tc.target = look; tc.track_axis = "TRACK_NEGATIVE_Z"; tc.up_axis = "UP_Y"

scene.frame_start, scene.frame_end = 1, a.frames
for f in range(1, a.frames + 1, 4):
    t = (f - 1) / (a.frames - 1)
    cam.location = at(t); cam.keyframe_insert("location", frame=f)
    look.location = at(min(1.0, t + 0.04)); look.keyframe_insert("location", frame=f)

# ---- outputs
if a.glb:
    bpy.ops.export_scene.gltf(filepath=a.glb, export_format="GLB", use_selection=False)
    print("wrote", a.glb)
if a.blend:
    bpy.ops.wm.save_as_mainfile(filepath=a.blend)
    print("wrote", a.blend)
if a.render:
    try:
        scene.render.engine = "BLENDER_EEVEE_NEXT"
    except TypeError:
        scene.render.engine = "BLENDER_EEVEE"
    scene.render.resolution_x, scene.render.resolution_y = 1280, 720
    scene.render.fps = 24
    scene.render.image_settings.file_format = "FFMPEG"
    scene.render.ffmpeg.format = "MPEG4"
    scene.render.ffmpeg.codec = "H264"
    scene.render.filepath = a.render
    bpy.ops.render.render(animation=True)
    print("wrote", a.render)
