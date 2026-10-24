import { EditorContent, useEditor, useEditorState } from '@tiptap/react'
import { StarterKit } from '@tiptap/starter-kit'
import { Table, TableCell, TableHeader, TableRow } from '@tiptap/extension-table'
import { Bold, Columns3, Italic, List, ListMinus, ListOrdered, ListPlus, Merge, Minus, Plus, Redo2, Split, Strikethrough, Table2, Trash2, Underline, Undo2 } from 'lucide-react'
import { useState, type ReactNode, type PointerEvent as ReactPointerEvent, type KeyboardEvent as ReactKeyboardEvent } from 'react'
import type { TextBlock } from '../../domain/model'

type TextBlockEditorProps = {
  block: TextBlock
  onChange: (html: string) => void
  onResizeStart: (event: ReactPointerEvent<HTMLButtonElement>, block: TextBlock) => void
  onResize: (event: ReactPointerEvent<HTMLButtonElement>, blockId: string) => void
  onResizeEnd: (event: ReactPointerEvent<HTMLButtonElement>) => void
  onResizeKeyDown: (event: ReactKeyboardEvent<HTMLButtonElement>, block: TextBlock) => void
}

const extensions = [
  StarterKit.configure({ link: false }),
  Table.configure({ resizable: true }),
  TableRow,
  TableHeader,
  TableCell,
]

function escapeHtml(value: string): string {
  return value.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;')
}

function legacyTextToHtml(text: string): string {
  return text.split(/\n{2,}/).map((paragraph) => (
    `<p>${escapeHtml(paragraph).replaceAll('\n', '<br>') || '<br>'}</p>`
  )).join('')
}

export default function TextBlockEditor({
  block,
  onChange,
  onResizeStart,
  onResize,
  onResizeEnd,
  onResizeKeyDown,
}: TextBlockEditorProps) {
  const [isFocused, setIsFocused] = useState(false)
  const editor = useEditor({
    extensions,
    content: block.contentFormat === 'html' ? block.text : legacyTextToHtml(block.text),
    immediatelyRender: false,
    editorProps: {
      attributes: {
        'aria-label': 'Tresc bloku tekstowego',
        class: 'note-editor__prose',
      },
    },
    onUpdate: ({ editor: currentEditor }) => onChange(currentEditor.getHTML()),
    onFocus: () => setIsFocused(true),
    onBlur: () => setIsFocused(false),
  }, [block.id])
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

  return (
    <>
      <div className={`note-editor__text-tools${isFocused ? ' note-editor__text-tools--visible' : ''}`}>
        <div className="note-editor__format-toolbar" role="toolbar" aria-label="Formatowanie tekstu">
          {action('Pogrubienie', 'Pogrubienie', <Bold aria-hidden="true" />, () => editor.chain().focus().toggleBold().run(), activeToolbarState.bold)}
          {action('Kursywa', 'Kursywa', <Italic aria-hidden="true" />, () => editor.chain().focus().toggleItalic().run(), activeToolbarState.italic)}
          {action('Podkreślenie', 'Podkreślenie', <Underline aria-hidden="true" />, () => editor.chain().focus().toggleUnderline().run(), activeToolbarState.underline)}
          {action('Przekreślenie', 'Przekreślenie', <Strikethrough aria-hidden="true" />, () => editor.chain().focus().toggleStrike().run(), activeToolbarState.strike)}
          {action('Lista punktowana', 'Lista punktowana', <List aria-hidden="true" />, () => editor.chain().focus().toggleBulletList().run(), activeToolbarState.bulletList)}
          {action('Lista numerowana', 'Lista numerowana', <ListOrdered aria-hidden="true" />, () => editor.chain().focus().toggleOrderedList().run(), activeToolbarState.orderedList)}
          {action('Cofnij', 'Cofnij', <Undo2 aria-hidden="true" />, () => editor.chain().focus().undo().run(), false, !activeToolbarState.canUndo)}
          {action('Ponów', 'Ponów', <Redo2 aria-hidden="true" />, () => editor.chain().focus().redo().run(), false, !activeToolbarState.canRedo)}
          {action('Wstaw tabelę', 'Wstaw tabelę 3 na 3', <Table2 aria-hidden="true" />, () => editor.chain().focus().insertTable({ rows: 3, cols: 3, withHeaderRow: true }).run())}
        </div>
        <div className="note-editor__format-toolbar note-editor__format-toolbar--table" role="toolbar" aria-label="Edycja tabeli">
          {action('Dodaj wiersz', 'Dodaj wiersz poniżej', <span className="note-editor__toolbar-icon"><ListPlus aria-hidden="true" /><Plus aria-hidden="true" /></span>, () => editor.chain().focus().addRowAfter().run(), false, !activeToolbarState.table)}
          {action('Usuń wiersz', 'Usuń bieżący wiersz', <ListMinus aria-hidden="true" />, () => editor.chain().focus().deleteRow().run(), false, !activeToolbarState.table)}
          {action('Dodaj kolumnę', 'Dodaj kolumnę po bieżącej', <span className="note-editor__toolbar-icon"><Columns3 aria-hidden="true" /><Plus aria-hidden="true" /></span>, () => editor.chain().focus().addColumnAfter().run(), false, !activeToolbarState.table)}
          {action('Usuń kolumnę', 'Usuń bieżącą kolumnę', <span className="note-editor__toolbar-icon"><Columns3 aria-hidden="true" /><Minus aria-hidden="true" /></span>, () => editor.chain().focus().deleteColumn().run(), false, !activeToolbarState.table)}
          {action('Scal komórki', 'Scal zaznaczone komórki', <Merge aria-hidden="true" />, () => editor.chain().focus().mergeCells().run(), false, !activeToolbarState.canMergeCells)}
          {action('Podziel komórkę', 'Podziel komórkę', <Split aria-hidden="true" />, () => editor.chain().focus().splitCell().run(), false, !activeToolbarState.canSplitCell)}
          {action('Usuń tabelę', 'Usuń tabelę', <Trash2 aria-hidden="true" />, () => editor.chain().focus().deleteTable().run(), false, !activeToolbarState.table)}
        </div>
      </div>
      <div className="note-editor__content" style={{ height: `${block.height ?? 106}px` }}>
        <EditorContent editor={editor} />
      </div>
      <button
        className="note-editor__text-resize"
        type="button"
        aria-label="Zmien szerokosc i wysokosc bloku tekstowego"
        title="Przeciagnij, aby zmienic szerokosc i wysokosc"
        onPointerDown={(event) => onResizeStart(event, block)}
        onPointerMove={(event) => onResize(event, block.id)}
        onPointerUp={onResizeEnd}
        onPointerCancel={onResizeEnd}
        onLostPointerCapture={onResizeEnd}
        onKeyDown={(event) => onResizeKeyDown(event, block)}
      />
    </>
  )
}
