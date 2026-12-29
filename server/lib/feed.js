// @ts-check
import { feedTimeRank, formatAgeMinutes } from './time.js'

/**
 * @typedef {object} FeedItem
 * @property {string} id
 * @property {string} agent
 * @property {string} action
 * @property {string} target
 * @property {string} time
 * @property {string} type
 */

/**
 * Build feed items from a WORKING.md file.
 * @param {string} agentDir
 * @param {string} content
 * @param {number} ageMinutes
 * @param {number} [nowMs]
 * @returns {FeedItem[]}
 */
export function feedFromWorkingFile(agentDir, content, ageMinutes, nowMs = Date.now()) {
  if (ageMinutes >= 60) return []

  /** @type {FeedItem[]} */
  const feed = []
  const lines = content.split('\n')
  const time = formatAgeMinutes(ageMinutes)
  let inSummary = false
  let bulletIndex = 0

  for (const line of lines) {
    if (line.includes('This Session') || line.includes('Summary')) inSummary = true
    if (inSummary && line.trim().startsWith('-')) {
      feed.push({
        id: `${agentDir}-bullet-${bulletIndex}-${nowMs}`,
        agent: agentDir.toUpperCase(),
        action: 'completed',
        target: line.replace(/^[-*]\s*/, '').slice(0, 60),
        time,
        type: 'task',
      })
      bulletIndex += 1
    }
  }

  const taskMatch = content.match(/Current(?:\s+Task)?:\s*(.+)/i)
  if (taskMatch) {
    feed.push({
      id: `${agentDir}-status-${nowMs}`,
      agent: agentDir.toUpperCase(),
      action: 'is working on',
      target: taskMatch[1].replace(/\*+/g, '').trim().slice(0, 50),
      time,
      type: 'status',
    })
  }

  return feed
}

/**
 * @param {FeedItem[]} feed
 * @param {number} [limit]
 */
export function sortAndLimitFeed(feed, limit = 30) {
  return [...feed]
    .sort((a, b) => feedTimeRank(a.time) - feedTimeRank(b.time))
    .slice(0, limit)
}
