// #1557 review: a real fragment swap from page A to page B, both served by createHandler, keeps every useId() id in
// the document unique, and each label or ARIA reference still points at the element it labelled on its own page.
// Node environment, so the handler renders as the server does (useId() reads the request's counter only where SSR is
// on, and happy-dom's environment turns it off); the swap is the browser runtime's own, in a happy-dom window.
import { Window } from 'happy-dom'
import { afterEach, expect, test } from 'vitest'
import { useId } from '../../src/runtime/index.ts'
import { createHandler } from '../../src/server/handler.ts'

const win = new Window({ url: 'http://x/a' }) as unknown as Record<string, unknown>
for (const key of Object.getOwnPropertyNames(win)) if (!(key in globalThis)) (globalThis as Record<string, unknown>)[key] = win[key]
const { swap } = await import('../../src/runtime/fragments.ts')

afterEach(() => { document.head.innerHTML = ''; document.body.innerHTML = '' })

// A labelled input with a hint: three references (for, aria-describedby) to two ids.
const field = (name: string) => {
  const id = useId(), hint = useId()
  return `<label for="${id}">${name}</label><input id="${id}" name="${name}" aria-describedby="${hint}"><small id="${hint}">${name} hint</small>`
}
const player = () => `<div data-cl-persist="player">${field('volume')}</div>`

test('#1557 review: after a swap, ids are unique and the retained and incoming fields keep their own labels', async () => {
  // A makes the player's ids first, B makes its own field's first: without a per-page prefix both would be cl-0, cl-1.
  const h = createHandler({
    '/src/pages/a.tscl': async () => ({ render: () => `<main data-cl-swap>${player()}${field('search')}</main>` }),
    '/src/pages/b.tscl': async () => ({ render: () => `<main data-cl-swap>${field('email')}${player()}</main>` }),
  }, { fragments: true })

  const a = new DOMParser().parseFromString(await (await h.fetch(new Request('http://x/a'))).text(), 'text/html')
  document.head.innerHTML = a.head.innerHTML
  document.body.innerHTML = a.body.innerHTML
  const input = (name: string) => document.querySelector<HTMLInputElement>(`input[name=${name}]`)!
  const retained = input('volume')
  const retainedLabel = document.querySelector('[data-cl-persist] label')!

  await swap(new URL('http://x/b'), (src) => h.fetch(new Request(`http://x${src}`)), () => true)

  expect(document.querySelector('input[name=search]')).toBeNull() // A's own field left with its region
  expect(input('volume')).toBe(retained) // the very same element, moved in
  expect(document.querySelector('[data-cl-persist] label')).toBe(retainedLabel)
  const ids = [...document.querySelectorAll('[id]')].map((e) => e.id)
  expect(ids.filter((id) => id != 'cl-live')).toHaveLength(4) // cl-live: the loader's announcer
  expect(new Set(ids).size).toBe(ids.length)
  // Each reference resolves to its own page's element.
  for (const name of ['volume', 'email']) {
    const el = input(name)
    const label = [...document.querySelectorAll('label')].find((l) => l.textContent == name)!
    expect(document.getElementById(label.htmlFor)).toBe(el)
    expect(document.getElementById(el.getAttribute('aria-describedby')!)!.textContent).toBe(`${name} hint`)
  }
})
