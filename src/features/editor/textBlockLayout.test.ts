import { describe, expect, it, vi } from 'vitest'
import { hasBlockOverlap } from './textBlockLayout'

function createBounds(left: number, top: number, right: number, bottom: number): DOMRect {
  return {
    left,
    top,
    right,
    bottom,
    width: right - left,
    height: bottom - top,
    x: left,
    y: top,
    toJSON: () => ({}),
  }
}

describe('hasBlockOverlap', () => {
  it('only treats intersecting frame bounds as overlapping', () => {
    const canvas = document.createElement('div')
    const otherFrame = document.createElement('div')
    otherFrame.className = 'note-editor__block'
    otherFrame.dataset.blockId = 'other'
    vi.spyOn(otherFrame, 'getBoundingClientRect').mockReturnValue(createBounds(100, 100, 200, 200))
    canvas.append(otherFrame)

    expect(hasBlockOverlap(canvas, 'moving', createBounds(200, 100, 250, 150))).toBe(false)
    expect(hasBlockOverlap(canvas, 'moving', createBounds(201, 100, 251, 150))).toBe(false)
    expect(hasBlockOverlap(canvas, 'moving', createBounds(199, 100, 249, 150))).toBe(true)
  })
})
