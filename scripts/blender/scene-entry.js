// Punto de entrada que empaqueta export-scene.mjs: junta la geometría de la web.
import * as THREE from 'three'
import {
  buildBoxGeometries,
  createBoxList
} from '../../src/components/web-sections/edificio-3d/architecture/boxes.js'
import {
  buildBalconyLife,
  plantLayout
} from '../../src/components/web-sections/edificio-3d/buildings/vivra-guemes/balconyLife.js'
import {
  buildOffices,
  buildPatio
} from '../../src/components/web-sections/edificio-3d/buildings/vivra-guemes/offices.js'
import { terraceFurniture } from '../../src/components/web-sections/edificio-3d/buildings/vivra-guemes/terrace.js'
import { buildTower } from '../../src/components/web-sections/edificio-3d/buildings/vivra-guemes/tower.js'
import {
  AMENITIES_HEIGHT,
  AMENITIES_LEVEL,
  LOT,
  TANK,
  TOWER,
  levelBase
} from '../../src/components/web-sections/edificio-3d/buildings/vivra-guemes/config.js'
import contextData from '../../src/components/web-sections/edificio-3d/context/contextData.json'
import { buildNeighbors } from '../../src/components/web-sections/edificio-3d/context/neighbors.js'
import { buildRoofDetails } from '../../src/components/web-sections/edificio-3d/context/roofDetails.js'
import {
  buildPlazaBoxes,
  insidePlaza,
  plazaGround
} from '../../src/components/web-sections/edificio-3d/context/plaza.js'
import {
  buildPocito,
  replacesPocitoVolume
} from '../../src/components/web-sections/edificio-3d/context/pocito.js'
import {
  SHELL_EMBLEMS,
  buildShell
} from '../../src/components/web-sections/edificio-3d/context/shell.js'
import {
  SIDEWALK_HEIGHT,
  STREETS,
  crossings,
  segmentsBetween
} from '../../src/components/web-sections/edificio-3d/context/streets.js'
import { treeLayout } from '../../src/components/web-sections/edificio-3d/context/StreetProps.jsx'

const GROUND = -SIDEWALK_HEIGHT

function vivra(b) {
  buildTower(b)
  buildOffices(b)
  buildPatio(b)
  buildBalconyLife(b)
  b.add('patio', -LOT.width / 2, LOT.width / 2, GROUND, 0, 0, LOT.depth)
}

// Las mismas calles que dibuja UrbanContext.jsx
function streets(b) {
  const L = 260
  for (const s of Object.values(STREETS)) {
    for (const [z0, z1] of [
      [s.lineNorth, s.curbNorth],
      [s.curbSouth, s.lineSouth]
    ])
      for (const [x0, x1] of segmentsBetween(-L, L, crossings(z0, z1))) {
        b.add('sidewalk', x0, x1, GROUND, 0, z0, z1)
        const curb = z0 === s.lineNorth ? [z1 - 0.15, z1 + 0.01] : [z0 - 0.01, z0 + 0.15]
        b.add('curb', x0, x1, GROUND, 0.006, ...curb)
      }
    b.add('asphalt', -L, L, GROUND, GROUND + 0.02, s.curbNorth, s.curbSouth)
  }
  const { curbNorth, curbSouth } = STREETS.pueyrredon
  const c = (curbNorth + curbSouth) / 2
  for (let x = -L; x < L; x += 7)
    b.add('marking', x, x + 3, GROUND, GROUND + 0.024, c - 0.06, c + 0.06)
  contextData.roads.forEach((road, r) => {
    for (let i = 0; i < road.p.length - 1; i++) {
      const [ax, az] = road.p[i]
      const [bx, bz] = road.p[i + 1]
      const half = (Math.hypot(bx - ax, bz - az) + road.w * 0.5) / 2
      const cx = (ax + bx) / 2
      const cz = (az + bz) / 2
      b.add(
        'asphalt',
        cx - half,
        cx + half,
        GROUND,
        GROUND + 0.012 + (r % 6) * 0.001,
        cz - road.w / 2,
        cz + road.w / 2,
        Math.atan2(-(bz - az), bx - ax)
      )
    }
  })
}

/** Prismas del barrio con UV en metros: u sobre el perímetro, v en altura. */
function district() {
  const walls = { position: [], normal: [], uv: [], index: [], color: [] }
  const roofs = { position: [], normal: [], uv: [], index: [] }
  for (const building of contextData.buildings) {
    if (insidePlaza(building) || replacesPocitoVolume(building)) continue
    const { p, h } = building
    // Tres azares por edificio: tono, ancho de vano y altura de entrepiso
    const dice = [12.9898, 78.233, 37.719].map((k) => {
      const v = Math.sin(p[0][0] * k + p[0][1] * 4.1414) * 43758.5453
      return v - Math.floor(v)
    })
    const pts = THREE.ShapeUtils.area(p.map(([x, z]) => new THREE.Vector2(x, z))) < 0 ? [...p].reverse() : p
    let u = 0
    pts.forEach(([ax, az], i) => {
      const [bx, bz] = pts[(i + 1) % pts.length]
      const length = Math.hypot(bx - ax, bz - az)
      const base = walls.position.length / 3
      walls.position.push(ax, GROUND, az, ax, h, az, bx, h, bz, bx, GROUND, bz)
      const n = [(bz - az) / (length || 1), 0, -(bx - ax) / (length || 1)]
      for (let k = 0; k < 4; k++) walls.normal.push(...n)
      for (let k = 0; k < 4; k++) walls.color.push(...dice)
      walls.uv.push(u, 0, u, h, u + length, h, u + length, 0)
      walls.index.push(base, base + 1, base + 2, base, base + 2, base + 3)
      u += length
    })
    const base = roofs.position.length / 3
    const flat = pts.map(([x, z]) => new THREE.Vector2(x, -z))
    for (const [x, z] of pts) {
      roofs.position.push(x, h, z)
      roofs.normal.push(0, 1, 0)
      roofs.uv.push(x, z)
    }
    for (const t of THREE.ShapeUtils.triangulateShape(flat, []))
      roofs.index.push(...t.map((i) => base + i))
  }
  return { districtWall: walls, districtRoof: roofs }
}

/**
 * Saca los marcos simplificados de la web: Blender arma cada ventana corrediza
 * hoja por hoja. Deja anotado en el paño cuántas hojas y qué color lleva.
 */
function detachWindows(b) {
  const e = 0.002
  for (const p of b.panes) {
    if (p.kind === 2 || (p.kind === 3 && p.bottom < 40)) continue
    let leaves = 1
    b.items = b.items.filter(({ material, min, max }) => {
      const own =
        (material === 'frameMetal' || material === 'frameDark') &&
        min[0] > p.from - e && max[0] < p.to + e &&
        min[1] > p.bottom - e && max[1] < p.top + e &&
        Math.abs((min[2] + max[2]) / 2 - p.plane) < 0.01
      if (!own) return true
      p.frame = material
      if (max[0] - min[0] < 0.1 && min[0] > p.from + e && max[0] < p.to - e) leaves++
      return false
    })
    p.leaves = leaves
  }
}

/** Abre la losa de la azotea: Blender pone el vaso de la pileta con fondo y escalones. */
function openPool(b) {
  const { x0, x1, z0, z1 } = TOWER.amenities.pool
  const y = levelBase(AMENITIES_LEVEL)
  const slab = b.items.find(
    (i) => i.material === 'concrete' && Math.abs(i.max[1] - y) < 1e-6 && i.max[2] - i.min[2] > 10
  )
  if (!slab) throw new Error('No encuentro la losa de la pileta')
  b.items = b.items.filter((i) => i !== slab && i.material !== 'water')
  const [ax, ay, az] = slab.min
  const [bx, by, bz] = slab.max
  b.add('concrete', ax, bx, ay, by, az, z0)
  b.add('concrete', ax, bx, ay, by, z1, bz)
  b.add('concrete', ax, x0, ay, by, z0, z1)
  b.add('concrete', x1, bx, ay, by, z0, z1)
}

const plain = (g) => ({
  position: Array.from(g.attributes.position.array),
  normal: Array.from(g.attributes.normal.array),
  uv: Array.from(g.attributes.uv?.array ?? []),
  index: Array.from(g.index?.array ?? Array.from({ length: g.attributes.position.count }, (_, i) => i)),
  ...(g.attributes.color && { color: Array.from(g.attributes.color.array) })
})

// El vecino de Belgrano queda apenas más bajo que la terraza de VIVRA
const linderos = (b) => buildNeighbors(b, { belgranoFloor: 3.15 })

export function collect() {
  const groups = {}
  const panes = {}
  for (const [name, build] of Object.entries({ vivra, linderos, calles: streets })) {
    const b = createBoxList()
    build(b)
    if (name === 'vivra') {
      detachWindows(b)
      openPool(b)
    }
    groups[name] = Object.fromEntries([...buildBoxGeometries(b)].map(([k, g]) => [k, plain(g)]))
    panes[name] = b.panes.map((pane) => ({ ...pane, building: undefined }))
  }
  const boxes = { shell: buildShell(), plaza: buildPlazaBoxes(), pocito: buildPocito() }
  // Las grúas no se dibujan en Blender: fuera también sus contrapesos y cables
  const overTowers = ({ min }) => min[1] > 105.1 || (min[2] > 150 && min[1] > 86)
  boxes.pocito.items = boxes.pocito.items.filter((i) => !overTowers(i))
  for (const [name, b] of Object.entries(boxes))
    groups[name] = Object.fromEntries([...buildBoxGeometries(b)].map(([k, g]) => [k, plain(g)]))
  groups.barrio = district()
  const near = contextData.buildings.filter(
    (b) => !insidePlaza(b) && !replacesPocitoVolume(b) && Math.hypot(b.p[0][0], b.p[0][1]) < 420
  )
  groups.barrio.roofDetails = plain(buildRoofDetails(near.map(({ p, h }) => ({ p, h, clutter: true }))))
  groups.vivra.outdoor = plain(terraceFurniture())
  const ground = plazaGround()
  return {
    groups,
    panes,
    plants: plantLayout(),
    pool: { ...TOWER.amenities.pool, y: levelBase(AMENITIES_LEVEL) },
    trees: treeLayout(),
    emblems: SHELL_EMBLEMS,
    plaza: { paving: ground.paving, sidewalk: ground.sidewalk, band: ground.band, bed: ground.bed.soil },
    tank: {
      ...TANK,
      z: (TOWER.core.z0 + TOWER.core.z1) / 2,
      base: levelBase(AMENITIES_LEVEL) + AMENITIES_HEIGHT + 0.3
    }
  }
}
