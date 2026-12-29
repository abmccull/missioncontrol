// @ts-check

/**
 * Human-readable age for a timestamp.
 * @param {string | number | Date} dateStr
 * @param {number} [nowMs]
 * @returns {string}
 */
export function getAge(dateStr, nowMs = Date.now()) {
  const created = new Date(dateStr)
  if (Number.isNaN(created.getTime())) return 'unknown'
  const diffMs = Math.max(0, nowMs - created.getTime())
  const diffHours = Math.floor(diffMs / (1000 * 60 * 60))
  const diffDays = Math.floor(diffHours / 24)

  if (diffDays > 0) return `${diffDays}d ago`
  if (diffHours > 0) return `${diffHours}h ago`
  return 'just now'
}

/**
 * Feed-style relative label from an age in minutes.
 * @param {number} ageMinutes
 * @returns {string}
 */
export function formatAgeMinutes(ageMinutes) {
  if (ageMinutes < 5) return 'just now'
  return `${Math.round(ageMinutes)}m ago`
}

/**
 * Sort key for feed items labeled "just now" or "Nm ago".
 * @param {string} time
 * @returns {number}
 */
export function feedTimeRank(time) {
  if (time === 'just now') return 0
  const parsed = Number.parseInt(time, 10)
  return Number.isFinite(parsed) ? parsed : 999
}
