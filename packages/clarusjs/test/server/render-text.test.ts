// #2120: renderText(name, props) renders a view as plain text, the text part of an email beside renderDocument()'s
// HTML: the same view and data, its markup turned into lines a mail client shows as they are.
import { expect, test } from 'vitest'
import { htmlToText } from '../../src/server/text.ts'
import { registerViews, renderText } from '../../src/server/views.ts'

test('blocks are paragraphs, headings are underlined, a <br> breaks the line', () => {
  expect(htmlToText('<h1>Thanks, Ada</h1><p>You paid\n   <strong>$12</strong>.</p><p>Line one<br>line two</p><h2>Items</h2><div>One</div>')).toBe(
    'Thanks, Ada\n===========\n\nYou paid $12.\n\nLine one\nline two\n\nItems\n-----\n\nOne\n')
})

test('lists get markers, numbered in an <ol>', () => {
  expect(htmlToText('<ul><li>Tea</li><li>Cake</li></ul><ol><li>Pay</li><li>Wait</li></ol>')).toBe('- Tea\n- Cake\n\n1. Pay\n2. Wait\n')
})

test('a link shows its address after its text, unless the text is the address; an image its alt', () => {
  expect(htmlToText('<p><a href="https://x.test/order">See your order</a> or <a href="https://x.test">https://x.test</a> <img src="a.png" alt="Logo"> <img src="b.png"></p>')).toBe(
    'See your order (https://x.test/order) or https://x.test Logo\n')
})

test('the head, styles, scripts, comments and <cl-head> are left out; entities are decoded; <pre> is kept as written', () => {
  expect(htmlToText('<!doctype html><html><head><title>T</title><style>p{}</style></head><body><cl-head><title>X</title></cl-head><!-- note --><script>x()</script><p>Fish &amp; chips &lt;3 &#8364;5&nbsp;now &#x2713;</p><pre>  a\n    b</pre><hr><p>End</p></body></html>')).toBe(
    'Fish & chips <3 €5 now ✓\n\n  a\n    b\n\n---\n\nEnd\n')
})

test('table rows are lines, cells separated by a tab', () => {
  expect(htmlToText('<table><tr><th>Item</th><th>Price</th></tr><tr><td>Tea</td><td>$2</td></tr></table>')).toBe('Item\tPrice\nTea\t$2\n')
})

test('renderText() renders a registered view as text', async () => {
  registerViews({ '/src/emails/receipt.tscl': async () => ({ render: (p?: object) => `<div><h1>Thanks, ${(p as { name: string }).name}</h1><p>Paid.</p></div>` }) })
  expect(await renderText('emails/receipt', { name: 'Ada' })).toBe('Thanks, Ada\n===========\n\nPaid.\n')
})

test('an href written inside another attribute\'s value is not the link\'s address (review)', () => {
  expect(htmlToText('<a title="x href=https://evil.test " href="https://real.test">Pay</a>')).toBe('Pay (https://real.test)\n')
  expect(htmlToText('<a data-x=\'href="https://evil.test"\'>Pay</a>')).toBe('Pay\n')
  expect(htmlToText('<img title="alt=Evil" alt="Logo">')).toBe('Logo\n')
})

test('long runs of spaces are trimmed in linear time (review)', () => {
  const pre = `<pre>${' '.repeat(200_000)}x</pre><p>${'a '.repeat(50_000)}</p>`
  const start = performance.now()
  expect(htmlToText(pre).endsWith('a\n')).toBe(true)
  expect(htmlToText(`<pre>a${' \t'.repeat(100_000)}\n${' '.repeat(100_000)}</pre>`)).toBe('a\n')
  expect(performance.now() - start).toBeLessThan(20_000) // a hang-sized bound: quadratic trimming takes minutes here
})

test("review: an <ol>'s start and an <li>'s value number the list as the HTML does", () => {
  expect(htmlToText('<ol start="3"><li>Pay</li><li value="8">Wait</li><li>Finish</li></ol>')).toBe('3. Pay\n8. Wait\n9. Finish\n')
  expect(htmlToText('<ol start="x"><li>A</li></ol><ul><li value="5">B</li></ul>')).toBe('1. A\n\n- B\n')
})
