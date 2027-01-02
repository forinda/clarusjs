// #2206: attribute-name knows HTML's obsolete presentational attributes (WHATWG §16.2), which browsers still apply
// (§15, Rendering) and HTML email relies on: <table border>, cellpadding, bgcolor… pass, static, with {{ }} or bound.
// Hints are only one edit away, never for a known name, and the message's "for" isn't capitalised after a colon.
import { expect, test } from 'vitest'
import { lint } from '../../src/compiler/index.ts'

const file = 'x.tscl'
const names = (source: string) => lint(source, file).filter((m) => m.rule === 'attribute-name').map((m) => m.message)

test('obsolete presentational attributes pass on their elements', () => {
  const source = `<div>
<table border="1" cellpadding="4" cellspacing="0" bgcolor="#fff" align="center" frame="box" rules="all" summary="s" width="600">
  <colgroup align="left" valign="top" char="." charoff="2" width="10"><col align="left" valign="top" char="." charoff="2" width="10" /></colgroup>
  <caption align="top">c</caption>
  <thead align="left" valign="top" bgcolor="#eee"><tr align="left" valign="top" bgcolor="#eee" char="." charoff="1"><th nowrap axis="a" align="left" valign="top" bgcolor="#eee" background="b.png" width="1" height="2">h</th></tr></thead>
  <tbody valign="top"><tr><td nowrap="nowrap" axis="a" char="." charoff="1" align="right" valign="middle" bgcolor="#fff" background="b.png" width="50%" height="20" border="{{ 1 }}">d</td></tr></tbody>
  <tfoot align="left"><tr><td [bgcolor]="'#fff'">f</td></tr></tfoot>
</table>
<iframe frameborder="0" scrolling="no" marginheight="0" marginwidth="0" longdesc="d" allowtransparency="true" align="left" src="/e"></iframe>
<img border="0" hspace="2" vspace="2" align="left" longdesc="d" lowsrc="l.png" name="n" src="/i.png" alt="" />
<p align="center">p</p><h1 align="center">h</h1><h6 align="right">h</h6><legend align="left">l</legend>
<br clear="all" /><hr noshade size="1" width="50%" color="red" align="center" />
<ul compact type="disc"><li type="square">i</li></ul><ol compact><li>i</li></ol><dl compact><dt>a</dt><dd>b</dd></dl>
<font face="Arial" size="2" color="red">f</font>
<a rev="made" methods="get" urn="u" charset="utf-8" shape="rect" coords="0,0" name="top" href="/">a</a>
<object archive="a" classid="c" code="c" codebase="b" codetype="t" declare standby="s" border="0" hspace="1" vspace="1" align="left" data="/o"></object>
<embed hspace="1" vspace="1" align="left" name="e" src="/e" />
<marquee behavior="scroll" bgcolor="#fff" direction="left" height="10" hspace="1" loop="2" scrollamount="3" scrolldelay="4" truespeed vspace="1" width="10">m</marquee>
<map name="m"><area nohref alt="a" /></map>
<pre width="80">p</pre>
</div>
`
  expect(names(source)).toEqual([])
})

test('the page parts: body, html, head, meta, link', () => {
  expect(names('<html manifest="m" version="v"><head profile="p"><meta scheme="s" name="a" content="b" /><link rev="made" charset="utf-8" target="_top" methods="get" urn="u" href="/" /></head><body bgcolor="#fff" text="#000" link="#00f" vlink="#f0f" alink="#f00" background="b.png" marginheight="0" marginwidth="0" leftmargin="0" topmargin="0" rightmargin="0" bottommargin="0"><p>x</p></body></html>\n')).toEqual([])
})

test('still an element\'s own: an obsolete attribute of another element is reported', () => {
  expect(names('<div><span cellpadding="1">x</span></div>\n')).toEqual(['<span> has no attribute "cellpadding": for your own data, use data-cellpadding'])
})

test('hints only one edit away, never for a known obsolete name; "for" in lowercase', () => {
  expect(names('<div tabindx="0" [hiden]="false" colour="r" wrapp="1" bgcolor="#fff">x</div>\n')).toEqual([
    '<div> has no attribute "tabindx": did you mean tabindex? for your own data, use data-tabindx',
    '<div> has no attribute "hiden": did you mean hidden? for your own data, use data-hiden',
    '<div> has no attribute "colour": did you mean color? for your own data, use data-colour',
    '<div> has no attribute "wrapp": did you mean wrap? for your own data, use data-wrapp',
    '<div> has no attribute "bgcolor": for your own data, use data-bgcolor',
  ])
})
