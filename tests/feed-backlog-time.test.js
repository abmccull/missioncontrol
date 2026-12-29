import { describe, expect, it } from 'vitest'
import { feedFromWorkingFile, sortAndLimitFeed } from '../server/lib/feed.js'
import { groupBacklog, parseBacklog } from '../server/lib/backlog.js'
import { feedTimeRank, formatAgeMinutes, getAge } from '../server/lib/time.js'

describe('feedFromWorkingFile', () => {
  it('extracts session bullets and current task for recent files', () => {
    const items = feedFromWorkingFile('forge', `Current Task: Write tests

## This Session Summary
- Added parser tests
- Fixed path checks
`, 2, 1)

    expect(items.some((item) => item.type === 'task' && item.target.includes('parser tests'))).toBe(true)
    expect(items.some((item) => item.type === 'status')).toBe(true)
  })

  it('ignores stale working files', () => {
    expect(feedFromWorkingFile('forge', 'Current Task: old', 90)).toEqual([])
  })
})

describe('sortAndLimitFeed', () => {
  it('puts just-now items first and respects the limit', () => {
    const sorted = sortAndLimitFeed([
      { id: '1', agent: 'A', action: 'x', target: 't', time: '12m ago', type: 'task' },
      { id: '2', agent: 'B', action: 'x', target: 't', time: 'just now', type: 'task' },
    ], 1)
    expect(sorted).toHaveLength(1)
    expect(sorted[0].id).toBe('2')
  })
})

describe('parseBacklog', () => {
  it('groups ranked items by section', () => {
    const items = parseBacklog(`## 🔴 Active
### 1. Ship health fixes
**Project:** missioncontrol
**Type:** engineering
**Scope:** tests

## 🟡 Backlog
### 2. Docs
**Project:** missioncontrol
`)
    const grouped = groupBacklog(items)
    expect(grouped.totalActive).toBe(1)
    expect(grouped.nextUp.title).toBe('Ship health fixes')
    expect(grouped.backlog[0].title).toBe('Docs')
  })
})

describe('time helpers', () => {
  it('formats ages', () => {
    const now = Date.parse('2026-12-29T12:00:00.000Z')
    expect(getAge('2026-12-29T11:30:00.000Z', now)).toBe('just now')
    expect(getAge('2026-12-29T09:00:00.000Z', now)).toBe('3h ago')
    expect(getAge('2026-12-27T12:00:00.000Z', now)).toBe('2d ago')
    expect(formatAgeMinutes(2)).toBe('just now')
    expect(feedTimeRank('just now')).toBe(0)
  })
})
