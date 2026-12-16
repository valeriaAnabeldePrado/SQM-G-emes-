import { useCallback, useEffect, useRef, useState } from 'react'
import { Canvas } from '@react-three/fiber'
import { useProgress } from '@react-three/drei'
import { useAvailability } from './interiors/useAvailability'
import { QUALITY_TIERS, initialQuality } from './scene/quality'
import { Scene } from './scene/Scene'
import { ENTRY_VIEW } from './scene/views'
import { Fallback } from './ui/Fallback'
import { CODE_SHARE, LoadingScreen } from './ui/LoadingScreen'
import { Overlay } from './ui/Overlay'

/** WebGL 2 está en Chrome, Edge, Firefox y Safari 15+; sin él no hay post-procesado. */
function supportsWebGL2() {
  try {
    return Boolean(document.createElement('canvas').getContext('webgl2'))
  } catch {
    return false
  }
}

// Luz fija: sol de la mañana sobre la fachada, el lateral en sombra. La fecha
// también es fija para que no cambie con la estación. `?hora=17.5` para probar otra.
const LIGHT_DATE = new Date(2026, 11, 15)
const LIGHT_HOUR = Number.parseFloat(new URLSearchParams(window.location.search).get('hora')) || 10

const GUIDE_SECONDS = 4

/** Reconstrucción 3D procedural del edificio (ruta /edificio-3d). */
export default function Edificio3D() {
  const rig = useRef(null)
  const [view, setView] = useState(ENTRY_VIEW)
  const [isMobile] = useState(() => window.innerWidth < 768)
  const [quality, setQuality] = useState(initialQuality)
  // Equipo sin aceleración o que ni en calidad mínima mueve la escena
  const [tooSlow, setTooSlow] = useState(() => quality.software)
  const showAnyway = useCallback(() => {
    setQuality({ tier: 0, forced: true, software: false })
    setTooSlow(false)
  }, [])
  const [webgl] = useState(supportsWebGL2)
  const [contextLost, setContextLost] = useState(false)
  // Piso abierto (todo lo de arriba se recorta) y unidad elegida en su planta
  const [floor, setFloor] = useState(null)
  const [unit, setUnit] = useState(null)
  const [hoverFloor, setHoverFloor] = useState(null)
  // Entorno bajo: se arranca con los edificios de alrededor bajos (VIVRA a la
  // vista) y "Generar entorno" los levanta a su altura real
  const [lowContext, setLowContext] = useState(true)
  const toggleLowContext = useCallback(() => setLowContext((low) => !low), [])
  // Giro del plano de la ficha para que coincida con la vista 3D (ver CameraRig)
  const [planTurn, setPlanTurn] = useState(180)
  const availability = useAvailability()
  // Carga inicial: texturas y cielo (useProgress) hasta que la escena dibuja
  const { progress: assets } = useProgress()
  const [ready, setReady] = useState(false)
  const onReady = useCallback(() => setReady(true), [])
  const container = useRef(null)

  // Guía de gestos (girar, elegir un piso): al terminar el recorrido, hasta
  // el primer toque o GUIDE_SECONDS
  const [guide, setGuide] = useState(false)
  useEffect(() => {
    if (!guide) return
    const hide = () => setGuide(false)
    const id = setTimeout(hide, GUIDE_SECONDS * 1000)
    window.addEventListener('pointerdown', hide, true)
    window.addEventListener('wheel', hide, { capture: true, passive: true })
    window.addEventListener('keydown', hide, true)
    return () => {
      clearTimeout(id)
      window.removeEventListener('pointerdown', hide, true)
      window.removeEventListener('wheel', hide, { capture: true })
      window.removeEventListener('keydown', hide, true)
    }
  }, [guide])

  // Al entrar la cámara se aleja de la terraza a la vista aérea (ver tour.js),
  // salvo con "reducir movimiento" del sistema. Cualquier toque, rueda o tecla
  // (arrastrar, un piso, un botón) la deja quieta.
  useEffect(() => {
    if (!ready) return
    if (window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) {
      setGuide(true)
      return
    }
    rig.current?.playTour({
      onDone: (view) => {
        setView(view)
        setGuide(true)
      }
    })
    const stop = () => rig.current?.stopTour()
    window.addEventListener('pointerdown', stop, true)
    window.addEventListener('wheel', stop, { capture: true, passive: true })
    window.addEventListener('keydown', stop, true)
    return () => {
      stop()
      window.removeEventListener('pointerdown', stop, true)
      window.removeEventListener('wheel', stop, { capture: true })
      window.removeEventListener('keydown', stop, true)
    }
  }, [ready])

  const selectUnit = useCallback((next) => {
    setUnit(next)
    if (next?.center) rig.current?.focus([next.center[0], next.center[1] + 0.5, next.center[2]])
  }, [])

  const goTo = useCallback((next) => {
    setFloor(null)
    setUnit(null)
    setView(next)
    rig.current?.goTo(next)
  }, [])

  const openFloor = useCallback(
    (n) => {
      if (n == null) return goTo('general')
      setUnit(null)
      setFloor(n)
      setView(`piso:${n}`)
      rig.current?.goTo(`piso:${n}`)
    },
    [goTo]
  )

  // Desde la lista de disponibles: abre el piso con la unidad ya elegida
  const openUnit = useCallback(
    (id, next) => {
      openFloor(id)
      setUnit({ ...next, floor: id })
    },
    [openFloor]
  )

  if (!webgl) return <Fallback reason="unsupported" />
  if (contextLost) return <Fallback reason="lost" />
  if (tooSlow) return <Fallback reason="slow" onContinue={showAnyway} />

  return (
    <div
      ref={container}
      className="vivra-viewer relative h-screen h-[100svh] w-full overflow-hidden bg-[#d6dee4]"
    >
      {import.meta.env.DEV && new URLSearchParams(window.location.search).has('medir') && (
        <output
          className="pointer-events-none absolute left-2 top-1/2 z-50 bg-black text-white"
          id="vivra-performance"
        />
      )}
      <Canvas
        // Contexto de apilado propio: las letras de las unidades (Html) quedan
        // debajo de la interfaz y no tapan las barras
        style={{ zIndex: 0 }}
        shadows
        frameloop="demand"
        dpr={[1, QUALITY_TIERS[quality.tier].dpr]}
        // Resolución reducida mientras se mueve la cámara (ver DynamicResolution)
        performance={{ min: 0.5, debounce: 300 }}
        camera={{ fov: 35, near: 0.5, far: 3000, position: [30, 40, -110] }}
        // Sin antialias nativo: el composer renderiza en su propio buffer y aplica SMAA
        gl={{ antialias: false, stencil: false, powerPreference: 'high-performance' }}
        onCreated={(state) => {
          // Si el sistema le quita la GPU a la pestaña (memoria, suspensión en
          // celulares), se ofrece recargar en lugar de dejar el lienzo en negro
          state.gl.domElement.addEventListener('webglcontextlost', (event) => {
            event.preventDefault()
            setContextLost(true)
          })
          // Acceso de depuración (draw calls, cámara) solo en desarrollo
          if (import.meta.env.DEV) window.__edificio3d = state
        }}
      >
        <Scene
          rigRef={rig}
          isMobile={isMobile}
          quality={quality}
          onTooSlow={() => setTooSlow(true)}
          onReady={onReady}
          date={LIGHT_DATE}
          hour={LIGHT_HOUR}
          floor={floor}
          hoverFloor={hoverFloor}
          onHoverFloor={setHoverFloor}
          onOpenFloor={openFloor}
          availability={availability}
          selectedUnit={unit}
          onSelectUnit={selectUnit}
          lowContext={lowContext}
          onPlanTurn={setPlanTurn}
        />
      </Canvas>
      <Overlay
        view={view}
        onView={goTo}
        floor={floor}
        onFloor={openFloor}
        onHoverFloor={setHoverFloor}
        unit={unit}
        onUnit={setUnit}
        onOpenUnit={openUnit}
        availability={availability}
        lowContext={lowContext}
        onToggleLowContext={toggleLowContext}
        planTurn={planTurn}
        guide={guide}
      />
      <LoadingScreen
        progress={Math.min(99, CODE_SHARE + ((100 - CODE_SHARE) * assets) / 100)}
        done={ready}
      />
    </div>
  )
}
