import { useRef, useState } from 'react'
import { FiArrowUpRight, FiChevronLeft, FiChevronRight, FiImage, FiX } from 'react-icons/fi'
import front from '../../../../assets/banner/bannerOk.png'
import pool from '../../../../assets/section-six/piletaOk.png'
import grill from '../../../../assets/section-six/quincho.png'
import offices from '../../../../assets/section-six/frenteTwoOk.png'
import living from '../../../../assets/section-six/livingok.jpg'

// Se cargan al abrir cada vista. Son referencias del proyecto, no fotos de obra.
const scenes = [
  {
    view: 'frente',
    title: 'Pueyrredón',
    src: front,
    detail: 'Balcones de hormigón visto y aberturas de aluminio anodizado.'
  },
  {
    view: 'balcones',
    title: 'Balcones',
    src: '/characteristics/balcony.jpg',
    detail: 'Barandas metálicas en los niveles superiores. Cada unidad cuenta con balcón propio.'
  },
  { view: 'terraza', title: 'Solárium', src: pool, detail: 'Pileta de 8,70 × 3 m en el piso 16.' },
  {
    view: 'quincho',
    title: 'Quincho',
    src: grill,
    detail: 'En el piso 16, con salida a la terraza del contrafrente.'
  },
  {
    view: 'contrafrente',
    title: 'Oficinas',
    src: offices,
    detail: 'Acceso independiente por Ángelo de Peredo.'
  },
  {
    view: 'interior',
    title: 'Interior',
    src: '/edificio-3d/interior.mp4',
    detail:
      'Recorrido ilustrativo de una unidad. Pisos símil madera y aberturas de aluminio anodizado.'
  }
]

export function ProjectGallery({ view, onView }) {
  const ref = useRef(null)
  const touch = useRef(null)
  const [index, setIndex] = useState(null)
  const scene = scenes[index]
  const step = (delta) => setIndex((i) => (i + delta + scenes.length) % scenes.length)
  function open() {
    setIndex(
      Math.max(
        0,
        scenes.findIndex((s) => s.view === view)
      )
    )
    ref.current.showModal()
  }
  return (
    <>
      <button type="button" aria-haspopup="dialog" className="vivra-gallery-trigger" onClick={open}>
        <FiImage aria-hidden /> <span>Ver renders</span>
      </button>
      <dialog
        ref={ref}
        className="vivra-gallery"
        onClose={() => setIndex(null)}
        aria-label="Renders de VIVRA"
        onKeyDown={(e) => {
          if (e.target.tagName === 'VIDEO') return
          if (e.key === 'ArrowLeft') step(-1)
          if (e.key === 'ArrowRight') step(1)
        }}
      >
        {scene && (
          <>
            <div className="vivra-gallery-head">
              <span>VIVRA &nbsp; / &nbsp; GÜEMES</span>
              <span>
                0{index + 1} &nbsp; / &nbsp; 0{scenes.length}
              </span>
              <button type="button" aria-label="Cerrar renders" onClick={() => ref.current.close()}>
                <FiX />
              </button>
            </div>
            <div className="vivra-gallery-stage">
              {scene.view === 'interior' ? (
                <video
                  controls
                  muted
                  playsInline
                  autoPlay={!window.matchMedia('(prefers-reduced-motion: reduce)').matches}
                  aria-label="Recorrido interior ilustrativo"
                  poster={living}
                  src={scene.src}
                />
              ) : (
                <img
                  key={scene.src}
                  src={scene.src}
                  alt={'Render del proyecto · ' + scene.title}
                  onTouchStart={(e) => {
                    touch.current = e.touches[0].clientX
                  }}
                  onTouchEnd={(e) => {
                    const dx = e.changedTouches[0].clientX - touch.current
                    if (Math.abs(dx) > 50) step(dx < 0 ? 1 : -1)
                  }}
                />
              )}
            </div>
            <div className="vivra-gallery-foot">
              <div aria-live="polite">
                <h2>{scene.title}</h2>
                <span>{scene.detail}</span>
              </div>
              {scene.view !== 'interior' && (
                <button
                  className="vivra-return"
                  type="button"
                  onClick={() => {
                    ref.current.close()
                    onView(scene.view)
                  }}
                >
                  Ver en 3D <FiArrowUpRight aria-hidden />
                </button>
              )}
              <button type="button" aria-label="Render anterior" onClick={() => step(-1)}>
                <FiChevronLeft />
              </button>
              <button type="button" aria-label="Render siguiente" onClick={() => step(1)}>
                <FiChevronRight />
              </button>
            </div>
          </>
        )}
      </dialog>
    </>
  )
}
