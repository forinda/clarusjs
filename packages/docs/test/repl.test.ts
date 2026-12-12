// #243: the playground's pure building blocks.
import { describe, expect, test } from 'vitest'
import { prepare } from '../src/repl/prepare.ts'
import { decode, encode } from '../src/repl/share.ts'


describe('prepare (the page, before posting to the frame)', () => {
  const run = async (code: string) => import('data:text/javascript;base64,' + Buffer.from(prepare(code)).toString('base64'))

  test('the server and client imports compile() prints, aliases kept', () => {
    const server = "import { escape as __cl_escape, island as __cl_island } from 'clarusjs/runtime/server'\nexport function render() {}"
    expect(prepare(server)).toBe("const { escape: __cl_escape, island: __cl_island } = globalThis.__cl_repl['clarusjs/runtime/server']\nexport function render() {}")
    const client = "import { state, holes as __cl_holes } from 'clarusjs/runtime'\nexport function attach() {}"
    expect(prepare(client)).toBe("const { state, holes: __cl_holes } = globalThis.__cl_repl['clarusjs/runtime']\nexport function attach() {}")
  })

  test('double quotes and multi-line imports (copied as written from the script)', () => {
    expect(prepare('import { onDispose } from "clarusjs/runtime"\n')).toBe("const { onDispose } = globalThis.__cl_repl['clarusjs/runtime']\n")
    expect(prepare("import {\n  onDispose,\n  effect as fx,\n} from 'clarusjs/runtime'\n")).toBe("const { onDispose, effect: fx } = globalThis.__cl_repl['clarusjs/runtime']\n")
  })

  test('a line inside a string that looks like an import is left alone', () => {
    const code = "export const s = `\nimport { x } from 'lodash'\n`\n"
    expect(prepare(code)).toBe(code)
  })

  test('clarusjs/fetch is supported too (resource, action, request: the combobox example uses it)', () => {
    expect(prepare("import { json, resource } from 'clarusjs/fetch'\n")).toBe("const { json, resource } = globalThis.__cl_repl['clarusjs/fetch']\n")
  })

  test('clarusjs/forms is supported too (the forms engine: [engine], schemas, steps)', () => {
    expect(prepare("import { form } from 'clarusjs/forms'\n")).toBe("const { form } = globalThis.__cl_repl['clarusjs/forms']\n")
  })

  test('other imports are refused, naming the module', () => {
    expect(() => prepare("import x from 'lodash'\n")).toThrow("the playground supports imports from clarusjs/runtime, clarusjs/forms and clarusjs/fetch only, not 'lodash'")
    expect(() => prepare("import { render } from 'clarusjs/views'\n")).toThrow("not 'clarusjs/views'") // server code
    expect(() => prepare("import * as r from 'clarusjs/runtime'\n")).toThrow('import { … } from')
  })

  test('a loop that runs too long throws instead of hanging the page', async () => {
    const mod = await run('export function spin() { let i = 0; while (true) { i++ } }\nexport function bare() { for (;;) void 0 }\nexport function doer() { do {} while (true) }')
    const t = Date.now()
    expect(() => mod.spin()).toThrow(/a loop ran for more than 1 second/)
    expect(() => mod.bare()).toThrow(/a loop ran for more than 1 second/)
    expect(() => mod.doer()).toThrow(/a loop ran for more than 1 second/)
    expect(Date.now() - t).toBeLessThan(5000)
  })

  test('guarded loops still work: labels, continue, break, for-of, nested', async () => {
    const mod = await run('export function f() { let n = 0\n outer: for (let i = 0; i < 3; i++) { for (const j of [1, 2, 3]) { if (j === 2) continue outer; n += j } }\n while (n < 10) n++\n if (n) for (let k = 0; k < 2; k++) n++\n return n }')
    expect(mod.f()).toBe(12)
  })
})

describe('share links', () => {
  test('round trip, unicode and a 10 KB source', async () => {
    for (const source of ['<p>héllo ✓ 你好</p>', '<p>x</p>\n'.repeat(1000)]) {
      const hash = await encode(source)
      expect(hash).toMatch(/^[A-Za-z0-9_-]+$/)
      expect(await decode(hash)).toBe(source)
    }
  })

  test('a source that compresses past 32 KB still round-trips', async () => {
    let n = 1
    const random = Array.from({ length: 60_000 }, () => String.fromCharCode(33 + ((n = (n * 48271) % 2147483647) % 90))).join('')
    expect(await decode(await encode(random))).toBe(random)
  })

  test('a hash that inflates past 256 KB, or is very long, decodes to undefined (no memory blow-up)', async () => {
    expect(await decode(await encode('x'.repeat(300_000)))).toBeUndefined()
    expect(await decode('A'.repeat(200_001))).toBeUndefined()
    expect(await decode(await encode('x'.repeat(200_000)))).toHaveLength(200_000)
  })

  test('anything unreadable decodes to undefined', async () => {
    expect(await decode('')).toBeUndefined()
    expect(await decode('garbage!!')).toBeUndefined()
    expect(await decode('AAAA')).toBeUndefined()
  })
})

describe('frameDoc', () => {
  test('a whole document, the runtime as one module script from a data: URL', async () => {
    const { frameDoc } = await import('../src/repl/frame.ts')
    const doc = frameDoc('const s = "</script><p>x</p>"; console.log(s)')
    expect(doc.startsWith('<!doctype html>')).toBe(true)
    expect(doc).toContain('<meta charset="utf-8">')
    expect(doc).toContain('<div id="out"></div>')
    // The runtime isn't inlined (no HTML parsing of it at all): it's the module script's data: URL.
    expect(doc).not.toContain('</script><p>x</p>')
    const src = /<script type="module" src="data:text\/javascript;base64,([^"]+)"><\/script>/.exec(doc)![1]!
    expect(new TextDecoder().decode(Uint8Array.from(atob(src), (c) => c.charCodeAt(0)))).toBe('const s = "</script><p>x</p>"; console.log(s)')
  })
})

describe('starters', () => {
  test('counter, todo, form, checkout, combobox, attributes and conditional; each compiles for server and client without warnings, and passes lint', async () => {
    const { starters } = await import('../src/repl/starters.ts')
    const { compile, lint } = await import('clarusjs/compiler')
    expect(starters.map((s) => s.name)).toEqual(['Counter', 'Todo list', 'Form', 'Checkout', 'Combobox', 'Attributes', 'Conditional'])
    for (const s of starters) {
      const server = compile(s.source, { file: 'src/pages/App.tscl', target: 'server', clientUrl: '/app.js' })
      const client = compile(s.source, { file: 'src/pages/App.tscl', target: 'client' })
      expect(server.warnings, s.name).toEqual([])
      expect(client.stateful, s.name).toBe(true)
      expect(lint(s.source, 'src/pages/App.tscl'), s.name).toEqual([]) // the playground's App is the page
    }
  })

  // As a component would be: one root element (#810). The playground compiles them as a page, where the rule is
  // waived, so nothing else would say.
  test('each has one root element, as a component must', async () => {
    const { starters } = await import('../src/repl/starters.ts')
    const { compile } = await import('clarusjs/compiler')
    const several = starters.filter((s) =>
      compile(s.source, { file: 'src/components/Example.tscl', target: 'server', clientUrl: '/x.js' }).warnings.some((w) => w.message.includes('one root element')),
    )
    expect(several.map((s) => s.name)).toEqual([])
  })
})
