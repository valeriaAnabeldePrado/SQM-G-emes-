"""Baja de Poly Haven (CC0) lo que usa build-scene.py y verifica cada archivo.

  python3 -I scripts/blender/fetch-assets.py
"""
import hashlib
import json
import os
import subprocess
from concurrent.futures import ThreadPoolExecutor

OUT = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', '..', 'design', 'vivra-blender', 'assets')
MODELS = ['jacaranda_tree', 'tree_small_02', 'potted_plant_01', 'pachira_aquatica_01']
HDRI = 'sunset_jhbcentral'


def get(url):
    return subprocess.run(['curl', '-sfL', '--retry', '3', '-A', 'asset-fetch/1.0', url], check=True, capture_output=True).stdout


def fetch(job):
    folder, rel, info = job
    path = os.path.normpath(os.path.join(folder, rel))
    if not path.startswith(os.path.normpath(folder) + os.sep):
        raise ValueError(f'ruta sospechosa: {rel}')
    if not (os.path.exists(path) and hashlib.md5(open(path, 'rb').read()).hexdigest() == info['md5']):
        body = get(info['url'])
        if hashlib.md5(body).hexdigest() != info['md5']:
            raise ValueError(f'{rel}: no coincide el md5')
        os.makedirs(os.path.dirname(path), exist_ok=True)
        open(path, 'wb').write(body)
    return info['size']


jobs = []
files = json.loads(get(f'https://api.polyhaven.com/files/{HDRI}'))
jobs.append((os.path.join(OUT, HDRI), f'{HDRI}.exr', files['hdri']['8k']['exr']))
for name in MODELS:
    blend = json.loads(get(f'https://api.polyhaven.com/files/{name}'))['blend']['2k']['blend']
    jobs.append((os.path.join(OUT, name), f'{name}.blend', blend))
    jobs += [(os.path.join(OUT, name), rel, info) for rel, info in blend.get('include', {}).items()]
with ThreadPoolExecutor(6) as pool:
    print(f'{sum(pool.map(fetch, jobs)) / 1e6:.0f} MB, {len(jobs)} archivos')
