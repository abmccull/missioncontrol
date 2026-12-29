import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import fs from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'
import { createApp } from '../server/app.js'
import { loadConfig, FIXTURE_CLAWD_PATH } from '../server/lib/config.js'

async function withServer(config, run) {
  const { app } = createApp(config, { getClientCount: () => 0 })
  const server = app.listen(0)
  await new Promise((resolve) => server.once('listening', resolve))
  const address = server.address()
  const port = typeof address === 'object' && address ? address.port : 0
  try {
    await run(`http://127.0.0.1:${port}`)
  } finally {
    await new Promise((resolve, reject) => server.close((err) => err ? reject(err) : resolve()))
  }
}

async function copyDir(src, dest) {
  await fs.mkdir(dest, { recursive: true })
  const entries = await fs.readdir(src, { withFileTypes: true })
  for (const entry of entries) {
    const from = path.join(src, entry.name)
    const to = path.join(dest, entry.name)
    if (entry.isDirectory()) await copyDir(from, to)
    else await fs.copyFile(from, to)
  }
}

describe('Mission Control API', () => {
  /** @type {string} */
  let tempRoot

  beforeEach(async () => {
    tempRoot = await fs.mkdtemp(path.join(os.tmpdir(), 'missioncontrol-'))
    await copyDir(FIXTURE_CLAWD_PATH, tempRoot)
  })

  afterEach(async () => {
    await fs.rm(tempRoot, { recursive: true, force: true })
  })

  function config(overrides = {}) {
    return {
      ...loadConfig({ CLAWD_PATH: tempRoot, MISSIONCONTROL_DISABLE_WATCHERS: '1' }),
      clawdPath: tempRoot,
      agentsPath: path.join(tempRoot, 'agents'),
      missionControlPath: path.join(tempRoot, 'mission-control'),
      memoryPath: path.join(tempRoot, 'memory'),
      apiToken: null,
      corsOrigins: ['http://localhost:3000'],
      ...overrides,
    }
  }

  it('returns health without a token', async () => {
    await withServer(config({ apiToken: 'secret' }), async (base) => {
      const res = await fetch(`${base}/api/health`)
      expect(res.status).toBe(200)
      const body = await res.json()
      expect(body.status).toBe('ok')
    })
  })

  it('lists agents and missions from fixture data', async () => {
    await withServer(config(), async (base) => {
      const agents = await fetch(`${base}/api/agents`).then((res) => res.json())
      expect(agents.agents.length).toBeGreaterThan(0)
      expect(agents.agents.some((agent) => agent.name === 'FORGE')).toBe(true)

      const missions = await fetch(`${base}/api/missions`).then((res) => res.json())
      expect(missions.progress.some((mission) => mission.id === 'forge-harden-api.md')).toBe(true)
      expect(missions.queue.some((mission) => mission.id === 'scout-research-tools.md')).toBe(true)
    })
  })

  it('creates and completes a mission', async () => {
    await withServer(config(), async (base) => {
      const created = await fetch(`${base}/api/missions`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ title: 'Write health report', assigned_to: 'FORGE', priority: 'high' }),
      })
      expect(created.status).toBe(201)
      const mission = await created.json()
      expect(mission.id).toBe('forge-write-health-report.md')

      const completed = await fetch(`${base}/api/missions/${mission.id}/complete`, { method: 'POST' })
      expect(completed.status).toBe(200)

      const board = await fetch(`${base}/api/missions`).then((res) => res.json())
      expect(board.done.some((item) => item.id === mission.id)).toBe(true)
    })
  })

  it('rejects path traversal when completing a mission', async () => {
    await withServer(config(), async (base) => {
      const res = await fetch(`${base}/api/missions/${encodeURIComponent('../secret')}/complete`, { method: 'POST' })
      expect(res.status).toBe(400)
    })
  })

  it('requires a token when one is configured', async () => {
    await withServer(config({ apiToken: 'secret' }), async (base) => {
      const denied = await fetch(`${base}/api/agents`)
      expect(denied.status).toBe(401)

      const allowed = await fetch(`${base}/api/agents`, {
        headers: { Authorization: 'Bearer secret' },
      })
      expect(allowed.status).toBe(200)

      const mixedCase = await fetch(`${base}/API/agents`)
      expect(mixedCase.status).toBe(401)
    })
  })

  it('returns feed, metrics, backlog, and an agent profile', async () => {
    await withServer(config(), async (base) => {
      const feed = await fetch(`${base}/api/feed`).then((res) => res.json())
      expect(Array.isArray(feed.feed)).toBe(true)

      const metrics = await fetch(`${base}/api/metrics`).then((res) => res.json())
      expect(metrics.summary.totalAgents).toBeGreaterThan(0)

      const backlog = await fetch(`${base}/api/backlog`).then((res) => res.json())
      expect(backlog.totalActive).toBe(1)

      const profile = await fetch(`${base}/api/agents/forge`).then((res) => res.json())
      expect(profile.name).toBe('FORGE')
      expect(profile.soulExcerpt).toContain('Builder')
    })
  })
})
