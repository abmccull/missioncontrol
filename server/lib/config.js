// @ts-check
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const __dirname = path.dirname(fileURLToPath(import.meta.url))
export const REPO_ROOT = path.resolve(__dirname, '..', '..')
export const FIXTURE_CLAWD_PATH = path.join(REPO_ROOT, 'fixtures', 'clawd')

/**
 * Load KEY=VALUE pairs from a .env file into `env` without overriding existing keys.
 * @param {string} [filePath]
 * @param {NodeJS.ProcessEnv} [env]
 */
export function loadEnvFile(filePath = path.join(REPO_ROOT, '.env'), env = process.env) {
  if (!fs.existsSync(filePath)) return
  const content = fs.readFileSync(filePath, 'utf8')
  for (const rawLine of content.split('\n')) {
    const line = rawLine.trim()
    if (!line || line.startsWith('#')) continue
    const idx = line.indexOf('=')
    if (idx === -1) continue
    const key = line.slice(0, idx).trim()
    if (!key || env[key] !== undefined) continue
    let value = line.slice(idx + 1).trim()
    if (
      (value.startsWith('"') && value.endsWith('"')) ||
      (value.startsWith("'") && value.endsWith("'"))
    ) {
      value = value.slice(1, -1)
    }
    env[key] = value
  }
}

/**
 * @param {NodeJS.ProcessEnv} [env]
 */
export function loadConfig(env = process.env) {
  if (env === process.env) loadEnvFile()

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
