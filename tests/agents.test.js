import { describe, expect, it } from 'vitest'
import {
  mapMetricsStatus,
  mapStateStatus,
  parseAgentSoul,
  parseCurrentTask,
  sortAgentsByStatus,
  statusFromMtime,
} from '../server/lib/agents.js'

describe('statusFromMtime', () => {
  const now = Date.parse('2026-12-29T12:00:00.000Z')

  it('treats very recent files as working', () => {
    expect(statusFromMtime(now - 30_000, now)).toBe('working')
  })

  it('treats files under 30 minutes as standby', () => {
    expect(statusFromMtime(now - 10 * 60_000, now)).toBe('standby')
  })

  it('treats stale files as offline', () => {
    expect(statusFromMtime(now - 45 * 60_000, now)).toBe('offline')
  })
})

describe('mapStateStatus', () => {
  it('maps dashboard aliases', () => {
    expect(mapStateStatus('active')).toBe('working')
    expect(mapStateStatus('idle')).toBe('standby')
    expect(mapStateStatus('blocked')).toBe('blocked')
    expect(mapStateStatus('nope')).toBeNull()
  })
})

describe('parseCurrentTask', () => {
  it('reads Current Task lines', () => {
    expect(parseCurrentTask('Current Task: Harden API')).toBe('Harden API')
  })

  it('does not treat markdown Status lines as the current task', () => {
    expect(parseCurrentTask('**Status:** working\nCurrent Task: Coordinate standup')).toBe('Coordinate standup')
    expect(parseCurrentTask('**Status:** idle')).toBeNull()
  })
})

describe('parseAgentSoul', () => {
  it('returns canonical metadata for known agents', () => {
    expect(parseAgentSoul('forge')).toMatchObject({ name: 'FORGE', role: 'Builder/Developer' })
  })
})

describe('sortAgentsByStatus', () => {
  it('orders working agents first', () => {
    const sorted = sortAgentsByStatus([
      { name: 'A', status: 'offline' },
      { name: 'B', status: 'working' },
      { name: 'C', status: 'standby' },
    ])
    expect(sorted.map((agent) => agent.name)).toEqual(['B', 'C', 'A'])
  })
})

describe('mapMetricsStatus', () => {
  it('buckets working.md status text', () => {
    expect(mapMetricsStatus('working on API')).toBe('active')
    expect(mapMetricsStatus('blocked')).toBe('blocked')
    expect(mapMetricsStatus('idle')).toBe('idle')
  })
})
