// @vitest-environment happy-dom
// #465 review: what the menu and radio group islands do in the browser, on hand-written server HTML.
import { mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { pathToFileURL } from 'node:url'
import { compile } from 'clarusjs/compiler'
import { afterEach, expect, onTestFinished, test, vi } from 'vitest'

afterEach(() => { document.body.innerHTML = '' })
const href = (path: string) => pathToFileURL(path).href
const clarus = (path: string) => href(resolve(import.meta.dirname, '../node_modules/clarusjs/src', path))

/** A part's client module (its attach()), imported from test/.tmp. */
async function client(name: string) {
  const source = readFileSync(resolve(import.meta.dirname, '../src', `${name}.tscl`), 'utf8')
  const code = compile(source, { file: `${name}.tscl`, target: 'client' }).code
    .replaceAll("'clarusjs/runtime'", `'${clarus('runtime/index.ts')}'`).replaceAll("'clarusjs/fetch'", `'${clarus('fetch/index.ts')}'`)
    .replaceAll("'@clarusjs/ui-primitives'", `'${href(resolve(import.meta.dirname, '../src/index.ts'))}'`)
    .replace(/from '\.\/([\w-]+)\.ts'/g, (_, f) => `from '${href(resolve(import.meta.dirname, '../src', `${f}.ts`))}'`) // a part's own modules
  mkdirSync(resolve(import.meta.dirname, '.tmp'), { recursive: true })
  const dir = mkdtempSync(resolve(import.meta.dirname, `.tmp/${name}-`))
  writeFileSync(resolve(dir, 'part.mjs'), code)
  return (await import(href(resolve(dir, 'part.mjs')))) as { attach(root: Element, props: object): void }
}
const key = (el: Element, k: string) => el.dispatchEvent(new KeyboardEvent('keydown', { key: k, bubbles: true, cancelable: true }))
const byText = (t: string) => [...document.querySelectorAll('button')].find((b) => b.textContent === t)!

test('menu: arrow keys and typeahead move through its own items, past a closed menu nested between them', async () => {
  const { attach } = await client('menu')
  document.body.innerHTML = '<cl-island c="menu"><div data-part="menu" data-cl-u="0"><button aria-haspopup="menu">File</button>'
    + '<div id="file-list" role="menu" popover="auto"><button role="menuitem" tabindex="-1" data-menu="file">Alpha</button>'
    + '<div data-part="menu"><button aria-haspopup="menu">More</button><div id="more-list" role="menu" popover="auto"><button role="menuitem" tabindex="-1" data-menu="more">Xray</button></div></div>'
    + '<button role="menuitem" tabindex="-1" data-menu="file">Bravo</button></div></div></cl-island>'
  attach(document.querySelector('cl-island')!, { id: 'file' })
  byText('Alpha').focus()
  key(byText('Alpha'), 'ArrowDown')
  expect(document.activeElement?.textContent).toBe('Bravo')
  key(byText('Bravo'), 'x') // Xray is the nested menu's
  expect(document.activeElement?.textContent).toBe('Bravo')
  byText('Xray').focus()
  key(byText('Xray'), 'b') // typed in the nested menu: not this menu's to handle
  expect(document.activeElement?.textContent).toBe('Xray')
})

test('radio group: after its form resets, the checked radio and data-checked follow value again', async () => {
  const { attach } = await client('radio-group')
  document.body.innerHTML = '<form><cl-island c="radio-group"><fieldset data-part="radio-group" data-cl-u="0"><legend><!--[0-->Size<!--]--></legend>'
    + '<label data-part="radio" data-checked><input type="radio" name="size" value="m" checked></label>'
    + '<label data-part="radio"><input type="radio" name="size" value="s"></label></fieldset></cl-island></form>'
  attach(document.querySelector('cl-island')!, { name: 'size', label: 'Size', value: 'm' })
  const [m, s] = [...document.querySelectorAll('input')] as HTMLInputElement[]
  s!.click()
  expect(s!.checked).toBe(true)
  document.querySelector('form')!.reset()
  await new Promise((r) => setTimeout(r, 10))
  expect([m!.checked, s!.checked]).toEqual([false, true])
  expect([...document.querySelectorAll('label')].map((l) => l.hasAttribute('data-checked'))).toEqual([false, true])
})

test('#465 review: a radio group moved into another form follows that form\'s reset', async () => {
  const { attach } = await client('radio-group')
  document.body.innerHTML = '<form id="a"><cl-island c="radio-group"><fieldset data-part="radio-group" data-cl-u="0"><legend><!--[0-->Size<!--]--></legend>'
    + '<label data-part="radio" data-checked><input type="radio" name="size" value="m" checked></label>'
    + '<label data-part="radio"><input type="radio" name="size" value="s"></label></fieldset></cl-island></form><form id="b"></form>'
  attach(document.querySelector('cl-island')!, { name: 'size', label: 'Size', value: 'm' })
  const b = document.getElementById('b') as HTMLFormElement
  b.append(document.querySelector('cl-island')!) // a fragment swap kept it (data-cl-persist) in a new form
  const [m, s] = [...document.querySelectorAll('input')] as HTMLInputElement[]
  s!.click()
  b.reset()
  await new Promise((r) => setTimeout(r, 10))
  expect([m!.checked, s!.checked]).toEqual([false, true])
})

const groupHtml = (type: string, pressed: string[]) => '<cl-island c="toggle-group"><div role="group" aria-label="Format" data-part="toggle-group" data-type="' + type + '" data-cl-u="0">'
  + ['bold', 'italic', 'underline'].map((v, i) => `<button type="button" aria-pressed="${pressed.includes(v)}" data-state="${pressed.includes(v) ? 'on' : 'off'}" tabindex="${i === 0 ? 0 : -1}" data-value="${v}" data-part="toggle-item">${v}</button>`).join('')
  + '</div></cl-island>'
const pressedItems = () => [...document.querySelectorAll('[data-part="toggle-item"]')].filter((b) => b.getAttribute('aria-pressed') === 'true').map((b) => (b as HTMLElement).dataset.value)

test('toggle group single: pressing one releases the others; pressing the pressed one keeps it', async () => {
  const { attach } = await client('toggle-group')
  document.body.innerHTML = groupHtml('single', ['bold'])
  attach(document.querySelector('cl-island')!, { label: 'Format', type: 'single', value: 'bold', values: [] })
  byText('italic').click()
  expect(pressedItems()).toEqual(['italic'])
  byText('italic').click()
  expect(pressedItems()).toEqual(['italic'])
})

test('toggle group multiple: each item toggles on its own', async () => {
  const { attach } = await client('toggle-group')
  document.body.innerHTML = groupHtml('multiple', [])
  attach(document.querySelector('cl-island')!, { label: 'Format', type: 'multiple', value: '', values: [] })
  byText('bold').click()
  byText('underline').click()
  expect(pressedItems()).toEqual(['bold', 'underline'])
  byText('bold').click()
  expect(pressedItems()).toEqual(['underline'])
})

test('toggle group: arrow keys move focus between items (one tab stop), Home and End too', async () => {
  const { attach } = await client('toggle-group')
  document.body.innerHTML = groupHtml('single', ['bold'])
  attach(document.querySelector('cl-island')!, { label: 'Format', type: 'single', value: 'bold', values: [] })
  byText('bold').focus()
  key(byText('bold'), 'ArrowRight')
  expect(document.activeElement).toBe(byText('italic'))
  key(byText('italic'), 'End')
  expect(document.activeElement).toBe(byText('underline'))
})

const regionHtml = '<cl-island c="toast-region"><section aria-label="Notifications" data-part="toast-region" data-cl-u="0"><ol aria-live="polite" data-part="toast-list"></ol></section></cl-island>'
// The toasts on show: one leaving (data-state="closed", inert, while its exit transition runs: #910) isn't.
const shown = () => [...document.querySelectorAll('[data-part="toast"]:not([data-state="closed"]) [data-part="toast-message"]')].map((m) => m.textContent)

test('toast: a message sent before the region attaches is shown once it does; focus never moves', async () => {
  const { toast, clearToasts } = await import('../src/toast.ts')
  clearToasts()
  const { attach } = await client('toast-region')
  document.body.innerHTML = '<button id="here">x</button>' + regionHtml
  ;(document.getElementById('here') as HTMLElement).focus()
  toast('Saved early')
  attach(document.querySelector('cl-island')!, {})
  expect(shown()).toEqual(['Saved early'])
  toast('Saved again')
  expect(shown()).toEqual(['Saved early', 'Saved again'])
  expect(document.activeElement?.id).toBe('here')
})

test('toast: dismissed after its duration, paused while hovered or focused', async () => {
  const { toast, clearToasts } = await import('../src/toast.ts')
  clearToasts()
  vi.useFakeTimers()
  const { attach } = await client('toast-region')
  document.body.innerHTML = regionHtml
  attach(document.querySelector('cl-island')!, {})
  toast('Bye', { duration: 1000 })
  const item = document.querySelector('[data-part="toast"]') as HTMLElement
  item.dispatchEvent(new Event('pointerenter'))
  vi.advanceTimersByTime(3000)
  expect(shown()).toEqual(['Bye'])
  item.dispatchEvent(new Event('pointerleave'))
  vi.advanceTimersByTime(1100)
  expect(shown()).toEqual([])
  vi.useRealTimers()
})

test('toast: Escape dismisses the focused toast; an action runs, then dismisses', async () => {
  const { toast, clearToasts } = await import('../src/toast.ts')
  clearToasts()
  const { attach } = await client('toast-region')
  document.body.innerHTML = regionHtml
  attach(document.querySelector('cl-island')!, {})
  let undone = 0
  toast('Deleted', { action: { label: 'Undo', onClick: () => undone++ } })
  toast('Other')
  const [first] = [...document.querySelectorAll('[data-part="toast"]')] as HTMLElement[]
  byText('Undo').click()
  expect(undone).toBe(1)
  expect(shown()).toEqual(['Other'])
  const other = document.querySelector('[data-part="toast"]:not([data-state="closed"])') as HTMLElement
  other.focus()
  key(other, 'Escape')
  expect(shown()).toEqual([])
  void first
})

const navHtml = '<cl-island c="sidebar-trigger"><button type="button" aria-controls="nav" popovertarget="nav" data-part="sidebar-trigger" data-cl-u="0" data-cl-e="0">Menu</button></cl-island><nav id="nav" aria-label="Sidebar" popover="auto" data-part="sidebar" data-state="open"></nav>'
const wide = (yes: boolean) => vi.spyOn(window, 'matchMedia').mockImplementation((q) => ({ matches: yes && q.includes('min-width'), media: q } as MediaQueryList))

test('sidebar: on a wide screen the trigger collapses and reopens it, remembered', async () => {
  localStorage.clear()
  document.documentElement.removeAttribute('data-sidebar')
  wide(true)
  const { attach } = await client('sidebar-trigger')
  document.body.innerHTML = navHtml
  attach(document.querySelector('cl-island')!, { target: 'nav' })
  byText('Menu').click()
  expect(document.documentElement.dataset.sidebar).toBe('collapsed')
  expect(localStorage.getItem('ui-sidebar')).toBe('collapsed')
  expect(document.getElementById('nav')!.dataset.state).toBe('collapsed')
  byText('Menu').click()
  expect(document.documentElement.dataset.sidebar).toBe('open')
  expect(localStorage.getItem('ui-sidebar')).toBe('open')
  vi.restoreAllMocks()
})

test('sidebar: on a phone the trigger leaves the click to the browser (its popovertarget opens the panel)', async () => {
  wide(false)
  const { attach } = await client('sidebar-trigger')
  document.body.innerHTML = navHtml
  const nav = document.getElementById('nav') as HTMLElement
  nav.matches = ((sel: string) => sel === ':popover-open' ? false : HTMLElement.prototype.matches.call(nav, sel)) as typeof nav.matches
  attach(document.querySelector('cl-island')!, { target: 'nav' })
  const event = new MouseEvent('click', { bubbles: true, cancelable: true })
  byText('Menu').dispatchEvent(event)
  expect(event.defaultPrevented).toBe(false)
  vi.restoreAllMocks()
})

test('sidebar: the head script applies a remembered collapse before paint', async () => {
  const { SIDEBAR_SCRIPT } = await import('../src/sidebar.ts')
  document.documentElement.removeAttribute('data-sidebar')
  localStorage.setItem('ui-sidebar', 'collapsed')
  new Function(SIDEBAR_SCRIPT)()
  expect(document.documentElement.dataset.sidebar).toBe('collapsed')
  localStorage.setItem('ui-sidebar', '<x>')
  document.documentElement.removeAttribute('data-sidebar')
  new Function(SIDEBAR_SCRIPT)()
  expect(document.documentElement.dataset.sidebar).toBeUndefined()
})

test('#review: on a wide screen the trigger cancels the popover toggle and keeps aria-expanded in step', async () => {
  localStorage.clear()
  document.documentElement.removeAttribute('data-sidebar')
  wide(true)
  const { attach } = await client('sidebar-trigger')
  document.body.innerHTML = navHtml.replace('data-cl-e="0"', 'aria-expanded="true" data-cl-e="0"')
  attach(document.querySelector('cl-island')!, { target: 'nav' })
  const event = new MouseEvent('click', { bubbles: true, cancelable: true })
  byText('Menu').dispatchEvent(event)
  expect(event.defaultPrevented).toBe(true)
  expect(byText('Menu').getAttribute('aria-expanded')).toBe('false')
  vi.restoreAllMocks()
})

test('#review: toasts with an action stay until dismissed; Infinity never times out; focus moves on dismiss', async () => {
  const { toast, clearToasts } = await import('../src/toast.ts')
  clearToasts()
  vi.useFakeTimers()
  const { attach } = await client('toast-region')
  document.body.innerHTML = '<button id="origin">o</button>' + regionHtml
  attach(document.querySelector('cl-island')!, {})
  toast('Deleted', { action: { label: 'Undo', onClick: () => {} } })
  toast('Pinned', { duration: Infinity })
  toast('Plain')
  vi.advanceTimersByTime(60_000)
  expect(shown()).toEqual(['Deleted', 'Pinned'])
  const [first] = [...document.querySelectorAll('[data-part="toast"]')] as HTMLElement[]
  ;(document.getElementById('origin') as HTMLElement).focus()
  first!.focus()
  first!.dispatchEvent(new FocusEvent('focusin', { bubbles: true, relatedTarget: document.getElementById('origin') }))
  key(first!, 'Escape')
  expect(shown()).toEqual(['Pinned'])
  expect((document.activeElement as HTMLElement).dataset.part).toBe('toast') // moved to the next toast
  const second = document.activeElement as HTMLElement
  key(second, 'Escape')
  expect(document.activeElement?.id).toBe('origin') // none left: back where it came from
  vi.useRealTimers()
})

test('#review: leaving with the pointer while the toast has focus keeps it', async () => {
  const { toast, clearToasts } = await import('../src/toast.ts')
  clearToasts()
  vi.useFakeTimers()
  const { attach } = await client('toast-region')
  document.body.innerHTML = regionHtml
  attach(document.querySelector('cl-island')!, {})
  toast('Hold', { duration: 1000 })
  const item = document.querySelector('[data-part="toast"]') as HTMLElement
  item.focus()
  item.dispatchEvent(new FocusEvent('focusin', { bubbles: true }))
  item.dispatchEvent(new Event('pointerleave'))
  vi.advanceTimersByTime(5000)
  expect(shown()).toEqual(['Hold'])
  vi.useRealTimers()
})

const regionWith = (templates: string) => '<cl-island c="toast-region"><section aria-label="Notifications" data-part="toast-region" data-cl-u="0">' + templates + '<ol aria-live="polite" data-part="toast-list"></ol></section></cl-island>'
async function region(templates = '') {
  const { toast, clearToasts } = await import('../src/toast.ts')
  clearToasts()
  const { attach } = await client('toast-region')
  document.body.innerHTML = regionWith(templates)
  attach(document.querySelector('cl-island')!, {})
  return toast
}
const item = () => document.querySelector('[data-part="toast"]') as HTMLElement

test('toast types: data-type, a default icon per kind (hidden), the kind said in words', async () => {
  const toast = await region()
  toast('Upload failed', { type: 'error' })
  expect(item().dataset.type).toBe('error')
  expect(item().querySelector('[data-part="toast-icon"] svg')).not.toBeNull()
  expect(item().querySelector('[data-part="toast-icon"]')!.getAttribute('aria-hidden')).toBe('true')
  expect(item().querySelector('[data-part="toast-kind"]')!.textContent).toBe('Error:')
  expect(item().querySelector('[data-part="toast-message"]')!.textContent).toBe('Upload failed')
})

test('toast templates: the general template replaces the default markup; parts are filled; no action, no action button', async () => {
  const toast = await region('<template data-type="toast"><div class="mine"><p data-part="toast-message"></p><button data-part="toast-action"></button><button data-part="toast-close" aria-label="Close">x</button></div></template>')
  toast('Saved')
  expect(item().classList.contains('mine')).toBe(true) // the template's root is the toast
  expect(item().querySelector('[data-part="toast-message"]')!.textContent).toBe('Saved')
  expect(item().querySelector('[data-part="toast-action"]')).toBeNull()
  ;(item().querySelector('[data-part="toast-close"]') as HTMLElement).click()
  expect(document.querySelector('[data-part="toast"]:not([data-state="closed"])')).toBeNull() // leaving (#910)
})

test("toast templates: a kind's template wins for that kind only; its own icon stays", async () => {
  const toast = await region('<template data-type="toast"><div class="general"><p data-part="toast-message"></p></div></template><template data-type="error"><div class="err"><span data-part="toast-icon">!</span><p data-part="toast-message"></p></div></template>')
  toast('Bad', { type: 'error' })
  toast('Fine', { type: 'success' })
  const [bad, fine] = [...document.querySelectorAll('[data-part="toast"]')] as HTMLElement[]
  expect(bad!.classList.contains('err')).toBe(true)
  expect(bad!.querySelector('[data-part="toast-icon"]')!.textContent).toBe('!')
  expect(fine!.classList.contains('general')).toBe(true)
})

test('toast: the message is text, never markup; icon: false leaves the icon out', async () => {
  const toast = await region()
  toast('<img src=x onerror=alert(1)>', { type: 'info', icon: false })
  expect(item().querySelector('img')).toBeNull()
  expect(item().querySelector('[data-part="toast-message"]')!.textContent).toBe('<img src=x onerror=alert(1)>')
  expect(item().querySelector('[data-part="toast-icon"] svg')).toBeNull()
})

test('toast templates: one root element, which becomes the toast; a template with several roots is ignored', async () => {
  const warn = vi.spyOn(console, 'warn').mockImplementation(() => {})
  const toast = await region('<template data-type="toast"><p data-part="toast-message"></p><span>extra</span></template>')
  toast('Hi')
  expect(item().localName).toBe('div') // the default markup
  expect(item().querySelector('[data-part="toast-message"]')!.textContent).toBe('Hi')
  expect(warn).toHaveBeenCalled()
  warn.mockRestore()
})

/** A part as the page has it: its server HTML (inside its <cl-island>), attached by its client module. */
/** A part's server HTML for props, as the server sends it (before attach). */
async function rendered(name: string, props: Record<string, unknown>, slots?: Record<string, string>): Promise<string> {
  const source = readFileSync(resolve(import.meta.dirname, '../src', `${name}.tscl`), 'utf8')
  const server = compile(source, { file: `${name}.tscl`, target: 'server', clientUrl: `/${name}.js` }).code
    .replaceAll("'clarusjs/runtime/server'", `'${clarus('runtime/server.ts')}'`).replaceAll("'clarusjs/runtime'", `'${clarus('runtime/index.ts')}'`).replaceAll("'clarusjs/fetch'", `'${clarus('fetch/index.ts')}'`)
    .replace(/from '\.\/([\w-]+)\.ts'/g, (_, f) => `from '${href(resolve(import.meta.dirname, '../src', `${f}.ts`))}'`)
  mkdirSync(resolve(import.meta.dirname, '.tmp'), { recursive: true })
  const dir = mkdtempSync(resolve(import.meta.dirname, `.tmp/${name}-server-`))
  writeFileSync(resolve(dir, 'server.mjs'), server)
  const { render } = (await import(href(resolve(dir, 'server.mjs')))) as { render(p: object, s?: object): Promise<string> }
  return render(props, slots)
}

async function mounted(name: string, props: Record<string, unknown>, slots?: Record<string, string>, into: Element = document.body) {
  into.innerHTML = await rendered(name, props, slots)
  const { attach } = await client(name)
  const update = attach(into.querySelector('cl-island')!, props) as unknown as (p: object) => void
  return { update }
}

test('#715 review: number field steps on the native step grid: from the starting value without min, never past an admissible max', async () => {
  const input = () => document.querySelector('input')!
  const plus = () => document.querySelector<HTMLButtonElement>('[data-part="increment"]')!
  // No min: the grid counts from the starting value (1, 3, 5…), as the browser's does
  await mounted('number-field', { id: 'a', label: 'A', step: 2, value: 1 })
  plus().click()
  expect(input().value).toBe('3')
  expect(input().getAttribute('value')).toBe('1') // the step base the browser counts from (happy-dom's stepMismatch doesn't use it)
  // The highest step within max: 4 with max 5 (6 is past it), so + is off and nothing moves
  await mounted('number-field', { id: 'b', label: 'B', min: 0, max: 5, step: 2, value: 4 })
  expect(plus().disabled).toBe(true)
  plus().click()
  expect(input().value).toBe('4')
  await mounted('number-field', { id: 'c', label: 'C', min: 0, max: 0.6, step: 1, value: 0 })
  expect(plus().disabled).toBe(true)
  // …and to max itself when it's on the grid
  await mounted('number-field', { id: 'd', label: 'D', min: 0, max: 6, step: 2, value: 4 })
  plus().click()
  expect(input().value).toBe('6')
  // A step written with an exponent keeps its decimals
  await mounted('number-field', { id: 'e', label: 'E', min: 0, step: 1e-7, value: 0 })
  plus().click()
  expect(Number(input().value)).toBe(1e-7)
})

test('#715 review: checkbox group\'s "all" box is mixed from the moment it appears, not only on the next change', async () => {
  const items = '<label data-part="checkbox" data-checked=""><input type="checkbox" name="t" value="cheese" checked><span data-part="label">Cheese</span></label>'
    + '<label data-part="checkbox"><input type="checkbox" name="t" value="ham"><span data-part="label">Ham</span></label>'
  const props = { name: 't', label: 'Toppings', all: '', allValues: ['cheese', 'ham'], value: ['cheese'] }
  const { update } = await mounted('checkbox-group', props, { default: items })
  expect(document.querySelector('[data-all]')).toBeNull()
  update({ ...props, all: 'All toppings' })
  const box = document.querySelector<HTMLInputElement>('[data-all] > input')!
  expect(box.indeterminate).toBe(true)
  expect(box.checked).toBe(false)
})

test('#1242 checkbox: [indeterminate] shows mixed after hydration; a click checks it; the binding updates it', async () => {
  const mount = await mounted('checkbox', { label: 'All', indeterminate: true })
  // As a parent island sends them: its models follow the props it changed in p (#833)
  const update = (p: object) => { document.querySelector('cl-island')!.setAttribute('p', JSON.stringify(p)); mount.update(p) }
  const input = document.querySelector('input')!
  const label = () => document.querySelector('label')!.getAttribute('data-state')
  expect(input.indeterminate).toBe(true)
  expect(label()).toBe('indeterminate')
  input.click()
  expect([input.checked, input.indeterminate, label()]).toEqual([true, false, 'checked'])
  // The parent, bound two ways, now has every row checked; then one row is unchecked again: mixed
  update({ label: 'All', indeterminate: false, checked: true })
  update({ label: 'All', indeterminate: true, checked: false })
  expect([input.checked, input.indeterminate, label()]).toEqual([false, true, 'indeterminate'])
  update({ label: 'All', indeterminate: false, checked: false })
  expect([input.checked, input.indeterminate, label()]).toEqual([false, false, 'unchecked'])
})

test('#1217 OTP field: typing advances, typed on a filled box replaces it, Backspace goes back, arrows move, a paste fills every box', async () => {
  const done = vi.fn()
  await mounted('otp-field', { id: 'c', label: 'Code', length: 4 })
  document.querySelector('cl-island')!.addEventListener('cl:event', (e) => { const d = (e as CustomEvent).detail; if (d.name === 'complete') done(d.value) })
  const input = document.querySelector('input')!
  const active = () => [...document.querySelectorAll('[data-part="otp-cell"]')].findIndex((c) => c.hasAttribute('data-active'))
  const cells = () => [...document.querySelectorAll('[data-part="otp-cell"]')].map((c) => c.textContent).join('|')
  const type = (text: string, inputType = 'insertText') => {
    if (!input.dispatchEvent(new InputEvent('beforeinput', { inputType, data: text, bubbles: true, cancelable: true }))) return
    const [a, b] = [input.selectionStart!, input.selectionEnd!]
    input.value = input.value.slice(0, a) + text + input.value.slice(b)
    input.setSelectionRange(a + text.length, a + text.length)
    input.dispatchEvent(new InputEvent('input', { inputType, data: text, bubbles: true }))
  }
  const key = (k: string, move?: number) => {
    input.dispatchEvent(new KeyboardEvent('keydown', { key: k, bubbles: true }))
    if (move !== undefined) input.setSelectionRange(move, move)
    input.dispatchEvent(new KeyboardEvent('keyup', { key: k, bubbles: true }))
  }
  input.focus()
  input.dispatchEvent(new FocusEvent('focus'))
  expect(active()).toBe(0)
  type('1'); type('x'); type('2')
  expect([input.value, cells(), active()]).toEqual(['12', '1|2||', 2])
  key('ArrowLeft', 1) // the browser moves the caret: the active box follows it
  expect(active()).toBe(1)
  type('7') // on a filled box: replaces it, and moves on
  expect([input.value, active()]).toEqual(['17', 2])
  key('Backspace', 1)
  input.value = '1'; input.dispatchEvent(new InputEvent('input', { inputType: 'deleteContentBackward', bubbles: true }))
  expect([cells(), active()]).toEqual(['1|||', 1])
  input.select()
  type('48-29', 'insertFromPaste')
  expect([input.value, cells()]).toEqual(['4829', '4|8|2|9'])
  expect(done).toHaveBeenCalledWith('4829')
  expect(active()).toBe(3) // full: the last box, not past it
})

test('#1216 slider: a range\'s thumbs keep their gap and don\'t cross; a press on the track moves the nearer one; change on commit', async () => {
  const changes: unknown[] = []
  await mounted('slider', { id: 'p', label: 'Price', min: 0, max: 100, step: 10, gap: 20, range: [20, 60] })
  document.querySelector('cl-island')!.addEventListener('cl:event', (e) => { const d = (e as CustomEvent).detail; if (d.name === 'change') changes.push(d.value) })
  const root = document.querySelector<HTMLElement>('[data-part="slider-root"]')!
  const [a, b] = [...document.querySelectorAll('input')] as HTMLInputElement[]
  const move = (input: HTMLInputElement, v: number) => { input.value = String(v); input.dispatchEvent(new Event('input', { bubbles: true })) }
  move(a!, 70) // past the high thumb: stops a gap below it
  expect(a!.value).toBe('40')
  const ends = () => [root.style.getPropertyValue('--ui-slider-lo'), root.style.getPropertyValue('--ui-slider-hi')]
  expect(ends()).toEqual(['40.00%', '60.00%'])
  a!.dispatchEvent(new Event('change', { bubbles: true }))
  expect(changes).toEqual([[40, 60]])
  move(b!, 30)
  expect(b!.value).toBe('60')
  // A press on the track at 90%: nearer the high thumb, which goes there
  const track = document.querySelector<HTMLElement>('[data-part="slider-track"]')!
  track.getBoundingClientRect = () => ({ left: 0, width: 200, top: 0, height: 20, right: 200, bottom: 20, x: 0, y: 0, toJSON() {} })
  track.dispatchEvent(new PointerEvent('pointerdown', { clientX: 180, bubbles: true }))
  expect([a!.value, b!.value]).toEqual(['40', '90'])
  expect(changes.at(-1)).toEqual([40, 90])
  expect(document.activeElement).toBe(b)
  b!.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true })) // on a thumb: the browser drags it
  expect(root.hasAttribute('data-dragging')).toBe(true)
  track.dispatchEvent(new PointerEvent('pointerup', { bubbles: true }))
  expect(root.hasAttribute('data-dragging')).toBe(false)
})

test('#1216 slider: one thumb follows its input; the fill\'s end moves with it', async () => {
  await mounted('slider', { id: 'v', label: 'Volume', value: 30 })
  const input = document.querySelector('input')!
  input.value = '55'; input.dispatchEvent(new Event('input', { bubbles: true }))
  expect(document.querySelector<HTMLElement>('[data-part="slider-root"]')!.style.getPropertyValue('--ui-slider-hi')).toBe('55.00%')
})

test('combobox compose mode: your own <li> rows are wired in place (keys, picks, filter, the picked label); a chevron slot', async () => {
  const rows = '<li data-part="option" data-value="ada"><svg class="avatar"></svg> Ada</li>'
    + '<li data-part="option" data-value="bob" data-disabled>Bob</li>'
    + '<li data-part="option" data-value="cy" data-label="Cy">Cy <em>design</em></li>'
  const picked: string[] = []
  await mounted('combobox', { id: 'who', label: 'Assignee', options: [] }, { default: rows, chevron: '<svg class="chev"></svg>' })
  document.querySelector('cl-island')!.addEventListener('cl:event', (e) => { const v = (e as CustomEvent).detail.value?.value; if (v) picked.push(v) }) // (change) only, not (search)
  expect(document.querySelector('[data-part="combobox-chevron"] svg.chev')).not.toBeNull()
  const input = document.querySelector('input')!
  const ada = document.querySelector<HTMLElement>('[data-value="ada"]')!
  const press = (k: string) => input.dispatchEvent(new KeyboardEvent('keydown', { key: k, bubbles: true, cancelable: true }))
  input.focus()
  input.click()
  expect(input.getAttribute('aria-activedescendant')).toBe('who-ada')
  expect(ada.hasAttribute('data-highlighted')).toBe(true)
  press('ArrowDown') // past Bob
  expect(input.getAttribute('aria-activedescendant')).toBe('who-cy')
  press('Enter')
  expect(input.value).toBe('Cy')
  expect(picked).toEqual(['cy'])
  input.click()
  input.value = 'ad'
  input.dispatchEvent(new Event('input', { bubbles: true }))
  await new Promise((r) => setTimeout(r, 5))
  expect(document.querySelector<HTMLElement>('[data-value="cy"]')!.hidden).toBe(true)
  ada.click()
  expect(input.value).toBe('Ada')
  expect(document.querySelector('[data-value="ada"]')).toBe(ada) // never re-rendered
  expect(document.activeElement).toBe(input) // focus stayed in the field
})

test('#1245 combobox: a description is matched by the filter; disabled options are skipped by the keys and can\'t be picked', async () => {
  const options = [
    { value: 'ada', label: 'Ada', description: 'Compilers' },
    { value: 'bob', label: 'Bob', description: 'On leave', disabled: true },
    { value: 'cy', label: 'Cy', description: 'Design' },
  ]
  await mounted('combobox', { id: 'who', label: 'Assignee', options })
  const input = document.querySelector('input')!
  const press = (k: string) => input.dispatchEvent(new KeyboardEvent('keydown', { key: k, bubbles: true, cancelable: true }))
  const active = () => document.querySelector('[data-highlighted]')?.id
  input.click()
  expect(active()).toBe('who-ada')
  press('ArrowDown') // past Bob
  expect(active()).toBe('who-cy')
  press('ArrowUp')
  expect(active()).toBe('who-ada')
  press('End')
  expect(active()).toBe('who-cy')
  const bob = document.getElementById('who-bob')!
  expect([bob.getAttribute('aria-disabled'), bob.hasAttribute('data-disabled'), bob.getAttribute('aria-describedby')]).toEqual(['true', true, 'who-bob-description'])
  expect(document.getElementById('who-bob-description')!.textContent).toBe('On leave')
  bob.click()
  expect(input.getAttribute('aria-expanded')).toBe('true') // still open: nothing picked
  input.value = 'design'
  input.dispatchEvent(new Event('input', { bubbles: true }))
  await new Promise((r) => setTimeout(r, 5))
  expect([...document.querySelectorAll('[role="option"]')].map((o) => o.id)).toEqual(['who-cy'])
  press('Enter')
  expect(input.getAttribute('aria-expanded')).toBe('false')
  expect(input.value).toBe('Cy')
})

test('#1213 listbox: keys move past disabled options, typeahead jumps, Enter and Space pick; (select) can cancel', async () => {
  const options = [
    { value: 'a', label: 'Apple' }, { value: 'b', label: 'Banana', disabled: true }, { value: 'c', label: 'Cherry' }, { value: 'd', label: 'Cranberry' },
  ]
  const picks: unknown[] = []
  await mounted('listbox', { id: 'f', label: 'Fruit', options, multiple: true })
  const island = document.querySelector('cl-island')!
  island.addEventListener('cl:event', (e) => { const d = (e as CustomEvent).detail; picks.push(d.value); if (d.value.value === 'd') e.preventDefault() })
  const list = document.querySelector<HTMLElement>('[role="listbox"]')!
  const press = (k: string) => list.dispatchEvent(new KeyboardEvent('keydown', { key: k, bubbles: true, cancelable: true }))
  const active = () => list.getAttribute('aria-activedescendant')
  expect(active()).toBe('f-a')
  press('ArrowDown')
  expect(active()).toBe('f-c') // past Banana
  press(' ')
  expect(document.getElementById('f-c')!.getAttribute('aria-selected')).toBe('true')
  press('c') // the next option starting with c
  expect(active()).toBe('f-d')
  press('Enter') // cancelled by (select)
  expect(document.getElementById('f-d')!.getAttribute('aria-selected')).toBe('false')
  press('Home')
  expect(active()).toBe('f-a')
  document.getElementById('f-b')!.click() // disabled: nothing
  expect(picks).toEqual([{ value: 'c', selected: true }, { value: 'd', selected: true }])
  press('End'); press('ArrowDown')
  expect(active()).toBe('f-d')
})

test('#1213 listbox from an input: the input keeps focus, takes the keys and names the active option; the query filters', async () => {
  const options = [{ value: 'copy', label: 'Copy', description: 'To the clipboard' }, { value: 'cut', label: 'Cut' }, { value: 'paste', label: 'Paste' }]
  document.body.innerHTML = '<input id="q">'
  const holder = document.createElement('div')
  document.body.append(holder)
  const { update } = await mounted('listbox', { id: 'cmd', label: 'Commands', options, input: 'q' }, undefined, holder)
  const input = document.getElementById('q')!
  const press = (k: string) => input.dispatchEvent(new KeyboardEvent('keydown', { key: k, bubbles: true, cancelable: true }))
  expect(input.getAttribute('aria-controls')).toBe('cmd')
  expect(input.getAttribute('aria-activedescendant')).toBe('cmd-copy')
  press('ArrowDown')
  expect(input.getAttribute('aria-activedescendant')).toBe('cmd-cut')
  update({ id: 'cmd', label: 'Commands', options, input: 'q', query: 'clip' }) // matched in a description
  expect([...document.querySelectorAll('[role="option"]')].map((o) => o.id)).toEqual(['cmd-copy'])
  expect(input.getAttribute('aria-activedescendant')).toBe('cmd-copy')
  press('Enter')
  expect(document.getElementById('cmd-copy')!.getAttribute('aria-selected')).toBe('true')
})

test('listbox compose mode: your own rows (data-part="option" + data-value) are wired, never re-rendered; focus stays put', async () => {
  const rows = '<div data-part="listbox-group"><div data-part="listbox-group-label">Team</div>'
    + '<div data-part="option" data-value="ann"><img alt=""> Ann <button type="button">info</button></div>'
    + '<div data-part="option" data-value="bob" data-disabled>Bob</div>'
    + '<div data-part="option" data-value="cy">Cy<span data-part="option-description">On leave</span></div></div>'
  const { update } = await mounted('listbox', { id: 'p', label: 'People' }, { default: rows, empty: '<button type="button">Invite someone</button>' })
  const emptyBox = document.querySelector<HTMLElement>('[data-part="listbox-empty"]')!
  expect(emptyBox.hidden).toBe(true)
  const list = document.querySelector<HTMLElement>('[role="listbox"]')!
  const ann = list.querySelector<HTMLElement>('[data-value="ann"]')!
  const info = ann.querySelector('button')!
  info.focus()
  const press = (k: string) => list.dispatchEvent(new KeyboardEvent('keydown', { key: k, bubbles: true, cancelable: true }))
  expect(ann.id).toBe('p-ann')
  expect(ann.getAttribute('role')).toBe('option')
  expect(list.getAttribute('aria-activedescendant')).toBe('p-ann')
  expect(list.querySelector('[data-value="bob"]')!.getAttribute('aria-disabled')).toBe('true')
  const group = list.querySelector('[data-part="listbox-group"]')!
  expect(group.getAttribute('role')).toBe('group')
  expect(document.getElementById(group.getAttribute('aria-labelledby')!)!.textContent).toBe('Team')
  press('ArrowDown')
  expect(list.getAttribute('aria-activedescendant')).toBe('p-cy') // past Bob
  press('Enter')
  expect(list.querySelector('[data-value="cy"]')!.getAttribute('aria-selected')).toBe('true')
  ann.click()
  expect(ann.getAttribute('aria-selected')).toBe('true')
  expect(list.querySelector('[data-value="cy"]')!.getAttribute('aria-selected')).toBe('false')
  update({ id: 'p', label: 'People', query: 'leave' }) // filters by text, description included
  expect(ann.hidden).toBe(true)
  expect(list.querySelector<HTMLElement>('[data-value="cy"]')!.hidden).toBe(false)
  // the same nodes throughout, and the focused button inside a row kept focus
  expect(list.querySelector('[data-value="ann"]')).toBe(ann)
  expect(document.activeElement).toBe(info)
  update({ id: 'p', label: 'People', query: 'zzz' })
  expect((group as HTMLElement).hidden).toBe(true)
  expect(emptyBox.hidden).toBe(false) // the empty slot's content shows
  expect(emptyBox.querySelector('button')!.textContent).toBe('Invite someone')
})

test('#678 date field: typing fills segments and moves on; arrows step and wrap; the day stays in its month; Backspace empties', async () => {
  await mounted('date-field', { id: 'd', label: 'Date', name: 'd' })
  const seg = (t: string) => document.querySelector<HTMLElement>(`[data-segment="${t}"]`)!
  const hidden = () => document.querySelector<HTMLInputElement>('input[type="hidden"]')!.value
  const press = (t: string, k: string) => seg(t).dispatchEvent(new KeyboardEvent('keydown', { key: k, bubbles: true, cancelable: true }))
  seg('month').focus()
  press('month', '3') // can't take a second digit: done, on to the day
  expect(document.activeElement).toBe(seg('day'))
  press('day', '9')
  for (const k of '2024') press('year', k)
  expect(hidden()).toBe('2024-03-09')
  expect(seg('month').textContent).toBe('03')
  expect(seg('month').getAttribute('aria-valuetext')).toBe('March')
  // ↑ on December wraps to January
  for (let i = 0; i < 9; i++) press('month', 'ArrowUp')
  expect(seg('month').textContent).toBe('12')
  press('month', 'ArrowUp')
  expect(seg('month').textContent).toBe('01')
  // the 31st of January, then February (2024: a leap year): the 29th
  press('day', 'End')
  expect(seg('day').textContent).toBe('31')
  press('month', 'ArrowUp')
  expect(hidden()).toBe('2024-02-29')
  // Backspace empties a segment: no value until it's filled again
  press('year', 'Delete')
  expect(seg('year').textContent).toBe('yyyy')
  expect(hidden()).toBe('')
})

test('#679 time field: typing fills hour and minute, ↑ on AM/PM switches it, the value is 24-hour', async () => {
  await mounted('time-field', { id: 't', label: 'Time', name: 't' })
  const seg = (t: string) => document.querySelector<HTMLElement>(`[data-segment="${t}"]`)!
  const hidden = () => document.querySelector<HTMLInputElement>('input[type="hidden"]')!.value
  const press = (t: string, k: string) => seg(t).dispatchEvent(new KeyboardEvent('keydown', { key: k, bubbles: true, cancelable: true }))
  press('hour', '9') // can't be followed (12-hour clock): on to minutes
  expect(document.activeElement).toBe(seg('minute'))
  press('minute', '4'); press('minute', '5')
  press('dayPeriod', 'p')
  expect(hidden()).toBe('21:45')
  press('dayPeriod', 'ArrowUp')
  expect(seg('dayPeriod').textContent).toBe('AM')
  expect(hidden()).toBe('09:45')
  press('hour', 'End') // 12 AM is midnight
  expect(hidden()).toBe('00:45')
})

test('#680 autocomplete: typing filters the suggestions; ↓ and Enter take one; Escape closes; inline completion selects the rest', async () => {
  await mounted('autocomplete', { id: 'c', label: 'City', suggestions: ['Berlin', 'Bern', 'Bonn', 'Paris'] })
  const input = document.querySelector<HTMLInputElement>('input')!
  const list = document.querySelector<HTMLElement>('[role="listbox"]')!
  const type = (text: string) => { input.value = text; input.dispatchEvent(new InputEvent('input', { bubbles: true, inputType: 'insertText', data: text.slice(-1) })) }
  const press = (k: string) => input.dispatchEvent(new KeyboardEvent('keydown', { key: k, bubbles: true, cancelable: true }))
  const options = () => [...list.querySelectorAll('[role="option"]')].map((o) => o.textContent)
  type('be')
  expect(list.hidden).toBe(false)
  expect(input.getAttribute('aria-expanded')).toBe('true')
  expect(options()).toEqual(['Berlin', 'Bern'])
  press('ArrowDown'); press('ArrowDown')
  expect(input.getAttribute('aria-activedescendant')).toBe(list.querySelectorAll('[role="option"]')[1]!.id)
  press('Enter')
  expect(input.value).toBe('Bern')
  expect(list.hidden).toBe(true)
  type('Pa')
  press('Escape')
  expect(list.hidden).toBe(true)
  expect(input.value).toBe('Pa') // free text: what's typed stays
})

test('#680 autocomplete [inline]: the first suggestion starting with what\'s typed fills in, the rest selected', async () => {
  await mounted('autocomplete', { id: 'c', label: 'City', inline: true, suggestions: ['Berlin', 'Bern'] })
  const input = document.querySelector<HTMLInputElement>('input')!
  input.value = 'Ber'
  input.dispatchEvent(new InputEvent('input', { bubbles: true, inputType: 'insertText', data: 'r' }))
  expect(input.value).toBe('Berlin')
  expect([input.selectionStart, input.selectionEnd]).toEqual([3, 6])
  // Deleting doesn't complete again
  input.value = 'Be'
  input.dispatchEvent(new InputEvent('input', { bubbles: true, inputType: 'deleteContentBackward' }))
  expect(input.value).toBe('Be')
})

test('#685 sortable list: the keyboard moves an item; [value] follows the new order', async () => {
  await mounted('sortable-list', { label: 'Steps', value: ['one', 'two', 'three'] })
  const item = (v: string) => document.querySelector<HTMLElement>(`[data-drag="${v}"]`)!
  const press = (el: Element, k: string) => el.dispatchEvent(new KeyboardEvent('keydown', { key: k, bubbles: true, cancelable: true }))
  press(item('one'), ' ')
  press(item('one'), 'ArrowDown')
  press(item('one'), 'ArrowDown')
  press(item('one'), ' ')
  await new Promise((r) => setTimeout(r))
  expect([...document.querySelectorAll('[data-drag]')].map((e) => e.getAttribute('data-drag'))).toEqual(['two', 'three', 'one'])
})

test('review: sortable list: an item added during a keyboard pick-up leaves one Tab stop, the picked-up item, after Escape', async () => {
  await mounted('sortable-list', { label: 'Steps', value: ['one', 'two', 'three'] })
  const item = (v: string) => document.querySelector<HTMLElement>(`[data-drag="${v}"]`)!
  const press = (el: Element, k: string) => el.dispatchEvent(new KeyboardEvent('keydown', { key: k, bubbles: true, cancelable: true }))
  const wait = () => new Promise((r) => setTimeout(r))
  item('two').focus()
  press(item('two'), ' ')
  // the bound list grows meanwhile (a @for adds a row): roving focus settles again without the picked-up item
  const added = document.createElement('li')
  added.dataset.drag = 'four'
  item('three').after(added)
  await wait()
  press(item('two'), 'Escape')
  await wait()
  const stops = [...document.querySelectorAll<HTMLElement>('[data-drag]')].filter((e) => e.tabIndex === 0).map((e) => e.dataset.drag)
  expect(stops).toEqual(['two'])
})

test('#686 toast: swiped sideways, it is dismissed', async () => {
  const { toast, clearToasts } = await import('../src/toast.ts')
  clearToasts()
  const { attach } = await client('toast-region')
  document.body.innerHTML = regionHtml
  attach(document.querySelector('cl-island')!, {})
  toast('Swipe me')
  const item = document.querySelector('[data-part="toast"]') as HTMLElement
  expect(item.dataset.swipe).toBe('x')
  const p = (type: string, x: number, t: number) => {
    const e = new PointerEvent(type, { clientX: x, bubbles: true, pointerId: 1 })
    Object.defineProperty(e, 'timeStamp', { value: t })
    item.dispatchEvent(e)
  }
  p('pointerdown', 0, 0)
  p('pointermove', 30, 20)
  p('pointerup', 60, 40)
  expect(shown()).toEqual([])
})

test('#689 date field and time field, right to left: ← moves to the next segment, → back', async () => {
  for (const name of ['date-field', 'time-field']) {
    await mounted(name, { id: 'f', label: 'When' })
    document.body.setAttribute('dir', 'rtl')
    const segs = [...document.querySelectorAll<HTMLElement>('[role="spinbutton"]')]
    segs[0]!.focus()
    segs[0]!.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowLeft', bubbles: true, cancelable: true }))
    expect(document.activeElement, name).toBe(segs[1])
    segs[1]!.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true, cancelable: true }))
    expect(document.activeElement, name).toBe(segs[0])
    document.body.removeAttribute('dir')
  }
})

test('#691 form errors: a link focuses its field', async () => {
  await mounted('form-errors', { errors: [{ path: 'email', message: 'Enter an email' }], ids: { email: 'acct-email' } })
  document.body.insertAdjacentHTML('beforeend', '<input id="acct-email" />')
  ;(document.querySelector('[data-part="form-errors"] a') as HTMLElement).click()
  expect(document.activeElement?.id).toBe('acct-email')
})

test('#1762 form errors: a link to a field\'s message box focuses the field that box describes', async () => {
  await mounted('form-errors', { errors: [{ path: 'email', message: 'Enter an email', id: 'email-box' }] })
  document.body.insertAdjacentHTML('beforeend', '<label>Email <input id="the-email" aria-describedby="hint email-box" /></label><small id="email-box" data-cl-message>Enter an email</small>')
  ;(document.querySelector('[data-part="form-errors"] a') as HTMLElement).click()
  expect(document.activeElement?.id).toBe('the-email')
})

test('#771 toast: unfilled slots (only slot markers in each template) use the default design without a warning', async () => {
  const { toast, clearToasts } = await import('../src/toast.ts')
  clearToasts()
  const { attach } = await client('toast-region')
  const templates = (fill: Record<string, string> = {}) => ['toast', 'success', 'error', 'info', 'warning']
    .map((t) => `<template data-type="${t}"><!--[s-->${fill[t] ?? ''}<!--]s--></template>`).join('')
  const region = (fill?: Record<string, string>) => `<cl-island c="toast-region"><section aria-label="Notifications" data-part="toast-region" data-cl-u="0">${templates(fill)}<div aria-live="polite" data-part="toast-list"></div></section></cl-island>`
  const warn = vi.spyOn(console, 'warn').mockImplementation(() => {})
  document.body.innerHTML = region()
  attach(document.querySelector('cl-island')!, {})
  toast('Saved', { type: 'success' })
  toast('Note')
  expect(shown()).toEqual(['Saved', 'Note'])
  expect(warn).not.toHaveBeenCalled()
  // A template with two roots is still a mistake worth a warning.
  clearToasts()
  document.body.innerHTML = region({ error: '<p>a</p><p>b</p>' })
  attach(document.querySelector('cl-island')!, {})
  toast('Failed', { type: 'error' })
  expect(warn).toHaveBeenCalledWith(expect.stringMatching(/the error template needs one root element/))
  warn.mockRestore()
})

test('#1244 file drop: dropped files are checked (type, size, count); the rest are refused with a reason; the input holds the list', async () => {
  const events: { name: string; value: unknown }[] = []
  await mounted('file-drop', { id: 'up', accept: 'image/*,.pdf', maxSize: 10, maxFiles: 2 })
  document.querySelector('cl-island')!.addEventListener('cl:event', (e) => events.push((e as CustomEvent).detail))
  const root = document.querySelector<HTMLElement>('[data-part="file-drop-root"]')!
  const input = document.querySelector<HTMLInputElement>('input[type="file"]')!
  const file = (name: string, type: string, bytes = 1) => new File(['x'.repeat(bytes)], name, { type })
  const drop = (...files: File[]) => {
    const dataTransfer = new DataTransfer()
    for (const f of files) dataTransfer.items.add(f)
    const over = new Event('dragover', { bubbles: true, cancelable: true })
    root.dispatchEvent(over)
    expect(over.defaultPrevented).toBe(true)
    const ev = Object.assign(new Event('drop', { bubbles: true, cancelable: true }), { dataTransfer })
    root.dispatchEvent(ev)
  }
  root.dispatchEvent(new Event('dragover', { bubbles: true, cancelable: true }))
  expect(root.hasAttribute('data-dragging')).toBe(true)
  drop(file('a.png', 'image/png'), file('notes.txt', 'text/plain'), file('big.pdf', 'application/pdf', 50), file('b.PDF', ''), file('c.png', 'image/png'))
  expect(root.hasAttribute('data-dragging')).toBe(false)
  const names = () => [...document.querySelectorAll('[data-part="file-name"]')].map((n) => n.textContent)
  expect(names()).toEqual(['a.png', 'b.PDF'])
  expect([...input.files!].map((f) => f.name)).toEqual(['a.png', 'b.PDF'])
  const reject = events.find((e) => e.name === 'reject')!.value as { file: File; reason: string }[]
  expect(reject.map((r) => `${r.file.name}:${r.reason}`)).toEqual(['notes.txt:type', 'big.pdf:size', 'c.png:count'])
  expect(root.hasAttribute('data-invalid')).toBe(true)
  // Remove: out of the list and the input; the focus goes back to the input
  document.querySelector<HTMLButtonElement>('[aria-label="Remove a.png"]')!.click()
  expect(names()).toEqual(['b.PDF'])
  expect([...input.files!].map((f) => f.name)).toEqual(['b.PDF'])
  expect(document.activeElement).toBe(input)
  expect(root.hasAttribute('data-invalid')).toBe(false)
  expect((events.at(-1)!.value as File[]).map((f) => f.name)).toEqual(['b.PDF'])
})

test('#1244 file drop: picking adds to the list (one file, without multiple, replaces it); disabled takes none', async () => {
  await mounted('file-drop', { id: 'one', multiple: false })
  const input = document.querySelector<HTMLInputElement>('input[type="file"]')!
  const pick = (...files: File[]) => {
    const t = new DataTransfer()
    for (const f of files) t.items.add(f)
    input.files = t.files
    input.dispatchEvent(new Event('change', { bubbles: true }))
  }
  pick(new File(['x'], 'a.txt'))
  pick(new File(['x'], 'b.txt'))
  expect([...input.files!].map((f) => f.name)).toEqual(['b.txt'])
  await mounted('file-drop', { id: 'off', disabled: true })
  const root = document.querySelector<HTMLElement>('[data-part="file-drop-root"]')!
  expect(root.hasAttribute('data-disabled')).toBe(true)
  const t = new DataTransfer()
  t.items.add(new File(['x'], 'a.txt'))
  root.dispatchEvent(Object.assign(new Event('drop', { bubbles: true, cancelable: true }), { dataTransfer: t }))
  expect(document.querySelector('[data-part="file-list"]')).toBeNull()
})

test('#1244 file drop: the file and remove slots\' icons go in each listed file (an island\'s slots stay out of its loop); without them, empty (CSS draws the extension and ×)', async () => {
  const pick = (input: HTMLInputElement, ...files: File[]) => {
    const t = new DataTransfer()
    for (const f of files) t.items.add(f)
    input.files = t.files
    input.dispatchEvent(new Event('change', { bubbles: true }))
  }
  await mounted('file-drop', { id: 'i' }, { file: '<svg data-icon="file"></svg>', remove: '<svg data-icon="x"></svg>' })
  pick(document.querySelector('input')!, new File(['x'], 'notes.txt'), new File(['x'], 'b.txt'))
  const previews = [...document.querySelectorAll('[data-part="file-preview"]')]
  expect(previews.map((p) => [p.getAttribute('data-ext'), p.innerHTML])).toEqual([['txt', '<svg data-icon="file"></svg>'], ['txt', '<svg data-icon="file"></svg>']])
  expect([...document.querySelectorAll('[data-part="file-remove"]')].map((b) => b.innerHTML)).toEqual(['<svg data-icon="x"></svg>', '<svg data-icon="x"></svg>'])
  document.querySelector<HTMLButtonElement>('[aria-label="Remove notes.txt"]')!.click() // the list re-renders: the rest keep theirs
  expect(document.querySelector('[data-part="file-remove"]')!.innerHTML).toBe('<svg data-icon="x"></svg>')
  await mounted('file-drop', { id: 'n' })
  pick(document.querySelector('input')!, new File(['x'], 'notes.txt'))
  expect(document.querySelector('[data-part="file-preview"]')!.innerHTML).toBe('')
  expect(document.querySelector('[data-part="file-remove"]')!.innerHTML).toBe('') // ui.css draws its ×
})

test('#1243 accordion: ↓ ↑ move between its own headers (wrapping), Home and End to the ends; disabled and nested ones skipped', async () => {
  const item = (t: string, extra = '') => `<details data-part="accordion-item"${extra}><summary data-part="trigger"${extra ? ' aria-disabled="true" tabindex="-1"' : ''}>${t}</summary><div data-part="panel">p</div></details>`
  const nested = '<div data-part="accordion">' + item('N1') + '</div>'
  await mounted('accordion', {}, { default: item('A') + item('B', ' data-disabled') + item('C').replace('<div data-part="panel">p</div>', `<div data-part="panel">${nested}</div>`) + item('D') })
  const h = (t: string) => [...document.querySelectorAll<HTMLElement>('summary')].find((s) => s.textContent === t)!
  const press = (k: string) => document.activeElement!.dispatchEvent(new KeyboardEvent('keydown', { key: k, bubbles: true, cancelable: true }))
  h('A').focus()
  press('ArrowDown'); expect(document.activeElement).toBe(h('C')) // B disabled
  press('ArrowDown'); expect(document.activeElement).toBe(h('D')) // N1 is the nested accordion's
  press('ArrowDown'); expect(document.activeElement).toBe(h('A')) // wraps
  press('ArrowUp'); expect(document.activeElement).toBe(h('D'))
  press('Home'); expect(document.activeElement).toBe(h('A'))
  press('End'); expect(document.activeElement).toBe(h('D'))
})

/** happy-dom has no popover API: a stand-in with its toggle event and :popover-open, for one test. */
function popovers() {
  const open = new WeakSet<Element>()
  const toggled = (el: Element, newState: string) => el.dispatchEvent(Object.assign(new Event('toggle'), { newState }))
  const proto = HTMLElement.prototype as unknown as Record<string, unknown>
  const matches = Element.prototype.matches
  // As the browser does: beforetoggle, then autofocus moves focus in, then the toggle event
  proto.showPopover = function (this: HTMLElement) {
    if (open.has(this)) return
    this.dispatchEvent(Object.assign(new Event('beforetoggle'), { newState: 'open', oldState: 'closed' }))
    open.add(this)
    this.querySelector<HTMLElement>('[autofocus]')?.focus()
    toggled(this, 'open')
  }
  proto.hidePopover = function (this: HTMLElement) {
    if (!open.has(this)) return
    for (const inner of this.querySelectorAll<HTMLElement>('[popover]')) inner.hidePopover()
    open.delete(this); toggled(this, 'closed')
  }
  Element.prototype.matches = function (this: Element, s: string) { return s === ':popover-open' ? open.has(this) : matches.call(this, s) } as typeof matches
  onTestFinished(() => { Element.prototype.matches = matches; delete proto.showPopover; delete proto.hidePopover })
}

test('#863 menu: a chosen item closes the menu before (select) runs (a dialog it opens returns focus to the trigger); a cancelled one opens it again, its submenu too, on the item', async () => {
  popovers()
  const { attach } = await client('menu')
  document.body.innerHTML = '<cl-island c="menu"><div data-part="menu" data-cl-u="0"><button aria-haspopup="menu" popovertarget="f-list">File</button>'
    + '<div id="f-list" role="menu" popover="auto"><button role="menuitem" data-value="rename" tabindex="-1">Rename</button>'
    + '<div data-part="menu-sub"><button role="menuitem" aria-haspopup="menu" popovertarget="s-list" tabindex="-1">Share</button>'
    + '<div id="s-list" role="menu" popover="auto"><button role="menuitem" data-value="link" tabindex="-1">Link</button></div></div>'
    + '</div></div></cl-island>'
  const list = document.getElementById('f-list')!
  const sub = document.getElementById('s-list')!
  const seen: { value: string; open: boolean; focus?: Element | null }[] = []
  document.querySelector('cl-island')!.addEventListener('cl:event', (e) => {
    const d = (e as CustomEvent).detail
    seen.push({ value: d.value, open: list.matches(':popover-open'), focus: document.activeElement })
    if (d.value === 'link') e.preventDefault() // $info.cancel()
  })
  attach(document.querySelector('cl-island')!, { id: 'f' })
  byText('File').focus()
  list.showPopover()
  byText('Rename').focus()
  byText('Rename').click()
  // Closed first, focus back on the trigger when it runs: the stand-in gives focus back to nothing, as the browser does
  // for a menu opened inside another popover
  expect(seen).toEqual([{ value: 'rename', open: false, focus: byText('File') }])
  expect(list.matches(':popover-open')).toBe(false)
  list.showPopover()
  sub.showPopover()
  byText('Link').click()
  expect(seen[1]).toMatchObject({ value: 'link', open: false })
  expect(list.matches(':popover-open')).toBe(true) // cancelled: open again, as it was
  expect(sub.matches(':popover-open')).toBe(true)
  expect(document.activeElement).toBe(byText('Link'))
})

test('context menu: an item with autofocus takes focus as it opens, and focus still goes back where it was before (select) runs', async () => {
  popovers()
  const { attach } = await client('context-menu')
  document.body.innerHTML = '<cl-island c="context-menu"><div data-part="context-menu" data-cl-u="0"><p tabindex="0">report.pdf</p>'
    + '<div id="c-list" role="menu" popover="auto"><button role="menuitem" data-value="open" tabindex="-1" autofocus>Open</button></div></div></cl-island>'
  const file = document.querySelector('p')!
  const seen: (Element | null)[] = []
  document.querySelector('cl-island')!.addEventListener('cl:event', () => seen.push(document.activeElement))
  attach(document.querySelector('cl-island')!, { id: 'c' })
  file.focus()
  file.dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, cancelable: true }))
  expect(document.activeElement).toBe(byText('Open'))
  byText('Open').click()
  expect(seen).toEqual([file])
})

test('#1241 menu: arrows pass separators, labels and a submenu\'s items; → opens a submenu on its first item, ← closes it back on its trigger; checkbox and radio items keep it open, a plain one closes it', async () => {
  popovers()
  const { attach } = await client('menu')
  document.body.innerHTML = '<cl-island c="menu"><div data-part="menu" data-cl-u="0"><button aria-haspopup="menu" popovertarget="v-list">View</button>'
    + '<div id="v-list" role="menu" popover="auto">'
    + '<button role="menuitemcheckbox" aria-checked="false" tabindex="-1">Sidebar</button>'
    + '<div role="separator"></div><div data-part="menu-label">Sort</div>'
    + '<div role="group"><button role="menuitemradio" aria-checked="true" data-value="name" tabindex="-1">Name</button></div>'
    + '<div data-part="menu-sub"><button role="menuitem" aria-haspopup="menu" popovertarget="z-list" tabindex="-1">Zoom</button>'
    + '<div id="z-list" role="menu" popover="auto"><button role="menuitem" data-value="in" tabindex="-1">Zoom in</button></div></div>'
    + '<button role="menuitem" data-value="quit" tabindex="-1">Quit</button>'
    + '</div></div></cl-island>'
  const selected: string[] = []
  document.querySelector('cl-island')!.addEventListener('cl:event', (e) => { const d = (e as CustomEvent).detail; if (d.name === 'select') selected.push(d.value) })
  attach(document.querySelector('cl-island')!, { id: 'v' })
  const list = document.getElementById('v-list')!
  const sub = document.getElementById('z-list')!
  expect(byText('Sidebar').dataset.menu).toBe('v') // named for its list's keys
  expect(byText('Zoom in').dataset.menu).toBe('z')
  list.showPopover()
  byText('Sidebar').focus()
  key(byText('Sidebar'), 'ArrowDown'); expect(document.activeElement).toBe(byText('Name'))
  key(byText('Name'), 'ArrowDown'); expect(document.activeElement).toBe(byText('Zoom'))
  key(byText('Zoom'), 'ArrowDown'); expect(document.activeElement).toBe(byText('Quit')) // not the submenu's item
  key(byText('Quit'), 'ArrowUp')
  key(byText('Zoom'), 'ArrowRight')
  expect(sub.matches(':popover-open')).toBe(true)
  expect(byText('Zoom').getAttribute('aria-expanded')).toBe('true')
  expect(document.activeElement).toBe(byText('Zoom in'))
  key(byText('Zoom in'), 'ArrowLeft')
  expect(sub.matches(':popover-open')).toBe(false)
  expect(document.activeElement).toBe(byText('Zoom'))
  byText('Sidebar').click()
  byText('Name').click()
  expect(list.matches(':popover-open')).toBe(true) // checkbox and radio items keep it open
  byText('Quit').click()
  expect(selected).toEqual(['quit'])
  expect(list.matches(':popover-open')).toBe(false)
})

test('#1241 menu checkbox item and radio group: [(checked)] toggles aria-checked; one radio item checked at a time', async () => {
  await mounted('menu-checkbox-item', { checked: false }, { default: 'Sidebar' })
  const box = document.querySelector<HTMLElement>('[role="menuitemcheckbox"]')!
  box.click()
  expect([box.getAttribute('aria-checked'), box.dataset.state]).toEqual(['true', 'checked'])
  box.click()
  expect(box.getAttribute('aria-checked')).toBe('false')
  await mounted('menu-radio-group', { value: 'a' }, { default: '<button role="menuitemradio" aria-checked="true" data-value="a">A</button><button role="menuitemradio" aria-checked="false" data-value="b">B</button>' })
  const [a, b] = [...document.querySelectorAll<HTMLElement>('[role="menuitemradio"]')]
  b!.click()
  expect([a!.getAttribute('aria-checked'), b!.getAttribute('aria-checked'), b!.dataset.state]).toEqual(['false', 'true', 'checked'])
})

/** A part's server HTML for props (its island), for attach() to wire. */
async function serverHtml(name: string, props: object): Promise<string> {
  const source = readFileSync(resolve(import.meta.dirname, '../src', `${name}.tscl`), 'utf8')
  const code = compile(source, { file: `${name}.tscl`, target: 'server', clientUrl: '/x.js' }).code
    .replaceAll("'clarusjs/runtime/server'", `'${clarus('runtime/server.ts')}'`).replaceAll("'clarusjs/runtime'", `'${clarus('runtime/index.ts')}'`)
  mkdirSync(resolve(import.meta.dirname, '.tmp'), { recursive: true })
  const dir = mkdtempSync(resolve(import.meta.dirname, `.tmp/${name}-server-`))
  writeFileSync(resolve(dir, 'part.mjs'), code)
  const { render } = (await import(href(resolve(dir, 'part.mjs')))) as { render(props: object): string }
  return render(props) // its <cl-island> included
}

test('#1254: a switch asks before it changes: (request) gets the wanted value, and a veto keeps it as it was', async () => {
  const { attach } = await client('switch')
  const props = { label: 'Production', checked: false }
  document.body.innerHTML = await serverHtml('switch', props)
  attach(document.querySelector('cl-island')!, props)
  const input = document.querySelector('input')!
  const asked: unknown[] = []
  let veto = true
  const on = (event: Event) => {
    const { name, value } = (event as CustomEvent).detail
    if (name !== 'request') return
    asked.push(value)
    if (veto) event.preventDefault()
  }
  document.addEventListener('cl:event', on)
  onTestFinished(() => document.removeEventListener('cl:event', on))
  input.click()
  expect(asked).toEqual([true])
  expect(input.checked).toBe(false) // the app saves, then sets [checked]
  expect(document.querySelector('label')!.hasAttribute('data-checked')).toBe(false)
  veto = false
  input.click()
  expect(asked).toEqual([true, true])
  expect(input.checked).toBe(true) // not vetoed: it changes, as before
  expect(document.querySelector('label')!.hasAttribute('data-checked')).toBe(true)
})

test('#1254: a pending switch is busy, ignores presses and keeps focus (it isn\'t disabled)', async () => {
  const html = await serverHtml('switch', { label: 'Production', checked: true, pending: true })
  expect(html).toMatch(/<label data-part="switch" data-checked="" data-pending=""[ >]/)
  expect(html).toMatch(/<input type="checkbox" role="switch" aria-busy="true"[ >]/)
  const { attach } = await client('switch')
  document.body.innerHTML = html
  attach(document.querySelector('cl-island')!, { label: 'Production', checked: true, pending: true })
  const input = document.querySelector('input')!
  const asked: unknown[] = []
  const on = (event: Event) => { asked.push((event as CustomEvent).detail.value) }
  document.addEventListener('cl:event', on)
  onTestFinished(() => document.removeEventListener('cl:event', on))
  input.focus()
  input.click()
  expect(input.checked).toBe(true)
  expect(asked).toEqual([])
  expect(input.disabled).toBe(false)
  expect(document.activeElement).toBe(input)
})

test('#1777 review: a press the parent cancels while setting the value itself ends with the switch showing that value', async () => {
  const mount = await mounted('switch', { label: 'Production', checked: false })
  const update = (p: object) => { document.querySelector('cl-island')!.setAttribute('p', JSON.stringify(p)); mount.update(p) }
  const input = document.querySelector('input')!
  const on = (event: Event) => {
    if ((event as CustomEvent).detail.name !== 'request') return
    update({ label: 'Production', checked: true }) // the parent's handler sets [checked] ...
    event.preventDefault() // ... and cancels the press in the same handler
  }
  document.addEventListener('cl:event', on)
  onTestFinished(() => document.removeEventListener('cl:event', on))
  input.click()
  await new Promise((r) => setTimeout(r))
  expect(input.checked).toBe(true)
  expect(document.querySelector('label')!.hasAttribute('data-checked')).toBe(true)
})

test('#1253 field: clicking a prefix or suffix that is text focuses the control; a suffix button keeps its click', async () => {
  const source = readFileSync(resolve(import.meta.dirname, '../src/field.tscl'), 'utf8')
  const server = compile(source, { file: 'field.tscl', target: 'server', clientUrl: '/field.js' }).code.replaceAll("'clarusjs/runtime/server'", `'${clarus('runtime/server.ts')}'`)
  mkdirSync(resolve(import.meta.dirname, '.tmp'), { recursive: true })
  const dir = mkdtempSync(resolve(import.meta.dirname, '.tmp/field-server-'))
  writeFileSync(resolve(dir, 'server.mjs'), server)
  const { render } = await import(href(resolve(dir, 'server.mjs')))
  const props = { id: 'pw', label: 'Password' }
  document.body.innerHTML = await render(props, { prefix: '<span id="pre">🔒</span>', suffix: '<button type="button" id="show">Show</button>' }) // its own <cl-island>
  const { attach } = await client('field')
  attach(document.querySelector('cl-island')!, props)
  const input = document.getElementById('pw')!
  document.getElementById('pre')!.click()
  expect(document.activeElement).toBe(input)
  input.blur()
  const show = document.getElementById('show')!
  show.focus()
  show.click()
  expect(document.activeElement).toBe(show)
})

test('#1257 toast: a loading toast never times out; updateToast changes its text, type and action in place (focus kept) and starts its timer', async () => {
  const { toast, updateToast, clearToasts } = await import('../src/toast.ts')
  clearToasts()
  vi.useFakeTimers()
  onTestFinished(() => { vi.useRealTimers() })
  const { attach } = await client('toast-region')
  document.body.innerHTML = regionHtml
  attach(document.querySelector('cl-island')!, {})
  const id = toast('Exporting…', { type: 'loading' })
  const item = document.querySelector('[data-part="toast"]') as HTMLElement
  expect(item.dataset.type).toBe('loading')
  expect(item.querySelector('[data-part="toast-kind"]')!.textContent).toBe('Loading:')
  expect(item.querySelector('[data-part="toast-action"]')).toBe(null)
  vi.advanceTimersByTime(60_000)
  expect(shown()).toEqual(['Exporting…'])
  item.focus()
  let got = 0
  updateToast(id, { message: 'Export ready', type: 'success', action: { label: 'Download', onClick: () => got++ } })
  expect(document.querySelector('[data-part="toast"]')).toBe(item) // the same element
  expect(document.activeElement).toBe(item)
  expect(item.dataset.type).toBe('success')
  expect(item.querySelector('[data-part="toast-kind"]')!.textContent).toBe('Success:')
  expect(shown()).toEqual(['Export ready'])
  byText('Download').click()
  expect(got).toBe(1)
  expect(shown()).toEqual([])
  // a loading toast updated with no action gets the usual 5 s, once the pointer and focus are away
  const other = toast('Syncing…', { type: 'loading' })
  updateToast(other, { message: 'Synced', type: 'success' })
  vi.advanceTimersByTime(5100)
  expect(shown()).toEqual([])
})

test('#1257 toast.promise: loading, then success or error from the promise', async () => {
  const { toast, toasts, clearToasts } = await import('../src/toast.ts')
  clearToasts()
  const ok = toast.promise(Promise.resolve(3), { loading: 'Exporting…', success: (n) => `Exported ${n}`, error: 'Failed' })
  expect(toasts().map((t) => [t.message, t.type])).toEqual([['Exporting…', 'loading']])
  await ok
  expect(toasts().map((t) => [t.message, t.type])).toEqual([['Exported 3', 'success']])
  clearToasts()
  await toast.promise(Promise.reject(new Error('disk full')), { loading: 'Saving…', success: 'Saved', error: (e) => `Failed: ${(e as Error).message}` }).catch(() => {})
  expect(toasts().map((t) => [t.message, t.type])).toEqual([['Failed: disk full', 'error']])
})

test('#1257 createToaster(name): its own queue, shown only by <toast-region toaster="name">', async () => {
  const { toast, clearToasts, createToaster } = await import('../src/toast.ts')
  clearToasts()
  const panel = createToaster('panel')
  panel.clear()
  const { attach } = await client('toast-region')
  document.body.innerHTML = regionHtml + regionHtml
  const [main, side] = [...document.querySelectorAll('cl-island')]
  attach(main!, {})
  attach(side!, { toaster: 'panel' })
  toast('Everywhere')
  panel.toast('In the panel')
  const texts = (r: Element) => [...r.querySelectorAll('[data-part="toast-message"]')].map((m) => m.textContent)
  expect(texts(main!)).toEqual(['Everywhere'])
  expect(texts(side!)).toEqual(['In the panel'])
  expect(createToaster('panel').toasts().map((t) => t.message)).toEqual(['In the panel']) // the same queue by name
})

// #1829: the keys move the highlight, and the list scrolls to keep it in sight (listbox does the same)
test('#1829 combobox: the highlighted option is scrolled into view as the keys move it, and when the list opens on a pick', async () => {
  const options = [...'ABCDEFGHIJ'].map((l) => ({ value: l, label: `Letter ${l}` }))
  const seen: string[] = []
  const was = HTMLElement.prototype.scrollIntoView
  HTMLElement.prototype.scrollIntoView = function (this: HTMLElement) { seen.push(this.id) }
  onTestFinished(() => { HTMLElement.prototype.scrollIntoView = was })
  await mounted('combobox', { id: 'l', label: 'Letter', options, value: 'H' })
  const input = document.querySelector('input')!
  const press = async (k: string) => { input.dispatchEvent(new KeyboardEvent('keydown', { key: k, bubbles: true, cancelable: true })); await new Promise((r) => setTimeout(r, 5)) }
  input.click() // opens on the pick, H
  await new Promise((r) => setTimeout(r, 5))
  expect(seen.at(-1)).toBe('l-H')
  await press('ArrowDown')
  expect(seen.at(-1)).toBe('l-I')
  await press('End')
  expect(seen.at(-1)).toBe('l-J')
  await press('Home')
  expect(seen.at(-1)).toBe('l-A')
})

// #1830: with a name, the pick (or each pick) goes with a form, as chip-input's do; without one, nothing is added
test('#1830 combobox: [name] sends the pick with a form, one value per pick with multiple', async () => {
  const options = [{ value: 'a', label: 'A' }, { value: 'b', label: 'B' }]
  await mounted('combobox', { id: 'one', label: 'One', options, name: 'letter', value: 'b' })
  const hidden = () => [...document.querySelectorAll<HTMLInputElement>('input[type="hidden"]')].map((i) => `${i.name}=${i.value}`)
  expect(hidden()).toEqual(['letter=b'])
  document.getElementById('one-a')!.click()
  await new Promise((r) => setTimeout(r, 5))
  expect(hidden()).toEqual(['letter=a'])
  await mounted('combobox', { id: 'many', label: 'Many', options, multiple: true, name: 'tag', values: ['a', 'b'] })
  expect(hidden()).toEqual(['tag=a', 'tag=b'])
  await mounted('combobox', { id: 'none', label: 'None', options, value: 'a' })
  expect(hidden()).toEqual([])
  // Off until it attaches (review; the server's HTML: combobox-server.test.ts): on once it has
  await mounted('combobox', { id: 'one', label: 'One', options, name: 'letter', value: 'b' })
  expect(document.querySelector<HTMLInputElement>('input[type="hidden"]')!.disabled).toBe(false)
})
