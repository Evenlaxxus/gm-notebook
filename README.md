# GM Notebook

React application for campaign notes, a graph-based notebook tree, and free-positioned text/image blocks.

## Project structure

```text
src/
  app/                    Application shell and component-level Sass partials
    styles/               Sidebar, graph view, drawer, dialog, and status styles
  domain/                 Notebook types, tree operations, and sample data
  features/
    editor/               Note canvas and NoteEditor.scss
    graph/                React Flow tree visualization and TreeGraph.scss
  styles/
    _tokens.scss          Shared Sass and runtime CSS design tokens
    _global.scss          Browser reset and global typography
  storage/                IndexedDB persistence and storage tests
  test/                   Shared test setup
  App.tsx                 Stable application entry re-export
  main.tsx                React DOM bootstrap
  index.scss              Global Sass entry point
```

`App.tsx` is kept as a small compatibility entry point. The application implementation lives in `app/App.tsx`.
Styles use Sass modules and BEM class names (`block__element--modifier`). Shared colors, surfaces, shadows, and breakpoints are defined in `styles/_tokens.scss`.

Notebook data is saved automatically in the browser. Use **Eksportuj** to download a JSON backup (including images), or **Wczytaj plik** to replace the current notebook from a previously exported file.

Text blocks use a rich-text editor with bold, italic, underline, strikethrough, bullet and numbered lists, undo/redo, and editable tables. Tables support resizing, adding and removing rows and columns, and merging or splitting cells. Existing plain-text blocks are preserved and converted to editable rich text when opened.

## Commands

- `npm run dev` starts the Vite development server.
- `npm test` runs the Vitest suite once.
- `npm run test:watch` runs Vitest in watch mode.
- `npm run build` runs the TypeScript check and production build.
- `npm run lint` runs ESLint.
