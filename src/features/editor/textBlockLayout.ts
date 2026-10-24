type Bounds = {
  left: number
  top: number
  right: number
  bottom: number
}

const minimumGap = 8

export function hasTextBlockOverlap(canvas: HTMLElement, blockId: string, bounds: Bounds): boolean {
  return Array.from(canvas.querySelectorAll<HTMLElement>('.note-editor__block--text')).some((block) => {
    if (block.dataset.blockId === blockId) return false
    const other = block.getBoundingClientRect()
    return bounds.left < other.right + minimumGap
      && bounds.right + minimumGap > other.left
      && bounds.top < other.bottom + minimumGap
      && bounds.bottom + minimumGap > other.top
  })
}