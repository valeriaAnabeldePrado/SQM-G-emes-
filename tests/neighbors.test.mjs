import assert from 'node:assert/strict'
import test from 'node:test'
import { createBoxList } from '../src/components/web-sections/edificio-3d/architecture/boxes.js'
import { HALF } from '../src/components/web-sections/edificio-3d/buildings/vivra-guemes/config.js'
import { buildNeighbors } from '../src/components/web-sections/edificio-3d/context/neighbors.js'
import data from '../src/components/web-sections/edificio-3d/context/contextData.json' with { type: 'json' }

test('Pueyrredón: casa baja entre VIVRA y la torre hacia Belgrano, sin invadir el barrio', () => {
  const boxes = createBoxList()
  buildNeighbors(boxes)
  const buildings = [...new Set(boxes.items.map((i) => i.building))]
  const east = buildings
    .filter((b) => b.min[2] < 1 && b.min[0] >= HALF)
    .sort((a, b) => a.min[0] - b.min[0])
  assert.equal(east.length, 2)
  const [house, tower] = east
  assert.ok(house.min[0] - HALF < 0.1 && house.max[1] < 6)
  assert.ok(house.max[0] <= tower.min[0] && tower.min[0] - house.max[0] < 0.1)
  assert.ok(tower.max[1] > 30)
  for (const { p } of data.buildings) {
    for (const [x, z] of p) {
      if (z >= 0 && z < tower.max[2] && x > HALF) assert.ok(x >= tower.max[0])
    }
  }
})
