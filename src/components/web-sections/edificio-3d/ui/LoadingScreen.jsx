import { useEffect, useRef, useState } from 'react'

// El JS de la escena es ~1/5 de lo que se descarga (texturas y cielo son el resto)
export const CODE_SHARE = 20

// Lo mostrado no retrocede entre la pantalla de la ruta y la de la escena
let shown = 0

/**
 * Pantalla de carga con porcentaje. Sin `progress` es la fase del código (el
 * chunk de la escena no informa avance): la barra se acerca de a poco a
 * CODE_SHARE. Con `progress` (0-100) muestra ese valor; `done` la desvanece.
 */
export function LoadingScreen({ progress, done = false }) {
  const [value, setValue] = useState(shown)
  const [gone, setGone] = useState(false)
  const target = useRef(progress)
  target.current = progress

  useEffect(() => {
    if (done) return
    let frame
    const tick = () => {
      const goal = target.current ?? CODE_SHARE * 0.95
      // Se acerca al objetivo suave; en la fase de código, cada vez más lento
      const step = target.current == null ? 0.015 : 0.12
      shown = Math.max(shown, shown + (goal - shown) * step)
      setValue(shown)
      frame = requestAnimationFrame(tick)
    }
    frame = requestAnimationFrame(tick)
    return () => cancelAnimationFrame(frame)
  }, [done])

  useEffect(() => {
    if (!done) return
    shown = 100
    setValue(100)
    const timer = setTimeout(() => {
      setGone(true)
      shown = 0 // la próxima visita a la página arranca de cero
    }, 600)
    return () => clearTimeout(timer)
  }, [done])

  if (gone) return null
  const percent = Math.min(100, Math.round(value))
  return (
    <div
      role="progressbar"
      aria-label="Cargando el modelo 3D"
      aria-valuemin={0}
      aria-valuemax={100}
      aria-valuenow={percent}
      className={`absolute inset-0 z-[60] flex flex-col items-center justify-center bg-[#1e2529] text-[#fff9ef] transition-opacity duration-500 ${
        done ? 'pointer-events-none opacity-0' : 'opacity-100'
      }`}
    >
      <span className="mb-5 text-[10px] uppercase tracking-[.35em] opacity-75">
        Av. Pueyrredón 377
      </span>
      <span className="text-4xl tracking-tight md:text-5xl">
        VIVRA <i style={{ fontFamily: 'Georgia,serif' }}>Güemes</i>
      </span>
      <span className="mt-6 text-xs opacity-75">Preparando el recorrido</span>
      <div className="mt-4 h-[2px] w-56 overflow-hidden rounded-full bg-white/15">
        <div
          className="h-full rounded-full bg-[#edbfa0]"
          style={{ width: `${percent}%`, transition: 'width 120ms linear' }}
        />
      </div>
      <span className="mt-2 text-xs tabular-nums opacity-75">{percent}%</span>
    </div>
  )
}
