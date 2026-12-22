import assert from 'node:assert/strict'
import test from 'node:test'
import {
  buildBoxGeometries,
  createBoxList
} from '../src/components/web-sections/edificio-3d/architecture/boxes.js'
import { HALF } from '../src/components/web-sections/edificio-3d/buildings/vivra-guemes/config.js'
import { buildNeighbors } from '../src/components/web-sections/edificio-3d/context/neighbors.js'
import { SHELL_SITE, buildShell } from '../src/components/web-sections/edificio-3d/context/shell.js'
import data from '../src/components/web-sections/edificio-3d/context/contextData.json' with { type: 'json' }

const boxes = createBoxList()
buildNeighbors(boxes)
const buildings = [...new Set(boxes.items.map((i) => i.building))]
const front = buildings.filter((b) => b.min[2] < 1)

test('Pueyrredón: un edificio alto pegado a cada lado de VIVRA, sin huecos', () => {
  assert.equal(front.length, 2)
  const [west, east] = front.sort((a, b) => a.min[0] - b.min[0])
  assert.ok(east.min[0] >= HALF && east.min[0] - HALF < 0.1)
  assert.ok(west.max[0] <= -HALF && -HALF - west.max[0] < 0.1)
  for (const b of [west, east]) assert.ok(b.max[1] > 38 && b.max[1] < 52)
  assert.ok(Math.abs(east.max[0] - 45.5) < 1, 'llega hasta la plazoleta')
  assert.ok(west.min[0] < -27, 'llega hasta La Cañada')
})

test('el barrio de OSM no se superpone con los linderos ni con la Shell', () => {
  const zones = [
    { x0: -29, x1: 52, z0: 0.2, z1: 40 },
    { ...SHELL_SITE, z1: -17 }
  ]
  for (const { p } of data.buildings)
    for (const [x, z] of p)
      for (const s of zones)
        assert.ok(!(x > s.x0 && x < s.x1 && z > s.z0 && z < s.z1), `vértice en ${x}, ${z}`)
})

test('la Shell entra en su terreno y no sobrepasa el modo entorno bajo', () => {
  for (const { min, max } of buildShell().items) {
    assert.ok(min[0] >= SHELL_SITE.x0 && max[0] <= SHELL_SITE.x1)
    assert.ok(min[2] >= SHELL_SITE.z0 && max[1] <= 6)
  }
})

test('los prismas oblicuos tienen los triángulos hacia afuera', () => {
  const list = createBoxList()
  const points = [
    [0, 0],
    [5, 0],
    [3, 4],
    [0, 4]
  ]
  list.quad('m', points, 0, 2)
  list.quad('m', [...points].reverse(), 0, 2)
  const g = buildBoxGeometries(list).get('m')
  const pos = g.getAttribute('position').array
  const nor = g.getAttribute('normal').array
  const at = (a, i) => [a[i * 3], a[i * 3 + 1], a[i * 3 + 2]]
  const center = [2, 1, 2]
  for (let t = 0; t < g.index.count; t += 3) {
    const [a, b, c] = [0, 1, 2].map((k) => at(pos, g.index.array[t + k]))
    const u = b.map((v, k) => v - a[k])
    const v = c.map((w, k) => w - a[k])
    const n = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]]
    const normal = at(nor, g.index.array[t])
    const dot = (p, q) => p[0] * q[0] + p[1] * q[1] + p[2] * q[2]
    assert.ok(dot(n, normal) > 0, 'giro del triángulo y normal coinciden')
    assert.ok(
      dot(
        normal,
        a.map((w, k) => w - center[k])
      ) > 0,
      'normal hacia afuera'
    )
  }
})
