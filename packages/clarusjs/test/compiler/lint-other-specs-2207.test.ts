// #2207: attribute-name knows attributes other specs add to HTML elements: RDFa 1.1 (prefix, vocab, typeof, resource,
// about, datatype, inlist), Picture-in-Picture and Remote Playback (video), File and Directory Entries
// (webkitdirectory), the switch checkbox, iframe credentialless and csp, Element Timing, Attribution Reporting,
// VirtualKeyboard, headingoffset and scoped custom element registries.
import { expect, test } from 'vitest'
import { lint } from '../../src/compiler/index.ts'

const names = (source: string) => lint(source, 'x.tscl').filter((m) => m.rule === 'attribute-name').map((m) => m.message)

test('these names pass, static and bound', () => {
  expect(names(`<html prefix="og: https://ogp.me/ns#"><body>
<div vocab="https://schema.org/" typeof="Person" resource="#me" about="#me" datatype="xsd:string" inlist>x</div>
<video controlslist="nodownload" disablepictureinpicture disableremoteplayback [disablepictureinpicture]="true" src="/v.mp4"></video>
<input type="file" webkitdirectory /><input type="checkbox" switch />
<iframe credentialless csp="script-src 'none'" src="/e"></iframe>
<img elementtiming="hero" attributionsrc src="/i.png" alt="" />
<div contenteditable virtualkeyboardpolicy="manual" headingoffset="1">x</div>
<template shadowrootmode="open" shadowrootcustomelementregistry><p>x</p></template>
</body></html>
`)).toEqual([])
})

test('typeof gets no "did you mean type?"', () => {
  expect(names('<div><span typeofx="a">x</span></div>\n')).toEqual(['<span> has no attribute "typeofx": did you mean typeof? for your own data, use data-typeofx'])
})
