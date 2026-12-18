// #905 (side finding): a client route's shell carries its layout's stylesheets: the <link> and <style> in the layout's
// <head>, and the CSS its script imports (built into the layout's chunk, which no page linked).
import { readdirSync, readFileSync, rmSync } from 'node:fs'
import { resolve } from 'node:path'
import { createBuilder } from 'vite'
import { beforeAll, expect, test } from 'vitest'

const root = resolve(import.meta.dirname, 'fixtures/site-client-layout')
beforeAll(async () => {
  rmSync(resolve(root, 'dist'), { recursive: true, force: true })
  await (await createBuilder({ root, configFile: resolve(root, 'vite.config.ts'), logLevel: 'silent' })).buildApp()
}, 120_000)

test('#905: a client route\'s shell links the CSS its layout imports and keeps the layout head\'s <link> and <style>', () => {
  const head = /<head>([\s\S]*)<\/head>/.exec(readFileSync(resolve(root, 'dist/client/app/two/index.html'), 'utf8'))![1]!
  const sheet = readdirSync(resolve(root, 'dist/client/assets')).find((f) => f.endsWith('.css') && readFileSync(resolve(root, 'dist/client/assets', f), 'utf8').includes('.from-import'))!
  expect(head).toContain(`<link rel="stylesheet" href="/assets/${sheet}">`)
  expect(head).toContain('<link rel="stylesheet" href="/extra.css">')
  expect(head).toContain('<style>.from-head { color: rebeccapurple }</style>')
  // once each
  expect(head.split('/extra.css').length).toBe(2)
})
