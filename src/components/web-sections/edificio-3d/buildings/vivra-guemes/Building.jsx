import { useGLTF } from '@react-three/drei'
import { bakedExterior, shellKeys, shellMaterial } from '../../architecture/exterior'
import { useEffect, useMemo } from 'react'
import * as THREE from 'three'
import { createBoxList } from '../../architecture/boxes'
import { MergedBoxes } from '../../architecture/MergedBoxes'
import { Panes } from '../../architecture/Panes'
import { useMaterials } from '../../architecture/materialsContext'
import { AMENITIES_HEIGHT, AMENITIES_LEVEL, FLOORS, TANK, TOWER, levelBase } from './config'
import { BalconyPlants } from './BalconyPlants'
import { buildBalconyLife } from './balconyLife'
import { buildOffices, buildPatio } from './offices'
import { terraceFurniture } from './terrace'
import { buildTower } from './tower'

function buildBuilding() {
  const b = createBoxList()
  buildTower(b)
  const towerEnd = b.items.length
  buildOffices(b)
  buildPatio(b)
  buildBalconyLife(b)
  if (!bakedExterior) return b
  return {
    panes: b.panes,
    items: b.items.filter((box, i) => i >= towerEnd || !shellKeys.includes(box.material))
  }
}

function BakedShell() {
  const { nodes } = useGLTF('/edificio-3d/vivra-exterior.glb', false, false)
  const materials = useMaterials()
  const parts = useMemo(
    () =>
      shellKeys.map((key) => ({
        key,
        geometry: nodes[key].geometry,
        material: shellMaterial(
          materials[key],
          nodes[key].material.aoMap,
          key,
          materials.glassInterior.userData.uniforms.uNight
        )
      })),
    [nodes, materials]
  )
  useEffect(() => () => parts.forEach((p) => p.material.dispose()), [parts])
  return parts.map(({ key, geometry, material }) => (
    <mesh
      key={key}
      geometry={geometry}
      material={material}
      dispose={null}
      castShadow
      receiveShadow
    />
  ))
}

/**
 * Tanque de agua cilíndrico sobre la azotea (render del contrafrente). Es la
 * única pieza curva del edificio; su escalera de jaula está en tower.js.
 */
function RoofTank() {
  const materials = useMaterials()
  const base = levelBase(AMENITIES_LEVEL) + AMENITIES_HEIGHT + 0.3
  const { z0, z1 } = TOWER.core
  const z = (z0 + z1) / 2
  const geometry = useMemo(
    () => new THREE.CylinderGeometry(TANK.radius, TANK.radius, TANK.height, 32),
    []
  )
  useEffect(() => () => geometry.dispose(), [geometry])

  return (
    <mesh
      geometry={geometry}
      material={materials.concrete}
      position={[TANK.x, base + TANK.height / 2, z]}
      castShadow
      receiveShadow
    />
  )
}

/**
 * VIVRA Güemes. La geometría se fusiona por material (≈25 draw calls); los
 * pisos quedan descritos en `FLOORS` para sumar después volúmenes de selección
 * o resaltado sin tocar la geometría.
 */
export default function Building() {
  const list = useMemo(buildBuilding, [])
  const materials = useMaterials()
  const furniture = useMemo(terraceFurniture, [])
  useEffect(() => () => furniture.dispose(), [furniture])
  return (
    <group name="vivra-guemes" userData={{ floors: FLOORS }}>
      {bakedExterior && <BakedShell />}
      <MergedBoxes list={list} />
      <Panes panes={list.panes} />
      <RoofTank />
      <mesh geometry={furniture} material={materials.outdoor} castShadow receiveShadow />
      <BalconyPlants />
    </group>
  )
}
