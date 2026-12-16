import { useRef, useState } from 'react'
import { FiArrowRight, FiChevronRight, FiX } from 'react-icons/fi'
import { floorCatalog, TOWER_FLOORS, OFFICE_FLOORS } from '../interiors/catalog'

const levels = [...TOWER_FLOORS].reverse().filter((f) => !f.amenities && !f.duplexUpper)
levels.push(OFFICE_FLOORS[0]) // Las oficinas se comercializan en bloque.

const m2 = (value) => `${value.toLocaleString('es-AR', { maximumFractionDigits: 1 })} m²`

/** Una fila por unidad disponible (las oficinas, una sola: se venden en bloque). */
function availableUnits(availability) {
  return levels.flatMap((floor) => {
    const units = floorCatalog(floor.id)
      .units.filter((u) => availability?.[u.sheet]?.disponible)
      .sort((a, b) => a.letter.localeCompare(b.letter))
    return (floor.building === 'oficinas' ? units.slice(0, 1) : units).map((unit) => ({
      floor,
      unit,
      data: availability[unit.sheet]
    }))
  })
}

export function UnitBrowser({ availability, onFloor, onUnit }) {
  const dialog = useRef(null)
  const [type, setType] = useState(null)
  const known = availability && Object.keys(availability).length > 0
  const units = known ? availableUnits(availability) : []
  const types = [...new Set(units.map((u) => u.data.tipo).filter(Boolean))].sort()
  const shown = type ? units.filter((u) => u.data.tipo === type) : units
  const close = () => dialog.current.close()
  return (
    <>
      <button
        type="button"
        className="vivra-cta"
        aria-haspopup="dialog"
        onClick={() => dialog.current.showModal()}
      >
        Ver unidades <FiArrowRight aria-hidden />
      </button>
      <dialog className="vivra-units" ref={dialog} aria-labelledby="vivra-units-heading">
        <div className="flex items-center justify-between gap-4">
          <h2 id="vivra-units-heading" className="font-coco text-2xl">
            {known ? 'Unidades disponibles' : 'Explorá los pisos'}
          </h2>
          <button
            type="button"
            aria-label="Cerrar unidades"
            onClick={close}
            className="rounded-full bg-black/5 p-2"
          >
            <FiX />
          </button>
        </div>
        <span className="mb-4 mt-2 block text-sm text-black/65">
          {!availability
            ? 'Consultando disponibilidad…'
            : !known
              ? 'Disponibilidad a confirmar. Podés recorrer las plantas.'
              : units.length
                ? 'Elegí una unidad para verla en 3D.'
                : 'No hay unidades disponibles en este momento.'}
        </span>
        {types.length > 1 && (
          <div role="group" aria-label="Filtrar por tipo" className="mb-3 flex flex-wrap gap-2">
            {[null, ...types].map((option) => (
              <button
                key={option ?? 'todas'}
                type="button"
                aria-pressed={type === option}
                onClick={() => setType(option)}
                className={`rounded-full border px-3 py-1.5 text-xs ${
                  type === option ? 'border-darck bg-darck text-white' : 'border-black/15'
                }`}
              >
                {option ?? `Todas (${units.length})`}
              </button>
            ))}
          </div>
        )}
        <div className="min-h-0 overflow-y-auto">
          {shown.map(({ floor, unit, data }) => (
            <button
              key={unit.sheet}
              type="button"
              className="flex w-full items-center gap-3 border-t border-black/10 py-3 text-left hover:bg-black/5"
              onClick={() => {
                close()
                onUnit(floor.id, unit)
              }}
            >
              <span className="mr-auto">
                <strong className="block font-medium">
                  {floor.building === 'oficinas'
                    ? 'Oficinas · bloque completo'
                    : `${floor.label} · ${unit.letter}`}
                </strong>
                <span className="block text-xs text-black/60">
                  {[data.tipo, data.orientacion].filter(Boolean).join(' · ')}
                </span>
              </span>
              {data.m2 > 0 && <span className="text-sm text-[#8c412e]">{m2(data.m2)}</span>}
              <FiChevronRight aria-hidden />
            </button>
          ))}
          {!known &&
            availability &&
            levels.map((floor) => (
              <button
                key={floor.id}
                type="button"
                className="flex w-full items-center gap-3 border-t border-black/10 py-4 text-left hover:bg-black/5"
                onClick={() => {
                  close()
                  onFloor(floor.id)
                }}
              >
                <strong className="mr-auto font-medium">
                  {floor.building === 'oficinas' ? 'Oficinas' : floor.label}
                </strong>
                <FiChevronRight aria-hidden />
              </button>
            ))}
        </div>
      </dialog>
    </>
  )
}
