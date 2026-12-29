import { describe, expect, it } from 'vitest'
import {
  buildMissionMarkdown,
  markMissionComplete,
  missionFileName,
  parseFrontmatter,
  parseMissionFile,
  placeMission,
  emptyMissionBoard,
  slugifyTitle,
  validateCreateMission,
} from '../server/lib/missions.js'

describe('slugifyTitle', () => {
  it('creates a url-safe slug', () => {
    expect(slugifyTitle('Harden Mission Control API!')).toBe('harden-mission-control-api')
  })
})

describe('missionFileName', () => {
  it('prefixes the assignee and strips unsafe characters', () => {
    expect(missionFileName('Ship tests', 'FORGE')).toBe('forge-ship-tests.md')
    expect(missionFileName('Ship tests', '../../etc')).toBe('task-ship-tests.md')
  })
})

describe('parseFrontmatter', () => {
  it('reads yaml-like keys', () => {
    const data = parseFrontmatter(`---
title: Demo
status: progress
---

# Demo
`)
    expect(data.title).toBe('Demo')
    expect(data.status).toBe('progress')
  })
})

describe('parseMissionFile', () => {
  it('prefers frontmatter status and assignee', () => {
    const mission = parseMissionFile(`---
title: Harden API
assigned_to: forge
status: progress
priority: high
---

# Harden API

## Description
Add tests
`, 'forge-harden-api.md')

    expect(mission.title).toBe('Harden API')
    expect(mission.status).toBe('progress')
    expect(mission.priority).toBe('high')
    expect(mission.agent).toBe('FORGE')
  })

  it('falls back to status line heuristics', () => {
    const mission = parseMissionFile(`# Research tools

Assigned to: SCOUT
Priority: medium

## Status
In progress
`, 'scout-research.md')

    expect(mission.status).toBe('progress')
    expect(mission.agent).toBe('SCOUT')
  })

  it('marks blocked work from the status line', () => {
    const mission = parseMissionFile(`# Waiting on API

## Status
Blocked on credentials
`, 'task-waiting.md')
    expect(mission.status).toBe('blocked')
  })
})

describe('placeMission', () => {
  it('puts blocked missions in queue', () => {
    const board = emptyMissionBoard()
    placeMission(board, { id: 'a.md', title: 'A', description: '', status: 'blocked', priority: 'medium', agent: null, tags: [], created: 'recently' })
    expect(board.queue).toHaveLength(1)
  })
})

describe('validateCreateMission', () => {
  it('requires a title', () => {
    expect(validateCreateMission({}).ok).toBe(false)
  })

  it('rejects unsafe assignees', () => {
    const result = validateCreateMission({ title: 'Demo', assigned_to: '../root' })
    expect(result.ok).toBe(false)
  })

  it('normalizes priority and status', () => {
    const result = validateCreateMission({ title: ' Demo ', priority: 'CRITICAL', status: 'queue', assigned_to: 'forge' })
    expect(result).toMatchObject({ ok: true, title: 'Demo', priority: 'critical', assignedTo: 'forge' })
  })
})

describe('buildMissionMarkdown', () => {
  it('writes sanitized frontmatter', () => {
    const markdown = buildMissionMarkdown({
      id: 'abc',
      title: 'Hello: world',
      description: 'Details',
      assignedTo: 'forge',
      priority: 'high',
      timestamp: '2026-12-29T00:00:00.000Z',
    })
    expect(markdown).toContain('title: Hello - world')
    expect(markdown).toContain('assigned_to: forge')
    expect(markdown).toContain('# Hello - world')
  })
})

describe('markMissionComplete', () => {
  it('updates status and appends a completion note', () => {
    const next = markMissionComplete('status: progress\nupdated_at: old\n', '2026-12-29T01:00:00.000Z')
    expect(next).toContain('status: done')
    expect(next).toContain('updated_at: 2026-12-29T01:00:00.000Z')
    expect(next).toContain('## Completed')
  })
})
