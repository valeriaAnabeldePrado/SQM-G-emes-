// node scripts/edificio-3d/bake-exterior.mjs (Node 22+)
// El segundo canal UV recibe visibilidad hemisférica, independiente de la hora.
// Ni el cálculo de rayos ni el BVH de esta herramienta se envían a la web.
// Agregar --cycles para mezclar la oclusión de Blender en toda la envolvente (Python 3 + Pillow).
// El mapa sale de: Blender -b design/vivra-cycles/VIVRA-Terraza.blend -P scripts/edificio-3d/blender-bake-ao.py -- design/vivra-cycles/cycles-ao-full.png 1024 512
import { execFileSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import { createRequire } from 'node:module'
import { writeFileSync } from 'node:fs'
import { crc32, deflateSync } from 'node:zlib'
import * as T from 'three'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'
import {
  createBoxList,
  buildBoxGeometries
} from '../../src/components/web-sections/edificio-3d/architecture/boxes.js'
import { buildTower } from '../../src/components/web-sections/edificio-3d/buildings/vivra-guemes/tower.js'
import { buildBalconyLife } from '../../src/components/web-sections/edificio-3d/buildings/vivra-guemes/balconyLife.js'
import { terraceFurniture } from '../../src/components/web-sections/edificio-3d/buildings/vivra-guemes/terrace.js'
import { writeShell } from './write-shell.mjs'

const require = createRequire(import.meta.url)
const { MeshBVH } = createRequire(require.resolve('@react-three/drei'))('three-mesh-bvh')
const list = createBoxList()
buildTower(list)
buildBalconyLife(list)
const objects = buildBoxGeometries(list)
const occluders = [...objects]
  .filter(([k]) => !['glassRailing', 'water', 'downlight'].includes(k))
  .map(([, g]) => g.toNonIndexed())
occluders.push(terraceFurniture())
for (const g of occluders)
  for (const a of Object.keys(g.attributes)) if (a !== 'position') g.deleteAttribute(a)
const tree = new MeshBVH(mergeGeometries(occluders))
const size = 1024,
  pad = 3
const atlas = Buffer.alloc((size + 1) * size, 255)
for (let y = 0; y < size; y++) atlas[y * (size + 1)] = 0
const shell = new Map(),
  faces = []
const point = (g, i) => new T.Vector3().fromBufferAttribute(g.attributes.position, i)
for (const name of ['concrete', 'block', 'plaster', 'deck', 'perforated']) {
  const g = objects.get(name)
  shell.set(name, g)
  const uv = new T.BufferAttribute(new Float32Array(g.attributes.position.count * 2), 2)
  g.setAttribute('uv1', uv)
  for (let i = 0; i < uv.count; i += 4) {
    for (let k = 0; k < 4; k++) uv.setXY(i + k, 0.002, 0.002)
    const origin = point(g, i),
      u = point(g, i + 1).sub(origin),
      v = point(g, i + 3).sub(origin)
    const normal = u.clone().cross(v).normalize()
    const center = origin.clone().addScaledVector(u, 0.5).addScaledVector(v, 0.5)
    // Sólo las caras expuestas necesitan una isla. El resto comparte el blanco.
    if (name === 'deck' && normal.y < 0.99) continue
    if (name === 'block' && Math.abs(normal.z) < 0.99) continue
    if (name === 'plaster' && Math.abs(normal.x) < 0.99) continue
    if (name === 'perforated' && normal.z > -0.99) continue
    if (center.y < 48 && center.z > 1 && name !== 'plaster') continue
    if (name === 'block' && center.z < 1 && normal.z > 0) continue
    const density = name === 'plaster' ? 2 : name === 'deck' ? 28 : center.y > 48 ? 14 : 11
    const w = Math.max(2, Math.ceil(u.length() * density))
    const h = Math.max(2, Math.ceil(v.length() * density))
    faces.push({ terrace: center.y >= 48, uv, i, origin, u, v, normal, w, h })
  }
}
let x = 0,
  y = 8,
  row = 0
for (const f of faces.sort((a, b) => b.h - a.h)) {
  if (x + f.w + 2 * pad > size) {
    x = 0
    y += row
    row = 0
  }
  f.x = x + pad
  f.y = y + pad
  x += f.w + 2 * pad
  row = Math.max(row, f.h + 2 * pad)
}
console.log({
  faces: faces.length,
  height: y + row,
  pixels: faces.reduce((n, f) => n + f.w * f.h, 0)
})
if (y + row > size) throw Error('Atlas completo')

// Blender ya invierte V al importar glTF. El PNG se lee de arriba hacia abajo.
const cycles = process.argv.includes('--cycles')
  ? execFileSync(
      'python3',
      [
        '-c',
        `
from PIL import Image, ImageFilter
import sys
with Image.open('design/vivra-cycles/cycles-ao-full.png') as image:
    if image.size != (1024, 1024):
        raise ValueError('Resolución de Cycles incompatible')
    sys.stdout.buffer.write(image.convert('L').filter(ImageFilter.GaussianBlur(0.65)).tobytes())
`
      ],
      { maxBuffer: size * size * 2 }
    )
  : null
const samples = 40
const directions = Array.from({ length: samples }, (_, i) => {
  const r = Math.sqrt((i + 0.5) / samples),
    a = 2.39996323 * i
  return [r * Math.cos(a), r * Math.sin(a), Math.sqrt(1 - r * r)]
})
const ray = new T.Ray()
for (const f of faces) {
  const { uv, i, origin, u, v, normal, w, h, x, y } = f
  for (const [k, [s, t]] of [
    [0, 0],
    [1, 0],
    [1, 1],
    [0, 1]
  ].entries())
    uv.setXY(i + k, (x + 0.5 + s * (w - 1)) / size, (y + 0.5 + t * (h - 1)) / size)
  const tangent = u.clone().normalize(),
    bitangent = v.clone().normalize()
  const hemisphere = directions.map(([a, b, c]) =>
    normal.clone().multiplyScalar(c).addScaledVector(tangent, a).addScaledVector(bitangent, b)
  )
  const pixels = new Float32Array(w * h)
  for (let j = 0; j < h; j++)
    for (let k = 0; k < w; k++) {
      ray.origin
        .copy(origin)
        .addScaledVector(u, (k + 0.35) / (w - 0.3))
        .addScaledVector(v, (j + 0.35) / (h - 0.3))
        .addScaledVector(normal, 0.004)
      let blocked = 0
      for (const d of hemisphere) {
        ray.direction.copy(d)
        const hit = tree.raycastFirst(ray, T.DoubleSide, 0.001, 2.4)
        if (hit) blocked += Math.exp(-hit.distance * 1.55)
      }
      const local = 1 - blocked / samples
      // Conservar el detalle de contacto y limitar el oscurecimiento bajo voladizos.
      pixels[j * w + k] = cycles
        ? 0.4 * local + (0.6 * cycles[(y + j) * size + x + k]) / 255
        : local
    }
  // Duplicar el borde de cada isla mantiene los mipmaps libres de halos.
  for (let j = -pad; j < h + pad; j++)
    for (let k = -pad; k < w + pad; k++) {
      const p = Math.max(0, Math.min(w - 1, k)),
        q = Math.max(0, Math.min(h - 1, j))
      const a = pixels[q * w + p]
      const avg =
        (2 * a +
          pixels[q * w + Math.max(p - 1, 0)] +
          pixels[q * w + Math.min(p + 1, w - 1)] +
          pixels[Math.max(q - 1, 0) * w + p] +
          pixels[Math.min(q + 1, h - 1) * w + p]) /
        6
      atlas[(y + j) * (size + 1) + 1 + x + k] =
        cycles && f.terrace ? Math.round((Math.round(63 * avg) * 255) / 63) : Math.round(255 * avg)
    }
}
const int = (n) => {
  const b = Buffer.alloc(4)
  b.writeUInt32BE(n)
  return b
}
function chunk(type, body) {
  const data = Buffer.concat([Buffer.from(type), body])
  return Buffer.concat([int(body.length), data, int(crc32(data))])
}
const image = Buffer.concat([
  Buffer.from('89504e470d0a1a0a', 'hex'),
  chunk('IHDR', Buffer.concat([int(size), int(size), Buffer.from([8, 0, 0, 0, 0])])),
  chunk('IDAT', deflateSync(atlas, { level: 9 })),
  chunk('IEND', Buffer.alloc(0))
])
const glb = writeShell(shell, image)
if (cycles) {
  // El mapa de Cycles depende tanto de la geometría como del orden de las islas UV.
  const start = 28 + glb.readUInt32LE(12)
  const length = JSON.parse(glb.subarray(20, start - 8)).bufferViews.at(-1).byteOffset
  const hash = createHash('sha256')
    .update(glb.subarray(start, start + length))
    .digest('hex')
  if (hash !== 'b715a86608e32e1f53c4126f1861446f02e05b58f2fbfe512fabaa2c949fb876')
    throw Error('Cambió la envolvente. Regenerar el mapa en Blender y actualizar la firma.')
}
writeFileSync('public/edificio-3d/vivra-exterior.glb', glb)
console.log({ glb: glb.length, png: image.length })
