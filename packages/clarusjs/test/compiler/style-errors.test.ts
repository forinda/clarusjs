// #826, #824, #827: a component <style> block's attributes and CSS are checked, not silently misread. A preprocessor
// language is a located error; unknown attributes and
// valued scoped/global are warnings (they compiled before).
import { expect, test } from 'vitest'
import { compile } from '../../src/compiler/index.ts'
import { ClarusError } from '../../src/compiler/errors.ts'

const file = 'src/components/card.tscl'
const server = (source: string) => compile(source, { file, target: 'server', scope: 'card-1' })
const thrown = (source: string) => {
  try { server(source) } catch (err) { return err as ClarusError }
  throw new Error('compiled without an error')
}
const at = (err: ClarusError) => `${err.line}:${err.column}`
const warned = (source: string) => server(source).warnings.map((w) => `${w.line}:${w.column} ${w.message.slice(`${w.file}:${w.line}:${w.column} `.length)}`)

test('<style lang="scss"> (any lang but css/postcss) is a located error: clarusjs compiles plain CSS', () => {
  for (const lang of ['scss', 'sass', 'less', 'stylus']) {
    const err = thrown(`<p>Hi</p>\n<style scoped lang="${lang}">\np { a { color: red } }\n</style>\n`)
    expect(err).toBeInstanceOf(ClarusError)
    expect(at(err)).toBe('2:15')
    expect(err.message).toContain(`lang="${lang}"`)
    expect(err.message).toContain('plain CSS')
    expect(err.message).toContain('nesting')
    expect(err.message).toContain('@import')
  }
  for (const lang of ['css', 'postcss', 'CSS']) expect(server(`<p>Hi</p>\n<style scoped lang="${lang}">p{}</style>\n`).warnings).toEqual([])
})

test('an unknown <style> attribute is a warning at the attribute, with a "did you mean" where one is close', () => {
  expect(warned('<p>Hi</p>\n<style scope>\np{}\n</style>\n')).toEqual([
    expect.stringMatching(/^2:8 .*scope.*did you mean scoped/),
  ])
  expect(warned('<p>Hi</p>\n<style globl>p{}</style>\n')).toEqual([expect.stringMatching(/^2:8 .*did you mean global/)])
  const [module] = warned('<p>Hi</p>\n<style module>p{}</style>\n')
  expect(module).toMatch(/^2:8 /)
  expect(module).toContain('CSS modules')
  expect(module).toContain('<style scoped>')
  // still compiled as before: a plain, global stylesheet
  expect(server('<p>Hi</p>\n<style module>p{}</style>\n').css).toBe('p{}')
})

test('scoped or global with a value is a warning: <style scoped="false"> is still scoped', () => {
  const out = server('<p>Hi</p>\n<style scoped="false">p{}</style>\n')
  expect(out.css).toContain('@scope')
  expect(warned('<p>Hi</p>\n<style scoped="false">p{}</style>\n')).toEqual([expect.stringMatching(/^2:8 scoped takes no value.*still scoped/)])
  expect(warned('<p>Hi</p>\n<style global="yes">p{}</style>\n')).toEqual([expect.stringMatching(/^2:8 global takes no value/)])
  expect(warned('<p>Hi</p>\n<style scoped global>p{}</style>\n')).toEqual([expect.stringMatching(/^2:15 .*scoped or global, not both/)])
})

test('<style type="text/css"> and the plain forms compile without a warning', () => {
  for (const tag of ['<style>', '<style scoped>', '<style global>', '<style type="text/css">', '<style scoped lang="css">']) {
    expect(server(`<p>Hi</p>\n${tag}p{}</style>\n`).warnings).toEqual([])
  }
})

