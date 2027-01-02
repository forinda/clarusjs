// #2215: HTML attribute names are ASCII case-insensitive (WHATWG §13.1.2.3): img-alt, label-field and accessible-name
// find ALT, FOR, ARIA-LABEL and HREF as they find alt, for, aria-label and href.
import { expect, test } from 'vitest'
import { lint } from '../../src/compiler/index.ts'

const rules = (source: string) => lint(source, 'x.tscl').filter((m) => ['img-alt', 'label-field', 'accessible-name'].includes(m.rule)).map((m) => m.rule)

test('upper-case names count', () => {
  expect(rules('<div><img ALT="" src="/a.png" /><label FOR="x">X</label><input id="x" /><button ARIA-LABEL="Close"></button><a HREF="/" Title="Home"></a></div>\n')).toEqual([])
})

test('an a with HREF is a link, so it needs a name', () => {
  expect(rules('<div><a HREF="/"></a></div>\n')).toEqual(['accessible-name'])
})
