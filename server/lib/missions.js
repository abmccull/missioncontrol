// @ts-check
import { safeAgentId } from './paths.js'
import { getAge } from './time.js'

const PRIORITIES = new Set(['low', 'medium', 'high', 'critical'])
const STATUSES = new Set(['queue', 'progress', 'review', 'done', 'blocked'])

/**
 * @typedef {object} Mission
 * @property {string} id
 * @property {string} title
 * @property {string} description
 * @property {string} status
 * @property {string} priority
 * @property {string | null} agent
 * @property {string[]} tags
 * @property {string} created
 */

/**
 * @param {unknown} value
 * @returns {string}
 */
export function sanitizeFrontmatterValue(value) {
  return String(value ?? '')
    .replace(/[\r\n]+/g, ' ')
    .replace(/:/g, ' -')
    .trim()
}

/**
 * @param {string} title
 * @returns {string}
 */
export function slugifyTitle(title) {
  return title
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 50)
}

/**
 * Build a filesystem-safe mission filename.
 * @param {string} title
 * @param {unknown} assignedTo
 * @returns {string}
 */
export function missionFileName(title, assignedTo) {
  const slug = slugifyTitle(title) || 'untitled'
  const agent = typeof assignedTo === 'string' ? safeAgentId(assignedTo) : null
  return `${agent || 'task'}-${slug}.md`
}

/**
 * @param {unknown} value
 * @param {string} fallback
 */
export function normalizePriority(value, fallback = 'medium') {
  if (typeof value !== 'string') return fallback
  const priority = value.toLowerCase()
  return PRIORITIES.has(priority) ? priority : fallback
}

/**
 * @param {unknown} value
 * @param {string} fallback
 */
export function normalizeStatus(value, fallback = 'queue') {
  if (typeof value !== 'string') return fallback
  const status = value.toLowerCase()
  return STATUSES.has(status) ? status : fallback
}

/**
 * Parse YAML-like frontmatter if present.
 * @param {string} content
 * @returns {Record<string, string>}
 */
export function parseFrontmatter(content) {
  const match = content.match(/^---\n([\s\S]*?)\n---/)
  if (!match) return {}
  /** @type {Record<string, string>} */
  const data = {}
  for (const line of match[1].split('\n')) {
    const idx = line.indexOf(':')
    if (idx === -1) continue
    const key = line.slice(0, idx).trim()
    const value = line.slice(idx + 1).trim()
    if (key) data[key] = value
  }
  return data
}

/**
 * @param {string} content
 * @param {string} filename
 * @returns {Mission}
 */
export function parseMissionFile(content, filename) {
  const frontmatter = parseFrontmatter(content)
  const titleMatch = content.match(/^#\s*(.+)/m)
  const rawTitle = frontmatter.title
    || (titleMatch ? titleMatch[1].replace(/^(FORGE|Task|Mission):\s*/i, '').trim() : filename.replace(/\.md$/, ''))
  const title = rawTitle.slice(0, 50)

  const statusLineMatch = content.match(/\*?\*?Status:\*?\*?\s*(.+)/i)
  const statusHeadingMatch = content.match(/^##\s*Status\s*\n+([^\n#]+)/im)
  const statusLine = (statusLineMatch ? statusLineMatch[1] : statusHeadingMatch ? statusHeadingMatch[1] : '').replace(/^\*+\s*/, '')

  let status = normalizeStatus(frontmatter.status, 'queue')
  if (!frontmatter.status) {
    if (statusLine.includes('✅') || statusLine.toLowerCase().includes('complete')) {
      status = 'review'
    } else if (
      statusLine.toLowerCase().includes('progress') ||
      statusLine.toLowerCase().includes('working') ||
      content.toLowerCase().includes('in progress')
    ) {
      status = 'progress'
    } else if (
      statusLine.toLowerCase().includes('blocked') ||
      statusLine.toLowerCase().includes('waiting')
    ) {
      status = 'blocked'
    }
  }

  const priorityMatch = content.match(/Priority:\s*(\w+)/i)
  const priority = normalizePriority(frontmatter.priority || (priorityMatch ? priorityMatch[1] : 'medium'))

  const agentMatch = content.match(/(?:Assigned to|Assignee|Agent):\s*(\w+)/i)
    || filename.match(/^(\w+)-/i)
  const agentFromFrontmatter = frontmatter.assigned_to && frontmatter.assigned_to !== 'unassigned'
    ? frontmatter.assigned_to
    : null
  const agentRaw = agentFromFrontmatter || (agentMatch ? agentMatch[1] : null)
  const agent = agentRaw ? agentRaw.toUpperCase() : null

  const objectiveMatch = content.match(/## Objective\s*\n+(.+)/i)
  const descMatch = objectiveMatch || content.match(/\n\n([^#\n].{10,100})/m)
  const description = (frontmatter.description || (descMatch ? descMatch[1].trim() : '')).slice(0, 80)

  return {
    id: filename,
    title,
    description,
    status,
    priority,
    agent,
    tags: priority === 'critical' ? ['urgent'] : [],
    created: frontmatter.created_at ? getAge(frontmatter.created_at) : 'recently',
  }
}

/**
 * @returns {{ queue: Mission[], progress: Mission[], review: Mission[], done: Mission[] }}
 */
export function emptyMissionBoard() {
  return { queue: [], progress: [], review: [], done: [] }
}

/**
 * Place a parsed mission onto the kanban board.
 * Blocked missions currently surface in queue, matching existing API behavior.
 * @param {{ queue: Mission[], progress: Mission[], review: Mission[], done: Mission[] }} board
 * @param {Mission} mission
 */
export function placeMission(board, mission) {
  if (mission.status === 'progress') board.progress.push(mission)
  else if (mission.status === 'review') board.review.push(mission)
  else if (mission.status === 'blocked') board.queue.push(mission)
  else board.queue.push(mission)
}

/**
 * @param {object} input
 * @param {string} input.id
 * @param {string} input.title
 * @param {string} [input.description]
 * @param {string} [input.assignedTo]
 * @param {string} [input.priority]
 * @param {string} [input.status]
 * @param {string[]} [input.tags]
 * @param {string} [input.timestamp]
 */
export function buildMissionMarkdown(input) {
  const timestamp = input.timestamp || new Date().toISOString()
  const title = sanitizeFrontmatterValue(input.title)
  const assigned = input.assignedTo ? sanitizeFrontmatterValue(input.assignedTo) : 'unassigned'
  const status = normalizeStatus(input.status, 'queue')
  const priority = normalizePriority(input.priority, 'medium')
  const tags = Array.isArray(input.tags)
    ? input.tags.map((tag) => sanitizeFrontmatterValue(tag)).filter(Boolean)
    : []
  const description = typeof input.description === 'string' && input.description.trim()
    ? input.description.trim()
    : 'No description provided.'

  return `---
id: ${sanitizeFrontmatterValue(input.id)}
title: ${title}
assigned_to: ${assigned}
status: ${status}
priority: ${priority}
created_at: ${timestamp}
updated_at: ${timestamp}
created_by: human
tags: [${tags.join(', ')}]
---

# ${title}

## Description
${description}

## Status
⏳ In queue - awaiting assignment
`
}

/**
 * Update mission markdown when marking complete.
 * @param {string} content
 * @param {string} timestamp
 */
export function markMissionComplete(content, timestamp) {
  let next = content.replace(/status:\s*\w+/i, 'status: done')
  next = next.replace(/updated_at:\s*.+/i, `updated_at: ${timestamp}`)
  if (!next.includes('## Completed')) {
    next += `\n\n## Completed\n✅ Marked complete at ${timestamp}\n`
  }
  return next
}

/**
 * @param {unknown} body
 * @returns {{ ok: true, title: string, description: string, assignedTo: string | null, priority: string, status: string, tags: string[] } | { ok: false, error: string }}
 */
export function validateCreateMission(body) {
  if (!body || typeof body !== 'object') {
    return { ok: false, error: 'Title is required' }
  }
  const record = /** @type {Record<string, unknown>} */ (body)
  const title = typeof record.title === 'string' ? record.title.trim() : ''
  if (!title) return { ok: false, error: 'Title is required' }
  if (title.length > 200) return { ok: false, error: 'Title is too long' }

  const description = typeof record.description === 'string' ? record.description.trim().slice(0, 8000) : ''
  const assignedTo = typeof record.assigned_to === 'string' && record.assigned_to.trim()
    ? record.assigned_to.trim()
    : null
  if (assignedTo && !safeAgentId(assignedTo)) {
    return { ok: false, error: 'Invalid assignee' }
  }

  const tags = Array.isArray(record.tags)
    ? record.tags.filter((tag) => typeof tag === 'string').map((tag) => tag.slice(0, 40)).slice(0, 12)
    : []

  return {
    ok: true,
    title,
    description,
    assignedTo,
    priority: normalizePriority(record.priority, 'medium'),
    status: normalizeStatus(record.status, 'queue'),
    tags,
  }
}
