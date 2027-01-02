// #2213: a component whose root is an SVG or MathML part (used inside its parent's <svg> or <math>) has no wrapper
// here, so attribute-name knows those elements by name: SVG's switch, view, discard and mpath, and MathML Core's.
import { expect, test } from 'vitest'
import { lint } from '../../src/compiler/index.ts'

const names = (source: string) => lint(source, 'x.tscl').filter((m) => m.rule === 'attribute-name').map((m) => m.message)

test('SVG parts without their svg', () => {
  expect(names('<switch systemLanguage="en"><view viewBox="0 0 1 1" zoomAndPan="magnify" /><discard begin="1s" /></switch>\n')).toEqual([])
  expect(names('<g><animateMotion dur="1s"><mpath href="#p" /></animateMotion></g>\n')).toEqual([])
})

test('MathML parts without their math', () => {
  expect(names('<mrow><mi mathvariant="normal">x</mi><mo stretchy="false" fence="true">(</mo><mfrac linethickness="0"><mn>1</mn><mn>2</mn></mfrac></mrow>\n')).toEqual([])
  expect(names('<mtable columnalign="left"><mtr><mtd><mpadded lspace="1em" voffset="1em"><mspace width="1em" /></mpadded></mtd></mtr></mtable>\n')).toEqual([])
  expect(names('<semantics><msqrt><mroot><msub><msup><munderover><mtext>t</mtext></munderover></msup></msub></mroot></msqrt><annotation encoding="TeX">x</annotation></semantics>\n')).toEqual([])
})
