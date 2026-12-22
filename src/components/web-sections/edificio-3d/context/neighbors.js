import { addGlassRailing, addWindow } from '../architecture/generators.js'
import { NEIGHBOR_PANE, PANE_KIND } from '../architecture/interiorGlass.js'
import { HALF, LOT } from '../buildings/vivra-guemes/config.js'
import contextData from './contextData.json' with { type: 'json' }

// Edificios linderos, reconstruidos desde Street View (abril de 2026), la vista
// aérea y las huellas de OSM. Los dos de Pueyrredón son medianeros de VIVRA: no
// queda ningún hueco entre medio. Alturas y modulación aproximadas.
// Las zonas que ocupan están en CLEAR_RECTS (scripts/edificio-3d/bake-osm-context.py).

const SIDEWALK = 2.5

/**
 * Línea municipal de la manzana hacia La Cañada, sobre Peredo: el cordón de la
 * mano este de Marcelo T. de Alvear (traza OSM) más la vereda.
 */
function blockWestEdge(z0, z1) {
  let curb = -Infinity
  for (const road of contextData.roads) {
    if (!road.n?.endsWith('Alvear')) continue
    for (const [x, z] of road.p) {
      // La mano este es la que corre pegada a la manzana (x > -50)
      if (z >= z0 - 5 && z <= z1 + 5 && x > -50) curb = Math.max(curb, x + road.w / 2)
    }
  }
  return Number.isFinite(curb) ? curb + SIDEWALK : -29.5
}

const hash = (n) => {
  const v = Math.sin(n * 127.1) * 43758.5453
  return v - Math.floor(v)
}

/** Azotea típica: parapeto, membrana, sala de máquinas con tanque y condensadoras. */
function roof(b, { x0, x1, z0, z1, top, wall, machine }) {
  const t = 0.2
  b.add('roofMembrane', x0 + t, x1 - t, top, top + 0.04, z0 + t, z1 - t)
  b.add(wall, x0, x1, top, top + 1, z0, z0 + t)
  b.add(wall, x0, x1, top, top + 1, z1 - t, z1)
  b.add(wall, x0, x0 + t, top, top + 1, z0, z1)
  b.add(wall, x1 - t, x1, top, top + 1, z0, z1)
  if (!machine) return
  const [mx0, mx1, mz0, mz1] = machine
  b.add(wall, mx0, mx1, top, top + 2.8, mz0, mz1)
  b.add(wall, mx0 + 0.3, mx1 - 0.3, top + 2.8, top + 4.6, mz0 + 0.3, mz1 - 0.3)
  for (let i = 0; i < 4; i++) {
    const x = x0 + 1.5 + i * 1.3
    b.add('acUnit', x, x + 0.9, top, top + 0.7, z1 - 2.2, z1 - 1.6)
  }
}

/**
 * Ventana con persiana de enrollar bajada a medias (muy común en el barrio).
 * `face`/`inward` como en addWindow; la persiana va dentro del vano.
 */
function shutteredWindow(
  b,
  o,
  { face, inward, frame = 'frameLight', shutter = 'shutter', room, seed }
) {
  addWindow(b, { ...o, face, inward, frameMaterial: frame, mullions: 1, room: { ...room, seed } })
  const drop = (o.top - o.bottom) * (0.2 + hash(seed * 91) * 0.65)
  b.add(
    shutter,
    o.from + 0.04,
    o.to - 0.04,
    o.top - drop,
    o.top - 0.04,
    face + inward * 0.02,
    face + inward * 0.05
  )
  b.add('lintel', o.from - 0.05, o.to + 0.05, o.top, o.top + 0.18, face - inward * 0.1, face)
}

// Obra sobre Peredo: del fondo del edificio beige a la línea municipal, con el
// borde este siguiendo la diagonal de la plazoleta (ver PLAZA_OUTLINE en plaza.js).
const OBRA_LEVELS = 9
const OBRA_TOP = OBRA_LEVELS * 3
const OBRA_FOOTPRINT = [
  [HALF + 0.04, 16.6],
  [37.4, 16.6],
  [39, 22.5],
  [28, LOT.depth - 0.4],
  [HALF + 0.04, LOT.depth - 0.4]
]

/**
 * Caja apoyada en un muro oblicuo que va de `a` a `c` ([x, z]): `s` es la
 * distancia sobre el muro y `out` la separación hacia afuera (a la derecha de a → c).
 */
function onWall(b, material, a, c, [s0, s1], [y0, y1], [out0, out1]) {
  const length = Math.hypot(c[0] - a[0], c[1] - a[1])
  const ux = (c[0] - a[0]) / length
  const uz = (c[1] - a[1]) / length
  const s = (s0 + s1) / 2
  const out = (out0 + out1) / 2
  const x = a[0] + ux * s + uz * out
  const z = a[1] + uz * s - ux * out
  const half = (s1 - s0) / 2
  const thick = (out1 - out0) / 2
  b.add(material, x - half, x + half, y0, y1, z - thick, z + thick, Math.atan2(-uz, ux))
}

/** Parapeto a lo largo de un contorno cerrado (recorrido con el exterior a la derecha). */
function parapet(b, material, outline, top, height = 1) {
  outline.forEach((a, i) => {
    const c = outline[(i + 1) % outline.length]
    const length = Math.hypot(c[0] - a[0], c[1] - a[1])
    onWall(b, material, a, c, [0, length], [top, top + height], [-0.2, 0])
  })
}

// Hacia Belgrano (Espacity / Mapfre): frente de 40 m (el largo de la huella OSM
// 1222647846, apoyada contra el lote) y extremo en punta, con la medianera
// oblicua sobre la plazoleta. plaza.js usa estos dos puntos como borde.
export const BELGRANO_TIP = [45.5, 0]
export const BELGRANO_SOUTH = [37.8, 16.3]
const belgranoEdge = (z) =>
  BELGRANO_TIP[0] + ((BELGRANO_SOUTH[0] - BELGRANO_TIP[0]) * z) / BELGRANO_SOUTH[1]
const BELGRANO_FOOTPRINT = [[HALF + 0.02, 0], BELGRANO_TIP, BELGRANO_SOUTH, [HALF + 0.02, 16.3]]

function belgranoNeighbor(b, floor = 2.85) {
  const x0 = HALF + 0.02
  const bar = 10.5 // cuerpo alto sobre la avenida
  const z1 = BELGRANO_SOUTH[1]
  const wingX = 9 // el ala de atrás se separa del lote con un patio de luz
  const recess = [22.6, 24.8] // tajo vertical sobre la entrada
  const ground = 4.2
  const floors = 13
  const top = ground + floors * floor
  const wingTop = top - floor
  const wall = 'tanPlaster'

  // Cuerpos. La planta baja vidriada queda retirada del plano de fachada
  const shopZ = 0.5
  b.quad(
    wall,
    [
      [x0, shopZ],
      [belgranoEdge(shopZ), shopZ],
      [belgranoEdge(bar), bar],
      [x0, bar]
    ],
    0,
    ground - 0.5
  )
  b.add(wall, x0, recess[0], ground - 0.5, top, 0, bar)
  b.add(wall, recess[0], recess[1], ground - 0.5, top, 1.3, bar)
  b.quad(
    wall,
    [[recess[1], 0], BELGRANO_TIP, [belgranoEdge(bar), bar], [recess[1], bar]],
    ground - 0.5,
    top
  )
  b.quad(wall, [[wingX, bar], [belgranoEdge(bar), bar], BELGRANO_SOUTH, [wingX, z1]], 0, wingTop)

  // Locales de planta baja, con la franja roja de la aseguradora
  const shop = (from, to, seed) =>
    addWindow(b, {
      from,
      to,
      bottom: 0.1,
      top: ground - 0.95,
      face: shopZ - 0.14,
      inward: 1,
      frameMaterial: 'frameLight',
      mullions: Math.max(1, Math.round((to - from) / 2.2) - 1),
      room: {
        roomFloor: 0,
        roomCeiling: ground - 0.6,
        depth: 6,
        kind: PANE_KIND.shop + NEIGHBOR_PANE,
        seed
      }
    })
  shop(x0 + 0.3, 12.4, 0.18)
  shop(12.8, 21.8, 0.42)
  shop(26, 34.4, 0.66)
  shop(34.8, 44.4, 0.83)
  b.add('redSteel', 12.6, 22, ground - 0.95, ground - 0.1, -0.08, 0.02)
  b.add('frameLight', x0, 12.5, ground - 0.95, ground - 0.5, 0.2, 0.5)
  // Entrada: marco claro y marquesina de hierro
  b.add('cream', recess[0] - 0.5, recess[0], 0, ground + 1.6, -0.05, 1.3)
  b.add('cream', recess[1], recess[1] + 0.5, 0, ground + 1.6, -0.05, 1.3)
  b.add('frameDark', recess[0] - 0.3, recess[1] + 0.3, ground, ground + 0.12, -1.5, 0)

  // Frente: ventanas iguales en hilera, con persianas y aires a la vista
  const columns = []
  for (let x = x0 + 1.7; x < recess[0] - 1; x += 3.05) columns.push(x)
  for (let x = recess[1] + 1.7; x < BELGRANO_TIP[0] - 1.6; x += 3.05) columns.push(x)
  const window = (n, k, c, half, face, inward) => {
    const y = ground + n * floor
    const seed = hash(n * 7.3 + k * 3.1 + (inward > 0 ? 0 : 50)) * 0.98
    shutteredWindow(
      b,
      { from: c - half, to: c + half, bottom: y + 0.85, top: y + 2.2 },
      {
        face,
        inward,
        frame: 'frameDark',
        shutter: seed > 0.5 ? 'shutterWhite' : 'shutter',
        seed,
        room: {
          roomFloor: y,
          roomCeiling: y + floor - 0.25,
          depth: 3.2,
          kind: PANE_KIND.home + NEIGHBOR_PANE
        }
      }
    )
    if (hash(n * 5.9 + k * 13.7) > 0.55) {
      const ax = c + half + 0.12
      b.add('acUnit', ax, ax + 0.75, y + 0.5, y + 1.05, face - inward * 0.32, face)
    }
  }
  for (let n = 0; n < floors; n++) {
    columns.forEach((c, k) => window(n, k, c, k % 4 === 2 ? 0.55 : 0.85, -0.14, 1))
    // Contrafrente: por debajo lo tapa la obra de Peredo
    if (ground + n * floor > OBRA_TOP && n < floors - 1)
      for (let k = 0; k < 7; k++) window(n, k, 12 + k * 3.7, 0.6, z1 + 0.14, -1)
    // Extremo sobre la plazoleta: una sola columna de ventanas chicas
    const y = ground + n * floor
    const tip = (material, s, h, out) =>
      onWall(b, material, BELGRANO_TIP, BELGRANO_SOUTH, s, [y + h[0], y + h[1]], out)
    if (n < floors - 1) {
      tip('frameLight', [12.4, 13.9], [0.85, 2.2], [0, 0.05])
      tip('glass', [12.48, 13.82], [0.93, 2.12], [0.04, 0.07])
      if (n % 3 === 1) tip('shutterWhite', [12.48, 13.82], [1.4, 2.12], [0.06, 0.09])
    }
  }

  // Azoteas: la de atrás es una terraza de baldosa colorada un piso más abajo
  const outline = [[x0, 0], BELGRANO_TIP, [belgranoEdge(bar), bar], [x0, bar]]
  b.quad('roofMembrane', outline, top, top + 0.05)
  parapet(b, wall, outline, top)
  const wing = [[wingX, bar], [belgranoEdge(bar), bar], BELGRANO_SOUTH, [wingX, z1]]
  b.quad('terracotta', wing, wingTop, wingTop + 0.05)
  parapet(b, wall, wing, wingTop)
  for (const x of [17, 25.5, 34]) b.add(wall, x, x + 0.2, wingTop, wingTop + 1.6, bar, z1)
  // Sala de máquinas y tanque, pintados de rojo, del lado de VIVRA
  b.add('redPlaster', 7.5, 14.5, top, top + 3, 3, 8.8)
  b.add('redPlaster', 8.5, 12.5, top + 3, top + 4.8, 3.6, 8.2)
  b.add(wall, 29, 33.5, top, top + 2.6, 4, 8.4)
  for (let i = 0; i < 5; i++) b.add('acUnit', 17 + i * 1.5, 17.9 + i * 1.5, top, top + 0.7, 8, 8.6)
}

/**
 * Hacia La Cañada: edificio de ladrillo y balcones de vidrio gris que llega hasta
 * la esquina con Marcelo T. de Alvear. Atrás la planta se corta: cuatro tiras de
 * ladrillo separadas por tajos, un pozo de luz y, contra el lote, un ala blanca
 * que baja en escalones.
 */
function canadaNeighbor(b) {
  const x0 = blockWestEdge(0, 22)
  const x1 = -HALF - 0.02
  const bar = 8.6
  const rear = 22.5
  const ground = 4.5
  const floor = 3.0
  const floors = 13
  const top = ground + floors * floor
  const back = 1.3 // fondo de los balcones
  // De VIVRA hacia la esquina
  const bayA = [x1 - 4.6, x1 - 0.1]
  const stripA = [bayA[0] - 2.3, bayA[0] - 1.2] // paño vidriado vertical
  const bayB = [stripA[0] - 7.6, stripA[0]]
  const stripB = [bayB[0] - 0.9, bayB[0]]
  const bayC = [x0, x0 + 2.8]

  b.add('brick', x0, x1, ground, top, back, bar)
  b.add('cream', x0, x1, 0, ground, back + 0.4, bar)
  b.add('brick', stripA[1], bayA[0], ground, top, 0, back)
  b.add('brick', bayC[1], stripB[0], ground, top, 0, back)
  b.add('greyConcrete', x0 - 0.9, x1, ground - 0.35, ground, -1.3, back + 0.4)
  for (const [a, c] of [stripA, stripB]) {
    b.add('balconyPanel', a, c, ground, top, 0.05, back)
    for (let n = 1; n < floors; n++)
      b.add('frameDark', a, c, ground + n * floor - 0.06, ground + n * floor, 0, 0.06)
  }

  addWindow(b, {
    from: x0 + 0.6,
    to: x1 - 0.6,
    bottom: 0,
    top: 3.6,
    face: back + 0.24,
    inward: 1,
    frameMaterial: 'frameDark',
    mullions: 8,
    room: {
      roomFloor: 0,
      roomCeiling: 3.6,
      depth: 6,
      kind: PANE_KIND.shop + NEIGHBOR_PANE,
      seed: 0.33
    }
  })

  const roomOf = (y) => ({
    roomFloor: y,
    roomCeiling: y + floor - 0.25,
    depth: 3.5,
    kind: PANE_KIND.home + NEIGHBOR_PANE
  })
  // Fondo, según la vista aérea: cuatro tiras de ladrillo a distinta altura
  // separadas por tajos, un ala blanca escalonada contra VIVRA y, en el pozo de
  // luz que queda entre medio, la escalera y un cuerpo bajo. `down` son los pisos
  // que cada volumen queda por debajo de la azotea.
  const level = (down) => top - down * floor
  const scale = (x1 - 12.1 - x0) / 12.4 // las tiras llegan hasta el pozo de luz
  const at = (d) => x0 + d * scale
  const volumes = [
    { x: [at(0), at(1.8)], z: [bar, 15], down: 0 },
    { x: [at(0), at(1.8)], z: [15, rear], down: 1 },
    { x: [at(2.6), at(4.7)], z: [bar, rear], down: 0 },
    { x: [at(5.7), at(8.3)], z: [bar, 16.5], down: 0 },
    { x: [at(5.7), at(8.3)], z: [16.5, rear], down: 1 },
    { x: [at(9.5), at(12.4)], z: [bar, rear], down: 0 },
    { x: [-13.4, x1], z: [bar, 11.5], down: 1, wall: 'whitePlaster' },
    { x: [-13.4, -9.4], z: [11.5, 15.5], down: 3, wall: 'whitePlaster' },
    { x: [-9.4, x1], z: [13.6, 15.5], down: 3, wall: 'whitePlaster' },
    { x: [-17.4, -14.6], z: [11, 14.4], down: 2, wall: 'greyConcrete' }
  ].map((v) => ({ wall: 'brick', ...v, top: level(v.down) }))

  for (let n = 0; n < floors; n++) {
    const y = ground + n * floor
    // Balcones corridos: losa, frente de vidrio gris y puerta-ventana al fondo
    for (const [k, [a, c], front] of [
      [0, bayA, -0.7],
      [1, bayB, -1.25]
    ]) {
      b.add('greyConcrete', a, c, y - 0.2, y, front, back)
      b.add('balconyPanel', a, c, y - 0.24, y + 0.95, front - 0.05, front)
      b.add('frameDark', a, c, y + 0.95, y + 1.0, front - 0.07, front + 0.02)
      b.add('balconyPanel', a, a + 0.05, y, y + 0.95, front, 0)
      b.add('balconyPanel', c - 0.05, c, y, y + 0.95, front, 0)
      addWindow(b, {
        from: a + 0.5,
        to: c - 0.5,
        bottom: y,
        top: y + 2.35,
        face: back - 0.14,
        inward: 1,
        frameMaterial: 'frameDark',
        mullions: k ? 4 : 2,
        room: { ...roomOf(y), seed: hash(n * 5.7 + k * 11) * 0.98 }
      })
    }
    // Divisor de ladrillo entre los dos departamentos del balcón grande
    const middle = (bayB[0] + bayB[1]) / 2
    b.add('brick', middle - 0.1, middle + 0.1, y, y + floor - 0.2, -1, back)
    // Balcón de la esquina: dobla hacia La Cañada
    b.add('greyConcrete', x0 - 0.9, bayC[1], y - 0.2, y, -0.9, back)
    b.add('greyConcrete', x0 - 0.9, x0, y - 0.2, y, back, 5.6)
    b.add('balconyPanel', x0 - 0.95, bayC[1], y - 0.24, y + 0.95, -0.95, -0.9)
    b.add('balconyPanel', x0 - 0.95, x0 - 0.9, y - 0.24, y + 0.95, -0.9, 5.6)
    b.add('balconyPanel', x0 - 0.9, x0, y, y + 0.95, 5.55, 5.6)
    addWindow(b, {
      from: x0 + 0.3,
      to: bayC[1] - 0.2,
      bottom: y,
      top: y + 2.35,
      face: back - 0.14,
      inward: 1,
      frameMaterial: 'frameDark',
      mullions: 1,
      room: { ...roomOf(y), seed: hash(n * 2.9 + 31) * 0.98 }
    })
    // Pilar de ladrillo con ventana y persiana blanca
    const pier = (bayC[1] + stripB[0]) / 2
    shutteredWindow(
      b,
      { from: pier - 0.8, to: pier + 0.8, bottom: y + 0.9, top: y + 2.25 },
      {
        face: -0.14,
        inward: 1,
        shutter: 'shutterWhite',
        seed: hash(n + 0.7) * 0.98,
        room: roomOf(y)
      }
    )

    // Lateral sobre La Cañada
    for (const [from, to, sill] of [
      [1.9, 5, 0],
      [10.6, 12, 0.9],
      [14.4, 16, 0.9],
      [18.4, 20, 0.9]
    ]) {
      addWindow(b, {
        axis: 'z',
        from,
        to,
        bottom: y + sill,
        top: y + 2.3,
        face: x0 - 0.14,
        inward: 1,
        frameMaterial: 'frameLight',
        glassMaterial: 'glass',
        mullions: 1
      })
    }

    // Contrafrente: ventanas en los fondos que dan a la luz, hasta su altura
    for (const [k, v] of volumes.entries()) {
      if (v.z[1] < 15.4 || y + floor > v.top + 0.01) continue
      const covered = volumes.some((o) => o.z[0] === v.z[1] && o.x[0] === v.x[0] && o.top > y)
      if (covered) continue
      const m = (v.x[0] + v.x[1]) / 2
      const half = v.wall === 'brick' ? 0.65 : 0.55
      shutteredWindow(
        b,
        { from: m - half, to: m + half, bottom: y + 0.9, top: y + 2.2 },
        {
          face: v.z[1] + 0.14,
          inward: -1,
          shutter: 'shutterWhite',
          seed: hash(n * 3.3 + k * 17 + 5) * 0.98,
          room: roomOf(y)
        }
      )
    }
  }

  const ccw = (a, c, z0, z) => [
    [a, z0],
    [c, z0],
    [c, z],
    [a, z]
  ]
  for (const { x, z, top: h, wall } of volumes) {
    b.add(wall, ...x, 0, h, ...z)
    b.add('roofMembrane', ...x, h, h + 0.04, ...z)
    parapet(b, wall, ccw(...x, ...z), h, 0.8)
  }
  // Tajos entre tiras: patios techados abajo, así no se ve el suelo entre medio
  b.add('brick', x0 + 0.1, at(12.4) - 0.1, 0, ground + floor, bar, rear - 1)
  // Pozo de luz: cuerpo bajo con claraboya
  b.add('greyConcrete', at(12.4), -9.6, 0, ground, bar, 18.5)
  b.add('roofMembrane', at(12.4) + 0.2, -9.8, ground, ground + 0.04, bar, 18.3)
  b.add('balconyPanel', -16.6, -14.2, ground, ground + 0.5, 15.4, 17.4)

  b.add('roofMembrane', x0, x1, top, top + 0.04, back, bar)
  b.add('greyConcrete', x0 - 0.9, x1, top - 0.2, top, -1.25, back)
  parapet(b, 'brick', ccw(x0, x1, 0, bar), top)
  // Remate escalonado
  b.add('brick', x0 + 9, x0 + 16, top, top + 3, 2.6, 7.4)
  b.add('brick', x0 + 10.2, x0 + 14.8, top + 3, top + 5, 3.2, 6.8)
}

/**
 * Peredo, linderos de las oficinas (foto desde Peredo): casa crema angosta de
 * PB + 3 junto al lote, edificio de ladrillo con balcones de vidrio y metal
 * negro, y en la esquina con La Cañada un edificio gris de balcones corridos.
 * Del otro lado, una obra que llega hasta la plazoleta.
 */
function peredoNeighbors(b) {
  const front = LOT.depth
  const ground = 3.2
  const floor = 2.9
  const roomOf = (y0, seed) => ({
    roomFloor: y0,
    roomCeiling: y0 + floor - 0.2,
    depth: 3.5,
    kind: PANE_KIND.home + NEIGHBOR_PANE,
    seed
  })

  // Casa crema: ventanas apiladas al centro, persianas blancas
  b.building(() => {
    const x0 = -12.5
    const x1 = -HALF - 0.02
    const top = ground + 3 * floor
    b.add('cream', x0, x1, 0, top, front - 9.5, front - 0.2)
    // Atrás baja en escalones y deja un patio al costado
    b.add('cream', x0 + 2, x1, 0, top - floor * 2, front - 15, front - 9.5)
    parapet(
      b,
      'cream',
      [
        [x0 + 2, front - 15],
        [x1, front - 15],
        [x1, front - 9.5],
        [x0 + 2, front - 9.5]
      ],
      top - floor * 2,
      0.6
    )
    b.add('frameDark', x0 + 1.2, x0 + 2.3, 0, 2.2, front - 0.22, front - 0.18)
    for (let n = 0; n < 3; n++) {
      const y0 = ground + n * floor
      const c = (x0 + x1) / 2 + 0.6
      shutteredWindow(
        b,
        { from: c - 0.65, to: c + 0.65, bottom: y0 + 0.6, top: y0 + 2.3 },
        {
          face: front - 0.14,
          inward: -1,
          shutter: 'shutterWhite',
          seed: 0.21 + n * 0.17,
          room: roomOf(y0)
        }
      )
    }
    roof(b, { x0, x1, z0: front - 9.5, z1: front - 0.2, top, wall: 'cream' })
  })

  // Ladrillo visto con balcones de vidrio y estructura metálica negra
  b.building(() => {
    const x0 = -21
    const x1 = -12.52
    const top = ground + 3 * floor
    b.add('brick', x0, x1, 0, top, front - 8.5, front - 0.2)
    // Galpón de una planta en el fondo
    b.add('greyConcrete', x0 + 0.6, x1, 0, ground + 0.6, front - 14, front - 8.5)
    b.add(
      'roofMembrane',
      x0 + 0.8,
      x1 - 0.2,
      ground + 0.6,
      ground + 0.64,
      front - 13.8,
      front - 8.5
    )
    for (let n = 0; n < 3; n++) {
      const y0 = ground + n * floor
      for (const [k, c] of [x1 - 2.4, x1 - 0.9].entries()) {
        shutteredWindow(
          b,
          { from: c - 0.6, to: c + 0.6, bottom: y0 + 0.7, top: y0 + 2.3 },
          {
            face: front - 0.14,
            inward: -1,
            shutter: 'shutterWhite',
            seed: 0.4 + n * 0.13 + k * 0.29,
            room: roomOf(y0)
          }
        )
      }
      // Balcón en voladizo con baranda de vidrio en marco negro
      const bx0 = x0 + 0.8
      const bx1 = x0 + 4.6
      b.add('railing', bx0, bx1, y0 - 0.15, y0, front - 0.2, front + 1.0)
      addGlassRailing(b, {
        from: bx0,
        to: bx1,
        bottom: y0,
        plane: front + 0.96,
        height: 1.0,
        glassMaterial: 'glassRailing',
        capMaterial: 'railing'
      })
      addWindow(b, {
        from: bx0 + 0.3,
        to: bx1 - 0.3,
        bottom: y0,
        top: y0 + 2.3,
        face: front - 0.14,
        inward: -1,
        frameMaterial: 'frameDark',
        mullions: 1,
        room: roomOf(y0, 0.6 + n * 0.11)
      })
    }
    roof(b, { x0, x1, z0: front - 8.5, z1: front - 0.2, top, wall: 'brick' })
  })

  // Esquina con La Cañada: edificio gris de balcones corridos y persianas,
  // hasta la línea municipal sobre Marcelo T. de Alvear
  b.building(() => {
    const x0 = blockWestEdge(front - 16, front)
    const x1 = -21.02
    const floors = 7
    const top = ground + floors * floor
    b.add('greyConcrete', x0, x1, 0, top, front - 16, front - 1.4)
    for (let n = 0; n < floors; n++) {
      const y0 = ground + n * floor
      b.add('greyConcrete', x0, x1, y0 - 0.2, y0, front - 1.4, front)
      addGlassRailing(b, {
        from: x0 + 0.2,
        to: x1 - 0.2,
        bottom: y0,
        plane: front - 0.06,
        height: 1.0,
        glassMaterial: 'glassRailing',
        capMaterial: 'frameDark'
      })
      const bays = Math.max(1, Math.floor((x1 - x0) / 4))
      for (let k = 0; k < bays; k++) {
        const c = x0 + ((x1 - x0) * (k + 0.5)) / bays
        shutteredWindow(
          b,
          { from: c - 0.9, to: c + 0.9, bottom: y0, top: y0 + 2.3 },
          { face: front - 1.4, inward: -1, seed: hash(n * 9 + k) * 0.98, room: roomOf(y0) }
        )
      }
    }
    roof(b, { x0, x1, z0: front - 16, z1: front, top, wall: 'greyConcrete' })
  })

  // Obra en construcción: ocupa todo hasta la plazoleta, con el frente oblicuo.
  // Losas y columnas de hormigón, cerco negro y media sombra en el último nivel.
  b.building(() => {
    const levels = OBRA_LEVELS
    const outline = OBRA_FOOTPRINT
    const [a, c, d, e, f] = outline
    const g = [a[0], d[1]]
    for (let n = 1; n <= levels; n++) {
      const y = n * 3
      b.quad('rawConcrete', [a, c, d, g], y - 0.25, y)
      b.quad('rawConcrete', [g, d, e, f], y - 0.25, y)
    }
    // Columnas: retícula de unos 5 m recortada por el borde oblicuo
    const edge = (z) =>
      z < d[1]
        ? c[0] + ((d[0] - c[0]) * (z - c[1])) / (d[1] - c[1])
        : d[0] + ((e[0] - d[0]) * (z - d[1])) / (e[1] - d[1])
    for (let i = 0; i < 5; i++) {
      const z = a[1] + 0.3 + (i * (f[1] - a[1] - 0.6)) / 4
      const end = edge(z) - 0.6
      const bays = Math.round((end - a[0]) / 5)
      for (let k = 0; k <= bays; k++) {
        const x = a[0] + 0.3 + ((end - a[0] - 0.3) * k) / bays
        b.add('rawConcrete', x - 0.2, x + 0.2, 0, levels * 3 + 0.9, z - 0.2, z + 0.2)
      }
    }
    const faces = [
      [c, d],
      [d, e],
      [e, f]
    ]
    faces.forEach(([p, q], i) => {
      const length = Math.hypot(q[0] - p[0], q[1] - p[1])
      onWall(b, 'frameDark', p, q, [0, length], [0, 3.6], [0, 0.12])
      for (let n = 2; n < levels; n++) {
        // Antepechos de ladrillo hueco a medio levantar
        if ((n + i) % 2)
          onWall(b, 'brick', p, q, [0.6, length - 0.6], [n * 3, n * 3 + 1], [-0.5, -0.35])
      }
      onWall(b, 'railing', p, q, [0, length], [levels * 3 - 1, levels * 3 + 1.1], [0.3, 0.36])
      if (i < 2) onWall(b, 'safetyMesh', p, q, [0.5, length * 0.6], [15.1, 17.7], [0.05, 0.07])
    })
    b.add('rawConcrete', 14, 19, levels * 3, levels * 3 + 2.4, 24, 29)
  }, OBRA_FOOTPRINT)
}

export function buildNeighbors(b, { belgranoFloor } = {}) {
  b.building(() => belgranoNeighbor(b, belgranoFloor), BELGRANO_FOOTPRINT)
  b.building(() => canadaNeighbor(b))
  peredoNeighbors(b)
}
