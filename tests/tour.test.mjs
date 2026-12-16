import assert from 'node:assert/strict'
import test from 'node:test'
import { TOUR, tourPose } from '../src/components/web-sections/edificio-3d/scene/tour.js'
import { ENTRY_VIEW, PRESETS } from '../src/components/web-sections/edificio-3d/scene/views.js'

const from = PRESETS[ENTRY_VIEW]
const to = PRESETS[TOUR.end]
test('el vuelo respeta ambos encuadres sin saltos', () => {
  assert.deepEqual(tourPose(0, from, to), from)
  assert.deepEqual(tourPose(1, from, to), to)
})
test('el vuelo se aleja sin atravesar la fachada ni cortar la terraza', () => {
  let previous = from.position
  for (let n = 1; n <= 100; n++) {
    const { position, target } = tourPose(n / 100, from, to)
    assert.ok(position[2] < previous[2])
    assert.ok(position[1] > target[1])
    assert.ok(Math.hypot(...position.map((x, i) => x - previous[i])) < 1.5)
    previous = position
  }
})
