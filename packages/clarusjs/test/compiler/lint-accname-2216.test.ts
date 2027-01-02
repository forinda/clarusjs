// #2216: accessible-name follows accname 1.2 more closely: an empty aria-label or title names nothing, nor does
// content that's hidden (aria-hidden, hidden) or only spaces (&nbsp;); an input button needs a value (an image one an
// alt); a custom element inside (an icon component from a library) gets the benefit of the doubt, as a component does.
import { expect, test } from 'vitest'
import { lint } from '../../src/compiler/index.ts'

const unnamed = (source: string) => lint(source, 'x.tscl').filter((m) => m.rule === 'accessible-name').map((m) => m.message)

test('these give no name, so each is reported', () => {
  expect(unnamed('<div><button aria-label=""></button></div>\n')).toHaveLength(1)
  expect(unnamed('<div><button title=" "></button></div>\n')).toHaveLength(1)
  expect(unnamed('<div><button><span aria-hidden="true">X</span></button></div>\n')).toHaveLength(1)
  expect(unnamed('<div><button><svg aria-hidden="true"><title>X</title></svg></button></div>\n')).toHaveLength(1)
  expect(unnamed('<div><button><span hidden>X</span></button></div>\n')).toHaveLength(1)
  expect(unnamed('<div><a href="/">&nbsp;</a></div>\n')).toHaveLength(1)
  expect(unnamed('<div><a href="/">&#160; </a></div>\n')).toHaveLength(1)
})

test('input buttons: type=button needs a value, type=image an alt; submit and reset have their own', () => {
  expect(unnamed('<div><input type="button" /></div>\n')).toEqual(['<input type="button"> has no accessible name: give it a value, aria-label or title'])
  expect(unnamed('<div><input type="image" src="/go.png" /></div>\n')).toEqual(['<input type="image"> has no accessible name: give it an alt, aria-label or title'])
  expect(unnamed('<div><input type="button" value="Go" /><input type="image" src="/go.png" alt="Go" /><input type="submit" /><input type="reset" /><input type="button" [value]="label" /></div>\n')).toEqual([])
})

test('still named: text, a visible part, a custom element inside', () => {
  expect(unnamed('<div><button><span aria-hidden="true">X</span> Close</button><button><my-icon name="x"></my-icon></button><button aria-label="Close"></button></div>\n')).toEqual([])
})
