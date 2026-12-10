// @vitest-environment happy-dom
// #844 item 3 (#845 N2): a stateless child component inside an island is patched in place when the island updates,
// not removed and inserted again, so focus, typed text and an open <details> survive.
import { afterEach, expect, test } from 'vitest'
import { compile } from '../../src/compiler/index.ts'
import { attachAll } from '../../src/runtime/loader.ts'
import { importCode } from '../helpers.ts'

afterEach(() => { document.body.innerHTML = '' })
const $ = (s: string) => document.querySelector(s) as HTMLElement

const parts: Record<string, string> = {
  field: "@input label: string = ''\n@input off: boolean = false\n<div class=\"f\"><b class=\"lbl\">{{ label }}</b><input class=\"in\" /><details class=\"d\"><summary>s</summary>x</details><a class=\"lnk\" href=\"#x\" [title]=\"label\" [hidden]=\"off\">l</a></div>\n",
}
let n = 0
async function mount(outer: string) {
  const names = Object.keys(parts)
  const serverOf = (name: string) => compile(parts[name]!, { file: `${name}.tscl`, target: 'server', clientUrl: `/${name}.js` }).code
  const source = names.map((x) => `@import ${x} from './${x}.tscl'`).join('\n') + '\n' + outer
  const deps = Object.fromEntries(names.map((x) => [`./${x}.tscl`, serverOf(x)]))
  const renderDeps = { ...deps, ...Object.fromEntries(names.map((x) => [`./${x}.tscl?render`, serverOf(x)])) }
  const s = await importCode(compile(source, { file: 'page.tscl', target: 'server', clientUrl: '/page.js' }).code, `rm-s-${n}`, deps)
  const modules: Record<string, unknown> = { '/page.js': await importCode(compile(source, { file: 'page.tscl', target: 'client' }).code, `rm-c-${n}`, renderDeps) }
  n++
  document.body.innerHTML = await s.render({})
  await attachAll(document, async (src) => modules[src] as never)
}

const page = '<script>\n  let n = state(0)\n</script>\n<button class="inc" (click)="n++">+</button>\n<field [label]="n > 1 ? \'big\' : \'small\'" [off]="n === 3" />\n'

test('focus, typed text and an open <details> in a stateless child survive the island updating it', async () => {
  await mount(page.replace("n > 1 ? 'big' : 'small'", "'n' + n"))
  const input = $('.in') as HTMLInputElement
  input.focus()
  input.value = 'typed'
  ;($('.d') as HTMLDetailsElement).open = true
  $('.inc').click()
  input.focus() // the click moved focus to the button; the field is focused while the island updates below
  $('.inc').dispatchEvent(new MouseEvent('click', { bubbles: true }))
  expect($('.lbl').textContent).toBe('n2')
  expect($('.lnk').getAttribute('title')).toBe('n2')
  expect($('.in')).toBe(input)
  expect(input.value).toBe('typed')
  expect(document.activeElement).toBe(input)
  expect(($('.d') as HTMLDetailsElement).open).toBe(true)
})

test('an attribute the child no longer renders is removed; equal HTML leaves the DOM untouched', async () => {
  await mount(page)
  const lnk = $('.lnk')
  const seen: MutationRecord[] = []
  const mo = new MutationObserver((r) => seen.push(...r))
  mo.observe(document.body, { subtree: true, childList: true, attributes: true, characterData: true })
  $('.inc').dispatchEvent(new MouseEvent('click', { bubbles: true })) // n = 1: still 'small'
  await Promise.resolve()
  expect(mo.takeRecords().concat(seen.splice(0))).toEqual([])
  $('.inc').dispatchEvent(new MouseEvent('click', { bubbles: true })) // n = 2: 'big'
  $('.inc').dispatchEvent(new MouseEvent('click', { bubbles: true })) // n = 3: hidden
  expect(lnk.hasAttribute('hidden')).toBe(true)
  $('.inc').dispatchEvent(new MouseEvent('click', { bubbles: true })) // n = 4: shown again
  expect($('.lnk')).toBe(lnk)
  expect(lnk.hasAttribute('hidden')).toBe(false)
  expect(lnk.getAttribute('title')).toBe('big')
  mo.disconnect()
})
