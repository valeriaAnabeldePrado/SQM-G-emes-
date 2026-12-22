"""Arma la escena realista de VIVRA en Blender 5 (Cycles) y renderiza cámaras.

  node scripts/blender/export-scene.mjs
  Blender -b --factory-startup -P scripts/blender/build-scene.py -- \
      [--render frente,aerea] [--ancho 1280] [--muestras 128] [--guardar]

Ejes: los de la web (x hacia Belgrano, y arriba, z hacia Peredo) pasan a Blender
como (x, -z, y). Metros reales.
"""
import argparse
import json
import math
import os
import sys
import time

import bpy
import numpy as np
from mathutils import Matrix, Vector

ap = argparse.ArgumentParser()
ap.add_argument('--render', default='')
ap.add_argument('--ancho', type=int, default=1280)
ap.add_argument('--muestras', type=int, default=128)
ap.add_argument('--hora', default='dia', choices=['dia', 'atardecer'])
ap.add_argument('--video', default='')
ap.add_argument('--cuadros', default='1-120', help='rango a renderizar, con salto opcional: 1-121:60')
ap.add_argument('--desenfoque', action='store_true', help='desenfoque de movimiento')
ap.add_argument('--guardar', action='store_true')
args = ap.parse_args(sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else [])

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), '..', '..'))
DATA = os.path.join(ROOT, 'design', 'vivra-blender')
ASSETS = os.path.join(DATA, 'assets')
DUSK = args.hora == 'atardecer'
TEX = os.path.join(ROOT, 'public', 'edificio-3d')
RNG = np.random.default_rng(7)

bpy.ops.wm.read_factory_settings(use_empty=True)
scene = bpy.context.scene
data = json.load(open(os.path.join(DATA, 'escena.json')))
blob = open(os.path.join(DATA, 'escena.bin'), 'rb').read()


def srgb(hex_color):
    c = [int(hex_color[i:i + 2], 16) / 255 for i in (1, 3, 5)]
    return tuple(v / 12.92 if v <= .04045 else ((v + .055) / 1.055) ** 2.4 for v in c) + (1,)


# ---------------------------------------------------------------- materiales
class Mat:
    """Atajo para armar nodos: m.n(tipo, entrada=valor o socket)."""

    def __init__(self, name):
        self.mat = bpy.data.materials.new(name)
        self.mat.use_nodes = True
        self.tree = self.mat.node_tree
        self.tree.nodes.clear()
        self.out = self.tree.nodes.new('ShaderNodeOutputMaterial')

    def n(self, kind, props=None, **inputs):
        node = self.tree.nodes.new('ShaderNode' + kind)
        for k, v in (props or {}).items():
            setattr(node, k, v)
        for k, v in inputs.items():
            key = int(k[1:]) if k[0] == 'i' and k[1:].isdigit() else k.replace('_', ' ')
            self.set(node.inputs[key], v)
        return node

    def set(self, socket, value):
        if isinstance(value, bpy.types.NodeSocket):
            self.tree.links.new(value, socket)
        else:
            socket.default_value = value

    def math(self, op, a, b=0.0, clamp=False):
        return self.n('Math', {'operation': op, 'use_clamp': clamp}, i0=a, i1=b).outputs[0]

    def ramp(self, fac, stops):
        node = self.n('ValToRGB', Fac=fac)
        el = node.color_ramp.elements
        while len(el) < len(stops):
            el.new(.5)
        for e, (p, v) in zip(el, stops):
            e.position = p
            e.color = (v, v, v, 1) if isinstance(v, (int, float)) else v
        return node.outputs[0]

    def mix(self, fac, a, b, blend='MIX'):
        node = self.n('Mix', {'data_type': 'RGBA', 'blend_type': blend})
        self.set(node.inputs[0], fac)
        self.set(node.inputs[6], a)
        self.set(node.inputs[7], b)
        return node.outputs[2]

    def uv(self, sx=1.0, sy=None):
        return self.n('Mapping', Vector=self.n('UVMap').outputs[0], Scale=(sx, sy or sx, 1)).outputs[0]

    def pos(self, scale=(1, 1, 1)):
        return self.n('Mapping', Vector=self.n('NewGeometry').outputs['Position'], Scale=scale).outputs[0]

    def noise(self, vector, scale, detail=4.0, rough=.55):
        return self.n('TexNoise', Vector=vector, Scale=scale, Detail=detail, Roughness=rough).outputs[0]

    def image(self, name, vector, color=True):
        img = bpy.data.images.load(os.path.join(TEX, name), check_existing=True)
        if not color:
            img.colorspace_settings.name = 'Non-Color'
        return self.n('TexImage', {'image': img}, Vector=vector).outputs[0]

    def finish(self, shader):
        self.tree.links.new(shader, self.out.inputs['Surface'])
        return self.mat

    def pbr(self, **inputs):
        return self.finish(self.n('BsdfPrincipled', **inputs).outputs[0])


def bevel(m, radius=.012, normal=None):
    """Canto apenas redondeado: es lo que hace brillar las aristas en una foto."""
    node = m.n('Bevel', {'samples': 3}, Radius=radius)
    if normal is not None:
        m.set(node.inputs['Normal'], normal)
    return node.outputs[0]


def haze(m, shader, reach=3800):
    """Aire entre la cámara y lo lejano: lo que separa planos en una vista aérea."""
    d = m.n('CameraData').outputs['View Distance']
    amount = m.math('SUBTRACT', 1, m.math('EXPONENT', m.math('DIVIDE', d, -reach)))
    amount = m.math('MULTIPLY', amount, m.n('LightPath').outputs['Is Camera Ray'])
    air = m.n('Emission', Color=srgb('#a99aa6' if DUSK else '#b4c6da'), Strength=.32 if DUSK else .8).outputs[0]
    return m.finish(m.n('MixShader', i0=amount, i1=shader, i2=air).outputs[0])


def scanned(name, tex, size, tint, rough=.82, bump=.8, grime=.5, contrast=1.0):
    """Hormigón o revoque escaneado + suciedad: chorreaduras, manchas grandes y base sucia."""
    m = Mat(name)
    uv = m.uv(1 / size)
    color = m.image(f'{tex}_color.jpg', uv)
    if contrast != 1:
        color = m.n('BrightContrast', Color=color, Contrast=contrast - 1).outputs[0]
    color = m.mix(1, color, srgb(tint), 'MULTIPLY')
    big = m.ramp(m.noise(m.pos(), .35, 5), [(.3, .82), (.7, 1.06)])
    streak = m.ramp(m.noise(m.pos((.9, .9, .1)), 1.5, 7, .7), [(.34, .7), (.56, 1.0)])
    dirt = m.mix(grime, (1, 1, 1, 1), streak, 'MULTIPLY')
    color = m.mix(1, m.mix(.75, color, big, 'MULTIPLY'), dirt, 'MULTIPLY')
    nmap = m.n('NormalMap', Strength=bump, Color=m.image(f'{tex}_normal.jpg', uv, False)).outputs[0]
    fine = m.n('Bump', Strength=.18, Distance=.01, Height=m.noise(m.pos(), 60, 3), Normal=nmap).outputs[0]
    r = m.math('ADD', m.math('MULTIPLY', m.noise(m.pos(), 3), .16), rough - .08)
    return m.pbr(Base_Color=color, Roughness=r, Normal=bevel(m, normal=fine), Specular_IOR_Level=.35)


def simple(name, color, rough=.6, metal=0.0, noise=.06, coat=0.0, soften=True, **extra):
    m = Mat(name)
    base = m.mix(1, srgb(color), m.ramp(m.noise(m.pos(), 2.2, 5), [(.25, 1 - noise * 2), (.75, 1 + noise)]), 'MULTIPLY')
    if soften:
        extra['Normal'] = bevel(m, .006)
    return m.pbr(Base_Color=base, Roughness=rough, Metallic=metal, Coat_Weight=coat, **extra)


def glass(name, tint=(.93, .97, .96, 1), dirt=.01):
    """Vidrio arquitectónico: refleja por Fresnel y deja pasar la luz sin cáusticas."""
    m = Mat(name)
    wave = m.n('Bump', Strength=.02, Distance=.05, Height=m.noise(m.pos(), .9, 1)).outputs[0]
    fresnel = m.n('Fresnel', IOR=1.52, Normal=wave).outputs[0]
    fresnel = m.math('ADD', m.math('MULTIPLY', fresnel, 1.35), dirt, True)
    fresnel = m.math('MULTIPLY', fresnel, m.math('SUBTRACT', 1, m.n('LightPath').outputs['Is Shadow Ray']))
    mix = m.n('MixShader', i0=fresnel, i1=m.n('BsdfTransparent', Color=tint).outputs[0],
              i2=m.n('BsdfGlossy', Color=(1, 1, 1, 1), Roughness=.006, Normal=wave).outputs[0])
    return m.finish(mix.outputs[0])


def tiles(name, a, b, w, h, grout='#5d5850', rough=.55, offset=0.0, joint=.004, bump=.4, mottling=.12):
    m = Mat(name)
    brick = m.n('TexBrick', {'offset': offset, 'squash': 1.0}, Vector=m.uv(), Color1=srgb(a), Color2=srgb(b),
                Mortar=srgb(grout), Scale=1.0, Mortar_Size=joint, Mortar_Smooth=.2, Bias=0.0,
                Brick_Width=w, Row_Height=h)
    color = m.mix(1, brick.outputs[0], m.ramp(m.noise(m.pos(), 5, 8, .7), [(.25, 1 - mottling * 2), (.75, 1 + mottling)]), 'MULTIPLY')
    color = m.mix(.6, color, m.ramp(m.noise(m.pos(), .5, 4), [(.3, .75), (.65, 1.05)]), 'MULTIPLY')
    height = m.math('ADD', m.math('MULTIPLY', m.math('SUBTRACT', 1, brick.outputs[1]), 1), m.math('MULTIPLY', m.noise(m.pos(), 40), .15))
    r = m.math('ADD', m.math('MULTIPLY', m.noise(m.pos(), 2), .3), rough - .15)
    return m.pbr(Base_Color=color, Roughness=r, Normal=m.n('Bump', Strength=bump, Distance=.008, Height=height).outputs[0])


def fabric(name, color):
    m = Mat(name)
    weave = m.n('Bump', Strength=.35, Distance=.004, Height=m.noise(m.pos(), 220, 2), Normal=bevel(m, .05)).outputs[0]
    return m.pbr(Base_Color=srgb(color), Roughness=.95, Normal=weave, Sheen_Weight=.3)


def emission(name, color, strength):
    m = Mat(name)
    return m.finish(m.n('Emission', Color=srgb(color), Strength=strength).outputs[0])


def leaf_material(name, a, b, vein=.1):
    m = Mat(name)
    rnd = m.n('NewGeometry').outputs['Random Per Island']
    color = m.mix(rnd, srgb(a), srgb(b))
    color = m.mix(.5, color, m.n('HueSaturation', Color=color, Saturation=.9, Value=m.math('ADD', m.math('MULTIPLY', m.n('ObjectInfo').outputs['Random'], .5), .7)).outputs[0])
    front = m.n('BsdfPrincipled', Base_Color=color, Roughness=.42, Specular_IOR_Level=.45).outputs[0]
    back = m.n('BsdfTranslucent', Color=m.mix(.5, color, srgb('#a5c02e'))).outputs[0]
    return m.finish(m.n('MixShader', i0=.32, i1=front, i2=back).outputs[0])


def district_wall():
    """Edificios reales de la zona (huella y altura OSM): vanos, persianas, balcones y luces."""
    m = Mat('districtWall')
    s = m.n('SeparateXYZ', Vector=m.n('UVMap').outputs[0])
    dice = m.n('SeparateColor', Color=m.n('VertexColor', {'layer_name': 'Col'}).outputs[0])
    tone, bay, floor = dice.outputs
    u = m.math('DIVIDE', s.outputs[0], m.math('ADD', 2.3, m.math('MULTIPLY', bay, 1.5)))
    v = m.math('DIVIDE', s.outputs[1], m.math('ADD', 2.75, m.math('MULTIPLY', floor, .35)))
    fu, fv = m.math('FRACT', u), m.math('FRACT', v)
    band = lambda f, a, b: m.math('MULTIPLY', m.math('GREATER_THAN', f, a), m.math('LESS_THAN', f, b))
    cell = m.n('CombineXYZ', X=m.math('FLOOR', u), Y=m.math('FLOOR', v), Z=m.math('MULTIPLY', tone, 50)).outputs[0]
    rnd = m.n('TexWhiteNoise', Vector=cell).outputs['Value']
    rnd2 = m.n('TexWhiteNoise', Vector=m.n('VectorMath', {'operation': 'ADD'}, i0=cell, i1=(7.3, 1.9, 4.4)).outputs[0]).outputs['Value']
    win = m.math('MULTIPLY', m.math('MULTIPLY', band(fu, .24, .78), band(fv, .3, .8)), m.math('GREATER_THAN', rnd, .1))
    inner = m.math('MULTIPLY', m.math('MULTIPLY', band(fu, .26, .76), band(fv, .325, .78)), win)
    split = m.math('LESS_THAN', m.math('ABSOLUTE', m.math('SUBTRACT', fu, .51)), .009)
    inner = m.math('MULTIPLY', inner, m.math('SUBTRACT', 1, split))
    shade = m.math('MULTIPLY', m.math('GREATER_THAN', fv, m.math('SUBTRACT', 1.0, m.math('MULTIPLY', rnd2, .55))), inner)
    pane = m.math('SUBTRACT', inner, shade)
    # Paleta de Nueva Córdoba: revoques claros, hormigón y mucho ladrillo visto
    wall = m.n('ValToRGB', Fac=tone)
    stops = [(0, '#cfc4b1'), (.2, '#b9aea0'), (.36, '#9a5a44'), (.52, '#ddd6ca'), (.68, '#8d8a85'), (.82, '#a56a50'), (.93, '#c9b08f')]
    el = wall.color_ramp.elements
    wall.color_ramp.interpolation = 'CONSTANT'
    while len(el) < len(stops):
        el.new(.5)
    for e, (at, c) in zip(el, stops):
        e.position, e.color = at, srgb(c)
    wall = m.mix(.8, wall.outputs[0], m.ramp(m.noise(m.pos((.6, .6, .1)), 1, 6), [(.3, .62), (.65, 1.05)]), 'MULTIPLY')
    wall = m.mix(m.math('LESS_THAN', fv, .07), wall, srgb('#b3aca0'))  # canto de losa
    color = m.mix(win, wall, srgb('#c8c4bb'))
    color = m.mix(shade, color, srgb('#bdb6a8'))
    color = m.mix(pane, color, srgb('#12171b'))
    height = m.math('SUBTRACT', m.math('LESS_THAN', fv, .07), m.math('MULTIPLY', win, 2))
    glow = m.math('MULTIPLY', m.math('MULTIPLY', pane, m.math('GREATER_THAN', rnd2, .66)), .9 if DUSK else 0.0)
    warm = m.mix(m.n('TexWhiteNoise', Vector=m.n('VectorMath', {'operation': 'ADD'}, i0=cell, i1=(3.1, 8.2, 1.7)).outputs[0]).outputs['Value'], srgb('#ffb463'), srgb('#ffe3bd'))
    return haze(m, m.n('BsdfPrincipled', Base_Color=color, Roughness=m.math('SUBTRACT', .9, m.math('MULTIPLY', pane, .82)),
                       Emission_Color=warm, Emission_Strength=glow,
                       Normal=m.n('Bump', Strength=.8, Distance=.12, Height=height).outputs[0]).outputs[0])


def tower_glass():
    """Muro cortina del Pocito: cada paño refleja apenas distinto y algunos están encendidos."""
    m = Mat('pocitoGlass')
    p = m.n('SeparateXYZ', Vector=m.n('NewGeometry').outputs['Position'])
    along = m.math('ADD', p.outputs[0], p.outputs[1])
    cell = m.n('CombineXYZ', X=m.math('FLOOR', m.math('DIVIDE', along, 2.85)), Y=m.math('FLOOR', m.math('DIVIDE', m.math('SUBTRACT', p.outputs[2], 8.2), 2.842))).outputs[0]
    rnd = m.n('TexWhiteNoise', Vector=cell).outputs['Value']
    color = m.mix(rnd, srgb('#1c2a33'), srgb('#3a4d58'))
    # Ambientes encendidos: pocos, de distinta intensidad y más claros contra el cielorraso
    other = m.n('TexWhiteNoise', Vector=m.n('VectorMath', {'operation': 'ADD'}, i0=cell, i1=(5.1, 2.7, 0)).outputs[0]).outputs['Value']
    up = m.math('FRACT', m.math('DIVIDE', m.math('SUBTRACT', p.outputs[2], 8.2), 2.842))
    depth = m.math('ADD', .25, m.math('MULTIPLY', up, .9))
    lit = m.math('MULTIPLY', m.math('MULTIPLY', m.math('GREATER_THAN', rnd, .8), depth), m.math('MULTIPLY', m.math('ADD', other, .15), .55 if DUSK else 0.0))
    return m.pbr(Base_Color=color, Metallic=.35, Roughness=m.math('ADD', .05, m.math('MULTIPLY', rnd, .06)), Emission_Color=srgb('#ffc88a'), Emission_Strength=lit)


def ground():
    m = Mat('suelo')
    tone = m.ramp(m.noise(m.pos(), .02, 9, .7), [(.35, .13), (.65, .3)])
    return haze(m, m.n('BsdfPrincipled', Base_Color=tone, Roughness=.95).outputs[0])


def district_roof():
    m = Mat('districtRoof')
    tone = m.mix(m.n('NewGeometry').outputs['Random Per Island'], srgb('#938d83'), srgb('#93715f'))
    tone = m.mix(.8, tone, m.ramp(m.noise(m.pos(), .22, 8, .7), [(.3, .55), (.65, 1.1)]), 'MULTIPLY')
    return haze(m, m.n('BsdfPrincipled', Base_Color=tone, Roughness=.95).outputs[0])


def water():
    """Agua que refracta de verdad; la luz del sol la atraviesa hasta el fondo."""
    m = Mat('water')
    ripple = m.math('ADD', m.noise(m.pos(), 1.6, 3), m.math('MULTIPLY', m.noise(m.pos(), 7, 3), .22))
    normal = m.n('Bump', Strength=.35, Distance=.05, Height=ripple).outputs[0]
    surface = m.n('BsdfPrincipled', Base_Color=(.86, .97, .98, 1), Roughness=0.0, IOR=1.333, Transmission_Weight=1.0, Normal=normal).outputs[0]
    through = m.n('BsdfTransparent', Color=(.8, .95, .97, 1)).outputs[0]
    return m.finish(m.n('MixShader', i0=m.n('LightPath').outputs['Is Shadow Ray'], i1=surface, i2=through).outputs[0])


def basin():
    """Vaso revestido: se azula con la profundidad y lleva la red de luz del agua (pileDron)."""
    m = Mat('basin')
    y = data['pool']['y']
    brick = m.n('TexBrick', {'offset': 0.0}, Vector=m.uv(), Color1=srgb('#a9c3c6'), Color2=srgb('#9ab7bc'), Mortar=srgb('#d2dcda'),
                Scale=1.0, Mortar_Size=.003, Brick_Width=.3, Row_Height=.3).outputs[0]
    h = m.n('SeparateXYZ', Vector=m.n('NewGeometry').outputs['Position']).outputs[2]
    depth = m.math('MULTIPLY', m.math('SUBTRACT', y - .05, h), .85, True)
    color = m.mix(depth, brick, m.mix(1, brick, srgb('#6fb0c4'), 'MULTIPLY'))
    warp = m.n('TexNoise', Vector=m.pos(), Scale=1.3, Detail=2.0).outputs[1]
    at = m.n('VectorMath', {'operation': 'ADD'}, i0=m.pos((1, 1, .6)), i1=m.n('VectorMath', {'operation': 'SCALE'}, i0=warp, Scale=.55).outputs[0]).outputs[0]
    edge = m.n('TexVoronoi', {'feature': 'DISTANCE_TO_EDGE'}, Vector=at, Scale=3.8).outputs[0]
    net = m.math('MULTIPLY', m.ramp(edge, [(0, 1), (.09, .5), (.32, 0)]), m.math('GREATER_THAN', depth, .02))
    return m.pbr(Base_Color=m.mix(m.math('MULTIPLY', net, .2), m.mix(.25, color, (0, 0, 0, 1)), (.85, .97, .97, 1)), Roughness=.35)


def perforated():
    m = Mat('perforated')
    v = m.n('TexVoronoi', {'distance': 'EUCLIDEAN'}, Vector=m.uv(), Scale=28.0, Randomness=0.0).outputs[0]
    hole = m.math('LESS_THAN', v, .28)
    base = m.n('BsdfPrincipled', Base_Color=srgb('#84888b'), Metallic=.9, Roughness=.42).outputs[0]
    return m.finish(m.n('MixShader', i0=hole, i1=base, i2=m.n('BsdfTransparent').outputs[0]).outputs[0])


def vertex_color(name='outdoor'):
    m = Mat(name)
    return m.pbr(Base_Color=m.n('VertexColor', {'layer_name': 'Col'}).outputs[0], Roughness=.7, Normal=bevel(m, .008))


def asphalt():
    m = Mat('asphalt')
    color = m.mix(1, m.image('asfalto_color.jpg', m.uv(1 / 2.08)), (.62, .62, .64, 1), 'MULTIPLY')
    stain = m.ramp(m.noise(m.pos((1, .35, 1)), .5, 7, .62), [(.35, .55), (.62, 1.05)])
    nm = m.n('NormalMap', Strength=1.0, Color=m.image('asfalto_normal.jpg', m.uv(1 / 2.08), False)).outputs[0]
    r = m.ramp(m.noise(m.pos(), .8, 5), [(.35, .5), (.6, .88)])
    return m.pbr(Base_Color=m.mix(.8, color, stain, 'MULTIPLY'), Roughness=r, Normal=nm)


M = {
    'concrete': scanned('concrete', 'hormigon', 2.71, '#fff6e8', grime=.35),
    'officeConcrete': scanned('officeConcrete', 'hormigon', 2.71, '#d8cdbd', grime=.45),
    # Ladrillo de hormigón gris claro a la vista (details.jpg, balcony.jpg)
    'block': tiles('block', '#c3c3bc', '#b0b1ab', .25, .09, '#85867f', .9, .5, .006, .9, .14),
    'alu': simple('alu', '#dcdddb', .3, .25, .02), 'aluDark': simple('aluDark', '#222426', .34, .5),
    'gasket': simple('gasket', '#0c0d0e', .8, soften=False), 'white': simple('white', '#e9e7e2', .85, noise=.02),
    'fabric': fabric('fabric', '#8d7565'), 'linen': fabric('linen', '#d9d4ca'), 'throw': fabric('throw', '#a08c78'),
    'screen': simple('screen', '#08090a', .12, soften=False),
    'plaster': scanned('plaster', 'hormigon', 2.71, '#ece7de', .9, .5, .6),
    'whitePlaster': scanned('whitePlaster', 'hormigon', 2.71, '#f6f3ee', .9, .5, .6),
    'tanPlaster': scanned('tanPlaster', 'hormigon', 2.71, '#ecd3b2', .9, .5, .4),
    'cream': scanned('cream', 'hormigon', 2.71, '#f1e6d0', .9, .5, .6),
    'greyConcrete': scanned('greyConcrete', 'hormigon', 2.71, '#b9b7b2', .9, .7, .6),
    'rawConcrete': scanned('rawConcrete', 'muro', 2.4, '#cfcac1', .95, 1, .6),
    'groove': simple('groove', '#4c4842', .9), 'lintel': simple('lintel', '#d9d8d3', .45, .3),
    'pipe': simple('pipe', '#a9abad', .35, .8),
    'frameMetal': simple('frameMetal', '#b4b8ba', .3, .95, .03), 'frameLight': simple('frameLight', '#e4e2dc', .4),
    'frameDark': simple('frameDark', '#1c1e20', .38, .5), 'railing': simple('railing', '#1d1f21', .4, .6),
    'railingLight': simple('railingLight', '#e3e2dd', .42, .1),
    'panel': simple('panel', '#4a4d50', .45, .7), 'perforated': perforated(),
    'glassRailing': glass('glassRailing', (.88, .96, .94, 1)), 'glassShop': glass('glassShop'), 'pane': glass('pane', (.72, .77, .76, 1)),
    'interior': simple('interior', '#e6dccb', .9), 'water': water(), 'basin': basin(), 'outdoor': vertex_color(),
    'deck': tiles('deck', '#a89a86', '#9a8c79', .6, .6, '#6d6457', .62, joint=.003),
    'patio': tiles('patio', '#b9b2a6', '#aaa296', .6, .6),
    'litWarm': emission('litWarm', '#ffc27d', .75), 'litDim': emission('litDim', '#ffd9ad', .32),
    'downlight': emission('downlight', '#ffd9a8', 14 if DUSK else 2), 'flame': emission('flame', '#ffb35c', 900 if DUSK else 60), 'tumbler': glass('tumbler', (.94, .97, .97, 1), .05),
    'poolLight': emission('poolLight', '#c8f0ff', 60),
    'strip': emission('strip', '#ffbf7a', 30),
    'grass': simple('grass', '#4d6a2c', 1, noise=.3), 'hedge': simple('hedge', '#34502a', 1, noise=.3),
    'sidewalk': tiles('sidewalk', '#8f8a81', '#7d7870', .4, .4, '#4e4a44', .8, joint=.006, bump=.7, mottling=.2),
    'curb': scanned('curb', 'muro', 2.4, '#b7b1a6', .9), 'asphalt': asphalt(),
    'marking': simple('marking', '#cfcbbf', .8, noise=.25),
    'brick': tiles('brick', '#8f4a34', '#a8614a', .25, .075, '#a39787', .88, .5, .008, .8, .18),
    'redSteel': simple('redSteel', '#a8281f', .4), 'redPlaster': simple('redPlaster', '#8e3a2c', .9, noise=.15),
    'terracotta': tiles('terracotta', '#a3604a', '#8f523f', .3, .3),
    'balconyPanel': simple('balconyPanel', '#707a86', .12, .3, coat=.6),
    'shutter': simple('shutter', '#a9a59c', .55, .2), 'shutterWhite': simple('shutterWhite', '#dedbd3', .6),
    'acUnit': simple('acUnit', '#d8d7d2', .55), 'roofMembrane': simple('roofMembrane', '#8d8981', .95, noise=.2),
    'safetyMesh': simple('safetyMesh', '#c4552a', .9), 'glass': simple('glass', '#10161a', .04, soften=False),
    'stone': scanned('stone', 'piedra', 2, '#ffffff', .95, 1.2), 'canalWater': simple('canalWater', '#2f4240', .06),
    'sand': simple('sand', '#b39d76', 1), 'playBlue': simple('playBlue', '#2b55a8', .4),
    'playOrange': simple('playOrange', '#d9591a', .4), 'lampPole': simple('lampPole', '#35383a', .45, .6),
    'shellFloor': scanned('shellFloor', 'muro', 2.4, '#b3b0aa', .85),
    'shellCeiling': simple('shellCeiling', '#dcd9d2', .6), 'shellRoof': simple('shellRoof', '#c2bdb3', .8, noise=.15),
    'shellSeam': simple('shellSeam', '#8d887f', .8), 'shellYellow': simple('shellYellow', '#f2b20f', .3, coat=.4),
    'shellRed': simple('shellRed', '#c8141f', .3, coat=.4), 'shellWhite': simple('shellWhite', '#e6e4df', .4),
    'shellLight': emission('shellLight', '#fff4e0', 22 if DUSK else 1), 'shellConcrete': simple('shellConcrete', '#a3a19b', .9),
    'shellDark': simple('shellDark', '#33373b', .5), 'shellGlass': simple('shellGlass', '#1b262b', .05),
    'shellVoid': simple('shellVoid', '#17191b', .9),
    'roofDetails': vertex_color('roofDetails'), 'suelo': ground(), 'districtWall': district_wall(), 'districtRoof': district_roof(),
    # Pocito Social Life: muro cortina oscuro con retícula clara
    'pocitoStone': simple('pocitoStone', '#d2cec4', .7, soften=False), 'pocitoConcrete': simple('pocitoConcrete', '#989c9c', .7, soften=False),
    'pocitoGlass': tower_glass(), 'pocitoVoid': simple('pocitoVoid', '#22282b', .5, soften=False),
    'pocitoSoil': simple('pocitoSoil', '#ac9079', 1), 'pocitoCrane': simple('pocitoCrane', '#49768f', .5),
    'paving': tiles('paving', '#94503f', '#7e4336', .2, .1, '#6b5a4e', .85, .5),
    'soil': simple('soil', '#4d3a2c', 1, noise=.3),
    'wood': tiles('wood', '#b08a5f', '#9b754d', 1.2, .18, '#6b4e33', .4, .35, .002, .15),
    'bark': simple('bark', '#5b4a3c', .95, noise=.35),
    'pot': simple('pot', '#4a4642', .7),
    'curtain': None, 'sofa': simple('sofa', '#8d8579', .95), 'timber': simple('timber', '#8a5e3a', .5, noise=.2),
    'roomLight': emission('roomLight', '#ffc98a', 32 if DUSK else 9), 'shopLight': emission('shopLight', '#ffd9a6', 34 if DUSK else 22),
}
for i, c in enumerate(['#ddd4c6', '#cfc6b8', '#e4dfd6', '#b9aea0']):
    M[f'room{i}'] = simple(f'room{i}', c, .9, soften=False)
# Voile: difunde, deja pasar luz y algo de vista
_c = Mat('curtain')
_cloth = _c.n('MixShader', i0=.5, i1=_c.n('BsdfDiffuse', Color=srgb('#efebe3')).outputs[0], i2=_c.n('BsdfTranslucent', Color=srgb('#efebe3')).outputs[0])
M['curtain'] = _c.finish(_c.n('MixShader', i0=.18, i1=_cloth.outputs[0], i2=_c.n('BsdfTransparent').outputs[0]).outputs[0])


# ---------------------------------------------------------------- geometría
def collection(name):
    c = bpy.data.collections.new(name)
    scene.collection.children.link(c)
    return c


def read(ref, kind=np.float32):
    return np.frombuffer(blob, kind, ref['count'], ref['offset'])


def to_blender(a):
    a = np.asarray(a, np.float32).reshape(-1, 3)
    return np.stack([a[:, 0], -a[:, 2], a[:, 1]], 1)


def mesh_object(name, verts, faces, material, where, uv=None, color=None, smooth=False):
    """`verts` en ejes de Blender; `faces` (n, k) con k fijo; `uv` y `color` por vértice."""
    faces = np.asarray(faces, np.int32)
    k = faces.shape[1]
    me = bpy.data.meshes.new(name)
    me.vertices.add(len(verts))
    me.vertices.foreach_set('co', np.asarray(verts, np.float32).ravel())
    me.loops.add(faces.size)
    me.loops.foreach_set('vertex_index', faces.ravel())
    me.polygons.add(len(faces))
    me.polygons.foreach_set('loop_start', np.arange(0, faces.size, k, dtype=np.int32))
    me.polygons.foreach_set('loop_total', np.full(len(faces), k, np.int32))
    if uv is not None and len(uv):
        me.uv_layers.new(name='UVMap').data.foreach_set('uv', np.asarray(uv, np.float32).reshape(-1, 2)[faces.ravel()].ravel())
    if color is not None:
        rgba = np.concatenate([np.asarray(color).reshape(-1, 3), np.ones((len(verts), 1))], 1).astype(np.float32)
        me.color_attributes.new('Col', 'FLOAT_COLOR', 'POINT').data.foreach_set('color', rgba.ravel())
    me.update(calc_edges=True)
    if smooth:
        me.shade_smooth()
    me.materials.append(M[material])
    ob = bpy.data.objects.new(name, me)
    where.objects.link(ob)
    return ob


def without_web_plants(g):
    """Saca de los muebles de la web las cuatro plantas simples: van modelos reales."""
    pos = read(g['position']).reshape(-1, 3, 3)
    keep = np.ones(len(pos), bool)
    for x, z in TERRACE_POTS:
        d = np.hypot(pos[:, :, 0] - x, pos[:, :, 2] - z).max(1)
        keep &= ~((d < .72) & (pos[:, :, 1].min(1) > data['pool']['y'] - .1))
    n = int(keep.sum())
    pick = lambda k: read(g[k]).reshape(len(pos), 3, -1)[keep].reshape(n * 3, -1)
    mesh_object('vivra.outdoor', to_blender(pick('position')), np.arange(n * 3).reshape(-1, 3), 'outdoor', COLS['vivra'], None, pick('color'))


TERRACE_POTS = [(-3.94, 5.98), (.02, 5.98), (4.87, 1.12), (-4.85, 1.12)]
COLS = {}
for group, parts in data['groups'].items():
    COLS[group] = collection(group)
    for key, g in parts.items():
        if key == 'pocitoCrane':
            continue  # la obra terminada no tiene grúas
        if key == 'outdoor':
            without_web_plants(g)
            continue
        idx = read(g['index'], np.uint32).reshape(-1, 3)
        mesh_object(f'{group}.{key}', to_blender(read(g['position'])), idx, key, COLS[group],
                    read(g['uv']) if g['uv']['count'] else None, read(g['color']) if 'color' in g else None)


class Quads:
    """Cajas y planos sueltos por material, en ejes de la web."""

    def __init__(self):
        self.by = {}

    def quad(self, material, pts, uv=((0, 0), (1, 0), (1, 1), (0, 1))):
        v, t = self.by.setdefault(material, ([], []))
        v += pts
        t += uv

    def box(self, material, x0, x1, y0, y1, z0, z1):
        for axis, val in ((0, x0), (0, x1), (1, y0), (1, y1), (2, z0), (2, z1)):
            r = [(x0, x1), (y0, y1), (z0, z1)]
            (a0, a1), (b0, b1) = [r[i] for i in range(3) if i != axis]
            pts = []
            for a, b in ((a0, b0), (a1, b0), (a1, b1), (a0, b1)):
                p = [a, b]
                p.insert(axis, val)
                pts.append(tuple(p))
            self.quad(material, pts, ((a0, b0), (a1, b0), (a1, b1), (a0, b1)))

    def flush(self, name, where):
        for material, (v, uv) in self.by.items():
            mesh_object(f'{name}.{material}', to_blender(v), np.arange(len(v)).reshape(-1, 4), material, where, uv)


# ------------------------------------------------ ventanas y ambientes
rooms = Quads()
INNER = 5.3


def hashed(*k):
    return (math.sin(sum(v * (i * 37.1 + 11.3) for i, v in enumerate(k))) * 43758.5453) % 1


class Room:
    """Coordenadas propias: x del plano, y desde el piso, s metros hacia adentro."""

    def __init__(self, a, c, floor, ceil, z, d, depth):
        self.a, self.c, self.f, self.t, self.z, self.d, self.depth = a, c, floor, ceil, z, d, depth

    def box(self, mat, x0, x1, y0, y1, s0, s1):
        z0, z1 = sorted((self.z + self.d * s0, self.z + self.d * s1))
        rooms.box(mat, min(x0, x1), max(x0, x1), self.f + y0, self.f + y1, z0, z1)

    def shell(self, near):
        a, c, f, t = self.a, self.c, self.f, self.t
        n, e = self.z + self.d * near, self.z + self.d * self.depth
        rooms.quad('white', [(a, f, e), (c, f, e), (c, t, e), (a, t, e)])
        for x in (a, c):
            rooms.quad('white', [(x, f, n), (x, f, e), (x, t, e), (x, t, n)])
        rooms.quad('white', [(a, t, n), (c, t, n), (c, t, e), (a, t, e)])
        rooms.quad('wood', [(a, f, n), (c, f, n), (c, f, e), (a, f, e)], ((n, a), (n, c), (e, c), (e, a)))


def window(p):
    """Corrediza de aluminio: marco fijo, hojas en dos rieles, burlete, vidrio y alféizar."""
    x0, x1, y0, y1, z, d = p['from'], p['to'], p['bottom'], p['top'], p['plane'], p['inward']
    alu = 'aluDark' if p['frame'] == 'frameDark' else 'alu'

    def box(mat, a, c, lo, hi, s0, s1):
        rooms.box(mat, a, c, lo, hi, *sorted((z + d * s0, z + d * s1)))

    w = .055
    for a, c, lo, hi in ((x0, x1, y0, y0 + .035), (x0, x1, y1 - w, y1), (x0, x0 + w, y0, y1), (x1 - w, x1, y0, y1)):
        box(alu, a, c, lo, hi, -.05, .05)
    if y0 - p['roomFloor'] > .3:
        box(alu, x0 - .03, x1 + .03, y0 - .025, y0, -.14, -.03)
    n, seed = p['leaves'], p['seed']
    a0, a1, lo, hi = x0 + w - .012, x1 - w + .012, y0 + .03, y1 - w + .012
    lap = .046 if n > 1 else 0
    width = (a1 - a0 + lap * (n - 1)) / n
    stile, rail = .046, .055
    for i in range(n):
        shift = 0
        if n > 1 and i == n - 1 and hashed(seed, x0, y0, 5) > .8:
            shift = -(.12 + .5 * hashed(seed, 6)) * width  # alguna quedó abierta
        l = a0 + i * (width - lap) + shift
        r_ = l + width
        s = -.02 if i % 2 else .022
        for a, c, b0, b1 in ((l, l + stile, lo, hi), (r_ - stile, r_, lo, hi), (l, r_, lo, lo + rail), (l, r_, hi - stile, hi)):
            box(alu, a, c, b0, b1, s - .016, s + .016)
        ga, gc, g0, g1 = l + stile, r_ - stile, lo + rail, hi - stile
        for a, c, b0, b1 in ((ga, ga + .005, g0, g1), (gc - .005, gc, g0, g1), (ga, gc, g0, g0 + .005), (ga, gc, g1 - .005, g1)):
            box('gasket', a, c, b0, b1, s - .009, s + .009)
        # Ningún vidrio queda perfectamente a plomo: cada hoja refleja un pedazo distinto
        tx, ty = (hashed(seed, i, 7) - .5) * .008, (hashed(seed, i, 8) - .5) * .008
        zz = lambda u, v: z + d * s + tx * u + ty * v
        rooms.quad('pane', [(ga, g0, zz(-1, -1)), (gc, g0, zz(1, -1)), (gc, g1, zz(1, 1)), (ga, g1, zz(-1, 1))])
        if n > 1 and i in (0, n - 1):
            hx = l + stile / 2 if i == 0 else r_ - stile / 2
            box('gasket', hx - .008, hx + .008, p['roomFloor'] + 1.0, p['roomFloor'] + 1.16, s - .021, s - .016)


def pleats(x0, x1, f, t, z, phase):
    """Cortina con pliegues reales, más cerrados arriba que abajo."""
    n = max(4, int((x1 - x0) / .013))
    xs = np.linspace(x0, x1, n + 1)
    wave = np.sin(xs * 2 * math.pi / .105 + phase + 1.3 * np.sin(xs * 9 + phase))
    for i in range(n):
        a, b_ = wave[i], wave[i + 1]
        rooms.quad('curtain', [(xs[i], f, z + a * .045), (xs[i + 1], f, z + b_ * .045), (xs[i + 1], t, z + b_ * .025), (xs[i], t, z + a * .025)])


plants_in = []


def furnish(room, p, lit):
    """Los ambientes de las fotos de los departamentos: livings y dormitorios."""
    h = lambda k: hashed(p['seed'], p['roomFloor'], k)
    a, c, D = room.a, room.c, room.depth
    side = 1 if h(1) > .5 else -1
    wall, other = (a, c) if side > 0 else (c, a)
    at = lambda off: wall + side * off  # distancia desde la pared del sillón
    far = lambda off: other - side * off
    if h(9) > .4:  # puerta abierta a un pasillo oscuro
        x = a + (c - a) * (.25 + .5 * h(10))
        room.box('white', x - .47, x + .47, 0, 2.1, D - .03, D - .01)
        room.box('shellVoid', x - .41, x + .41, 0, 2.04, D - .035, D - .03)
    if p['bottom'] - p['roomFloor'] > .5:
        for x in np.linspace(a + .1, c - .1, 5)[:-1]:  # placard
            room.box('timber', x, x + (c - a - .2) / 4 - .008, .06, 2.3, D - .6, D - .04)
        room.box('white', at(.02), at(2.05), .05, .3, 1.0, 2.6)
        room.box('linen', at(.02), at(2.0), .3, .52, 1.0, 2.6)
        room.box('throw', at(.75), at(2.04), .5, .56, .97, 2.63)
        room.box('timber', at(0), at(.05), .05, 1.05, .9, 2.7)
        for s in (1.1, 1.85):
            room.box('linen', at(.08), at(.5), .52, .68, s, s + .65)
        room.box('timber', at(.02), at(.45), .1, .5, 2.75, 3.15)
        lamp = ((a + c) / 2, 1.8)
    else:
        for i in range(3):
            s = 1.35 + i * .78
            room.box('fabric', at(.03), at(.9), .08, .42, s, s + .765)
            room.box('fabric', at(.03), at(.3), .42, .78, s, s + .765)
        room.box('timber', far(.02), far(.4), .2, .5, 1.3, 3.3)
        room.box('screen', far(.02), far(.06), .85, 1.5, 1.7, 2.85)
        room.box('throw', a + .5, c - .5, .005, .02, 1.3, 3.3)
        if h(11) > .55:
            plants_in.append((far(.42), room.f, room.z + room.d * .75))
        lamp = ((a + c) / 2, min(3.6, D - .6))
    if lit:
        room.box('roomLight', lamp[0] - .15, lamp[0] + .15, room.t - room.f - .06, room.t - room.f - .01, lamp[1] - .15, lamp[1] + .15)
    # Cortinas de piso a techo, casi siempre recogidas a los costados
    w = p['to'] - p['from']
    z = p['plane'] + p['inward'] * .24
    lo, hi = max(a + .02, p['from'] - .12), min(c - .02, p['to'] + .12)
    closed = h(2) > (.45 if p['kind'] == 1 else .8)
    left, right = (.5, .5) if closed else (.1 + .2 * h(3), .1 + .2 * h(4))
    if w > 1:
        for x0, x1 in ((lo, lo + (hi - lo) * left), (hi - (hi - lo) * right, hi)):
            pleats(x0, x1, room.f + .02, room.t - .03, z, h(5) * 6)


rows = {}
for p in data['panes']['vivra']:
    if p['kind'] == 2:
        shop = p
    elif p['kind'] == 3 and p['bottom'] < 40:
        rows.setdefault(('oficina', round(p['plane'], 2), p['roomFloor']), []).append(p)
    else:
        rows.setdefault(('vivienda', round(p['plane'], 2), p['roomFloor']), []).append(p)
for (kind, _, floor), row in rows.items():
    row.sort(key=lambda p: p['from'])
    cuts = [-INNER] + [(p['to'] + q['from']) / 2 for p, q in zip(row, row[1:])] + [INNER]
    if kind == 'oficina' or row[0]['kind'] == 3:
        cuts = [-INNER, INNER]
    for i in range(len(cuts) - 1):
        p = row[i]
        if p['inward'] > 0 and p['kind'] != 3 and floor > data['pool']['y'] - 3.2:
            # P15 al frente: arriba está el vaso de la pileta; ambiente corto y cortinado
            Room(cuts[i] + .06, cuts[i + 1] - .06, floor + .01, p['roomCeiling'], p['plane'], 1, 1.4).shell(.11)
            for x0, x1 in ((p['from'] - .1, p['from'] + .9), (p['to'] - .75, p['to'] + .1)):
                pleats(x0, x1, floor + .03, p['roomCeiling'] - .03, p['plane'] + .24, i)
            continue
        office = p['kind'] == 3
        room = Room(cuts[i] + .06, cuts[i + 1] - .06, floor + .01, p['roomCeiling'], p['plane'], p['inward'],
                    2.6 if kind == 'oficina' else p['depth'] if office else 4.4)
        room.shell(.11)
        if office:
            for x in np.arange(-4.2, 4.3, 2.1):
                room.box('timber', x - .7, x + .7, .7, .74, 1.2, 1.9)
                room.box('screen', x - .3, x + .3, .85, 1.2, 1.6, 1.63)
                room.box('gasket', x - .22, x + .22, .42, .95, .75, 1.05)
                room.box('shopLight' if kind == 'oficina' else 'roomLight', x - .5, x + .5, room.t - floor - .05, room.t - floor - .02, 1.4, 1.48)
        else:
            furnish(room, p, hashed(p['seed'], 21) > (.42 if DUSK else .84))
    for p in row:
        if 'leaves' in p:
            window(p)
        else:
            rooms.quad('pane', [(p['from'], p['bottom'], p['plane']), (p['to'], p['bottom'], p['plane']), (p['to'], p['top'], p['plane']), (p['from'], p['top'], p['plane'])])

# Local de PB (bannerOk): barra al fondo, estantes, mesas y globos de papel
p = shop
for x0, x1 in zip([p['from'], -3.84, -2.35, -1.0, 1.36, 2.96, 4.38], [-3.84, -2.35, -1.0, 1.36, 2.96, 4.38, p['to']]):
    t = (hashed(x0, 3) - .5) * .008
    rooms.quad('glassShop', [(x0, 0, p['plane'] - t), (x1, 0, p['plane'] + t), (x1, p['top'], p['plane'] + t), (x0, p['top'], p['plane'] - t)])
room = Room(p['from'], p['to'], .01, p['roomCeiling'], p['plane'], p['inward'], p['depth'])
room.shell(.05)
room.box('timber', -4.4, 1.8, 0, 1.02, 4.2, 4.8)
room.box('white', -4.45, 1.85, 1.02, 1.07, 4.15, 4.85)
room.box('timber', -5, 5, 0, .9, 5.75, 6.25)
for level in (1.5, 1.95, 2.4):
    room.box('timber', -4.6, 4.6, level, level + .035, 5.95, 6.25)
    for x in np.arange(-4.5, 4.4, .19):
        if RNG.random() > .3:
            room.box(['linen', 'white', 'pot', 'terracotta', 'gasket', 'throw'][RNG.integers(6)], x, x + .07 + RNG.random() * .09,
                     level + .035, level + .1 + RNG.random() * .22, 6.0, 6.18)
for x in (-3.9, -3.1, -.6, .7):  # máquinas sobre la barra
    room.box('screen' if x < -3 else 'alu', x, x + .55, 1.07, 1.5, 4.3, 4.7)
for x in (-3.6, -1.9, 2.4, 4.0):
    room.box('timber', x - .38, x + .38, .72, .75, 1.6, 2.36)
    room.box('gasket', x - .03, x + .03, 0, .72, 1.95, 2.01)
    for s0 in (1.0, 2.5):
        room.box('gasket', x - .22, x + .22, .43, .47, s0, s0 + .42)
        back = s0 if s0 < 2 else s0 + .39
        room.box('gasket', x - .22, x + .22, .6, .85, back, back + .03)
        for lx in (-.2, .18):
            for ls in (.02, .38):
                room.box('gasket', x + lx, x + lx + .02, 0, .43, s0 + ls, s0 + ls + .02)
for x in np.arange(-4.2, 4.3, 1.4):
    room.box('shopLight', x - .4, x + .4, room.t - .05, room.t - .02, 3.4, 3.46)
M['paper'] = emission('paper', '#ffe6c4', 3.5)
for x, y, s0 in ((-2.9, 2.95, 2.4), (2.9, 3.1, 2.9)):
    bpy.ops.mesh.primitive_uv_sphere_add(segments=40, ring_count=20, radius=.36, location=(x, -(p['plane'] + s0), y))
    globe = bpy.context.object
    globe.scale.z = .72
    globe.data.materials.append(M['paper'])
    globe.data.shade_smooth()
    room.box('gasket', x - .004, x + .004, y + .25, room.t, s0 - .004, s0 + .004)

# Encofrado de las bandas (details.jpg): tensores cada 78 cm y buña sobre el goterón
for n in range(1, 14):
    y = 4.8 + (n - 1) * 2.95
    rooms.box('groove', -INNER, INNER, y - .14, y - .132, -1.003, -.99)
    for x in np.arange(-5.07, 5.2, .78):
        for j in range(6):  # disco chico hecho con cuñas
            t0, t1 = j * math.pi / 3, (j + 1) * math.pi / 3
            rooms.quad('gasket', [(x, y + .5, -1.002)] + [(x + .017 * math.cos(t), y + .5 + .017 * math.sin(t), -1.002) for t in (t0, (t0 + t1) / 2, t1)])
# Ambientación de la terraza: mesa auxiliar, vasos, toallas y faroles
deck = data['pool']['y'] + .02


def cylinder(mat, x, y, z, radius, height, top_radius=None):
    bpy.ops.mesh.primitive_cone_add(vertices=40, radius1=radius, radius2=top_radius or radius, depth=height, location=(x, -z, y + height / 2))
    o = bpy.context.object
    o.data.materials.append(M[mat])
    o.data.shade_smooth()
    o.modifiers.new('canto', 'EDGE_SPLIT')


for x in (-2.03, 1.735):
    cylinder('timber', x, deck + .4, 5.15, .21, .03)
    cylinder('gasket', x, deck, 5.15, .018, .4)
    cylinder('gasket', x, deck, 5.15, .14, .015)
    for dx, dz, h in ((-.07, .05, .13), (.06, .08, .13), (.03, -.08, .24)):
        cylinder('tumbler', x + dx, deck + .43, 5.15 + dz, .03 if h < .2 else .04, h, .036 if h < .2 else .03)
for x, mat in ((-2.65, 'throw'), (1.12, 'linen'), (2.35, 'throw')):
    for i in range(3):
        rooms.box(mat, x - .2 + i * .006, x + .2 - i * .006, deck + .442 + i * .035, deck + .474 + i * .035, 4.74, 5.0)
for x, z, h in ((4.72, 4.95, .5), (4.98, 4.72, .34), (.56, 6.1, .42), (-4.8, 5.1, .5)):
    w = h * .27
    for a, c in ((0, .02), (h - .025, h)):
        rooms.box('gasket', x - w, x + w, deck + a, deck + c, z - w, z + w)
    for sx in (-1, 1):
        for sz in (-1, 1):
            rooms.box('gasket', *sorted((x + sx * w, x + sx * (w - .014))), deck, deck + h, *sorted((z + sz * w, z + sz * (w - .014))))
    cylinder('linen', x, deck + .02, z, w * .38, h * .42)
    cylinder('flame', x, deck + .025 + h * .42, z, .011, .045, .002)

# Azotea del vecino de Belgrano, a 4 m de la baranda: cornisas, puerta, tanques, caños y antena
roof = 45.2
for x0, x1, z0, z1, y in ((7.5, 14.5, 3, 8.8, roof + 2.95), (8.5, 12.5, 3.6, 8.2, roof + 4.75)):
    rooms.box('roofMembrane', x0 - .08, x1 + .08, y, y + .1, z0 - .08, z1 + .08)
rooms.box('acUnit', 7.46, 7.5, roof, roof + 2.05, 6.6, 7.45)
for i in range(7):
    rooms.box('acUnit', 7.44, 7.5, roof + 1.5 + i * .11, roof + 1.56 + i * .11, 3.7, 4.9)
for x, z in ((13.4, 4.4), (13.4, 6.2)):
    cylinder('frameLight', x, roof + 3.05, z, .62, 1.05, .56)
    cylinder('acUnit', x, roof + 4.1, z, .3, .12)
for x, z, h in ((6.6, 1.6, .9), (9.4, 1.5, .7), (12.2, 1.8, 1.0), (16.2, 2.6, .8), (18.5, 5.2, 1.1), (6.7, 9.2, .8)):
    cylinder('acUnit', x, roof, z, .09, h)
    cylinder('acUnit', x, roof + h, z, .17, .12, .05)
cylinder('gasket', 9.0, roof + 4.85, 7.6, .025, 3.2)
for i, w in enumerate((.7, .55, .4)):
    rooms.box('gasket', 9 - w, 9 + w, roof + 6.9 + i * .4, roof + 6.92 + i * .4, 7.59, 7.61)
rooms.box('acUnit', 5.4, 7.5, roof + .15, roof + .23, 5.3, 5.38)

# Pileta: vaso de 1,25 m con cuatro escalones a lo ancho (pileDron)
P = data['pool']
px0, px1, pz0, pz1, top, deep = P['x0'], P['x1'], P['z0'], P['z1'], P['y'], P['y'] - 1.25
rooms.quad('basin', [(px0, deep, pz0), (px1, deep, pz0), (px1, deep, pz1), (px0, deep, pz1)], ((px0, pz0), (px1, pz0), (px1, pz1), (px0, pz1)))
for z in (pz0, pz1):
    rooms.quad('basin', [(px0, deep, z), (px1, deep, z), (px1, top + .02, z), (px0, top + .02, z)], ((px0, 0), (px1, 0), (px1, 1.27), (px0, 1.27)))
for x in (px0, px1):
    rooms.quad('basin', [(x, deep, pz0), (x, deep, pz1), (x, top + .02, pz1), (x, top + .02, pz0)], ((pz0, 0), (pz1, 0), (pz1, 1.27), (pz0, 1.27)))
for i in range(4):
    rooms.box('basin', px1 - .42 * (i + 1), px1 - .42 * i, deep, top - .26 * (i + 1), pz0, pz1)
if DUSK:
    for x in np.linspace(px0 + 1.2, px1 - 2.4, 4):  # focos sumergidos
        rooms.box('poolLight', x - .09, x + .09, top - .62, top - .44, pz1 - .012, pz1 - .002)
    rooms.box('strip', -3.3, 1.2, top + 2.77, top + 2.79, 6.36, 6.39)  # luz bajo el alero
    rooms.box('strip', px0, px1, top - .02, top - .008, pz0 + .001, pz0 + .006)
rooms.quad('water', [(px0, top - .045, pz0), (px0, top - .045, pz1), (px1, top - .045, pz1), (px1, top - .045, pz0)])
rooms.flush('ambientes', COLS['vivra'])

# Linderos: el macizo está justo detrás, así que el vidrio es un espejo oscuro
front = Quads()
for p in data['panes']['linderos']:
    x0, x1, y0, y1, z = p['from'], p['to'], p['bottom'], p['top'], p['plane']
    luck = hashed(p['seed'], 33) if DUSK and p['roomFloor'] > 1 else 0  # al atardecer, algunas prendidas
    front.quad('litWarm' if luck > .84 else 'litDim' if luck > .66 else 'glass', [(x0, y0, z), (x1, y0, z), (x1, y1, z), (x0, y1, z)])
front.flush('vidrios', COLS['linderos'])


def polygon(name, points, y, material, where):
    me = bpy.data.meshes.new(name)
    me.from_pydata([(x, -z, y) for x, z in points], [], [list(range(len(points)))])
    me.uv_layers.new(name='UVMap').data.foreach_set('uv', [c for p in points for c in p])
    me.materials.append(M[material])
    where.objects.link(bpy.data.objects.new(name, me))


for key, mat, y in (('sidewalk', 'paving', -.004), ('paving', 'paving', .002), ('band', 'grass', .05), ('bed', 'soil', .06)):
    polygon(f'plaza.{key}', data['plaza'][key], y, mat, COLS['plaza'])
E_ = 9000
polygon('suelo', [(-E_, -E_), (E_, -E_), (E_, E_), (-E_, E_)], -.155, 'suelo', COLS['calles'])

tank = data['tank']
bpy.ops.mesh.primitive_cylinder_add(vertices=64, radius=tank['radius'], depth=tank['height'],
                                    location=(tank['x'], -tank['z'], tank['base'] + tank['height'] / 2))
ob = bpy.context.object
ob.name = 'tanque'
ob.data.materials.append(M['concrete'])
ob.data.shade_smooth()
ob.modifiers.new('canto', 'EDGE_SPLIT')


# ---------------------------------------------------------------- vegetación
def leaves_mesh(centers, radius, per, size, rng):
    """Hojas de verdad: cada una son dos caras plegadas sobre la nervadura."""
    n = len(centers) * per
    offs = rng.normal(size=(n, 3))
    offs *= (radius * rng.random((n, 1)) ** .5) / np.linalg.norm(offs, axis=1, keepdims=True)
    at = np.repeat(centers, per, 0) + offs * (1, 1, .75)
    d = rng.normal(size=(n, 3)) * (1, 1, .5) + offs / radius + (0, 0, -.35)
    d /= np.linalg.norm(d, axis=1, keepdims=True)
    up = rng.normal(size=(n, 3)) * .6 + (0, 0, 1)
    s = np.cross(d, up)
    s /= np.linalg.norm(s, axis=1, keepdims=True) + 1e-9
    u = np.cross(s, d)
    L = (size * (.6 + .8 * rng.random((n, 1))))
    W = L * .24
    v = np.stack([at, at + d * L * .45 + s * W + u * W * .5, at + d * L, at + d * L * .45 - s * W + u * W * .5,
                  at + d * L * .45], 1).reshape(-1, 3)
    b = np.arange(n)[:, None] * 5
    faces = np.concatenate([b + [0, 1, 4], b + [4, 1, 2], b + [0, 4, 3], b + [4, 2, 3]])
    return v, faces


def tree_mesh(name, seed, leaf, height=10.0, crown=3.4, trunk=.2, tips=620, per=95, size=.19, where=None):
    """Árbol por colonización: las puntas llenan la copa y cada rama busca la más cercana."""
    rng = np.random.default_rng(seed)
    cy = height - crown * 1.2
    pts = rng.normal(size=(tips, 3))
    pts *= rng.random((tips, 1)) ** .3 / np.linalg.norm(pts, axis=1, keepdims=True)
    # Copa con lóbulos: masas separadas por claros, no una esfera
    lobes = np.clip(rng.normal(size=(16, 3)), -1.3, 1.3) * (.46, .46, .5)
    near = np.linalg.norm(pts[:, None] - lobes[None], axis=2).argmin(1)
    pts = lobes[near] + (pts - lobes[near] * .3) * .8
    pts = pts * (crown, crown, crown * 1.15) + (0, 0, cy)
    nodes = [np.array([0, 0, -.2])]
    parent = [-1]
    bend = rng.normal(size=2) * .12
    fork = cy - crown * .95
    for k in range(1, 8):
        z = fork * k / 7
        nodes.append(np.array([bend[0] * math.sin(k * .7), bend[1] * math.sin(k * .9), z]))
        parent.append(len(nodes) - 2)
    order = np.argsort(np.linalg.norm(pts - nodes[-1], axis=1))
    load = {}
    ends = []
    for i in order:
        arr = np.array(nodes[7:])
        delta = pts[i] - arr
        cost = np.linalg.norm(delta, axis=1) + np.maximum(0, -delta[:, 2]) * .8
        j = int(cost.argmin()) + 7
        start = nodes[j]
        dist = np.linalg.norm(pts[i] - start)
        steps = max(1, int(dist / .45))
        for s in range(1, steps + 1):
            t = s / steps
            p = start + (pts[i] - start) * t + rng.normal(size=3) * .05 + np.array([0, 0, .18 * math.sin(t * math.pi) * dist * .4])
            parent.append(j if s == 1 else len(nodes) - 1)
            nodes.append(p)
        ends.append(len(nodes) - 1)
    # Grosor por la regla de Leonardo: la sección suma la de sus ramas
    area = np.zeros(len(nodes))
    area[ends] = 1
    for i in range(len(nodes) - 1, 0, -1):
        area[i] = max(area[i], .6)
        area[parent[i]] += area[i] * (1 if parent[i] >= 0 else 0)
    r = trunk * np.sqrt(area / area[1])
    r = np.maximum(r, .006)
    nodes = np.array(nodes)
    sides = 7
    verts, faces = [], []
    ang = np.arange(sides) / sides * 2 * math.pi
    for i in range(1, len(nodes)):
        a, b = nodes[parent[i]], nodes[i]
        d = b - a
        L = np.linalg.norm(d)
        if L < 1e-5:
            continue
        d /= L
        s = np.cross(d, (0, 0, 1) if abs(d[2]) < .9 else (1, 0, 0))
        s /= np.linalg.norm(s)
        u = np.cross(d, s)
        ring = np.cos(ang)[:, None] * s + np.sin(ang)[:, None] * u
        base = len(verts) * sides
        ra = min(r[parent[i]], r[i] * 1.35)
        verts += [a + ring * ra, b + ring * r[i]]
        k = np.arange(sides)
        faces.append(np.stack([base + k, base + (k + 1) % sides, base + sides + (k + 1) % sides, base + sides + k], 1))
    wood = mesh_object(name + '.tronco', np.concatenate(verts), np.concatenate(faces), 'bark', where, smooth=True)
    v, f = leaves_mesh(nodes[ends], .55 * crown / 3.4, per, size, rng)
    foliage = mesh_object(name + '.hojas', v, f, leaf, where)
    return wood.data, foliage.data


M['leafA'] = leaf_material('leafA', '#3a4f26', '#62773b')
M['leafB'] = leaf_material('leafB', '#2b4022', '#4c6431')
M['leafPlant'] = leaf_material('leafPlant', '#2f5426', '#5d8038')
proto = collection('prototipos')
proto.hide_render = proto.hide_viewport = True


def append(asset, names):
    path = os.path.join(ASSETS, asset, asset + '.blend')
    if not os.path.exists(path):
        raise SystemExit('Falta ' + path + ': correr python3 -I scripts/blender/fetch-assets.py')
    with bpy.data.libraries.load(path, link=False) as (_, dst):
        dst.objects = list(names)
    return [o.data for o in dst.objects]


def place(meshes, x, y, z, scale, turn, where, name):
    """Copia liviana en ejes de la web: todas comparten la misma malla."""
    for me in meshes:
        o = bpy.data.objects.new(name, me)
        o.matrix_world = Matrix.Translation((x, -z, y)) @ Matrix.Rotation(turn, 4, 'Z') @ Matrix.Diagonal((*scale, 1))
        where.objects.link(o)


# (mallas, alto y radio de copa del modelo en metros)
KINDS = [(append('jacaranda_tree', ['jacaranda_tree_LOD1']), 19.5, 10.5),
         (append('tree_small_02', ['tree_small_02_LOD1']), 4.56, 1.8)]
POTTED = append('potted_plant_01', ['potted_plant_01_' + k for k in ('stem', 'pot', 'pebbles', 'leaves')])
PACHIRA = append('pachira_aquatica_01', ['pachira_aquatica_01_leaves_d', 'pachira_aquatica_01_bark_d'])
green = COLS['arboles'] = collection('arboles')
for i, t in enumerate(data['trees']):
    if math.hypot(t['x'], t['z'] - 15) > 190:
        continue
    meshes, high, wide = KINDS[i % 2]
    k = t['h'] / high
    w = min(k * 1.25, max(k * .85, t['r'] * 1.25 / wide))
    place(meshes, t['x'], 0, t['z'], (w, w, k), t['rot'] * 7, green, f'arbol.{i}')

for i, (x, y, z) in enumerate(plants_in):
    data['plants'].append({'x': x, 'y': y, 'z': z, 'pot': .4, 'crown': .5, 'lift': 1.15})
# Macetas de los balcones y de la terraza
for i, p in enumerate(data['plants']):
    k = (p['lift'] + .25) / 1.38
    place(POTTED, p['x'], p['y'], p['z'], (k, k, k), i * 2.4, COLS['vivra'], f'planta.{i}')
for i, (x, z) in enumerate(TERRACE_POTS):
    y = data['pool']['y'] + .02
    if i < 2:
        bpy.ops.mesh.primitive_cone_add(vertices=48, radius1=.2, radius2=.27, depth=.46, location=(x, -z, y + .23))
        bpy.context.object.data.materials.append(M['pot'])
        bpy.context.object.data.shade_smooth()
        bpy.context.object.modifiers.new('canto', 'EDGE_SPLIT')
        place(PACHIRA, x, y + .42, z, (1.05, 1.05, 1.05), i * 2.1 + .6, COLS['vivra'], f'pachira.{i}')
    else:
        place(POTTED, x, y, z, (1.05, 1.05, 1.05), i * 1.7, COLS['vivra'], f'maceta.{i}')
for key in ('vivra', 'plaza'):
    src = bpy.data.objects.get(f'{key}.hedge')
    # Cercos: hojas sobre el volumen, para que no sean cajas verdes
    if src:
        rng = np.random.default_rng(3)
        co = np.array([v.co for v in src.data.vertices]).reshape(-1, 24, 3)
        cs = []
        for box in co:
            lo, hi = box.min(0), box.max(0)
            n = int(np.prod(np.maximum(hi - lo, .3)) * 70)
            cs.append(lo + rng.random((n, 3)) * (hi - lo))
        v, f = leaves_mesh(np.concatenate(cs), .16, 9, .07, rng)
        mesh_object(f'{key}.cerco', v, f, 'leafB', COLS[key])

# ---------------------------------------------------------------- luz y cámara
world = bpy.data.worlds.new('cielo')
scene.world = world
world.use_nodes = True
nt = world.node_tree
nt.nodes.clear()
sky = nt.nodes.new('ShaderNodeTexSky')
kinds = [i.identifier for i in sky.bl_rna.properties['sky_type'].enum_items]
sky.sky_type = 'MULTIPLE_SCATTERING' if 'MULTIPLE_SCATTERING' in kinds else kinds[0]
sky.sun_disc = False
bg = nt.nodes.new('ShaderNodeBackground')
bg.inputs['Strength'].default_value = .2
nt.links.new(sky.outputs[0], bg.inputs[0])
nt.links.new(bg.outputs[0], nt.nodes.new('ShaderNodeOutputWorld').inputs[0])
env = nt.nodes.new('ShaderNodeTexEnvironment')
spin = nt.nodes.new('ShaderNodeMapping')
if DUSK:
    env.image = bpy.data.images.load(os.path.join(ASSETS, 'sunset_jhbcentral', 'sunset_jhbcentral.exr'))
    # Se levanta la mirada unos grados: de la foto 360 queda el cielo, no su ciudad
    lift = nt.nodes.new('ShaderNodeVectorMath')
    lift.operation = 'MULTIPLY_ADD'
    lift.inputs[1].default_value = (1, 1, .85)
    lift.inputs[2].default_value = (0, 0, .085)
    nt.links.new(nt.nodes.new('ShaderNodeTexCoord').outputs['Generated'], lift.inputs[0])
    nt.links.new(lift.outputs[0], spin.inputs[0])
    nt.links.new(spin.outputs[0], env.inputs[0])
    vivid = nt.nodes.new('ShaderNodeHueSaturation')
    vivid.inputs['Saturation'].default_value = 1.45
    nt.links.new(env.outputs[0], vivid.inputs['Color'])
    nt.links.new(vivid.outputs[0], bg.inputs[0])
    bg.inputs['Strength'].default_value = 1.0


def aim_backdrop(cam, u):
    """Gira la foto 360 para que su columna u (0-1) quede en el centro de la cámara."""
    d = cam.matrix_world.to_quaternion() @ Vector((0, 0, -1))
    spin.inputs['Rotation'].default_value[2] = -2 * math.pi * (u - .5) - math.atan2(d.y, d.x)


sun = bpy.data.lights.new('sol', 'SUN')
sun.energy = 5.6
sun.angle = math.radians(.6)
sun.color = (1, .88, .73)
so = bpy.data.objects.new('sol', sun)
scene.collection.objects.link(so)


def set_sun(azimuth, elevation):
    """Azimut en grados desde el norte (+y de Blender) hacia Belgrano (+x)."""
    a, e = math.radians(azimuth), math.radians(elevation)
    d = Vector((math.sin(a) * math.cos(e), math.cos(a) * math.cos(e), math.sin(e)))
    so.rotation_euler = d.to_track_quat('Z', 'Y').to_euler()
    so.hide_render = DUSK
    sky.sun_elevation, sky.sun_rotation = e, a


def camera(name, pos, target, lens, shift=0.0, level=False, fstop=None, clip=.1):
    cam = bpy.data.cameras.new(name)
    cam.lens = lens
    cam.shift_y = shift
    cam.clip_start = clip  # saltea el edificio de enfrente, que igual se refleja
    cam.clip_end = 3000
    o = bpy.data.objects.new(name, cam)
    p = Vector((pos[0], -pos[2], pos[1]))
    t = Vector((target[0], -target[2], pos[1] if level else target[1]))
    o.location = p
    o.rotation_euler = (t - p).to_track_quat('-Z', 'Y').to_euler()
    if fstop:
        cam.dof.use_dof = True
        cam.dof.focus_distance = (t - p).length
        cam.dof.aperture_fstop = fstop
    scene.collection.objects.link(o)
    return o


# cámara, tamaño, sol (azimut, altura), exposición. El frente recibe sol por el hueco de la
# Shell; el contrafrente mira al sur y solo lo toca el sol bajo del verano.
CAMS = {
    # Mismo encuadre que bannerOk.png: de frente, líneas verticales derechas
    'frente': (camera('frente', (0, 3.2, -34), (0, 0, 0), 28, .235, True, clip=19.5), (1133, 823), (60, 38), .75),
    'aerea': (camera('aerea', (24, 62, -36), (-1, 42, 5), 28), (1600, 1000), (60, 38), .1),
    'terraza': (camera('terraza', (-4.6, 51.1, .2), (2.6, 49.6, 5.6), 24, fstop=5.6), (1600, 1000), (60, 38), 0),
    'atardecer': (camera('atardecer', (-2.5, 51.15, -.3), (4.1, 50.2, 3.75), 24, fstop=8), (1600, 1000), (60, 38), -.45),
    'pileta': (camera('pileta', (1.2, 57.5, 2.2), (1.5, 49.3, 4.2), 30), (1000, 1250), (60, 38), 0),
    'contrafrente': (camera('contrafrente', (0, 3.4, 78), (0, 0, 40), 30, .392, True, clip=25), (1080, 1350), (-105, 22), .7),
    'vereda': (camera('vereda', (-3, 1.7, -15.4), (.8, 11.5, 0), 20), (1600, 1000), (60, 38), .6),
    'ventana': (camera('ventana', (-.6, 30.6, -7.2), (-2.3, 29.75, 0), 40), (1600, 1000), (60, 38), .6),
    'balcones': (camera('balcones', (10, 34, -14), (-.5, 29.5, 0), 38, fstop=4), (1600, 1000), (60, 38), .4),
    # Desde la estación Shell, en diagonal enfrente
    'shell-techo': (camera('shell-techo', (33, 1.6, -23.5), (6, 13, 0), 18), (1600, 900), (60, 38), 1.0),
    'shell-esquina': (camera('shell-esquina', (44, 1.7, -15.2), (12, 13, -5), 20), (1600, 900), (60, 38), 1.0),
    'shell-drone': (camera('shell-drone', (47, 9, -27.5), (6, 19, 0), 22), (1600, 900), (60, 38), .8),
    # Terraza sin ciudad de fondo
    'cerrada-agua': (camera('cerrada-agua', (-.2, 49.75, .7), (-.2, 50.05, 6.5), 24, fstop=5.6), (1600, 900), (60, 38), -.1),
    'cerrada-reposera': (camera('cerrada-reposera', (-4.3, 50.15, 3.3), (-1.7, 49.6, 5.5), 35, fstop=2.8), (1600, 900), (60, 38), -.1),
    'cerrada-cenital': (camera('cerrada-cenital', (0, 57.5, 3.0), (0, 49.1, 3.7), 30), (1600, 900), (60, 38), -.1),
    # La terraza manda: cámara alta mirando hacia abajo, ciudad solo en el borde
    'terraza-a': (camera('terraza-a', (-4.5, 52.0, -.2), (1.9, 49.0, 4.3), 22, fstop=8), (1600, 900), (60, 38), -.3),
    'terraza-b': (camera('terraza-b', (-4.4, 51.0, 3.2), (4.2, 49.1, 3.6), 24, fstop=8), (1600, 900), (60, 38), -.3),
    'terraza-c': (camera('terraza-c', (4.6, 51.5, .1), (-1.8, 49.1, 4.6), 22, fstop=8), (1600, 900), (60, 38), -.3),
    'terraza-d': (camera('terraza-d', (-6.5, 55.5, -3.5), (3.2, 48.4, 4), 26), (1600, 900), (60, 38), -.3),
    # Terraza con el Pocito
    'pocito-agua': (camera('pocito-agua', (-4.2, 49.65, 1.3), (185, 62, 91), 32, fstop=8), (1600, 900), (60, 38), -.35),
    'pocito-sombrilla': (camera('pocito-sombrilla', (-.6, 50.3, 3.1), (185, 60, 91), 32, fstop=8), (1600, 900), (60, 38), -.35),
    'pocito-tele': (camera('pocito-tele', (-4.3, 50.9, .9), (185, 66, 91), 60, fstop=11), (1600, 900), (60, 38), -.35),
}

# Tomas en movimiento: (segundo, posición, punto al que mira), en ejes de la web
FPS = 24
SHOTS = {
    # lente, sol, exposición al atardecer (principio, final), claves
    'llegada': (22, (60, 38), (1.3, 1.0), [
        (0, (45, 1.8, -17.6), (14, 9, -4)),
        (6, (9, 1.9, -13.2), (.4, 4.4, 0)),
        (11, (-2.2, 1.8, -14), (.6, 17, 0)),
    ]),
    'balcones': (36, (60, 38), (.7, .7), [
        (0, (9.5, 29.5, -12), (-.6, 25.5, 0)),
        (5, (7, 36.5, -11), (-.6, 32.6, 0)),
    ]),
    'drone': (24, (60, 38), (-.3, -.3), [
        (0, (-9.5, 58.5, -8.5), (2.6, 48, 3.4)),
        (7, (-4.5, 51.9, -.1), (1.9, 49.0, 4.3)),
    ]),
    'agua': (24, (60, 38), (-.1, -.1), [
        (0, (-1.5, 49.72, .8), (-1.2, 50.0, 6.5)),
        (4, (1.1, 49.78, .8), (.8, 50.05, 6.5)),
    ]),
    'cierre': (30, (60, 38), (-.1, -.35), [
        (0, (0, 55.2, 3.2), (0, 49.1, 3.7)),
        (6, (0, 58.6, 3.0), (0, 49.1, 3.7)),
    ]),
}


def shot(name):
    lens, light, exposure, keys = SHOTS[name]
    ob = camera('toma-' + name, keys[0][1], keys[0][2], lens)
    ob.rotation_mode = 'QUATERNION'
    last = None
    for sec, pos, target in keys:
        p, t = Vector((pos[0], -pos[2], pos[1])), Vector((target[0], -target[2], target[1]))
        q = (t - p).to_track_quat('-Z', 'Y')
        if last:
            q.make_compatible(last)
        last = q
        ob.location, ob.rotation_quaternion = p, q
        for path in ('location', 'rotation_quaternion'):
            ob.keyframe_insert(path, frame=1 + round(sec * FPS))
    set_sun(*light)
    scene.render.fps = FPS
    scene.render.use_motion_blur = args.desenfoque
    if DUSK:
        for value, sec in zip(exposure, (keys[0][0], keys[-1][0])):
            scene.view_settings.exposure = value
            scene.view_settings.keyframe_insert('exposure', frame=1 + round(sec * FPS))
        bpy.context.view_layer.update()
        aim_backdrop(CAMS['atardecer'][0], BACKDROP['atardecer'])  # un solo cielo para todo el video
    scene.frame_start, scene.frame_end = 1, 1 + round(keys[-1][0] * FPS)
    return ob


# Columna de la foto 360 que va al centro de cada cámara
BACKDROP = {'atardecer': .655}

# ---------------------------------------------------------------- render
scene.render.engine = 'CYCLES'
prefs = bpy.context.preferences.addons['cycles'].preferences
prefs.compute_device_type = 'METAL'
prefs.get_devices()
for d in prefs.devices:
    d.use = d.type == 'METAL'
cy = scene.cycles
cy.device = 'GPU'
cy.samples = args.muestras
cy.use_adaptive_sampling = True
cy.adaptive_threshold = .02
cy.use_denoising = True
cy.denoiser = 'OPENIMAGEDENOISE'
cy.max_bounces = 8
cy.transmission_bounces = 8
cy.transparent_max_bounces = 16
cy.sample_clamp_indirect = 6
cy.caustics_reflective = cy.caustics_refractive = False
scene.render.use_persistent_data = True
scene.view_settings.view_transform = 'AgX'
scene.view_settings.look = 'AgX - Medium High Contrast'
scene.view_settings.exposure = 0.0
scene.camera = CAMS['frente'][0]
set_sun(*CAMS['frente'][2])
scene.render.image_settings.file_format = 'PNG'

if args.guardar:
    bpy.ops.wm.save_as_mainfile(filepath=os.path.join(DATA, 'VIVRA-Atardecer.blend' if DUSK else 'VIVRA-Exterior.blend'), compress=True, relative_remap=True)
    print('GUARDADO')
for name in filter(None, args.render.split(',')):
    ob, (w, h), light, scene.view_settings.exposure = CAMS[name]
    set_sun(*light)
    scene.camera = ob
    if DUSK:
        bpy.context.view_layer.update()
        if name.startswith(('terraza-', 'cerrada', 'pocito', 'shell')):  # el mismo cielo que el video
            aim_backdrop(CAMS['atardecer'][0], BACKDROP['atardecer'])
        else:
            aim_backdrop(ob, BACKDROP.get(name, .45))
    scene.render.resolution_x = args.ancho
    scene.render.resolution_y = round(args.ancho * h / w)
    scene.render.filepath = os.path.join(DATA, f'{name}.png')
    t = time.time()
    bpy.ops.render.render(write_still=True)
    print(f'RENDER {name} {time.time() - t:.1f}s')
if args.video:
    scene.camera = shot(args.video)
    scene.render.resolution_x, scene.render.resolution_y = args.ancho, round(args.ancho * 9 / 16 / 2) * 2
    span, _, step = args.cuadros.partition(':')
    first, final = (int(v) for v in span.split('-'))
    folder = os.path.join(DATA, 'video', f'{args.video}-{args.ancho}')
    os.makedirs(folder, exist_ok=True)
    for f in range(first, min(final, scene.frame_end) + 1, int(step or 1)):
        out = os.path.join(folder, f'{f:04d}.png')
        if os.path.exists(out):
            continue  # se puede cortar y retomar
        scene.frame_set(f)
        scene.cycles.seed = f
        scene.render.filepath = out
        t = time.time()
        bpy.ops.render.render(write_still=True)
        print(f'CUADRO {f} {time.time() - t:.1f}s', flush=True)
