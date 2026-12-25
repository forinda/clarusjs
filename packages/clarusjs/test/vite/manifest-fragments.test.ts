// #906 review: the fragment's modulepreload list is written to the file prerender wrote, which routeToFile() names: a
// route's %-encoded segment is a decoded folder on disk (/users/grace%20hopper → users/grace hopper/).
import { mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { resolve } from 'node:path'
import { expect, test } from 'vitest'
import { writeManifest } from '../../src/vite/manifest.ts'

test('a fragment under an encoded route gets its islands\' imports listed', () => {
  const dir = mkdtempSync(resolve(tmpdir(), 'clarus-manifest-frag-'))
  const client = resolve(dir, 'client')
  mkdirSync(resolve(client, '.vite'), { recursive: true })
  mkdirSync(resolve(client, 'users/grace hopper'), { recursive: true })
  mkdirSync(resolve(client, 'assets'), { recursive: true })
  writeFileSync(resolve(client, '.vite/manifest.json'), JSON.stringify({
    'src/x.tscl': { file: 'assets/x.js', imports: ['_dom.js'] },
    '_dom.js': { file: 'assets/dom.js' },
  }))
  for (const f of ['assets/x.js', 'assets/dom.js']) writeFileSync(resolve(client, f), '')
  const page = '<title>G</title><cl-island c="x" src="/assets/x.js"></cl-island>'
  writeFileSync(resolve(client, 'users/grace hopper/index.html'), page)
  writeFileSync(resolve(client, 'users/grace hopper/index.frag.html'), page)
  writeManifest(dir, ['/users/grace%20hopper', '/users/grace%20hopper/index.frag.html'], '/')
  expect(readFileSync(resolve(client, 'users/grace hopper/index.frag.html'), 'utf8'))
    .toBe('<title>G</title><link rel="modulepreload" href="/assets/dom.js"><cl-island c="x" src="/assets/x.js"></cl-island>')
})
