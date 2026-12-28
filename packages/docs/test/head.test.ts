// #916·8: Google Tag Manager was most of the docs' mobile blocking time. It loads once the page is idle, or on the
// first interaction, never as a script the page's load waits for.
import { afterEach, expect, test, vi } from 'vitest'
import { transformHead } from '../src/head.ts'

afterEach(() => { vi.unstubAllEnvs() })

test('GTM is injected after load, not fetched while the page loads', () => {
  vi.stubEnv('NO_ANALYTICS', '')
  const head = transformHead('<title>x</title>')
  expect(head).toContain('<meta name="generator" content="clarusjs">')
  expect(head).not.toMatch(/<script[^>]*\bsrc="https:\/\/www\.googletagmanager\.com/) // no tag the parser fetches
  expect(head).toContain("'https://www.googletagmanager.com/gtm.js?id=GTM-T4LNFLW4'")
  expect(head).toMatch(/requestIdleCallback/)
  expect(head).toMatch(/pointerdown/)
})

test('the browser tests build has no analytics', () => {
  vi.stubEnv('NO_ANALYTICS', '1')
  expect(transformHead('')).not.toContain('googletagmanager')
})
