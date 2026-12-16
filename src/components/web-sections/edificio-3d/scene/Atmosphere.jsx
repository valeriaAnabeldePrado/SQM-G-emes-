import { useMemo, useLayoutEffect, useRef } from 'react'
import * as THREE from 'three'

// Cúpula centrada en la cámara. Sólo se dibuja en píxeles de cielo.
// El horizonte usa la misma niebla que el volumen lejano de la ciudad.
const vertexShader = /* glsl */ `
varying vec3 vRay;
void main(){
  vRay = position;
  gl_Position = (projectionMatrix * vec4(mat3(viewMatrix)*position,1.)).xyww;
}
`
const fragmentShader = /* glsl */ `
varying vec3 vRay;
uniform vec3 sunDir;
uniform vec3 haze;
uniform float twilight;
uniform float dark;

float hashSky(vec2 p){
  vec3 q=fract(vec3(p.xyx)*vec3(.1031,.1030,.0973));
  q+=dot(q,q.yzx+33.33);
  return fract((q.x+q.y)*q.z);
}
float noiseSky(vec2 p){
  vec2 i=floor(p), f=fract(p);
  f=f*f*(3.-2.*f);
  return mix(mix(hashSky(i),hashSky(i+vec2(1,0)),f.x),
             mix(hashSky(i+vec2(0,1)),hashSky(i+vec2(1,1)),f.x),f.y);
}
void main(){
  vec3 ray=normalize(vRay);
  float y=max(0.,ray.y);
  float facing=max(0.,dot(ray,sunDir));
  vec3 zenith=mix(vec3(.095,.30,.64),vec3(.048,.105,.225),twilight);
  zenith=mix(zenith,vec3(.002,.006,.024),dark);
  vec3 peach=vec3(1.32,.46,.21);
  vec3 horizon=mix(haze*1.35,peach,twilight*.68);
  vec3 sky=mix(horizon,zenith,1.-exp(-y*4.2));
  sky+=twilight*vec3(.42,.095,.055)*exp(-abs(y-.085)*12.);
  vec2 p=ray.xz/(y+.065)*1.55;
  p.y*=1.9;
  float density=0.;
  float amplitude=.51;
  for(int i=0;i<5;i++){
    density+=noiseSky(p)*amplitude;
    p=mat2(1.81,1.03,-1.03,1.81)*p+7.;
    amplitude*=.5;
  }
  float wisps=smoothstep(.44,.78,density)*smoothstep(.01,.14,y);
  vec3 cloud=mix(vec3(1.36,1.43,1.52),vec3(1.18,.56,.39),twilight);
  cloud=mix(cloud,vec3(.035,.045,.08),dark);
  sky=mix(sky,cloud,wisps*.61);
  sky+=(1.-dark)*vec3(1.,.61,.32)*(pow(facing,12.)*.7+pow(facing,160.)*1.75+smoothstep(.99992,.99999,facing)*4.);
  if(dark>.1 && y>.04) {
    vec2 stars=ray.xz/(y+1.)*370.;
    float star=step(.997, hashSky(floor(stars)))*(1.-smoothstep(.0,.34,length(fract(stars)-.5)));
    sky+=star*dark*smoothstep(.04,.38,y)*.45;
  }
  sky=mix(haze,sky,smoothstep(-.035,.045,ray.y));
  gl_FragColor=vec4(sky,1.);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}
`

export function Atmosphere({ preset }) {
  const material = useRef(null)
  const uniforms = useMemo(
    () => ({
      sunDir: { value: new THREE.Vector3() },
      haze: { value: new THREE.Color() },
      twilight: { value: 0 },
      dark: { value: 0 }
    }),
    []
  )
  useLayoutEffect(() => {
    const u = material.current.uniforms
    u.sunDir.value.copy(preset.sky.sun)
    u.haze.value.set(preset.fog)
    u.twilight.value =
      THREE.MathUtils.smoothstep(preset.elevation, -7, 0) *
      (1 - THREE.MathUtils.smoothstep(preset.elevation, 1, 14))
    u.dark.value = 1 - THREE.MathUtils.smoothstep(preset.elevation, -8, 0)
  }, [preset])
  return (
    <mesh frustumCulled={false} renderOrder={900}>
      <sphereGeometry args={[1000, 32, 16]} />
      <shaderMaterial
        ref={material}
        side={THREE.BackSide}
        depthWrite={false}
        vertexShader={vertexShader}
        fragmentShader={fragmentShader}
        uniforms={uniforms}
      />
    </mesh>
  )
}
