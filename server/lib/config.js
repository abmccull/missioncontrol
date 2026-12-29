// @ts-check
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const __dirname = path.dirname(fileURLToPath(import.meta.url))
export const REPO_ROOT = path.resolve(__dirname, '..', '..')
export const FIXTURE_CLAWD_PATH = path.join(REPO_ROOT, 'fixtures', 'clawd')

/**
 * @param {NodeJS.ProcessEnv} [env]
 */
export function loadConfig(env = process.env) {
  const defaultClawd = fs.existsSync(FIXTURE_CLAWD_PATH)
    ? FIXTURE_CLAWD_PATH
    : '/home/node/clawd'

  const clawdPath = env.CLAWD_PATH || defaultClawd
  const corsOrigins = (env.CORS_ORIGINS || 'http://localhost:3000,http://127.0.0.1:3000,http://localhost:4173,http://127.0.0.1:4173')
    .split(',')
    .map((origin) => origin.trim())
    .filter(Boolean)

  return {
    port: Number.parseInt(env.PORT || '3001', 10),
    host: env.HOST || '0.0.0.0',
    clawdPath,
    agentsPath: path.join(clawdPath, 'agents'),
    missionControlPath: path.join(clawdPath, 'mission-control'),
    memoryPath: path.join(clawdPath, 'memory'),
    cronPath: path.join(env.HOME || '/home/node', '.clawdbot', 'cron', 'jobs.json'),
    sessionsPath: path.join(env.HOME || '/home/node', '.clawdbot', 'agents', 'main', 'sessions'),
    corsOrigins,
    apiToken: env.MISSIONCONTROL_API_TOKEN?.trim() || null,
    enableWatchers: env.MISSIONCONTROL_DISABLE_WATCHERS !== '1',
    statsIntervalMs: Number.parseInt(env.MISSIONCONTROL_STATS_INTERVAL_MS || '10000', 10),
  }
}
