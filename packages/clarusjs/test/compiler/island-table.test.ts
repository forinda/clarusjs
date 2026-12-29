// #1963: an island whose top-level element is a table part breaks inside a table: <cl-island> is moved out by the parser.
import { expect, test } from 'vitest'
import { compile } from '../../src/compiler/index.ts'

const island = (template: string) => compile(`<script>\n  let n = state(0)\n</script>\n${template}\n`, { file: 'row.tscl', target: 'server', clientUrl: '/row.js' })

test('#1963: an island with a table part at its top is a located error', () => {
  for (const tag of ['tr', 'td', 'th', 'tbody', 'thead', 'tfoot', 'caption', 'colgroup']) {
    expect(() => island(`<${tag} (click)="n++">{{ n }}</${tag}>`), tag).toThrow(new RegExp(`row\\.tscl:4:1 .*top-level <${tag}>`))
  }
  expect(() => island('@if (n > 0) {\n<tr><td>{{ n }}</td></tr>\n}')).toThrow(/row\.tscl:5:1 /)
})

test('#1963: a table in the island, a cell\'s content, and a static row are fine', () => {
  expect(() => island('<table><tr><td (click)="n++">{{ n }}</td></tr></table>')).not.toThrow()
  expect(() => island('<button (click)="n++">{{ n }}</button>')).not.toThrow()
  expect(() => compile('<tr><td>static</td></tr>\n', { file: 'row.tscl', target: 'server' })).not.toThrow()
})
