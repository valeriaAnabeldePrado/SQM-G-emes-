import { useProgress } from '@react-three/drei'
import { FiChevronsDown, FiLayers } from 'react-icons/fi'
import { Link } from 'react-router-dom'
import { STATUS } from '../interiors/status'
import { getFloor } from '../interiors/catalog'
import { FloorPicker } from './FloorPicker'
import { GestureGuide } from './GestureGuide'
import { UnitPanel } from './UnitPanel'
import { ProjectGallery } from './ProjectGallery'
import { UnitBrowser } from './UnitBrowser'
import './overlay.css'

const VIEWS = [
  { id: 'general', label: 'General' },
  { id: 'frente', label: 'Frente' },
  { id: 'terraza', label: 'Terraza' },
  { id: 'contrafrente', label: 'Oficinas' },
  { id: 'aerea', label: 'Aérea' }
]

/**
 * Aviso de carga del cielo y texturas al cambiar de momento del día (la carga
 * inicial la cubre LoadingScreen). Las plantas se precargan en segundo plano
 * sin trabar nada: esas no se avisan.
 */
function Loading() {
  const { active, progress, item } = useProgress()
  if (!active || item?.includes('/planos/')) return null
  return (
    <span className="pointer-events-none absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 rounded-full bg-white/85 px-4 py-2 text-xs text-darck shadow-sm backdrop-blur-md">
      Cargando modelo… {Math.round(progress)}%
    </span>
  )
}

/**
 * Barra del piso abierto: nombre, referencias de color y salida. Va abajo, sobre
 * el selector de pisos (celulares) o sobre "Generar entorno" (escritorio):
 * arriba quedaba encima de las unidades de la planta.
 */
function FloorBar({ floor, onExit }) {
  const { label } = getFloor(floor)
  return (
    <div className="vivra-floorbar edificio-fade-in pointer-events-auto absolute bottom-[15.25rem] left-1/2 flex -translate-x-1/2 items-center gap-3 whitespace-nowrap rounded-full bg-white/90 py-1.5 pl-4 pr-1.5 shadow-sm backdrop-blur-md md:bottom-[8.75rem]">
      <span className="whitespace-nowrap text-sm font-medium text-darck">{label}</span>
      <span className="hidden items-center gap-3 text-[11px] text-darck/70 sm:flex">
        {[STATUS.disponible, STATUS.vendida].map(({ color, label: text }) => (
          <span key={text} className="flex items-center gap-1">
            <span className="h-2.5 w-2.5 rounded-full" style={{ background: color }} />
            {text}
          </span>
        ))}
      </span>
      <button
        type="button"
        onClick={onExit}
        className="whitespace-nowrap rounded-full bg-darck px-3 py-1.5 text-xs text-white"
      >
        Ver edificio completo
      </button>
    </div>
  )
}

export function Overlay({
  view,
  onView,
  floor,
  onFloor,
  onHoverFloor,
  unit,
  onUnit,
  onOpenUnit,
  availability,
  lowContext,
  onToggleLowContext,
  planTurn,
  guide = false
}) {
  return (
    <>
      <Loading />
      {guide && floor == null ? <GestureGuide /> : null}
      <div className="vivra-shade" aria-hidden />
      <header className="vivra-header">
        <div className="vivra-brand">
          <Link to="/">← Volver al inicio</Link>
          <h1>
            VIVRA <span>Güemes</span>
          </h1>
          <span>Av. Pueyrredón 377 · Córdoba</span>
          {floor == null && (
            <>
              <UnitBrowser availability={availability} onFloor={onFloor} onUnit={onOpenUnit} />
              <ProjectGallery view={view} onView={onView} />
            </>
          )}
        </div>
      </header>

      <FloorPicker
        floor={floor}
        onFloor={onFloor}
        onHover={onHoverFloor}
        availability={availability}
      />
      {floor == null ? null : <FloorBar floor={floor} onExit={() => onFloor(null)} />}
      <UnitPanel
        key={unit ? `${unit.floor}-${unit.letter}` : 'none'}
        unit={unit}
        availability={availability}
        planTurn={planTurn}
        onClose={() => onUnit(null)}
      />

      <nav
        aria-label="Vistas del edificio"
        className="vivra-nav absolute bottom-36 left-1/2 flex -translate-x-1/2 gap-1 rounded-full bg-white/80 p-1 shadow-sm backdrop-blur-md md:bottom-8"
      >
        {VIEWS.map(({ id, label }) => (
          <button
            key={id}
            type="button"
            onClick={() => onView(id)}
            aria-pressed={view === id}
            className={`rounded-full px-3 py-1.5 text-xs transition-colors md:px-4 md:text-sm ${
              view === id ? 'bg-darck text-white' : 'text-darck hover:bg-darck/10'
            }`}
          >
            {label}
          </button>
        ))}
      </nav>

      <div className="vivra-actions">
        <button type="button" onClick={onToggleLowContext} aria-pressed={!lowContext}>
          {lowContext ? <FiLayers aria-hidden /> : <FiChevronsDown aria-hidden />}
          {lowContext ? 'Ver barrio' : 'Destacar VIVRA'}
        </button>
        <button type="button" onClick={() => onView('general')}>
          Restablecer vista
        </button>
      </div>

      {/* span y no p: App.css fija el tamaño de todos los <p> */}
      <span className="vivra-credit pointer-events-none absolute bottom-3 left-3 max-w-[55vw] text-[10px] leading-tight md:max-w-none text-darck/60">
        Modelo aproximado según planos y renders · © OpenStreetMap contributors
      </span>
    </>
  )
}
