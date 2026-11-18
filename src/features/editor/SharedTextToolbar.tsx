import { useEditorState } from '@tiptap/react'
import type { Editor } from '@tiptap/core'
import { AlignLeft, AlignRight, Bold, Columns3, ImagePlus, Italic, List, ListMinus, ListOrdered, ListPlus, Merge, Minus, Plus, Redo2, Split, Strikethrough, Table2, Trash2, Underline, Undo2 } from 'lucide-react'
import type { ReactNode } from 'react'

type SharedTextToolbarProps = {
  editor: Editor | null
  runCommand: (command: (editor: Editor) => void) => void
  onInsertImage: () => void
  onInsertTable: () => void
}

export default function SharedTextToolbar({ editor, runCommand, onInsertImage, onInsertTable }: SharedTextToolbarProps) {
  const state = useEditorState({
    editor,
    selector: ({ editor: currentEditor }) => currentEditor ? {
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
      inlineImageLeft: currentEditor.isActive('inlineImage') && currentEditor.getAttributes('inlineImage').float === 'left',
      inlineImageRight: currentEditor.isActive('inlineImage') && currentEditor.getAttributes('inlineImage').float === 'right',
    } : null,
  })

  const active = state ?? {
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

  function action(label: string, title: string, icon: ReactNode, run: (editor: Editor) => void, pressed = false, disabled = false) {
    return (
      <button
        key={label}
        type="button"
        aria-label={label}
        title={title}
        aria-pressed={pressed}
        disabled={disabled}
        onMouseDown={(event) => event.preventDefault()}
        onClick={() => runCommand(run)}
      >
        {icon}
      </button>
    )
  }

  return (
    <div className="note-editor__shared-tools">
      <div className="note-editor__format-toolbar" role="toolbar" aria-label="Formatowanie i wstawianie elementów">
        {action('Pogrubienie', 'Pogrubienie', <Bold aria-hidden="true" />, (current) => { current.chain().focus().toggleBold().run() }, active.bold)}
        {action('Kursywa', 'Kursywa', <Italic aria-hidden="true" />, (current) => { current.chain().focus().toggleItalic().run() }, active.italic)}
        {action('Podkreślenie', 'Podkreślenie', <Underline aria-hidden="true" />, (current) => { current.chain().focus().toggleUnderline().run() }, active.underline)}
        {action('Przekreślenie', 'Przekreślenie', <Strikethrough aria-hidden="true" />, (current) => { current.chain().focus().toggleStrike().run() }, active.strike)}
        {action('Lista punktowana', 'Lista punktowana', <List aria-hidden="true" />, (current) => { current.chain().focus().toggleBulletList().run() }, active.bulletList)}
        {action('Lista numerowana', 'Lista numerowana', <ListOrdered aria-hidden="true" />, (current) => { current.chain().focus().toggleOrderedList().run() }, active.orderedList)}
        {action('Cofnij', 'Cofnij', <Undo2 aria-hidden="true" />, (current) => { current.chain().focus().undo().run() }, false, !active.canUndo)}
        {action('Ponów', 'Ponów', <Redo2 aria-hidden="true" />, (current) => { current.chain().focus().redo().run() }, false, !active.canRedo)}
        {action('Usuń obraz', 'Usuń zaznaczony obraz w tekście', <Trash2 aria-hidden="true" />, (current) => { current.chain().focus().deleteSelection().run() }, active.inlineImage, !active.inlineImage)}
        {action('Obraz po lewej', 'Ustaw zaznaczony obraz po lewej', <AlignLeft aria-hidden="true" />, (current) => { current.chain().focus().updateAttributes('inlineImage', { float: 'left' }).run() }, active.inlineImageLeft, !active.inlineImage)}
        {action('Obraz po prawej', 'Ustaw zaznaczony obraz po prawej', <AlignRight aria-hidden="true" />, (current) => { current.chain().focus().updateAttributes('inlineImage', { float: 'right' }).run() }, active.inlineImageRight, !active.inlineImage)}
        <button type="button" aria-label="Dodaj obraz" title="Dodaj obraz do notatki" aria-pressed={false} onMouseDown={(event) => event.preventDefault()} onClick={onInsertImage}>
          <ImagePlus aria-hidden="true" />
        </button>
        <button type="button" aria-label="Wstaw tabelę" title="Wstaw tabelę 3 na 3 w nowej ramce" aria-pressed={false} onMouseDown={(event) => event.preventDefault()} onClick={onInsertTable}>
          <Table2 aria-hidden="true" />
        </button>
      </div>
      <div className="note-editor__format-toolbar note-editor__format-toolbar--table" role="toolbar" aria-label="Edycja tabeli">
        {action('Dodaj wiersz', 'Dodaj wiersz poniżej', <span className="note-editor__toolbar-icon"><ListPlus aria-hidden="true" /><Plus aria-hidden="true" /></span>, (current) => { current.chain().focus().addRowAfter().run() }, false, !active.table)}
        {action('Usuń wiersz', 'Usuń bieżący wiersz', <ListMinus aria-hidden="true" />, (current) => { current.chain().focus().deleteRow().run() }, false, !active.table)}
        {action('Dodaj kolumnę', 'Dodaj kolumnę po bieżącej', <span className="note-editor__toolbar-icon"><Columns3 aria-hidden="true" /><Plus aria-hidden="true" /></span>, (current) => { current.chain().focus().addColumnAfter().run() }, false, !active.table)}
        {action('Usuń kolumnę', 'Usuń bieżącą kolumnę', <span className="note-editor__toolbar-icon"><Columns3 aria-hidden="true" /><Minus aria-hidden="true" /></span>, (current) => { current.chain().focus().deleteColumn().run() }, false, !active.table)}
        {action('Scal komórki', 'Scal zaznaczone komórki', <Merge aria-hidden="true" />, (current) => { current.chain().focus().mergeCells().run() }, false, !active.canMergeCells)}
        {action('Podziel komórkę', 'Podziel komórkę', <Split aria-hidden="true" />, (current) => { current.chain().focus().splitCell().run() }, false, !active.canSplitCell)}
        {action('Usuń tabelę', 'Usuń bieżącą tabelę', <Trash2 aria-hidden="true" />, (current) => { current.chain().focus().deleteTable().run() }, false, !active.table)}
      </div>
    </div>
  )
}