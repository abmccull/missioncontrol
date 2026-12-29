// @ts-check
import path from 'node:path'

const SAFE_SEGMENT = /^[A-Za-z0-9._-]+$/

/**
 * Return a single path segment with directory components stripped.
 * Rejects empty names, `.`, `..`, and names with unexpected characters.
 * @param {unknown} value
 * @returns {string | null}
 */
export function safeBasename(value) {
  if (typeof value !== 'string') return null
  const trimmed = value.trim()
  if (!trimmed) return null
  const base = path.basename(trimmed)
  if (base !== trimmed) return null
  if (base === '.' || base === '..') return null
  if (!SAFE_SEGMENT.test(base)) return null
  return base
}

/**
 * Resolve `filename` inside `root` and reject any path that escapes `root`.
 * @param {string} root
 * @param {string} filename
 * @returns {string | null}
 */
export function resolveInside(root, filename) {
  const base = safeBasename(filename)
  if (!base) return null
  const resolvedRoot = path.resolve(root)
  const resolved = path.resolve(resolvedRoot, base)
  const prefix = resolvedRoot.endsWith(path.sep) ? resolvedRoot : resolvedRoot + path.sep
  if (resolved !== resolvedRoot && !resolved.startsWith(prefix)) return null
  return resolved
}

/**
 * Normalize a mission id from a URL param into a `.md` filename.
 * @param {unknown} id
 * @returns {string | null}
 */
export function missionFilename(id) {
  if (typeof id !== 'string' || !id.trim()) return null
  const raw = id.trim()
  const withExt = raw.endsWith('.md') ? raw : `${raw}.md`
  return safeBasename(withExt)
}

/**
 * Restrict agent directory names to known-safe identifiers.
 * @param {unknown} name
 * @returns {string | null}
 */
export function safeAgentId(name) {
  if (typeof name !== 'string') return null
  const id = name.trim().toLowerCase()
  if (!/^[a-z0-9_-]+$/.test(id)) return null
  return id
}
