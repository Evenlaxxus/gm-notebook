import type { TextBlock } from '../../domain/model'

function escapeHtml(value: string): string {
  return value.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;')
}

export function plainTextToHtml(text: string): string {
  return text.split(/\n{2,}/).map((paragraph) => (
    `<p>${escapeHtml(paragraph).replaceAll('\n', '<br>') || '<br>'}</p>`
  )).join('')
}

export function textBlockToHtml(block: TextBlock): string {
  return block.contentFormat === 'html' ? block.text : plainTextToHtml(block.text)
}
