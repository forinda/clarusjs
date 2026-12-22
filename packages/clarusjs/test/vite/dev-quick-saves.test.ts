// #1743: two saves of one file in quick succession (an editor's format-on-save, a tool writing twice): the last wins.
import { mkdirSync, mkdtempSync, symlinkSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { resolve } from 'node:path'
import { createServer } from 'vite'
import { expect, test, vi } from 'vitest'
import clarusjs from '../../src/vite/plugin.ts'

test('dev: the second of two saves less than 50 ms apart reaches the page', async () => {
  const root = mkdtempSync(resolve(tmpdir(), 'clarus-quick-saves-'))
  const w = (path: string, text: string) => { mkdirSync(resolve(root, path, '..'), { recursive: true }); writeFileSync(resolve(root, path), text) }
  w('src/pages/index.tscl', '<site-card />\n<h1>Home 0</h1>\n')
  w('src/components/site-card.tscl', '<div>Card 0</div>\n')
  mkdirSync(resolve(root, 'node_modules'))
  symlinkSync(resolve(import.meta.dirname, '../..'), resolve(root, 'node_modules/clarusjs'), 'junction')
  const server = await createServer({ root, configFile: false, logLevel: 'silent', server: { port: 0 }, plugins: [clarusjs()] })
  await server.listen()
  const url = server.resolvedUrls!.local[0]!
  const get = async () => (await fetch(url)).text()
  const sleep = (ms: number) => new Promise((done) => setTimeout(done, ms))
  try {
    expect(await get()).toContain('Card 0')
    for (let i = 1; i <= 6; i++) {
      // Alternately a page and a component; each pair: a first save, a request in between (the page renders it), the second.
      const [file, tag, text] = i % 2 ? ['src/pages/index.tscl', 'Home', (n: string) => `<site-card />\n<h1>Home ${n}</h1>\n`] : ['src/components/site-card.tscl', 'Card', (n: string) => `<div>Card ${n}</div>\n`]
      w(file, text(`${i}a`))
      await sleep(i * 7)
      await get().catch(() => {})
      w(file, text(`${i}b`))
      let html = ''
      for (let k = 0; k < 40 && !html.includes(`${tag} ${i}b`); k++) { await sleep(100); html = await get() }
      // And it stays: no later event brings the first save back.
      await sleep(300)
      expect(await get(), `save ${i}`).toContain(`${tag} ${i}b`)
    }
  } finally {
    await server.close()
  }
}, 30_000)

test('dev: a change heard twice with the same text still checks a save the watcher dropped after it', async () => {
  const root = mkdtempSync(resolve(tmpdir(), 'clarus-quick-saves-'))
  const card = resolve(root, 'src/components/site-card.tscl')
  mkdirSync(resolve(card, '..'), { recursive: true })
  writeFileSync(card, '<div>A</div>\n')
  // No file watcher: the test sends the change events, as chokidar would, and drops the third save's as its throttle does.
  const server = await createServer({ root, configFile: false, logLevel: 'silent', server: { watch: null }, plugins: [clarusjs()] })
  const changes: string[] = []
  server.watcher.on('change', (f) => changes.push(f))
  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] })
  try {
    server.watcher.emit('change', card) // a save of A
    vi.advanceTimersByTime(40)
    server.watcher.emit('change', card) // A again
    vi.advanceTimersByTime(30) // the first event's check has run
    writeFileSync(card, '<div>B</div>\n') // its event dropped
    vi.advanceTimersByTime(60) // the second event's check
    expect(changes).toEqual([card, card, card])
  } finally {
    vi.useRealTimers()
    await server.close()
  }
})
