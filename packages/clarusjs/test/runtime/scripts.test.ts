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
