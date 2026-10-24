import { useRef, useState, type ChangeEvent, type DragEvent, type KeyboardEvent as ReactKeyboardEvent, type PointerEvent as ReactPointerEvent, type RefObject } from 'react'
import type { NoteBlock } from '../../domain/model'
import TextBlockEditor from './TextBlockEditor'
import { hasTextBlockOverlap } from './textBlockLayout'
import './NoteEditor.scss'

type NoteEditorProps = {
  title: string
  onRename: (name: string) => string | null
  updatedAt: string
  blocks: NoteBlock[]
  imageUrls: Record<string, string>
  editorMessage: string
  imageInputRef: RefObject<HTMLInputElement | null>
  onAddText: () => void
  onAddImage: (event: ChangeEvent<HTMLInputElement>) => void
  onUpdateBlock: (blockId: string, update: (block: NoteBlock) => NoteBlock) => void
  onMoveBlock: (event: DragEvent<HTMLDivElement>) => void
  onRemoveBlock: (blockId: string) => void
}

type BlockDragPreview = {
  blockId: string
  x: number
  y: number
  width: number
  height: number
  valid: boolean
}

export default function NoteEditor({
  title,
  onRename,
  updatedAt,
  blocks,
  imageUrls,
  editorMessage,
  imageInputRef,
  onAddText,
  onAddImage,
  onUpdateBlock,
  onMoveBlock,
  onRemoveBlock,
}: NoteEditorProps) {
  const [isRenaming, setIsRenaming] = useState(false)
  const [draftTitle, setDraftTitle] = useState(title)
  const [renameError, setRenameError] = useState('')
  const [dragPreview, setDragPreview] = useState<BlockDragPreview | null>(null)
  const titleInputRef = useRef<HTMLInputElement>(null)
  const cancelRenameRef = useRef(false)
  const blockDragRef = useRef<{ blockId: string; offsetX: number; offsetY: number; height: number } | null>(null)
  const imageResizeRef = useRef<{ pointerId: number; clientX: number; width: number; x: number; canvasWidth: number } | null>(null)
  const textResizeRef = useRef<{ pointerId: number; clientX: number; clientY: number; width: number; height: number; x: number; canvasWidth: number } | null>(null)

  function startRenaming() {
    setDraftTitle(title)
    setRenameError('')
    setIsRenaming(true)
  }

  function finishRenaming() {
    if (cancelRenameRef.current) {
      cancelRenameRef.current = false
      return
    }
    const error = onRename(draftTitle)
    if (error) {
      setRenameError(error)
      window.requestAnimationFrame(() => titleInputRef.current?.focus())
      return
    }
    setRenameError('')
    setIsRenaming(false)
  }

  function cancelRenaming() {
    cancelRenameRef.current = true
    setDraftTitle(title)
    setRenameError('')
    setIsRenaming(false)
    titleInputRef.current?.blur()
  }

  function startTextResize(event: ReactPointerEvent<HTMLButtonElement>, block: Extract<NoteBlock, { type: 'text' }>) {
    event.preventDefault()
    event.stopPropagation()
    const canvas = event.currentTarget.closest('.note-editor__canvas')
    const blockElement = event.currentTarget.closest('.note-editor__block')
    const canvasWidth = canvas?.getBoundingClientRect().width ?? 0
    const blockHeight = blockElement?.querySelector('.note-editor__prose')?.getBoundingClientRect().height ?? 0
    if (canvasWidth === 0 || blockHeight === 0) return
    textResizeRef.current = {
      pointerId: event.pointerId,
      clientX: event.clientX,
      clientY: event.clientY,
      width: block.width ?? 82,
      height: block.height ?? blockHeight,
      x: block.x ?? 8,
      canvasWidth,
    }
    event.currentTarget.setPointerCapture(event.pointerId)
  }

  function resizeText(event: ReactPointerEvent<HTMLButtonElement>, blockId: string) {
    const resize = textResizeRef.current
    if (!resize || resize.pointerId !== event.pointerId) return
    const minWidth = Math.min((180 / resize.canvasWidth) * 100, 100 - resize.x)
    const width = Math.max(minWidth, Math.min(100 - resize.x, resize.width + ((event.clientX - resize.clientX) / resize.canvasWidth) * 100))
    const height = Math.max(106, resize.height + event.clientY - resize.clientY)
    onUpdateBlock(blockId, (current) => current.type === 'text' ? { ...current, width, height } : current)
  }

  function finishTextResize(event: ReactPointerEvent<HTMLButtonElement>) {
    if (textResizeRef.current?.pointerId === event.pointerId) textResizeRef.current = null
  }

  function resizeTextWithKeyboard(event: ReactKeyboardEvent<HTMLButtonElement>, block: Extract<NoteBlock, { type: 'text' }>) {
    if (!['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown'].includes(event.key)) return
    event.preventDefault()
    event.stopPropagation()
    const canvasWidth = event.currentTarget.closest('.note-editor__canvas')?.getBoundingClientRect().width ?? 0
    const blockHeight = event.currentTarget.closest('.note-editor__block')?.querySelector('.note-editor__prose')?.getBoundingClientRect().height ?? 106
    if (canvasWidth === 0) return
    const step = event.shiftKey ? 10 : 2
    const minWidth = Math.min((180 / canvasWidth) * 100, 100 - (block.x ?? 8))
    const width = Math.max(minWidth, Math.min(100 - (block.x ?? 8), (block.width ?? 82) + (event.key === 'ArrowRight' ? step : event.key === 'ArrowLeft' ? -step : 0)))
    const heightStep = event.shiftKey ? 50 : 20
    const height = Math.max(106, (block.height ?? blockHeight) + (event.key === 'ArrowDown' ? heightStep : event.key === 'ArrowUp' ? -heightStep : 0))
    onUpdateBlock(block.id, (current) => current.type === 'text' ? { ...current, width, height } : current)
  }

  function startImageResize(event: ReactPointerEvent<HTMLButtonElement>, block: Extract<NoteBlock, { type: 'image' }>) {
    event.preventDefault()
    event.stopPropagation()
    const canvasWidth = event.currentTarget.closest('.note-editor__canvas')?.getBoundingClientRect().width ?? 0
    if (canvasWidth === 0) return
    imageResizeRef.current = {
      pointerId: event.pointerId,
      clientX: event.clientX,
      width: block.width,
      x: block.x ?? 8,
      canvasWidth,
    }
    event.currentTarget.setPointerCapture(event.pointerId)
  }

  function resizeImage(event: ReactPointerEvent<HTMLButtonElement>, blockId: string) {
    const resize = imageResizeRef.current
    if (!resize || resize.pointerId !== event.pointerId) return
    const width = Math.max(20, Math.min(100, resize.width + ((event.clientX - resize.clientX) / resize.canvasWidth) * 100))
    onUpdateBlock(blockId, (current) => current.type === 'image'
      ? { ...current, width, x: Math.min(resize.x, 100 - width) }
      : current)
  }

  function updateDropPreview(event: DragEvent<HTMLDivElement>) {
    event.preventDefault()
    const drag = blockDragRef.current
    if (!drag) return
    const block = blocks.find((item) => item.id === drag.blockId)
    const canvasBounds = event.currentTarget.getBoundingClientRect()
    if (!block || canvasBounds.width === 0) return
    const width = block.width ?? 82
    const x = Math.max(0, Math.min(100 - width, ((event.clientX - canvasBounds.left - drag.offsetX) / canvasBounds.width) * 100))
    const y = Math.max(0, event.clientY - canvasBounds.top - drag.offsetY)
    const left = canvasBounds.left + (x / 100) * canvasBounds.width
    const top = canvasBounds.top + y
    const pixelWidth = (width / 100) * canvasBounds.width
    const valid = block.type !== 'text' || !hasTextBlockOverlap(event.currentTarget, block.id, {
      left,
      top,
      right: left + pixelWidth,
      bottom: top + drag.height,
    })
    setDragPreview({ blockId: block.id, x, y, width, height: drag.height, valid })
  }

  function finishBlockDrag() {
    blockDragRef.current = null
    setDragPreview(null)
  }

  function finishImageResize(event: ReactPointerEvent<HTMLButtonElement>) {
    if (imageResizeRef.current?.pointerId === event.pointerId) imageResizeRef.current = null
  }

  return (
    <article className="note-editor">
      <div className="note-editor__kicker"><span />NOTATKA</div>
      <h1 className="note-editor__title">{isRenaming ? (
        <input
          ref={titleInputRef}
          className="note-editor__title-input"
          aria-label="Nazwa notatki"
          autoFocus
          maxLength={100}
          value={draftTitle}
          onChange={(event) => { setDraftTitle(event.target.value); setRenameError('') }}
          onBlur={finishRenaming}
          onKeyDown={(event) => {
            if (event.key === 'Enter') {
              event.preventDefault()
              event.currentTarget.blur()
            } else if (event.key === 'Escape') {
              cancelRenaming()
            }
          }}
        />
      ) : (
        <button className="note-editor__title-button" type="button" onClick={startRenaming} aria-label={`Zmien nazwe: ${title}`}>{title}</button>
      )}</h1>
      {renameError && <p className="note-editor__title-error" role="alert">{renameError}</p>}
      <div className="note-editor__metadata">Ostatnia edycja: {new Date(updatedAt).toLocaleDateString()}</div>
      <hr className="note-editor__divider" />
      <div className="note-editor__toolbar">
        <button type="button" onClick={onAddText}>+ Tekst</button>
        <button type="button" onClick={() => imageInputRef.current?.click()}>+ Obraz</button>
        <input ref={imageInputRef} className="note-editor__file-input" type="file" accept="image/*" onChange={onAddImage} />
        <span className="note-editor__status" role="status" aria-live="polite">{editorMessage}</span>
      </div>
      <div
        className="note-editor__canvas"
        onDragOver={updateDropPreview}
        onDrop={(event) => {
          onMoveBlock(event)
          finishBlockDrag()
        }}
      >
        {blocks.map((block) => (
          <section
            className={`note-editor__block note-editor__block--${block.type}${dragPreview?.blockId === block.id ? ' note-editor__block--dragging' : ''}`}
            data-block-id={block.id}
            key={block.id}
            draggable
            onDragStart={(event) => {
              if (event.target instanceof Element && event.target.closest('button')) {
                event.preventDefault()
                return
              }
              const bounds = event.currentTarget.getBoundingClientRect()
              const edge = 12
              const fromBorder = event.clientX - bounds.left <= edge
                || bounds.right - event.clientX <= edge
                || event.clientY - bounds.top <= edge
                || bounds.bottom - event.clientY <= edge
              if (!fromBorder) {
                event.preventDefault()
                return
              }
              event.dataTransfer.setData('application/x-note-block', block.id)
              event.dataTransfer.setData('application/x-note-offset-x', String(event.clientX - bounds.left))
              event.dataTransfer.setData('application/x-note-offset-y', String(event.clientY - bounds.top))
              event.dataTransfer.effectAllowed = 'move'
              blockDragRef.current = {
                blockId: block.id,
                offsetX: event.clientX - bounds.left,
                offsetY: event.clientY - bounds.top,
                height: bounds.height,
              }
              setDragPreview({
                blockId: block.id,
                x: block.x ?? 8,
                y: block.y ?? 20,
                width: block.width ?? 82,
                height: bounds.height,
                valid: true,
              })
            }}
            onDragEnd={finishBlockDrag}
            style={{ left: `${block.x ?? 8}%`, top: `${block.y ?? 20}px`, width: `${block.width ?? 82}%` }}
          >
            {block.type === 'text' ? (
              <>
                <button className="note-editor__block-remove" type="button" aria-label="Usun blok" onClick={() => onRemoveBlock(block.id)}>x</button>
                <TextBlockEditor
                  block={block}
                  onChange={(text) => onUpdateBlock(block.id, (current) => current.type === 'text'
                    ? { ...current, text, contentFormat: 'html' }
                    : current)}
                  onResizeStart={startTextResize}
                  onResize={resizeText}
                  onResizeEnd={finishTextResize}
                  onResizeKeyDown={resizeTextWithKeyboard}
                />
              </>
            ) : (
              <>
                <button className="note-editor__block-remove" type="button" aria-label="Usun blok" onClick={() => onRemoveBlock(block.id)}>x</button>
                <figure className="note-editor__figure">
                  {imageUrls[block.id] && <img className="note-editor__image" src={imageUrls[block.id]} alt={block.altText} draggable={false} />}
                  {block.caption && <figcaption className="note-editor__caption">{block.caption}</figcaption>}
                </figure>
                <button
                  className="note-editor__image-resize"
                  type="button"
                  aria-label="Zmien rozmiar obrazu"
                  title="Przeciagnij naroznik, aby zmienic rozmiar"
                  onPointerDown={(event) => startImageResize(event, block)}
                  onPointerMove={(event) => resizeImage(event, block.id)}
                  onPointerUp={finishImageResize}
                  onPointerCancel={finishImageResize}
                  onLostPointerCapture={finishImageResize}
                  onKeyDown={(event) => {
                    if (event.key !== 'ArrowLeft' && event.key !== 'ArrowRight') return
                    event.preventDefault()
                    const width = Math.max(20, Math.min(100, block.width + (event.key === 'ArrowRight' ? 2 : -2)))
                    onUpdateBlock(block.id, (current) => current.type === 'image'
                      ? { ...current, width, x: Math.min(current.x ?? 8, 100 - width) }
                      : current)
                  }}
                />
              </>
            )}
          </section>
        ))}
        {dragPreview && (
          <div
            className={`note-editor__drop-preview${dragPreview.valid ? '' : ' note-editor__drop-preview--invalid'}`}
            aria-hidden="true"
            style={{ left: `${dragPreview.x}%`, top: `${dragPreview.y}px`, width: `${dragPreview.width}%`, height: `${dragPreview.height}px` }}
          />
        )}
        {blocks.length === 0 && <p className="note-editor__empty">Dodaj blok tekstu albo obraz.</p>}
      </div>
    </article>
  )
}