// @ts-check
import http from 'node:http'
import path from 'node:path'
import fs from 'node:fs/promises'
import { WebSocketServer } from 'ws'
import { watch } from 'chokidar'

import { createApp } from './app.js'
import { AGENT_IDS } from './lib/agents.js'
import { isWebSocketAuthorized } from './lib/auth.js'
import { loadConfig } from './lib/config.js'
import { parseMissionFile } from './lib/missions.js'

const config = loadConfig()
const clients = new Set()

function broadcast(event) {
  const message = JSON.stringify(event)
  for (const client of clients) {
    if (client.readyState === 1) client.send(message)
  }
}

const { app, getAgentStatus, getAgentTask } = createApp(config, {
  broadcast,
  getClientCount: () => clients.size,
})

const server = http.createServer(app)
const wss = new WebSocketServer({ noServer: true })

wss.on('connection', (ws) => {
  clients.add(ws)
  ws.send(JSON.stringify({ type: 'connected', timestamp: Date.now() }))
  ws.on('close', () => clients.delete(ws))
  ws.on('error', () => clients.delete(ws))
})

server.on('upgrade', (req, socket, head) => {
  const host = req.headers.host || 'localhost'
  const url = new URL(req.url || '/', `http://${host}`)
  if (url.pathname !== '/ws') {
    socket.destroy()
    return
  }
  if (!isWebSocketAuthorized(config.apiToken, req)) {
    socket.write('HTTP/1.1 401 Unauthorized\r\n\r\n')
    socket.destroy()
    return
  }
  wss.handleUpgrade(req, socket, head, (ws) => {
    wss.emit('connection', ws, req)
  })
})

const watchPaths = [
  path.join(config.memoryPath, '*', 'WORKING.md'),
  path.join(config.missionControlPath, 'active', '*.md'),
  path.join(config.missionControlPath, 'completed', '*.md'),
  path.join(config.clawdPath, 'dashboard', 'state.json'),
]

const debounceMap = new Map()
function debounce(key, fn, delay = 500) {
  if (debounceMap.has(key)) clearTimeout(debounceMap.get(key))
  debounceMap.set(key, setTimeout(() => {
    fn()
    debounceMap.delete(key)
  }, delay))
}

/** @type {import('chokidar').FSWatcher | null} */
let watcher = null
/** @type {ReturnType<typeof setInterval> | null} */
let statsTimer = null

if (config.enableWatchers) {
  watcher = watch(watchPaths, {
    persistent: true,
    ignoreInitial: true,
    awaitWriteFinish: { stabilityThreshold: 300, pollInterval: 100 },
  })

  watcher.on('change', (filePath) => {
    debounce(filePath, async () => {
      if (filePath.includes('/memory/') && filePath.endsWith('WORKING.md')) {
        const match = filePath.match(/memory\/(\w+)\/WORKING\.md/)
        if (!match) return
        const agentDir = match[1]
        const status = await getAgentStatus(agentDir)
        const task = await getAgentTask(agentDir)
        broadcast({
          type: 'agent:status',
          payload: {
            id: agentDir,
            name: agentDir.toUpperCase(),
            status,
            currentTask: task,
            lastSeen: Date.now(),
          },
        })
        broadcast({
          type: 'feed:activity',
          payload: {
            id: `${agentDir}-${Date.now()}`,
            agent: agentDir.toUpperCase(),
            action: status === 'working' ? 'is working' : 'updated',
            target: task || 'status',
            time: 'just now',
            type: 'status',
          },
        })
      } else if (filePath.includes('/mission-control/')) {
        const filename = path.basename(filePath)
        if (filePath.includes('/active/')) {
          try {
            const content = await fs.readFile(filePath, 'utf-8')
            broadcast({ type: 'mission:update', payload: parseMissionFile(content, filename) })
          } catch (err) {
            if (/** @type {NodeJS.ErrnoException} */ (err).code !== 'ENOENT') {
              console.error(`Error reading mission ${filename}:`, /** @type {Error} */ (err).message)
            }
          }
        } else if (filePath.includes('/completed/')) {
          broadcast({ type: 'mission:complete', payload: { id: filename } })
        }
      } else if (filePath.endsWith('state.json')) {
        broadcast({ type: 'agents:refresh' })
      }
    })
  })

  watcher.on('add', (filePath) => {
    if (!filePath.includes('/mission-control/active/')) return
    debounce(`add-${filePath}`, async () => {
      const filename = path.basename(filePath)
      try {
        const content = await fs.readFile(filePath, 'utf-8')
        broadcast({ type: 'mission:new', payload: parseMissionFile(content, filename) })
      } catch (err) {
        if (/** @type {NodeJS.ErrnoException} */ (err).code !== 'ENOENT') {
          console.error(`Error reading new mission ${filename}:`, /** @type {Error} */ (err).message)
        }
      }
    })
  })

  watcher.on('unlink', (filePath) => {
    if (!filePath.includes('/mission-control/active/')) return
    broadcast({ type: 'mission:removed', payload: { id: path.basename(filePath) } })
  })

  statsTimer = setInterval(async () => {
    let activeCount = 0
    for (const agent of AGENT_IDS) {
      const status = await getAgentStatus(agent)
      if (status === 'working') activeCount++
    }

    let queuedMissions = 0
    try {
      const files = await fs.readdir(path.join(config.missionControlPath, 'active'))
      queuedMissions = files.filter((file) => file.endsWith('.md')).length
    } catch (err) {
      if (/** @type {NodeJS.ErrnoException} */ (err).code !== 'ENOENT') {
        console.error('Error counting missions:', /** @type {Error} */ (err).message)
      }
    }

    broadcast({
      type: 'stats:update',
      payload: {
        activeAgents: activeCount,
        totalAgents: 15,
        queuedMissions,
        timestamp: Date.now(),
      },
    })
  }, config.statsIntervalMs)
}

server.listen(config.port, config.host, () => {
  console.log(`Mission Control running on http://${config.host}:${config.port}`)
  console.log(`WebSocket available at ws://${config.host}:${config.port}/ws`)
  console.log(`Reading from: ${config.clawdPath}`)
  if (!config.apiToken) {
    console.warn('MISSIONCONTROL_API_TOKEN is not set; API authentication is disabled.')
  }
})

export { server, wss, watcher, statsTimer }
