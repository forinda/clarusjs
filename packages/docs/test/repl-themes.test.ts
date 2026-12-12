// #1386: every editor theme is readable: each colour meets WCAG AA (4.5:1) on its own background.
import { expect, test } from 'vitest'
import { cssVars, defaults, palettes, SIZE } from '../src/repl/editor-themes.ts'

const luminance = (hex: string) => {
  const [r, g, b] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255).map((v) => (v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4))
  return 0.2126 * r + 0.7152 * g + 0.0722 * b
}
const contrast = (a: string, b: string) => {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x)
  return (hi + 0.05) / (lo + 0.05)
}

test.each(Object.entries(palettes))('the %s theme: every colour is at least 4.5:1 on its background', (_, { colours }) => {
  const { bg, ...rest } = colours
  for (const [name, colour] of Object.entries(rest)) expect(contrast(colour, bg), name).toBeGreaterThanOrEqual(4.5)
})

test('"Match site" is Light on a light page and Dark on a dark one', () => {
  expect(cssVars(defaults, false)['--ed-bg']).toBe(palettes.light.colours.bg)
  expect(cssVars(defaults, true)['--ed-bg']).toBe(palettes.dark.colours.bg)
  expect(cssVars({ ...defaults, theme: 'hc-dark' }, false)['--ed-bg']).toBe(palettes['hc-dark'].colours.bg)
  expect(cssVars({ ...defaults, size: 18 }, false)['--ed-size']).toBe('18px')
  expect(SIZE.min).toBeLessThan(SIZE.max)
})

test('settings: run as you type is on unless turned off; anything else saved is the default', async () => {
  const { load } = await import('../src/repl/editor-themes.ts')
  const store = new Map<string, string>()
  globalThis.localStorage = { getItem: (k: string) => store.get(k) ?? null, setItem: (k: string, v: string) => void store.set(k, v) } as Storage
  expect(load().autoRun).toBe(true)
  store.set('clarusjs-repl-editor', JSON.stringify({ autoRun: false }))
  expect(load().autoRun).toBe(false)
  store.set('clarusjs-repl-editor', JSON.stringify({ autoRun: 'no' }))
  expect(load().autoRun).toBe(true)
})

test('settings: a layout and a preview width are kept only when they are known ones', async () => {
  const { load } = await import('../src/repl/editor-themes.ts')
  const store = new Map<string, string>()
  globalThis.localStorage = { getItem: (k: string) => store.get(k) ?? null, setItem: (k: string, v: string) => void store.set(k, v) } as Storage
  expect([load().layout, load().device]).toEqual(['side', 'full'])
  store.set('clarusjs-repl-editor', JSON.stringify({ layout: 'stacked', device: '390' }))
  expect([load().layout, load().device]).toEqual(['stacked', '390'])
  store.set('clarusjs-repl-editor', JSON.stringify({ layout: 'diagonal', device: '1' }))
  expect([load().layout, load().device]).toEqual(['side', 'full'])
})
