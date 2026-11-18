import { Extension, mergeAttributes, Node, type Editor } from '@tiptap/core'
import { EditorContent, NodeViewWrapper, ReactNodeViewRenderer, useEditor, useEditorState, type NodeViewProps } from '@tiptap/react'
import { NodeSelection, TextSelection } from '@tiptap/pm/state'
import { Fragment, Slice } from '@tiptap/pm/model'
import { dropPoint } from '@tiptap/pm/transform'
import { StarterKit } from '@tiptap/starter-kit'
import { Table, TableCell, TableHeader, TableRow } from '@tiptap/extension-table'
import { AlignLeft, AlignRight, Bold, Columns3, ImagePlus, Italic, List, ListMinus, ListOrdered, ListPlus, Merge, Minus, Plus, Redo2, Split, Strikethrough, Table2, Trash2, Underline, Undo2 } from 'lucide-react'
import { useEffect, useRef, useState, type ChangeEvent, type PointerEvent as ReactPointerEvent, type ReactNode } from 'react'
import { createPortal } from 'react-dom'
import type { TextBlock } from '../../domain/model'
import { textBlockToHtml } from './textBlockContent'

const MAX_INLINE_IMAGE_BYTES = 20 * 1024 * 1024

function InlineImageView({ node, selected, updateAttributes, editor, getPos }: NodeViewProps) {
  const resizeRef = useRef<{ pointerId: number; clientX: number; width: number } | null>(null)
  const dragRef = useRef<{
    pointerId: number
    clientX: number
    clientY: number
    grabOffsetX: number
    grabOffsetY: number
    pos: number
  } | null>(null)
  const dragListenersRef = useRef<{
    move: (event: PointerEvent) => void
    up: (event: PointerEvent) => void
    cancel: (event: PointerEvent) => void
  } | null>(null)
  const imageRef = useRef<HTMLImageElement>(null)
  const [resizingWidth, setResizingWidth] = useState<number | null>(null)
  const [dragPreview, setDragPreview] = useState<{ left: number; top: number; width: number; height: number } | null>(null)
  const width = typeof node.attrs.width === 'number' ? node.attrs.width : undefined
  const imageFloat = node.attrs.float === 'right' || node.attrs.float === 'none' ? node.attrs.float : 'left'
  const floatOffset = typeof node.attrs.floatOffset === 'number' ? node.attrs.floatOffset : 0
  const floatOffsetTop = typeof node.attrs.floatOffsetTop === 'number' ? node.attrs.floatOffsetTop : 0
  const isCanvas = editor.view.dom.classList.contains('note-editor__prose--canvas')
  const isPositionedCanvasImage = isCanvas && imageFloat !== 'none'

  function removeDragListeners() {
    const listeners = dragListenersRef.current
    if (!listeners) return
    window.removeEventListener('pointermove', listeners.move)
    window.removeEventListener('pointerup', listeners.up)
    window.removeEventListener('pointercancel', listeners.cancel)
    dragListenersRef.current = null
  }

  useEffect(() => removeDragListeners, [])

  function findDropPosition(
    clientX: number,
    clientY: number,
    grabOffsetX: number,
    grabOffsetY: number,
  ): { pos: number; float: 'left' | 'right'; offset: number; offsetTop: number } | null {
    const view = editor.view
    const bounds = view.dom.getBoundingClientRect()
    const editorStyle = window.getComputedStyle(view.dom)
    const contentLeft = bounds.left + view.dom.clientLeft + Number.parseFloat(editorStyle.paddingLeft)
    const contentWidth = view.dom.clientWidth
      - Number.parseFloat(editorStyle.paddingLeft)
      - Number.parseFloat(editorStyle.paddingRight)
    const contentRight = contentLeft + contentWidth
    const x = Math.max(bounds.left + 1, Math.min(bounds.right - 1, clientX))
    const y = Math.max(bounds.top + 1, Math.min(bounds.bottom - 1, clientY))
    const hit = view.posAtCoords({ left: x, top: y })
    const position = hit?.pos
    if (position === undefined) return null

    const lastBlock = view.state.doc.lastChild
    if (lastBlock?.isTextblock) {
      const lastBlockPosition = view.state.doc.content.size - lastBlock.nodeSize
      const lastBlockDom = view.nodeDOM(lastBlockPosition)
      if (lastBlockDom instanceof HTMLElement) {
        const lastBlockBounds = lastBlockDom.getBoundingClientRect()
        if (clientY - grabOffsetY > lastBlockBounds.bottom + 8) {
          const imageLeft = clientX - grabOffsetX
          const imageWidth = imageRef.current?.getBoundingClientRect().width ?? 0
          const float = imageLeft + imageWidth / 2 < contentLeft + contentWidth / 2 ? 'left' : 'right'
          const gap = float === 'left'
            ? imageLeft - contentLeft
            : contentRight - imageLeft - imageWidth
          const offset = contentWidth > 0
            ? Math.max(0, Math.min(100, (gap / contentWidth) * 100))
            : 0
          const lineHeight = Number.parseFloat(window.getComputedStyle(lastBlockDom).lineHeight)
          return {
            pos: lastBlockPosition + lastBlock.nodeSize - 1,
            float,
            offset,
            offsetTop: Math.max(0, clientY - grabOffsetY - lastBlockBounds.top - (Number.isFinite(lineHeight) ? lineHeight : 0)),
          }
        }
      }
    }

    let resolved = view.state.doc.resolve(position)
    let depth = resolved.depth
    while (depth > 0 && !resolved.node(depth).isTextblock) depth -= 1
    if (depth === 0 && view.state.doc.firstChild?.isTextblock) {
      resolved = view.state.doc.resolve(1)
      depth = resolved.depth
    }
    if (depth === 0) return null

    const blockPosition = resolved.before(depth)
    const blockNode = resolved.node(depth)
    const blockDom = view.nodeDOM(blockPosition)
    if (!(blockDom instanceof HTMLElement)) return null
    const blockBounds = blockDom.getBoundingClientRect()
    const safePos = Math.max(blockPosition + 1, Math.min(blockPosition + blockNode.nodeSize - 1, position))
    const imageLeft = clientX - grabOffsetX
    const imageWidth = imageRef.current?.getBoundingClientRect().width ?? 0
    const float = imageLeft + imageWidth / 2 < blockBounds.left + blockBounds.width / 2 ? 'left' : 'right'
    const gap = float === 'left'
      ? imageLeft - blockBounds.left
      : blockBounds.right - imageLeft - imageWidth
    const offset = blockBounds.width > 0
      ? Math.max(0, Math.min(100, (gap / blockBounds.width) * 100))
      : 0
    const imageTop = clientY - grabOffsetY
    const offsetTop = Math.max(0, imageTop - blockBounds.top)
    return { pos: safePos, float, offset, offsetTop }
  }

  function moveAt(event: PointerEvent) {
    const drag = dragRef.current
    if (!drag || drag.pointerId !== event.pointerId) return
    if (Math.hypot(event.clientX - drag.clientX, event.clientY - drag.clientY) > 4) {
      event.preventDefault()
      const bounds = imageRef.current?.getBoundingClientRect()
      if (bounds) {
        setDragPreview({
          left: event.clientX - drag.grabOffsetX,
          top: event.clientY - drag.grabOffsetY,
          width: bounds.width,
          height: bounds.height,
        })
      }
    }
  }

  function finishAt(event: PointerEvent) {
    const drag = dragRef.current
    if (!drag || drag.pointerId !== event.pointerId) return
    removeDragListeners()
    dragRef.current = null
    setDragPreview(null)
    if (Math.hypot(event.clientX - drag.clientX, event.clientY - drag.clientY) <= 4) return

    const destination = findDropPosition(event.clientX, event.clientY, drag.grabOffsetX, drag.grabOffsetY)
    if (!destination) return
    const movedAttributes = {
      ...node.attrs,
      float: destination.float,
      floatOffset: destination.offset,
      floatOffsetTop: destination.offsetTop,
    }

    if (destination.pos >= drag.pos && destination.pos < drag.pos + node.nodeSize) {
      const tr = editor.state.tr.setNodeMarkup(drag.pos, undefined, movedAttributes)
      tr.setSelection(NodeSelection.create(tr.doc, drag.pos))
      editor.view.dispatch(tr)
      return
    }

    const tr = editor.state.tr.delete(drag.pos, drag.pos + node.nodeSize)
    const mappedPosition = tr.mapping.map(destination.pos)
    const movedNode = node.type.create(movedAttributes, node.content, node.marks)
    const insertPos = dropPoint(tr.doc, mappedPosition, Slice.maxOpen(Fragment.from(movedNode)))
    if (insertPos === null) return
    tr.insert(insertPos, movedNode)
    tr.setSelection(NodeSelection.create(tr.doc, insertPos))
    editor.view.dispatch(tr)
  }

  function startDrag(event: ReactPointerEvent<HTMLSpanElement>) {
    if (event.button !== 0 || event.target instanceof Element && event.target.closest('button')) return
    const pos = getPos()
    if (typeof pos !== 'number') return
    event.preventDefault()
    event.stopPropagation()
    const imageBounds = event.currentTarget.getBoundingClientRect()
    editor.view.dispatch(editor.state.tr.setSelection(NodeSelection.create(editor.state.doc, pos)))
    dragRef.current = {
      pointerId: event.pointerId,
      clientX: event.clientX,
      clientY: event.clientY,
      grabOffsetX: event.clientX - imageBounds.left,
      grabOffsetY: event.clientY - imageBounds.top,
      pos,
    }
    const listeners = {
      move: moveAt,
      up: finishAt,
      cancel: (pointerEvent: PointerEvent) => {
        if (dragRef.current?.pointerId !== pointerEvent.pointerId) return
        removeDragListeners()
        dragRef.current = null
        setDragPreview(null)
      },
    }
    dragListenersRef.current = listeners
    window.addEventListener('pointermove', listeners.move, { passive: false })
    window.addEventListener('pointerup', listeners.up)
    window.addEventListener('pointercancel', listeners.cancel)
  }

  function startResize(event: ReactPointerEvent<HTMLButtonElement>) {
    event.preventDefault()
    event.stopPropagation()
    const currentWidth = imageRef.current?.getBoundingClientRect().width
    const startWidth = currentWidth ?? width ?? 200
    resizeRef.current = {
      pointerId: event.pointerId,
      clientX: event.clientX,
      width: startWidth,
    }
    setResizingWidth(startWidth)
    event.currentTarget.setPointerCapture(event.pointerId)
  }

  function resize(event: ReactPointerEvent<HTMLButtonElement>) {
    const current = resizeRef.current
    if (!current || current.pointerId !== event.pointerId) return
    setResizingWidth(Math.max(40, Math.min(1600, current.width + event.clientX - current.clientX)))
  }

  function finishResize(event: ReactPointerEvent<HTMLButtonElement>) {
    const current = resizeRef.current
    if (!current || current.pointerId !== event.pointerId) return
    updateAttributes({ width: Math.max(40, Math.min(1600, current.width + event.clientX - current.clientX)) })
    resizeRef.current = null
    setResizingWidth(null)
  }

  return (
    <NodeViewWrapper
      as="span"
      className={`note-editor__inline-image note-editor__inline-image--${imageFloat}${selected ? ' note-editor__inline-image--selected' : ''}${dragPreview ? ' note-editor__inline-image--dragging' : ''}`}
      style={{
        ...(isPositionedCanvasImage
          ? {
            position: 'absolute' as const,
            top: `${floatOffsetTop}px`,
            margin: 0,
            ...(imageFloat === 'left' ? { left: `${floatOffset}%` } : { right: `${floatOffset}%` }),
          }
          : {
            ...(imageFloat === 'left' ? { marginLeft: `${floatOffset}%` } : {}),
            ...(imageFloat === 'right' ? { marginRight: `${floatOffset}%` } : {}),
            ...(floatOffsetTop > 0 ? { marginTop: `${floatOffsetTop}px` } : {}),
          }),
      }}
      onPointerDown={startDrag}
    >
      <img
        ref={imageRef}
        src={node.attrs.src}
        alt={node.attrs.alt ?? ''}
        title={node.attrs.title ?? ''}
        style={resizingWidth !== null || width !== undefined ? { width: `${resizingWidth ?? width}px` } : undefined}
        draggable={false}
      />
      {selected && (
        <button
          className="note-editor__inline-image-resize"
          type="button"
          aria-label="Zmień rozmiar obrazu"
          title="Przeciągnij, aby zmienić rozmiar"
          contentEditable={false}
          draggable={false}
          onPointerDown={startResize}
          onPointerMove={resize}
          onPointerUp={finishResize}
          onPointerCancel={finishResize}
          onLostPointerCapture={finishResize}
        />
      )}
      {dragPreview && createPortal(
        <img
          className="note-editor__inline-image-preview"
          src={node.attrs.src}
          alt=""
          aria-hidden="true"
          draggable={false}
          style={{
            left: `${dragPreview.left}px`,
            top: `${dragPreview.top}px`,
            width: `${dragPreview.width}px`,
            height: `${dragPreview.height}px`,
          }}
        />,
        document.body,
      )}
    </NodeViewWrapper>
  )
}

type TextBlockEditorProps = {
  block: TextBlock
  fillCanvas?: boolean
  showToolbar?: boolean
  autoFocus?: boolean
  onChange: (html: string) => void
  onCanvasHeightChange?: (height: number) => void
  onEditorReady?: (editor: Editor | null) => void
  onActivate?: (editor: Editor) => void
  onDeactivate?: (editor: Editor) => void
}

const InlineImage = Node.create({
  name: 'inlineImage',
  group: 'inline',
  inline: true,
  atom: true,
  addAttributes() {
    return {
      src: { default: null },
      alt: { default: null },
      title: { default: null },
      width: {
        default: null,
        parseHTML: (element) => {
          const width = Number.parseFloat(element.style.width)
          return Number.isFinite(width) ? width : null
        },
        renderHTML: (attributes) => attributes.width === null
          ? {}
          : { style: `width: ${attributes.width}px` },
      },
      float: {
        default: 'left',
        parseHTML: (element) => element.style.float === 'right' || element.style.float === 'none'
          ? element.style.float
          : 'left',
        renderHTML: (attributes) => ({
          style: `float: ${attributes.float}; margin-${attributes.float === 'right' ? 'right' : 'left'}: ${attributes.floatOffset ?? 0}%`,
        }),
      },
      floatOffset: {
        default: 0,
        parseHTML: (element) => {
          const offset = Number.parseFloat(element.style.marginLeft || element.style.marginRight)
          return Number.isFinite(offset) ? offset : 0
        },
      },
      floatOffsetTop: {
        default: 0,
        parseHTML: (element) => {
          const offset = Number.parseFloat(element.style.marginTop)
          return Number.isFinite(offset) ? offset : 0
        },
        renderHTML: (attributes) => attributes.floatOffsetTop > 0
          ? { style: `margin-top: ${attributes.floatOffsetTop}px` }
          : {},
      },
    }
  },
  selectable: true,
  draggable: false,
  parseHTML() {
    return [{ tag: 'img[src]' }]
  },
  renderHTML({ HTMLAttributes }) {
    return ['img', mergeAttributes(HTMLAttributes)]
  },
  addNodeView() {
    return ReactNodeViewRenderer(InlineImageView)
  },
  addKeyboardShortcuts() {
    const deleteSelectedImage = ({ editor }: { editor: import('@tiptap/core').Editor }) => {
      const { selection } = editor.state
      return selection instanceof NodeSelection
        && selection.node.type.name === this.name
        && editor.commands.deleteSelection()
    }
    return {
      Delete: deleteSelectedImage,
      Backspace: deleteSelectedImage,
    }
  },
})

const extensions = [
  StarterKit.configure({ link: false }),
  InlineImage,
  Table.configure({ resizable: true }),
  TableRow,
  TableHeader,
  TableCell,
  Extension.create({
    name: 'canvasParagraphIndent',
    addGlobalAttributes() {
      return [{
        types: ['paragraph'],
        attributes: {
          canvasIndent: {
            default: null,
            parseHTML: (element) => {
              const indent = Number.parseFloat(element.style.left || element.style.marginLeft)
              return Number.isFinite(indent) ? indent : null
            },
            renderHTML: (attributes) => attributes.canvasIndent === null
              ? {}
              : { style: `position: absolute; left: ${attributes.canvasIndent}px; top: auto; z-index: 0; margin: 0` },
          },
          canvasTop: {
            default: null,
            parseHTML: (element) => {
              const top = Number.parseFloat(element.style.top || element.style.marginTop)
              return Number.isFinite(top) ? top : null
            },
            renderHTML: (attributes) => attributes.canvasTop === null
              ? {}
              : { style: `position: absolute; top: ${attributes.canvasTop}px; z-index: 0` },
          },
        },
      }]
    },
  }),
]

export default function TextBlockEditor({
  block,
  fillCanvas = false,
  showToolbar = true,
  autoFocus = false,
  onChange,
  onCanvasHeightChange,
  onEditorReady,
  onActivate,
  onDeactivate,
}: TextBlockEditorProps) {
  const [isFocused, setIsFocused] = useState(false)
  const [imageError, setImageError] = useState('')
  const imageInputRef = useRef<HTMLInputElement>(null)
  const imageSelectionRef = useRef<{ from: number; to: number } | null>(null)
  const callbacksRef = useRef({ onChange, onEditorReady, onActivate, onDeactivate, onCanvasHeightChange })
  useEffect(() => {
    callbacksRef.current = { onChange, onEditorReady, onActivate, onDeactivate, onCanvasHeightChange }
  }, [onChange, onEditorReady, onActivate, onDeactivate, onCanvasHeightChange])
  const editor = useEditor({
    extensions,
    content: textBlockToHtml(block),
    immediatelyRender: false,
    editorProps: {
      attributes: {
        'aria-label': 'Treść notatki',
        class: `note-editor__prose${fillCanvas ? ' note-editor__prose--canvas' : ''}`,
      },
    },
    onUpdate: ({ editor: currentEditor }) => {
      callbacksRef.current.onChange(currentEditor.getHTML())
      if (fillCanvas) {
        const editorDom = currentEditor.view.dom
        const editorTop = editorDom.getBoundingClientRect().top + editorDom.scrollTop
        const floatingImageBottom = [...editorDom.querySelectorAll<HTMLElement>('.note-editor__inline-image')]
          .reduce((bottom, image) => Math.max(bottom, image.getBoundingClientRect().bottom + editorDom.scrollTop - editorTop), 0)
        callbacksRef.current.onCanvasHeightChange?.(Math.max(editorDom.scrollHeight, floatingImageBottom + 16))
      }
    },
    onFocus: ({ editor: currentEditor }) => {
      setIsFocused(true)
      callbacksRef.current.onActivate?.(currentEditor)
    },
    onBlur: ({ editor: currentEditor }) => {
      setIsFocused(false)
      callbacksRef.current.onDeactivate?.(currentEditor)
    },
  }, [block.id])
  useEffect(() => {
    if (!editor) return
    callbacksRef.current.onEditorReady?.(editor)
    return () => callbacksRef.current.onEditorReady?.(null)
  }, [editor, block.id])
  useEffect(() => {
    if (autoFocus) editor?.commands.focus()
  }, [autoFocus, editor])
  const toolbarState = useEditorState({
    editor,
    selector: ({ editor: currentEditor }) => {
      if (!currentEditor) return null
      return {
        bold: currentEditor.isActive('bold'),
        italic: currentEditor.isActive('italic'),
        underline: currentEditor.isActive('underline'),
        strike: currentEditor.isActive('strike'),
        bulletList: currentEditor.isActive('bulletList'),
        orderedList: currentEditor.isActive('orderedList'),
        table: currentEditor.isActive('table'),
        canUndo: currentEditor.can().undo(),
        canRedo: currentEditor.can().redo(),
        canMergeCells: currentEditor.can().mergeCells(),
        canSplitCell: currentEditor.can().splitCell(),
        inlineImage: currentEditor.isActive('inlineImage'),
        inlineImageLeft: currentEditor.isActive('inlineImage')
          && currentEditor.getAttributes('inlineImage').float === 'left',
        inlineImageRight: currentEditor.isActive('inlineImage')
          && currentEditor.getAttributes('inlineImage').float === 'right',
      }
    },
  })

  if (!editor) return null

  const activeToolbarState = toolbarState ?? {
    bold: false,
    italic: false,
    underline: false,
    strike: false,
    bulletList: false,
    orderedList: false,
    table: false,
    canUndo: false,
    canRedo: false,
    canMergeCells: false,
    canSplitCell: false,
    inlineImage: false,
    inlineImageLeft: false,
    inlineImageRight: false,
  }

  function action(label: string, title: string, icon: ReactNode, run: () => boolean, active = false, disabled = false) {
    return (
      <button
        key={label}
        type="button"
        aria-label={label}
        title={title}
        aria-pressed={active}
        disabled={disabled}
        onMouseDown={(event) => event.preventDefault()}
        onClick={run}
      >
        {icon}
      </button>
    )
  }

  async function insertInlineImage(event: ChangeEvent<HTMLInputElement>) {
    const file = event.currentTarget.files?.[0]
    event.currentTarget.value = ''
    if (!file) return
    if (!file.type.startsWith('image/')) {
      setImageError('Wybierz plik obrazu.')
      return
    }
    if (file.size > MAX_INLINE_IMAGE_BYTES) {
      setImageError('Obraz nie moze przekraczac 20 MB.')
      return
    }

    try {
      const src = await new Promise<string>((resolve, reject) => {
        const reader = new FileReader()
        reader.onload = () => typeof reader.result === 'string'
          ? resolve(reader.result)
          : reject(new Error('Nie udalo sie odczytac obrazu.'))
        reader.onerror = () => reject(reader.error ?? new Error('Nie udalo sie odczytac obrazu.'))
        reader.readAsDataURL(file)
      })
      if (!editor || editor.isDestroyed) return
      await new Promise<void>((resolve, reject) => {
        const image = new Image()
        image.onload = () => resolve()
        image.onerror = () => reject(new Error('Nieprawidlowy plik obrazu.'))
        image.src = src
      })
      const { from, to } = imageSelectionRef.current ?? editor.state.selection
      imageSelectionRef.current = null
      const inserted = editor.chain()
        .focus()
        .setTextSelection({ from, to })
        .insertContent({
        type: 'inlineImage',
        attrs: { src, alt: file.name },
        })
        .run()
      if (!inserted) {
        setImageError('Nie udalo sie wstawic obrazu w tym miejscu.')
        return
      }
      setImageError('')
    } catch (error) {
      imageSelectionRef.current = null
      setImageError(error instanceof Error && error.message === 'Nieprawidlowy plik obrazu.'
        ? 'Plik nie jest poprawnym obrazem.'
        : 'Nie udalo sie odczytac pliku. Wybierz poprawny obraz.')
    }
  }

  return (
    <>
      {showToolbar && <div className={`note-editor__text-tools${isFocused ? ' note-editor__text-tools--visible' : ''}`}>
        <div className="note-editor__format-toolbar" role="toolbar" aria-label="Formatowanie tekstu">
          {action('Pogrubienie', 'Pogrubienie', <Bold aria-hidden="true" />, () => editor.chain().focus().toggleBold().run(), activeToolbarState.bold)}
          {action('Kursywa', 'Kursywa', <Italic aria-hidden="true" />, () => editor.chain().focus().toggleItalic().run(), activeToolbarState.italic)}
          {action('Podkreślenie', 'Podkreślenie', <Underline aria-hidden="true" />, () => editor.chain().focus().toggleUnderline().run(), activeToolbarState.underline)}
          {action('Przekreślenie', 'Przekreślenie', <Strikethrough aria-hidden="true" />, () => editor.chain().focus().toggleStrike().run(), activeToolbarState.strike)}
          {action('Lista punktowana', 'Lista punktowana', <List aria-hidden="true" />, () => editor.chain().focus().toggleBulletList().run(), activeToolbarState.bulletList)}
          {action('Lista numerowana', 'Lista numerowana', <ListOrdered aria-hidden="true" />, () => editor.chain().focus().toggleOrderedList().run(), activeToolbarState.orderedList)}
          {action('Cofnij', 'Cofnij', <Undo2 aria-hidden="true" />, () => editor.chain().focus().undo().run(), false, !activeToolbarState.canUndo)}
          {action('Ponów', 'Ponów', <Redo2 aria-hidden="true" />, () => editor.chain().focus().redo().run(), false, !activeToolbarState.canRedo)}
          {action('Usuń obraz', 'Usuń zaznaczony obraz', <Trash2 aria-hidden="true" />, () => editor.chain().focus().deleteSelection().run(), activeToolbarState.inlineImage, !activeToolbarState.inlineImage)}
          {action('Obraz po lewej', 'Obraz po lewej, tekst opływa z prawej', <AlignLeft aria-hidden="true" />, () => editor.chain().focus().updateAttributes('inlineImage', { float: 'left' }).run(), activeToolbarState.inlineImageLeft, !activeToolbarState.inlineImage)}
          {action('Obraz po prawej', 'Obraz po prawej, tekst opływa z lewej', <AlignRight aria-hidden="true" />, () => editor.chain().focus().updateAttributes('inlineImage', { float: 'right' }).run(), activeToolbarState.inlineImageRight, !activeToolbarState.inlineImage)}
          <button
            type="button"
            aria-label="Wstaw obraz"
            title="Wstaw obraz w tekście"
            aria-pressed={false}
            onMouseDown={(event) => event.preventDefault()}
            onClick={() => {
              const { from, to } = editor.state.selection
              imageSelectionRef.current = { from, to }
              imageInputRef.current?.click()
            }}
          >
            <ImagePlus aria-hidden="true" />
          </button>
          {action('Wstaw tabelę', 'Wstaw tabelę 3 na 3', <Table2 aria-hidden="true" />, () => editor.chain().focus().insertTable({ rows: 3, cols: 3, withHeaderRow: true }).run())}
          <input
            ref={imageInputRef}
            className="note-editor__file-input"
            type="file"
            accept="image/*"
            aria-label="Wybierz obraz do wstawienia w tekście"
            onChange={insertInlineImage}
          />
        </div>
        {imageError && <span className="note-editor__image-error" role="alert">{imageError}</span>}
        <div className="note-editor__format-toolbar note-editor__format-toolbar--table" role="toolbar" aria-label="Edycja tabeli">
          {action('Dodaj wiersz', 'Dodaj wiersz poniżej', <span className="note-editor__toolbar-icon"><ListPlus aria-hidden="true" /><Plus aria-hidden="true" /></span>, () => editor.chain().focus().addRowAfter().run(), false, !activeToolbarState.table)}
          {action('Usuń wiersz', 'Usuń bieżący wiersz', <ListMinus aria-hidden="true" />, () => editor.chain().focus().deleteRow().run(), false, !activeToolbarState.table)}
          {action('Dodaj kolumnę', 'Dodaj kolumnę po bieżącej', <span className="note-editor__toolbar-icon"><Columns3 aria-hidden="true" /><Plus aria-hidden="true" /></span>, () => editor.chain().focus().addColumnAfter().run(), false, !activeToolbarState.table)}
          {action('Usuń kolumnę', 'Usuń bieżącą kolumnę', <span className="note-editor__toolbar-icon"><Columns3 aria-hidden="true" /><Minus aria-hidden="true" /></span>, () => editor.chain().focus().deleteColumn().run(), false, !activeToolbarState.table)}
          {action('Scal komórki', 'Scal zaznaczone komórki', <Merge aria-hidden="true" />, () => editor.chain().focus().mergeCells().run(), false, !activeToolbarState.canMergeCells)}
          {action('Podziel komórkę', 'Podziel komórkę', <Split aria-hidden="true" />, () => editor.chain().focus().splitCell().run(), false, !activeToolbarState.canSplitCell)}
          {action('Usuń tabelę', 'Usuń tabelę', <Trash2 aria-hidden="true" />, () => editor.chain().focus().deleteTable().run(), false, !activeToolbarState.table)}
        </div>
      </div>}
      <div
        className={`note-editor__content${fillCanvas ? ' note-editor__content--canvas' : ''}`}
        style={fillCanvas ? undefined : { height: `${block.height ?? 106}px` }}
        onDoubleClick={(event) => {
          const view = editor.view
          const clickedParagraph = event.target instanceof Element
            ? event.target.closest('p')
            : null
          const emptyParagraph = clickedParagraph && view.dom.contains(clickedParagraph) && clickedParagraph.textContent === ''
            ? clickedParagraph
            : null
          const clickedText = clickedParagraph && !emptyParagraph
            ? (() => {
              const range = document.createRange()
              range.selectNodeContents(clickedParagraph)
              return Array.from(range.getClientRects()).some((rect) => (
                rect.width > 0
                && rect.height > 0
                && event.clientX >= rect.left
                && event.clientX <= rect.right
                && event.clientY >= rect.top
                && event.clientY <= rect.bottom
              ))
            })()
            : false
          const styles = window.getComputedStyle(view.dom)
          const leftBorder = Number.parseFloat(styles.borderLeftWidth) || 0
          const topBorder = Number.parseFloat(styles.borderTopWidth) || 0
          const left = Math.max(0, Math.min(
            view.dom.clientWidth - leftBorder * 2,
            event.clientX - view.dom.getBoundingClientRect().left - leftBorder,
          ))
          const top = Math.max(0, event.clientY - view.dom.getBoundingClientRect().top - topBorder)
          if (fillCanvas && emptyParagraph) {
            const domPosition = view.posAtDOM(emptyParagraph, 0)
            const resolved = view.state.doc.resolve(domPosition)
            let depth = resolved.depth
            while (depth > 0 && resolved.node(depth).type.name !== 'paragraph') depth -= 1
            if (depth > 0) {
              const nodePosition = resolved.before(depth)
              const paragraphNode = resolved.node(depth)
              const transaction = view.state.tr.setNodeMarkup(nodePosition, undefined, {
                ...paragraphNode.attrs,
                canvasIndent: left,
                canvasTop: top,
              })
              transaction.setSelection(TextSelection.create(transaction.doc, nodePosition + 1))
              view.dispatch(transaction)
              view.focus()
              return
            }
          }
          if (fillCanvas && !clickedText) {
            const escapedLeft = left.toFixed(2)
            const escapedTop = top.toFixed(2)
            editor.chain()
              .focus('end')
              .insertContent(`<p style="position: absolute; left: ${escapedLeft}px; top: ${escapedTop}px; z-index: 0; margin: 0"><br></p>`)
              .run()
            return
          }
          const position = view.posAtCoords({ left: event.clientX, top: event.clientY })?.pos
          if (position === undefined) editor.chain().focus('end').run()
          else editor.chain().focus().setTextSelection(position).run()
        }}
      >
        <EditorContent editor={editor} />
      </div>
    </>
  )
}
