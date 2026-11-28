import { useRef, useState, type ClipboardEvent as ReactClipboardEvent, type DragEvent, type PointerEvent as ReactPointerEvent, type ChangeEvent } from 'react'
import type { Editor } from '@tiptap/core'
import type { NoteBlock, TextBlock } from '../../domain/model'
import SharedTextToolbar from './SharedTextToolbar'
import TextBlockEditor from './TextBlockEditor'
import { findFreePosition, hasBlockOverlap } from './textBlockLayout'
import { plainTextToHtml, textBlockToHtml } from './textBlockContent'
import './NoteEditor.scss'

type CanvasPoint = { x: number; y: number }

type NoteEditorProps = {
  title: string
  onRename: (name: string) => string | null
  updatedAt: string
  blocks: NoteBlock[]
  imageUrls: Record<string, string>
  editorMessage: string
  onChangeText: (blockId: string, html: string) => void
  onCreateTextBlock: (position: CanvasPoint, initialText?: string) => string
  onAddImage: (file: File, position: CanvasPoint) => void
  onUpdateBlock: (blockId: string, update: (block: NoteBlock) => NoteBlock) => void
  onMoveBlock: (blockId: string, position: CanvasPoint) => void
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

type OccupiedFrame = { id: string; left: number; top: number; width: number; height: number }

type BlockDrag = { blockId: string; offsetX: number; offsetY: number; width: number; height: number }

type BlockResize = {
  blockId: string
  pointerId: number
  clientX: number
  clientY: number
  width: number
  height: number
  x: number
  y: number
  canvasWidth: number
}

export default function NoteEditor({
  title,
  onRename,
  updatedAt,
  blocks,
  imageUrls,
  editorMessage,
  onChangeText,
  onCreateTextBlock,
  onAddImage,
  onUpdateBlock,
  onMoveBlock,
  onRemoveBlock,
}: NoteEditorProps) {
  const [isRenaming, setIsRenaming] = useState(false)
  const [draftTitle, setDraftTitle] = useState(title)
  const [renameError, setRenameError] = useState('')
  const [dragPreview, setDragPreview] = useState<BlockDragPreview | null>(null)
  const [occupiedFrames, setOccupiedFrames] = useState<OccupiedFrame[]>([])
  const [canvasContentHeight, setCanvasContentHeight] = useState(820)
  const [activeEditor, setActiveEditor] = useState<Editor | null>(null)
  const [activeBlockId, setActiveBlockId] = useState<string | null>(null)
  const [imageError, setImageError] = useState('')
  const titleInputRef = useRef<HTMLInputElement>(null)
  const imageInputRef = useRef<HTMLInputElement>(null)
  const canvasRef = useRef<HTMLDivElement>(null)
  const cancelRenameRef = useRef(false)
  const blockDragRef = useRef<BlockDrag | null>(null)
  const blockResizeRef = useRef<BlockResize | null>(null)
  const activeEditorRef = useRef<Editor | null>(null)
  const pendingCommandRef = useRef<{ blockId: string; command: (editor: Editor) => void } | null>(null)
  const lastCanvasPointRef = useRef<CanvasPoint>({ x: 4, y: 20 })

  const textBlocks = blocks
    .filter((block): block is TextBlock => block.type === 'text')
    .map((block) => {
      const isLegacyCanvasBlock = block.width === 100 && (block.height ?? 0) >= 820
      return {
        ...block,
        x: block.x ?? 4,
        y: block.y ?? 20,
        width: isLegacyCanvasBlock ? 40 : block.width ?? 36,
        height: isLegacyCanvasBlock ? 160 : block.height ?? 150,
      }
    })
  const imageBlocks = blocks.filter((block): block is Extract<NoteBlock, { type: 'image' }> => block.type === 'image')

  function getFreePosition(preferred: CanvasPoint, width: number, height: number, blockId = '') {
    const canvas = canvasRef.current
    return canvas ? findFreePosition(canvas, preferred, width, height, blockId) : preferred
  }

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

  function handleEditorReady(blockId: string, editor: Editor | null) {
    if (!editor) {
      if (activeBlockId === blockId) {
        activeEditorRef.current = null
        setActiveEditor(null)
        setActiveBlockId(null)
      }
      return
    }
    if (activeBlockId === blockId) editor.commands.focus()
    const pending = pendingCommandRef.current
    if (pending?.blockId === blockId) {
      pendingCommandRef.current = null
      activeEditorRef.current = editor
      setActiveEditor(editor)
      setActiveBlockId(blockId)
      editor.commands.focus()
      window.requestAnimationFrame(() => pending.command(editor))
    }
  }

  function activateEditor(blockId: string, editor: Editor) {
    activeEditorRef.current = editor
    setActiveEditor(editor)
    setActiveBlockId(blockId)
  }

  function deactivateEditor(blockId: string, editor: Editor) {
    window.setTimeout(() => {
      if (activeEditorRef.current === editor) {
        activeEditorRef.current = null
        setActiveEditor(null)
        setActiveBlockId(null)
      }
      if (!editor.isDestroyed && isFrameEmpty(editor) && !blockDragRef.current) onRemoveBlock(blockId)
    }, 0)
  }

  function isFrameEmpty(editor: Editor) {
    if (editor.getText().trim()) return false
    let hasRichElement = false
    editor.state.doc.descendants((node) => {
      if (node.type.name === 'bulletList' || node.type.name === 'orderedList' || node.type.name === 'table' || node.type.name === 'inlineImage') {
        hasRichElement = true
      }
    })
    return !hasRichElement
  }

  function runToolbarCommand(command: (editor: Editor) => void) {
    const editor = activeEditorRef.current
    if (editor && !editor.isDestroyed) {
      command(editor)
      return
    }
    const position = getFreePosition(lastCanvasPointRef.current, 36, 150)
    const blockId = onCreateTextBlock(position)
    pendingCommandRef.current = { blockId, command }
    setActiveBlockId(blockId)
  }

  function insertTableInNewFrame() {
    const position = getFreePosition(lastCanvasPointRef.current, 36, 180)
    const tableHtml = '<table><tbody><tr><th><p></p></th><th><p></p></th><th><p></p></th></tr><tr><td><p></p></td><td><p></p></td><td><p></p></td></tr><tr><td><p></p></td><td><p></p></td><td><p></p></td></tr></tbody></table>'
    const blockId = onCreateTextBlock(position, tableHtml)
    setActiveBlockId(blockId)
  }

  function updateLastCanvasPoint(event: ReactPointerEvent<HTMLDivElement>) {
    const canvas = event.currentTarget
    const bounds = canvas.getBoundingClientRect()
    if (!bounds.width) return
    lastCanvasPointRef.current = {
      x: Math.max(0, Math.min(96, ((event.clientX - bounds.left) / bounds.width) * 100)),
      y: Math.max(0, event.clientY - bounds.top),
    }
  }

  function createTextAt(event: React.MouseEvent<HTMLDivElement>) {
    if (event.target !== event.currentTarget) return
    const position = getFreePosition(lastCanvasPointRef.current, 36, 150)
    const blockId = onCreateTextBlock(position)
    setActiveBlockId(blockId)
  }

  function addImageFile(file: File) {
    if (!file.type.startsWith('image/')) {
      setImageError('Wybierz plik obrazu.')
      return
    }
    if (file.size > 20 * 1024 * 1024) {
      setImageError('Obraz nie może przekraczać 20 MB.')
      return
    }
    const position = getFreePosition(lastCanvasPointRef.current, 26, 180)
    onAddImage(file, position)
    setImageError('')
  }

  function insertImage(event: ChangeEvent<HTMLInputElement>) {
    const file = event.currentTarget.files?.[0]
    event.currentTarget.value = ''
    if (file) addImageFile(file)
  }

  function pasteClipboard(event: ReactClipboardEvent<HTMLElement>) {
    const clipboardItems = Array.from(event.clipboardData.items)
    const imageItem = clipboardItems.find((item) => item.kind === 'file' && item.type.startsWith('image/'))
    const file = imageItem?.getAsFile()
      ?? Array.from(event.clipboardData.files).find((item) => item.type.startsWith('image/'))
    if (file) {
      event.preventDefault()
      event.stopPropagation()
      addImageFile(file)
      return
    }

    if (activeEditorRef.current && !activeEditorRef.current.isDestroyed) return
    if (event.target instanceof HTMLElement && (
      event.target.isContentEditable
      || event.target instanceof HTMLInputElement
      || event.target instanceof HTMLTextAreaElement
    )) return

    const html = event.clipboardData.getData('text/html')
    const text = event.clipboardData.getData('text/plain')
    if (!html && !text) return
    event.preventDefault()
    const position = getFreePosition(lastCanvasPointRef.current, 36, 150)
    const blockId = onCreateTextBlock(position, html || plainTextToHtml(text))
    setActiveBlockId(blockId)
  }

  function getDropPreview(clientX: number, clientY: number): BlockDragPreview | null {
    const drag = blockDragRef.current
    const canvas = canvasRef.current
    if (!drag || !canvas) return null
    const block = blocks.find((item) => item.id === drag.blockId)
    const canvasBounds = canvas.getBoundingClientRect()
    if (!block || canvasBounds.width === 0) return null
    const width = drag.width
    const x = Math.max(0, Math.min(100 - width, ((clientX - canvasBounds.left - drag.offsetX) / canvasBounds.width) * 100))
    const y = Math.max(0, clientY - canvasBounds.top - drag.offsetY)
    const candidate = {
      left: canvasBounds.left + (x / 100) * canvasBounds.width,
      top: canvasBounds.top + y,
      right: canvasBounds.left + ((x + width) / 100) * canvasBounds.width,
      bottom: canvasBounds.top + y + drag.height,
    }
    return { blockId: block.id, x, y, width, height: drag.height, valid: !hasBlockOverlap(canvas, block.id, candidate) }
  }

  function updateDropPreview(event: DragEvent<HTMLDivElement>) {
    event.preventDefault()
    const preview = getDropPreview(event.clientX, event.clientY)
    if (preview) setDragPreview(preview)
  }

  function startBlockDrag(event: DragEvent<HTMLElement>, blockId: string, type: NoteBlock['type']) {
    const target = event.target instanceof Element ? event.target : null
    if (target?.closest('.note-editor__block-remove, .note-editor__text-resize, .note-editor__image-resize')) {
      event.preventDefault()
      return
    }
    if (type === 'text' && !target?.closest('.note-editor__block-handle')) {
      event.preventDefault()
      return
    }
    const bounds = event.currentTarget.getBoundingClientRect()
    const canvas = canvasRef.current
    if (!canvas) return
    const canvasBounds = canvas.getBoundingClientRect()
    const x = ((bounds.left - canvasBounds.left) / canvasBounds.width) * 100
    const y = bounds.top - canvasBounds.top
    event.dataTransfer.setData('application/x-note-block', blockId)
    event.dataTransfer.setData('application/x-note-offset-x', String(event.clientX - bounds.left))
    event.dataTransfer.setData('application/x-note-offset-y', String(event.clientY - bounds.top))
    event.dataTransfer.effectAllowed = 'move'
    blockDragRef.current = {
      blockId,
      offsetX: event.clientX - bounds.left,
      offsetY: event.clientY - bounds.top,
      width: (bounds.width / canvasBounds.width) * 100,
      height: bounds.height,
    }
    setOccupiedFrames(Array.from(canvas.querySelectorAll<HTMLElement>('.note-editor__block'))
      .filter((block) => block.dataset.blockId !== blockId)
      .map((block) => {
        const frameBounds = block.getBoundingClientRect()
        return {
          id: block.dataset.blockId ?? '',
          left: frameBounds.left - canvasBounds.left + canvas.scrollLeft - canvas.clientLeft,
          top: frameBounds.top - canvasBounds.top + canvas.scrollTop - canvas.clientTop,
          width: frameBounds.width,
          height: frameBounds.height,
        }
      }))
    setDragPreview({ blockId, x, y, width: (bounds.width / canvasBounds.width) * 100, height: bounds.height, valid: true })
  }

  function finishBlockDrag() {
    blockDragRef.current = null
    setDragPreview(null)
    setOccupiedFrames([])
  }

  function startBlockResize(event: ReactPointerEvent<HTMLButtonElement>, block: NoteBlock) {
    event.preventDefault()
    event.stopPropagation()
    const canvas = canvasRef.current
    const bounds = event.currentTarget.closest('.note-editor__block')?.getBoundingClientRect()
    if (!canvas || !bounds) return
    const canvasBounds = canvas.getBoundingClientRect()
    const x = block.x ?? 4
    const y = block.y ?? 20
    blockResizeRef.current = {
      blockId: block.id,
      pointerId: event.pointerId,
      clientX: event.clientX,
      clientY: event.clientY,
      width: block.width ?? 36,
      height: bounds.height,
      x,
      y,
      canvasWidth: canvasBounds.width,
    }
    event.currentTarget.setPointerCapture(event.pointerId)
  }

  function resizeBlock(event: ReactPointerEvent<HTMLButtonElement>) {
    const resize = blockResizeRef.current
    const canvas = canvasRef.current
    if (!resize || resize.pointerId !== event.pointerId || !canvas) return
    const block = blocks.find((item) => item.id === resize.blockId)
    if (!block) return
    const width = Math.max(18, Math.min(100, resize.width + ((event.clientX - resize.clientX) / resize.canvasWidth) * 100))
    const height = block.type === 'image'
      ? resize.height * ((width * resize.canvasWidth) / (resize.width * resize.canvasWidth))
      : Math.max(80, Math.min(1200, resize.height + event.clientY - resize.clientY))
    const canvasBounds = canvas.getBoundingClientRect()
    const candidate = {
      left: canvasBounds.left + (resize.x / 100) * canvasBounds.width,
      top: canvasBounds.top + resize.y,
      right: canvasBounds.left + ((resize.x + width) / 100) * canvasBounds.width,
      bottom: canvasBounds.top + resize.y + height,
    }
    if (hasBlockOverlap(canvas, block.id, candidate)) return
    onUpdateBlock(block.id, (current) => ({
      ...current,
      width,
      ...(current.type === 'text' ? { height } : {}),
      x: Math.min(resize.x, 100 - width),
    }))
  }

  function finishBlockResize(event: ReactPointerEvent<HTMLButtonElement>) {
    if (blockResizeRef.current?.pointerId === event.pointerId) blockResizeRef.current = null
  }

  const canvasHeight = Math.max(820, canvasContentHeight, ...blocks.map((block) => (
    (block.y ?? 20) + (block.type === 'text' ? block.height ?? 150 : 180) + 32
  )))

  return (
    <article className="note-editor" onPasteCapture={pasteClipboard}>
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
        <SharedTextToolbar
          editor={activeEditor}
          runCommand={runToolbarCommand}
          onInsertImage={() => imageInputRef.current?.click()}
          onInsertTable={insertTableInNewFrame}
        />
        <input
          ref={imageInputRef}
          className="note-editor__file-input"
          type="file"
          accept="image/*"
          aria-label="Wybierz obraz do notatki"
          onChange={insertImage}
        />
        {imageError && <span className="note-editor__image-error" role="alert">{imageError}</span>}
        <span className="note-editor__status" role="status" aria-live="polite">{editorMessage}</span>
      </div>
      <div
        ref={canvasRef}
        className="note-editor__canvas"
        tabIndex={0}
        style={{ minHeight: `${canvasHeight}px` }}
        onPointerDownCapture={updateLastCanvasPoint}
        onDoubleClick={createTextAt}
        onDragOver={updateDropPreview}
        onDrop={(event) => {
          event.preventDefault()
          const drag = blockDragRef.current
          const preview = getDropPreview(event.clientX, event.clientY)
          if (preview && drag) {
            const position = preview.valid
              ? { x: preview.x, y: preview.y }
              : getFreePosition({ x: preview.x, y: preview.y }, preview.width, preview.height, drag.blockId)
            onMoveBlock(drag.blockId, position)
          }
          finishBlockDrag()
        }}
      >
        {textBlocks.map((block) => (
          <section
            className={`note-editor__block note-editor__block--text${dragPreview?.blockId === block.id ? ' note-editor__block--dragging' : ''}`}
            data-block-id={block.id}
            key={block.id}
            draggable
            onDragStart={(event) => startBlockDrag(event, block.id, 'text')}
            onDragEnd={finishBlockDrag}
            style={{ left: `${block.x}%`, top: `${block.y}px`, width: `${block.width}%`, height: `${block.height}px` }}
          >
            <button className="note-editor__block-handle" type="button" aria-label="Przesuń ramkę" title="Przeciągnij, aby przesunąć ramkę" draggable>
              <span aria-hidden="true">⠿</span>
            </button>
            <button className="note-editor__block-remove" type="button" aria-label="Usuń ramkę" onClick={() => onRemoveBlock(block.id)}>×</button>
            <TextBlockEditor
              block={{ ...block, text: textBlockToHtml(block) }}
              showToolbar={false}
              autoFocus={activeBlockId === block.id}
              onChange={(html) => onChangeText(block.id, html)}
              onEditorReady={(editor) => handleEditorReady(block.id, editor)}
              onActivate={(editor) => activateEditor(block.id, editor)}
              onDeactivate={(editor) => deactivateEditor(block.id, editor)}
            />
            <button
              className="note-editor__text-resize"
              type="button"
              aria-label="Zmień rozmiar ramki"
              title="Przeciągnij, aby zmienić rozmiar ramki"
              onPointerDown={(event) => startBlockResize(event, block)}
              onPointerMove={resizeBlock}
              onPointerUp={finishBlockResize}
              onPointerCancel={finishBlockResize}
              onLostPointerCapture={finishBlockResize}
            />
          </section>
        ))}
        {imageBlocks.map((block) => (
          <section
            className={`note-editor__block note-editor__block--image${dragPreview?.blockId === block.id ? ' note-editor__block--dragging' : ''}`}
            data-block-id={block.id}
            key={block.id}
            draggable
            onDragStart={(event) => startBlockDrag(event, block.id, 'image')}
            onDragEnd={finishBlockDrag}
            style={{ left: `${block.x ?? 8}%`, top: `${block.y ?? 20}px`, width: `${block.width}%` }}
          >
            <button className="note-editor__block-remove" type="button" aria-label="Usuń obraz" onClick={() => onRemoveBlock(block.id)}>×</button>
            <figure className="note-editor__figure">
              {imageUrls[block.id] && <img
                className="note-editor__image"
                src={imageUrls[block.id]}
                alt={block.altText}
                draggable={false}
                onLoad={(event) => {
                  const canvasBounds = canvasRef.current?.getBoundingClientRect()
                  const imageBounds = event.currentTarget.getBoundingClientRect()
                  if (canvasBounds) setCanvasContentHeight((height) => Math.max(height, imageBounds.bottom - canvasBounds.top + 32))
                }}
              />}
              {block.caption && <figcaption className="note-editor__caption">{block.caption}</figcaption>}
            </figure>
            <button
              className="note-editor__image-resize"
              type="button"
              aria-label="Zmień rozmiar obrazu"
              title="Przeciągnij narożnik, aby zmienić rozmiar"
              onPointerDown={(event) => startBlockResize(event, block)}
              onPointerMove={resizeBlock}
              onPointerUp={finishBlockResize}
              onPointerCancel={finishBlockResize}
              onLostPointerCapture={finishBlockResize}
            />
          </section>
        ))}
        {occupiedFrames.map((frame) => (
          <div
            className="note-editor__occupied-preview"
            key={frame.id}
            aria-hidden="true"
            style={{ left: `${frame.left}px`, top: `${frame.top}px`, width: `${frame.width}px`, height: `${frame.height}px` }}
          />
        ))}
        {dragPreview && (
          <div
            className={`note-editor__drop-preview${dragPreview.valid ? '' : ' note-editor__drop-preview--invalid'}`}
            aria-hidden="true"
            style={{ left: `${dragPreview.x}%`, top: `${dragPreview.y}px`, width: `${dragPreview.width}%`, height: `${dragPreview.height}px` }}
          />
        )}
      </div>
    </article>
  )
}