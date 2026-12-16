import { bakedExterior } from './exterior.js'
import * as THREE from 'three'

// Ondas estacionarias en metros. El brillo depende del ángulo de cámara,
// sin animar el canvas cuando el usuario deja de interactuar.
export function poolMaterial() {
  const material = new THREE.MeshStandardMaterial({
    color: '#185c69',
    emissive: '#147486',
    roughness: 0.13,
    metalness: 0.18
  })
  material.onBeforeCompile = (shader) => {
    shader.vertexShader =
      'varying vec2 vPool;\n' +
      shader.vertexShader.replace(
        '#include <begin_vertex>',
        '#include <begin_vertex>\nvPool = position.xz;'
      )
    shader.fragmentShader =
      'varying vec2 vPool;\n' +
      shader.fragmentShader.replace(
        '#include <normal_fragment_maps>',
        /* glsl */ `
      #include <normal_fragment_maps>
      vec2 surface = vPool + 0.035 * sin(vPool.yx * 7.0 + sin(vPool * 5.3));
      vec2 slopes = sin(surface*vec2(22.,33.)+sin(surface.yx*17.)) +
                    0.45 * cos(surface.yx * 51. + sin(surface * 29.));
      float fadeRipples = 1.0 - smoothstep(0.035,0.14,length(fwidth(vPool)));
      normal = normalize(normal + mat3(viewMatrix) * vec3(slopes.x,0.,slopes.y)*0.095*fadeRipples);
      float lightWeb = pow(max(0.,1.-abs(slopes.x+slopes.y)*.65),4.);
      totalEmissiveRadiance *= 1.0 + lightWeb * .64 * fadeRipples;
      float rim = smoothstep(.0,.15,min(4.35-abs(vPool.x),1.5-abs(vPool.y-3.1)));
      totalEmissiveRadiance *= mix(.44,1.,rim);
      float distToEdge=min(4.35-abs(vPool.x),1.5-abs(vPool.y-3.1));
      float underwaterLight=length(vec2(abs(vPool.x)-2.48,vPool.y-4.55));
      totalEmissiveRadiance*=.64+.36*smoothstep(.0,.95,distToEdge)+1.85*exp(-underwaterLight*2.1);
      `
      )
  }
  if (bakedExterior) {
    const waves = material.onBeforeCompile
    material.onBeforeCompile = (shader) => {
      waves(shader)
      shader.fragmentShader = shader.fragmentShader.replace(
        '#include <opaque_fragment>',
        /* glsl */ `
        // Intersección del reflejo con el frente del quincho, sin otra cámara.
        vec3 eye=normalize(vec3(vPool.x,49.065,vPool.y)-cameraPosition);
        vec2 wave=.58*slopes+.33*sin(mat2(17.,-29.,34.,13.)*surface+cos(surface.yx*13.))
                      +.26*cos(mat2(-48.,16.,21.,63.)*surface);
        vec3 ray=reflect(eye,normalize(vec3(wave.x*.055*fadeRipples,1.,wave.y*.055*fadeRipples)));
        vec2 hit=vec2(vPool.x,0.)+ray.xy*((6.5-vPool.y)/max(.001,ray.z));
        float wall=step(.0,ray.z)*step(abs(hit.x),5.3)*step(hit.y,3.1);
        float windowMask=step(abs(hit.x+1.05),2.25)*step(hit.y,2.53)*smoothstep(.025,.07,abs(fract((hit.x+3.3)/1.125+.5)-.5));
        vec3 sky=mix(vec3(.82,.59,.44),vec3(.16,.32,.52),smoothstep(.0,.6,ray.y));
        vec3 mirror=mix(sky,mix(vec3(.038,.045,.052),vec3(1.,.55,.22),windowMask),wall);
        float fresnel=.078+.58*pow(1.-clamp(ray.y,0.,1.),4.);
        outgoingLight=mix(outgoingLight,mirror,fresnel*rim);
        #include <opaque_fragment>
      `
      )
    }
  }
  return material
}

// Luz rebotada y sombras de apoyo sobre el porcelanato. Las coordenadas
// están en metros del modelo, no en pantalla. No genera pases adicionales.
export function deckMaterial(map) {
  const material = new THREE.MeshStandardMaterial({
    map,
    emissiveMap: map,
    emissive: '#ffecd2',
    roughness: 0.66
  })
  material.onBeforeCompile = (shader) => {
    shader.vertexShader =
      'varying vec2 vDeck;\n' +
      shader.vertexShader.replace(
        '#include <begin_vertex>',
        '#include <begin_vertex>\nvDeck = position.xz;'
      )
    shader.fragmentShader =
      'varying vec2 vDeck;\n' +
      shader.fragmentShader.replace(
        '#include <opaque_fragment>',
        /* glsl */ `
      if(vDeck.y<6.51){
        float chairX=min(abs(abs(vDeck.x+.15)-1.27),abs(abs(vDeck.x+.15)-2.5));
        vec2 delta=max(vec2(0.),vec2(chairX-.23,abs(vDeck.y-5.48)-.59));
        float chair=exp(-dot(delta,delta)*28.);
        float wall=smoothstep(5.96,6.5,vDeck.y);
        float plantX=min(abs(vDeck.x+.0),abs(abs(vDeck.x)-3.9));
        float plant=exp(-18.*(plantX*plantX+pow(abs(vDeck.y-5.98),2.)));
        float cornerPot=length(vec2(abs(vDeck.x)-4.86,vDeck.y-1.12));
        float border=length(max(vec2(0.),abs(vDeck-vec2(0.,3.1))-vec2(4.35,1.5)));
        float bounce=exp(-border*2.5);
        outgoingLight+=vec3(.012,.052,.055)*bounce;
        outgoingLight+=vec3(.16,.072,.028)*exp(-abs(vDeck.y-6.5))*smoothstep(.0,1.,2.25-abs(vDeck.x+1.05));
        outgoingLight*=1.-.7*max(max(chair,wall),max(plant,exp(-13.*cornerPot*cornerPot)));
      }
      #include <opaque_fragment>
    `
      )
  }
  return material
}
