"""
Builds the Spacer warehouse, the two rovers and the drone in Blender (scene "SpacerBuild").

Run inside Blender with REPO set to the repository root:
    exec(open(REPO + "/tools/blender/spacer_scene.py").read(), {"REPO": REPO})

Warehouse positions are written in the Lab's map coordinates (x east, z south, h up, metres);
P() turns them into Blender coordinates, so the glTF export lands on the Lab's grid.
Textures: public/textures/gen_*.jpg (made with Higgsfield). If one is missing, a procedural
stand-in is generated here instead.
"""
import math
import os
import random

import bmesh
import bpy
import numpy as np
from mathutils import Euler, Matrix, Vector

TEX_DIR = os.path.join(REPO, "public", "textures")
os.makedirs(TEX_DIR, exist_ok=True)
rng = random.Random(7)

# Same layout as MAZE (level C) in public/js/lab.js.
MAZE = [
    "########################",
    "#p.....#...............#",
    "#......#...ss...ss.....#",
    "#..b...#...ss...ss.....#",
    "#......................#",
    "####.####.......########",
    "#....dd#.......#.......#",
    "#....c.#..b....#.......#",
    "#..............#...bb..#",
    "#p.....#.......#.......#",
    "#......#########.......#",
    "#......................#",
    "#..ss..........ss......#",
    "#..ss..........ss..b...#",
    "#......................#",
    "########################",
]
W, H, CS, WALL_H, SPLIT_H = 24, 16, 0.5, 2.5, 1.0
DOOR_Z0, DOOR_Z1, DOOR_H = 1.5, 2.5, 2.1        # entrance (west) and exit (east)
DOCK_X0, DOCK_X1, DOCK_H = 9.0, 11.0, 2.0       # loading dock in the south wall


def P(x, z, h=0.0):
    return Vector((x, -z, h))


# ---------------------------------------------------------------- scene
SCENE_NAME = "SpacerBuild"
old = bpy.data.scenes.get(SCENE_NAME)
if old:
    for o in list(old.collection.all_objects):
        bpy.data.objects.remove(o, do_unlink=True)
    for c in list(old.collection.children):
        bpy.data.collections.remove(c)
    scene = old
else:
    scene = bpy.data.scenes.new(SCENE_NAME)
bpy.context.window.scene = scene
for block in (bpy.data.meshes, bpy.data.lights, bpy.data.cameras, bpy.data.curves, bpy.data.materials, bpy.data.images):
    for d in list(block):
        if d.get("spacer") and d.users == 0:
            block.remove(d)


def collection(name):
    c = bpy.data.collections.new(name)
    scene.collection.children.link(c)
    return c


C_FLOOR, C_LOW, C_UP, C_CEIL, C_PROPS, C_DOORS, C_LIGHTS = (
    collection(n) for n in ("Floor", "WallsLow", "WallsUp", "Ceiling", "Props", "Doors", "Lights"))
C_R1, C_R2, C_DRONE = collection("CarR1"), collection("CarR2"), collection("Drone")


# ---------------------------------------------------------------- textures
def _noise(size, cells, seed):
    """Tileable value noise in 0..1."""
    g = np.random.default_rng(seed).random((cells, cells))
    t = np.arange(size) * cells / size
    i = t.astype(int)
    f = t - i
    f = f * f * (3 - 2 * f)
    a, b = i % cells, (i + 1) % cells
    top = g[np.ix_(a, a)] * (1 - f) + g[np.ix_(a, b)] * f
    bot = g[np.ix_(b, a)] * (1 - f) + g[np.ix_(b, b)] * f
    return top * (1 - f[:, None]) + bot * f[:, None]


def _fbm(size, seed, base=4, octaves=5):
    out, amp, tot = 0, 1.0, 0
    for o in range(octaves):
        out = out + amp * _noise(size, base * 2 ** o, seed + o)
        tot += amp
        amp *= 0.55
    return out / tot


def _save(name, rgb):
    """A generated image in public/textures/gen_<name>.jpg wins over the procedural one."""
    given = os.path.join(TEX_DIR, "gen_" + name + ".jpg")
    if os.path.exists(given):
        img = bpy.data.images.load(given)
        img["spacer"] = True
        return img
    size = rgb.shape[0]
    img = bpy.data.images.new(name, size, size, alpha=False)
    img["spacer"] = True
    rgba = np.ones((size, size, 4), dtype=np.float32)
    rgba[..., :3] = np.clip(rgb, 0, 1)
    img.pixels.foreach_set(rgba.ravel())
    img.filepath_raw = os.path.join(TEX_DIR, name + ".jpg")
    img.file_format = "JPEG"
    img.save()
    return img


def _tint(color, shade):
    return np.array(color)[None, None, :] * shade[..., None]


def make_textures():
    out = {}
    grime = _fbm(1024, 40, 3, 6)
    speck = np.random.default_rng(1).random((1024, 1024))
    shade = 1 + (_fbm(1024, 10) - 0.5) * 0.35 - np.clip(grime - 0.58, 0, 1) * 0.5
    shade -= (speck > 0.992) * 0.12
    out["floor"] = _save("floor_concrete", _tint((0.58, 0.59, 0.60), shade))
    shade = 1 + (_fbm(512, 20, 8) - 0.5) * 0.12 - np.clip(_fbm(512, 21, 3) - 0.62, 0, 1) * 0.35
    out["wall"] = _save("wall_paint", _tint((0.83, 0.82, 0.77), shade))
    x = np.arange(512) / 512
    rib = 0.88 + 0.2 * np.clip(np.sin(x * 2 * math.pi * 8) * 1.8, -1, 1) * 0.6
    shade = rib[None, :] * (1 + (_fbm(512, 30) - 0.5) * 0.18)
    out["metal"] = _save("wall_corrugated", _tint((0.50, 0.58, 0.66), shade))
    shade = 1 + (_fbm(256, 50, 8) - 0.5) * 0.18
    card = _tint((0.70, 0.52, 0.33), shade)
    card[:, 108:148] = _tint((0.80, 0.66, 0.42), shade)[:, 108:148]
    card[40:100, 160:232] = (0.90, 0.90, 0.88)
    for row in (52, 62, 72):
        card[row:row + 4, 170:222] = (0.25, 0.25, 0.27)
    out["card"] = _save("cardboard", card)
    shade = 1 + (_fbm(256, 60, 32) - 0.5) * 0.3
    shade *= np.where((np.arange(256) % 64) < 3, 0.55, 1.0)[:, None]
    out["wood"] = _save("pallet_wood", _tint((0.68, 0.52, 0.32), shade))
    return out


TEX = make_textures()


# ---------------------------------------------------------------- materials
def _lin(c):
    return tuple(v / 12.92 if v <= 0.04045 else ((v + 0.055) / 1.055) ** 2.4 for v in c)


MATS, TILE = {}, {}


def mat(name, color=(0.5, 0.5, 0.5), rough=0.6, metal=0.0, tex=None, tile=1.0, emit=0.0):
    if name in MATS:
        return MATS[name]
    m = bpy.data.materials.new("sp_" + name)
    m["spacer"] = True
    m.use_nodes = True
    b = m.node_tree.nodes["Principled BSDF"]
    b.inputs["Base Color"].default_value = (*_lin(color), 1)
    b.inputs["Roughness"].default_value = rough
    b.inputs["Metallic"].default_value = metal
    if tex:
        n = m.node_tree.nodes.new("ShaderNodeTexImage")
        n.image = TEX[tex]
        m.node_tree.links.new(n.outputs["Color"], b.inputs["Base Color"])
    if emit:
        b.inputs["Emission Color"].default_value = (*_lin(color), 1)
        b.inputs["Emission Strength"].default_value = emit
    MATS[name] = m
    TILE[m.name] = tile          # metres per texture repeat; 0 means one image per face
    return m


floor_m = mat("floor", tex="floor", rough=0.22, tile=4.0)
paint_m = mat("paint", tex="wall", rough=0.85, tile=2.0)
metal_m = mat("cladding", tex="metal", rough=0.45, metal=0.3, tile=2.0)
card_m = mat("card", tex="card", rough=0.9, tile=0)
wood_m = mat("wood", tex="wood", rough=0.8, tile=0.6)
skirt_m = mat("skirting", (0.20, 0.25, 0.33), 0.7)
cap_m = mat("wallcap", (0.46, 0.50, 0.57), 0.8)
steel_m = mat("steel", (0.55, 0.58, 0.62), 0.35, 0.8)
upright_m = mat("upright", (0.12, 0.30, 0.62), 0.45, 0.4)
beam_m = mat("rackbeam", (0.93, 0.45, 0.08), 0.45, 0.3)
roof_m = mat("roof", (0.34, 0.37, 0.43), 0.9)
dark_m = mat("dark", (0.07, 0.08, 0.10), 0.55)
tyre_m = mat("tyre", (0.045, 0.045, 0.05), 0.92)
white_m = mat("white", (0.90, 0.91, 0.93), 0.5)
yellow_m = mat("yellow", (0.97, 0.76, 0.05), 0.5)
door_m = mat("door", (0.18, 0.42, 0.50), 0.5, 0.3)
glass_m = mat("glass", (0.10, 0.20, 0.30), 0.05, 0.6)
lamp_m = mat("lamp", (1.0, 0.96, 0.86), emit=6.0)
cool_m = mat("lampcool", (0.75, 0.87, 1.0), emit=5.0)
guide_m = mat("guide", (0.15, 0.95, 0.50), emit=1.6)
exit_m = mat("exitsign", (0.05, 0.55, 0.25), emit=1.2)
signtext_m = mat("signtext", (0.95, 0.98, 1.0), emit=2.0)
head_m = mat("headlight", (1.0, 0.97, 0.85), emit=5.0)
tail_m = mat("taillight", (1.0, 0.08, 0.05), emit=3.0)
red_m = mat("red", (0.75, 0.06, 0.04), 0.35, 0.2)
led_m = mat("led", (0.2, 0.9, 1.0), emit=5.0)
r1_m = mat("body_r1", (0.07, 0.64, 0.42), 0.28, 0.35)
r2_m = mat("body_r2", (0.91, 0.54, 0.05), 0.28, 0.35)
drone_m = mat("body_drone", (0.54, 0.36, 0.96), 0.28, 0.3)
leaf_m = mat("leaf", (0.18, 0.50, 0.22), 0.7)
leaf2_m = mat("leaf2", (0.30, 0.66, 0.28), 0.7)
trunk_m = mat("trunk", (0.38, 0.26, 0.17), 0.9)
pot_m = mat("pot", (0.72, 0.38, 0.24), 0.8)
fork_m = mat("forklift", (0.95, 0.70, 0.05), 0.4, 0.3)


# ---------------------------------------------------------------- mesh builder
class Mesh:
    """Collects primitives and turns them into one object with one slot per material."""

    def __init__(self):
        self.v, self.f, self.m, self.smooth = [], [], [], []

    def add(self, verts, faces, m, smooth=False):
        base = len(self.v)
        self.v += [Vector(v) for v in verts]
        for face in faces:
            self.f.append([base + i for i in face])
            self.m.append(m)
            self.smooth.append(smooth)

    def _bm(self, bm, matrix, m, smooth):
        bm.verts.ensure_lookup_table()
        bm.verts.index_update()
        self.add([matrix @ v.co for v in bm.verts], [[v.index for v in f.verts] for f in bm.faces], m, smooth)
        bm.free()

    def box(self, center, size, m, bevel=0.0, rot=(0, 0, 0), seg=1):
        bm = bmesh.new()
        bmesh.ops.create_cube(bm, size=1.0)
        bmesh.ops.scale(bm, vec=size, verts=bm.verts)
        if bevel:
            bmesh.ops.bevel(bm, geom=list(bm.edges), offset=bevel, segments=seg, affect="EDGES", profile=0.5)
        self._bm(bm, Matrix.Translation(center) @ Euler(rot).to_matrix().to_4x4(), m, False)

    def cyl(self, center, r, depth, m, seg=16, axis="Z", r2=None, bevel=0.0, smooth=False):
        bm = bmesh.new()
        bmesh.ops.create_cone(bm, cap_ends=True, segments=seg, radius1=r, radius2=r if r2 is None else r2, depth=depth)
        if bevel:
            rims = [e for e in bm.edges if len(e.link_faces) == 2 and abs(e.verts[0].co.z - e.verts[1].co.z) < 1e-6]
            bmesh.ops.bevel(bm, geom=rims, offset=bevel, segments=2, affect="EDGES", profile=0.5)
        rot = {"Z": Matrix(), "X": Matrix.Rotation(math.pi / 2, 4, "Y"), "Y": Matrix.Rotation(-math.pi / 2, 4, "X")}[axis]
        self._bm(bm, Matrix.Translation(center) @ rot, m, smooth)

    def rod(self, a, b, r, m, seg=8):
        a, b = Vector(a), Vector(b)
        bm = bmesh.new()
        bmesh.ops.create_cone(bm, cap_ends=True, segments=seg, radius1=r, radius2=r, depth=(b - a).length)
        q = Vector((0, 0, 1)).rotation_difference((b - a).normalized())
        self._bm(bm, Matrix.Translation((a + b) / 2) @ q.to_matrix().to_4x4(), m, False)

    def ball(self, center, scale, m, sub=2, smooth=True):
        bm = bmesh.new()
        bmesh.ops.create_icosphere(bm, subdivisions=sub, radius=1.0)
        bmesh.ops.scale(bm, vec=scale, verts=bm.verts)
        self._bm(bm, Matrix.Translation(center), m, smooth)

    def torus(self, center, r, tube, m, seg=24, sides=6):
        verts, faces = [], []
        for i in range(seg):
            a = i / seg * 2 * math.pi
            for j in range(sides):
                b = j / sides * 2 * math.pi
                rr = r + tube * math.cos(b)
                verts.append((center[0] + rr * math.cos(a), center[1] + rr * math.sin(a), center[2] + tube * math.sin(b)))
        for i in range(seg):
            for j in range(sides):
                p, q = i * sides, (i + 1) % seg * sides
                faces.append([p + j, q + j, q + (j + 1) % sides, p + (j + 1) % sides])
        self.add(verts, faces, m, True)

    def extrude(self, profile, width, m, bevel=0.0):
        """Side profile in (x, z), extruded across y and rounded."""
        bm = bmesh.new()
        front = [bm.verts.new((x, -width / 2, z)) for x, z in profile]
        face = bm.faces.new(front)
        res = bmesh.ops.extrude_face_region(bm, geom=[face])
        moved = [v for v in res["geom"] if isinstance(v, bmesh.types.BMVert)]
        bmesh.ops.translate(bm, vec=(0, width, 0), verts=moved)
        bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
        if bevel:
            bmesh.ops.bevel(bm, geom=list(bm.edges), offset=bevel, segments=2, affect="EDGES", profile=0.5)
        self._bm(bm, Matrix(), m, False)

    def make(self, name, coll, origin=(0, 0, 0), parent=None):
        origin = Vector(origin)
        me = bpy.data.meshes.new("sp_" + name)
        me["spacer"] = True
        me.from_pydata([tuple(v - origin) for v in self.v], [], self.f)
        slots = []
        for m in self.m:
            if m not in slots:
                slots.append(m)
        for m in slots:
            me.materials.append(m)
        uv = me.uv_layers.new(name="UVMap")
        for poly, m, sm in zip(me.polygons, self.m, self.smooth):
            poly.material_index = slots.index(m)
            poly.use_smooth = sm
            n = poly.normal
            ax = max(range(3), key=lambda i: abs(n[i]))
            u_ax, v_ax = ((1, 2), (0, 2), (0, 1))[ax]
            pts = [self.v[i] for i in self.f[poly.index]]
            tile = TILE[m.name]
            if tile:
                coords = [(p[u_ax] / tile, p[v_ax] / tile) for p in pts]
            else:
                lo = (min(p[u_ax] for p in pts), min(p[v_ax] for p in pts))
                size = (max(p[u_ax] for p in pts) - lo[0] or 1, max(p[v_ax] for p in pts) - lo[1] or 1)
                coords = [((p[u_ax] - lo[0]) / size[0], (p[v_ax] - lo[1]) / size[1]) for p in pts]
            for li, c in zip(poly.loop_indices, coords):
                uv.data[li].uv = c
        o = bpy.data.objects.new(name, me)
        coll.objects.link(o)
        if parent:
            o.parent = parent
            o.location = origin - parent.location
        else:
            o.location = origin
        return o


def mbox(mesh, x, z, h, sx, sz, sh, m, **kw):
    """Box given by its centre on the map and the height of its centre."""
    mesh.box(P(x, z, h), (sx, sz, sh), m, **kw)


def text(body, loc, size, m, coll, rot=(math.pi / 2, 0, 0), name="Text"):
    cu = bpy.data.curves.new("sp_t", "FONT")
    cu["spacer"] = True
    cu.body, cu.size, cu.align_x, cu.align_y, cu.resolution_u = body, size, "CENTER", "CENTER", 2
    cu.materials.append(m)
    o = bpy.data.objects.new(name, cu)
    o.location, o.rotation_euler = loc, rot
    coll.objects.link(o)
    return o


# ---------------------------------------------------------------- floor and walls
def build_floor():
    f = Mesh()
    f.add([P(0, 8), P(12, 8), P(12, 0), P(0, 0)], [[0, 1, 2, 3]], floor_m)
    for x0, x1, z0, z1 in ((-1.6, 0, 1.0, 3.5), (12, 13.6, 1.0, 3.5), (8.4, 11.6, 8, 10.0)):   # aprons
        f.add([P(x0, z1), P(x1, z1), P(x1, z0), P(x0, z0)], [[0, 1, 2, 3]], floor_m)
    f.make("Floor", C_FLOOR)

    mk = Mesh()
    h = 0.004
    # yellow lane edges along the two main corridors and the right-hand aisle
    for x0, x1, z in ((0.55, 11.45, 2.03), (0.55, 11.45, 2.47), (0.55, 11.45, 5.53), (0.55, 11.45, 5.97)):
        mbox(mk, (x0 + x1) / 2, z, h, x1 - x0, 0.035, 0.002, yellow_m)
    for x in (10.27, 10.73):
        mbox(mk, x, 4.25, h, 0.035, 3.0, 0.002, yellow_m)
    for i in range(10):                                         # hazard stripes at the dock
        mbox(mk, DOCK_X0 + 0.1 + i * 0.2, 7.42, h, 0.09, 0.12, 0.002, yellow_m if i % 2 == 0 else dark_m)

    def arrow(x, z, ang):
        d = Vector((math.cos(ang), math.sin(ang)))
        n = Vector((-d.y, d.x))
        c = Vector((x, z))
        pts = [c + d * 0.13, c - d * 0.07 + n * 0.12, c - d * 0.13 + n * 0.12, c + d * 0.05,
               c - d * 0.13 - n * 0.12, c - d * 0.07 - n * 0.12]
        mk.add([P(p.x, p.y, 0.006) for p in pts], [[0, 5, 4, 3], [0, 3, 2, 1]], guide_m)

    for i in range(12):                                         # towards the exit along the top corridor
        arrow(3.6 + i * 0.65, 2.25, 0.0)
    for i in range(5):                                          # from the loading bay north to the exit
        arrow(10.5, 5.4 - i * 0.65, -math.pi / 2)
    mk.make("FloorMarkings", C_FLOOR)
    for label, x, z in (("STORAGE", 1.75, 1.45), ("OFFICE", 1.6, 4.25), ("AISLE B", 6.75, 0.8),
                        ("COLD ROOM", 9.75, 4.6), ("LOADING BAY", 10.0, 7.18)):
        text(label, P(x, z, 0.007), 0.22, yellow_m, C_FLOOR, rot=(0, 0, 0), name="FloorSign")


def build_walls():
    low, up = Mesh(), Mesh()

    def wall(x, y):
        return 0 <= x < W and 0 <= y < H and MAZE[y][x] == "#"

    def skipped(x, y):
        door = x in (0, W - 1) and 3 <= y <= 5
        dock = y == H - 1 and DOCK_X0 <= x * CS < DOCK_X1
        return door or dock

    def quad(mesh, a, b, h0, h1, m):
        mesh.add([P(a[0], a[1], h0), P(b[0], b[1], h0), P(b[0], b[1], h1), P(a[0], a[1], h1)], [[0, 1, 2, 3]], m)

    for y in range(H):
        for x in range(W):
            if not wall(x, y) or skipped(x, y):
                continue
            x0, x1, z0, z1 = x * CS, (x + 1) * CS, y * CS, (y + 1) * CS
            m = metal_m if x in (0, W - 1) or y in (0, H - 1) else paint_m
            # (neighbour, edge start, edge end); edge order gives outward-facing quads
            for (dx, dy), a, b in (((0, -1), (x1, z0), (x0, z0)), ((0, 1), (x0, z1), (x1, z1)),
                                   ((-1, 0), (x0, z0), (x0, z1)), ((1, 0), (x1, z1), (x1, z0))):
                if wall(x + dx, y + dy) and not skipped(x + dx, y + dy):
                    continue
                quad(low, a, b, 0, SPLIT_H, m)
                quad(up, a, b, SPLIT_H, WALL_H, m)
                cx, cz = (a[0] + b[0]) / 2 + dx * 0.006, (a[1] + b[1]) / 2 + dy * 0.006
                mbox(low, cx, cz, 0.07, CS if dy else 0.012, 0.012 if dy else CS, 0.14, skirt_m)
            up.add([P(x0, z1, WALL_H), P(x1, z1, WALL_H), P(x1, z0, WALL_H), P(x0, z0, WALL_H)], [[0, 1, 2, 3]], cap_m)
            low.add([P(x0, z1, SPLIT_H), P(x1, z1, SPLIT_H), P(x1, z0, SPLIT_H), P(x0, z0, SPLIT_H)], [[0, 1, 2, 3]], cap_m)

    # wall pieces around the door and dock openings
    for x in (0.25, 11.75):
        for z0, z1 in ((1.5, DOOR_Z0), (DOOR_Z1, 3.0)):
            if z1 <= z0:
                continue
            mbox(low, x, (z0 + z1) / 2, SPLIT_H / 2, 0.5, z1 - z0, SPLIT_H, metal_m)
            mbox(up, x, (z0 + z1) / 2, (SPLIT_H + WALL_H) / 2, 0.5, z1 - z0, WALL_H - SPLIT_H, metal_m)
        mbox(up, x, (DOOR_Z0 + DOOR_Z1) / 2, (DOOR_H + WALL_H) / 2, 0.5, DOOR_Z1 - DOOR_Z0, WALL_H - DOOR_H, metal_m)
    mbox(up, (DOCK_X0 + DOCK_X1) / 2, 7.75, (DOCK_H + WALL_H) / 2, DOCK_X1 - DOCK_X0, 0.5, WALL_H - DOCK_H, metal_m)
    low.make("WallsLow", C_LOW)
    up.make("WallsUp", C_UP)


# ---------------------------------------------------------------- doors, dock, forklift
def build_doors():
    d = Mesh()
    for side, x_in, sgn, label, sign_m in (("Entrance", 0.5, 1, "ENTRANCE", door_m), ("Exit", 11.5, -1, "EXIT", exit_m)):
        x = x_in - sgn * 0.04
        for z in (DOOR_Z0 + 0.04, DOOR_Z1 - 0.04):
            mbox(d, x, z, DOOR_H / 2, 0.12, 0.08, DOOR_H, steel_m, bevel=0.008)
        mbox(d, x, (DOOR_Z0 + DOOR_Z1) / 2, DOOR_H - 0.04, 0.12, 1.0, 0.08, steel_m, bevel=0.008)
        # leaf hinged on the north jamb, standing ajar into the warehouse
        ang = math.radians(72)
        leaf_w, hinge = 0.84, Vector((x + sgn * 0.02, DOOR_Z0 + 0.09))
        along = Vector((sgn * math.sin(ang), math.cos(ang)))
        normal = Vector((sgn * math.cos(ang), -math.sin(ang)))
        c = hinge + along * leaf_w / 2
        rz = math.atan2(-along.y, along.x)
        d.box(P(c.x, c.y, 1.0), (leaf_w, 0.05, 1.98), door_m, bevel=0.01, rot=(0, 0, rz))
        for face in (1, -1):
            k = hinge + along * (leaf_w - 0.1) + normal * face * 0.05
            d.box(P(k.x, k.y, 1.0), (0.12, 0.025, 0.025), white_m, bevel=0.008, rot=(0, 0, rz))
            w = c + normal * face * 0.028
            d.box(P(w.x, w.y, 1.5), (0.24, 0.008, 0.36), glass_m, rot=(0, 0, rz))
        sx = x_in + sgn * 0.03
        mbox(d, sx, (DOOR_Z0 + DOOR_Z1) / 2, 2.29, 0.05, 0.62, 0.2, sign_m, bevel=0.01)
        text(label, P(sx + sgn * 0.028, (DOOR_Z0 + DOOR_Z1) / 2, 2.29), 0.14 if label == "EXIT" else 0.095, signtext_m, C_DOORS,
             rot=(math.pi / 2, 0, sgn * math.pi / 2), name=side + "Sign")
        mbox(d, x_in + sgn * 0.06, (DOOR_Z0 + DOOR_Z1) / 2, 2.15, 0.1, 0.5, 0.03, lamp_m)
        for z in (DOOR_Z0 - 0.06, DOOR_Z1 + 0.06):               # hazard posts
            for i in range(5):
                d.cyl(P(x_in + sgn * 0.06, z, 0.06 + i * 0.12), 0.028, 0.12, yellow_m if i % 2 == 0 else dark_m, seg=8)
    # roll-up door at the dock, rolled most of the way up
    roll = Mesh()
    for i in range(5):
        mbox(roll, 10.0, 7.56, DOCK_H - 0.05 - i * 0.09, 2.0, 0.05, 0.085, steel_m, bevel=0.012)
    roll.make("RollDoor", C_UP)
    for x in (DOCK_X0 + 0.04, DOCK_X1 - 0.04):
        mbox(d, x, 7.55, DOCK_H / 2, 0.08, 0.1, DOCK_H, yellow_m, bevel=0.01)
    d.make("Doors", C_DOORS)


def build_forklift():
    f = Mesh()
    cx, cz = 10.1, 8.55                    # parked on the dock apron, forks towards -x
    mbox(f, cx + 0.12, cz, 0.36, 0.78, 0.56, 0.34, fork_m, bevel=0.06, seg=2)
    mbox(f, cx + 0.40, cz, 0.58, 0.24, 0.54, 0.2, fork_m, bevel=0.07, seg=2)
    for dx in (-0.14, 0.36):
        for dz in (-0.3, 0.3):
            r = 0.16 if dx < 0 else 0.13
            f.cyl(P(cx + dx, cz + dz, r), r, 0.12, tyre_m, seg=20, axis="Y", bevel=0.02)
            f.cyl(P(cx + dx, cz + dz * 1.22, r), r * 0.45, 0.02, steel_m, seg=12, axis="Y")
    for dz in (-0.24, 0.24):
        f.rod(P(cx - 0.08, cz + dz, 0.5), P(cx - 0.02, cz + dz, 1.35), 0.022, dark_m)
        f.rod(P(cx + 0.38, cz + dz, 0.6), P(cx + 0.34, cz + dz, 1.35), 0.022, dark_m)
    mbox(f, cx + 0.16, cz, 1.37, 0.46, 0.56, 0.04, dark_m, bevel=0.012)
    mbox(f, cx + 0.2, cz, 0.58, 0.2, 0.22, 0.08, dark_m, bevel=0.03)
    mbox(f, cx + 0.32, cz, 0.72, 0.06, 0.22, 0.24, dark_m, bevel=0.025)
    f.rod(P(cx - 0.02, cz, 0.52), P(cx + 0.04, cz, 0.76), 0.014, dark_m)
    f.torus(P(cx + 0.045, cz, 0.77), 0.07, 0.01, dark_m, seg=16, sides=5)
    f.cyl(P(cx + 0.16, cz, 1.43), 0.035, 0.07, lamp_m, seg=10)
    for dz in (-0.17, 0.17):                                       # mast and forks
        mbox(f, cx - 0.33, cz + dz, 0.72, 0.05, 0.05, 1.36, steel_m, bevel=0.006)
        mbox(f, cx - 0.37, cz + dz, 0.2, 0.04, 0.09, 0.34, dark_m)
        mbox(f, cx - 0.60, cz + dz, 0.045, 0.46, 0.09, 0.03, dark_m, bevel=0.006)
    for h in (0.18, 0.9, 1.38):
        mbox(f, cx - 0.33, cz, h, 0.04, 0.4, 0.05, steel_m)
    f.make("Forklift", C_PROPS)


# ---------------------------------------------------------------- props
def cardboard(mesh, x, z, base, sx, sz, sh, turn=0.0):
    mesh.box(P(x, z, base + sh / 2), (sx, sz, sh), card_m, rot=(0, 0, turn))


def pallet(mesh, x, z, w=0.46, base=0.0):
    for dz in (-w / 2 + 0.04, 0, w / 2 - 0.04):
        mbox(mesh, x, z + dz, base + 0.035, w, 0.07, 0.05, wood_m)
    for i in range(5):
        mbox(mesh, x - w / 2 + 0.04 + i * (w - 0.08) / 4, z, base + 0.072, 0.07, w, 0.022, wood_m)
    for dz in (-w / 2 + 0.04, w / 2 - 0.04):
        mbox(mesh, x, z + dz, base + 0.008, w, 0.07, 0.016, wood_m)


def rack(mesh, x0, z0):
    """A 1 m x 1 m rack bay covering a 2 x 2 block of shelf cells, 1.6 m high."""
    for x in (x0 + 0.04, x0 + 0.96):
        for z in (z0 + 0.06, z0 + 0.5, z0 + 0.94):
            mbox(mesh, x, z, 0.8, 0.05, 0.05, 1.6, upright_m)
        mbox(mesh, x, z0 + 0.5, 1.58, 0.035, 0.9, 0.035, upright_m)
    for h in (0.1, 0.62, 1.14):
        for z in (z0 + 0.06, z0 + 0.5, z0 + 0.94):
            mbox(mesh, x0 + 0.5, z, h, 0.92, 0.03, 0.065, beam_m)
        mbox(mesh, x0 + 0.5, z0 + 0.5, h + 0.04, 0.9, 0.9, 0.014, steel_m)
        for ix in (0.27, 0.73):
            for iz in (0.27, 0.73):
                if rng.random() < 0.85:
                    bh = rng.uniform(0.2, 0.4)
                    cardboard(mesh, x0 + ix, z0 + iz, h + 0.047, rng.uniform(0.3, 0.4), rng.uniform(0.3, 0.4),
                              bh, rng.uniform(-0.12, 0.12))


def plant(mesh, x, z, height):
    tree = height > 1.0
    mesh.cyl(P(x, z, 0.13), 0.1, 0.26, pot_m, seg=14, r2=0.14)
    mesh.torus(P(x, z, 0.26), 0.14, 0.014, pot_m, seg=14, sides=5)
    mesh.cyl(P(x, z, 0.255), 0.125, 0.012, trunk_m, seg=14)
    mesh.rod(P(x, z, 0.25), P(x, z, height * 0.72), 0.03 if tree else 0.015, trunk_m)
    r = 0.17 if tree else 0.13
    for i in range(34 if tree else 22):
        a = i * 2.4
        k = rng.random()
        c = P(x + math.cos(a) * r * k, z + math.sin(a) * r * k, height * 0.72 + rng.uniform(-0.2, 0.22))
        yaw, pitch = rng.uniform(0, 6.28), rng.uniform(-0.8, 0.8)
        q = Euler((0, pitch, yaw)).to_matrix()
        L, w = (0.11, 0.05) if tree else (0.13, 0.04)
        pts = [c + q @ Vector(v) for v in ((-L / 2, 0, 0), (0, -w, 0.012), (L / 2, 0, 0), (0, w, 0.012))]
        mesh.add(pts, [[0, 1, 2, 3], [3, 2, 1, 0]], leaf_m if i % 3 else leaf2_m)


def build_props():
    racks, crates, office, plants = Mesh(), Mesh(), Mesh(), Mesh()
    done = set()
    for y in range(H):
        for x in range(W):
            c = MAZE[y][x]
            cx, cz = (x + 0.5) * CS, (y + 0.5) * CS
            if c == "s" and (x, y) not in done:
                done |= {(x, y), (x + 1, y), (x, y + 1), (x + 1, y + 1)}
                rack(racks, x * CS, y * CS)
            elif c == "b":
                pallet(crates, cx, cz)
                cardboard(crates, cx, cz, 0.083, 0.42, 0.42, 0.38, rng.uniform(-0.05, 0.05))
                cardboard(crates, cx, cz, 0.463, 0.34, 0.34, 0.3, rng.uniform(-0.25, 0.25))
            elif c == "p":
                plant(plants, cx, cz, 0.95 if y == 1 else 1.25)
            elif c == "c":
                mbox(office, cx, cz, 0.44, 0.34, 0.34, 0.06, door_m, bevel=0.025, seg=2)
                mbox(office, cx, cz + 0.16, 0.7, 0.32, 0.05, 0.34, door_m, bevel=0.022, seg=2)
                office.rod(P(cx, cz + 0.16, 0.45), P(cx, cz + 0.16, 0.56), 0.015, dark_m)
                office.rod(P(cx, cz, 0.08), P(cx, cz, 0.42), 0.025, steel_m)
                for i in range(5):
                    a = i * 2 * math.pi / 5
                    end = P(cx + math.cos(a) * 0.17, cz + math.sin(a) * 0.17, 0.05)
                    office.rod(P(cx, cz, 0.09), end, 0.016, dark_m, seg=6)
                    office.ball(end - Vector((0, 0, 0.022)), (0.028,) * 3, tyre_m, sub=1)
    # desk across the two 'd' cells
    mbox(office, 3.0, 3.25, 0.74, 0.98, 0.46, 0.04, wood_m, bevel=0.008)
    for x in (2.55, 3.45):
        for z in (3.06, 3.44):
            mbox(office, x, z, 0.36, 0.04, 0.04, 0.72, dark_m)
    mbox(office, 3.28, 3.25, 0.58, 0.3, 0.4, 0.26, white_m, bevel=0.012)
    mbox(office, 2.85, 3.14, 0.95, 0.38, 0.025, 0.24, dark_m, bevel=0.008)
    mbox(office, 2.85, 3.155, 0.95, 0.34, 0.006, 0.2, cool_m)
    office.rod(P(2.85, 3.13, 0.76), P(2.85, 3.13, 0.86), 0.018, dark_m)
    mbox(office, 2.85, 3.33, 0.768, 0.3, 0.11, 0.015, dark_m, bevel=0.004)
    # shallow wall racking in Storage, hung high enough for the rovers to pass under
    for z_h in (0.65, 1.15, 1.65):
        mbox(racks, 2.1, 0.59, z_h, 2.6, 0.17, 0.025, beam_m)
        x = 0.95
        while x < 3.2:
            bw = rng.uniform(0.2, 0.34)
            cardboard(racks, x + bw / 2, 0.59, z_h + 0.013, bw, 0.16, rng.uniform(0.16, 0.34))
            x += bw + rng.uniform(0.03, 0.1)
    for x in (0.82, 1.66, 2.5, 3.38):
        mbox(racks, x, 0.52, 1.25, 0.04, 0.03, 1.4, upright_m)
    # stacked packages on a high ledge in the loading bay
    mbox(racks, 11.4, 6.4, 1.2, 0.18, 1.6, 0.03, beam_m)
    for i in range(5):
        cardboard(racks, 11.4, 5.75 + i * 0.32, 1.215, 0.17, rng.uniform(0.2, 0.28), rng.uniform(0.18, 0.32))
    # trees on the aprons, seen through the doors
    for x, z in ((-1.2, 1.3), (-1.2, 3.2), (13.2, 1.3), (13.2, 3.2)):
        plant(plants, x, z, 1.5)
    pallet(crates, 8.75, 8.55)
    cardboard(crates, 8.75, 8.55, 0.083, 0.4, 0.4, 0.34)
    racks.make("Racks", C_PROPS)
    crates.make("Crates", C_PROPS)
    office.make("Office", C_PROPS)
    plants.make("Plants", C_PROPS)


def build_signs():
    for label, x, z, h in (("STORAGE", 1.75, 1.7, 2.05), ("AISLE B", 6.75, 1.7, 2.05),
                           ("OFFICE", 1.75, 4.4, 2.05), ("COLD ROOM", 9.75, 4.1, 2.05), ("LOADING BAY", 10.0, 6.3, 2.05)):
        s = Mesh()
        mbox(s, x, z, h, 0.025, 0.95, 0.2, skirt_m, bevel=0.008)
        for dz in (-0.4, 0.4):
            s.rod(P(x, z + dz, h + 0.1), P(x, z + dz, WALL_H), 0.006, steel_m, seg=5)
        s.make("Sign_" + label, C_UP)
        for sgn in (-1, 1):
            text(label, P(x + sgn * 0.015, z, h), 0.11, signtext_m, C_UP, rot=(math.pi / 2, 0, sgn * math.pi / 2))


def build_wall_details():
    """Direction boards, lamps and extinguishers so long walls help people find their way."""
    d, low = Mesh(), Mesh()
    # (map x, map z of the wall face, facing, board text, board material)
    boards = (
        (3.5, 1.15, "W", "AISLE B  \u2192\nEXIT  \u2192", exit_m),
        (0.95, 2.5, "N", "ENTRANCE  \u2192", skirt_m),
        (5.25, 0.5, "S", "AISLE B", skirt_m),
        (11.5, 4.1, "W", "\u2190  EXIT", exit_m),
        (3.9, 5.5, "N", "\u2190  LOADING BAY", skirt_m),
        (7.5, 4.1, "E", "COLD ROOM", skirt_m),
    )
    normals = {"N": (0, -1, math.pi), "S": (0, 1, 0.0), "W": (-1, 0, -math.pi / 2), "E": (1, 0, math.pi / 2)}
    for x, z, face, label, m in boards:
        nx, nz, rz = normals[face]
        wide, deep = (0.82, 0.02) if nz else (0.02, 0.82)
        tall = 0.36 if "\n" in label else 0.22
        mbox(d, x + nx * 0.014, z + nz * 0.014, 1.5, wide, deep, tall, m, bevel=0.006)
        text(label, P(x + nx * 0.027, z + nz * 0.027, 1.5), 0.095, signtext_m, C_UP,
             rot=(math.pi / 2, 0, rz), name="Board")
        mbox(d, x + nx * 0.04, z + nz * 0.04, 1.98, 0.34 if nz else 0.07, 0.07 if nz else 0.34, 0.05, dark_m)
        mbox(d, x + nx * 0.045, z + nz * 0.045, 1.952, 0.3 if nz else 0.05, 0.05 if nz else 0.3, 0.008, lamp_m)
        area_light("Wall", P(x + nx * 0.22, z + nz * 0.22, 1.92), 2.5, (1.0, 0.9, 0.74), 0.25)
    for x, z, nx, nz in ((3.5, 1.75, -1, 0), (6.0, 5.5, 0, -1), (11.5, 3.4, -1, 0)):
        c = P(x + nx * 0.07, z + nz * 0.07, 0.62)
        low.cyl(c, 0.055, 0.3, red_m, seg=14, bevel=0.02)
        low.cyl(c + Vector((0, 0, 0.17)), 0.018, 0.05, dark_m, seg=8)
        mbox(low, x + nx * 0.008, z + nz * 0.008, 0.9, 0.14 if nz else 0.012, 0.012 if nz else 0.14, 0.12, red_m)
    d.make("WallBoards", C_UP)
    low.make("Extinguishers", C_PROPS)


# ---------------------------------------------------------------- ceiling and lights
def area_light(name, loc, power, color, size, rot=(0, 0, 0)):
    l = bpy.data.lights.new("sp_" + name, "AREA")
    l["spacer"] = True
    l.energy, l.color, l.size = power, color, size
    o = bpy.data.objects.new(name, l)
    o.location, o.rotation_euler = loc, rot
    C_LIGHTS.objects.link(o)
    return o


def build_ceiling():
    c = Mesh()
    c.add([P(0, 0, 2.62), P(12, 0, 2.62), P(12, 8, 2.62), P(0, 8, 2.62)], [[3, 2, 1, 0]], roof_m)
    for x in (0.55, 3.0, 5.5, 8.0, 10.5, 11.45):                    # steel I-beams
        for h in (2.605, 2.5):
            mbox(c, x, 4.0, h, 0.1, 8.0, 0.014, steel_m)
        mbox(c, x, 4.0, 2.552, 0.02, 8.0, 0.1, steel_m)
    for z in (0.6, 4.0, 7.4):
        mbox(c, 6.0, z, 2.59, 12.0, 0.05, 0.06, steel_m)
    c.make("Ceiling", C_CEIL)
    fx = Mesh()
    warm, cool = (1.0, 0.90, 0.74), (0.72, 0.84, 1.0)
    for ix, x in enumerate((1.75, 4.25, 6.75, 9.25)):
        for iz, z in enumerate((1.4, 3.9, 6.4)):
            is_cold = x > 8 and iz == 1
            mbox(fx, x, z, 2.45, 0.62, 0.15, 0.05, white_m, bevel=0.012)
            mbox(fx, x, z, 2.478, 0.5, 0.07, 0.006, cool_m if is_cold else lamp_m)   # seen in the cutaway
            mbox(fx, x, z, 2.42, 0.56, 0.1, 0.012, cool_m if is_cold else lamp_m)
            for dx in (-0.25, 0.25):
                fx.rod(P(x + dx, z, 2.47), P(x + dx, z, 2.6), 0.005, steel_m, seg=5)
            area_light("Fix", P(x, z, 2.38), 22, cool if is_cold or ix % 2 else warm, 0.5)
    fx.make("Fixtures", C_PROPS)
    # brighter pools over the doors, the aisle and the loading bay
    area_light("PoolEntrance", P(1.0, 2.0, 2.0), 9, warm, 0.4)
    area_light("PoolExit", P(10.6, 2.0, 2.1), 26, (0.75, 1.0, 0.85), 0.4)
    area_light("PoolAisle", P(6.75, 2.25, 2.3), 14, warm, 0.4)
    area_light("PoolDock", P(10.0, 6.9, 2.3), 18, warm, 0.5)
    area_light("PoolCold", P(9.75, 4.25, 2.3), 12, cool, 0.4)
    area_light("Outside", P(10.0, 9.3, 2.6), 45, (0.85, 0.92, 1.0), 1.2)
    area_light("OutsideW", P(-1.3, 2.25, 2.4), 18, (0.85, 0.92, 1.0), 0.8)
    area_light("OutsideE", P(13.3, 2.25, 2.4), 18, (0.85, 0.92, 1.0), 0.8)


# ---------------------------------------------------------------- vehicles (face +X, Z up, base at 0)
def empty(name, coll):
    e = bpy.data.objects.new(name, None)
    coll.objects.link(e)
    return e


def build_car(coll, body_m, tag):
    root = empty("Car_" + tag, coll)
    b = Mesh()
    b.box((0, 0, 0.078), (0.35, 0.17, 0.045), dark_m, bevel=0.012, seg=2)
    b.extrude([(-0.182, 0.083), (-0.184, 0.14), (-0.165, 0.163), (0.04, 0.166), (0.15, 0.138),
               (0.186, 0.115), (0.188, 0.085)], 0.196, body_m, bevel=0.014)
    b.extrude([(-0.135, 0.162), (-0.108, 0.226), (-0.006, 0.228), (0.056, 0.162)], 0.166, glass_m, bevel=0.01)
    b.box((-0.058, 0, 0.231), (0.108, 0.158, 0.016), body_m, bevel=0.007, seg=2)
    for y in (-0.082, 0.082):
        b.rod((-0.06, y, 0.165), (-0.058, y, 0.228), 0.006, body_m, seg=6)
    for x in (-0.112, 0.112):                                      # wheel arches
        for y in (-0.102, 0.102):
            pts = [(x + 0.07 * math.cos(a), 0.058 + 0.07 * math.sin(a))
                   for a in [math.pi * (0.1 + 0.8 * i / 6) for i in range(7)]]
            for p, q in zip(pts, pts[1:]):
                b.rod((p[0], y, p[1]), (q[0], y, q[1]), 0.008, dark_m, seg=6)
    for y in (-0.062, 0.062):
        b.box((0.188, y, 0.108), (0.008, 0.042, 0.02), head_m, bevel=0.003)
        b.box((-0.186, y, 0.12), (0.008, 0.038, 0.018), tail_m, bevel=0.003)
    b.box((0.19, 0, 0.09), (0.012, 0.17, 0.018), dark_m, bevel=0.004)
    b.box((-0.188, 0, 0.09), (0.012, 0.17, 0.018), dark_m, bevel=0.004)
    b.cyl((-0.058, 0, 0.25), 0.012, 0.028, steel_m, seg=10)          # LiDAR mast
    b.cyl((-0.058, 0, 0.264), 0.04, 0.008, dark_m, seg=20)
    b.make("Body_" + tag, coll, parent=root)
    for name, x, y in (("Wheel_FL", 0.112, 0.112), ("Wheel_FR", 0.112, -0.112),
                       ("Wheel_RL", -0.112, 0.112), ("Wheel_RR", -0.112, -0.112)):
        w = Mesh()
        out = 1 if y > 0 else -1
        w.cyl((x, y, 0.058), 0.058, 0.042, tyre_m, seg=20, axis="Y", bevel=0.012)
        w.cyl((x, y + out * 0.019, 0.058), 0.036, 0.008, dark_m, seg=16, axis="Y")
        for i in range(5):
            a = i * 2 * math.pi / 5
            w.box((x + 0.017 * math.cos(a), y + out * 0.024, 0.058 + 0.017 * math.sin(a)),
                  (0.032, 0.005, 0.008), steel_m, rot=(0, -a, 0))
        w.cyl((x, y + out * 0.026, 0.058), 0.01, 0.008, body_m, seg=10, axis="Y")
        w.make(name + "_" + tag, coll, origin=(x, y, 0.058), parent=root)
    h = Mesh()
    h.cyl((-0.058, 0, 0.287), 0.037, 0.036, dark_m, seg=24, bevel=0.007)
    h.cyl((-0.058, 0, 0.307), 0.027, 0.006, steel_m, seg=24)
    h.box((-0.023, 0, 0.288), (0.008, 0.032, 0.016), led_m, bevel=0.003)
    h.torus((-0.058, 0, 0.272), 0.038, 0.0028, led_m, seg=24, sides=5)
    h.make("LidarHead_" + tag, coll, origin=(-0.058, 0, 0.287), parent=root)
    return root


def build_drone():
    root = empty("Drone", C_DRONE)
    b = Mesh()
    b.ball((0, 0, 0.105), (0.11, 0.078, 0.034), dark_m, sub=3)
    b.ball((-0.006, 0, 0.124), (0.09, 0.062, 0.028), drone_m, sub=3)
    b.box((-0.055, 0, 0.148), (0.05, 0.05, 0.012), dark_m, bevel=0.005)
    hubs = [(0.16, 0.16), (0.16, -0.16), (-0.16, 0.16), (-0.16, -0.16)]
    for x, y in hubs:
        b.rod((x * 0.28, y * 0.28, 0.108), (x, y, 0.112), 0.013, dark_m, seg=10)
        b.cyl((x, y, 0.12), 0.027, 0.042, steel_m, seg=16, bevel=0.006)
        b.cyl((x, y, 0.146), 0.006, 0.014, dark_m, seg=8)
        b.torus((x, y, 0.148), 0.108, 0.006, drone_m, seg=28, sides=6)   # prop guard
        for a in (0.0, 2.094, 4.189):
            b.rod((x, y, 0.108), (x + 0.108 * math.cos(a), y + 0.108 * math.sin(a), 0.147), 0.0035, dark_m, seg=5)
    for y in (-0.062, 0.062):                                      # landing legs and skids
        for x in (-0.05, 0.05):
            b.rod((x * 0.7, y * 0.7, 0.085), (x, y * 1.35, 0.012), 0.006, dark_m, seg=8)
        b.rod((-0.085, y * 1.35, 0.01), (0.085, y * 1.35, 0.01), 0.009, dark_m, seg=8)
    b.cyl((0.062, 0, 0.073), 0.027, 0.018, steel_m, seg=18)
    b.ball((0.062, 0, 0.056), (0.027, 0.027, 0.027), glass_m, sub=3)
    b.cyl((0.088, 0, 0.056), 0.009, 0.006, dark_m, seg=10, axis="X")
    b.ball((0.108, 0, 0.108), (0.008, 0.012, 0.007), led_m, sub=2)
    b.ball((-0.108, 0, 0.108), (0.007, 0.01, 0.006), tail_m, sub=2)
    b.make("DroneBody", C_DRONE, parent=root)
    for i, (x, y) in enumerate(hubs):
        r = Mesh()
        r.cyl((x, y, 0.156), 0.011, 0.01, drone_m, seg=10)
        turn = 0.5 + i * 0.9
        for s in (1, -1):
            q = Matrix.Rotation(turn, 3, "Z")
            pts = [(0.008, -0.006), (0.045, -0.017), (0.096, -0.008), (0.098, 0.004), (0.05, 0.007), (0.008, 0.006)]
            verts = [Vector((x, y, 0.156)) + q @ Vector((px * s, py * s, py * 0.22)) for px, py in pts]
            r.add(verts, [[0, 1, 2, 3, 4, 5], [5, 4, 3, 2, 1, 0]], dark_m)
        r.make("Rotor_%d" % (i + 1), C_DRONE, origin=(x, y, 0.156), parent=root)
    return root


# ---------------------------------------------------------------- build
build_floor()
build_walls()
build_doors()
build_forklift()
build_props()
build_signs()
build_wall_details()
build_ceiling()
build_car(C_R1, r1_m, "R1")
build_car(C_R2, r2_m, "R2")
build_drone()

world = bpy.data.worlds.get("sp_world") or bpy.data.worlds.new("sp_world")
world.use_nodes = True
bg = world.node_tree.nodes["Background"]
bg.inputs["Color"].default_value = (0.35, 0.40, 0.48, 1)
bg.inputs["Strength"].default_value = 0.35
scene.world = world


def triangles(coll):
    deps = bpy.context.evaluated_depsgraph_get()
    total = 0
    for o in coll.all_objects:
        if o.type in ("MESH", "FONT"):
            ev = o.evaluated_get(deps)
            me = ev.to_mesh()
            me.calc_loop_triangles()
            total += len(me.loop_triangles)
            ev.to_mesh_clear()
    return total


bpy.context.view_layer.update()
STATS = {c.name: triangles(c) for c in scene.collection.children}
