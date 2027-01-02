// #2217: img-alt lets an <img> in a <figure> with a <figcaption> go without alt (WHATWG §4.8.4.4.12: the caption
// describes it), and reports an <area href> without alt (§4.8.14). An <input type="image"> without alt is
// accessible-name's (one report for it, not two).
import { expect, test } from 'vitest'
import { lint } from '../../src/compiler/index.ts'

const rules = (source: string) => lint(source, 'x.tscl').filter((m) => ['img-alt', 'accessible-name'].includes(m.rule)).map((m) => `${m.rule}: ${m.message}`)

test('figure with a caption', () => {
  expect(rules('<figure><img src="/a.png" /><figcaption>Cap</figcaption></figure>\n')).toEqual([])
  expect(rules('<figure><img src="/a.png" /></figure>\n')).toEqual(['img-alt: <img> without alt: describe the image, or use alt="" when it is decoration'])
})

test('area with href', () => {
  expect(rules('<map name="m"><area href="/a" shape="rect" coords="0,0,1,1" /><area shape="default" /></map>\n')).toEqual(['img-alt: <area href> without alt: say where the link goes'])
})

test('input type=image: one report', () => {
  expect(rules('<div><input type="image" src="/go.png" /></div>\n')).toEqual(['accessible-name: <input type="image"> has no accessible name: give it an alt, aria-label or title'])
})
