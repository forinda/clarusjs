// #2209: roots that only belong in a table, a list, a <select> or an SVG get no <div> fix (the browser drops or moves
// them there): the message names the wrapper that fits, and check --fix and migrate leave the file as it is.
import { expect, test } from 'vitest'
import { lint } from '../../src/compiler/index.ts'
import { migrate } from '../../src/cli/migrate.ts'

const file = 'src/components/table-rows.tscl'
const oneRoot = (source: string) => lint(source, file).filter((m) => m.rule === 'one-root')

test.each([
  ['<tr><td>a</td></tr>\n<tr><td>b</td></tr>\n', '<tbody>'],
  ['<td>a</td><td>b</td>\n', '<tr>'],
  ['<li>a</li><li>b</li>\n', '<ul> or <ol>'],
  ['<dt>a</dt><dd>b</dd>\n', '<dl>'],
  ['<option>a</option><option>b</option>\n', '<select> or <optgroup>'],
  ['<circle r="1" /><rect width="1" height="1" />\n', '<g>'],
  ['<fragment><tr><td>a</td></tr><tr><td>b</td></tr></fragment>\n', '<tbody>'],
])('%s: no fix, names %s', (source, wrapper) => {
  const [m] = oneRoot(source)
  expect(m?.fix).toBeUndefined()
  expect(m?.message).toContain(wrapper)
  expect(m?.message).not.toContain('migrate')
  expect(migrate(source, file).code).toBe(source)
})

test('other roots keep their <div> fix', () => {
  expect(oneRoot('<p>a</p><p>b</p>\n')[0]?.fix).toBeDefined()
})
