// @ts-check

/** @typedef {'working' | 'standby' | 'blocked' | 'offline'} AgentStatus */

/**
 * @typedef {object} AgentMeta
 * @property {string} emoji
 * @property {string} role
 * @property {string} color
 */

/** @type {Record<string, AgentMeta>} */
export const AGENT_META = {
  jarvis: { emoji: '🎯', role: 'Chief Orchestrator', color: '#6366f1' },
  hunter: { emoji: '🎯', role: 'Sales & Relationships', color: '#f97316' },
  inbox: { emoji: '📧', role: 'Email Intelligence', color: '#06b6d4' },
  money: { emoji: '💰', role: 'Revenue Intelligence', color: '#22c55e' },
  linkedin: { emoji: '💼', role: 'LinkedIn Growth', color: '#0077b5' },
  xpert: { emoji: '🐦', role: 'X/Twitter', color: '#000000' },
  dispatch: { emoji: '📰', role: 'Newsletter', color: '#8b5cf6' },
  scout: { emoji: '🔍', role: 'Research & Intel', color: '#eab308' },
  forge: { emoji: '🔨', role: 'Builder/Developer', color: '#ef4444' },
  oracle: { emoji: '🔮', role: 'Trading Intelligence', color: '#a855f7' },
  vibe: { emoji: '🎨', role: 'Marketing Systems', color: '#ec4899' },
  sentinel: { emoji: '🛡️', role: 'Security & Ops', color: '#6b7280' },
  nexus: { emoji: '🔗', role: 'System Intelligence', color: '#14b8a6' },
  claw: { emoji: '🦀', role: 'OpenClaw Specialist', color: '#f43f5e' },
  critic: { emoji: '🎭', role: 'Quality Control', color: '#84cc16' },
}

export const AGENT_IDS = Object.keys(AGENT_META)

/** @type {Record<AgentStatus, number>} */
export const STATUS_ORDER = { working: 0, blocked: 1, standby: 2, offline: 3 }

/**
 * @param {string} agentDir
 */
export function parseAgentSoul(agentDir) {
  const meta = AGENT_META[agentDir.toLowerCase()] || { emoji: '🤖', role: 'Agent', color: '#6b7280' }
  return {
    name: agentDir.toUpperCase(),
    emoji: meta.emoji || '🤖',
    role: meta.role || 'Agent',
    color: meta.color || '#6b7280',
    dir: agentDir,
  }
}

/**
 * Map dashboard/state.json status values onto UI statuses.
 * @param {unknown} raw
 * @returns {AgentStatus | null}
 */
export function mapStateStatus(raw) {
  if (typeof raw !== 'string') return null
  const status = raw.toLowerCase()
  if (status === 'active' || status === 'working') return 'working'
  if (status === 'blocked') return 'blocked'
  if (status === 'idle' || status === 'standby') return 'standby'
  if (status === 'offline') return 'offline'
  return null
}

/**
 * Derive status from WORKING.md mtime.
 * ACTIVE: < 2 min, STANDBY: < 30 min, otherwise OFFLINE.
 * @param {number} mtimeMs
 * @param {number} [nowMs]
 * @returns {AgentStatus}
 */
export function statusFromMtime(mtimeMs, nowMs = Date.now()) {
  const ageMinutes = (nowMs - mtimeMs) / 1000 / 60
  if (ageMinutes < 2) return 'working'
  if (ageMinutes < 30) return 'standby'
  return 'offline'
}

/**
 * Extract a current-task snippet from WORKING.md.
 * @param {string} content
 * @returns {string | null}
 */
export function parseCurrentTask(content) {
  const current = content.match(/Current(?:\s+Task)?:\s*(.+)/i)
  if (current) return current[1].replace(/\*+/g, '').trim().slice(0, 60)
  return null
}

/**
 * @template {{ status: string }} T
 * @param {T[]} agents
 * @returns {T[]}
 */
export function sortAgentsByStatus(agents) {
  return [...agents].sort((a, b) => {
    const left = STATUS_ORDER[/** @type {AgentStatus} */ (a.status)] ?? 99
    const right = STATUS_ORDER[/** @type {AgentStatus} */ (b.status)] ?? 99
    return left - right
  })
}

/**
 * Map metrics WORKING.md status text onto summary buckets.
 * @param {string} status
 * @returns {'active' | 'blocked' | 'idle' | 'unknown'}
 */
export function mapMetricsStatus(status) {
  const value = status.toLowerCase()
  if (value.includes('active') || value.includes('working')) return 'active'
  if (value.includes('block')) return 'blocked'
  if (value.includes('idle') || value.includes('standby')) return 'idle'
  return 'unknown'
}
