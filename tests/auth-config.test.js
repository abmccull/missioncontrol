import { mkdtemp, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { describe, expect, it } from 'vitest'
import { getApiToken, isWebSocketAuthorized, readRequestToken } from '../server/lib/auth.js'
import { loadEnvFile } from '../server/lib/config.js'
import { getApiBaseUrl, getWebSocketUrl } from '../src/lib/api.js'

describe('auth helpers', () => {
  it('treats blank tokens as disabled', () => {
    expect(getApiToken({ MISSIONCONTROL_API_TOKEN: '  ' })).toBeNull()
    expect(getApiToken({ MISSIONCONTROL_API_TOKEN: 'abc' })).toBe('abc')
  })

  it('reads bearer tokens from requests', () => {
    const req = {
      get(name) {
        if (name === 'authorization') return 'Bearer secret'
        return null
      },
    }
    expect(readRequestToken(req)).toBe('secret')
  })

  it('authorizes websocket query tokens', () => {
    const req = { headers: { host: 'localhost:3001' }, url: '/ws?token=secret' }
    expect(isWebSocketAuthorized('secret', req)).toBe(true)
    expect(isWebSocketAuthorized('secret', { headers: { host: 'localhost:3001' }, url: '/ws' })).toBe(false)
    expect(isWebSocketAuthorized(null, req)).toBe(true)
  })
})

describe('env file loading', () => {
  it('loads missing keys from .env without overriding existing values', async () => {
    const dir = await mkdtemp(path.join(tmpdir(), 'mc-env-'))
    const filePath = path.join(dir, '.env')
    await writeFile(filePath, 'CLAWD_PATH=/from-file\nPORT=4000\n# comment\n')
    const env = { PORT: '3001' }
    loadEnvFile(filePath, env)
    expect(env.CLAWD_PATH).toBe('/from-file')
    expect(env.PORT).toBe('3001')
  })
})

describe('frontend api helpers', () => {
  it('defaults to same-origin urls', () => {
    expect(getApiBaseUrl({})).toBe('')
    expect(getWebSocketUrl({}, { protocol: 'http:', host: 'localhost:3000' })).toBe('ws://localhost:3000/ws')
  })

  it('honors explicit overrides', () => {
    expect(getApiBaseUrl({ VITE_API_URL: 'https://api.example/' })).toBe('https://api.example')
    expect(getWebSocketUrl({ VITE_WS_URL: 'wss://api.example/ws' })).toBe('wss://api.example/ws')
  })

  it('appends the API token to an overridden websocket url', () => {
    expect(getWebSocketUrl({
      VITE_WS_URL: 'wss://api.example/ws?foo=1',
      VITE_API_TOKEN: 'secret',
    })).toBe('wss://api.example/ws?foo=1&token=secret')
  })
})
