import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { expect, test } from 'vitest'
import { NON_TEXT, PAIRS, contrast, darkFrom, decode, encode, fromOklch, toCss, warnings, oklch, fromLch, tint, toDtcg, type Theme } from '../src/theme/model.ts'
import { presets } from '../src/theme/presets.ts'
import { TOKEN_NAMES } from '../src/theme/names.ts'
import { collapse, tokenRules } from './css.ts'

const themeCss = readFileSync(resolve(import.meta.dirname, '../src/theme.css'), 'utf8')
const MODELESS = ['font', 'font-heading', 'font-mono', 'font-size', 'radius', 'space']
const luminance = (hex: string) => {
  const c = hex.replace('#', '').match(/../g)!.map((x) => parseInt(x, 16) / 255).map((v) => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4))
  return 0.2126 * c[0]! + 0.7152 * c[1]! + 0.0722 * c[2]!
}

test('toCss(presets.teal) equals theme.css\'s token rules', () => {
  expect(collapse(toCss(presets.teal))).toBe(tokenRules(themeCss))
})

test('toCss with a scope prefixes the dark selectors, for each selector in the list', () => {
  const css = toCss(presets.teal, '.demo, [data-ui-preview]')
  expect(css).toContain('.demo, [data-ui-preview] {')
  expect(css).toContain(":root:not([data-theme='light']) .demo, :root:not([data-theme='light']) [data-ui-preview] {")
  expect(css).toContain(":root[data-theme='dark'] .demo, :root[data-theme='dark'] [data-ui-preview] {")
})

test('every preset defines all 29 input tokens in light and the colour tokens in dark', () => {
  for (const [name, t] of Object.entries(presets)) {
    expect(Object.keys(t.light).sort(), name).toEqual([...TOKEN_NAMES].sort())
    expect(Object.keys(t.dark).sort(), name).toEqual(TOKEN_NAMES.filter((n) => !MODELESS.includes(n)).sort())
  }
})

test('contrast is the WCAG ratio', () => {
  expect(contrast('#ffffff', '#000000')).toBeCloseTo(21, 5)
  expect(contrast('#777777', '#ffffff')).toBeCloseTo(4.48, 1)
})

test('darkFrom turns a light background dark and a dark foreground light', () => {
  const dark = darkFrom(presets.teal.light)
  expect(luminance(dark.bg!)).toBeLessThan(0.1)
  expect(luminance(dark.fg!)).toBeGreaterThan(0.7)
  expect(Object.keys(dark).sort()).toEqual(Object.keys(presets.teal.dark).sort())
})

test('encode/decode round-trip an edited preset, carrying only changed tokens', () => {
  const t: Theme = { light: { ...presets.indigo.light, accent: '#123456', font: "'Inter', system-ui, sans-serif" }, dark: { ...presets.indigo.dark, bg: '#000000' } }
  const text = encode(t, 'indigo')
  expect(text.length).toBeLessThan(200)
  expect(decode(text)).toEqual({ base: 'indigo', theme: t })
})

test('decode returns null for junk, an unknown base, a non-hex colour, or a value with ; } or <', () => {
  for (const bad of ['', '{bad', 'nope~l!accent!%23123456', 'teal~l!accent!red', 'teal~l!font!a%3Bb', 'teal~l!font!a%7Db', 'teal~l!font!%3Cx', 'teal~l!nottoken!%23ffffff', 'teal~x!accent!%23ffffff']) {
    expect(decode(bad), bad).toBeNull()
  }
})

test('every preset passes AA on every PAIR in both modes', () => {
  for (const [name, t] of Object.entries(presets)) for (const mode of ['light', 'dark'] as const) {
    for (const [fg, bg] of PAIRS) expect(contrast(t[mode][fg]!, t[mode][bg]!), `${name} ${mode} ${fg}/${bg}`).toBeGreaterThanOrEqual(4.5)
  }
})

test('#review: decode only accepts the fonts, sizes, radii and shadows the builder offers', () => {
  for (const bad of ['teal~l!font!Comic%20Sans', 'teal~l!font!a%2F*b', 'teal~l!font-size!14em', 'teal~l!radius!1px%20(', 'teal~l!shadow!0%200%20red', 'teal~d!shadow!x']) expect(decode(bad), bad).toBeNull()
  expect(decode("teal~l!font!'Inter'%2C%20system-ui%2C%20sans-serif~l!font-size!16px~l!radius!12px~l!shadow!none~d!shadow!none")).not.toBeNull()
})

test('#review: restore() recovers the shadow choice and which dark tokens were set by hand', async () => {
  const { restore } = await import('../src/theme/model.ts')
  const t = { light: { ...presets.teal.light, shadow: 'none' }, dark: { ...presets.teal.dark, shadow: 'none', bg: '#000000' } }
  expect(restore(t)).toEqual({ shadow: 'none', edited: ['bg'] })
  expect(restore(presets.teal)).toEqual({ shadow: 'soft', edited: [] })
})

test('spacing: one --ui-space unit, and the scale from it in the same rule (so a scope that changes the unit rescales)', async () => {
  const { SPACE_STEPS } = await import('../src/theme/model.ts')
  expect(SPACE_STEPS).toEqual([1, 2, 3, 4, 5, 6, 8, 10, 12])
  const css = toCss({ ...presets.teal, light: { ...presets.teal.light, space: '5px' } }, '.demo')
  const first = css.slice(0, css.indexOf('}'))
  expect(first).toContain('--ui-space: 5px;')
  for (const n of SPACE_STEPS) expect(first).toContain(`--ui-space-${n}: calc(var(--ui-space) * ${n});`)
})

test('spacing: decode accepts the densities the builder offers, nothing else', async () => {
  const { DENSITIES } = await import('../src/theme/options.ts')
  expect(DENSITIES.map((d) => d.value)).toEqual(['3px', '4px', '5px'])
  expect(decode('teal~l!space!5px')).not.toBeNull()
  expect(decode('teal~l!space!7px')).toBeNull()
})

test('chart colours: five distinct, each at least 3:1 against the background in every preset and mode', () => {
  for (const [name, t] of Object.entries(presets)) for (const mode of ['light', 'dark'] as const) {
    const set = t[mode]
    const colours = [1, 2, 3, 4, 5].map((n) => set[`chart-${n}`]!)
    expect(new Set(colours).size, `${name} ${mode}`).toBe(5)
    for (const c of colours) expect(contrast(c, set.bg!), `${name} ${mode} ${c}`).toBeGreaterThanOrEqual(3)
  }
  for (const n of [1, 2, 3, 4, 5]) expect(contrast(darkFrom(presets.teal.light)[`chart-${n}`]!, presets.teal.dark.bg!)).toBeGreaterThanOrEqual(3)
})

test('siteCss: the site around the demos takes the theme\'s accent too, light and dark, through --ui-accent alone', async () => {
  const { siteCss } = await import('../src/theme/model.ts')
  const { presets } = await import('../src/theme/presets.ts')
  const css = siteCss({ light: { ...presets.teal.light, accent: '#c2185b' }, dark: { ...presets.teal.dark, accent: '#f48fb1' } })
  // The docs theme reads --ui-accent (its --accent is an alias) and derives its soft tint: no bridge to its own names.
  expect(css).toContain('html:root {\n  --ui-accent: #c2185b;\n')
  expect(css).toContain("html:root[data-theme='dark'] {\n  --ui-accent: #f48fb1;\n")
  expect(css).toContain("@media (prefers-color-scheme: dark) {\n  html:root:not([data-theme='light']) {\n    --ui-accent: #f48fb1;")
  expect(css).not.toMatch(/--accent(-soft)?:/)
})

test('siteCss: the site\'s own components (the Theme sheet\'s buttons, slider, focus rings) take the accent too', async () => {
  const { siteCss } = await import('../src/theme/model.ts')
  const { presets } = await import('../src/theme/presets.ts')
  const css = siteCss({ light: { ...presets.teal.light, accent: '#c2185b' }, dark: presets.teal.dark })
  for (const token of ['--ui-accent: #c2185b', '--ui-accent-fg:']) expect(css).toContain(token)
})

test('brandTokens: a custom brand colour brings its readable text (its ring and soft tint are derived in CSS)', async () => {
  const { brandTokens, contrast } = await import('../src/theme/model.ts')
  const t = brandTokens('#c2185b')
  expect(t).toEqual({ accent: '#c2185b', 'accent-fg': t['accent-fg'] })
  expect(contrast(t['accent-fg'], '#c2185b')).toBeGreaterThanOrEqual(4.5)
  expect(brandTokens('#ffe066')['accent-fg']).not.toBe('#ffffff') // a light brand takes dark text
})

test('R2: every preset, and darkFrom, give control boundaries and the focus ring 3:1 against the background (NON_TEXT)', () => {
  expect(NON_TEXT).toEqual([['input', 'bg'], ['accent', 'bg']]) // the ring is the accent (derived)
  for (const [name, t] of Object.entries(presets)) for (const mode of ['light', 'dark'] as const) {
    for (const [fg, bg] of NON_TEXT) expect(contrast(t[mode][fg]!, t[mode][bg]!), `${name} ${mode} ${fg}/${bg}`).toBeGreaterThanOrEqual(3)
  }
  const dark = darkFrom(presets.teal.light)
  for (const [fg, bg] of NON_TEXT) expect(contrast(dark[fg]!, dark[bg]!), `darkFrom ${fg}`).toBeGreaterThanOrEqual(3)
})

test('R5a: toCss writes the radius, motion, layer and focus scales in the light rule, so a scope that changes --ui-radius rescales', async () => {
  const { SCALE } = await import('../src/theme/model.ts')
  const names = SCALE.map(([k]) => k)
  for (const n of ['radius-sm', 'radius-md', 'radius-lg', 'radius-full', 'duration-fast', 'duration-normal', 'ease-standard', 'ease-enter', 'z-overlay', 'z-toast', 'focus-width', 'focus-offset']) expect(names).toContain(n)
  const css = toCss({ ...presets.teal, light: { ...presets.teal.light, radius: '12px' } }, '.demo')
  const first = css.slice(0, css.indexOf('}'))
  expect(first).toContain('--ui-radius: 12px;')
  expect(first).toContain('--ui-radius-sm: calc(var(--ui-radius) / 2);')
})

test('R5b: the builder offers text sizes in rem (they follow the reader\'s setting); links with the old px sizes still open', async () => {
  const { SIZES } = await import('../src/theme/options.ts')
  expect(SIZES).toEqual(['0.8125rem', '0.875rem', '0.9375rem', '1rem', '1.125rem'])
  expect(presets.teal.light['font-size']).toBe('0.875rem')
  expect(decode('teal~l!font-size!1rem')!.theme.light['font-size']).toBe('1rem')
  expect(decode('teal~l!font-size!16px')).not.toBeNull()
  expect(decode('teal~l!font-size!2rem')).toBeNull()
})

test('R6: toCss writes the derived tokens on :where(:root, [data-theme], [data-ui-theme]), or on the scope, and the scoped [data-theme] rules at the root', async () => {
  const { DERIVED } = await import('../src/theme/model.ts')
  const root = toCss(presets.teal)
  expect(root).toContain(":where([data-theme='dark']) {\n  color-scheme: dark;\n")
  expect(root).toContain(":where([data-theme='light']) {\n  color-scheme: light;\n")
  expect(root).toContain(':where(:root, [data-theme], [data-ui-theme]) {\n  --ui-danger-soft: color-mix(in oklab, var(--ui-danger) 12%, var(--ui-bg));\n')
  const scoped = toCss(presets.teal, '.demo, [data-ui-preview]')
  expect(scoped).toContain(':where(.demo, [data-ui-preview]) {\n  --ui-danger-soft: color-mix(in oklab, var(--ui-danger) 12%, var(--ui-bg));\n')
  expect(scoped).not.toContain("[data-theme='light']) {")
  for (const [k, v] of DERIVED) expect(root).toContain(`--ui-${k}: ${v};`)
})

test('R6: links made before the tokens were derived still open; their derived values are dropped', () => {
  expect(decode('teal~l!accent-soft!%23fde7ef~l!ring!%23c2185b~l!accent!%23c2185b')).toEqual({ base: 'teal', theme: { light: { ...presets.teal.light, accent: '#c2185b' }, dark: presets.teal.dark } })
})

// color-mix(in oklab, a p, b): what the browser computes for the derived soft tints.
const toOk = (hex: string) => {
  const lin = (v: number) => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4)
  const [r, g, b] = hex.slice(1).match(/../g)!.map((x) => lin(parseInt(x, 16) / 255)) as [number, number, number]
  const l = Math.cbrt(0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b), m = Math.cbrt(0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b), s = Math.cbrt(0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b)
  const L = 0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s, A = 1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s, B = 0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s
  return [L, Math.hypot(A, B), Math.atan2(B, A)] as [number, number, number]
}
export const mix = (a: string, p: number, b: string) => {
  const lab = (x: string) => { const [l, c, h] = toOk(x); return [l, c * Math.cos(h), c * Math.sin(h)] }
  const [l1, a1, b1] = lab(a), [l2, a2, b2] = lab(b), A = a1! * p + a2! * (1 - p), B = b1! * p + b2! * (1 - p)
  return fromOklch([l1! * p + l2! * (1 - p), Math.hypot(A, B), Math.atan2(B, A)])
}

test('R6: in every preset and mode, text reads on the derived soft tint (secondary, muted surface, hover) at 4.5:1', () => {
  for (const [name, t] of Object.entries(presets)) for (const mode of ['light', 'dark'] as const) {
    const set = { ...t.light, ...(mode === 'dark' ? t.dark : {}) }
    const soft = mix(set.accent!, 0.12, set.bg!)
    expect(contrast(set.fg!, soft), `${name} ${mode} fg on ${soft}`).toBeGreaterThanOrEqual(4.5)
  }
})

test('R4: text reads on the neutral fill (--ui-subtle: 6% of the text in the background) in every preset and mode', () => {
  for (const [name, t] of Object.entries(presets)) for (const mode of ['light', 'dark'] as const) {
    const set = { ...t.light, ...(mode === 'dark' ? t.dark : {}) }
    expect(contrast(set.fg!, mix(set.fg!, 0.06, set.bg!)), `${name} ${mode}`).toBeGreaterThanOrEqual(4.5)
    expect(contrast(set.muted!, mix(set.fg!, 0.06, set.bg!)), `${name} ${mode} muted`).toBeGreaterThanOrEqual(4.5)
  }
})

test('R3: in every preset and mode, each status colour reads on its soft container (4.5:1) and its text on the solid one', () => {
  expect(PAIRS).toContainEqual(['info-fg', 'info'])
  for (const [name, t] of Object.entries(presets)) for (const mode of ['light', 'dark'] as const) {
    const set = { ...t.light, ...(mode === 'dark' ? t.dark : {}) }
    for (const k of ['danger', 'warning', 'success', 'info']) expect(contrast(set[k]!, mix(set[k]!, 0.12, set.bg!)), `${name} ${mode} ${k}`).toBeGreaterThanOrEqual(4.5)
  }
})

test('R7: darkFrom lifts the raised and overlay surfaces above the dark background, and keeps input 3:1 on all three', () => {
  const dark = darkFrom(presets.teal.light)
  expect(luminance(dark.raised!)).toBeGreaterThan(luminance(dark.bg!))
  expect(luminance(dark.overlay!)).toBeGreaterThan(luminance(dark.raised!))
  for (const s of ['bg', 'raised', 'overlay']) expect(contrast(dark.input!, dark[s]!), s).toBeGreaterThanOrEqual(3)
})

test('R10: the control heights the builder writes are clamped to 24px, so Compact (3px) still gives 24px small controls', () => {
  const css = toCss({ ...presets.teal, light: { ...presets.teal.light, space: '3px' } }, '.demo')
  expect(css).toContain('--ui-control-sm: max(24px, calc(var(--ui-space) * 7.5));')
})

// #1211: beside the contrast list, warnings for what the colour guidance warns against, each linking its guidance.
test('warnings: no preset raises one, light or dark', () => {
  for (const [name, p] of Object.entries(presets)) for (const mode of ['light', 'dark'] as const) expect(warnings(p[mode]), `${name} ${mode}`).toEqual([])
})

test('warnings: a saturated accent, tinted neutrals, clashing saturated hues and a low text spread', () => {
  const base = presets.teal.light
  const ids = (set: Record<string, string>) => warnings(set).map((w) => w.id)
  expect(ids({ ...base, accent: '#ff0055' })).toEqual(['saturated-accent']) // chroma about 0.26
  expect(ids({ ...base, bg: '#e8f5d0' })).toEqual(['tinted-neutrals'])
  expect(ids({ ...base, accent: '#e0115f', danger: '#e60000', success: '#00b300', info: '#0055ff' })).toContain('clashing-hues')
  expect(ids({ ...base, muted: '#25393a' })).toEqual(['low-spread'])
  for (const w of warnings({ ...base, accent: '#ff0055', muted: '#25393a' })) {
    expect(w.message.length, w.id).toBeGreaterThan(20)
    expect(w.href, w.id).toMatch(/^https:\/\/inspo\.clarusjs\.com\/learn\//)
  }
})

// #1210: the accent and the neutrals edited as OKLCH; the theme exported as DTCG tokens (format 2025.10).
test('oklch() and fromLch() round-trip a colour within a step of each channel', () => {
  for (const hex of ['#0b6e70', '#b42318', '#ffffff', '#112323', '#4f46e5']) {
    const back = fromLch(oklch(hex))
    const d = (a: string, b: string) => Math.max(...[1, 3, 5].map((i) => Math.abs(parseInt(a.slice(i, i + 2), 16) - parseInt(b.slice(i, i + 2), 16))))
    expect(d(back, hex), hex).toBeLessThanOrEqual(1)
  }
})

test('tint(): every neutral keeps its lightness and takes the chroma and hue; chroma 0 is grey', () => {
  const set = tint(presets.teal.light, 0.02, 80)
  for (const k of ['bg', 'raised', 'overlay', 'border', 'fg', 'muted', 'input']) {
    expect(oklch(set[k]!)[0], k).toBeCloseTo(oklch(presets.teal.light[k]!)[0], 1)
    if (oklch(set[k]!)[0] < 0.97) expect(Math.abs(oklch(set[k]!)[2] - 80), k).toBeLessThan(15)
  }
  expect(set.accent).toBe(presets.teal.light.accent)
  for (const k of ['bg', 'fg', 'border']) expect(oklch(tint(presets.teal.light, 0, 0)[k]!)[1], k).toBeLessThan(0.005)
})

test('toDtcg(): colours per mode as OKLCH with hex, radius and space as dimensions, fonts and type steps, every token typed', () => {
  const json = JSON.parse(toDtcg(presets.teal))
  expect(json.light.color.accent.$type).toBe('color')
  expect(json.light.color.accent.$value.colorSpace).toBe('oklch')
  expect(json.light.color.accent.$value.hex).toBe(presets.teal.light.accent)
  expect(json.light.color.accent.$value.components).toHaveLength(3)
  expect(json.dark.color.bg.$value.hex).toBe(presets.teal.dark.bg)
  expect(json.radius.md).toEqual({ $type: 'dimension', $value: { value: 8, unit: 'px' } })
  expect(json.space['4']).toEqual({ $type: 'dimension', $value: { value: 16, unit: 'px' } })
  expect(json.font.body).toEqual({ $type: 'fontFamily', $value: ['system-ui', 'sans-serif'] })
  expect(json['font-size'].md).toEqual({ $type: 'dimension', $value: { value: 0.875, unit: 'rem' } })
  expect(json.typography.body.$type).toBe('typography')
  expect(json.typography.body.$value.fontSize).toBe('{font-size.md}')
  // Every leaf carries a $type
  const leaves = (o: Record<string, unknown>): Record<string, unknown>[] => ('$value' in o ? [o] : Object.values(o).flatMap((v) => leaves(v as Record<string, unknown>)))
  for (const t of leaves(json)) expect(t.$type).toBeTruthy()
})
