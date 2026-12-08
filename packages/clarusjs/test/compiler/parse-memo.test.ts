// #925: one compile used to parse the same script about 10 times and each template expression several times. A script
// or expression is now parsed once per compile (the AST is only read), so a second parse of the same text is a bug.
import { expect, test, vi } from 'vitest'

const calls = vi.hoisted(() => ({ parse: [] as string[], expr: [] as string[] }))
vi.mock('acorn', async (original) => {
  const acorn = await original<typeof import('acorn')>()
  return {
    ...acorn,
    parse: (code: string, opts: import('acorn').Options) => {
      if (!opts.onComment) calls.parse.push(code) // comment collection needs its own pass
      return acorn.parse(code, opts)
    },
    parseExpressionAt: (code: string, pos: number, opts: import('acorn').Options) => {
      calls.expr.push(code)
      return acorn.parseExpressionAt(code, pos, opts)
    },
  }
})

const { compile } = await import('../../src/compiler/index.ts')

const source = `@input start: number = 0

<script>
  let count = state(start)
  const double = derived(() => count * 2)
  let items = state([1, 2, 3])
  function add() { count++ }
</script>

<div>
  <button (click)="add()">Clicked {{ count }} times (double: {{ double }})</button>
  @if (count > 2) {
    <p>{{ count }} is many</p>
  }
  @for (item of items; track item) {
    <span>{{ item * count }}</span>
  }
</div>`

const repeats = (list: string[]) => [...new Set(list)].filter((s) => list.indexOf(s) !== list.lastIndexOf(s))

test.each(['server', 'client'] as const)('a %s compile parses each script and expression once', (target) => {
  calls.parse.length = 0
  calls.expr.length = 0
  compile(source, { file: `memo-${target}.tscl`, target, clientUrl: '/c.js' })
  expect(calls.parse.length).toBeGreaterThan(0)
  // An event handler is checked as statements (no type-argument pass) before it is rewritten: two parses, by design.
  expect(repeats(calls.parse).filter((s) => s !== 'add()')).toEqual([])
  expect(repeats(calls.expr)).toEqual([])
})
