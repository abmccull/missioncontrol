// @ts-check

/**
 * Read the configured API token. Empty/undefined means auth is disabled.
 * @param {NodeJS.ProcessEnv} [env]
 * @returns {string | null}
 */
export function getApiToken(env = process.env) {
  const token = env.MISSIONCONTROL_API_TOKEN
  if (typeof token !== 'string') return null
  const trimmed = token.trim()
  return trimmed ? trimmed : null
}

/**
 * Extract a bearer or X-API-Token value from request headers.
 * @param {{ get: (name: string) => string | undefined | null }} req
 * @returns {string | null}
 */
export function readRequestToken(req) {
  const header = req.get('authorization')
  if (header && header.toLowerCase().startsWith('bearer ')) {
    return header.slice(7).trim()
  }
  const alt = req.get('x-api-token')
  return alt ? alt.trim() : null
}

/**
 * Express middleware: when a token is configured, require it for /api except /api/health.
 * WebSocket upgrades are checked separately.
 * @param {string | null} token
 * @returns {import('express').RequestHandler}
 */
export function requireApiToken(token) {
  return (req, res, next) => {
    if (!token) {
      next()
      return
    }
    const requestPath = req.path.toLowerCase()
    if (requestPath === '/api/health' || requestPath === '/health') {
      next()
      return
    }
    if (!requestPath.startsWith('/api')) {
      next()
      return
    }
    const provided = readRequestToken(req)
    if (provided && provided === token) {
      next()
      return
    }
    res.status(401).json({ error: 'Unauthorized' })
  }
}

/**
 * @param {string | null} token
 * @param {{ headers: Record<string, string | string[] | undefined>, url?: string }} req
 */
export function isWebSocketAuthorized(token, req) {
  if (!token) return true
  try {
    const host = req.headers.host || 'localhost'
    const url = new URL(req.url || '/', `http://${host}`)
    const queryToken = url.searchParams.get('token')
    if (queryToken && queryToken === token) return true
  } catch {
    // Ignore malformed URLs and fall through to header checks.
  }
  const header = req.headers.authorization
  if (typeof header === 'string' && header.toLowerCase().startsWith('bearer ')) {
    return header.slice(7).trim() === token
  }
  const alt = req.headers['x-api-token']
  return typeof alt === 'string' && alt.trim() === token
}
