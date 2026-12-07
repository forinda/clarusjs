// @vitest-environment happy-dom
import { expect, test, vi } from 'vitest'
import { attachAll } from '../../src/runtime/loader.ts'

test('one failing island does not stop the others, and is logged by name', async () => {
  document.body.innerHTML =
    '<cl-island c="broken" src="/broken.js" p="{}"></cl-island>' +
    '<cl-island c="counter" src="/counter.js" p="{&quot;start&quot;:10}"></cl-island>'
  const attach = vi.fn()
  const load = vi.fn(async (src: string) => {
    if (src === '/broken.js') throw new Error('404')
    return { attach }
  })
  const error = vi.spyOn(console, 'error').mockImplementation(() => {})

  await attachAll(document, load)

  const ok = document.querySelectorAll('cl-island')[1]!
  expect(attach).toHaveBeenCalledWith(ok, { start: 10 }, undefined) // no s attribute: no server state
  expect(ok.hasAttribute('data-cl-ready')).toBe(true)
  expect(String(error.mock.calls[0]?.[0])).toContain('broken')

  await attachAll(document, load)
  expect(attach).toHaveBeenCalledTimes(1)
  error.mockRestore()
})

test('review: islands no longer in the document are released the next time islands attach', async () => {
  const { state, effect } = await import('../../src/runtime/signals.ts')
  const store = state(0)
  const runs: string[] = []
  document.body.innerHTML = '<div id="gone"><cl-island c="a" src="/a.js" p="{}"></cl-island></div><cl-island c="b" src="/b.js" p="{}"></cl-island>'
  const load = async (src: string) => ({ attach: () => { effect(() => { runs.push(`${src}:${store.get()}`) }) } })
  await attachAll(document, load)
  runs.length = 0
  document.getElementById('gone')!.remove() // a navigation swap took it away
  await attachAll(document, load) // what __clAttach does after a swap
  store.set(1)
  expect(runs).toEqual(['/b.js:1']) // the removed island no longer reacts; the other one does
})

test('an island module loads only from this origin or the loader own: never another site or a data: URL', async () => {
  document.body.innerHTML =
    '<cl-island c="a" src="https://elsewhere.example/a.js" p="{}"></cl-island>' +
    '<cl-island c="b" src="//elsewhere.example/b.js" p="{}"></cl-island>' +
    '<cl-island c="c" src="data:text/javascript,export const attach=()=>{}" p="{}"></cl-island>' +
    `<cl-island c="d" src="${location.origin}/d.js" p="{}"></cl-island>` +
    '<cl-island c="e" src="/e.js" p="{}"></cl-island>'
  const load = vi.fn(async (_src: string) => ({ attach: () => {} }))
  const error = vi.spyOn(console, 'error').mockImplementation(() => {})
  await attachAll(document, load)
  expect(load.mock.calls.map((c) => c[0])).toEqual([`${location.origin}/d.js`, '/e.js'])
  expect(error).toHaveBeenCalledTimes(3)
  error.mockRestore()
})

test('a page with an opaque origin (a sandboxed frame) still refuses a data: island module', async () => {
  vi.stubGlobal('location', { href: 'about:srcdoc', origin: 'null' })
  document.body.innerHTML = '<cl-island c="c" src="data:text/javascript,export const attach=()=>{}" p="{}"></cl-island>'
  const load = vi.fn(async (_src: string) => ({ attach: () => {} }))
  const error = vi.spyOn(console, 'error').mockImplementation(() => {})
  await attachAll(document, load)
  expect(load).not.toHaveBeenCalled()
  error.mockRestore()
  vi.unstubAllGlobals()
})

test('review (#928): a holding island whose source is refused fails the island whose content it holds', async () => {
  // inner holds outer's slot content (the [s range is outer's), so outer waits for it, and fails with it
  document.body.innerHTML = '<cl-island c="outer" src="/outer.js" p="{}"><div><cl-island c="inner" src="https://elsewhere.example/inner.js" p="{}"><!--[s--><span>x</span><!--]s--></cl-island></div></cl-island>'
  const attach = vi.fn()
  const load = vi.fn(async (_src: string) => ({ attach }))
  const error = vi.spyOn(console, 'error').mockImplementation(() => {})
  await attachAll(document, load)
  const outer = document.querySelector('cl-island[c="outer"]')!
  expect(load.mock.calls.map((c) => c[0])).toEqual(['/outer.js']) // inner's source never loads
  expect(attach).not.toHaveBeenCalled()
  expect(outer.hasAttribute('data-cl-ready')).toBe(false)
  expect(outer.hasAttribute('data-cl-error')).toBe(false) // retried by the next attachAll()
  error.mockRestore()
})
