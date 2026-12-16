import * as THREE from 'three'
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'
import { AMENITIES_LEVEL, levelBase } from './config.js'

// Ambientación según piletaOk y pileDron. Todos los objetos se agrupan
// en una geometría con colores por vértice y el mismo corte que la torre.
export function terraceFurniture() {
  const parts = []
  const base = levelBase(AMENITIES_LEVEL) + 0.02
  const timber = '#986240'
  const linen = '#fff6e4'
  function part(geometry, tint, x, y, z, rx = 0, ry = 0, rz = 0) {
    const g = geometry.index ? geometry.toNonIndexed() : geometry
    g.rotateX(rx)
      .rotateZ(rz)
      .rotateY(ry)
      .translate(x, base + y, z)
    const color = new THREE.Color(tint)
    const colors = new Float32Array(g.attributes.position.count * 3)
    for (let i = 0; i < colors.length; i += 3) color.toArray(colors, i)
    g.setAttribute('color', new THREE.BufferAttribute(colors, 3))
    parts.push(g)
  }
  const box = (w, h, d) => new THREE.BoxGeometry(w, h, d)
  const round = (w, h, d) => new RoundedBoxGeometry(w, h, d, 1, 0.04)
  const cylinder = (r, h) => new THREE.CylinderGeometry(r, r, h, 16)

  for (const x of [-2.65, -1.42, 1.12, 2.35]) {
    const z = 5.48
    for (const side of [-0.32, 0.32]) {
      part(box(0.055, 0.09, 1.74), timber, x + side, 0.28, z)
      part(box(0.052, 0.065, 0.73), timber, x + side, 0.49, z + 0.52, -0.58)
      for (const dz of [-0.68, 0.68]) part(box(0.054, 0.27, 0.054), timber, x + side, 0.135, z + dz)
    }
    part(round(0.68, 0.12, 1.05), linen, x, 0.38, z - 0.34)
    part(round(0.68, 0.12, 0.72), linen, x, 0.586, z + 0.49, -0.58)
    part(round(0.52, 0.09, 0.19), '#e4d3b8', x, 0.78, z + 0.67, -0.58)
  }
  // Sombrilla octogonal con costillas y remate.
  const x = 3.77,
    z = 5.24
  part(cylinder(0.32, 0.095), '#53463a', x, 0.05, z)
  part(cylinder(0.028, 2.48), timber, x, 1.24, z)
  part(new THREE.CylinderGeometry(0.075, 1.13, 0.38, 8, 1, true), linen, x, 2.22, z)
  for (let i = 0; i < 8; i++) {
    const a = (i * Math.PI) / 4
    part(
      box(0.018, 0.02, 1.14),
      timber,
      x + 0.55 * Math.sin(a),
      2.19,
      z + 0.55 * Math.cos(a),
      0.34,
      a
    )
  }
  for (const x of [-3.94, 0.02, 4.87, -4.85]) {
    const z = Math.abs(x) > 4 ? 1.12 : 5.98
    part(new THREE.CylinderGeometry(0.255, 0.19, 0.44, 16), '#655549', x, 0.22, z)
    part(cylinder(0.23, 0.02), '#392e26', x, 0.445, z)
    for (let i = 0; i < 13; i++) {
      const a = i * 2.4
      const h = 0.64 + 0.37 * Math.cos(i * 1.71)
      const r = 0.16 + 0.17 * Math.sin(i) ** 2
      part(
        cylinder(0.009, h),
        '#526038',
        x + r * 0.45 * Math.sin(a),
        0.41 + h * 0.46,
        z + r * 0.45 * Math.cos(a),
        0.32,
        a
      )
      const leaf = new THREE.SphereGeometry(1, 7, 6).scale(0.095, 0.32, 0.021)
      part(
        leaf,
        ['#546c32', '#243c23', '#82914f'][i % 3],
        x + r * Math.sin(a),
        0.43 + h,
        z + r * Math.cos(a),
        0.25 + r,
        a
      )
    }
  }
  // Muebles de los balcones superiores según balcony.jpg.
  for (const [n, center] of [
    [14, 1.65],
    [15, -1.6]
  ]) {
    const y = levelBase(n) - base
    const metal = '#403d39'
    part(cylinder(0.23, 0.04), metal, center, y + 0.67, -0.42)
    part(cylinder(0.023, 0.66), metal, center, y + 0.33, -0.42)
    part(cylinder(0.18, 0.03), metal, center, y + 0.015, -0.42)
    for (const side of [-1, 1]) {
      const x = center + side * 0.64
      part(round(0.49, 0.085, 0.48), '#d0bc9b', x, y + 0.46, -0.4)
      for (const dx of [-0.2, 0.2])
        for (const dz of [-0.2, 0.2])
          part(cylinder(0.017, 0.44), metal, x + dx, y + 0.22, -0.4 + dz)
      for (let i = 0; i <= 12; i++)
        part(cylinder(0.011, 0.49), metal, x + 0.23 * side, y + 0.72, -0.63 + i * 0.038)
      part(box(0.035, 0.038, 0.51), metal, x + 0.23 * side, y + 0.96, -0.4)
    }
  }
  const merged = mergeGeometries(parts)
  parts.forEach((g) => g.dispose())
  return merged
}
