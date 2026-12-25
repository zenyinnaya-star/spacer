"""
Bakes the warehouse lighting into textures and exports the .glb files to public/models/.
Run spacer_scene.py first (it rebuilds the "SpacerBuild" scene), then:

    exec(open(REPO + "/tools/blender/export_models.py").read(), {"REPO": REPO, "WHAT": [...]})

WHAT picks from: floor, walls, props, upper, vehicles. Baking joins objects, so rebuild the
scene before exporting the same part twice.
"""
import os
import tempfile

import bpy
import numpy as np

scene = bpy.data.scenes["SpacerBuild"]
bpy.context.window.scene = scene
OUT = os.path.join(REPO, "public", "models")
os.makedirs(OUT, exist_ok=True)
cols = {c.name.split(".")[0]: c for c in scene.collection.children}
GROUPS = {"floor": ["Floor"], "walls": ["WallsLow"], "props": ["Props", "Doors"], "upper": ["WallsUp", "Ceiling"]}
VEHICLES = {"car_r1": "CarR1", "car_r2": "CarR2", "drone": "Drone"}
SIZE, SAMPLES, EXPOSURE = 1024, 48, 1.45


def select(objects):
    bpy.ops.object.select_all(action="DESELECT")
    for o in objects:
        o.select_set(True)
    bpy.context.view_layer.objects.active = objects[0]


def export(path, objects, normals):
    select(objects)
    bpy.ops.export_scene.gltf(filepath=path, export_format="GLB", use_selection=True, use_active_scene=True, export_yup=True,
                              export_apply=True, export_normals=normals,
                              export_image_format="AUTO", export_vertex_color="MATERIAL",
                              export_animations=False, export_lights=False, export_cameras=False)
    return os.path.getsize(path)


def as_one_mesh(names, label):
    """Turn every object of the collections into one mesh object named after the group."""
    texts = [o for n in names for o in cols[n].all_objects if o.type == "FONT"]
    if texts:
        select(texts)
        bpy.ops.object.convert(target="MESH")
    objs = [o for n in names for o in cols[n].all_objects if o.type == "MESH"]
    for o in objs:
        o.data.validate()
        if not o.data.uv_layers:
            o.data.uv_layers.new(name="UVMap")
        o.data.uv_layers[0].name = "UVMap"
    select(objs)
    bpy.ops.object.join()
    o = bpy.context.view_layer.objects.active
    o.name = label
    bpy.ops.object.transform_apply(location=True, rotation=True, scale=True)
    return o


def tonemap(linear):
    x = linear * EXPOSURE
    x = (x * (2.51 * x + 0.03)) / (x * (2.43 * x + 0.59) + 0.14)
    x = np.clip(x, 0, 1)
    return np.where(x <= 0.0031308, x * 12.92, 1.055 * np.power(x, 1 / 2.4) - 0.055)


def bake(group):
    o = as_one_mesh(GROUPS[group], "wh_" + group)
    me = o.data
    me.uv_layers.new(name="bake")
    me.uv_layers.active = me.uv_layers["bake"]
    me.uv_layers["UVMap"].active_render = True
    select([o])
    bpy.ops.object.mode_set(mode="EDIT")
    bpy.ops.mesh.select_all(action="SELECT")
    bpy.ops.uv.smart_project(angle_limit=1.15, island_margin=0.002)
    bpy.ops.object.mode_set(mode="OBJECT")

    target = bpy.data.images.new("bake_" + group, SIZE, SIZE, alpha=False, float_buffer=True)
    for m in me.materials:
        bsdf = m.node_tree.nodes.get("Principled BSDF")
        if bsdf:
            bsdf.inputs["Metallic"].default_value = 0.0      # metals have no diffuse light to bake
        node = m.node_tree.nodes.new("ShaderNodeTexImage")
        node.image = target
        for n in m.node_tree.nodes:
            n.select = False
        node.select = True
        m.node_tree.nodes.active = node

    for name in ("CarR1", "CarR2", "Drone"):
        cols[name].hide_render = True
    # the low walls end in a visible cap in the cutaway view, so nothing may sit on it while baking
    cols["WallsUp"].hide_render = group == "walls"
    scene.render.engine = "CYCLES"
    scene.cycles.samples = SAMPLES
    scene.cycles.use_denoising = True
    bpy.ops.object.bake(type="COMBINED", pass_filter={"EMIT", "DIRECT", "INDIRECT", "DIFFUSE", "COLOR"},
                        margin=6, use_clear=True)

    px = np.empty(SIZE * SIZE * 4, dtype=np.float32)
    target.pixels.foreach_get(px)
    px = px.reshape(SIZE, SIZE, 4)
    px[..., :3] = tonemap(px[..., :3])
    px[..., 3] = 1
    out = bpy.data.images.new("lit_" + group, SIZE, SIZE, alpha=False)
    out.pixels.foreach_set(px.ravel())
    path = os.path.join(tempfile.gettempdir(), "spacer_lit_%s.jpg" % group)
    out.filepath_raw, out.file_format = path, "JPEG"
    out.save()
    lit = bpy.data.images.load(path, check_existing=False)

    m = bpy.data.materials.new("lit_" + group)
    m.use_nodes = True
    nodes = m.node_tree.nodes
    nodes.remove(nodes["Principled BSDF"])
    tex = nodes.new("ShaderNodeTexImage")
    tex.image = lit
    # colour wired straight to the surface exports as an unlit glTF material
    m.node_tree.links.new(tex.outputs["Color"], nodes["Material Output"].inputs["Surface"])
    # later bakes must still see the original materials, so export a copy
    dup = o.copy()
    dup.data = o.data.copy()
    scene.collection.objects.link(dup)
    dup.data.materials.clear()
    dup.data.materials.append(m)
    for poly in dup.data.polygons:
        poly.material_index = 0
    dup.data.uv_layers.remove(dup.data.uv_layers["UVMap"])
    o.name, dup.name = "src_" + group, "wh_" + group
    size = export(os.path.join(OUT, "warehouse_%s.glb" % group), [dup], False)
    bpy.data.objects.remove(dup, do_unlink=True)
    return size


def vehicle_materials():
    made = {}
    for name, unlit in (("veh_paint", False), ("veh_glow", True)):
        m = bpy.data.materials.new(name)
        m.use_nodes = True
        nodes = m.node_tree.nodes
        attr = nodes.new("ShaderNodeAttribute")
        attr.attribute_name = "col"
        if unlit:
            nodes.remove(nodes["Principled BSDF"])
            m.node_tree.links.new(attr.outputs["Color"], nodes["Material Output"].inputs["Surface"])
        else:
            b = nodes["Principled BSDF"]
            b.inputs["Roughness"].default_value = 0.55
            b.inputs["Metallic"].default_value = 0.0
            m.node_tree.links.new(attr.outputs["Color"], b.inputs["Base Color"])
        made[unlit] = m
    return made


def paint_vertices(o, shared):
    """Move each material's colour into vertex colours so a part needs at most two draw calls."""
    me = o.data
    colours, glow = [], []
    for m in me.materials:
        b = m.node_tree.nodes["Principled BSDF"]
        colours.append(tuple(b.inputs["Base Color"].default_value)[:3])
        glow.append(b.inputs["Emission Strength"].default_value > 0.01 and
                    max(b.inputs["Emission Color"].default_value[:3]) > 0.01)
    per_face = [p.material_index for p in me.polygons]
    layer = me.color_attributes.new("col", "BYTE_COLOR", "CORNER")
    for poly, mi in zip(me.polygons, per_face):
        shade = 1.0 if glow[mi] else 0.78 + 0.22 * max(0.0, min(1.0, poly.normal.z + 0.6))
        for li in poly.loop_indices:
            layer.data[li].color = (*[c * shade for c in colours[mi]], 1)
    used = sorted({1 if glow[mi] else 0 for mi in per_face})
    me.materials.clear()
    for k in used:
        me.materials.append(shared[bool(k)])
    for poly, mi in zip(me.polygons, per_face):
        poly.material_index = used.index(1 if glow[mi] else 0)
    while me.uv_layers:
        me.uv_layers.remove(me.uv_layers[0])


def vehicles():
    shared = vehicle_materials()
    sizes = {}
    for file, coll in VEHICLES.items():
        objs = list(cols[coll].all_objects)
        root = next(o for o in objs if o.parent is None)
        root.location, root.rotation_euler = (0, 0, 0), (0, 0, 0)
        for o in objs:
            if o.type == "MESH":
                o.data.validate()
                paint_vertices(o, shared)
        sizes[file] = export(os.path.join(OUT, file + ".glb"), objs, True)
    return sizes


for name, c in cols.items():
    c.hide_viewport = name == "Studio"
    c.hide_render = name == "Studio"
RESULT = {}
for what in WHAT:
    if what == "vehicles":
        RESULT.update(vehicles())
    else:
        RESULT[what] = bake(what)
