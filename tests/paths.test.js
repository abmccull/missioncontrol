import { describe, expect, it } from 'vitest'
import path from 'node:path'
import { missionFilename, resolveInside, safeAgentId, safeBasename } from '../server/lib/paths.js'

describe('safeBasename', () => {
  it('accepts simple mission filenames', () => {
    expect(safeBasename('forge-harden-api.md')).toBe('forge-harden-api.md')
  })

  it('rejects traversal and nested paths', () => {
    expect(safeBasename('../secret.md')).toBeNull()
    expect(safeBasename('foo/bar.md')).toBeNull()
    expect(safeBasename('..')).toBeNull()
    expect(safeBasename('')).toBeNull()
  })
})

describe('resolveInside', () => {
  const root = '/tmp/mission-control/active'

  it('resolves a safe file inside the root', () => {
    expect(resolveInside(root, 'task-demo.md')).toBe(path.resolve(root, 'task-demo.md'))
  })

  it('rejects escaped paths', () => {
    expect(resolveInside(root, '../outside.md')).toBeNull()
    expect(resolveInside(root, '/etc/passwd')).toBeNull()
  })
})

describe('missionFilename', () => {
  it('adds .md when missing', () => {
    expect(missionFilename('forge-task')).toBe('forge-task.md')
  })

  it('rejects ids that try to escape the mission directory', () => {
    expect(missionFilename('../../etc/passwd')).toBeNull()
    expect(missionFilename('foo/bar')).toBeNull()
  })
})

describe('safeAgentId', () => {
  it('normalizes known agent ids', () => {
    expect(safeAgentId('FORGE')).toBe('forge')
  })

  it('rejects path-like agent names', () => {
    expect(safeAgentId('../jarvis')).toBeNull()
    expect(safeAgentId('jarvis/soul')).toBeNull()
  })
})
