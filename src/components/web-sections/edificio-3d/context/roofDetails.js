import * as THREE from 'three'
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js'
import { addBuildingBounds } from '../architecture/buildingBounds.js'

// Azoteas del barrio cercano: parapeto, sala de escaleras, tanque y
// condensadoras. Todo en una sola malla con color por vértice.
const WALL = ['#e9e4da', '#cfc8ba', '#b98468', '#dcd3c2']
const PARAPET_HEIGHT = 0.55

const hash = (n) => {
  const v = Math.sin(n * 127.1) * 43758.5453
  return v - Math.floor(v)
}

function inside(x, z, p) {
  let odd = false
  for (let i = 0, j = p.length - 1; i < p.length; j = i++) {
    const [xi, zi] = p[i]
    const [xj, zj] = p[j]
    if (zi > z !== zj > z && x < ((xj - xi) * (z - zi)) / (zj - zi) + xi) odd = !odd
  }
  return odd
}

/** `buildings`: { p: [[x, z]], h, clutter } (h ya es la altura que se dibuja). */
export function buildRoofDetails(buildings) {
  const box = new THREE.BoxGeometry(1, 1, 1)
  const cylinder = new THREE.CylinderGeometry(0.5, 0.5, 1, 8)
  const color = new THREE.Color()
  const parts = []

  buildings.forEach(({ p, h, clutter }, i) => {
    const xs = p.map((v) => v[0])
    const zs = p.map((v) => v[1])
    const [x0, x1, z0, z1] = [Math.min(...xs), Math.max(...xs), Math.min(...zs), Math.max(...zs)]
    const bounds = { min: [x0, 0, z0], max: [x1, h, z1] }
    const own = []
    const put = (base, hex, x, y, z, sx, sy, sz, turn = 0) => {
      const g = base.clone()
      g.scale(sx, sy, sz)
      g.rotateY(turn)
      g.translate(x, y + sy / 2, z)
      color.set(hex)
      const count = g.getAttribute('position').count
      const data = new Float32Array(count * 3)
      for (let k = 0; k < count; k++) data.set([color.r, color.g, color.b], k * 3)
      g.setAttribute('color', new THREE.BufferAttribute(data, 3))
      g.deleteAttribute('uv')
      own.push(g)
    }

    const wall = WALL[i % WALL.length]
    p.forEach(([ax, az], k) => {
      const [bx, bz] = p[(k + 1) % p.length]
      const length = Math.hypot(bx - ax, bz - az)
      if (length < 0.6) return
      const turn = Math.atan2(-(bz - az), bx - ax)
      put(box, wall, (ax + bx) / 2, h - 0.05, (az + bz) / 2, length, PARAPET_HEIGHT, 0.22, turn)
    })

    if (clutter) {
      // Puntos al azar (repetibles) con margen dentro de la huella
      let seed = i * 13 + 1
      const spot = (margin) => {
        for (let n = 0; n < 8; n++) {
          const x = x0 + (x1 - x0) * hash(seed++)
          const z = z0 + (z1 - z0) * hash(seed++)
          const fits = [-1, 1].every((s) =>
            [-1, 1].every((t) => inside(x + s * margin, z + t * margin, p))
          )
          if (fits) return [x, z]
        }
        return null
      }
      const stair = spot(1.6)
      if (stair) put(box, wall, stair[0], h, stair[1], 2.6, 2.4, 2.8)
      const tank = spot(0.9)
      if (tank) {
        put(box, '#8d877e', tank[0], h, tank[1], 1.3, 0.7, 1.3)
        const tone = hash(i + 3) > 0.5 ? '#4f4b47' : '#d9d5cc'
        put(cylinder, tone, tank[0], h + 0.7, tank[1], 1.5, 1.4, 1.5)
      }
      const units = 1 + Math.floor(hash(i + 7) * 3)
      for (let n = 0; n < units; n++) {
        const at = spot(0.6)
        if (at) put(box, '#c9c9c6', at[0], h, at[1], 0.9, 0.55, 0.6)
      }
    }

    if (!own.length) return
    const merged = mergeGeometries(own)
    own.forEach((g) => g.dispose())
    addBuildingBounds(merged, [bounds], merged.getAttribute('position').count)
    parts.push(merged)
  })

  box.dispose()
  cylinder.dispose()
  if (!parts.length) return null
  const geometry = mergeGeometries(parts)
  parts.forEach((g) => g.dispose())
  return geometry
}
