// A component's script runs once per use of the component (inside render() and attach()), so it has no module of its
// own to export a value from. Types can be exported; a value gets an error that says where it goes instead.
import { expect, test } from 'vitest'
import { compile } from '../../src/compiler/index.ts'

const error = (src: string) => { try { compile(src, { file: 'c.tscl', target: 'client' }); return '' } catch (e) { return (e as Error).message } }

test('exporting a value is an error at the export, saying to put it in a .ts module and that types can be exported', () => {
  for (const [script, at] of [
    ['<script lang="ts">\n  export const sizes = [\'sm\', \'lg\']\n</script>', '2:3'],
    ['<script>\n  export function format(n) { return n }\n</script>', '2:3'],
    ['<script lang="ts">\n  export default {}\n</script>', '2:3'],
  ] as const) {
    const message = error(`${script}\n<p></p>`)
    expect(message).toMatch(new RegExp(`^c\\.tscl:${at} a <script> can't export a value`))
    expect(message).toContain('.ts module')
    expect(message).toContain('export interface')
  }
  expect(error('<script server>\n  export const x = 1\n</script>\n<p></p>')).toMatch(/^c\.tscl:2:3 a <script server> can't export a value.*\.ts module/)
})

test('exporting a type is fine, in TypeScript; in JavaScript a JSDoc @typedef is the type', () => {
  expect(error('<script lang="ts">\n  export interface Props { name: string }\n  export type Size = \'sm\' | \'lg\'\n  const { name } = defProps<Props>()\n</script>\n<p>{{ name }}</p>')).toBe('')
})
