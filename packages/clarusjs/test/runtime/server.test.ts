import { afterEach, describe, expect, test, vi } from 'vitest'
import { resolve } from 'node:path'
import { build } from 'vite'
import { escape, island, toBrowser } from '../../src/runtime/server.ts'
import { importCode } from '../helpers.ts'

describe('escape', () => {
  test('escapes HTML-significant characters', () => {
    expect(escape('<script>"x" & \'y\'</script>')).toBe('&lt;script&gt;&quot;x&quot; &amp; &#39;y&#39;&lt;/script&gt;')
  })
  test('renders null/undefined as empty and numbers as text', () => {
    expect(escape(null)).toBe('')
    expect(escape(undefined)).toBe('')
    expect(escape(0)).toBe('0')
  })
})

describe('island', () => {
  test('wraps html in a self-describing cl-island element', () => {
    expect(island('counter', '/c.tscl?import', { start: 3 }, '<b>x</b>')).toBe(
      '<cl-island c="counter" src="/c.tscl?import" p="{&quot;start&quot;:3}"><b>x</b></cl-island>',
    )
  })
  test('cannot break out of the props attribute', () => {
    const out = island('c', '/c', { label: '</cl-island><script>' }, '')
    expect(out).toContain('&lt;/cl-island&gt;&lt;script&gt;')
    expect(out.split('<cl-island').length - 1).toBe(1)
    expect(out.split('</cl-island>').length - 1).toBe(1)
  })
  test('rejects props that cannot be serialized, naming the path', () => {
    expect(() => island('c', '/c', { cb: () => 1 }, '')).toThrow(TypeError)
    expect(() => island('c', '/c', { cb: () => 1 }, '')).toThrow(/cb/)
    expect(() => island('c', '/c', { a: { b: Symbol('x') } }, '')).toThrow(/a\.b/)
  })
})

test('#14: island state goes in an s attribute, escaped; no state, no attribute', () => {
  const out = island('c', '/c', {}, '', { label: '"><script>', when: new Date(0) })
  expect(out).toContain(' s="{&quot;label&quot;:&quot;\\&quot;&gt;&lt;script&gt;&quot;,&quot;when&quot;:{&quot;$cl&quot;:&quot;d&quot;,&quot;v&quot;:&quot;1970-01-01T00:00:00.000Z&quot;}}"')
  expect(island('c', '/c', {}, '')).not.toContain(' s=')
})

// #837·2: the server encodes island data in one walk, refusing h() output on the way, and says where data nests too deep.
describe('#837·2 toBrowser', () => {
  const htmlOut = { [Symbol.for('clarusjs.html')]: true, html: '<b>x</b>', toString: () => '<b>x</b>' }
  test('reads each value once', () => {
    let reads = 0
    const props = { get rows() { reads++; return [1, 2] } }
    island('c', '/c', props, '')
    expect(reads).toBe(1)
  })
  test('refuses h() output by its path, in a Map too', () => {
    expect(() => toBrowser({ a: { b: htmlOut } })).toThrow(/cannot send a\.b to the browser: it is h\(\) output/)
    expect(() => toBrowser({ m: new Map([['k', htmlOut]]) })).toThrow(/cannot send m\.0 to the browser: it is h\(\) output/)
  })
  test('data nested too deep is a RangeError naming its path', () => {
    let deep: Record<string, unknown> = {}
    const top = deep
    for (let i = 0; i < 100_000; i++) deep = (deep.a = {}) as Record<string, unknown>
    expect(() => toBrowser({ tree: top })).toThrow(RangeError)
    expect(() => toBrowser({ tree: top })).toThrow(/\[clarusjs\] cannot send tree\.a\.a\.a[a.]*\.\.\. to the browser: it is nested too deep/)
  })
})

describe('#837·2 big island data', () => {
  afterEach(() => { vi.restoreAllMocks(); vi.unstubAllEnvs() })
  const big = { rows: Array.from({ length: 2000 }, (_, i) => ({ id: i, name: `row ${i}` })) }
  test('warns once per component in development when p and s pass 32 KB, naming it and the size', () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {})
    island('big-table', '/t', big, '')
    island('big-table', '/t', big, '')
    island('small', '/s', { n: 1 }, '', { m: 2 })
    expect(warn).toHaveBeenCalledTimes(1)
    expect(warn.mock.calls[0]![0]).toMatch(/<big-table>.* \d+ KB/)
  })
  test('counts state too', () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {})
    island('big-state', '/t', {}, '', big)
    expect(warn).toHaveBeenCalledTimes(1)
  })
  test('says nothing in production', async () => {
    // As a production server build has it: import.meta.env.DEV replaced with false.
    const env = process.env.NODE_ENV
    process.env.NODE_ENV = 'production' // vitest sets NODE_ENV=test, which Vite would treat as development
    let out
    try {
      out = await build({ configFile: false, logLevel: 'silent', mode: 'production', build: { write: false, ssr: true, minify: false, lib: { entry: resolve(import.meta.dirname, '../../src/runtime/server.ts'), formats: ['es'] } } })
    } finally {
      process.env.NODE_ENV = env
    }
    const code = (out as { output: { type: string; code?: string }[] }[])[0]!.output.find((o) => o.type === 'chunk')!.code!
    expect(code).not.toContain('import.meta.env')
    expect(code).not.toContain('parsed before it attaches')
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {})
    ;(await importCode(code, 'server-prod')).island('big-prod', '/t', big, '')
    expect(warn).not.toHaveBeenCalled()
  }, 30_000)
})
