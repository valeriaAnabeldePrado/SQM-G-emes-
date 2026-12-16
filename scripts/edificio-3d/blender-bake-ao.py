# Blender 4.x headless:
#   Blender -b design/vivra-cycles/VIVRA-Terraza.blend -P scripts/edificio-3d/blender-bake-ao.py -- <salida.png> [tamaño] [samples]
# Hornea oclusión ambiental (Cycles) de toda la envolvente sobre el canal UV de isla (UVMap.001),
# el mismo que arma bake-exterior.mjs. No modifica el .blend (no se guarda).
import sys, bpy

args = sys.argv[sys.argv.index('--') + 1:]
out = args[0]
size = int(args[1]) if len(args) > 1 else 2048
samples = int(args[2]) if len(args) > 2 else 128
SHELL = ['concrete', 'block', 'plaster', 'deck', 'perforated']
NO_OCCLUDE = ['glassRailing', 'water', 'downlight', 'Cube']  # igual que el bake de rayos

sc = bpy.context.scene
sc.render.engine = 'CYCLES'
sc.cycles.samples = samples
sc.cycles.use_denoising = False
sc.cycles.device = 'CPU'
sc.world.light_settings.distance = 2.4
sc.world.light_settings.ao_factor = 1.0
sc.render.bake.margin = 6
sc.render.bake.use_clear = True

for n in NO_OCCLUDE:
    if n in bpy.data.objects:
        bpy.data.objects[n].hide_render = True

img = bpy.data.images.new('AO_ALL', size, size, alpha=False, float_buffer=False)
img.colorspace_settings.name = 'Non-Color'

bpy.ops.object.select_all(action='DESELECT')
for n in SHELL:
    o = bpy.data.objects[n]
    o.select_set(True)
    bpy.context.view_layer.objects.active = o
    o.data.uv_layers['UVMap.001'].active = True
    o.data.uv_layers['UVMap.001'].active_render = True
    if not o.data.materials:
        o.data.materials.append(bpy.data.materials.new(n + '_ao'))
    for m in o.data.materials:
        m.use_nodes = True
        node = m.node_tree.nodes.new('ShaderNodeTexImage')
        node.image = img
        m.node_tree.nodes.active = node

bpy.ops.object.bake(type='AO')
img.filepath_raw = out
img.file_format = 'PNG'
img.save()
print('AO_OK', out, size, samples)
