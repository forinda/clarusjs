// @vitest-environment happy-dom
// #904·8, #1711 review: runScripts() makes a swapped page's scripts again, as a load runs them.
// happy-dom doesn't run scripts: what is put in the head is checked (Playwright checks they run).
import { expect, test, vi } from 'vitest'
// happy-dom has no HTMLElement#nonce, which every browser has
if (!('nonce' in HTMLElement.prototype)) Object.defineProperty(HTMLElement.prototype, 'nonce', { get() { return (this as Element).getAttribute('nonce') ?? '' }, set(v: string) { (this as Element).setAttribute('nonce', v) } })
const { runScripts } = await import('../../src/runtime/scripts.ts')

const made = async (html: string) => {
  const texts: string[] = []
  const append = vi.spyOn(document.head, 'append').mockImplementation((...nodes) => { for (const n of nodes) texts.push((n as HTMLScriptElement).text) })
  await runScripts(new DOMParser().parseFromString(html, 'text/html').querySelectorAll('script'))
  append.mockRestore()
  return texts
}

test('a page without a nonce runs a swapped script that carries one (no policy to meet)', async () => {
  expect(await made('<script nonce="abc">a()</script>')).toEqual(['a()'])
})

test('a nomodule script is left out, as a browser with modules leaves it on a load', async () => {
  expect(await made('<script nomodule>old()</script><script>b()</script>')).toEqual(['b()'])
})

// #1711 review: nomodule is a classic script's attribute: a module script with it still runs
test('a module script with nomodule still runs', async () => {
  expect(await made('<script type="module" nomodule>m()</script>')).toEqual(['m()'])
})

// #1711 review: every JavaScript MIME type the HTML standard runs is waited for (text/javascript1.5, text/jscript…),
// so the next script goes in after its load
test('an external script of any JavaScript MIME type is waited for before the next', async () => {
  let loads = 0
  const at: number[] = [] // the loads fired before each script went in
  const append = vi.spyOn(document.head, 'append').mockImplementation((...nodes) => {
    for (const n of nodes) at.push(loads), setTimeout(() => { loads++; (n as Node).dispatchEvent(new Event('load')) })
  })
  const types = ['text/javascript1.5', 'text/jscript', 'text/livescript', 'application/x-javascript', ' TEXT/JavaScript ']
  await runScripts(new DOMParser().parseFromString(types.map((t) => `<script type="${t}" src="/x.js"></script>`).join('') + '<script>last()</script>', 'text/html').querySelectorAll('script'))
  append.mockRestore()
  expect(at).toEqual([0, 1, 2, 3, 4, 5])
})
