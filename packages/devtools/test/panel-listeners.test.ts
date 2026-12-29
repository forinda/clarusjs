// @vitest-environment happy-dom
// #2060: the listeners the panel adds on the page's window go when the panel does.
import { expect, test } from 'vitest'
import { bridge, type Bridge } from '../src/bridge.ts'

test('#2060 the panel\'s bridge().on() listeners are removed when the panel window goes (pagehide)', () => {
  const live = new Set<string>()
  // parent is this window here: the page's bridge, with on() as the page gives it
  ;(globalThis as { __clarusjsDevtools?: Partial<Bridge> }).__clarusjsDevtools = { on: (event: string) => { live.add(event); return () => live.delete(event) } }
  bridge()!.on('a', () => {})
  bridge()!.on('b', () => {})
  expect([...live]).toEqual(['a', 'b'])
  dispatchEvent(new Event('pagehide'))
  expect([...live]).toEqual([])
})

test('#2060 the panel reads the page\'s bridge through: a method the page replaces later is the one called', () => {
  const page = { on: () => () => {}, call: async () => 'first' } as unknown as Bridge
  ;(globalThis as { __clarusjsDevtools?: Bridge }).__clarusjsDevtools = page
  const panel = bridge()!
  ;(page as { call: unknown }).call = async () => 'second'
  return expect(panel.call('x')).resolves.toBe('second')
})
