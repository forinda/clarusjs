// #734: props()/model()/events() in a plain <script> (JavaScript), typed with JSDoc: the declarations they make are the
// ones <script lang="ts"> makes, so they render, attach and type-check the same way.
import { expect, test } from 'vitest'
import { compile, parse } from '../../src/compiler/index.ts'
import { importCode } from '../helpers.ts'

const card = `<script>
  /**
   * @typedef {object} Props
   * @property {string} name - The person's name.
   * @property {number} [age] - Age in years.
   * @property {string[]} [tags]
   */
  /** @type {Props} */
  const props = defProps(() => ({ age: 0, tags: [] }))
  /**
   * Whether the details show.
   * @type {boolean}
   */
  let open = defModel(() => false)
  /** @type {{ pick: string, close: void }} */
  const emit = defEvents()
  const label = () => props.name + ' (' + props.age + ')'
</script>
<button (click)="open = !open; emit('pick', props.name)">{{ label() }} {{ props.tags.length }}</button>
`

test('JSDoc types them: @typedef {object} with @property lines (each one\'s description its doc), and @type', () => {
  const p = parse(card, 'card.tscl')
  expect(p.inputs.map((i) => [i.name, i.type, i.default, i.model ?? false, i.doc])).toEqual([
    ['name', 'string', undefined, false, "/** The person's name. */"],
    ['age', 'number', '0', false, '/** Age in years. */'],
    ['tags', 'string[]', '[]', false, undefined],
    ['open', 'boolean', 'false', true, '/** Whether the details show. */'],
  ])
  expect(p.events.map((e) => [e.name, e.type])).toEqual([['pick', 'string'], ['close', 'void']])
  expect(p.props).toEqual({ name: 'props', keys: ['name', 'age', 'tags'], nameStart: card.indexOf('props = defProps') }) // where it's declared, for hovers
  expect(p.script!.code).not.toMatch(/= (props|model|events)\(/) // the statements are spaces
})

test('it renders and attaches as the TypeScript form does', async () => {
  const server = compile(card, { file: 'card.tscl', target: 'server', clientUrl: '/card.js' }).code
  const html = await (await importCode(server, 'factories-js-card')).render({ name: 'Ada' })
  expect(html).toContain('Ada (0)')
  const client = compile(card, { file: 'card.tscl', target: 'client' }).code
  expect(client).not.toMatch(/\bprops\(|\bmodel\(|\bevents\(/) // no call to a factory that doesn't exist at runtime
})

test('an inline @typedef {{ … }}, an inline @type {{ … }}, and a destructured props() with no type at all', () => {
  const inline = parse(`<script>
  /** @typedef {{ name: string, size?: 'sm' | 'lg' }} Props */
  /** @type {Props} */
  const { name, size = 'sm' } = defProps()
</script>
<p class="{{ size }}">{{ name }}</p>`, 'a.tscl')
  expect(inline.inputs.map((i) => [i.name, i.type, i.default ?? null])).toEqual([['name', 'string', null], ['size', "'sm' | 'lg'", "'sm'"]])
  const direct = parse(`<script>
  /** @type {{ count: number }} */
  const props = defProps()
</script>
<p>{{ props.count }}</p>`, 'b.tscl')
  expect(direct.inputs.map((i) => [i.name, i.type])).toEqual([['count', 'number']])
  // The pattern names the props: without a type they're any, and optional with a default
  const untyped = parse(`<script>
  const { title, level = 2 } = defProps()
</script>
<h2>{{ title }} {{ level }}</h2>`, 'c.tscl')
  expect(untyped.inputs.map((i) => [i.name, i.type, i.default ?? null])).toEqual([['title', 'any', null], ['level', 'any', '2']])
})

test('errors are located and say what to write in JavaScript', () => {
  const at = (src: string) => { try { parse(src, 'x.tscl'); return '' } catch (e) { return (e as Error).message } }
  expect(at('<script>\n  const emit = defEvents()\n</script>\n<p></p>')).toMatch(/^x\.tscl:2:\d+ defEvents\(\): .*\/\*\* @type \{\{ name: Type \}\} \*\//)
  expect(at('<script>\n  const props = defProps()\n</script>\n<p></p>')).toMatch(/^x\.tscl:2:\d+ defProps\(\): .*@type/)
  expect(at('<script>\n  /** @type {Missing} */\n  const props = defProps()\n</script>\n<p></p>')).toMatch(/^x\.tscl:2:\d+ defProps\(\): .*@typedef/)
  // A plain script without factories is untouched
  expect(parse('<script>\n  let n = state(0)\n</script>\n<p>{{ n }}</p>', 'y.tscl').inputs).toEqual([])
})

test('a JavaScript component that only declares its props ships nothing, as with lang="ts"', () => {
  const src = `<script>
  /** @type {{ title: string }} */
  const { title } = defProps()
</script>
<h2>{{ title }}</h2>`
  expect(compile(src, { file: 'h.tscl', target: 'client' }).code.trim()).toBe('export {}')
})

test('a factory\'s JSDoc goes with its statement: it doesn\'t type the next one (in check) or ship (in the client)', () => {
  const src = `<script>
  /** @type {{ rate: number }} */
  const emit = defEvents()
  let stars = state(0)
</script>
<button (click)="stars = 1; emit('rate', stars)">{{ stars }}</button>`
  const p = parse(src, 'r.tscl')
  expect(p.script!.code).not.toContain('@type')
  expect(p.script!.code).toContain('let stars = state(0)')
  expect(compile(src, { file: 'r.tscl', target: 'client' }).code).not.toContain('@type')
})

test('review (#749): a type over several lines, a quote with a brace, a callback default, and a comment before (', () => {
  const multi = parse(`<script>
  /** @type {{ user: {
   *   name: string
   * } }} */
  const { user } = defProps()
</script>
<p>{{ user.name }}</p>`, 'm.tscl')
  expect(multi.inputs[0]!.type).not.toContain('*')
  expect(multi.inputs[0]!.type.replace(/\s+/g, ' ')).toBe('{ name: string }')
  const quoted = parse(`<script>
  /** @type {{ mark: '{' | '}' }} */
  const { mark } = defProps()
</script>
<p>{{ mark }}</p>`, 'q.tscl')
  expect(quoted.inputs.map((i) => i.type)).toEqual(["'{' | '}'"])
  const cb = parse(`<script>
  const { title } = defProps(() => ({ title: 'Hello' }))
</script>
<h1>{{ title }}</h1>`, 'cb.tscl')
  expect(cb.inputs.map((i) => [i.name, i.default])).toEqual([['title', "'Hello'"]])
  const commented = parse(`<script>
  const { title } = props /* the card's */ ()
</script>
<h1>{{ title }}</h1>`, 'cm.tscl')
  expect(commented.inputs.map((i) => i.name)).toEqual(['title'])
})

test('review (#749): an invalid JSDoc type, and a @typedef named twice, are located errors', () => {
  const at = (src: string) => { try { parse(src, 'x.tscl'); return '' } catch (e) { return (e as Error).message } }
  expect(at('<script>\n  /** @type {{ title: }} */\n  const props = defProps()\n</script>\n<p></p>')).toMatch(/^x\.tscl:2:\d+ /)
  expect(at('<script>\n  /** @typedef {{ a: string }} Props */\n  /** @typedef {{ b: string }} Props */\n  /** @type {Props} */\n  const props = defProps()\n</script>\n<p></p>')).toMatch(/^x\.tscl:3:\d+ .*Props.*twice/)
})
