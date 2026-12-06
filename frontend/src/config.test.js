import { afterEach, describe, expect, it, vi } from 'vitest'

async function loadMode(value) {
  vi.resetModules()
  vi.stubEnv('VITE_API_MODE', value)
  const { API_MODE } = await import('./config.js')
  return API_MODE
}

afterEach(() => {
  vi.unstubAllEnvs()
  vi.resetModules()
})

describe('API mode selection', () => {
  it('defaults to the live Django API when no mode is set', async () => {
    await expect(loadMode('')).resolves.toBe('live')
  })

  it('uses fixtures only for an explicit fixtures mode', async () => {
    await expect(loadMode('fixtures')).resolves.toBe('fixtures')
    await expect(loadMode(' FIXTURES ')).resolves.toBe('fixtures')
  })

  it('treats explicit live and unknown values as live', async () => {
    await expect(loadMode('live')).resolves.toBe('live')
    await expect(loadMode('anything-else')).resolves.toBe('live')
  })
})
