import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { inflateSync } from 'node:zlib'
import {
  createBoxList,
  buildBoxGeometries
} from '../src/components/web-sections/edificio-3d/architecture/boxes.js'
import { shellKeys } from '../src/components/web-sections/edificio-3d/architecture/exterior.js'
import { buildTower } from '../src/components/web-sections/edificio-3d/buildings/vivra-guemes/tower.js'

const file = readFileSync(new URL('../public/edificio-3d/vivra-exterior.glb', import.meta.url))
const end = 20 + file.readUInt32LE(12)
const gltf = JSON.parse(file.subarray(20, end))
function bytes(i) {
  const { byteOffset, byteLength } = gltf.bufferViews[i]
  return file.subarray(end + 8 + byteOffset, end + 8 + byteOffset + byteLength)
}
test('La envolvente GLB replica la torre sin mover sus vértices ni las UV de las texturas', () => {
  assert.equal(file.readUInt32LE(8), file.length)
  const list = createBoxList()
  buildTower(list)
  const source = buildBoxGeometries(list)
  assert.deepEqual(
    gltf.nodes.map((n) => n.name),
    shellKeys
  )
  for (const { name, mesh } of gltf.nodes) {
    const g = source.get(name)
    const { attributes, indices, material } = gltf.meshes[mesh].primitives[0]
    for (const [id, a] of [
      [attributes.POSITION, g.attributes.position],
      [attributes.NORMAL, g.attributes.normal],
      [attributes.TEXCOORD_0, g.attributes.uv],
      [indices, g.index]
    ]) {
      assert.ok(
        bytes(gltf.accessors[id].bufferView).equals(Buffer.from(a.array.buffer)),
        name + ' requiere regenerar el GLB'
      )
    }
    assert.equal(gltf.materials[material].occlusionTexture.texCoord, 1)
    const uv = bytes(gltf.accessors[attributes.TEXCOORD_1].bufferView)
    assert.equal(uv.length, g.attributes.position.count * 8)
    for (let i = 0; i < uv.length; i += 4)
      assert.ok(uv.readFloatLE(i) >= 0 && uv.readFloatLE(i) <= 1)
  }
})
test('El atlas de oclusión contiene sombras y zonas despejadas', () => {
  const png = bytes(gltf.images[0].bufferView)
  assert.equal(png.toString('ascii', 37, 41), 'IDAT')
  const pixels = inflateSync(png.subarray(41, 41 + png.readUInt32BE(33)))
  assert.equal(pixels.length, 1025 * 1024)
  assert.ok(pixels.filter((x) => x > 0 && x < 190).length > 1000)
  assert.ok(pixels.includes(255))
})

test('El atlas conserva la zona blanca de las caras sin isla y el presupuesto de descarga', () => {
  const png = bytes(gltf.images[0].bufferView)
  const pixels = inflateSync(png.subarray(41, 41 + png.readUInt32BE(33)))
  for (let y = 0; y < 8; y++) {
    const row = y * 1025
    assert.equal(pixels[row], 0)
    assert.ok(pixels.subarray(row + 1, row + 1025).every((value) => value === 255))
  }
  assert.ok(file.length < 600_000, 'Revisar el peso del GLB')
})
