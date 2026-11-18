type Bounds = {
  left: number
  top: number
  right: number
  bottom: number
}

const minimumGap = 8

export function hasBlockOverlap(canvas: HTMLElement, blockId: string, bounds: Bounds): boolean {
  return Array.from(canvas.querySelectorAll<HTMLElement>('.note-editor__block')).some((block) => {
    if (block.dataset.blockId === blockId) return false
    const other = block.getBoundingClientRect()
    return bounds.left < other.right + minimumGap
      && bounds.right + minimumGap > other.left
      && bounds.top < other.bottom + minimumGap
      && bounds.bottom + minimumGap > other.top
  })
}

export function findFreePosition(
  canvas: HTMLElement,
  preferred: { x: number; y: number },
  width: number,
  height: number,
  blockId = '',
): { x: number; y: number } {
  const canvasBounds = canvas.getBoundingClientRect()
  if (canvasBounds.width === 0) return { x: preferred.x, y: preferred.y }
  const maxX = Math.max(0, 100 - width)
  const maxY = Math.max(canvas.scrollHeight, ...Array.from(canvas.querySelectorAll<HTMLElement>('.note-editor__block'))
    .map((block) => block.offsetTop + block.offsetHeight)) + 1600
  const step = 24
  const maxRadius = maxY + canvasBounds.width

  for (let radius = 0; radius <= maxRadius; radius += step) {
    for (let deltaY = -radius; deltaY <= radius; deltaY += step) {
      const deltaX = radius - Math.abs(deltaY)
      const candidates = deltaX === 0 ? [0] : [-deltaX, deltaX]
      for (const candidateX of candidates) {
        const x = Math.max(0, Math.min(maxX, preferred.x + (candidateX / canvasBounds.width) * 100))
        const y = Math.max(0, preferred.y + deltaY)
        const candidate = {
          left: canvasBounds.left + (x / 100) * canvasBounds.width,
          top: canvasBounds.top + y,
          right: canvasBounds.left + ((x + width) / 100) * canvasBounds.width,
          bottom: canvasBounds.top + y + height,
        }
        if (!hasBlockOverlap(canvas, blockId, candidate)) return { x, y }
      }
    }
  }
  return { x: preferred.x, y: maxY }
}