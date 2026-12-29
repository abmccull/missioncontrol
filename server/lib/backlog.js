// @ts-check

/**
 * @typedef {object} BacklogItem
 * @property {number} rank
 * @property {string} title
 * @property {'active' | 'backlog' | 'completed'} section
 * @property {string | null} project
 * @property {string | null} type
 * @property {string | null} scope
 */

/**
 * Parse backlog/priorities.md into ranked items.
 * @param {string} content
 * @returns {BacklogItem[]}
 */
export function parseBacklog(content) {
  /** @type {BacklogItem[]} */
  const items = []
  const lines = content.split('\n')

  /** @type {BacklogItem['section'] | null} */
  let currentSection = null
  /** @type {BacklogItem | null} */
  let currentItem = null

  for (const line of lines) {
    if (line.startsWith('## 🔴 Active')) currentSection = 'active'
    else if (line.startsWith('## 🟡 Backlog')) currentSection = 'backlog'
    else if (line.startsWith('## ✅ Completed')) currentSection = 'completed'

    const itemMatch = line.match(/^###\s*(\d+)\.\s*(.+)/)
    if (itemMatch && currentSection) {
      if (currentItem) items.push(currentItem)
      currentItem = {
        rank: Number.parseInt(itemMatch[1], 10),
        title: itemMatch[2].trim(),
        section: currentSection,
        project: null,
        type: null,
        scope: null,
      }
    }

    if (currentItem) {
      const projectMatch = line.match(/\*\*Project:\*\*\s*(.+)/)
      if (projectMatch) currentItem.project = projectMatch[1].trim()

      const typeMatch = line.match(/\*\*Type:\*\*\s*(.+)/)
      if (typeMatch) currentItem.type = typeMatch[1].trim()

      const scopeMatch = line.match(/\*\*Scope:\*\*\s*(.+)/)
      if (scopeMatch) currentItem.scope = scopeMatch[1].trim()
    }
  }

  if (currentItem) items.push(currentItem)
  return items
}

/**
 * @param {BacklogItem[]} items
 */
export function groupBacklog(items) {
  const active = items.filter((item) => item.section === 'active')
  const backlog = items.filter((item) => item.section === 'backlog')
  const completed = items.filter((item) => item.section === 'completed').slice(-5)
  return {
    nextUp: active[0] || null,
    active,
    backlog,
    recentCompleted: completed,
    totalActive: active.length,
    totalBacklog: backlog.length,
  }
}
