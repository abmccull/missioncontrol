// @ts-check

/**
 * @typedef {{ VITE_API_URL?: string, VITE_WS_URL?: string, VITE_API_TOKEN?: string }} ApiEnv
 */

/**
 * Resolve the API base URL. Empty string means same-origin (Vite proxy / production server).
 * @param {ApiEnv} [env]
 */
export function getApiBaseUrl(env = import.meta.env) {
  const configured = env?.VITE_API_URL
  if (typeof configured === 'string' && configured.trim()) {
    return configured.replace(/\/$/, '')
  }
  return ''
}

/**
 * Resolve the WebSocket URL. Defaults to same-origin `/ws`.
 * @param {ApiEnv} [env]
 * @param {{ protocol: string, host: string }} [locationLike]
 */
export function getWebSocketUrl(env = import.meta.env, locationLike = globalThis.location) {
  const configured = env?.VITE_WS_URL
  const protocol = locationLike?.protocol === 'https:' ? 'wss:' : 'ws:'
  const host = locationLike?.host || 'localhost:3000'
  const base = typeof configured === 'string' && configured.trim()
    ? configured.trim()
    : `${protocol}//${host}/ws`
  return appendWsToken(base, env?.VITE_API_TOKEN)
}

/**
 * @param {string} url
 * @param {string | undefined} token
 */
function appendWsToken(url, token) {
  if (typeof token !== 'string' || !token.trim()) return url
  const parsed = new URL(url)
  parsed.searchParams.set('token', token.trim())
  return parsed.toString()
}

/**
 * Headers for API requests, including an optional dashboard token.
 * @param {ApiEnv} [env]
 * @param {Record<string, string>} [extra]
 */
export function apiHeaders(env = import.meta.env, extra = {}) {
  /** @type {Record<string, string>} */
  const headers = { ...extra }
  const token = env?.VITE_API_TOKEN
  if (typeof token === 'string' && token.trim()) {
    headers.Authorization = `Bearer ${token.trim()}`
  }
  return headers
}

/**
 * @param {string} path
 * @param {RequestInit} [options]
 * @param {ApiEnv} [env]
 */
export async function apiFetch(path, options = {}, env = import.meta.env) {
  const base = getApiBaseUrl(env)
  const headers = apiHeaders(env, /** @type {Record<string, string>} */ (options.headers || {}))
  return fetch(`${base}${path}`, { ...options, headers })
}
