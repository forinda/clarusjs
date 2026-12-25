// @vitest-environment node
// The combobox's server HTML where it's rendered for real: no window, so `browser` is false (happy-dom has one).
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { pathToFileURL } from 'node:url'
import { compile } from 'clarusjs/compiler'
import { expect, test } from 'vitest'

const clarus = (path: string) => pathToFileURL(resolve(import.meta.dirname, '../node_modules/clarusjs/src', path)).href

test('#1830 review: a named combobox\'s hidden inputs come disabled from the server, so a form without JavaScript posts its <select> fallback alone', async () => {
  const { code } = compile(readFileSync(resolve(import.meta.dirname, '../src/combobox.tscl'), 'utf8'), { file: 'combobox.tscl', target: 'server', clientUrl: '/combobox.js' })
  const mod = await import(`data:text/javascript,${encodeURIComponent(code.replaceAll("'clarusjs/runtime/server'", `'${clarus('runtime/server.ts')}'`).replaceAll("'clarusjs/fetch'", `'${clarus('fetch/index.ts')}'`).replaceAll("'clarusjs/runtime'", `'${clarus('runtime/index.ts')}'`))}`)
  const html: string = await mod.render({ id: 'l', label: 'Letter', options: [{ value: 'a', label: 'A' }, { value: 'b', label: 'B' }], name: 'letter', value: 'b' })
  const input = /<input type="hidden"[^>]*>/.exec(html)?.[0] ?? ""
  expect(input).toContain('value="b"')
  expect(input).toMatch(/ disabled[ >]/)
})
