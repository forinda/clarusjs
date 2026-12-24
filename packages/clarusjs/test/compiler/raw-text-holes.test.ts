// #778: reactive {{ }} in <title>, <textarea> or <style> inside an island: the error says what to do instead.
import { expect, test } from 'vitest'
import { compile } from '../../src/compiler/index.ts'
import { ClarusError } from '../../src/compiler/errors.ts'

function compileError(source: string): ClarusError {
  try { compile(source, { file: 'x.tscl', target: 'server', clientUrl: '/x' }) } catch (e) { return e as ClarusError }
  throw new Error('expected compile to throw')
}

test('#778: a title from state points to load() and to a component with neither a <script> nor an @model (#1138)', () => {
  const { message } = compileError('<script>let page = state("Home")</script>\n<cl-head><title>{{ page }} · Site</title></cl-head><button (click)="page = \'x\'">x</button>')
  expect(message).toMatch(/^x\.tscl:2:17 /)
  expect(message).toContain('<title>')
  expect(message).toContain('load()')
  expect(message).toContain('with neither a <script> nor an @model')
})

test('#1138: JSON-LD in an island points to a component with neither a <script> nor an @model', () => {
  const { message } = compileError('@model v: string = \'\'\n<div><script type="application/ld+json">{{ { name: v } }}</script></div>')
  expect(message).toMatch(/^x\.tscl:2:\d+ JSON-LD is rendered on the server: put it in a component with neither a <script> nor an @model/)
})

test('#778: a textarea from state points to [value]', () => {
  const { message } = compileError('<script>let text = state("a")</script>\n<div>\n<textarea>{{ text }}</textarea><button (click)="text = \'b\'">x</button>\n</div>')
  expect(message).toContain('[value]="text"')
})

