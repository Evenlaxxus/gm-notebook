export function parseCounterExpression(expression: string): number | null {
  const normalized = expression.replace(/\s+/g, '')
  if (!normalized) return null

  const terms = normalized.match(/[+-]?\d+(?:\.\d+)?/g)
  if (!terms || terms.join('') !== normalized) return null

  const result = terms.reduce((sum, term) => sum + Number(term), 0)
  return Number.isFinite(result) ? result : null
}
