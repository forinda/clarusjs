// #2220: attribute-name reports an attribute HTML gives only to other elements (href on a <div>), on elements where
// it means nothing, and an on… name that isn't an event handler (one, only, onion); onclick and other handlers pass.
import { expect, test } from 'vitest'
import { lint } from '../../src/compiler/index.ts'

const names = (source: string) => lint(source, 'x.tscl').filter((m) => m.rule === 'attribute-name').map((m) => m.message)

test('another element\'s attribute on a plain element is reported, naming where it belongs', () => {
  expect(names('<div href="/" src="/a" checked colspan="2" disabled>x</div>\n')).toEqual([
    '<div> has no attribute "href": it belongs to <a>, <area>, <link> and <base>',
    '<div> has no attribute "src": it belongs to <img>, <script>, <iframe>, <video>, <audio>, <source>, <track>, <embed> and <input>',
    '<div> has no attribute "checked": it belongs to <input>',
    '<div> has no attribute "colspan": it belongs to <td> and <th>',
    '<div> has no attribute "disabled": it belongs to <button>, <input>, <select>, <textarea>, <fieldset>, <optgroup>, <option> and <link>',
  ])
  expect(names('<p><span download selected for="x" alt="a">x</span></p>\n')).toEqual([
    '<span> has no attribute "download": it belongs to <a> and <area>',
    '<span> has no attribute "selected": it belongs to <option>',
    '<span> has no attribute "for": it belongs to <label> and <output>',
    '<span> has no attribute "alt": it belongs to <img>, <area> and <input>',
  ])
})

test('where it belongs, and on elements not in the plain list, it passes', () => {
  expect(names('<div><a href="/" download>a</a><td colspan="2">c</td><input checked disabled alt="a" src="/i" type="image" /><label for="x">L</label><my-el href="x"></my-el></div>\n')).toEqual([])
})

test('on… names: handlers pass, other words don\'t', () => {
  expect(names('<div onclick="x()" onkeydown="y()" onpointerenter="z()">x</div>\n')).toEqual([])
  expect(names('<body onhashchange="a()" onbeforeunload="b()"><p>x</p></body>\n')).toEqual([])
  expect(names('<div one="1" only onion="2">x</div>\n')).toEqual([
    '<div> has no attribute "one": for your own data, use data-one',
    '<div> has no attribute "only": for your own data, use data-only',
    '<div> has no attribute "onion": for your own data, use data-onion',
  ])
})
