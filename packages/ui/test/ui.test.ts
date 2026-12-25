// @clarusjs/ui: one stylesheet over the parts. Every part's data-part names are styled; tokens have dark values; focus
// is always visible; motion respects reduced motion; and nothing but CSS ships.
import { readdirSync, readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { expect, test } from 'vitest'

const css = readFileSync(resolve(import.meta.dirname, '../src/ui.css'), 'utf8')
const parts = resolve(import.meta.dirname, '../node_modules/@clarusjs/ui-primitives/src')

test('every data-part a part renders has a rule', () => {
  const names = new Set<string>()
  for (const f of readdirSync(parts).filter((f) => f.endsWith('.tscl'))) {
    for (const m of readFileSync(resolve(parts, f), 'utf8').matchAll(/data-part="([\w-]+)"/g)) names.add(m[1]!)
  }
  expect(names.size).toBeGreaterThan(10)
  const missing = [...names].filter((n) => !css.includes(`[data-part='${n}']`))
  expect(missing).toEqual([])
})

test("the editor's parts: every data-part they render, and the suggestions its behaviour makes, has a rule", () => {
  const components = resolve(import.meta.dirname, '../../editor/src/components')
  const names = new Set(['suggestion'])
  for (const f of readdirSync(components).filter((f) => f.endsWith('.tscl'))) {
    for (const m of readFileSync(resolve(components, f), 'utf8').matchAll(/data-part="([\w-]+)"/g)) names.add(m[1]!)
  }
  expect(names.size).toBeGreaterThan(8)
  expect([...names].filter((n) => !css.includes(`[data-part='${n}']`))).toEqual([])
  // the placeholder, shown while the editor is empty, and mentions
  expect(css).toMatch(/\[data-empty\][^{]*::before\s*\{[^}]*content: attr\(data-placeholder\)/)
  expect(css).toContain('[data-mention]')
})

test('tokens: every --ui- colour has a dark value, set by the system or by data-theme', () => {
  const light = new Set([...css.matchAll(/(--ui-[\w-]+):\s*(#|rgb|oklch|color-mix)/g)].map((m) => m[1]))
  const dark = css.slice(css.indexOf('prefers-color-scheme: dark'))
  for (const t of light) expect(dark, t).toContain(`${t}:`)
  expect(css).toContain("[data-theme='dark']")
})

test('accessible defaults: a visible focus ring, reduced motion respected, no colour-only state', () => {
  expect(css).toMatch(/:focus-visible\s*\{[^}]*outline/)
  expect(css).toContain('prefers-reduced-motion: reduce')
  expect(css).toMatch(/\[aria-invalid='true'\][^{]*\{[^}]*border/) // an invalid field also changes its border
})

test('nothing but CSS: no JavaScript in the package', () => {
  expect(readdirSync(resolve(import.meta.dirname, '../src'))).toEqual(['ui.css'])
})

test('after the tokens, every rule sits in exactly one named part section (/* part: name */ … /* end part */)', () => {
  const body = css.slice(css.indexOf('/* part: ')).replace(/\}\s*$/, '') // inside @layer components { … }
  const names = [...body.matchAll(/\/\* part: ([\w-]+) \*\//g)].map((m) => m[1]!)
  expect(names).toEqual(['focus', 'buttons', 'dialog', 'sheet', 'popover', 'tooltip', 'preview-card', 'menu', 'menubar', 'nav-menu', 'context-menu', 'accordion', 'tabs', 'toggle', 'toolbar', 'switch-checkbox', 'radio-group', 'checkbox-group', 'fieldset', 'field-select', 'date-time-field', 'chips', 'combobox', 'listbox', 'autocomplete', 'chip-input', 'number-field', 'otp-field', 'slider', 'file-drop', 'drag-drop', 'sortable-list', 'swipe', 'virtual-list', 'virtual-grid', 'tree', 'form-errors', 'sidebar', 'toast', 'editor', 'motion'])
  expect(body.match(/\/\* end part \*\//g)?.length).toBe(names.length)
  // Nothing outside a section but comments and whitespace.
  const outside = body.replace(/\/\* part: [\w-]+ \*\/[\s\S]*?\/\* end part \*\//g, '').replace(/\/\*[\s\S]*?\*\//g, '').trim()
  expect(outside).toBe('')
})

const tokenRule = (re: RegExp) => Object.fromEntries([...(css.match(re)?.[1] ?? '').matchAll(/--ui-([\w-]+):\s*([^;]+);/g)].map((m) => [m[1]!, m[2]!.trim()]))
const light = tokenRule(/^:root \{([^}]*)\}/m)
const osDark = tokenRule(/@media \(prefers-color-scheme: dark\) \{\s*:root:not\(\[data-theme='light'\]\) \{([^}]*)\}/)
const toggleDark = tokenRule(/^:root\[data-theme='dark'\] \{([^}]*)\}/m)
const scopedDark = tokenRule(/^:where\(\[data-theme='dark'\]\) \{([^}]*)\}/m)
const scopedLight = tokenRule(/^:where\(\[data-theme='light'\]\) \{([^}]*)\}/m)
const derived = tokenRule(/^:where\(:root, \[data-theme\], \[data-ui-theme\]\) \{([^}]*)\}/m)
// The inputs: what a theme sets per mode (D2: one accent; everything else about it is derived).
const EXISTING = ['font', 'radius', 'bg', 'fg', 'muted', 'border', 'accent', 'accent-fg', 'danger', 'shadow']
const NEW = ['raised', 'overlay', 'danger-fg', 'input', 'font-heading', 'font-mono', 'font-size', 'success', 'success-fg', 'warning', 'warning-fg', 'info', 'info-fg']
const STATUS_SOFT = ['danger', 'warning', 'success', 'info'].flatMap((k) => [`${k}-soft`, `${k}-soft-fg`])
const DERIVED = [...STATUS_SOFT, 'subtle', 'card', 'card-fg', 'popover', 'popover-fg', 'sidebar', 'sidebar-fg', 'sidebar-border', 'ring', 'accent-hover', 'accent-soft', 'accent-soft-fg', 'secondary', 'secondary-fg', 'muted-bg', 'sidebar-accent', 'sidebar-accent-fg']
const CHART = [1, 2, 3, 4, 5].map((n) => `chart-${n}`)
const SPACE = ['space', ...[1, 2, 3, 4, 5, 6, 8, 10, 12].map((n) => `space-${n}`), 'control-sm', 'control-md', 'control-lg']
const TYPE = ['type-ratio', 'display-ratio', 'text-xs', 'text-sm', 'text-md', 'text-lg', 'text-xl', 'text-2xl', 'text-3xl', 'text-4xl', 'tracking-normal', 'tracking-tight', 'leading-tight', 'leading-normal', 'weight-regular', 'weight-medium', 'weight-semibold', 'weight-bold']
const SCALES = [...TYPE, 'radius-sm', 'radius-md', 'radius-lg', 'radius-full', 'duration-fast', 'duration-normal', 'ease-standard', 'ease-enter', 'z-overlay', 'z-toast', 'focus-width', 'focus-offset']
const MODELESS = ['font', 'font-heading', 'font-mono', 'font-size', 'radius', ...SPACE, ...SCALES]

test('theme builder: the :root rule defines 28 input tokens (5 of them chart colours) and the scales, and every dark rule defines every colour input', () => {
  expect(Object.keys(light).sort()).toEqual([...EXISTING, ...NEW, ...CHART, ...SPACE, ...SCALES].sort())
  expect(light.space).toBe('4px')
  expect(light['space-6']).toBe('calc(var(--ui-space) * 6)')
  const colours = [...EXISTING, ...NEW, ...CHART, ...SPACE, ...SCALES].filter((t) => !MODELESS.includes(t)).sort()
  expect(Object.keys(osDark).sort()).toEqual(colours)
  expect(toggleDark).toEqual(osDark)
  expect(scopedDark).toEqual(osDark)
  expect(Object.keys(scopedLight).sort()).toEqual(colours)
  for (const k of colours) expect(scopedLight[k], k).toBe(light[k])
})

test('R6: surfaces alias the background; the accent brings its ring, hover and soft tint (color-mix); declared where a theme can change', () => {
  expect(Object.keys(derived).sort()).toEqual([...DERIVED].sort())
  for (const k of ['card', 'sidebar']) expect(derived[k], k).toBe('var(--ui-raised)')
  expect(derived.popover).toBe('var(--ui-overlay)')
  for (const k of ['card-fg', 'popover-fg', 'sidebar-fg', 'secondary-fg', 'accent-soft-fg']) expect(derived[k], k).toBe('var(--ui-fg)')
  expect(derived['sidebar-border']).toBe('var(--ui-border)')
  expect(derived.ring).toBe('var(--ui-accent)')
  expect(derived['accent-hover']).toBe('light-dark(color-mix(in oklch, var(--ui-accent), black 10%), color-mix(in oklch, var(--ui-accent), white 20%))')
  expect(derived['accent-soft']).toBe('color-mix(in oklab, var(--ui-accent) 12%, var(--ui-bg))')
  expect(derived['sidebar-accent-fg']).toBe('var(--ui-accent-soft-fg)')
  // No input rule copies a derived value: override --ui-accent on [data-theme] or [data-ui-theme] and all of it follows.
  for (const set of [light, osDark, toggleDark, scopedDark, scopedLight]) for (const k of DERIVED) expect(set, k).not.toHaveProperty(k)
  expect(light['danger-fg']).toBe('#ffffff')
  expect(light['font-heading']).toBe('var(--ui-font)')
  expect(light['font-mono']).toBe('ui-monospace, monospace')
})

test('R6 (#828 item 4): a floating surface takes its text colour from --ui-popover-fg, not a second color that overrides it', () => {
  expect(css).not.toMatch(/color: var\(--ui-popover-fg\);\s*color: var\(--ui-fg\);/)
})

const rulesPart = css.slice(css.indexOf('/* part: '))
const blockOf = (selector: string) => {
  const i = rulesPart.indexOf(selector + ' {')
  if (i < 0) throw new Error(`no rule ${selector}`)
  return rulesPart.slice(i, rulesPart.indexOf('}', i))
}

test('theme builder: focus outlines use --ui-ring', () => {
  const outlines = [...rulesPart.matchAll(/outline:\s*([^;]+);/g)].map((m) => m[1]!).filter((v) => v !== 'none' && v !== '0')
  expect(outlines.length).toBeGreaterThan(0)
  for (const o of outlines) expect(o).toContain('var(--ui-ring)')
})

test('theme builder: floating surfaces use --ui-popover', () => {
  for (const sel of [":where([data-part='popover'])", ":where([data-part='menu-list'])", ":where([data-part='listbox'])", ":where([data-part='select']) ::picker(select)"]) {
    const b = blockOf(sel)
    expect(b, sel).toMatch(/background:\s*var\(--ui-popover\)/)
    expect(b, sel).toMatch(/color:\s*var\(--ui-popover-fg\)/)
  }
})

test('theme builder: controls border with --ui-input', () => {
  // The combobox's control takes its border from this rule too (its own rule only lays out chips).
  expect(blockOf(":where([data-part='control'])")).toMatch(/border:[^;]*var\(--ui-input\)/)
})

test('theme builder: text sizes scale from --ui-font-size', () => {
  const sizes = [...rulesPart.matchAll(/font-size:\s*([^;]+);/g)].map((m) => m[1]!)
  const fonts = [...rulesPart.matchAll(/(?<![-\w])font:\s*([^;]+);/g)].map((m) => m[1]!)
  expect(sizes.length + fonts.length).toBeGreaterThan(0)
  for (const v of sizes) expect(v).toMatch(/var\(--ui-(font-size|text-[\w]+)\)|^inherit$/)
  for (const v of fonts) expect(v).toMatch(/var\(--ui-(font-size|text-[\w]+)\)|^inherit$/)
})

test('theme builder: no literal colours outside the token rules', () => {
  // The dialog's backdrop is a black scrim in both modes, on purpose: not a theme colour.
  const noShadow = rulesPart.replace(/\/\*[\s\S]*?\*\//g, '').replace(/::backdrop \{[^}]*\}/, '')
  expect(noShadow).not.toMatch(/#[0-9a-fA-F]{3,8}\b|\brgba?\(|\boklch\(|\bhsla?\(/)
})

test('theme builder: all rules after the tokens sit in one @layer components; the tokens stay unlayered', () => {
  const after = css.slice(css.indexOf(":where(:root, [data-theme], [data-ui-theme]) {"))
  const rest = after.slice(after.indexOf('}') + 1).trim()
  expect(rest).toMatch(/^@layer components \{[\s\S]*\}$/)
  expect(css.slice(0, css.indexOf('@layer'))).not.toContain('/* part: ')
})

test('#review: ui.css declares Tailwind\'s layer order before anything, so components rank above base wherever it loads', () => {
  expect(css.replace(/^\/\*[\s\S]*?\*\/\s*/, '').startsWith('@layer theme, base, components, utilities;')).toBe(true)
})

test('#review: the dialog takes its text colour from --ui-card-fg (once)', () => {
  const dialog = /:where\(\[data-part='dialog'\]\) \{([^}]*)\}/.exec(css)![1]!
  expect([...dialog.matchAll(/(?<![-\w])color:/g)]).toHaveLength(1)
  expect(dialog).toContain('color: var(--ui-card-fg)')
})

test('#review: sheets size with border-box and inset, not 100vw', () => {
  const sheet = css.slice(css.indexOf('/* part: sheet */'), css.indexOf('/* end part */', css.indexOf('/* part: sheet */')))
  expect(sheet).toContain('box-sizing: border-box')
  expect(sheet).not.toContain('100vw;')
})

test('toast kinds: success, error, info, warning tint the toast from their tokens; the kind word is read, not shown', () => {
  const toast = css.slice(css.indexOf('/* part: toast */'), css.indexOf('/* end part */', css.indexOf('/* part: toast */')))
  for (const [kind, token] of [['success', 'success'], ['error', 'danger'], ['warning', 'warning'], ['info', 'info']]) {
    expect(toast, kind).toMatch(new RegExp(`\\[data-type='${kind}'\\][^{]*\\{[^}]*var\\(--ui-${token}\\)`))
  }
  expect(toast).toMatch(/:where\(\[data-part='toast-kind'\]\) \{[^}]*clip-path: inset\(50%\)/)
})

test('spacing: every padding, margin and gap is a step of --ui-space, never raw pixels', () => {
  const rules = css.replace(/\/\*[\s\S]*?\*\//g, '').replace(/[^{}]*\{[^{}]*--ui-[\w-]+\s*:[^{}]*\}/g, '')
  for (const [, prop, value] of rules.matchAll(/(?<![-\w])((?:padding|margin)(?:-[a-z-]+)?|gap|row-gap|column-gap)\s*:\s*([^;}]+)/g)) {
    expect(value!.replace(/var\(--ui-space[\w-]*\)/g, '').match(/\d*\.?\d+px/g), `${prop}: ${value}`).toBeNull()
  }
})

test('the token blocks set color-scheme, so native controls (select popups, date pickers, scrollbars) follow light and dark', () => {
  const tokens = css.slice(0, css.indexOf('@layer components'))
  expect(tokens).toMatch(/:root \{[^}]*color-scheme: light;/)
  expect(tokens).toMatch(/@media \(prefers-color-scheme: dark\) \{\s*:root:not\(\[data-theme='light'\]\) \{[^}]*color-scheme: dark;/)
  expect(tokens).toMatch(/:root\[data-theme='dark'\] \{[^}]*color-scheme: dark;/)
})

test('dialog backdrop: data-backdrop light, dark, blur or none set two knobs the one ::backdrop rule reads', () => {
  const dialog = rulesPart.slice(rulesPart.indexOf('/* part: dialog */'), rulesPart.indexOf('/* end part */', rulesPart.indexOf('/* part: dialog */')))
  expect(dialog).toMatch(/::backdrop \{[^}]*var\(--ui-backdrop-opacity, 0\.45\)[^}]*var\(--ui-backdrop-blur, 0px\)/)
  for (const [variant, knob] of [['light', '--ui-backdrop-opacity: 0.2'], ['dark', '--ui-backdrop-opacity: 0.7'], ['none', '--ui-backdrop-opacity: 0'], ['blur', '--ui-backdrop-blur: 6px']])
    expect(dialog, variant).toContain(`:where([data-part='dialog'][data-backdrop='${variant}']) {\n    ${knob};`)
})

// WCAG contrast of two #rrggbb colours.
const lin = (v: number) => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4)
const lum = (hex: string) => { const [r, g, b] = hex.slice(1).match(/../g)!.map((x) => lin(parseInt(x, 16) / 255)) as [number, number, number]; return 0.2126 * r + 0.7152 * g + 0.0722 * b }
const ratio = (a: string, b: string) => { const [x, y] = [lum(a), lum(b)].sort((p, q) => q - p) as [number, number]; return (x + 0.05) / (y + 0.05) }

test('R2: control boundaries (--ui-input) and the focus ring (--ui-ring) meet 3:1 against the background, light and dark (WCAG 1.4.11)', () => {
  for (const [mode, set] of [['light', light], ['os dark', osDark], ['toggle dark', toggleDark]] as const) {
    expect(ratio(set.input!, set.bg!), `${mode} input`).toBeGreaterThanOrEqual(3)
    expect(ratio(set.accent!, set.bg!), `${mode} ring (= accent)`).toBeGreaterThanOrEqual(3)
  }
})

test('R2: the switch track and the composite fields\' boxes draw with --ui-input; their focus is the shared 2px ring, no soft halo', () => {
  expect(blockOf(":where([data-part='switch'] input)")).toMatch(/background: var\(--ui-input\)/)
  expect(css).not.toContain('0 0 0 3px var(--ui-accent-soft)')
  for (const sel of [
    // The box rings when its entry has focus (not :focus-within: a button inside it rings itself, one ring per focus).
    ":where([data-part='date-field'], [data-part='time-field']) > :where([data-part='segments']:has([data-part='segment']:focus-visible))",
    ":where([data-part='combobox']) > :where([data-part='control']:has([data-part~='input']:focus-visible))",
    ":where([data-part='chip-input']) > :where([data-part='control']:has([data-part~='input']:focus-visible))",
    ":where([data-part='number-field']) > :where([data-part='group']:has([data-part='input']:focus-visible))",
    ":where(textarea[data-part='editor']:not([data-focus-box] *)):focus-visible,\n  :where(div[data-part='editor']:not([data-focus-box] *):has(> [role='textbox']:focus-visible))",
  ]) {
    expect(blockOf(sel), sel).toMatch(/outline: var\(--ui-focus-width\) solid var\(--ui-ring\);\s*outline-offset: var\(--ui-focus-offset\);/)
  }
})

test('R5a: radius, motion, layer and focus scales: tokens on :root, and every rule reads them instead of literals', () => {
  expect(light['radius-sm']).toBe('calc(var(--ui-radius) / 2)')
  expect(light['radius-md']).toBe('var(--ui-radius)')
  expect(light['radius-lg']).toBe('calc(var(--ui-radius) * 1.5)')
  expect(light['radius-full']).toBe('999px')
  expect(light['duration-fast']).toBe('150ms')
  expect(light['duration-normal']).toBe('200ms')
  expect(light['ease-standard']).toBe('cubic-bezier(0.2, 0, 0, 1)')
  expect(light['ease-enter']).toBe('cubic-bezier(0.05, 0.7, 0.1, 1)')
  expect([light['z-overlay'], light['z-toast']]).toEqual(['50', '60'])
  expect([light['focus-width'], light['focus-offset']]).toEqual(['2px', '2px'])
  const rules = rulesPart.replace(/\/\*[\s\S]*?\*\//g, '')
  for (const [, v] of rules.matchAll(/border(?:-[a-z]+)*-radius:\s*([^;]+);/g)) expect(v, `radius ${v}`).toMatch(/^(0|50%|var\(--ui-(radius(-sm|-md|-lg|-full)?|group-radius-(start|end), var\(--ui-radius\))\))$/)
  for (const [, v] of rules.matchAll(/(?<![-\w])(?:transition|animation):\s*([^;]+);/g)) expect(v, `motion ${v}`).not.toMatch(/\d(ms|s)\b|(?<![-\w])ease(-out|-in|-in-out)?(?![-\w])/)
  for (const [, v] of rules.matchAll(/z-index:\s*([^;]+);/g)) expect(v, `z ${v}`).toMatch(/^(1|var\(--ui-z-[a-z]+\))$/)
  for (const [, v] of rules.matchAll(/outline:\s*([^;]+);/g)) if (v !== 'none') expect(v, `outline ${v}`).toMatch(/^var\(--ui-focus-width\) (solid|dashed) var\(--ui-ring\)$/)
  for (const [, v] of rules.matchAll(/outline-offset:\s*([^;]+);/g)) expect(v, `offset ${v}`).toMatch(/^(var\(--ui-focus-offset\)|calc\(var\(--ui-focus-width\) \* -1\))$/)
})

test('R5b: type scale from a rem base: 1.2 ratio upward, two small steps, leading and weights as tokens; rules use them', () => {
  expect(light['font-size']).toBe('0.875rem') // follows the reader's browser setting (D4)
  expect(light['type-ratio']).toBe('1.2')
  expect(light['text-xs']).toBe('calc(var(--ui-font-size) - 0.125rem)')
  expect(light['text-sm']).toBe('calc(var(--ui-font-size) - 0.0625rem)')
  expect(light['text-md']).toBe('var(--ui-font-size)')
  expect(light['text-lg']).toBe('calc(var(--ui-font-size) * var(--ui-type-ratio))')
  expect(light['text-xl']).toBe('calc(var(--ui-text-lg) * var(--ui-type-ratio))')
  expect(light['text-2xl']).toBe('calc(var(--ui-text-xl) * var(--ui-type-ratio))')
  // #1206: two display steps by their own ratio (the UI's unless a page raises it), and tracking that tightens with size
  expect(light['display-ratio']).toBe('var(--ui-type-ratio)')
  expect(light['text-3xl']).toBe('calc(var(--ui-text-2xl) * var(--ui-display-ratio))')
  expect(light['text-4xl']).toBe('calc(var(--ui-text-3xl) * var(--ui-display-ratio))')
  expect([light['tracking-normal'], light['tracking-tight']]).toEqual(['-0.01em', '-0.02em'])
  expect([light['leading-tight'], light['leading-normal']]).toEqual(['1.25', '1.5'])
  expect(['regular', 'medium', 'semibold', 'bold'].map((w) => light[`weight-${w}`])).toEqual(['400', '500', '600', '700'])
  const rules = rulesPart.replace(/\/\*[\s\S]*?\*\//g, '')
  expect(rules).not.toMatch(/calc\(var\(--ui-font-size\) [-+]/)
  for (const [, v] of rules.matchAll(/font-weight:\s*([^;]+);/g)) expect(v, `weight ${v}`).toMatch(/^(var\(--ui-weight-(regular|medium|semibold|bold)\)|inherit)$/)
  for (const [, v] of rules.matchAll(/(?<![-\w])font:\s*([^;]+);/g)) expect(v, `font ${v}`).not.toMatch(/^\d/)
  for (const [, v] of rules.matchAll(/line-height:\s*([^;]+);/g)) expect(v, `leading ${v}`).not.toMatch(/^1\.5$/)
})

const oklch = (hex: string) => {
  // l is OKLCH lightness
  const [r, g, b] = hex.slice(1).match(/../g)!.map((x) => lin(parseInt(x, 16) / 255)) as [number, number, number]
  const l = Math.cbrt(0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b), m = Math.cbrt(0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b), s = Math.cbrt(0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b)
  const A = 1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s, B = 0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s
  return { l: 0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s, c: Math.hypot(A, B), h: ((Math.atan2(B, A) * 180) / Math.PI + 360) % 360 }
}

test('R4: secondary, muted surfaces and the sidebar hover are a neutral fill (--ui-subtle); the accent tint stays for selection', () => {
  expect(derived.subtle).toBe('color-mix(in oklab, var(--ui-fg) 6%, var(--ui-raised))')
  for (const k of ['secondary', 'muted-bg']) expect(derived[k], k).toBe('var(--ui-subtle)')
  expect(blockOf(":where([data-part='option'][data-highlighted])")).toContain('var(--ui-accent-soft)')
  expect(blockOf(":where([data-part='sidebar'] a:not([aria-current='page'])):hover")).toContain('background: var(--ui-muted-bg);')
})

test('D2: the sidebar\'s current page is a selection: the soft accent tint (in dark --ui-subtle is the raised surface\'s own colour) and an accent bar, not colour alone', () => {
  expect(derived['sidebar-accent']).toBe('var(--ui-accent-soft)')
  const current = blockOf(":where([data-part='sidebar'] a[aria-current='page'])")
  expect(current).toContain('background: var(--ui-sidebar-accent);')
  expect(current).toContain('box-shadow: inset 3px 0 0 var(--ui-accent);')
  expect(blockOf(":where([data-part='sidebar'] a[aria-current='page']):where([dir='rtl'] *, [dir='rtl'])")).toContain('box-shadow: inset -3px 0 0 var(--ui-accent);')
})

test('R4: light neutrals are tinted toward the accent\'s hue (D2), lightly (OKLCH chroma 0.005 to 0.03)', () => {
  const hue = oklch(light.accent!).h
  for (const k of ['fg', 'muted', 'border', 'input']) {
    const { c, h } = oklch(light[k]!)
    expect(Math.abs(h - hue), `${k} hue ${h}`).toBeLessThan(10)
    expect(c, `${k} chroma`).toBeGreaterThanOrEqual(0.005)
    expect(c, `${k} chroma`).toBeLessThanOrEqual(0.03)
  }
  expect(ratio(light.muted!, light.bg!)).toBeGreaterThanOrEqual(4.5)
})

test('R3: status roles: danger, warning, success and info each bring a soft container and its text (mixed in oklab, so the hue stays)', () => {
  for (const k of ['danger', 'warning', 'success', 'info']) {
    expect(derived[`${k}-soft`], k).toBe(`color-mix(in oklab, var(--ui-${k}) 12%, var(--ui-bg))`)
    expect(derived[`${k}-soft-fg`], k).toBe(`var(--ui-${k})`)
  }
  for (const set of [light, osDark]) expect(ratio(set['info-fg']!, set.info!)).toBeGreaterThanOrEqual(4.5)
})

test('R3: warning is amber (OKLCH hue 70-85) in both modes, well apart from danger (at least 30 degrees)', () => {
  for (const set of [light, osDark]) {
    const w = oklch(set.warning!).h, d = oklch(set.danger!).h
    expect(w, `warning ${set.warning}`).toBeGreaterThanOrEqual(70)
    expect(w).toBeLessThanOrEqual(85)
    expect(w - d, `${set.warning} vs ${set.danger}`).toBeGreaterThanOrEqual(30)
  }
  expect(ratio(light['warning-fg']!, light.warning!)).toBeGreaterThanOrEqual(4.5)
})

test('R7: dark surfaces step lighter (raised +0.04 L, overlay +0.08 L), light ones stay the background; what sits on them still reads', () => {
  expect([light.raised, light.overlay]).toEqual([light.bg, light.bg])
  for (const set of [osDark, toggleDark, scopedDark]) {
    const bg = oklch(set.bg!).l
    expect(oklch(set.raised!).l - bg).toBeCloseTo(0.04, 2)
    expect(oklch(set.overlay!).l - bg).toBeCloseTo(0.08, 2)
    for (const s of [set.bg!, set.raised!, set.overlay!]) {
      expect(ratio(set.input!, s), `input on ${s}`).toBeGreaterThanOrEqual(3)
      for (const t of ['fg', 'muted', 'accent', 'danger', 'success', 'warning', 'info']) expect(ratio(set[t]!, s), `${t} on ${s}`).toBeGreaterThanOrEqual(4.5)
    }
  }
})

test('R7: the dark accent is the light one lighter and less saturated (+0.1 to +0.25 L, chroma down 15 to 25%); dark neutrals share its hue', () => {
  const a = oklch(light.accent!), d = oklch(osDark.accent!)
  expect(d.l - a.l).toBeGreaterThanOrEqual(0.1)
  expect(d.l - a.l).toBeLessThanOrEqual(0.25)
  expect(d.c / a.c).toBeGreaterThanOrEqual(0.75)
  expect(d.c / a.c).toBeLessThanOrEqual(0.85)
  for (const k of ['bg', 'fg', 'muted', 'border', 'input', 'raised', 'overlay']) expect(Math.abs(oklch(osDark[k]!).h - a.h), k).toBeLessThan(10)
  expect(ratio(osDark['accent-fg']!, osDark.accent!)).toBeGreaterThanOrEqual(4.5)
})

test('R10: control heights never go below 24px (WCAG 2.5.8), whatever the density', () => {
  for (const [s, n] of [['sm', '7.5'], ['md', '9'], ['lg', '11']]) expect(css).toContain(`--ui-control-${s}: max(24px, calc(var(--ui-space) * ${n}));`)
})

test('R10: tabs sit on the control scale; switch, checkbox and radio geometry follow --ui-space, not px literals', () => {
  expect(blockOf(":where([data-part='tab'])")).toContain('min-height: var(--ui-control-md);')
  // 36x20 at 4px, as before, and never smaller: at Compact density (3px) the step would give 27x15 and 13.5px boxes.
  expect(blockOf(":where([data-part='switch'] input)")).toMatch(/width: max\(36px, calc\(var\(--ui-space\) \* 9\)\);\s*height: max\(20px, var\(--ui-space-5\)\);/)
  for (const sel of [":where([data-part='switch'] input, [data-part='checkbox'] input)", ":where([data-part='radio'] input)"]) {
    expect(blockOf(sel), sel).toMatch(/width: max\(18px, calc\(var\(--ui-space\) \* 4\.5\)\);\s*height: max\(18px, calc\(var\(--ui-space\) \* 4\.5\)\);/)
  }
  // Every length follows --ui-space, with a px floor at most.
  for (const sel of [":where([data-part='switch'] input, [data-part='checkbox'] input)", ":where([data-part='switch'] input)", ":where([data-part='switch'] input)::after", ":where([data-part='switch'] input):checked::after", ":where([data-part='radio'] input)"]) {
    for (const [, v] of blockOf(sel).matchAll(/(?:width|height|top|inset-inline-start):([^;]*);/g)) expect(v!.replace(/max\(\d+px, /g, ''), `${sel}: ${v}`).not.toMatch(/\d+px/)
  }
})

test('D2: chart series 1 is the accent, light and dark (one brand colour per mode)', () => {
  for (const set of [light, osDark, toggleDark, scopedDark, scopedLight]) expect(set['chart-1']).toBe(set.accent)
})

test('forced colours: a switch draws its track with a CanvasText border and its on state in Highlight; the current page is underlined', () => {
  const forced = [...rulesPart.matchAll(/@media \(forced-colors: active\) \{([\s\S]*?\}\s*)\}/g)].map((m) => m[1]).join('')
  expect(forced).toMatch(/:where\(\[data-part='switch'\] input\) \{[^}]*border: 1px solid CanvasText;/)
  expect(forced).toMatch(/:where\(\[data-part='switch'\] input\):checked \{[^}]*background: Highlight;/)
  expect(forced).toMatch(/:where\(\[data-part='switch'\] input\):checked::after \{[^}]*background: HighlightText;/)
  expect(forced).toMatch(/:where\(\[data-part='sidebar'\] a\[aria-current='page'\]\) \{[^}]*text-decoration: underline;/)
})

test('forced colours: a pressed toggle and a pressed editor tool are a Highlight fill (the tint, accent border and bar are dropped there)', () => {
  const forced = [...rulesPart.matchAll(/@media \(forced-colors: active\) \{([\s\S]*?\}\s*)\}/g)].map((m) => m[1]).join('')
  for (const sel of ["[data-part='toggle-item'][aria-pressed='true'])", "[data-part='tool'][aria-pressed='true'])"]) {
    const rule = forced.slice(forced.indexOf(`:where(${sel} {`))
    expect(rule, sel).toMatch(/^[^}]*forced-color-adjust: none;[^}]*background: Highlight;\s*color: HighlightText;/)
    expect(forced, sel).toContain(`:where(${sel} * {\n      color: inherit;`)
  }
})

/** Every selector of the rules after the tokens (keyframe steps aside), comments dropped. */
function selectors(text: string): string[] {
  const src = text.slice(text.indexOf('/* part: ')).replace(/\/\*[\s\S]*?\*\//g, '').replace(/@keyframes [\w-]+\s*\{(?:[^{}]|\{[^{}]*\})*\}/g, '')
  const out: string[] = []
  let start = 0
  for (let i = 0; i < src.length; i++) {
    if (src[i] === '{') {
      const prelude = src.slice(start, i).trim().replace(/\s+/g, ' ')
      if (prelude && !prelude.startsWith('@')) out.push(...splitTop(prelude))
      start = i + 1
    } else if (src[i] === '}' || src[i] === ';') start = i + 1
  }
  return out
}
function splitTop(list: string): string[] {
  const out: string[] = []
  let depth = 0, from = 0
  for (let i = 0; i < list.length; i++) {
    if (list[i] === '(') depth++
    else if (list[i] === ')') depth--
    else if (list[i] === ',' && !depth) out.push(list.slice(from, i).trim()), (from = i + 1)
  }
  return [...out, list.slice(from).trim()]
}
/** What weighs in a selector once :where(…), pseudo-classes (the selectors :is() and :not() take must weigh nothing either), pseudo-elements,
 * combinators and * are taken out: '' when only those weigh. */
function weight(sel: string): string {
  let rest = '', i = 0
  while (i < sel.length) {
    const m = /^::?[\w-]+/.exec(sel.slice(i))
    if (!m) { rest += sel[i++]; continue }
    let j = i + m[0].length
    if (sel[j] === '(') {
      let depth = 0
      for (; j < sel.length; j++) if (sel[j] === '(') depth++; else if (sel[j] === ')' && --depth === 0) break
      const args = sel.slice(i + m[0].length + 1, j++)
      if (/^:(is|not|has)$/.test(m[0])) rest += splitTop(args).map(weight).join('') // selectors; :dir(rtl), :nth-child(2n) take none
    }
    i = j
  }
  return rest.replace(/[\s>+~*]/g, '')
}

test('#828-8: every selector weighs nothing but its pseudo-classes and pseudo-elements: no attribute, class, id or element outside :where()', () => {
  // Allowed outside :where(): pseudo-classes (:hover, :focus-visible, :focus-within, :disabled, :checked, :empty,
  // :not(:first-child), :dir(rtl), :popover-open…), so an interaction or element state keeps winning over a part's
  // resting rules wherever they sit (the registry copies these sections into separate files, loaded in any order);
  // and pseudo-elements (::after, ::backdrop, ::picker(select)…), which can't go inside :where(). A part's own state
  // attributes ([aria-selected], [data-highlighted], [aria-pressed]…) and the elements inside it (input, a) weigh
  // nothing: your CSS overrides them at any weight. The tokens' :root rules come before the parts and aren't checked.
  const all = selectors(css)
  expect(all.length).toBeGreaterThan(200)
  expect(all.filter((s) => weight(s) !== '')).toEqual([])
  // The checker sees weight where there is some.
  expect(["[data-part='tab']", ":where(a)[b]", ":where(a) input", ":where(a):not([b])", ":where(a) b::after"].map(weight)).toEqual(["[data-part='tab']", '[b]', 'input', '[b]', 'b'])
  expect([":where(a[b]):hover", ":where(a b)::after", ":where(a) :where(b:is(c))", ":where(a) > :where(b):not(:first-child)", ':where(a b):dir(rtl)'].map(weight)).toEqual(['', '', '', '', ''])
})

test('forced colours (#828-1): a selected tab, a highlighted option and a selected suggestion are a Highlight fill (the colour, accent border and tint are dropped there)', () => {
  const forced = [...rulesPart.matchAll(/@media \(forced-colors: active\) \{([\s\S]*?\}\s*)\}/g)].map((m) => m[1]).join('')
  for (const sel of ["[data-part='tab'][aria-selected='true'])", "[data-part='option'][data-highlighted])", "[data-part='suggestion'][aria-selected='true'])"]) {
    const i = forced.indexOf(`:where(${sel} {`)
    expect(i, sel).toBeGreaterThanOrEqual(0)
    expect(forced.slice(i), sel).toMatch(/^[^}]*forced-color-adjust: none;[^}]*background: Highlight;\s*color: HighlightText;/)
    expect(forced, sel).toContain(`:where(${sel} * {\n      color: inherit;`)
  }
  // The focus ring is CanvasText in forced colours, set beside the ring itself (the focus section every copied file
  // starts with), so it beats --ui-ring on a filled state whichever file loads last.
  expect(rulesPart.slice(0, rulesPart.indexOf('/* end part */')).replace(/\/\*[\s\S]*?\*\//g, '')).toMatch(/@media \(forced-colors: active\) \{\s*:where\(\[data-part\]\):focus-visible,\s*:where\(\[data-part\]\) :focus-visible \{\s*outline-color: CanvasText;/)
  // The selected tab keeps its underline, in Highlight; the picked option's check takes HighlightText on the fill.
  expect(forced).toMatch(/:where\(\[data-part='tab'\]\[aria-selected='true'\]\) \{[^}]*border-bottom-color: Highlight;/)
  expect(forced).toMatch(/:where\(\[data-part='option'\]\[data-highlighted\]\)::after \{[^}]*border-color: HighlightText;/)
})

test('select: its own chevron, muted and inset like the text, in place of the browser\'s arrow', () => {
  const block = blockOf(":where(select[data-part='control'])")
  expect(block).toMatch(/appearance: none;/)
  expect(block).toMatch(/padding-inline-end: calc\(var\(--ui-space\) \* 8\);/)
  expect(block).toMatch(/linear-gradient\(45deg, transparent 50%, var\(--ui-muted\) 50%\)/)
  expect(block).toMatch(/background-repeat: no-repeat;/)
})

test('#1203: the README links the component gallery on ui.clarusjs.com and the parts reference on clarusjs.com', () => {
  const readme = readFileSync(resolve(import.meta.dirname, '../README.md'), 'utf8')
  expect(readme).toContain('https://ui.clarusjs.com/components')
  expect(readme).not.toContain('Every component, live: https://clarusjs.com/components/dialog')
})

const section = (name: string) => css.slice(css.indexOf(`/* part: ${name} */`), css.indexOf('/* end part */', css.indexOf(`/* part: ${name} */`)))

test('#863 #910: overlays fade and scale in and out with CSS only (starting style, display and overlay allow-discrete), exiting in ≤ 150 ms', () => {
  for (const [part, sel] of [['dialog', 'dialog'], ['popover', 'popover'], ['tooltip', 'tooltip'], ['preview-card', 'preview-card'], ['menu', 'menu-list'], ['combobox', 'listbox'], ['autocomplete', 'listbox']] as const) {
    const s = section(part)
    expect(s, part).toMatch(new RegExp(`@starting-style \\{[^}]*\\[data-part='${sel}'\\][^{]*\\{[^}]*opacity: 0;[^}]*scale: 0?\\.96`))
    expect(s, part).toMatch(/display var\(--ui-duration-fast\) \S+ allow-discrete/)
    if (part !== 'combobox' && part !== 'autocomplete') expect(s, part).toMatch(/overlay var\(--ui-duration-fast\) \S+ allow-discrete/)
  }
  expect(section('dialog')).toMatch(/::backdrop \{[^}]*opacity: 0/) // the backdrop fades with it
  // The sheet slides both ways (a transition, not an enter-only animation)
  expect(section('sheet')).not.toMatch(/animation:|@keyframes/)
  expect(section('sheet')).toMatch(/translate: -100% 0/)
  // Whatever order the copies load in, a sheet's transitions are its own: the dialog's and swipe's rules leave it out
  expect(section('dialog')).toMatch(/:where\(\[data-part='dialog'\]:not\(\[data-side\]\)\)/)
  expect(section('swipe')).toMatch(/:where\(\[data-swipe\]:not\(\[data-swiping\], dialog\[data-side\]\)\)/)
  expect(css).toMatch(/--ui-duration-fast: (1[0-4]\d|150)ms/)
  expect(css).not.toContain('@container anchored') // lightningcss rejects it
})

test('#910: accordion items open and close to their height with no JavaScript (::details-content, interpolate-size)', () => {
  const s = section('accordion')
  expect(s).toMatch(/interpolate-size: allow-keywords/)
  expect(s).toMatch(/\[data-part='accordion-item'\]\)::details-content \{[^}]*block-size: 0;[^}]*content-visibility var\(--ui-duration-normal\) \S+ allow-discrete/)
  expect(s).toMatch(/\[data-part='accordion-item'\]\[open\]\)::details-content \{[^}]*block-size: auto/)
})

test('#910: reduced motion stops the overlays\' and panels\' pseudo-elements too (::backdrop, ::details-content)', () => {
  const s = section('motion')
  expect(s).toMatch(/::backdrop/)
  expect(s).toMatch(/::details-content/)
})

// #1590 review: the motion part's reduced-motion rule reaches parts and their descendants, not their ::before or
// ::after; one with a transition of its own (the tabs' indicator) stops it there itself.
test('a ::before or ::after with its own transition has none under reduced motion', () => {
  const moving = [...css.matchAll(/^\s*([^{}@/]*::(?:after|before))\s*\{[^}]*\btransition:/gm)].map((m) => m[1]!.trim())
  const reduced = [...css.matchAll(/@media \(prefers-reduced-motion: reduce\) \{([\s\S]*?)\n {2}\}/g)].map((m) => m[1]).join('\n')
  expect(moving.length).toBeGreaterThan(0)
  for (const sel of moving) expect(reduced, sel).toMatch(new RegExp(`${sel.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\s*\\{[^}]*transition: none`))
})

test('#1760: a required field marks its label (required or aria-required on its control), in --ui-required, falling back to --ui-danger, with no spoken text', () => {
  const rule = /:where\(\[data-part='field'\], \[data-part='select'\]\):where\(:has\(> \[data-part='control'\]:is\(\[required\], \[aria-required='true'\]\)\)\) > :where\(\[data-part='label'\]\)::after \{([^}]*)\}/.exec(css)?.[1]
  expect(rule).toBeDefined()
  expect(rule).toContain("content: '*' / ''") // decoration: the control's own required state is what's announced
  expect(rule).toContain('color: var(--ui-required, var(--ui-danger))')
})

test('#1253: a field with a prefix or suffix (a child with no data-part) lays it in a row with its control, joined into one box', () => {
  const adorned = ":where([data-part='field']:has(> :not([data-part], [data-cl-message])))"
  expect(css).toContain(`${adorned} {\n    grid-template-columns: auto 1fr auto;`)
  expect(css).toContain(`${adorned} > :where([data-part='control']) {\n    grid-column: 2;`)
})

test('#1257: a loading toast spins its icon, and stops under reduced motion', () => {
  const spin = ":where([data-part='toast'][data-type='loading']) :where([data-part='toast-icon']) > :where(svg) {\n    animation: ui-spin calc(var(--ui-duration-normal) * 5) linear infinite;"
  expect(css).toContain(spin)
  expect(css).toMatch(/@keyframes ui-spin \{\s*to \{\s*rotate: 1turn;/)
  expect(css).toMatch(/@media \(prefers-reduced-motion: reduce\) \{\s*:where\(\[data-part='toast'\]\[data-type='loading'\]\) :where\(\[data-part='toast-icon'\]\) > :where\(svg\) \{\s*animation: none;/)
})

// Vite 8 minifies CSS with Lightning CSS, which writes :dir(rtl) as :lang(ar, he, …) for its browser targets: a
// dir="rtl" attribute never matches that, so right to left rules go by the attribute (in :where(), as every selector
// here; each follows the rule it overrides).
test('right to left rules go by the dir attribute, never :dir() (lowered to :lang() in a build)', () => {
  expect(css).not.toMatch(/:dir\(/)
  expect(css).toContain(":where([data-part='menu-sub-icon']):where([dir='rtl'] *, [dir='rtl'])")
})

// #911·6, #910·8: what slides moves on the compositor. The tabs and nav indicators scale (from a unitless width the
// primitives set) and the switch thumb translates; only height: auto (details, a toast collapsing) animates a size.
test('#911: transitions never animate width or an inset; the indicators scale and the switch thumb translates', () => {
  for (const [, v] of css.matchAll(/transition(?:-property)?:\s*([^;]+);/g)) {
    expect(v, v).not.toMatch(/(?<![-\w])(width|height|inset(-[a-z-]+)?|left|right|top|bottom)(?![-\w])/)
  }
  expect(css).toMatch(/\[data-part='nav-indicator'\]\) \{[^}]*width: 1px;[^}]*transform: translateX\(var\(--ui-nav-indicator-x, 0\)\) scaleX\(var\(--ui-nav-indicator-scale, 0\)\);[^}]*transform-origin: 0 0;/)
  expect(css).toMatch(/\[data-indicator\]\)::after \{[^}]*width: 1px;[^}]*transform: translateX\(var\(--ui-tab-x, 0\)\) scaleX\(var\(--ui-tab-scale, 0\)\);[^}]*transform-origin: 0 0;/)
  expect(css).toMatch(/\[data-part='switch'\] input\)::after \{[^}]*transition: translate /)
  expect(css).toMatch(/\[data-part='switch'\] input\):checked::after \{[^}]*translate: /)
  expect(css).toMatch(/\[data-part='switch'\] input:where\(\[dir='rtl'\] \*, \[dir='rtl'\]\)\):checked::after \{[^}]*translate: calc\(-1 \* /)
})

// #911·6: reduced motion takes away movement, not every change: opacity and colour fades stay (WCAG 2.3.3 is about
// motion), shortened; what moves (transform, translate, scale, sizes) changes at once.
test('#911: under reduced motion parts keep their opacity and colour fades, and nothing moves', () => {
  const s = section('motion')
  expect(s).not.toContain('transition: none !important')
  expect(s).toMatch(/transition-property: opacity, color, background-color, border-color, outline-color, box-shadow !important;/)
  expect(s).toMatch(/transition-duration: var\(--ui-duration-fast\) !important;/)
})
