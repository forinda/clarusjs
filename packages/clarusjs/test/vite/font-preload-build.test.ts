// #1023: a font under src/ is hashed into assets/ (cached for a year). A <link rel="preload"> with a relative href is
// that same built file: the compiler imports it with ?url, so the preload is the request the stylesheet's url() makes.
import { mkdirSync, mkdtempSync, readdirSync, readFileSync, symlinkSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { resolve } from 'node:path'
import { createBuilder } from 'vite'
import { expect, test } from 'vitest'
import clarusjs from '../../src/vite/plugin.ts'

async function check(base: string) {
  const root = mkdtempSync(resolve(tmpdir(), 'clarus-font-'))
  const files: Record<string, string> = {
    'src/fonts/brand.woff2': 'wOF2'.padEnd(5000, '.'), // over Vite's 4 KB inline limit, as real fonts are
    'src/fonts.css': "@font-face { font-family: Brand; src: url('./fonts/brand.woff2') format('woff2'); }\nbody { font-family: Brand; }\n",
    'src/pages/index.tscl': [
      "@import '../fonts.css'",
      '<cl-head><link rel="preload" as="font" type="font/woff2" crossorigin href="../fonts/brand.woff2"></cl-head>',
      '<p>home</p>',
      '',
    ].join('\n'),
    'src/pages/404.tscl': '<p>not found</p>\n',
  }
  for (const [file, text] of Object.entries(files)) {
    mkdirSync(resolve(root, file, '..'), { recursive: true })
    writeFileSync(resolve(root, file), text)
  }
  mkdirSync(resolve(root, 'node_modules'))
  symlinkSync(resolve(import.meta.dirname, '../..'), resolve(root, 'node_modules/clarusjs'), 'junction')
  await (await createBuilder({ root, base, configFile: false, logLevel: 'silent', plugins: [clarusjs()] })).buildApp()
  const client = resolve(root, 'dist/client')
  const fonts = readdirSync(resolve(client, 'assets')).filter((f) => f.endsWith('.woff2'))
  expect(fonts).toHaveLength(1)
  const css = readdirSync(client, { recursive: true, encoding: 'utf8' }).filter((f) => f.endsWith('.css')).map((f) => readFileSync(resolve(client, f), 'utf8')).join('')
  expect(css).toContain(`${base}assets/${fonts[0]}`)
  const html = readFileSync(resolve(client, 'index.html'), 'utf8')
  expect(html).toMatch(new RegExp(`<link rel="preload" as="font" type="font/woff2" crossorigin href="${base}assets/${fonts[0]!.replace('.', '\\.')}">`))
}

test('#1023: a font preloaded by its relative path is preloaded at the hashed path its @font-face loads', () => check('/'), 120_000)

test('#1023: the same under a base, which it gets once', () => check('/docs/'), 120_000)
