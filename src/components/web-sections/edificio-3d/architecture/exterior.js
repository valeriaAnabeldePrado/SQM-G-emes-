// El exterior horneado es el normal; `?exterior=procedural` muestra las cajas sin AO para comparar.
export const bakedExterior =
  typeof window !== 'undefined' &&
  new URLSearchParams(window.location.search).get('exterior') !== 'procedural'
export const shellKeys = ['concrete', 'block', 'plaster', 'deck', 'perforated']

// La chapa se resuelve en el material para evitar miles de perforaciones en la malla.
const metal = /* glsl */ `
  vec2 cells = shellPos.xy * 22.;
  float blur = length(fwidth(cells));
  float aperture = length(fract(cells)-.5);
  float holes = mix(1.-smoothstep(.19,.24+blur*.25,aperture),.16,smoothstep(.28,1.,blur));
  float rib = abs(fract((shellPos.x-1.2)*2.)-.5);
  outgoingLight *= (1.-.8*holes)*(.64+.36*smoothstep(.0,.038,rib));
  outgoingLight += vec3(.026,.029,.033)*(.5+.5*cos(shellPos.x*12.566))*(1.-holes);
`
// Rebote de las dos luminarias de cada balcón sobre antepecho y muro.
// Se aproxima en coordenadas locales para evitar 26 luces dinámicas.
const bounce = /* glsl */ `
 if(shellPos.z<.42 && shellPos.y>4.5 && shellPos.y<42.9){
    float level=mod(shellPos.y-4.8+.25,2.95);
    float dx=abs(shellPos.x)-2.55;
    float spread=exp(-.76*dx*dx);
    float lip=smoothstep(.90,1.35,level)*(1.-step(1.36,level));
    float inner=step(-.84,shellPos.z)*(.56+.44*smoothstep(1.,2.8,level));
    outgoingLight+=vec3(1.,.48,.19)*shellNight*spread*(.19*lip+.29*inner)*ambientOcclusion;
 }
`
const concrete = /* glsl */ `
  float widthPx = max(.001, fwidth(shellPos.x));
  float seam = abs(fract(shellPos.x/1.22+.5)-.5)*1.22;
  float joint = 1.-smoothstep(.002,.006+widthPx,seam);
  outgoingLight *= 1.-.32*joint*(1.-smoothstep(.01,.09,widthPx));
`

export function shellMaterial(base, aoMap, key, night) {
  const m = base.clone()
  m.defines = { ...base.defines }
  m.clippingPlanes = base.clippingPlanes
  m.aoMap = aoMap
  // El control horario anima los materiales originales.
  m.onBeforeRender = () => {
    m.emissiveIntensity = base.emissiveIntensity
  }
  m.customProgramCacheKey = () => base.customProgramCacheKey() + '-shell-' + key
  m.onBeforeCompile = (shader, renderer) => {
    shader.uniforms.shellNight = night
    if (key !== 'deck') base.onBeforeCompile.call(m, shader, renderer)
    shader.vertexShader =
      'varying vec3 shellPos;\n' +
      shader.vertexShader.replace(
        '#include <begin_vertex>',
        '#include <begin_vertex>\nshellPos=position;'
      )
    shader.fragmentShader =
      'uniform float shellNight; varying vec3 shellPos;\n' +
      shader.fragmentShader
        .replace(
          '#include <aomap_fragment>',
          `
     #include <aomap_fragment>
     totalEmissiveRadiance *= ambientOcclusion*ambientOcclusion;
     reflectedLight.directDiffuse *= mix(.62,1.,ambientOcclusion);
   `
        )
        .replace(
          '#include <opaque_fragment>',
          ({ perforated: metal, concrete: concrete + bounce, block: bounce, deck }[key] || '') +
            '\n#include <opaque_fragment>'
        )
  }
  return m
}

const deck = /* glsl */ `
 if(shellPos.y>49. && shellPos.z<6.51){
   float border=length(max(vec2(0.),abs(shellPos.xz-vec2(0.,3.1))-vec2(4.35,1.5)));
   outgoingLight+=ambientOcclusion*(vec3(.012,.064,.075)*exp(-border*2.5)
    +vec3(.24,.105,.035)*exp(-abs(shellPos.z-6.5))*smoothstep(.0,1.,2.25-abs(shellPos.x+1.05)));
 }
`
