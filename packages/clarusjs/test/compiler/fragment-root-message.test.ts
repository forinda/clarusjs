// #2099: a component whose root is a <fragment> (or a lone <slot />) has one wrapper already: the message says what's
// wrong with it, that it renders no element, rather than "wrap these in one". Compiler and lint rule alike; still CL0049.
import { expect, test } from 'vitest'
import { compile, ClarusError } from '../../src/compiler/index.ts'
import { lint } from '../../src/compiler/lint.ts'

const file = 'src/components/term-pair.tscl'
const fails = (source: string) => { try { compile(source, { file, target: 'server' }) } catch (e) { return e as ClarusError } throw new Error('compiled') }
const linted = (source: string) => lint(source, file).filter((m) => m.rule === 'one-root').map((m) => m.message)

test('a root <fragment>: it renders no element', () => {
  for (const source of ['<fragment><dt>Name</dt><dd>Ada</dd></fragment>\n', '<fragment><div>one</div></fragment>\n']) {
    const e = fails(source)
    expect(e.code).toBe('CL0049')
    expect(e.message).toMatch(/<fragment> renders no element/)
    expect(e.message).not.toMatch(/wrap these in one/)
    expect(linted(source)).toEqual([e.message.slice(`${file}:1:1 `.length)])
  }
})

test('a lone root <slot />: it renders no element of its own', () => {
  const e = fails('<slot />\n')
  expect(e.code).toBe('CL0049')
  expect(e.message).toMatch(/<slot \/> renders no element of its own/)
})

test('several roots keep their message', () => {
  const e = fails('<h2>Saved</h2>\n<p>Done.</p>\n')
  expect(e.message).toMatch(/a component has one root element: wrap these in one/)
})
