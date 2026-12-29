import { describe, expect, it } from 'vitest'
import { escapeHtml, parseInline, sanitizeHref } from '../src/lib/markdown.js'

describe('escapeHtml', () => {
  it('escapes markup characters', () => {
    expect(escapeHtml('<img src=x onerror=alert(1)>')).toBe('&lt;img src=x onerror=alert(1)&gt;')
  })
})

describe('sanitizeHref', () => {
  it('allows http(s) and relative links', () => {
    expect(sanitizeHref('https://example.com')).toBe('https://example.com')
    expect(sanitizeHref('/docs')).toBe('/docs')
  })

  it('blocks javascript and protocol-relative urls', () => {
    expect(sanitizeHref('javascript:alert(1)')).toBe('#')
    expect(sanitizeHref('//evil.example')).toBe('#')
  })
})

describe('parseInline', () => {
  it('tokenizes bold, italic, code, and links without emitting HTML', () => {
    const nodes = parseInline('Hello **world** and [docs](https://example.com)')
    expect(nodes).toEqual([
      { type: 'text', value: 'Hello ' },
      { type: 'bold', value: 'world' },
      { type: 'text', value: ' and ' },
      { type: 'link', value: 'docs', href: 'https://example.com' },
    ])
  })

  it('neutralizes dangerous link targets', () => {
    const nodes = parseInline('[click](javascript:alert(1))')
    expect(nodes[0]).toMatchObject({ type: 'link', href: '#' })
  })
})
