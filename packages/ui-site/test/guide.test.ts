// #1194, #1195: each component page says what it's for, when to pick something else, and its keys, from the registry
// (guide.ts): the data and the pages stay in step.
import { existsSync, readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { expect, test } from 'vitest'
import { registry } from '../src/registry.ts'

const components = registry.filter((e) => (e.kind ?? 'component') === 'component')
const page = (name: string) => readFileSync(resolve(import.meta.dirname, `../src/pages/components/${name}.md`), 'utf8')
// Native-behaviour components (no island) that still answer to keys of their own.
const NATIVE = ['accordion', 'alert-dialog', 'button', 'collapsible', 'popover', 'sheet', 'slider']

test('every interactive component, and every native-behaviour one, has a keyboard model ([] for none of its own)', () => {
  for (const e of components.filter((e) => e.island || NATIVE.includes(e.name))) expect(e.keys, e.name).toBeDefined()
  for (const e of components) for (const [key, does] of e.keys ?? []) expect(key && does, e.name).toBeTruthy()
})

test('use cases come 3-5 to an entry, alternatives 1-3, each naming another entry', () => {
  const withUses = components.filter((e) => e.useCases)
  expect(withUses.length).toBeGreaterThanOrEqual(10)
  for (const e of withUses) {
    expect(e.useCases!.length, e.name).toBeGreaterThanOrEqual(3)
    expect(e.useCases!.length, e.name).toBeLessThanOrEqual(5)
    expect(e.instead?.length ?? 0, e.name).toBeGreaterThanOrEqual(1)
    expect(e.instead!.length, e.name).toBeLessThanOrEqual(3)
    for (const [, other] of e.instead!) expect(registry.some((r) => r.name === other), `${e.name} → ${other}`).toBe(true)
  }
})

test('a page has When to use exactly when its entry has use cases, and Keyboard exactly when it has keys', () => {
  for (const e of components.filter((e) => existsSync(resolve(import.meta.dirname, `../src/pages/components/${e.name}.md`)))) {
    const md = page(e.name)
    expect(md.includes(`<whenToUse name="${e.name}" />`), `${e.name} when to use`).toBe(!!e.useCases?.length)
    expect(md.includes(`<keyTable name="${e.name}" />`), `${e.name} keyboard`).toBe(!!e.keys?.length)
    if (e.keys?.length) expect(md, e.name).toMatch(/\n## Keyboard\n\n<keyTable/)
    if (e.useCases?.length) expect(md, e.name).toMatch(/\n## When to use\n\n<whenToUse/)
  }
})
