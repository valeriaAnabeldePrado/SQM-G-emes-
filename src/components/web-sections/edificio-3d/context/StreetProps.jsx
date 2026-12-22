import { useEffect, useLayoutEffect, useMemo, useRef } from 'react'
import * as THREE from 'three'
import { createBoxList } from '../architecture/boxes'
import { MergedBoxes } from '../architecture/MergedBoxes'
import { useMaterials } from '../architecture/materialsContext'
import { LOT } from '../buildings/vivra-guemes/config'
import { CANAL, CANAL_HALF, CANAL_WALL, canalAxisX, canalZRange, onBridge } from './canal'
import { plazaTrees } from './plaza.js'
import { SHELL_SITE } from './shell.js'
import { STREETS, distanceToRoads } from './streets'

function seeded(seed) {
  let s = seed
  return () => {
    s = (s * 16807) % 2147483647
    return (s - 1) / 2147483646
  }
}

// Árboles: los de cada vereda junto al lote siguen los renders (a los costados
// del frente, no delante); el resto acompaña el arbolado de la avenida que se ve
// en la imagen satelital.
export function treeLayout() {
  const rand = seeded(42)
  const trees = []
  const street = (z, xs, h, r) => {
    for (const x of xs) {
      if (distanceToRoads(x, z) < 3) continue
      const k = 0.85 + rand() * 0.3
      trees.push({ x, z, h: h * k, r: r * k, rot: rand() * Math.PI })
    }
  }
  const range = (start, step, count) => Array.from({ length: count }, (_, i) => start + step * i)

  const pu = STREETS.pueyrredon
  const pe = STREETS.peredo
  street(pu.curbSouth + 0.9, [6.8, -9.6], 11, 3.4)
  street(pu.curbSouth + 0.9, [...range(35.7, 9.5, 12), ...range(-19.1, -9.5, 14)], 10, 3)
  // Dejar libre la cámara peatonal en la vereda de enfrente.
  street(
    pu.curbNorth - 1.0,
    // Frente a la Shell la vereda es la entrada de autos: no hay árboles.
    range(-128, 9.5, 28).filter(
      (x) => x < -7 || (x > 18 && x < SHELL_SITE.x0) || x > SHELL_SITE.x1
    ),
    9,
    2.9
  )
  street(pe.curbNorth - 0.9, [-9, 9.5], 8, 2.6)
  street(pe.curbNorth - 0.9, [...range(19.5, 10, 10), ...range(-19, -10, 10)], 7.5, 2.4)
  // Enfrente de las oficinas queda un claro: los de x = ±5 tapaban el frente
  // en la vista Oficinas
  street(
    pe.curbSouth + 0.9,
    range(-95, 10, 20).filter((x) => Math.abs(x) > LOT.width),
    7,
    2.3
  )

  // Tipas de La Cañada: copas anchas que se cierran sobre el canal
  if (CANAL) {
    const [start, end] = canalZRange()
    for (let z = start + 4; z < end - 4; z += 11) {
      if (onBridge(z, 3)) continue
      for (const side of [-1, 1]) {
        const k = 0.85 + rand() * 0.3
        const x = canalAxisX(z) + side * (CANAL_HALF + CANAL_WALL + 1.1)
        trees.push({
          x,
          z: z + (rand() - 0.5) * 2,
          h: 14 * k,
          r: 5.4 * k,
          rot: rand() * Math.PI,
          tipa: true
        })
      }
    }
  }

  // Patio de oficinas (planta baja: árboles en el perímetro)
  for (const z of [27, 30.5]) {
    for (const x of [-4.1, 4.1]) {
      trees.push({ x, z, h: 5 + rand(), r: 1.6, rot: rand() * Math.PI })
    }
  }

  // Plazoleta de Belgrano y Pueyrredón
  trees.push(...plazaTrees(rand))
  return trees
}

const CARDS_PER_TREE = 55
const MAX_CARDS = 85
const MAX_CARD = 3.2 // m: tarjetas más grandes se notan como "hojas gigantes" de cerca

// Copas grandes (las tipas) llevan más tarjetas, del mismo tamaño máximo
const cardsFor = (t) => Math.min(MAX_CARDS, Math.round(CARDS_PER_TREE * Math.pow(t.r / 3, 1.5)))

/**
 * Volumen de copa sin más triángulos: cada tarjeta se ilumina según su lugar en
 * la copa (normal desde el centro) y no según su plano, que es al azar.
 */
function crownMaterial(base) {
  const material = base.clone()
  // Con menos luz propia se lee el lado al sol y el lado en sombra
  material.emissiveIntensity = 0.5
  material.onBeforeCompile = (shader) => {
    shader.vertexShader =
      'attribute vec3 aCrown;\n' +
      shader.vertexShader.replace(
        '#include <defaultnormal_vertex>',
        '#include <defaultnormal_vertex>\ntransformedNormal = normalize(normalMatrix * aCrown);'
      )
    // Doble cara: sin esto el reverso de la tarjeta invierte la normal de la copa
    shader.fragmentShader = shader.fragmentShader.replace(
      '#include <normal_fragment_begin>',
      '#include <normal_fragment_begin>\nnormal = normalize(vNormal);'
    )
  }
  material.customProgramCacheKey = () => 'tree-crown'
  return material
}

/**
 * Árboles con follaje de tarjetas: cada copa son de 55 a 85 planos con un ramillete de
 * hojas con alfa, orientados al azar dentro de un elipsoide. Liviano (dos
 * triángulos por tarjeta) y con sombras recortadas por las hojas.
 */
function Trees() {
  const materials = useMaterials()
  const trees = useMemo(treeLayout, [])
  const totalCards = useMemo(() => trees.reduce((sum, t) => sum + cardsFor(t), 0), [trees])
  const trunkRef = useRef(null)
  const leavesRef = useRef(null)
  const resources = useMemo(() => {
    const trunk = new THREE.CylinderGeometry(0.1, 0.22, 1, 7).translate(0, 0.5, 0)
    const card = new THREE.PlaneGeometry(1, 1)
    const depth = new THREE.MeshDepthMaterial({
      depthPacking: THREE.RGBADepthPacking,
      map: materials.leaves.map,
      alphaTest: materials.leaves.alphaTest
    })
    const leaves = crownMaterial(materials.leaves)
    return { trunk, card, depth, leaves }
  }, [materials])
  useEffect(
    () => () => Object.values(resources).forEach((resource) => resource.dispose()),
    [resources]
  )

  useLayoutEffect(() => {
    const m = new THREE.Matrix4()
    const q = new THREE.Quaternion()
    const e = new THREE.Euler()
    const color = new THREE.Color()
    const rand = seeded(7)
    let index = 0
    const crown = new Float32Array(totalCards * 3)
    const normal = new THREE.Vector3()
    trees.forEach((t, i) => {
      const crownY = t.h - t.r * 0.82
      m.compose(new THREE.Vector3(t.x, 0, t.z), q.identity(), new THREE.Vector3(1, crownY, 1))
      trunkRef.current.setMatrixAt(i, m)

      const cards = cardsFor(t)
      for (let k = 0; k < cards; k++) {
        // Punto dentro de un elipsoide, más denso hacia la superficie de la copa
        const u = rand() * Math.PI * 2
        const v = Math.acos(2 * rand() - 1)
        const radius = Math.pow(rand(), 0.35)
        // Ramas con longitudes distintas para romper la silueta esférica.
        const spread = 0.93 + 0.22 * Math.sin(3 * u + t.rot) + 0.12 * Math.cos(5 * u - 2 * v)
        const pos = new THREE.Vector3(
          t.x + Math.sin(v) * Math.cos(u) * t.r * radius * spread,
          crownY + Math.cos(v) * t.r * 0.89 * radius + 0.12 * t.r * Math.sin(3 * u),
          t.z + Math.sin(v) * Math.sin(u) * t.r * radius * spread
        )
        q.setFromEuler(e.set(rand() * Math.PI, rand() * Math.PI * 2, rand() * Math.PI))
        const size = Math.min(MAX_CARD, t.r) * (0.72 + rand() * 0.51)
        m.compose(pos, q, new THREE.Vector3(size, size, size))
        leavesRef.current.setMatrixAt(index, m)
        // Más oscuro hacia adentro y abajo de la copa: llega menos cielo
        normal.set(pos.x - t.x, pos.y - crownY, pos.z - t.z).divideScalar(t.r)
        const open = THREE.MathUtils.smoothstep(normal.length(), 0.45, 1)
        const sky = THREE.MathUtils.clamp(normal.y * 0.5 + 0.5, 0, 1)
        const shade = (0.7 + rand() * 0.4) * (0.72 + 0.28 * open) * (0.8 + 0.5 * sky)
        normal.y += 0.35
        normal.normalize().toArray(crown, index * 3)
        // Las tipas tienen un follaje más claro y amarillento
        if (t.tipa) color.setRGB(shade * 1.15, shade * 1.18, shade * 0.72)
        else color.setRGB(shade * (1.04 + 0.21 * Math.sin(i)), shade, shade * 0.76)
        leavesRef.current.setColorAt(index, color)
        index++
      }
    })
    for (const mesh of [trunkRef.current, leavesRef.current]) {
      mesh.instanceMatrix.needsUpdate = true
      mesh.computeBoundingSphere()
    }
    leavesRef.current.instanceColor.needsUpdate = true
    resources.card.setAttribute('aCrown', new THREE.InstancedBufferAttribute(crown, 3))
  }, [trees, totalCards, resources])

  return (
    <>
      <instancedMesh
        ref={trunkRef}
        args={[resources.trunk, materials.trunk, trees.length]}
        castShadow
        receiveShadow
      />
      <instancedMesh
        ref={leavesRef}
        args={[resources.card, resources.leaves, totalCards]}
        customDepthMaterial={resources.depth}
        castShadow
        receiveShadow
      />
    </>
  )
}

// Platea del lote a nivel de vereda: el edificio y los patios apoyan en y = 0
function buildLotBase() {
  const b = createBoxList()
  b.add('sidewalk', -LOT.width / 2, LOT.width / 2, -0.15, 0, 0, LOT.depth)
  return b
}

export function StreetProps() {
  const lotBase = useMemo(buildLotBase, [])
  return (
    <>
      <Trees />
      <MergedBoxes list={lotBase} castShadow={false} />
    </>
  )
}
