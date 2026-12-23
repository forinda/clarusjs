// A theme: every --ui- token's value in light and dark (tokens without a mode, like fonts and radius, are in light
// only). Turned into theme.css text, a dark set from a light one, a WCAG contrast check, and a compact link.
import { TOKEN_NAMES } from './names.ts'
import { presets, type PresetName } from './presets.ts'
import { DENSITIES, FONTS, HEADINGS, MONOS, SHADOWS, SIZES } from './options.ts'

export type Mode = 'light' | 'dark'
export type Theme = { light: Record<string, string>; dark: Record<string, string> }

/** Tokens with one value for both modes. */
export const MODELESS = ['font', 'font-heading', 'font-mono', 'font-size', 'radius', 'space']
/** The spacing scale: --ui-space-N = N × --ui-space, written in the same rule as the unit. */
export const SPACE_STEPS = [1, 2, 3, 4, 5, 6, 8, 10, 12]
/** Control heights (buttons, inputs, selects) as multiples of --ui-space: 30, 36 and 44px at 4px; never below 24px. */
export const CONTROL_SIZES: [size: 'sm' | 'md' | 'lg', steps: number][] = [['sm', 7.5], ['md', 9], ['lg', 11]]
/**
 * The scales, as [token, value]: spacing and control heights from --ui-space, radii from --ui-radius, then motion,
 * type, layers and focus. Computed where they're declared, so wherever a unit changes, declare these too.
 */
export const SCALE: [name: string, value: string][] = [
  ...SPACE_STEPS.map((n): [string, string] => [`space-${n}`, `calc(var(--ui-space) * ${n})`]),
  ...CONTROL_SIZES.map(([size, n]): [string, string] => [`control-${size}`, `max(24px, calc(var(--ui-space) * ${n}))`]),
  ['type-ratio', '1.2'],
  ['display-ratio', 'var(--ui-type-ratio)'],
  ['text-xs', 'calc(var(--ui-font-size) - 0.125rem)'],
  ['text-sm', 'calc(var(--ui-font-size) - 0.0625rem)'],
  ['text-md', 'var(--ui-font-size)'],
  ['text-lg', 'calc(var(--ui-font-size) * var(--ui-type-ratio))'],
  ['text-xl', 'calc(var(--ui-text-lg) * var(--ui-type-ratio))'],
  ['text-2xl', 'calc(var(--ui-text-xl) * var(--ui-type-ratio))'],
  ['text-3xl', 'calc(var(--ui-text-2xl) * var(--ui-display-ratio))'],
  ['text-4xl', 'calc(var(--ui-text-3xl) * var(--ui-display-ratio))'],
  ['tracking-normal', '-0.01em'],
  ['tracking-tight', '-0.02em'],
  ['leading-tight', '1.25'],
  ['leading-normal', '1.5'],
  ['weight-regular', '400'],
  ['weight-medium', '500'],
  ['weight-semibold', '600'],
  ['weight-bold', '700'],
  ['radius-sm', 'calc(var(--ui-radius) / 2)'],
  ['radius-md', 'var(--ui-radius)'],
  ['radius-lg', 'calc(var(--ui-radius) * 1.5)'],
  ['radius-full', '999px'],
  ['duration-fast', '150ms'],
  ['duration-normal', '200ms'],
  ['ease-standard', 'cubic-bezier(0.2, 0, 0, 1)'],
  ['ease-enter', 'cubic-bezier(0.05, 0.7, 0.1, 1)'],
  ['z-overlay', '50'],
  ['z-toast', '60'],
  ['focus-width', '2px'],
  ['focus-offset', '2px'],
]

/**
 * The tokens derived from the inputs (D2), as [token, value]: cards and sidebars sit on the raised surface, popovers on
 * the overlay, a neutral fill (subtle)
 * mixes a little text into it, and the accent brings its ring, hover and soft tint (kept for selection). toCss declares them on :where(:root, [data-theme], [data-ui-theme]) (or on its scope), so
 * a region that sets its own accent or theme recomputes them; any of them can still be overridden.
 */
export const DERIVED: [name: string, value: string][] = [
  // Each status role's soft container, mixed in oklab so it keeps the role's hue on a tinted background.
  ['danger-soft', 'color-mix(in oklab, var(--ui-danger) 12%, var(--ui-bg))'],
  ['danger-soft-fg', 'var(--ui-danger)'],
  ['warning-soft', 'color-mix(in oklab, var(--ui-warning) 12%, var(--ui-bg))'],
  ['warning-soft-fg', 'var(--ui-warning)'],
  ['success-soft', 'color-mix(in oklab, var(--ui-success) 12%, var(--ui-bg))'],
  ['success-soft-fg', 'var(--ui-success)'],
  ['info-soft', 'color-mix(in oklab, var(--ui-info) 12%, var(--ui-bg))'],
  ['info-soft-fg', 'var(--ui-info)'],
  ['subtle', 'color-mix(in oklab, var(--ui-fg) 6%, var(--ui-raised))'], // a neutral fill: secondary, muted surfaces, hovers; from raised, so it shows on cards and sidebars in dark
  ['card', 'var(--ui-raised)'],
  ['card-fg', 'var(--ui-fg)'],
  ['popover', 'var(--ui-overlay)'],
  ['popover-fg', 'var(--ui-fg)'],
  ['sidebar', 'var(--ui-raised)'],
  ['sidebar-fg', 'var(--ui-fg)'],
  ['sidebar-border', 'var(--ui-border)'],
  ['ring', 'var(--ui-accent)'],
  ['accent-hover', 'light-dark(color-mix(in oklch, var(--ui-accent), black 10%), color-mix(in oklch, var(--ui-accent), white 20%))'],
  ['accent-soft', 'color-mix(in oklab, var(--ui-accent) 12%, var(--ui-bg))'],
  ['accent-soft-fg', 'var(--ui-fg)'],
  ['secondary', 'var(--ui-subtle)'],
  ['secondary-fg', 'var(--ui-fg)'],
  ['muted-bg', 'var(--ui-subtle)'],
  ['sidebar-accent', 'var(--ui-accent-soft)'],
  ['sidebar-accent-fg', 'var(--ui-accent-soft-fg)'],
]

/** Text/background pairs the builder checks for contrast (WCAG AA, 4.5:1). */
export const PAIRS: [fg: string, bg: string][] = [
  ['fg', 'bg'], ['muted', 'bg'], ['accent-fg', 'accent'], ['danger-fg', 'danger'], ['success-fg', 'success'],
  ['warning-fg', 'warning'], ['info-fg', 'info'],
]

/** Non-text pairs the builder checks at 3:1 (WCAG 1.4.11): control boundaries and the focus ring against the background. */
export const NON_TEXT: [part: string, bg: string][] = [['input', 'bg'], ['accent', 'bg']] // the ring is the accent

const decl = (set: Record<string, string>, indent: string) => Object.entries(set).map(([k, v]) => `${indent}--ui-${k}: ${v};\n`).join('')
const under = (prefix: string, scope: string) => scope.split(',').map((s) => `${prefix} ${s.trim()}`).join(', ')

/**
 * theme.css text: the light rule, the dark rule for the OS setting, the dark rule for data-theme="dark", then (at the
 * root) the dark and light rules for a [data-theme] region, and the derived tokens.
 */
export function toCss(theme: Theme, scope = ':root'): string {
  const root = scope === ':root'
  const osDark = root ? ":root:not([data-theme='light'])" : under(":root:not([data-theme='light'])", scope)
  const toggleDark = root ? ":root[data-theme='dark']" : under(":root[data-theme='dark']", scope)
  const scale = `\n  /* Scales: steps of --ui-space (4px) and --ui-radius, set in the same rule so changing a unit rescales them. */\n${SCALE.map(([k, v]) => `  --ui-${k}: ${v};\n`).join('')}`
  const colours = Object.fromEntries(Object.entries(theme.light).filter(([k]) => !MODELESS.includes(k)))
  // A region with data-theme="dark" or "light" inside a page in the other mode.
  const regions = root
    ? `:where([data-theme='dark']) {\n  color-scheme: dark;\n${decl(theme.dark, '  ')}}\n:where([data-theme='light']) {\n  color-scheme: light;\n${decl(colours, '  ')}}\n`
    : ''
  const derived = `:where(${root ? ':root, [data-theme], [data-ui-theme]' : scope}) {\n${DERIVED.map(([k, v]) => `  --ui-${k}: ${v};\n`).join('')}}\n`
  // color-scheme: native controls (select popups, date pickers, scrollbars) follow light and dark too.
  return `${scope} {\n  color-scheme: light;\n${decl(theme.light, '  ')}${scale}}\n@media (prefers-color-scheme: dark) {\n  ${osDark} {\n    color-scheme: dark;\n${decl(theme.dark, '    ')}  }\n}\n${toggleDark} {\n  color-scheme: dark;\n${decl(theme.dark, '  ')}}\n${regions}${derived}`
}

/**
 * The site around the demos in the theme's accent, light and dark: the accent --ui- tokens, which the docs theme reads
 * too (header, sidebar, links; its --accent is an alias, its soft tint derived) as do the site's own components.
 * Saved with toCss(theme, SCOPE).
 */
export function siteCss(theme: Theme): string {
  const decls = (t: Theme['light'], pad: string) => `${pad}--ui-accent: ${t.accent};\n${pad}--ui-accent-fg: ${t['accent-fg']};\n`
  // html:root, one step more specific than the docs theme's :root rules: the saved theme's <style> is set early in
  // <head>, before the stylesheets, and must still win.
  return `html:root {\n${decls(theme.light, '  ')}}\n@media (prefers-color-scheme: dark) {\n  html:root:not([data-theme='light']) {\n${decls(theme.dark, '    ')}  }\n}\nhtml:root[data-theme='dark'] {\n${decls(theme.dark, '  ')}}\n`
}

// sRGB hex ⇄ OKLCH (Björn Ottosson's OKLab), enough to flip lightness and keep hue.
const lin = (v: number) => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4)
const gam = (v: number) => (v <= 0.0031308 ? 12.92 * v : 1.055 * v ** (1 / 2.4) - 0.055)
function toOklch(hex: string): [number, number, number] {
  const [r, g, b] = hex.slice(1).match(/../g)!.map((x) => lin(parseInt(x, 16) / 255)) as [number, number, number]
  const l = Math.cbrt(0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b)
  const m = Math.cbrt(0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b)
  const s = Math.cbrt(0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b)
  const L = 0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s
  const A = 1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s
  const B = 0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s
  return [L, Math.hypot(A, B), Math.atan2(B, A)]
}
export function fromOklch([L, C, h]: [number, number, number]): string {
  const A = C * Math.cos(h), B = C * Math.sin(h)
  const l = (L + 0.3963377774 * A + 0.2158037573 * B) ** 3
  const m = (L - 0.1055613458 * A - 0.0638541728 * B) ** 3
  const s = (L - 0.0894841775 * A - 1.291485548 * B) ** 3
  const rgb = [4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s, -1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s, -0.0041960863 * l - 0.7034186147 * m + 1.707614701 * s]
  return '#' + rgb.map((v) => Math.round(Math.min(1, Math.max(0, gam(v))) * 255).toString(16).padStart(2, '0')).join('')
}
const HEX = /^#[0-9a-f]{6}$/i
const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v))
const SURFACES = ['bg', 'card', 'popover', 'sidebar', 'accent-soft', 'secondary', 'muted-bg']
const LINES = ['border', 'sidebar-border']
const BRAND = ['accent', 'ring', 'danger', 'success', 'warning', 'info', 'chart-1', 'chart-2', 'chart-3', 'chart-4', 'chart-5']

/** A dark set from a light one: surfaces and text swap lightness (hue kept); brand colours get light enough to read. */
export function darkFrom(light: Record<string, string>): Record<string, string> {
  const out: Record<string, string> = {}
  const flip = (hex: string, lo: number, hi: number) => { const [L, C, h] = toOklch(hex); return fromOklch([clamp(1 - L, lo, hi), C, h]) }
  for (const [k, v] of Object.entries(light)) {
    if (MODELESS.includes(k)) continue
    if (k === 'shadow') out[k] = '0 8px 24px rgb(0 0 0 / 0.5)'
    else if (!HEX.test(v)) out[k] = v
    else if (SURFACES.includes(k)) out[k] = flip(v, 0.12, 0.3)
    else if (LINES.includes(k)) out[k] = flip(v, 0.3, 0.42)
    else if (k === 'input') out[k] = flip(v, 0.58, 0.62) // a control's boundary: 3:1 on the dark surfaces
    else if (BRAND.includes(k)) { const [L, C, h] = toOklch(v); out[k] = fromOklch([Math.max(L, 0.75), C, h]) }
    else if (k === 'muted') out[k] = flip(v, 0.72, 0.8)
    else out[k] = flip(v, 0.9, 0.97) // text: fg, card-fg, popover-fg, *-fg on surfaces
  }
  // Dark surfaces step lighter: raised (cards, sidebars) +0.04 L, overlay (popovers) +0.08 L, in the background's hue.
  if (out.bg) {
    const [L, C, h] = toOklch(out.bg)
    if ('raised' in light) out.raised = fromOklch([L + 0.04, C, h])
    if ('overlay' in light) out.overlay = fromOklch([L + 0.08, C, h])
  }
  // The accent: lighter and less saturated than in light (+0.2 L, chroma down 20%).
  if (out.accent && HEX.test(light.accent ?? '')) { const [L, C, h] = toOklch(light.accent!); out.accent = fromOklch([Math.max(L + 0.2, 0.68), C * 0.8, h]) }
  // Text on a brand colour turns dark once the brand colour is light.
  for (const k of ['accent-fg', 'danger-fg', 'success-fg', 'warning-fg', 'info-fg']) if (k in out) out[k] = out.bg ?? '#0b1415'
  return out
}

/** A #rrggbb colour's OKLCH lightness (0 to 1), chroma and hue in degrees. */
export function oklch(hex: string): [L: number, C: number, h: number] {
  const [L, C, h] = toOklch(hex)
  return [L, C, ((h * 180) / Math.PI + 360) % 360]
}

/** A colour from OKLCH (lightness 0 to 1, chroma, hue in degrees), as #rrggbb (clamped into sRGB). */
export const fromLch = ([L, C, h]: [number, number, number]): string => fromOklch([L, C, (h * Math.PI) / 180])

const TINTED = ['bg', 'raised', 'overlay', 'border', 'fg', 'muted', 'input']
/** The neutrals (surfaces, lines, text, control boundaries) with this chroma and hue, each keeping its lightness (#1210). */
export function tint(set: Record<string, string>, C: number, h: number): Record<string, string> {
  const out = { ...set }
  for (const k of TINTED) if (HEX.test(set[k] ?? '')) out[k] = fromLch([oklch(set[k]!)[0], C, h])
  return out
}
/** The neutrals' tint: the chroma and hue of the most tinted one (a grey has 0 and 0). */
export function tintOf(set: Record<string, string>): [C: number, h: number] {
  let best: [number, number] = [0, 0]
  for (const k of TINTED) if (HEX.test(set[k] ?? '')) { const [, C, h] = oklch(set[k]!); if (C > best[0]) best = [C, h] }
  return best[0] < 0.002 ? [0, 0] : best
}

const r = (v: number, digits: number) => Math.round(v * 10 ** digits) / 10 ** digits
const families = (v: string) => v.split(',').map((f) => f.trim().replace(/^['"]|['"]$/g, '')).filter(Boolean)
/**
 * The theme as Design Tokens Community Group JSON (format 2025.10, #1210), for design tools: each mode's colours as
 * OKLCH with their hex, the radii, space and type steps as dimensions, the fonts, weights and two typography
 * composites (body and heading) that refer to them.
 */
export function toDtcg(theme: Theme): string {
  const color = (set: Record<string, string>) => Object.fromEntries(Object.entries(set).filter(([k, v]) => !MODELESS.includes(k) && HEX.test(v)).map(([k, v]) => {
    const [L, C, h] = oklch(v)
    return [k, { $type: 'color', $value: { colorSpace: 'oklch', components: [r(L, 4), r(C, 4), r(h, 2)], hex: v } }]
  }))
  const dim = (value: number, unit: 'px' | 'rem') => ({ $type: 'dimension', $value: { value: r(value, 4), unit } })
  const l = theme.light
  const unit = parseFloat(l.space ?? '4px'), radius = parseFloat(l.radius ?? '8px'), base = parseFloat(l['font-size'] ?? '0.875rem'), ratio = 1.2
  const sizes: Record<string, number> = { xs: base - 0.125, sm: base - 0.0625, md: base }
  let step = base
  for (const k of ['lg', 'xl', '2xl', '3xl', '4xl']) sizes[k] = step *= ratio
  const body = families(l.font ?? 'system-ui, sans-serif')
  const heading = (l['font-heading'] ?? '').startsWith('var(') ? body : families(l['font-heading']!)
  return JSON.stringify({
    light: { color: color(theme.light) },
    dark: { color: color(theme.dark) },
    radius: { sm: dim(radius / 2, 'px'), md: dim(radius, 'px'), lg: dim(radius * 1.5, 'px'), full: dim(999, 'px') },
    space: Object.fromEntries(SPACE_STEPS.map((n) => [String(n), dim(n * unit, 'px')])),
    font: { body: { $type: 'fontFamily', $value: body }, heading: { $type: 'fontFamily', $value: heading }, mono: { $type: 'fontFamily', $value: families(l['font-mono'] ?? 'ui-monospace, monospace') } },
    'font-size': Object.fromEntries(Object.entries(sizes).map(([k, v]) => [k, dim(v, 'rem')])),
    'font-weight': Object.fromEntries([['regular', 400], ['medium', 500], ['semibold', 600], ['bold', 700]].map(([k, v]) => [k, { $type: 'fontWeight', $value: v }])),
    typography: {
      body: { $type: 'typography', $value: { fontFamily: '{font.body}', fontSize: '{font-size.md}', fontWeight: '{font-weight.regular}', lineHeight: 1.5, letterSpacing: { value: 0, unit: 'px' } } },
      heading: { $type: 'typography', $value: { fontFamily: '{font.heading}', fontSize: '{font-size.2xl}', fontWeight: '{font-weight.semibold}', lineHeight: 1.25, letterSpacing: { value: r(-0.01 * sizes['2xl']!, 4), unit: 'rem' } } },
    },
  }, null, 2)
}

/** A warning beside the contrast list (#1211): what the colour guidance warns against, and where it says why. */
export type Warning = { id: 'saturated-accent' | 'tinted-neutrals' | 'clashing-hues' | 'low-spread'; message: string; href: string }
const NEUTRALS = ['bg', 'raised', 'overlay', 'border', 'fg', 'muted']
const HUED = ['accent', 'danger', 'success', 'warning', 'info']
const COLOR = 'https://inspo.clarusjs.com/learn/color'

/**
 * One mode's warnings: an accent over 0.25 chroma, a neutral over 0.03, three or more saturated hues (chroma over 0.2,
 * families 45° apart) among the accent and status colours, and muted text too close to the body text (under 1.5× its
 * contrast). The presets raise none.
 */
export function warnings(set: Record<string, string>): Warning[] {
  const out: Warning[] = []
  const hex = (k: string) => (HEX.test(set[k] ?? '') ? set[k]! : undefined)
  const accent = hex('accent')
  if (accent && oklch(accent)[1] > 0.25) out.push({ id: 'saturated-accent', message: `The accent is very saturated (chroma ${oklch(accent)[1].toFixed(2)}): spend colour once, on the few things that act.`, href: COLOR })
  const tinted = NEUTRALS.filter((k) => hex(k) && oklch(hex(k)!)[1] > 0.03)
  if (tinted.length) out.push({ id: 'tinted-neutrals', message: `Tinted neutrals (${tinted.join(', ')}): keep their chroma between 0 and 0.03, so the accent is the only colour.`, href: COLOR })
  const families: number[] = []
  for (const k of HUED) {
    const v = hex(k)
    if (!v || oklch(v)[1] <= 0.2) continue
    const h = oklch(v)[2]
    if (!families.some((f) => Math.min(Math.abs(f - h), 360 - Math.abs(f - h)) < 45)) families.push(h)
  }
  if (families.length >= 3) out.push({ id: 'clashing-hues', message: `${families.length} saturated hues: at high chroma, three or more far-apart hues clash. Lower the status colours' chroma, or bring their hues closer.`, href: COLOR })
  if (hex('fg') && hex('muted') && hex('bg') && contrast(hex('fg')!, hex('bg')!) / contrast(hex('muted')!, hex('bg')!) < 1.5) {
    out.push({ id: 'low-spread', message: 'Muted text reads almost like body text: give the text levels more contrast between them.', href: 'https://inspo.clarusjs.com/learn/ui-principles#contrast-and-emphasis' })
  }
  return out
}

const luminance = (hex: string) => {
  const [r, g, b] = hex.slice(1).match(/../g)!.map((x) => lin(parseInt(x, 16) / 255)) as [number, number, number]
  return 0.2126 * r + 0.7152 * g + 0.0722 * b
}
/** WCAG contrast ratio of two #rrggbb colours (1 to 21). */
export function contrast(fg: string, bg: string): number {
  const [a, b] = [luminance(fg), luminance(bg)].sort((x, y) => y - x) as [number, number]
  return (a + 0.05) / (b + 0.05)
}

// A link carries the preset and only the tokens that differ from it: base~l!name!value~d!name!value (values
// URI-encoded). Decoding accepts known names only, #rrggbb for colours, and no ; } or < anywhere.
export function encode(theme: Theme, name: string): string {
  const base: PresetName = Object.hasOwn(presets, name) ? (name as PresetName) : 'teal'
  const parts: string[] = [base]
  for (const [mode, m] of [['light', 'l'], ['dark', 'd']] as const) {
    for (const [k, v] of Object.entries(theme[mode])) if (presets[base][mode][k] !== v) parts.push(`${m}!${k}!${encodeURIComponent(v)}`)
  }
  return parts.join('~')
}

const PX = /^\d{1,2}px$/ // radii, and text sizes in links made before they were rem
/** A value the builder could have produced: a #rrggbb colour, or one of its font, size, radius or shadow options. */
function allowed(name: string, value: string, m: 'l' | 'd'): boolean {
  if (name === 'font') return FONTS.some((f) => f.value === value)
  if (name === 'font-heading') return HEADINGS.some((f) => f.value === value)
  if (name === 'font-mono') return MONOS.some((f) => f.value === value)
  if (name === 'font-size') return SIZES.includes(value) || PX.test(value)
  if (name === 'radius') return PX.test(value)
  if (name === 'space') return DENSITIES.some((d) => d.value === value)
  if (name === 'shadow') return Object.values(SHADOWS).some((pair) => pair[m === 'l' ? 0 : 1] === value)
  return HEX.test(value)
}

/** After decoding: which shadow choice the theme holds, and which dark tokens were set by hand (kept on light edits). */
export function restore(theme: Theme, base: string = 'teal'): { shadow: keyof typeof SHADOWS; edited: string[] } {
  const preset = presets[(Object.hasOwn(presets, base) ? base : 'teal') as PresetName]
  const shadow = (Object.keys(SHADOWS) as (keyof typeof SHADOWS)[]).find((k) => SHADOWS[k][0] === theme.light.shadow && SHADOWS[k][1] === theme.dark.shadow) ?? 'soft'
  const generated = darkFrom(theme.light)
  const edited = Object.keys(theme.dark).filter((k) => k !== 'shadow' && theme.dark[k] !== preset.dark[k] && theme.dark[k] !== generated[k])
  return { shadow, edited }
}

export function decode(text: string): { base: PresetName; theme: Theme } | null {
  const [base, ...entries] = text.split('~')
  if (!base || !Object.hasOwn(presets, base)) return null
  const preset = presets[base as PresetName]
  const theme: Theme = { light: { ...preset.light }, dark: { ...preset.dark } }
  for (const entry of entries) {
    const [m, name, raw] = entry.split('!')
    if (DERIVED.some(([k]) => k === name)) continue // a link made before these were derived: they follow the accent now
    if ((m !== 'l' && m !== 'd') || !name || raw === undefined || !(TOKEN_NAMES as readonly string[]).includes(name)) return null
    let value: string
    try { value = decodeURIComponent(raw) } catch { return null }
    if (m === 'd' && MODELESS.includes(name)) return null
    if (!allowed(name, value, m)) return null
    theme[m === 'l' ? 'light' : 'dark'][name] = value
  }
  return { base: base as PresetName, theme }
}

/**
 * What a custom brand colour brings with it: text that reads on it (white or near-black, whichever passes 4.5:1). Its
 * focus ring, hover and soft tint follow it in CSS (DERIVED).
 */
export function brandTokens(accent: string): Record<'accent' | 'accent-fg', string> {
  return { accent, 'accent-fg': contrast('#ffffff', accent) >= 4.5 ? '#ffffff' : '#111827' }
}
