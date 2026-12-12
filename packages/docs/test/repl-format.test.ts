// #1386: Format tidies a component the way `prettier --plugin @clarusjs/prettier-plugin` does, examples included.
import { expect, test } from 'vitest'
import { format } from '../src/repl/format.ts'
import { starters } from '../src/repl/starters.ts'

test('formats messy markup and script, and formatting again changes nothing', async () => {
  const messy = `<script>\nlet count=state(0)\n</script>\n<div class="c"><button type="button" (click)="count++">{{count}}</button>\n<p>x</p></div>\n`
  const once = await format(messy)
  expect(once).toContain('let count = state(0)')
  expect(once).toContain('<button type="button" (click)="count++">{{ count }}</button>')
  expect(await format(once)).toBe(once)
})

test.each(starters.map((s) => [s.name, s.source]))('the %s example formats without error', async (_, source) => {
  expect((await format(source)).length).toBeGreaterThan(0)
})

test('a file the compiler rejects is reported, not formatted', async () => {
  await expect(format('<div>{{ unclosed </div>')).rejects.toThrow()
})
