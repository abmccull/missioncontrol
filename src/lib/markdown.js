// @ts-check

/**
 * Escape text for safe HTML interpolation. Kept for tests and any leftover HTML paths.
 * @param {unknown} value
 * @returns {string}
 */
export function escapeHtml(value) {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;')
}

/**
 * Allow only http(s), mailto, and same-origin relative URLs.
 * @param {unknown} href
 * @returns {string}
 */
export function sanitizeHref(href) {
  if (typeof href !== 'string') return '#'
  const trimmed = href.trim()
  if (/^(https?:|mailto:)/i.test(trimmed)) return trimmed
  if (trimmed.startsWith('/') && !trimmed.startsWith('//')) return trimmed
  return '#'
}

/**
 * @typedef {{ type: 'text', value: string } | { type: 'bold' | 'italic' | 'code', value: string } | { type: 'link', value: string, href: string }} InlineNode
 */

/**
 * Tokenize a markdown inline string into safe React-renderable nodes.
 * @param {string} text
 * @returns {InlineNode[]}
 */
export function parseInline(text) {
  /** @type {InlineNode[]} */
  const nodes = []
  const pattern = /(\*\*[^*]+\*\*|\*[^*]+\*|`[^`]+`|\[[^\]]+\]\([^)]+\))/g
  let lastIndex = 0
  let match

  while ((match = pattern.exec(text)) !== null) {
    if (match.index > lastIndex) {
      nodes.push({ type: 'text', value: text.slice(lastIndex, match.index) })
    }
    const token = match[0]
    if (token.startsWith('**') && token.endsWith('**')) {
      nodes.push({ type: 'bold', value: token.slice(2, -2) })
    } else if (token.startsWith('*') && token.endsWith('*')) {
      nodes.push({ type: 'italic', value: token.slice(1, -1) })
    } else if (token.startsWith('`') && token.endsWith('`')) {
      nodes.push({ type: 'code', value: token.slice(1, -1) })
    } else {
      const linkMatch = token.match(/^\[([^\]]+)\]\(([^)]+)\)$/)
      if (linkMatch) {
        nodes.push({ type: 'link', value: linkMatch[1], href: sanitizeHref(linkMatch[2]) })
      } else {
        nodes.push({ type: 'text', value: token })
      }
    }
    lastIndex = match.index + token.length
  }

  if (lastIndex < text.length) {
    nodes.push({ type: 'text', value: text.slice(lastIndex) })
  }

  return nodes
}
