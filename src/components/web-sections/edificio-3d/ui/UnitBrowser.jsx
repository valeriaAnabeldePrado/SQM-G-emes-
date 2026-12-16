import { useRef } from 'react'
import { FiArrowRight, FiChevronRight, FiX } from 'react-icons/fi'
import { floorCatalog, TOWER_FLOORS, OFFICE_FLOORS } from '../interiors/catalog'

const levels = [...TOWER_FLOORS].reverse().filter((f) => !f.amenities && !f.duplexUpper)
levels.push(OFFICE_FLOORS[0]) // Las oficinas se comercializan en bloque.

export function UnitBrowser({ availability, onFloor }) {
  const dialog = useRef(null)
  const known = availability && Object.keys(availability).length > 0
  const rows = levels
    .map((f) => {
      const { units } = floorCatalog(f.id)
      const available = units
        .filter((u) => availability?.[u.sheet]?.disponible)
        .sort((a, b) => a.letter.localeCompare(b.letter))
      return { floor: f, available }
    })
    .filter((row) => !known || row.available.length)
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
            onClick={() => dialog.current.close()}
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
              : rows.length
                ? 'Elegí un piso para ver la distribución en 3D.'
                : 'No hay unidades disponibles en este momento.'}
        </span>
        <div className="min-h-0 overflow-y-auto">
          {rows.map(({ floor, available }) => (
            <button
              key={floor.id}
              type="button"
              className="flex w-full items-center gap-3 border-t border-black/10 py-4 text-left hover:bg-black/5"
              onClick={() => {
                dialog.current.close()
                onFloor(floor.id)
              }}
            >
              <strong className="mr-auto font-medium">
                {floor.building === 'oficinas' ? 'Oficinas' : floor.label}
              </strong>
              {known && (
                <span className="text-sm text-[#8c412e]">
                  {floor.building === 'oficinas'
                    ? 'Bloque completo'
                    : available.map((u) => u.letter).join(' · ')}
                </span>
              )}
              <FiChevronRight aria-hidden />
            </button>
          ))}
        </div>
      </dialog>
    </>
  )
}
