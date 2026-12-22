import { useEffect, useMemo } from 'react'
import { useThree } from '@react-three/fiber'
import * as THREE from 'three'
import { MergedBoxes } from '../architecture/MergedBoxes'
import { MaterialsContext } from '../architecture/materialsContext'
import { withGroundShade } from '../architecture/groundShade'
import { withViewCorridor } from '../architecture/viewCorridor'
import { EMBLEM_Y, SHELL_EMBLEMS, SHELL_TOTEM, buildShell } from './shell.js'

const YELLOW = '#f6b81a'
const RED = '#d3202b'

function createMaterials() {
  const rough = (color, roughness = 0.75) => new THREE.MeshStandardMaterial({ color, roughness })
  const lit = (color) =>
    new THREE.MeshStandardMaterial({
      color,
      roughness: 0.5,
      emissive: color,
      emissiveIntensity: 0
    })
  const materials = {
    shellYellow: lit(YELLOW),
    shellRed: lit(RED),
    shellWhite: rough('#e9e8e4'),
    shellCeiling: lit('#d9d6cf'),
    shellRoof: rough('#c9c4ba', 0.9),
    shellSeam: rough('#99948b', 0.9),
    shellConcrete: rough('#a9a7a2', 0.9),
    shellDark: rough('#3b3f44'),
    shellVoid: rough('#24272a', 0.9),
    shellGlass: new THREE.MeshStandardMaterial({
      color: '#33454d',
      roughness: 0.1,
      metalness: 0.3,
      emissive: '#ffe2b0',
      emissiveIntensity: 0
    }),
    shellLight: new THREE.MeshStandardMaterial({
      color: '#f4f3ef',
      emissive: '#fff1d6',
      emissiveIntensity: 0
    }),
    shellFloor: withGroundShade(rough('#8f8c87', 0.95))
  }
  // El barrio va lavado, casi en maqueta; el amarillo y el rojo no, para que la
  // estación se reconozca de lejos
  for (const [key, material] of Object.entries(materials))
    if (key !== 'shellYellow' && key !== 'shellRed') withViewCorridor(material, { fade: false })
  return materials
}

/** Valva simplificada (abanico amarillo con borde y nervaduras rojas). */
function drawShell(ctx, cx, cy, r) {
  const fan = (k) => {
    ctx.beginPath()
    ctx.moveTo(cx - r * 0.34 * k, cy + r * 0.78 * k)
    ctx.lineTo(cx - r * 0.42 * k, cy + r * 0.45 * k)
    ctx.arc(cx, cy, r * k, Math.PI * 0.86, Math.PI * 0.14)
    ctx.lineTo(cx + r * 0.42 * k, cy + r * 0.45 * k)
    ctx.lineTo(cx + r * 0.34 * k, cy + r * 0.78 * k)
    ctx.closePath()
  }
  fan(1)
  ctx.fillStyle = RED
  ctx.fill()
  fan(0.84)
  ctx.fillStyle = YELLOW
  ctx.fill()
  ctx.strokeStyle = RED
  ctx.lineWidth = r * 0.07
  for (const k of [-0.62, -0.4, -0.2, 0, 0.2, 0.4, 0.62]) {
    ctx.beginPath()
    ctx.moveTo(cx + k * r * 0.3, cy + r * 0.6)
    ctx.lineTo(cx + Math.sin(k * 1.7) * r * 0.76, cy - Math.cos(k * 1.7) * r * 0.76)
    ctx.stroke()
  }
}

function canvasMaterial(width, height, draw) {
  const canvas = document.createElement('canvas')
  canvas.width = width
  canvas.height = height
  const ctx = canvas.getContext('2d')
  ctx.fillStyle = '#f4f3ef'
  ctx.fillRect(0, 0, width, height)
  draw(ctx)
  const map = new THREE.CanvasTexture(canvas)
  map.colorSpace = THREE.SRGBColorSpace
  map.anisotropy = 4
  return new THREE.MeshStandardMaterial({
    map,
    emissiveMap: map,
    emissive: '#ffffff',
    emissiveIntensity: 0,
    roughness: 0.6
  })
}

function createSigns() {
  const emblem = canvasMaterial(256, 256, (ctx) => drawShell(ctx, 128, 126, 104))
  const totem = canvasMaterial(256, 704, (ctx) => {
    drawShell(ctx, 128, 122, 92)
    // Tablero de precios: renglones ilegibles a propósito
    for (let i = 0; i < 5; i++) {
      const y = 262 + i * 84
      ctx.fillStyle = i % 2 ? YELLOW : RED
      ctx.fillRect(22, y, 78, 56)
      ctx.fillStyle = '#2b2d30'
      ctx.fillRect(112, y, 122, 56)
    }
  })
  return {
    emblem,
    totem,
    emblemPlane: new THREE.PlaneGeometry(1.5, 1.5),
    totemPlane: new THREE.PlaneGeometry(SHELL_TOTEM.width, SHELL_TOTEM.height - 0.3)
  }
}

/** Estación Shell de la esquina de enfrente. De noche se encienden techo y carteles. */
export function Shell({ night = 0 }) {
  const list = useMemo(buildShell, [])
  const materials = useMemo(createMaterials, [])
  const signs = useMemo(createSigns, [])
  const invalidate = useThree((s) => s.invalidate)
  useEffect(() => {
    materials.shellYellow.emissiveIntensity = 0.12 + night * 0.5
    materials.shellRed.emissiveIntensity = 0.1 + night * 0.5
    materials.shellCeiling.emissiveIntensity = 0.12 + night * 0.4
    materials.shellGlass.emissiveIntensity = night * 0.7
    materials.shellLight.emissiveIntensity = night * 4
    signs.emblem.emissiveIntensity = signs.totem.emissiveIntensity = night * 0.7
    invalidate()
  }, [materials, signs, night, invalidate])
  useEffect(
    () => () => {
      Object.values(materials).forEach((m) => m.dispose())
      for (const m of [signs.emblem, signs.totem]) {
        m.map.dispose()
        m.dispose()
      }
      signs.emblemPlane.dispose()
      signs.totemPlane.dispose()
    },
    [materials, signs]
  )
  const { x, z, depth, height } = SHELL_TOTEM
  return (
    <group name="shell">
      <MaterialsContext.Provider value={materials}>
        <MergedBoxes list={list} />
      </MaterialsContext.Provider>
      {SHELL_EMBLEMS.map((e) => (
        <mesh
          key={`${e.x}:${e.z}`}
          geometry={signs.emblemPlane}
          material={signs.emblem}
          position={[e.x, EMBLEM_Y, e.z]}
          rotation-y={e.rot}
        />
      ))}
      {[1, -1].map((side) => (
        <mesh
          key={side}
          geometry={signs.totemPlane}
          material={signs.totem}
          position={[x, (height + 0.3) / 2, z + side * (depth / 2 + 0.02)]}
          rotation-y={side > 0 ? 0 : Math.PI}
        />
      ))}
    </group>
  )
}
