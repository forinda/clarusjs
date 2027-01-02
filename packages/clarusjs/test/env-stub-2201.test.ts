// #2201: defineEnv().server follows process.env: vi.stubEnv() in a later test is read, and while nothing the contract
// names changes, the same parsed object comes back.
import { afterEach, expect, test, vi } from 'vitest'
import { defineEnv, v } from '../src/env.ts'

afterEach(() => vi.unstubAllEnvs())
const env = defineEnv({ server: { API_URL_2201: v.url(), POOL_2201: v.number().default(5) } })

test('a first read', () => {
  vi.stubEnv('API_URL_2201', 'https://a.test')
  expect(env.server.API_URL_2201).toBe('https://a.test')
  expect(env.server).toBe(env.server) // unchanged: the same object
})

test('a later test\'s stub is read', () => {
  vi.stubEnv('API_URL_2201', 'https://b.test')
  expect(env.server.API_URL_2201).toBe('https://b.test')
  vi.stubEnv('POOL_2201', '9')
  expect(env.server.POOL_2201).toBe(9)
})
