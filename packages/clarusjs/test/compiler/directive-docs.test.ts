// A /** … */ right before a directive (@input, @model, @context, @type, @interface, @import) documents it: the parser
// keeps it on the declaration (for editors: hovers, completion) and it's not page text. Anywhere else it's text, as before.
import { expect, test } from 'vitest'
import { compile, parse } from '../../src/compiler/index.ts'

const src = `/** The people to list. */
@input people: string[]
/**
 * Whether it's open.
 * @default false
 */
@model open: boolean = false
/** A row. */
@type Row = { id: number }
<div>
<p>{{ people.length }}</p>
/** not a doc: markup follows */
<i>x</i>
</div>
`

test("a doc comment before a directive is that declaration's doc", () => {
  const parsed = parse(src, 'x.tscl')
  expect(parsed.inputs.map((i) => [i.name, i.doc])).toEqual([
    ['people', '/** The people to list. */'],
    ['open', "/**\n * Whether it's open.\n * @default false\n */"],
  ])
  expect(parsed.types[0]!.doc).toBe('/** A row. */')
})

test('it never reaches the page; a doc comment before markup is still text', async () => {
  const code = compile(src, { file: 'x.tscl', target: 'server', clientUrl: '/x.js' }).code
  expect(code).not.toContain('The people to list')
  expect(code).not.toContain('Whether it')
  expect(code).not.toContain('A row.')
  expect(code).toContain('/** not a doc: markup follows */')
})
