import { describe, expect, it } from 'vitest'
import { completeMissionOnBoard, upsertMission } from '../src/lib/board.js'

const empty = { queue: [], progress: [], review: [], done: [] }

describe('upsertMission', () => {
  it('does not duplicate a mission that arrives from POST and websocket', () => {
    const created = { id: 'forge-browser-verification-task.md', title: 'Browser verification task', status: 'queue' }
    const once = upsertMission(empty, created)
    const twice = upsertMission(once, created)
    expect(twice.queue).toHaveLength(1)
    expect(twice.queue[0].id).toBe(created.id)
  })

  it('moves a mission between columns without leaving a copy behind', () => {
    const start = upsertMission(empty, { id: 'a.md', status: 'queue' })
    const moved = upsertMission(start, { id: 'a.md', status: 'progress' })
    expect(moved.queue).toHaveLength(0)
    expect(moved.progress).toHaveLength(1)
  })
})

describe('completeMissionOnBoard', () => {
  it('keeps the original card fields when completing', () => {
    const start = upsertMission(empty, { id: 'a.md', title: 'Write report', status: 'queue', agent: 'FORGE' })
    const done = completeMissionOnBoard(start, 'a.md')
    expect(done.queue).toHaveLength(0)
    expect(done.done).toHaveLength(1)
    expect(done.done[0]).toMatchObject({ id: 'a.md', title: 'Write report', agent: 'FORGE', status: 'done' })
  })
})
