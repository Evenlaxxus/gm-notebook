import { useRef, useState, type PointerEvent as ReactPointerEvent } from 'react'
import type { NotebookCounter } from '../../domain/model'
import { parseCounterExpression } from './counterExpression'
import './CounterOverlay.scss'

type CounterOverlayProps = {
  counters: NotebookCounter[]
  onUpdate: (counterId: string, update: (counter: NotebookCounter) => NotebookCounter) => void
  onRemove: (counterId: string) => void
}

type DragState = {
  counterId: string
  pointerId: number
  offsetX: number
  offsetY: number
  width: number
  height: number
  x: number
  y: number
}

type DragPreview = { counterId: string; x: number; y: number }

const COUNTER_WIDTH = 240

function CounterCard({
  counter,
  position,
  onUpdate,
  onRemove,
  onDragStart,
  onDragMove,
  onDragEnd,
}: {
  counter: NotebookCounter
  position: { x: number; y: number }
  onUpdate: CounterOverlayProps['onUpdate']
  onRemove: CounterOverlayProps['onRemove']
  onDragStart: (event: ReactPointerEvent<HTMLButtonElement>, counter: NotebookCounter) => void
  onDragMove: (event: ReactPointerEvent<HTMLButtonElement>) => void
  onDragEnd: (event: ReactPointerEvent<HTMLButtonElement>) => void
}) {
  const [nameDraft, setNameDraft] = useState(counter.name)
  const [expression, setExpression] = useState(String(counter.value))
  const [nameError, setNameError] = useState('')
  const [valueError, setValueError] = useState('')

  function commitName() {
    const name = nameDraft.trim()
    if (!name) {
      setNameError('Nazwa nie moze byc pusta.')
      setNameDraft(counter.name)
      return
    }
    if (name.length > 100) {
      setNameError('Nazwa moze miec maksymalnie 100 znakow.')
      setNameDraft(counter.name)
      return
    }
    setNameError('')
    setNameDraft(name)
    onUpdate(counter.id, (current) => ({ ...current, name }))
  }

  function commitExpression(): number | null {
    const value = parseCounterExpression(expression)
    if (value === null) {
      setValueError('Wpisz liczbe lub proste wyrazenie + i -.')
      return null
    }
    setExpression(String(value))
    setValueError('')
    onUpdate(counter.id, (current) => ({ ...current, value }))
    return value
  }

  function adjustValue(amount: number) {
    const currentValue = commitExpression()
    if (currentValue === null) return
    const value = currentValue + amount
    if (!Number.isFinite(value)) {
      setValueError('Wynik jest poza zakresem.')
      return
    }
    setExpression(String(value))
    onUpdate(counter.id, (current) => ({ ...current, value }))
  }

  return (
    <section
      className="counter-overlay__card"
      aria-label={`Licznik: ${counter.name}`}
      style={{ left: `${position.x}px`, top: `${position.y}px` }}
    >
      <header className="counter-overlay__header">
        <button
          className="counter-overlay__drag"
          type="button"
          aria-label={`Przesun licznik ${counter.name}`}
          title="Przeciagnij licznik"
          onPointerDown={(event) => onDragStart(event, counter)}
          onPointerMove={onDragMove}
          onPointerUp={onDragEnd}
          onPointerCancel={onDragEnd}
          onLostPointerCapture={onDragEnd}
        >
          <span aria-hidden="true">⠿</span>
        </button>
        <label className="counter-overlay__name-label">
          <span className="counter-overlay__visually-hidden">Nazwa licznika</span>
          <input
            className="counter-overlay__name"
            type="text"
            maxLength={100}
            value={nameDraft}
            onChange={(event) => {
              setNameDraft(event.target.value)
              setNameError('')
            }}
            onBlur={commitName}
            onKeyDown={(event) => {
              if (event.key === 'Enter') event.currentTarget.blur()
            }}
          />
        </label>
        <button
          className="counter-overlay__remove"
          type="button"
          aria-label={`Usun licznik ${counter.name}`}
          title="Usun licznik"
          onClick={() => onRemove(counter.id)}
        >
          ×
        </button>
      </header>
      {nameError && <p className="counter-overlay__error" role="alert">{nameError}</p>}
      <div className="counter-overlay__controls">
        <button type="button" onClick={() => adjustValue(-1)} aria-label={`Odejmij 1: ${counter.name}`}>-1</button>
        <input
          className="counter-overlay__value"
          type="text"
          inputMode="decimal"
          aria-label={`Wartosc licznika ${counter.name}`}
          value={expression}
          onChange={(event) => {
            setExpression(event.target.value)
            setValueError('')
          }}
          onKeyDown={(event) => {
            if (event.key === 'Enter') {
              event.preventDefault()
              commitExpression()
            }
          }}
        />
        <button type="button" onClick={() => adjustValue(1)} aria-label={`Dodaj 1: ${counter.name}`}>+1</button>
      </div>
      {valueError && <p className="counter-overlay__error" role="alert">{valueError}</p>}
    </section>
  )
}

export default function CounterOverlay({ counters, onUpdate, onRemove }: CounterOverlayProps) {
  const dragRef = useRef<DragState | null>(null)
  const [dragPreview, setDragPreview] = useState<DragPreview | null>(null)

  function startDrag(event: ReactPointerEvent<HTMLButtonElement>, counter: NotebookCounter) {
    event.preventDefault()
    const card = event.currentTarget.closest('.counter-overlay__card')
    if (!(card instanceof HTMLElement)) return
    const bounds = card.getBoundingClientRect()
    dragRef.current = {
      counterId: counter.id,
      pointerId: event.pointerId,
      offsetX: event.clientX - bounds.left,
      offsetY: event.clientY - bounds.top,
      width: bounds.width,
      height: bounds.height,
      x: counter.x,
      y: counter.y,
    }
    event.currentTarget.setPointerCapture(event.pointerId)
  }

  function moveDrag(event: ReactPointerEvent<HTMLButtonElement>) {
    const drag = dragRef.current
    if (!drag || drag.pointerId !== event.pointerId) return
    drag.x = Math.max(0, Math.min(window.innerWidth - drag.width, event.clientX - drag.offsetX))
    drag.y = Math.max(0, Math.min(window.innerHeight - drag.height, event.clientY - drag.offsetY))
    setDragPreview({ counterId: drag.counterId, x: drag.x, y: drag.y })
  }

  function finishDrag(event: ReactPointerEvent<HTMLButtonElement>) {
    const drag = dragRef.current
    if (!drag || drag.pointerId !== event.pointerId) return
    dragRef.current = null
    setDragPreview(null)
    onUpdate(drag.counterId, (counter) => ({ ...counter, x: drag.x, y: drag.y }))
  }

  return (
    <div className="counter-overlay" aria-label="Liczniki notatnika">
      {counters.map((counter) => {
        const preview = dragPreview?.counterId === counter.id ? dragPreview : null
        const x = preview?.x ?? Math.min(counter.x, Math.max(0, window.innerWidth - COUNTER_WIDTH))
        const y = preview?.y ?? Math.min(counter.y, Math.max(0, window.innerHeight - 160))
        return (
          <CounterCard
            key={counter.id}
            counter={counter}
            position={{ x, y }}
            onUpdate={onUpdate}
            onRemove={onRemove}
            onDragStart={startDrag}
            onDragMove={moveDrag}
            onDragEnd={finishDrag}
          />
        )
      })}
    </div>
  )
}
