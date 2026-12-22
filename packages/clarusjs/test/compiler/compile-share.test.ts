// #887 P3: a file's server and client compiles (Vite's two environments, one process) share one parse and lower: the
// second target only emits. Outputs stay as each would be alone (the fixtures pin them).
import { expect, test } from 'vitest'
import { ClarusError, compile, type CompileOptions } from '../../src/compiler/index.ts'

const SOURCE = '<script>\n  let n = state(0)\n</script>\n<div><button type="button" (click)="n++">{{ n }}</button><p><icon name="t:a" /></p></div>\n<div>two roots</div>\n'
const icons = (body: string): CompileOptions['icon'] => () => ({ data: { body, width: 24, height: 24, left: 0, top: 0 } })

test('#887 P3: the client compile after the server one reuses its lowering (the same warnings), the outputs unchanged', () => {
  const icon = icons('<path/>')
  const o = { file: 'src/components/share-a.tscl', scope: 's', icon }
  const server = compile(SOURCE, { ...o, target: 'server', clientUrl: '/a.js' })
  const client = compile(SOURCE, { ...o, target: 'client' })
  expect(server.warnings.length).toBeGreaterThan(0)
  expect(client.warnings[0]).toBe(server.warnings[0]) // one lowering
  expect(client.warnings).not.toBe(server.warnings) // each its own list
  // As a fresh compile of each gives (another file name: no reuse).
  const alone = (target: 'server' | 'client') => compile(SOURCE, { ...o, file: `src/${target}/share-a.tscl`, scope: 's', target, ...(target === 'server' ? { clientUrl: '/a.js' } : {}), icon: icons('<path/>') }).code
  expect([server.code, client.code]).toEqual([alone('server'), alone('client')])
})

test('#887 P3: a change in the source, an option or what an icon resolves to lowers again', () => {
  const o = { file: 'src/components/share-b.tscl', scope: 's', target: 'client' as const }
  compile(SOURCE, { ...o, icon: icons('<path/>') })
  expect(compile(SOURCE, { ...o, target: 'server', clientUrl: '/b.js', icon: icons('<circle/>') }).code).toContain('<circle/>')
  const other = compile(SOURCE, { ...o, scope: 'z', icon: icons('<circle/>') })
  expect(compile(SOURCE, { ...o, target: 'server', clientUrl: '/b.js', scope: 'z', icon: icons('<circle/>') }).code).toContain('cl-c-z')
  expect(other.warnings).toHaveLength(1)
  expect(compile(SOURCE.replace('two roots', 'three'), { ...o, target: 'server', clientUrl: '/b.js', icon: icons('<path/>') }).code).toContain('three')
})

test('#887 P3: an error is thrown for each target, never cached as a result', () => {
  const o = { file: 'src/components/share-c.tscl', scope: 's' }
  expect(() => compile('<p>{{ </p>\n', { ...o, target: 'server' })).toThrow(ClarusError)
  expect(() => compile('<p>{{ </p>\n', { ...o, target: 'client' })).toThrow(ClarusError)
})

test('#887 P3: a Windows path given with backslashes in one environment and slashes in the other shares one lowering', () => {
  const o = { scope: 's', icon: icons('<path/>') }
  const server = compile(SOURCE, { ...o, file: 'C:\\site\\src\\components\\share-d.tscl', target: 'server', clientUrl: '/d.js' })
  const client = compile(SOURCE, { ...o, file: 'c:/site/src/components/share-d.tscl', target: 'client' })
  expect(client.warnings[0]).toBe(server.warnings[0])
})

test('#887 P3: a components record changed between compiles lowers again (it is compared by content, not identity)', () => {
  const components: Record<string, string> = { 'site-menu': '/src/a.tscl' }
  const o = { file: 'src/components/share-e.tscl', scope: 's', target: 'server' as const, components }
  expect(compile('<div><site-menu /></div>\n', o).code).toContain('/src/a.tscl')
  components['site-menu'] = '/src/b.tscl'
  expect(compile('<div><site-menu /></div>\n', o).code).toContain('/src/b.tscl')
})
