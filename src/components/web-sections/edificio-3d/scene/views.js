import { AMENITIES_LEVEL, levelBase, LOT } from '../buildings/vivra-guemes/config.js'
import { sunsetHour } from './timeOfDay.js'

// La toma parte del solárium con las primeras luces de las viviendas.
export const ENTRY_VIEW = 'terraza'
export const entryHour = (date) => sunsetHour(date) - 0.04

export const roofLevel = levelBase(AMENITIES_LEVEL)
export const PRESETS = {
  balcones: { position: [-6.7, 45.2, -8.3], target: [0, 44.5, -0.2], fov: 46 },
  quincho: { position: [7, roofLevel + 3.8, 23], target: [0, roofLevel + 1.15, 15.3], fov: 47 },
  terraza: { position: [-6.4, roofLevel + 4.35, -4.5], target: [0, roofLevel + 0.8, 3.8], fov: 48 },
  // bannerOk.png: desde la vereda de enfrente, a la altura del peatón
  frente: { position: [8, 1.7, -15.2], target: [8.4, 11, 0], fov: 94 },
  // Oficinas: en diagonal y baja desde enfrente sobre
  // Peredo, apenas por encima de la vereda, con la torre detrás. Las casas de
  // enfrente no se dibujan (PEREDO_FRONT en UrbanContext): la cámara queda en
  // su terreno.
  contrafrente: {
    position: [-9, 4.5, LOT.depth + 24],
    target: [0, 9, LOT.depth - 3],
    fov: 58
  },
  aerea: { position: [22, 47, -85], target: [0, 24, 9], fov: 44 }
}
