import { LOT } from '../buildings/vivra-guemes/config.js'

// Retroceso desde la terraza con un arco hacia Belgrano, siempre por
// delante de la torre. La altura se mantiene hasta despejar la baranda.
export const TOUR = { hold: 1.1, duration: 6.8, end: 'aerea' }
const CENTER = [0, LOT.depth / 2]

const lerp = (a, b, t) => a + (b - a) * t
const smoothstep = (t) => t * t * (3 - 2 * t)

/** Diferencia de ángulos por el camino corto, en (-π, π]. */
function angleDelta(from, to) {
  const d = (to - from) % (2 * Math.PI)
  return d > Math.PI ? d - 2 * Math.PI : d <= -Math.PI ? d + 2 * Math.PI : d
}

/** Posición en planta respecto del centro: ángulo (desde +z hacia +x) y radio. */
function polar([x, , z]) {
  const dx = x - CENTER[0]
  const dz = z - CENTER[1]
  return { angle: Math.atan2(dx, dz), radius: Math.hypot(dx, dz) }
}

/**
 * Pose en el instante `k` (0 a 1, ya con easing) del giro de `from` a `to`
 * ({ position, target, fov }, arrays de 3).
 */
export function tourPose(k, from, to) {
  if (k <= 0) return { position: [...from.position], target: [...from.target], fov: from.fov }
  if (k >= 1) return { position: [...to.position], target: [...to.target], fov: to.fov }
  const a = polar(from.position)
  const b = polar(to.position)
  const angle = a.angle + angleDelta(a.angle, b.angle) * k
  const radius = lerp(a.radius, b.radius, k)
  const s = smoothstep(k)
  const position = [
    CENTER[0] + Math.sin(angle) * radius,
    lerp(from.position[1], to.position[1], s) + 4 * Math.sin(Math.PI * k),
    CENTER[1] + Math.cos(angle) * radius
  ]
  const target = from.target.map((v, i) => lerp(v, to.target[i], k))
  return { position, target, fov: lerp(from.fov, to.fov, s) }
}
