// @ts-check

/**
 * @typedef {{ id: string, status?: string, title?: string, agent?: string | null, [key: string]: unknown }} BoardMission
 * @typedef {{ queue: BoardMission[], progress: BoardMission[], review: BoardMission[], done: BoardMission[] }} MissionBoard
 */

const COLUMNS = ['queue', 'progress', 'review', 'done']

/**
 * @param {MissionBoard} board
 * @param {string} id
 * @returns {BoardMission | undefined}
 */
export function findMission(board, id) {
  for (const column of COLUMNS) {
    const match = board[column].find((mission) => mission.id === id)
    if (match) return match
  }
  return undefined
}

/**
 * Remove a mission from every column.
 * @param {MissionBoard} board
 * @param {string} id
 * @returns {MissionBoard}
 */
export function removeMission(board, id) {
  return {
    queue: board.queue.filter((mission) => mission.id !== id),
    progress: board.progress.filter((mission) => mission.id !== id),
    review: board.review.filter((mission) => mission.id !== id),
    done: board.done.filter((mission) => mission.id !== id),
  }
}

/**
 * Insert or replace a mission in the column matching its status.
 * Blocked missions stay in queue, matching the API.
 * @param {MissionBoard} board
 * @param {BoardMission} mission
 * @returns {MissionBoard}
 */
export function upsertMission(board, mission) {
  const next = removeMission(board, mission.id)
  const status = mission.status === 'blocked' ? 'queue' : (mission.status || 'queue')
  if (status === 'progress' || status === 'review' || status === 'done' || status === 'queue') {
    next[status] = [mission, ...next[status]]
    return next
  }
  next.queue = [mission, ...next.queue]
  return next
}

/**
 * Move a mission to done, preserving any known card fields.
 * @param {MissionBoard} board
 * @param {string} id
 * @param {Partial<BoardMission>} [extra]
 * @returns {MissionBoard}
 */
export function completeMissionOnBoard(board, id, extra = {}) {
  const existing = findMission(board, id) || { id }
  const next = removeMission(board, id)
  next.done = [{ ...existing, ...extra, id, status: 'done' }, ...next.done].slice(0, 10)
  return next
}
