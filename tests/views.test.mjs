import assert from 'node:assert/strict'
import test from 'node:test'
import {
  ENTRY_VIEW,
  entryHour,
  PRESETS
} from '../src/components/web-sections/edificio-3d/scene/views.js'
import { sunPosition } from '../src/components/web-sections/edificio-3d/scene/timeOfDay.js'
import { terraceFurniture } from '../src/components/web-sections/edificio-3d/buildings/vivra-guemes/terrace.js'
import {
  HALF,
  levelBase
} from '../src/components/web-sections/edificio-3d/buildings/vivra-guemes/config.js'

test('entrada desde el solárium antes del ocaso en las cuatro estaciones', () => {
  assert.equal(ENTRY_VIEW, 'terraza')
  assert.ok(PRESETS[ENTRY_VIEW].position[1] > levelBase(16))
  for (const month of [2, 5, 8, 11]) {
    const date = new Date(2026, month, 21)
    const { elevation } = sunPosition(date, entryHour(date))
    assert.ok(elevation > 0 && elevation < 1)
  }
})
test('mobiliario del solárium y balcones en una sola geometría dentro de la torre', () => {
  const g = terraceFurniture()
  g.computeBoundingBox()
  const { min, max } = g.boundingBox
  assert.ok(min.x >= -HALF && max.x <= HALF)
  assert.ok(min.y >= levelBase(14) - 0.001 && max.y <= levelBase(16) + 2.8)
  assert.ok(g.attributes.position.count < 60000)
  for (const attr of Object.values(g.attributes)) assert.ok(attr.array.every(Number.isFinite))
  g.dispose()
})
