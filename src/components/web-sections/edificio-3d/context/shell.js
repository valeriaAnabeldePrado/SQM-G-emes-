import { createBoxList } from '../architecture/boxes.js'

// Estación Shell de Pueyrredón y Belgrano, enfrente del lote. El techo sigue la
// huella de OSM 555874593; columnas, surtidores, local y tótem salen de Street
// View (abril de 2026) y son aproximados.
export const SHELL_SITE = { x0: 21, x1: 73, z0: -55, z1: -16.2 }

const FLOOR = -0.13
const UNDER = 4.9 // cielorraso del techo
const TOP = 5.95

// Contorno del techo, recorrido con el exterior a la derecha
const CANOPY = [
  [23.3, -26.3],
  [34.8, -26.3],
  [34.8, -35.4],
  [44.1, -35.4],
  [44.1, -42.4],
  [63.7, -42.4],
  [63.7, -17.5],
  [23.3, -17.5]
]
const DECKS = [
  [23.3, 63.7, -26.3, -17.5],
  [34.8, 63.7, -35.4, -26.3],
  [44.1, 63.7, -42.4, -35.4]
]
const SHOP = { x0: 37, x1: 63, z0: -54.5, z1: -44.5, top: 4 }
const SERVICE = { x0: 22, x1: 33.5, z0: -50, z1: -39, top: 3.6 }

const rect = ({ x0, x1, z0, z1 }) => [
  [x0, z0],
  [x1, z0],
  [x1, z1],
  [x0, z1]
]
/** Plantas que oscurecen el piso (ver groundShade.js). */
export const SHELL_FOOTPRINTS = [CANOPY, rect(SHOP), rect(SERVICE)]

export const SHELL_TOTEM = { x: 67.4, z: -21, width: 1.7, depth: 0.45, height: 5 }
// Emblemas del techo: dos caras en la esquina de Belgrano y una hacia VIVRA
export const SHELL_EMBLEMS = [
  { x: 62.7, z: -17.12, rot: 0 },
  { x: 64.08, z: -18.5, rot: Math.PI / 2 },
  { x: 64.08, z: -41.4, rot: Math.PI / 2 },
  { x: 24.3, z: -17.12, rot: 0 }
]
export const EMBLEM_Y = 5.55

function canopy(b) {
  for (const [x0, x1, z0, z1] of DECKS) {
    b.add('shellCeiling', x0, x1, UNDER, UNDER + 0.1, z0, z1)
    b.add('shellRoof', x0, x1, TOP - 0.35, TOP - 0.25, z0, z1)
    // Juntas de la chapa, que es lo que se lee desde arriba
    for (let x = Math.ceil(x0 / 4.5) * 4.5; x < x1; x += 4.5)
      b.add('shellSeam', x - 0.06, x + 0.06, TOP - 0.25, TOP - 0.2, z0, z1)
    b.add('shellSeam', x0, x1, TOP - 0.25, TOP - 0.2, z1 - 4.5, z1 - 4.38)
  }
  // Cenefa: blanco arriba, amarillo y el filete rojo abajo
  CANOPY.forEach(([ax, az], i) => {
    const [cx, cz] = CANOPY[(i + 1) % CANOPY.length]
    const band = (material, y0, y1, out) =>
      b.add(
        material,
        Math.min(ax, cx) - out,
        Math.max(ax, cx) + out,
        y0,
        y1,
        Math.min(az, cz) - out,
        Math.max(az, cz) + out
      )
    band('shellYellow', UNDER + 0.24, TOP - 0.22, 0.16)
    band('shellRed', UNDER, UNDER + 0.24, 0.22)
    band('shellWhite', TOP - 0.22, TOP, 0.2)
  })
  // Artefactos en el cielorraso
  for (const [x0, x1, z0, z1] of DECKS)
    for (let x = x0 + 3; x < x1; x += 5)
      for (let z = z0 + 2.4; z < z1; z += 4.2)
        b.add('shellLight', x - 0.4, x + 0.4, UNDER - 0.04, UNDER, z - 0.25, z + 0.25)
}

/** Isla con columna, dos surtidores, bandas de seguridad y cartel. */
function island(b, x, z) {
  b.add('shellConcrete', x - 2.4, x + 2.4, FLOOR, 0.05, z - 0.65, z + 0.65)
  for (const s of [-1, 1]) {
    b.add('shellYellow', x + s * 2.4 - 0.12, x + s * 2.4 + 0.12, FLOOR, 0.3, z - 0.65, z + 0.65)
    const px = x + s * 1.45
    b.add('shellWhite', px - 0.42, px + 0.42, 0.05, 1.05, z - 0.28, z + 0.28)
    b.add('shellDark', px - 0.4, px + 0.4, 1.05, 1.6, z - 0.26, z + 0.26)
    b.add('shellYellow', px - 0.44, px + 0.44, 1.6, 2.0, z - 0.3, z + 0.3)
    b.add('shellRed', px - 0.44, px + 0.44, 1.52, 1.6, z - 0.3, z + 0.3)
  }
  b.add('shellWhite', x - 0.3, x + 0.3, 0.05, UNDER, z - 0.3, z + 0.3)
  b.add('shellYellow', x - 0.95, x + 0.95, 2.95, 3.6, z - 0.36, z + 0.36)
}

function buildings(b) {
  // Local: vidriado, con cenefa oscura y la misma franja amarilla y roja
  const s = SHOP
  b.add('shellDark', s.x0, s.x1, FLOOR, s.top, s.z0, s.z1 - 0.3)
  b.add('shellGlass', s.x0 + 0.4, s.x1 - 0.4, 0, 2.9, s.z1 - 0.3, s.z1 - 0.2)
  for (let x = s.x0 + 0.4; x <= s.x1 - 0.3; x += 2.5)
    b.add('shellWhite', x - 0.04, x + 0.04, 0, 2.9, s.z1 - 0.22, s.z1 - 0.14)
  b.add('shellYellow', s.x0, s.x1, 3.1, 3.5, s.z1 - 0.3, s.z1 + 0.5)
  b.add('shellRed', s.x0, s.x1, 2.95, 3.1, s.z1 - 0.3, s.z1 + 0.55)
  b.add('shellRoof', s.x0 + 0.2, s.x1 - 0.2, s.top, s.top + 0.05, s.z0 + 0.2, s.z1 - 0.5)
  for (const x of [43, 46.5, 55]) b.add('shellConcrete', x, x + 1.6, s.top, s.top + 0.9, -51, -49.6)

  // Lubricentro: blanco, con alero gris y dos portones
  const g = SERVICE
  b.add('shellWhite', g.x0, g.x1, FLOOR, g.top - 0.7, g.z0, g.z1)
  b.add('shellDark', g.x0 - 0.3, g.x1 + 0.4, g.top - 0.7, g.top, g.z0, g.z1 + 0.6)
  b.add('shellRoof', g.x0, g.x1, g.top, g.top + 0.04, g.z0 + 0.3, g.z1)
  for (const x of [23, 28.4]) b.add('shellVoid', x, x + 4, 0, 2.6, g.z1, g.z1 + 0.04)
  // Medianera gris entre los dos
  b.add('shellConcrete', g.x1, s.x0, FLOOR, 3.2, -52, -51.7)
}

export function buildShell() {
  const b = createBoxList()
  const { x0, z0, z1 } = SHELL_SITE
  b.add('shellFloor', x0, 70.6, -0.16, FLOOR, z0, z1)
  canopy(b)
  for (const x of [28.5, 38.5, 48.5, 58.5]) island(b, x, -21.8)
  for (const x of [38.5, 48.5, 58.5]) island(b, x, -30.6)
  for (const x of [48.5, 58.5]) b.add('shellWhite', x - 0.3, x + 0.3, FLOOR, UNDER, -39.8, -39.2)
  buildings(b)

  const t = SHELL_TOTEM
  b.add(
    'shellWhite',
    t.x - t.width / 2,
    t.x + t.width / 2,
    0.3,
    t.height,
    t.z - t.depth / 2,
    t.z + t.depth / 2
  )
  b.add('shellConcrete', t.x - 1.1, t.x + 1.1, FLOOR, 0.3, t.z - 0.45, t.z + 0.45)

  // Isletas amarillas sobre la vereda, entre las entradas de autos
  for (const x of [34, 55]) b.add('shellYellow', x - 2.6, x + 2.6, 0, 0.02, -16, -13.6)
  return b
}
