import * as THREE from 'three'

// Sombra de apoyo del barrio "horneada" en el navegador: un mapa en planta que se
// dibuja una sola vez con las huellas de edificios y copas. No descarga nada y en
// cada cuadro cuesta una lectura de textura en los píxeles del suelo.
const SIZE = 1024
const METERS = 384
const CENTER = [0, 20]

const white = new THREE.DataTexture(new Uint8Array([255, 255, 255, 255]), 1, 1)
white.needsUpdate = true
const uniform = { value: white }

/**
 * `footprints`: polígonos [[x, z], …]. `crowns`: copas { x, z, r }.
 * Devuelve la función que libera la textura.
 */
export function bakeGroundShade(footprints, crowns) {
  const canvas = document.createElement('canvas')
  canvas.width = canvas.height = SIZE
  const ctx = canvas.getContext('2d')
  ctx.fillStyle = '#fff'
  ctx.fillRect(0, 0, SIZE, SIZE)
  const scale = SIZE / METERS
  const px = (x) => (x - CENTER[0]) * scale + SIZE / 2
  const pz = (z) => (z - CENTER[1]) * scale + SIZE / 2

  // Se dibuja fuera del lienzo y solo entra la sombra difuminada (funciona
  // también donde no hay ctx.filter, como Safari)
  const away = SIZE * 8
  // Lo que queda fuera del mapa no se dibuja: corrido podría caer sobre el lienzo
  const inside = (x, z) =>
    Math.abs(x - CENTER[0]) < METERS / 2 && Math.abs(z - CENTER[1]) < METERS / 2
  const near = footprints.filter((p) => p.some(([x, z]) => inside(x, z)))
  const soft = (blur, alpha, draw) => {
    ctx.shadowColor = `rgba(0,0,0,${alpha})`
    ctx.shadowBlur = blur * scale
    ctx.shadowOffsetX = away
    ctx.fillStyle = '#000'
    ctx.beginPath()
    draw()
    ctx.fill()
  }
  const polygons = () => {
    for (const p of near) {
      p.forEach(([x, z], i) => ctx[i ? 'lineTo' : 'moveTo'](px(x) - away, pz(z)))
      ctx.closePath()
    }
  }
  soft(9, 0.34, polygons) // cielo tapado por la masa del edificio
  soft(2.2, 0.38, polygons) // encuentro con la vereda
  for (const { x, z, r } of crowns.filter((t) => inside(t.x, t.z)))
    soft(r * 1.4, 0.3, () => ctx.arc(px(x) - away, pz(z), r * 0.75 * scale, 0, Math.PI * 2))

  // Borde blanco: fuera del mapa se repite el último píxel
  ctx.shadowColor = 'transparent'
  ctx.strokeStyle = '#fff'
  ctx.lineWidth = 8
  ctx.strokeRect(0, 0, SIZE, SIZE)

  const texture = new THREE.CanvasTexture(canvas)
  texture.anisotropy = 4
  uniform.value = texture
  return () => {
    texture.dispose()
    uniform.value = white
  }
}

function patch(material, key, uniforms, head, code) {
  const compile = material.onBeforeCompile
  const cacheKey = material.customProgramCacheKey()
  material.onBeforeCompile = function (shader, renderer) {
    compile.call(this, shader, renderer)
    Object.assign(shader.uniforms, uniforms)
    shader.vertexShader =
      'varying vec3 vShadeWorld;\n' +
      shader.vertexShader.replace(
        '#include <project_vertex>',
        `#include <project_vertex>
{
  vec4 shadeWorld = vec4(transformed, 1.0);
  #ifdef USE_INSTANCING
    shadeWorld = instanceMatrix * shadeWorld;
  #endif
  vShadeWorld = (modelMatrix * shadeWorld).xyz;
}`
      )
    shader.fragmentShader =
      `varying vec3 vShadeWorld;\n${head}` +
      shader.fragmentShader.replace(
        '#include <opaque_fragment>',
        `${code}\n#include <opaque_fragment>`
      )
  }
  material.customProgramCacheKey = () => `${cacheKey}|${key}`
  return material
}

/** Veredas y calzadas: oscurecidas junto a edificios y bajo las copas. */
export function withGroundShade(material) {
  const map = `vec2((vShadeWorld.x - ${CENTER[0]}.0) / ${METERS}.0 + 0.5, 0.5 - (vShadeWorld.z - ${CENTER[1]}.0) / ${METERS}.0)`
  return patch(
    material,
    'ground-shade',
    { uGroundShade: uniform },
    'uniform sampler2D uGroundShade;\n',
    `if (vShadeWorld.y < 0.4) outgoingLight *= texture2D(uGroundShade, ${map}).r;`
  )
}

/** Muros del entorno: más oscuros cerca de la calle, donde llega menos cielo. */
export function withBaseShade(material) {
  return patch(
    material,
    'base-shade',
    {},
    '',
    'outgoingLight *= mix(0.66, 1.0, smoothstep(-0.15, 7.0, vShadeWorld.y));'
  )
}
