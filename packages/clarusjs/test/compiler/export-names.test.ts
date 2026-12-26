// #1861: a component's script may import anything called render, fills, attach or ready: the module's own exports are
// declared under internal names (__cl_render…) and exported as those names, so an author's import never clashes.
import { parse } from 'acorn'
import { expect, test } from 'vitest'
import { compile } from '../../src/compiler/index.ts'

const parsed = (code: string) => parse(code, { ecmaVersion: 'latest', sourceType: 'module' })

test('#1861: a script importing render, fills, attach or ready compiles to modules that parse, exporting render and attach', () => {
  const source = "<script lang=\"ts\">\n  import { render, fills, attach, ready } from '../draw.ts'\n  let n = state(0)\n</script>\n\n<p>{{ render('hi') }} {{ fills }} {{ attach }} {{ ready }}</p>\n<button (click)=\"n++\">{{ n }}</button>\n"
  const server = compile(source, { file: 'src/pages/index.tscl', target: 'server', clientUrl: '/x.js' }).code
  const client = compile(source, { file: 'src/pages/index.tscl', target: 'client' }).code
  expect(() => parsed(server)).not.toThrow()
  expect(() => parsed(client)).not.toThrow()
  expect(server).toContain('export { __cl_render as render }')
  expect(client).toContain('export { __cl_attach as attach }')
})

test('#1861: a stateless page importing render compiles to a module that parses', () => {
  const source = "<script lang=\"ts\">\n  import { render } from '../draw.ts'\n</script>\n\n<p>{{ render('hi') }}</p>\n"
  expect(() => parsed(compile(source, { file: 'src/pages/index.tscl', target: 'server', clientUrl: '/x.js' }).code)).not.toThrow()
})
