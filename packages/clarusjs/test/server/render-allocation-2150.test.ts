// #2150: less made per render, the same pages. The comment mask builds nothing when nothing could read as a tag,
// a @for array is copied by the engine's fast path, and what depends only on the route
// (its folder chain, its guard files) or on a tag (its head key) is worked out once.
import { expect, test } from 'vitest'
import { createHandler, folderChain, maskComments, startsWithDoctype } from '../../src/server/handler.ts'
import { classValue } from '../../src/runtime/attrs.ts'
import { forRows } from '../../src/runtime/server.ts'

test('the mask is the page itself when no comment holds a "<" and no script or style holds text', () => {
  const page = '<html><head><script src="/a.js"></script><style></style></head><body><!--[f0--><!--[r:1--><p>x</p><!--]--><!--]--></body></html>'
  expect(maskComments(page)).toBe(page)
})

test('what could read as a tag is blanked, offsets kept; an unclosed comment or script is left, as before', () => {
  const page = '<p>a</p><!-- <head> --><script>"</body>"</script><style>a{}</style><!--[r-->'
  const masked = maskComments(page)
  expect(masked).toHaveLength(page.length)
  expect(masked).toBe('<p>a</p>' + ' '.repeat(15) + '<script>' + ' '.repeat(9) + '</script><style>' + ' '.repeat(3) + '</style><!--[r-->')
  expect(maskComments('<p>a</p><!-- <head>')).toBe('<p>a</p><!-- <head>')
  expect(maskComments('<script>"</body>"')).toBe('<script>"</body>"')
  // a <script> inside a comment isn't one; a '<!--' in a script's text isn't a comment
  expect(maskComments('<!-- <script> -->x</script>')).toBe(' '.repeat(17) + 'x</script>')
  expect(maskComments('<script>"<!--"</script><!-- <b> -->')).toBe('<script>      </script>' + ' '.repeat(12))
  // longer than the shared run of spaces
  const long = `<!-- <${'x'.repeat(5000)} -->`
  expect(maskComments(long)).toBe(' '.repeat(long.length))
})

test('every search goes forward only: an unclosed comment or script stops its own search, not the rest', () => {
  // after an unclosed '<!--', a script is still masked
  expect(maskComments('<!-- x <script>"</body>"</script>')).toBe('<!-- x <script>         </script>')
  // after an unclosed <script>, a style is still masked, and a later <script> is left as well
  expect(maskComments('<script>x<style>a</style><script>y')).toBe('<script>x<style> </style><script>y')
  // a comment after many scripts without text is still found
  const page = '<script src="/a.js"></script>'.repeat(3000) + '<!-- <b> -->'
  expect(maskComments(page)).toBe('<script src="/a.js"></script>'.repeat(3000) + ' '.repeat(12))
})

test('a comment with no "<" before the doctype: still one doctype', async () => {
  const h = createHandler({ '/src/pages/index.tscl': async () => ({ render: () => '<!-- built -->\n<!doctype html><html><head><title>T</title></head><body></body></html>' }) })
  const html = await (await h.fetch(new Request('http://x/'))).text()
  expect(html.match(/<!doctype/gi)).toHaveLength(1)
})

test('the doctype is found past whitespace and comments, in one scan: many comments and no doctype is quick', () => {
  expect(startsWithDoctype('<!DOCTYPE html><html>')).toBe(true)
  expect(startsWithDoctype(' \n<!-- a -->\n<!-- b --><!doctype html>')).toBe(true)
  expect(startsWithDoctype('<!-- a --><p>x</p><!doctype html>')).toBe(false)
  expect(startsWithDoctype('<!-- unclosed <!doctype html>')).toBe(false)
  expect(startsWithDoctype('')).toBe(false)
  // a backtracking pattern takes seconds from about 26 comments on, doubling with every two; this would never finish
  expect(startsWithDoctype('<!--[0-->'.repeat(5000) + '<p>')).toBe(false)
})

test('head tags are merged the same across responses: a key belongs to its response, none is kept between them', async () => {
  const h = createHandler({ '/src/pages/index.tscl': async () => ({ render: () => '<html><head><meta name="description" content="page"></head><body></body></html>' }) }, { head: { tags: [['meta', { name: 'description', content: 'site' }]] } })
  for (let i = 0; i < 2; i++) {
    const html = await (await h.fetch(new Request('http://x/'))).text()
    expect(html.match(/name="description"/g)).toHaveLength(1)
    expect(html).toContain('content="page"')
  }
})

test('classValue(): unchanged, from strings, arrays, objects and numbers', () => {
  expect(classValue(['a b', ['b', 'c'], { d: true, e: false, 'f g': 1 }, 0, 7, null, '', '  a  '])).toBe('a b c d f g 7')
  const inherited = Object.create({ up: true }) as Record<string, boolean>
  inherited.own = true
  expect(classValue(inherited)).toBe('own')
  expect(classValue('solo')).toBe('solo')
})

test('forRows(): an array is copied (a hole is an undefined row), an iterable is read through its iterator', () => {
  const list = [1, , 3]
  const rows = forRows(list, 'x')
  expect(rows).toEqual([1, undefined, 3])
  expect(Object.hasOwn(rows, 1)).toBe(true)
  expect(rows).not.toBe(list)
  const own = Object.assign([9, 9], { [Symbol.iterator]: function* () { yield 'own' } })
  expect(forRows(own, 'x')).toEqual(['own'])
  expect(forRows(new Set(['a', 'b']), 'x')).toEqual(['a', 'b'])
})

test('folderChain(): the same chain every time, whoever reads it', () => {
  const first = folderChain('/src/pages/admin/users.tscl')
  expect(first).toEqual(['src/pages', 'src/pages/admin', 'src/pages/admin/users'])
  expect(Object.isFrozen(first)).toBe(true)
  expect(folderChain('/src/pages/admin/users.tscl')).toBe(first)
})
