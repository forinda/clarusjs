// @vitest-environment happy-dom
// #1644: the escaping and serialization rules hold for every input, not only the ones a test thought of. Each property is
// checked against an HTML parser (happy-dom), with a fixed seed so a failure reproduces.
import * as fc from 'fast-check'
import { expect, test } from 'vitest'
import { attrHtml, escape } from '../../src/runtime/html.ts'
import { attrValue, UNSAFE_URL } from '../../src/runtime/attrs.ts'
import { parse, stringify } from '../../src/runtime/serialize.ts'
import { island } from '../../src/runtime/server.ts'

// Awaited: fast-check 5's assert returns a promise, so an un-awaited failure would go unseen after an upgrade.
const RUNS = { numRuns: 1000, seed: 1644 }
const parseHtml = (html: string) => { const t = document.createElement('template'); t.innerHTML = html; return t.content }
// What the HTML parser itself changes in any text, before escaping matters: CR becomes LF, and NUL is dropped in body text.
const parserSafe = (s: string) => !/[\r\0]/.test(s)
// Mostly HTML's own syntax, so a gap in the escaping shows up: random Unicode alone rarely writes a tag.
const piece = fc.oneof(
  fc.constantFrom('<', '>', '&', '"', "'", '=', '/', '<b>', '</p>', '<!--', '-->', '<script>', '&amp;', '&lt;', '&#39;', '&#x3c;', '<![CDATA[', ' onclick=x', 'a', ' '),
  fc.string({ unit: 'binary', maxLength: 4 }),
)
const text = fc.array(piece, { maxLength: 20 }).map((parts) => parts.join('')).filter(parserSafe)

test('escape(): any string is exactly one text node with that text', async () => {
  await fc.assert(fc.property(text, (s) => {
    const p = parseHtml(`<p>${escape(s)}</p>`).firstChild as Element
    expect(p.childNodes.length).toBe(s ? 1 : 0)
    expect(p.textContent).toBe(s)
  }), RUNS)
})

test('attrHtml(): any value stays inside its quotes, as the value written', async () => {
  await fc.assert(fc.property(text, (s) => {
    const el = parseHtml(`<span${attrHtml('title', s)}></span>`).firstChild as Element
    expect(el.getAttributeNames()).toEqual(['title'])
    expect(el.getAttribute('title')).toBe(s)
  }), RUNS)
})

// Dangerous URLs as an attacker would write them: case changes, whitespace and control characters around and inside the
// scheme, entities and percent-encoding.
const noise = fc.constantFrom('', ' ', '\t', '\n', '\x01', '\x1f', ' ')
const caseOf = (s: string) => fc.array(fc.boolean(), { minLength: s.length, maxLength: s.length }).map((up) => [...s].map((c, i) => (up[i] ? c.toUpperCase() : c)).join(''))
const scheme = fc.constantFrom('javascript', 'vbscript', 'data').chain((s) => fc.tuple(caseOf(s), fc.array(noise, { minLength: s.length, maxLength: s.length })))
  .map(([s, gaps]) => [...s].map((c, i) => gaps[i] + c).join(''))
const dangerous = fc.tuple(noise, scheme, fc.constantFrom(':', '&#58;', '&colon;', '%3a'), fc.constantFrom('alert(1)', 'text/html,<script>alert(1)</script>', ''))
  .map(([lead, s, colon, rest]) => lead + s + colon + rest)
const URL_ATTRS = ['href', 'src', 'action', 'formaction', 'poster', 'cite', 'xlink:href', 'data']

test('attrValue() and attrHtml(): a URL attribute never ends up a script or HTML URL in the browser', async () => {
  await fc.assert(fc.property(fc.constantFrom(...URL_ATTRS), fc.oneof(dangerous, text), (name, url) => {
    const v = attrValue(name, url)
    const el = parseHtml(`<a${attrHtml(name, url)}></a>`).firstChild as Element
    for (const value of [v, el.getAttribute(name)]) {
      if (typeof value !== 'string' || value === UNSAFE_URL) continue
      const protocol = new URL(value, 'https://site.test/').protocol
      expect(['javascript:', 'vbscript:']).not.toContain(protocol)
      if (protocol === 'data:') expect(value.replace(/[\u0000- ]/g, '')).toMatch(/^data:image\/(png|gif|jpe?g|webp|avif|bmp);/i)
    }
  }), RUNS)
})

// Every value serialize.ts can send: primitives (undefined, NaN, ±Infinity, -0, BigInt), Date, Map, Set, arrays and plain
// objects (a $cl key too, which must not read as a tag).
const key = fc.oneof(fc.string({ maxLength: 8 }), fc.constant('$cl')).filter((k) => k !== '__proto__')
const { value } = fc.letrec<{ value: unknown }>((tie) => ({
  value: fc.oneof({ depthSize: 'small', withCrossShrink: true },
    fc.oneof(fc.string({ unit: 'binary', maxLength: 20 }), fc.double(), fc.integer(), fc.boolean(), fc.constant(null), fc.constant(undefined), fc.bigInt(), fc.date({ noInvalidDate: true })),
    fc.array(tie('value'), { maxLength: 4 }),
    fc.dictionary(key, tie('value'), { maxKeys: 4 }),
    fc.array(fc.tuple(tie('value'), tie('value')), { maxLength: 3 }).map((pairs) => new Map(pairs)),
    fc.array(tie('value'), { maxLength: 3 }).map((items) => new Set(items)),
  ),
}))

test('stringify() / parse(): any value comes back equal', async () => {
  await fc.assert(fc.property(value, (v) => { expect(parse(stringify(v))).toEqual(v) }), RUNS)
})

test('island(): any name, props and state parse to one <cl-island> whose attributes round-trip', async () => {
  const props = fc.dictionary(key, value, { maxKeys: 4 })
  await fc.assert(fc.property(text, props, props, (name, p, s) => {
    const nodes = [...parseHtml(island(name, '/c.js', p, '<b>x</b>', s)).childNodes]
    expect(nodes.map((n) => n.nodeName)).toEqual(['CL-ISLAND'])
    const el = nodes[0] as Element
    expect(el.getAttribute('c')).toBe(name)
    expect(parse(el.getAttribute('p')!)).toEqual(p)
    expect(parse(el.getAttribute('s')!)).toEqual(s)
    expect(el.innerHTML).toBe('<b>x</b>')
  }), RUNS)
})
