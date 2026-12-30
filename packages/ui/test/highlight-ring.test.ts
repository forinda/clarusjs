// #2038: the option a combobox/listbox/autocomplete (and the editor's suggestion list) has under aria-activedescendant is
// the focus indicator: docs/ui-principles.md asks for a 2 px ring or 3:1 against what's next to it (WCAG 1.4.11, 2.4.7).
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { expect, test } from 'vitest'

const css = readFileSync(resolve(import.meta.dirname, '../src/ui.css'), 'utf8')
const block = (sel: string) => css.slice(css.indexOf(sel)).match(/\{([^}]*)\}/)![1]!
const tokens = (sel: string) => Object.fromEntries([...block(sel).matchAll(/--ui-([\w-]+):\s*(#[0-9a-f]{6})/g)].map((m) => [m[1]!, m[2]!]))
const light = tokens(':root {'), dark = tokens(":root[data-theme='dark'] {")

const hex = (h: string) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16) / 255)
const lin = (v: number) => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4)
const unlin = (v: number) => (v <= 0.0031308 ? 12.92 * v : 1.055 * v ** (1 / 2.4) - 0.055)
const oklab = (h: string) => {
  const [r, g, b] = hex(h).map(lin) as [number, number, number]
  const l = Math.cbrt(0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b), m = Math.cbrt(0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b), s = Math.cbrt(0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b)
  return [0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s, 1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s, 0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s]
}
const rgb = ([L, a, b]: number[]) => {
  const l = (L! + 0.3963377774 * a! + 0.2158037573 * b!) ** 3, m = (L! - 0.1055613458 * a! - 0.0638541728 * b!) ** 3, s = (L! - 0.0894841775 * a! - 1.291485548 * b!) ** 3
  return [4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s, -1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s, -0.0041960863 * l - 0.7034186147 * m + 1.707614701 * s].map((v) => Math.min(1, Math.max(0, unlin(v))))
}
const mix = (a: string, p: number, b: string) => { const A = oklab(a), B = oklab(b); return rgb(A.map((v, i) => v * p + B[i]! * (1 - p))) }
const lum = (c: number[]) => { const [r, g, b] = c.map(lin) as [number, number, number]; return 0.2126 * r + 0.7152 * g + 0.0722 * b }
const ratio = (a: number[], b: number[]) => { const [x, y] = [lum(a), lum(b)].sort((p, q) => q - p) as [number, number]; return (x + 0.05) / (y + 0.05) }

for (const [mode, t] of [['light', light], ['dark', dark]] as const) {
  test(`#2038 ${mode}: the highlighted (active-descendant) option is told from the popover it sits on: 3:1, or a ring`, () => {
    const soft = mix(t.accent!, 0.12, t.bg!) // --ui-accent-soft
    const popover = hex(t.overlay!) // --ui-popover, the listbox's background
    const rule = block(":where([data-part='option'][data-highlighted]) {")
    const ring = /outline: var\(--ui-focus-width\) solid var\(--ui-ring\)/.test(rule)
    expect({ ratio: Number(ratio(soft, popover).toFixed(2)), ring }).toSatisfy((r: { ratio: number; ring: boolean }) => r.ring || r.ratio >= 3)
    expect(ratio(hex(t.accent!), popover), 'the ring (--ui-ring is --ui-accent) against the popover').toBeGreaterThanOrEqual(3)
  })
  test(`#2038 ${mode}: the editor's selected suggestion (active descendant) likewise`, () => {
    const rule = block(":where([data-part='suggestion'][aria-selected='true']) {")
    const soft = mix(t.accent!, 0.12, t.bg!)
    expect(/outline: var\(--ui-focus-width\) solid var\(--ui-ring\)/.test(rule) || ratio(soft, hex(t.overlay!)) >= 3).toBe(true)
  })
}
