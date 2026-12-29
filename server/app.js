// @ts-check
import express from 'express'
import cors from 'cors'
import fs from 'node:fs/promises'
import path from 'node:path'
import crypto from 'node:crypto'
import os from 'node:os'
import { execFile } from 'node:child_process'
import { promisify } from 'node:util'
import { fileURLToPath } from 'node:url'

import { AGENT_IDS, AGENT_META, mapMetricsStatus, mapStateStatus, parseAgentSoul, parseCurrentTask, sortAgentsByStatus, statusFromMtime } from './lib/agents.js'
import { requireApiToken } from './lib/auth.js'
import { groupBacklog, parseBacklog } from './lib/backlog.js'
import { loadConfig } from './lib/config.js'
import { feedFromWorkingFile, sortAndLimitFeed } from './lib/feed.js'
import {
  buildMissionMarkdown,
  emptyMissionBoard,
  markMissionComplete,
  missionFileName,
  parseMissionFile,
  placeMission,
  validateCreateMission,
} from './lib/missions.js'
import { missionFilename, resolveInside, safeAgentId } from './lib/paths.js'
import { getAge } from './lib/time.js'

const execFileAsync = promisify(execFile)
const __dirname = path.dirname(fileURLToPath(import.meta.url))

/**
 * @param {ReturnType<typeof loadConfig>} [config]
 * @param {{ broadcast?: (event: object) => void, getClientCount?: () => number }} [runtime]
 */
export function createApp(config = loadConfig(), runtime = {}) {
  const app = express()
  const broadcast = runtime.broadcast || (() => {})
  const getClientCount = runtime.getClientCount || (() => 0)

  app.disable('x-powered-by')
  app.use(cors({
    origin(origin, callback) {
      if (!origin || config.corsOrigins.includes(origin)) {
        callback(null, true)
        return
      }
      callback(null, false)
    },
  }))
  app.use(express.json({ limit: '32kb' }))
  app.use((req, res, next) => {
    res.setHeader('X-Content-Type-Options', 'nosniff')
    res.setHeader('X-Frame-Options', 'DENY')
    res.setHeader('Referrer-Policy', 'no-referrer')
    next()
  })
  app.use(requireApiToken(config.apiToken))

  async function readStateJson() {
    try {
      const stateJson = path.join(config.clawdPath, 'dashboard', 'state.json')
      const stateContent = await fs.readFile(stateJson, 'utf-8')
      return JSON.parse(stateContent)
    } catch (err) {
      if (/** @type {NodeJS.ErrnoException} */ (err).code !== 'ENOENT') {
        console.error('Error reading state.json:', /** @type {Error} */ (err).message)
      }
      return null
    }
  }

  /**
   * @param {string} agentDir
   */
  async function getAgentStatus(agentDir) {
    try {
      const workingPath = path.join(config.memoryPath, agentDir, 'WORKING.md')
      const stats = await fs.stat(workingPath)
      const state = await readStateJson()
      const mapped = mapStateStatus(state?.agents?.[agentDir.toLowerCase()]?.status)
      if (mapped) return mapped
      return statusFromMtime(stats.mtime.getTime())
    } catch (err) {
      if (/** @type {NodeJS.ErrnoException} */ (err).code !== 'ENOENT') {
        console.error(`Error checking status for ${agentDir}:`, /** @type {Error} */ (err).message)
      }
      return 'offline'
    }
  }

  /**
   * @param {string} agentDir
   */
  async function getAgentTask(agentDir) {
    const state = await readStateJson()
    const currentTask = state?.agents?.[agentDir.toLowerCase()]?.currentTask
    if (typeof currentTask === 'string' && currentTask.trim()) return currentTask

    try {
      const workingPath = path.join(config.memoryPath, agentDir, 'WORKING.md')
      const content = await fs.readFile(workingPath, 'utf-8')
      return parseCurrentTask(content)
    } catch (err) {
      if (/** @type {NodeJS.ErrnoException} */ (err).code !== 'ENOENT') {
        console.error(`Error reading task for ${agentDir}:`, /** @type {Error} */ (err).message)
      }
      return null
    }
  }

  /**
   * @param {string} agentName
   */
  async function getSoulExcerpt(agentName) {
    try {
      const soulPath = path.join(config.agentsPath, agentName.toLowerCase(), 'SOUL.md')
      const content = await fs.readFile(soulPath, 'utf-8')
      const lines = content.split('\n')
      let startIdx = 0
      for (let i = 0; i < lines.length; i++) {
        if (lines[i].startsWith('#')) {
          startIdx = i + 1
          break
        }
      }
      let excerpt = lines.slice(startIdx).join('\n').trim()
      if (excerpt.length > 1000) {
        const breakPoint = excerpt.indexOf('\n\n', 600)
        excerpt = breakPoint > 0 && breakPoint < 1000
          ? excerpt.slice(0, breakPoint)
          : `${excerpt.slice(0, 1000)}...`
      }
      return excerpt
    } catch (err) {
      if (/** @type {NodeJS.ErrnoException} */ (err).code !== 'ENOENT') {
        console.error(`Error reading SOUL.md for ${agentName}:`, /** @type {Error} */ (err).message)
      }
      return null
    }
  }

  /**
   * @param {string} agentName
   */
  async function getWorkingExcerpt(agentName) {
    try {
      const workingPath = path.join(config.memoryPath, agentName.toLowerCase(), 'WORKING.md')
      const content = await fs.readFile(workingPath, 'utf-8')
      const lines = content.split('\n')
      let sectionStart = -1
      for (let i = lines.length - 1; i >= 0; i--) {
        if (lines[i].includes('This Session') || lines[i].includes('This Heartbeat') || lines[i].includes('✅ DONE')) {
          sectionStart = i
          break
        }
      }
      if (sectionStart >= 0) {
        let sectionEnd = lines.length
        for (let i = sectionStart + 1; i < lines.length; i++) {
          if (lines[i].startsWith('## ') || lines[i].startsWith('---')) {
            sectionEnd = i
            break
          }
        }
        return lines.slice(sectionStart, Math.min(sectionEnd, sectionStart + 25)).join('\n')
      }
      return lines.slice(-20).join('\n')
    } catch (err) {
      if (/** @type {NodeJS.ErrnoException} */ (err).code !== 'ENOENT') {
        console.error(`Error reading WORKING.md for ${agentName}:`, /** @type {Error} */ (err).message)
      }
      return null
    }
  }

  /**
   * @param {string} agentName
   */
  async function getLastHeartbeat(agentName) {
    try {
      const workingPath = path.join(config.memoryPath, agentName.toLowerCase(), 'WORKING.md')
      const stats = await fs.stat(workingPath)
      return stats.mtime.getTime()
    } catch {
      return null
    }
  }

  async function getSessionsToday() {
    try {
      const files = await fs.readdir(config.sessionsPath)
      const today = new Date().toISOString().slice(0, 10)
      let count = 0
      for (const file of files.slice(-50)) {
        if (!file.endsWith('.jsonl')) continue
        try {
          const stat = await fs.stat(path.join(config.sessionsPath, file))
          if (stat.mtime.toISOString().slice(0, 10) === today) count++
        } catch {
          // Ignore unreadable session files.
        }
      }
      return count
    } catch {
      return 0
    }
  }

  app.get('/api/agents', async (_req, res) => {
    try {
      const agents = await Promise.all(AGENT_IDS.map(async (dir) => {
        const soul = parseAgentSoul(dir)
        const status = await getAgentStatus(dir)
        const currentTask = await getAgentTask(dir)
        const type = dir.toLowerCase() === 'jarvis' ? 'EXEC' : 'SPC'
        return { ...soul, status, type, currentTask }
      }))
      res.json({ agents: sortAgentsByStatus(agents) })
    } catch (err) {
      console.error('Error fetching agents:', err)
      res.json({ agents: [] })
    }
  })

  app.post('/api/missions', async (req, res) => {
    try {
      const parsed = validateCreateMission(req.body)
      if (parsed.ok === false) {
        return res.status(400).json({ error: parsed.error })
      }

      const id = crypto.randomUUID()
      const timestamp = new Date().toISOString()
      const filename = missionFileName(parsed.title, parsed.assignedTo)
      const content = buildMissionMarkdown({
        id,
        title: parsed.title,
        description: parsed.description,
        assignedTo: parsed.assignedTo || undefined,
        priority: parsed.priority,
        status: parsed.status,
        tags: parsed.tags,
        timestamp,
      })

      const activePath = path.join(config.missionControlPath, 'active')
      const dest = resolveInside(activePath, filename)
      if (!dest) {
        return res.status(400).json({ error: 'Invalid mission filename' })
      }

      await fs.mkdir(activePath, { recursive: true })
      await fs.writeFile(dest, content, 'utf-8')

      const mission = {
        id: filename,
        title: parsed.title.slice(0, 50),
        description: parsed.description.slice(0, 80),
        status: parsed.status,
        priority: parsed.priority,
        agent: parsed.assignedTo?.toUpperCase() || null,
        tags: parsed.tags,
        created: 'just now',
      }

      broadcast({ type: 'mission:new', payload: mission })
      broadcast({
        type: 'feed:activity',
        payload: {
          id: `new-mission-${Date.now()}`,
          agent: 'HUMAN',
          action: 'created',
          target: parsed.title.slice(0, 40),
          time: 'just now',
          type: 'task',
        },
      })

      res.status(201).json(mission)
    } catch (err) {
      console.error('Error creating mission:', err)
      res.status(500).json({ error: 'Failed to create mission' })
    }
  })

  app.post('/api/missions/:id/complete', async (req, res) => {
    try {
      const filename = missionFilename(req.params.id)
      if (!filename) {
        return res.status(400).json({ error: 'Invalid mission id' })
      }

      const activeFile = resolveInside(path.join(config.missionControlPath, 'active'), filename)
      const completedFile = resolveInside(path.join(config.missionControlPath, 'completed'), filename)
      if (!activeFile || !completedFile) {
        return res.status(400).json({ error: 'Invalid mission id' })
      }

      try {
        await fs.access(activeFile)
      } catch {
        return res.status(404).json({ error: 'Mission not found' })
      }

      let content = await fs.readFile(activeFile, 'utf-8')
      const timestamp = new Date().toISOString()
      content = markMissionComplete(content, timestamp)

      await fs.mkdir(path.join(config.missionControlPath, 'completed'), { recursive: true })
      await fs.writeFile(completedFile, content, 'utf-8')
      await fs.unlink(activeFile)

      broadcast({ type: 'mission:complete', payload: { id: filename } })
      broadcast({
        type: 'feed:activity',
        payload: {
          id: `complete-${Date.now()}`,
          agent: 'HUMAN',
          action: 'completed',
          target: filename.replace(/\.md$/, ''),
          time: 'just now',
          type: 'task',
        },
      })

      res.json({ success: true, id: filename })
    } catch (err) {
      console.error('Error completing mission:', err)
      res.status(500).json({ error: 'Failed to complete mission' })
    }
  })

  app.get('/api/missions', async (_req, res) => {
    try {
      const missions = emptyMissionBoard()

      try {
        const activePath = path.join(config.missionControlPath, 'active')
        const activeFiles = await fs.readdir(activePath)
        const parsed = await Promise.all(activeFiles.filter((file) => file.endsWith('.md')).map(async (file) => {
          const content = await fs.readFile(path.join(activePath, file), 'utf-8')
          return parseMissionFile(content, file)
        }))
        for (const mission of parsed) placeMission(missions, mission)
      } catch (err) {
        if (/** @type {NodeJS.ErrnoException} */ (err).code !== 'ENOENT') {
          console.error('Error reading active missions:', /** @type {Error} */ (err).message)
        }
      }

      try {
        const completedPath = path.join(config.missionControlPath, 'completed')
        const completedFiles = await fs.readdir(completedPath)
        const recent = completedFiles.filter((file) => file.endsWith('.md')).slice(-10)
        const parsed = await Promise.all(recent.map(async (file) => {
          const content = await fs.readFile(path.join(completedPath, file), 'utf-8')
          return parseMissionFile(content, file)
        }))
        missions.done.push(...parsed)
      } catch (err) {
        if (/** @type {NodeJS.ErrnoException} */ (err).code !== 'ENOENT') {
          console.error('Error reading completed missions:', /** @type {Error} */ (err).message)
        }
      }

      res.json(missions)
    } catch (err) {
      console.error('Error fetching missions:', err)
      res.json(emptyMissionBoard())
    }
  })

  app.get('/api/feed', async (_req, res) => {
    try {
      const chunks = await Promise.all(AGENT_IDS.map(async (agentDir) => {
        try {
          const workingPath = path.join(config.memoryPath, agentDir, 'WORKING.md')
          const [content, stats] = await Promise.all([
            fs.readFile(workingPath, 'utf-8'),
            fs.stat(workingPath),
          ])
          const ageMinutes = (Date.now() - stats.mtime.getTime()) / 1000 / 60
          return feedFromWorkingFile(agentDir, content, ageMinutes)
        } catch (err) {
          if (/** @type {NodeJS.ErrnoException} */ (err).code !== 'ENOENT') {
            console.error(`Error reading feed for ${agentDir}:`, /** @type {Error} */ (err).message)
          }
          return []
        }
      }))
      res.json({ feed: sortAndLimitFeed(chunks.flat()) })
    } catch (err) {
      console.error('Error fetching feed:', err)
      res.json({ feed: [] })
    }
  })

  app.get('/api/health', (_req, res) => {
    res.json({
      status: 'ok',
      timestamp: new Date().toISOString(),
      websocket: {
        path: '/ws',
        clients: getClientCount(),
      },
    })
  })

  app.get('/api/system', async (_req, res) => {
    try {
      const totalMem = os.totalmem()
      const freeMem = os.freemem()
      const usedMem = totalMem - freeMem
      const memPercent = Math.round((usedMem / totalMem) * 100)
      const loadAvg = os.loadavg()

      let diskPercent = 0
      let diskUsed = '0G'
      let diskTotal = '0G'
      try {
        const { stdout } = await execFileAsync('df', ['-h', '/'])
        const line = stdout.trim().split('\n').at(-1) || ''
        const parts = line.split(/\s+/)
        diskPercent = Number.parseInt(parts[4], 10) || 0
        diskUsed = parts[2] || '0G'
        diskTotal = parts[1] || '0G'
      } catch {
        // Disk stats are optional.
      }

      let processCount = 0
      try {
        const { stdout } = await execFileAsync('ps', ['-A', '--no-headers'])
        processCount = stdout.trim() ? stdout.trim().split('\n').length : 0
      } catch {
        // Process stats are optional.
      }

      const uptimeSeconds = os.uptime()
      const uptimeHours = Math.floor(uptimeSeconds / 3600)
      const uptimeMins = Math.floor((uptimeSeconds % 3600) / 60)

      let activeAgents = 0
      let standbyAgents = 0
      let offlineAgents = 0
      for (const agent of AGENT_IDS) {
        const status = await getAgentStatus(agent)
        if (status === 'working') activeAgents++
        else if (status === 'standby') standbyAgents++
        else offlineAgents++
      }

      res.json({
        timestamp: new Date().toISOString(),
        memory: {
          percent: memPercent,
          used: `${(usedMem / 1024 / 1024 / 1024).toFixed(1)}GB`,
          total: `${(totalMem / 1024 / 1024 / 1024).toFixed(1)}GB`,
        },
        disk: { percent: diskPercent, used: diskUsed, total: diskTotal },
        cpu: {
          load1m: loadAvg[0].toFixed(2),
          load5m: loadAvg[1].toFixed(2),
          load15m: loadAvg[2].toFixed(2),
          cores: os.cpus().length,
        },
        processes: { total: processCount, zombies: 0 },
        uptime: { seconds: uptimeSeconds, formatted: `${uptimeHours}h ${uptimeMins}m` },
        agents: {
          active: activeAgents,
          standby: standbyAgents,
          offline: offlineAgents,
          total: AGENT_IDS.length,
        },
        health: memPercent < 80 && diskPercent < 85 ? 'healthy' : 'warning',
      })
    } catch (err) {
      console.error('Error getting system metrics:', err)
      res.status(500).json({ error: 'Failed to get system metrics' })
    }
  })

  app.get('/api/backlog', async (_req, res) => {
    try {
      const backlogPath = path.join(config.clawdPath, 'backlog', 'priorities.md')
      const content = await fs.readFile(backlogPath, 'utf-8')
      res.json({
        timestamp: new Date().toISOString(),
        ...groupBacklog(parseBacklog(content)),
      })
    } catch (err) {
      if (/** @type {NodeJS.ErrnoException} */ (err).code === 'ENOENT') {
        res.json({ active: [], backlog: [], recentCompleted: [], totalActive: 0, totalBacklog: 0 })
      } else {
        console.error('Error reading backlog:', err)
        res.status(500).json({ error: 'Failed to read backlog' })
      }
    }
  })

  app.get('/api/agents/:name', async (req, res) => {
    try {
      const agentKey = safeAgentId(req.params.name)
      if (!agentKey || !AGENT_META[agentKey]) {
        return res.status(404).json({ error: 'Agent not found' })
      }

      const [soulExcerpt, workingExcerpt, status, currentTask, lastHeartbeat, sessionsToday] = await Promise.all([
        getSoulExcerpt(agentKey),
        getWorkingExcerpt(agentKey),
        getAgentStatus(agentKey),
        getAgentTask(agentKey),
        getLastHeartbeat(agentKey),
        getSessionsToday(),
      ])

      const meta = AGENT_META[agentKey]
      res.json({
        name: agentKey.toUpperCase(),
        role: meta.role,
        emoji: meta.emoji,
        color: meta.color,
        status,
        currentTask,
        soulExcerpt,
        workingExcerpt,
        lastHeartbeat,
        sessionsToday,
      })
    } catch (err) {
      console.error('Error fetching agent profile:', err)
      res.status(500).json({ error: 'Failed to fetch agent profile' })
    }
  })

  app.get('/api/agents/:name/tasks', async (req, res) => {
    try {
      const agentKey = safeAgentId(req.params.name)
      if (!agentKey) return res.status(400).json({ error: 'Invalid agent name' })
      const agentName = agentKey.toUpperCase()
      const tasks = []

      try {
        const activePath = path.join(config.missionControlPath, 'active')
        const files = await fs.readdir(activePath)
        for (const file of files) {
          if (!file.endsWith('.md')) continue
          const content = await fs.readFile(path.join(activePath, file), 'utf-8')
          const mission = parseMissionFile(content, file)
          if (mission.agent === agentName || file.toLowerCase().startsWith(`${agentKey}-`)) {
            tasks.push(mission)
          }
        }
      } catch (err) {
        if (/** @type {NodeJS.ErrnoException} */ (err).code !== 'ENOENT') {
          console.error(`Error reading tasks for ${agentKey}:`, /** @type {Error} */ (err).message)
        }
      }

      res.json({ tasks })
    } catch (err) {
      console.error('Error fetching agent tasks:', err)
      res.status(500).json({ error: 'Failed to fetch agent tasks' })
    }
  })

  app.get('/api/agents/:name/crons', async (req, res) => {
    try {
      const agentKey = safeAgentId(req.params.name)
      if (!agentKey) return res.status(400).json({ error: 'Invalid agent name' })
      const crons = []

      try {
        const cronContent = await fs.readFile(config.cronPath, 'utf-8')
        const cronData = JSON.parse(cronContent)
        for (const job of cronData.jobs || []) {
          const jobStr = JSON.stringify(job).toLowerCase()
          if (
            jobStr.includes(agentKey) ||
            job.name?.toLowerCase().includes(agentKey) ||
            job.payload?.message?.toLowerCase().includes(agentKey)
          ) {
            crons.push({
              id: job.id,
              name: job.name,
              enabled: job.enabled,
              schedule: job.schedule,
              expr: job.schedule?.expr,
              tz: job.schedule?.tz,
              nextRun: job.state?.nextRunAtMs,
              lastRun: job.state?.lastRunAtMs,
              lastStatus: job.state?.lastStatus,
            })
          }
        }
      } catch (err) {
        if (/** @type {NodeJS.ErrnoException} */ (err).code !== 'ENOENT') {
          console.error(`Error reading crons for ${agentKey}:`, /** @type {Error} */ (err).message)
        }
      }

      res.json({ crons })
    } catch (err) {
      console.error('Error fetching agent crons:', err)
      res.status(500).json({ error: 'Failed to fetch agent crons' })
    }
  })

  app.get('/api/crons', async (req, res) => {
    try {
      const { enabled } = req.query
      const cronContent = await fs.readFile(config.cronPath, 'utf-8')
      const cronData = JSON.parse(cronContent)

      let jobs = (cronData.jobs || []).map((job) => ({
        id: job.id,
        name: job.name,
        enabled: job.enabled,
        schedule: job.schedule,
        sessionTarget: job.sessionTarget,
        payloadKind: job.payload?.kind,
        payloadText: job.payload?.text?.slice(0, 100) || job.payload?.message?.slice(0, 100),
        nextRun: job.state?.nextRunAtMs ? new Date(job.state.nextRunAtMs).toISOString() : null,
        lastRun: job.state?.lastRunAtMs ? new Date(job.state.lastRunAtMs).toISOString() : null,
        lastStatus: job.state?.lastStatus,
        runCount: job.state?.runCount || 0,
      }))

      if (enabled !== undefined) {
        const enabledBool = enabled === 'true'
        jobs = jobs.filter((job) => job.enabled === enabledBool)
      }

      jobs.sort((a, b) => {
        if (!a.nextRun) return 1
        if (!b.nextRun) return -1
        return new Date(a.nextRun).getTime() - new Date(b.nextRun).getTime()
      })

      res.json({
        timestamp: new Date().toISOString(),
        totalJobs: jobs.length,
        enabledJobs: jobs.filter((job) => job.enabled).length,
        jobs,
      })
    } catch (err) {
      if (/** @type {NodeJS.ErrnoException} */ (err).code === 'ENOENT') {
        res.json({ timestamp: new Date().toISOString(), totalJobs: 0, enabledJobs: 0, jobs: [] })
      } else {
        console.error('Error reading crons:', err)
        res.status(500).json({ error: 'Failed to read crons' })
      }
    }
  })

  app.get('/api/alerts', async (req, res) => {
    try {
      const alerts = []
      const limit = Math.min(Number.parseInt(String(req.query.limit || '20'), 10) || 20, 100)

      async function collect(dirName, type, defaultPriority) {
        try {
          const dirPath = path.join(config.missionControlPath, dirName)
          const files = await fs.readdir(dirPath)
          for (const file of files.slice(-20)) {
            if (!file.endsWith('.md')) continue
            try {
              const filePath = path.join(dirPath, file)
              const [content, stats] = await Promise.all([
                fs.readFile(filePath, 'utf-8'),
                fs.stat(filePath),
              ])
              const priorityMatch = content.match(/Priority:\s*🔴|Priority:\s*HIGH|CRITICAL|URGENT/i)
              const titleMatch = content.match(/^#\s*(.+)/m)
              const fromMatch = content.match(/(?:From|Agent):\s*(\w+)/i)
              alerts.push({
                id: file,
                type,
                title: titleMatch ? titleMatch[1].slice(0, 60) : file.replace(/\.md$/, ''),
                agent: fromMatch ? fromMatch[1].toUpperCase() : null,
                priority: type === 'alert' ? (priorityMatch ? 'high' : 'medium') : defaultPriority,
                timestamp: stats.mtime,
                source: dirName,
              })
            } catch {
              // Skip unreadable alert files.
            }
          }
        } catch (err) {
          if (/** @type {NodeJS.ErrnoException} */ (err).code !== 'ENOENT') {
            console.error(`Error reading ${dirName}:`, /** @type {Error} */ (err).message)
          }
        }
      }

      await collect('alerts', 'alert', 'medium')
      await collect('escalations', 'escalation', 'high')
      alerts.sort((a, b) => new Date(b.timestamp).getTime() - new Date(a.timestamp).getTime())

      res.json({
        timestamp: new Date().toISOString(),
        count: alerts.length,
        alerts: alerts.slice(0, limit),
      })
    } catch (err) {
      console.error('Error fetching alerts:', err)
      res.status(500).json({ error: 'Failed to fetch alerts' })
    }
  })

  app.get('/api/logs', async (req, res) => {
    try {
      const logsPath = path.join(config.clawdPath, 'logs')
      const { file, lines = 50 } = req.query

      if (file) {
        const safeName = path.basename(String(file))
        const filePath = path.join(logsPath, safeName)
        try {
          const content = await fs.readFile(filePath, 'utf-8')
          const logLines = content.split('\n').slice(-Number.parseInt(String(lines), 10) || 50)
          res.json({ file: safeName, lines: logLines.length, content: logLines.join('\n') })
        } catch (err) {
          if (/** @type {NodeJS.ErrnoException} */ (err).code === 'ENOENT') {
            res.status(404).json({ error: 'Log file not found' })
          } else {
            throw err
          }
        }
        return
      }

      const files = []
      async function scanDir(dir, prefix = '') {
        try {
          const entries = await fs.readdir(dir, { withFileTypes: true })
          for (const entry of entries) {
            const fullPath = path.join(dir, entry.name)
            const relativePath = prefix ? `${prefix}/${entry.name}` : entry.name
            if (entry.isDirectory()) {
              await scanDir(fullPath, relativePath)
            } else if (entry.name.endsWith('.log') || entry.name.endsWith('.txt')) {
              const stats = await fs.stat(fullPath)
              files.push({
                name: relativePath,
                size: stats.size,
                modified: stats.mtime,
                sizeHuman: stats.size > 1024 ? `${(stats.size / 1024).toFixed(1)}KB` : `${stats.size}B`,
              })
            }
          }
        } catch {
          // Ignore permission errors while scanning logs.
        }
      }

      await scanDir(logsPath)
      files.sort((a, b) => new Date(b.modified).getTime() - new Date(a.modified).getTime())
      res.json({
        timestamp: new Date().toISOString(),
        logsPath,
        files: files.slice(0, 50),
      })
    } catch (err) {
      console.error('Error reading logs:', err)
      res.status(500).json({ error: 'Failed to read logs' })
    }
  })

  app.get('/api/git', async (_req, res) => {
    try {
      const [{ stdout: status }, { stdout: commits }, { stdout: branch }] = await Promise.all([
        execFileAsync('git', ['status', '--short'], { cwd: config.clawdPath, encoding: 'utf-8' }),
        execFileAsync('git', ['log', '--oneline', '-10'], { cwd: config.clawdPath, encoding: 'utf-8' }),
        execFileAsync('git', ['branch', '--show-current'], { cwd: config.clawdPath, encoding: 'utf-8' }),
      ])

      res.json({
        timestamp: new Date().toISOString(),
        branch: branch.trim(),
        status: status.trim().split('\n').filter(Boolean),
        recentCommits: commits.trim().split('\n').filter(Boolean).map((line) => {
          const [hash, ...msg] = line.split(' ')
          return { hash, message: msg.join(' ') }
        }),
      })
    } catch (err) {
      console.error('Error getting git info:', err)
      res.status(500).json({ error: 'Failed to get git info' })
    }
  })

  app.get('/api/metrics', async (_req, res) => {
    try {
      const today = new Date().toISOString().split('T')[0]
      const metrics = {
        timestamp: new Date().toISOString(),
        today,
        agents: {},
        summary: {
          totalAgents: 0,
          activeAgents: 0,
          blockedAgents: 0,
          idleAgents: 0,
          tasksCompletedToday: 0,
          alertsToday: 0,
          buildsToday: 0,
          commitsToday: 0,
        },
      }

      await Promise.all(AGENT_IDS.map(async (name) => {
        try {
          const workingPath = path.join(config.memoryPath, name, 'WORKING.md')
          const content = await fs.readFile(workingPath, 'utf-8')
          const statusMatch = content.match(/\*\*Status:\*\*\s*(.+)/i)
          const status = statusMatch ? statusMatch[1].toLowerCase() : 'unknown'
          let tasksToday = 0
          if (name === 'forge') {
            const buildMatch = content.match(/Today's Build Count:\s*(\d+)/i)
            if (buildMatch) {
              tasksToday = Number.parseInt(buildMatch[1], 10)
              metrics.summary.buildsToday = tasksToday
            }
          }
          const todayMentions = (content.match(new RegExp(today, 'g')) || []).length
          const mapped = mapMetricsStatus(status)
          metrics.agents[name] = {
            status: mapped,
            tasksToday,
            activityToday: todayMentions > 0,
          }
          metrics.summary.totalAgents++
          if (mapped === 'active') metrics.summary.activeAgents++
          if (mapped === 'blocked') metrics.summary.blockedAgents++
          if (mapped === 'idle') metrics.summary.idleAgents++
        } catch (err) {
          if (/** @type {NodeJS.ErrnoException} */ (err).code !== 'ENOENT') {
            console.error(`Error reading ${name} WORKING.md:`, /** @type {Error} */ (err).message)
          }
        }
      }))

      try {
        const completedPath = path.join(config.missionControlPath, 'completed')
        const files = await fs.readdir(completedPath)
        for (const file of files) {
          if (!file.endsWith('.md')) continue
          try {
            const stat = await fs.stat(path.join(completedPath, file))
            if (stat.mtime.toISOString().startsWith(today)) metrics.summary.tasksCompletedToday++
          } catch {
            // Ignore unreadable completed files.
          }
        }
      } catch (err) {
        if (/** @type {NodeJS.ErrnoException} */ (err).code !== 'ENOENT') {
          console.error('Error reading completed missions:', /** @type {Error} */ (err).message)
        }
      }

      try {
        const alertsPath = path.join(config.missionControlPath, 'alerts')
        const files = await fs.readdir(alertsPath)
        for (const file of files) {
          try {
            const stat = await fs.stat(path.join(alertsPath, file))
            if (stat.mtime.toISOString().startsWith(today)) metrics.summary.alertsToday++
          } catch {
            // Ignore unreadable alert files.
          }
        }
      } catch (err) {
        if (/** @type {NodeJS.ErrnoException} */ (err).code !== 'ENOENT') {
          console.error('Error reading alerts:', /** @type {Error} */ (err).message)
        }
      }

      try {
        const { stdout } = await execFileAsync(
          'git',
          ['log', '--oneline', `--since=${today}T00:00:00`],
          { cwd: config.clawdPath, encoding: 'utf-8' }
        )
        metrics.summary.commitsToday = stdout.trim() ? stdout.trim().split('\n').length : 0
      } catch {
        metrics.summary.commitsToday = 0
      }

      res.json(metrics)
    } catch (err) {
      console.error('Error computing metrics:', err)
      res.status(500).json({ error: 'Failed to compute metrics' })
    }
  })

  app.get('/api/prs', async (_req, res) => {
    try {
      const repos = [
        'abmccull/churn-buster',
        'abmccull/missioncontrol',
        'abmccull/disputeshield-ai',
      ]
      const allPRs = []

      for (const repo of repos) {
        try {
          const { stdout } = await execFileAsync(
            'gh',
            ['pr', 'list', '--repo', repo, '--state', 'open', '--json', 'number,title,author,createdAt,url,labels,headRefName,isDraft', '--limit', '10'],
            { encoding: 'utf-8', timeout: 10000 }
          )
          const prs = JSON.parse(stdout)
          for (const pr of prs) {
            allPRs.push({
              repo: repo.split('/')[1],
              repoFull: repo,
              number: pr.number,
              title: pr.title,
              author: pr.author?.login || 'unknown',
              branch: pr.headRefName,
              isDraft: pr.isDraft,
              labels: pr.labels?.map((label) => label.name) || [],
              url: pr.url,
              createdAt: pr.createdAt,
              age: getAge(pr.createdAt),
            })
          }
        } catch (err) {
          console.error(`Error fetching PRs for ${repo}:`, /** @type {Error} */ (err).message)
        }
      }

      allPRs.sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime())
      const byRepo = {}
      for (const pr of allPRs) {
        if (!byRepo[pr.repo]) byRepo[pr.repo] = []
        byRepo[pr.repo].push(pr)
      }

      res.json({
        timestamp: new Date().toISOString(),
        totalOpen: allPRs.length,
        byRepo,
        prs: allPRs,
      })
    } catch (err) {
      console.error('Error fetching PRs:', err)
      res.status(500).json({ error: 'Failed to fetch PRs' })
    }
  })

  app.get('/api/builds', async (req, res) => {
    try {
      const limit = Math.min(Number.parseInt(String(req.query.limit || '20'), 10) || 20, 100)
      const agent = typeof req.query.agent === 'string' ? req.query.agent : null
      const buildsPath = path.join(config.missionControlPath, 'builds')
      const builds = []

      try {
        const files = await fs.readdir(buildsPath)
        for (const file of files.slice(-limit * 2)) {
          if (!file.endsWith('.md')) continue
          if (agent && !file.toLowerCase().startsWith(agent.toLowerCase())) continue
          try {
            const filePath = path.join(buildsPath, file)
            const [content, stats] = await Promise.all([
              fs.readFile(filePath, 'utf-8'),
              fs.stat(filePath),
            ])
            const titleMatch = content.match(/^#\s*(.+)/m)
            const agentMatch = file.match(/^(\w+)-/)
            const isComplete = content.includes('✅') || content.toLowerCase().includes('complete')
            const isFailed = content.includes('❌') || content.toLowerCase().includes('failed')
            const projectMatch = content.match(/(?:Project|Repo):\s*(\S+)/i)
            builds.push({
              id: file,
              title: titleMatch ? titleMatch[1].slice(0, 80) : file.replace(/\.md$/, ''),
              agent: agentMatch ? agentMatch[1].toUpperCase() : 'UNKNOWN',
              project: projectMatch ? projectMatch[1] : null,
              status: isFailed ? 'failed' : isComplete ? 'complete' : 'in-progress',
              timestamp: stats.mtime,
              age: getAge(stats.mtime.toISOString()),
            })
          } catch {
            // Skip unreadable build files.
          }
        }
      } catch (err) {
        if (/** @type {NodeJS.ErrnoException} */ (err).code !== 'ENOENT') {
          console.error('Error reading builds:', /** @type {Error} */ (err).message)
        }
      }

      builds.sort((a, b) => new Date(b.timestamp).getTime() - new Date(a.timestamp).getTime())
      res.json({
        timestamp: new Date().toISOString(),
        count: builds.length,
        builds: builds.slice(0, limit),
      })
    } catch (err) {
      console.error('Error fetching builds:', err)
      res.status(500).json({ error: 'Failed to fetch builds' })
    }
  })

  const distPath = path.join(__dirname, '..', 'dist')
  app.use(express.static(distPath))
  app.get('/{*path}', (_req, res) => {
    res.sendFile(path.join(distPath, 'index.html'), (err) => {
      if (err) res.status(404).json({ error: 'Not found' })
    })
  })

  return { app, getAgentStatus, getAgentTask }
}
