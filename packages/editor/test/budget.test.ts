// The cost of a composer: everything a page with one loads, the clarusjs runtime included, is at most 90 KB gzip.
// The emoji list is its own chunk, loaded on the first ":" (outside that figure), and nothing imports it up front.
import { mkdirSync, mkdtempSync, readdirSync, readFileSync, symlinkSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { resolve } from 'node:path'
import { gzipSync } from 'node:zlib'
import { createBuilder } from 'vite'
import { expect, test } from 'vitest'
import clarusjs from 'clarusjs/vite'

// 85 KB (was 80, set in #647): the parts as separate islands (about 2.5 KB more than one component), then #647's
// review fixes (a guard on every render spec against handlers and script tags, stale suggestions, a Tab stop) took a
// full chat composer to 82,083 B. ProseMirror is about 65 KB of it.
// 88 KB (was 85): batch 20's editor issues (#1140 active with arguments, #1148 toolbar arguments, #1149 the link hook,
// #1150 the toolbar overflow, #1155 sendable, #1141 editable, #1145 suggestion content, #1154 part content) took a full
// chat composer to 88,318 B, from 84,984 B; the toolbar stack is 1.7 KB of that.
// 90 KB (was 89): batch 117 (#2074 P1, the framework-free core: events, the snapshot store and the signals binding over
// it), approved by the maintainer, 2026-12-31: a composer page went to 91,480 B, from 91,127 B.
// 89 KB (was 88): batch 78 (#836 P2, #837 P1, #838 P4), approved by the maintainer, 2026-12-26: the clarusjs runtime's page data block reader took a composer page to 90,151 B.
const BUDGET = 90 * 1024

test('a page with a composer ships at most 90 KB gzip of JavaScript; emoji load apart, on first use', async () => {
  const root = mkdtempSync(resolve(tmpdir(), 'clarusjs-editor-'))
  const w = (path: string, text: string) => { mkdirSync(resolve(root, path, '..'), { recursive: true }); writeFileSync(resolve(root, path), text) }
  // a chat composer made of the parts
  const parts = ['field', 'toolbar', 'tool', 'suggestions', 'count', 'send', 'files'].map((p) => `@import editor${p[0]!.toUpperCase() + p.slice(1)} from '@clarusjs/editor/components/${p}.tscl'`).join('\n')
  w('src/pages/index.tscl', parts + `
<html><head><title>Chat</title></head><body><form>
  <editorField attach="interaction" [id]="'msg'" [maxLength]="500" />
  <editorToolbar [field]="'msg'"><editorTool command="bold" label="Bold">B</editorTool><editorTool command="codeBlock" label="Code block">{}</editorTool></editorToolbar>
  <editorSuggestions [field]="'msg'" char="@" /><editorSuggestions [field]="'msg'" char="/" /><editorSuggestions [field]="'msg'" char=":" />
  <editorCount [field]="'msg'" /><editorFiles /><editorSend [field]="'msg'" />
</form></body></html>
`)
  mkdirSync(resolve(root, 'node_modules/@clarusjs'), { recursive: true })
  symlinkSync(resolve(import.meta.dirname, '../../clarusjs'), resolve(root, 'node_modules/clarusjs'), 'junction')
  symlinkSync(resolve(import.meta.dirname, '..'), resolve(root, 'node_modules/@clarusjs/editor'), 'junction')
  await (await createBuilder({ root, configFile: false, logLevel: 'silent', plugins: [clarusjs()] })).buildApp()

  const assets = resolve(root, 'dist/client/assets')
  // every chunk, the islands' too (their files may sit in folders under assets/)
  const js = readdirSync(assets, { recursive: true }).map(String).filter((f) => f.endsWith('.js')).map((f) => ({ f: f.split(/[\\/]/).pop()!, code: readFileSync(resolve(assets, f), 'utf8') }))
  const emoji = js.filter((c) => c.code.includes('grinning face'))
  expect(emoji.map((c) => c.f)).toHaveLength(1)
  const name = emoji[0]!.f
  // Only ever imported dynamically: import("./emoji-….js"), never a static import.
  for (const c of js) expect(c.code, c.f).not.toMatch(new RegExp(`(?:^|[;}\\s])import[^(]*["']\\./${name.replace(/[.]/g, '\\.')}["']`))
  const gzip = js.filter((c) => c.f !== name).reduce((n, c) => n + gzipSync(c.code, { level: 9 }).length, 0)
  console.log(`composer page: ${gzip} B gzip of ${BUDGET}; emoji: ${gzipSync(emoji[0]!.code, { level: 9 }).length} B`)
  expect(gzip).toBeLessThanOrEqual(BUDGET)
  expect(gzip).toBeGreaterThan(40 * 1024) // ProseMirror is in there: the build measured what it should
}, 180_000)
