import { INNER, TOWER, levelBase } from './config.js'
import { BANDED_FLOORS } from './tower.js'

export function seeded(seed) {
  let s = seed
  return () => {
    s = (s * 16807) % 2147483647
    return (s - 1) / 2147483646
  }
}

/** Macetas en parte de los balcones del frente (las dibuja BalconyPlants). */
export function plantLayout() {
  const rand = seeded(11)
  const plants = []
  for (let n = 1; n <= BANDED_FLOORS; n++) {
    if (rand() > 0.6) continue
    const depth = TOWER.bandDepth
    const count = 1 + Math.floor(rand() * 2.6)
    const start = -INNER + 0.5 + rand() * (INNER * 2 - 2.6)
    for (let k = 0; k < count; k++) {
      const tall = rand() < 0.6
      plants.push({
        x: start + k * (0.55 + rand() * 0.3),
        y: levelBase(n),
        z: -depth + 0.35 + rand() * 0.15,
        pot: tall ? 0.5 : 0.38,
        crown: tall ? 0.45 + rand() * 0.15 : 0.32 + rand() * 0.12,
        lift: tall ? 1.35 : 1.0
      })
    }
  }
  // Las dos plantas altas dejan visible la carpintería y la baranda.
  for (const n of [14, 15]) {
    for (const x of [-4.86, 4.86])
      plants.push({ x, y: levelBase(n), z: -0.4, pot: 0.54, crown: 0.39, lift: 1.21 })
  }
  return plants
}

/** Silla de exterior mirando a la calle (asiento, respaldo contra el vidrio, patas). */
function chair(b, x, y, z, frame) {
  b.add(frame, x - 0.22, x + 0.22, y + 0.42, y + 0.46, z - 0.2, z + 0.2)
  b.add(frame, x - 0.22, x + 0.22, y + 0.46, y + 0.86, z + 0.18, z + 0.22)
  for (const sx of [-0.2, 0.2]) {
    b.add(frame, x + sx - 0.015, x + sx + 0.015, y, y + 0.42, z - 0.19, z - 0.16)
    b.add(frame, x + sx - 0.015, x + sx + 0.015, y, y + 0.42, z + 0.16, z + 0.19)
  }
}

/** Dos sillas y una mesita redonda (de lejos, una caja baja alcanza). */
function bistro(b, x, y, z, rand) {
  const frame = rand() < 0.5 ? 'frameDark' : 'frameLight'
  chair(b, x - 0.5, y, z, frame)
  chair(b, x + 0.5, y, z, frame)
  b.add(frame, x - 0.25, x + 0.25, y + 0.7, y + 0.73, z - 0.25, z + 0.25)
  b.add(frame, x - 0.02, x + 0.02, y, y + 0.7, z - 0.02, z + 0.02)
}

// Muebles de exterior, sin invadir las macetas.
export function buildBalconyLife(b) {
  const rand = seeded(29)
  const plants = plantLayout()
  for (let n = 1; n <= BANDED_FLOORS; n++) {
    if (rand() > 0.5) continue
    const y = levelBase(n)
    const depth = TOWER.bandDepth
    const z = -depth + 0.15 + (depth - 0.15) / 2 + 0.05
    const width = 1.6
    // Busca un tramo libre de macetas en ese piso
    const busy = plants.filter((p) => p.y === y).map((p) => p.x)
    const candidates = [-3.3, -1.1, 1.1, 3.3].filter(
      (c) =>
        Math.abs(c) + width / 2 < INNER && busy.every((px) => Math.abs(px - c) > width / 2 + 0.3)
    )
    if (!candidates.length) continue
    const x = candidates[Math.floor(rand() * candidates.length)]
    bistro(b, x, y, z, rand)
  }
}
