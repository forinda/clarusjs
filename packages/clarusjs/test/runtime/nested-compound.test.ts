// @vitest-environment happy-dom
// #864 item 2: a compound nested in the same compound (tabs in tabs). The outer [(value)] and (select) belong to the
// outer island only: the inner one, placed in the outer's slot by the same parent and with the same c name, keeps its
// own model writes and events.
import { afterEach, expect, test } from 'vitest'
import { compile } from '../../src/compiler/index.ts'
import { attachAll } from '../../src/runtime/loader.ts'
import { importCode } from '../helpers.ts'

afterEach(() => { document.body.innerHTML = '' })

const tabs = `@input id: string = ''
@model value: string = ''
@event select: string
<script>
  function pick(v) { value = v; emit('select', v) }
</script>
<div class="tabs" [id]="id"><button class="a" (click)="pick('a')">a</button><button class="b" (click)="pick('b')">b</button><span class="v">{{ value }}</span><slot /></div>
`
const page = `@import tabs from './tabs.tscl'
<script>
  let tab = state('b')
  let log = state([])
</script>
<div><tabs id="outer" [(value)]="tab" (select)="log = [...log, $event]"><tabs id="inner" value="b" /></tabs><p class="out">{{ tab }}|{{ log.join(',') }}</p></div>
`

async function mount() {
  const server = compile(tabs, { file: 'tabs.tscl', target: 'server', clientUrl: '/tabs.js' }).code
  const deps = { './tabs.tscl': server, './tabs.tscl?render': server }
  const s = await importCode(compile(page, { file: 'page.tscl', target: 'server', clientUrl: '/page.js' }).code, 'nest-s', deps)
  const pc = await importCode(compile(page, { file: 'page.tscl', target: 'client' }).code, 'nest-pc', deps)
  const tc = await importCode(compile(tabs, { file: 'tabs.tscl', target: 'client' }).code, 'nest-tc')
  document.body.innerHTML = s.render({})
  await attachAll(document, async (src) => (src === '/page.js' ? pc : tc))
}
const click = (sel: string) => (document.querySelector(sel) as HTMLElement).click()
const text = (sel: string) => document.querySelector(sel)!.textContent

test('#864: an unbound inner compound keeps its model write and its event; the outer binding ignores them', async () => {
  await mount()
  expect(text('.out')).toBe('b|')
  click('#inner .a')
  expect(text('.out')).toBe('b|') // the outer's state and handler never saw the inner's write or event
  expect(text('#inner .v')).toBe('a') // not taken: the inner follows its own value
  expect(text('#outer > .v')).toBe('b')
  click('#outer > .a') // the outer's own still arrive
  expect(text('.out')).toBe('a|a')
  expect(text('#outer > .v')).toBe('a')
  expect(text('#inner .v')).toBe('a')
})
