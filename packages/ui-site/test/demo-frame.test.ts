// #1198: the code people copy is the component's own usage. The frame a demo sits in (padding, border, corners,
// surface) is the page's: the site draws it around every demo (.demo-frame in layouts/site.tscl), and no demo carries it.
import { readdirSync, readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { expect, test } from 'vitest'

const dir = resolve(import.meta.dirname, '../src')
const FRAME = [/padding: var\(--ui-space-6\);/, /border: 1px solid var\(--ui-border\);/, /border-radius: var\(--ui-radius\);/, /background: var\(--ui-bg\);/]

test('no demo draws the frame on its root', () => {
  const framed: string[] = []
  for (const f of readdirSync(resolve(dir, 'registry')).filter((f) => f.endsWith('-demo.tscl'))) {
    const root = /:scope \{([^}]*)\}/.exec(readFileSync(resolve(dir, 'registry', f), 'utf8'))?.[1] ?? ''
    if (FRAME.some((re) => re.test(root))) framed.push(f)
  }
  expect(framed).toEqual([])
})

test('every demo on a page sits in a .demo-frame, which the layout draws', () => {
  const pages = [resolve(dir, 'pages/index.md'), ...readdirSync(resolve(dir, 'pages/components')).map((f) => resolve(dir, 'pages/components', f))].filter((f) => f.endsWith('.md'))
  for (const p of pages) for (const line of readFileSync(p, 'utf8').split('\n')) {
    if (/^<\w+Demo \/>$/.test(line.trim())) throw new Error(`${p}: ${line} is outside a .demo-frame`)
  }
  const layout = readFileSync(resolve(dir, 'layouts/site.tscl'), 'utf8')
  const rule = /\.td-content \.demo-frame \{([^}]*)\}/.exec(layout)![1]!
  for (const re of FRAME) expect(rule).toMatch(re)
})
