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
/** Control heights (buttons, inputs, selects) as multiples of --ui-space: 30, 36 and 44px at 4px. */
export const CONTROL_SIZES: [size: 'sm' | 'md' | 'lg', steps: number][] = [['sm', 7.5], ['md', 9], ['lg', 11]]
/**
 * The scales, as [token, value]: spacing and control heights from --ui-space, radii from --ui-radius, then motion,
 * type, layers and focus. Computed where they're declared, so wherever a unit changes, declare these too.
 */
export const SCALE: [name: string, value: string][] = [
  ...SPACE_STEPS.map((n): [string, string] => [`space-${n}`, `calc(var(--ui-space) * ${n})`]),
  ...CONTROL_SIZES.map(([size, n]): [string, string] => [`control-${size}`, `calc(var(--ui-space) * ${n})`]),
  ['type-ratio', '1.2'],
  ['text-xs', 'calc(var(--ui-font-size) - 0.125rem)'],
  ['text-sm', 'calc(var(--ui-font-size) - 0.0625rem)'],
  ['text-md', 'var(--ui-font-size)'],
  ['text-lg', 'calc(var(--ui-font-size) * var(--ui-type-ratio))'],
  ['text-xl', 'calc(var(--ui-text-lg) * var(--ui-type-ratio))'],
  ['text-2xl', 'calc(var(--ui-text-xl) * var(--ui-type-ratio))'],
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

/** Text/background pairs the builder checks for contrast (WCAG AA, 4.5:1). */
export const PAIRS: [fg: string, bg: string][] = [
  ['fg', 'bg'], ['muted', 'bg'], ['accent-fg', 'accent'], ['secondary-fg', 'secondary'], ['card-fg', 'card'],
  ['popover-fg', 'popover'], ['accent-soft-fg', 'accent-soft'], ['danger-fg', 'danger'], ['success-fg', 'success'],
  ['warning-fg', 'warning'], ['sidebar-fg', 'sidebar'], ['sidebar-accent-fg', 'sidebar-accent'],
]

/** Non-text pairs the builder checks at 3:1 (WCAG 1.4.11): control boundaries and the focus ring against the background. */
export const NON_TEXT: [part: string, bg: string][] = [['input', 'bg'], ['ring', 'bg']]

const decl = (set: Record<string, string>, indent: string) => Object.entries(set).map(([k, v]) => `${indent}--ui-${k}: ${v};\n`).join('')
const under = (prefix: string, scope: string) => scope.split(',').map((s) => `${prefix} ${s.trim()}`).join(', ')

/** theme.css text: the light rule, the dark rule for the OS setting, and the dark rule for data-theme="dark". */
export function toCss(theme: Theme, scope = ':root'): string {
  const root = scope === ':root'
  const osDark = root ? ":root:not([data-theme='light'])" : under(":root:not([data-theme='light'])", scope)
  const toggleDark = root ? ":root[data-theme='dark']" : under(":root[data-theme='dark']", scope)
  const scale = `\n  /* Scales: steps of --ui-space (4px) and --ui-radius, set in the same rule so changing a unit rescales them. */\n${SCALE.map(([k, v]) => `  --ui-${k}: ${v};\n`).join('')}`
  // color-scheme: native controls (select popups, date pickers, scrollbars) follow light and dark too.
  return `${scope} {\n  color-scheme: light;\n${decl(theme.light, '  ')}${scale}}\n@media (prefers-color-scheme: dark) {\n  ${osDark} {\n    color-scheme: dark;\n${decl(theme.dark, '    ')}  }\n}\n${toggleDark} {\n  color-scheme: dark;\n${decl(theme.dark, '  ')}}\n`
}

/**
 * The site around the demos in the theme's accent, light and dark: the docs theme's --accent and --accent-soft (header,
 * sidebar, links) and the accent --ui- tokens (the site's own components). Saved with toCss(theme, SCOPE).
 */
export function siteCss(theme: Theme): string {
  // The docs theme's two, and this library's accent tokens for the site's own components (the Theme sheet's controls).
  const keys = ['accent', 'accent-fg', 'accent-soft', 'accent-soft-fg', 'ring'] as const
  const decls = (t: Theme['light'], pad: string) =>
    `${pad}--accent: ${t.accent};\n${pad}--accent-soft: ${t['accent-soft']};\n` + keys.map((k) => `${pad}--ui-${k}: ${t[k]};\n`).join('')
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
const BRAND = ['accent', 'ring', 'danger', 'success', 'warning', 'chart-1', 'chart-2', 'chart-3', 'chart-4', 'chart-5']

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
    else if (k === 'input') out[k] = flip(v, 0.54, 0.6) // a control's boundary: 3:1 on the dark background
    else if (BRAND.includes(k)) { const [L, C, h] = toOklch(v); out[k] = fromOklch([Math.max(L, 0.75), C, h]) }
    else if (k === 'muted') out[k] = flip(v, 0.72, 0.8)
    else out[k] = flip(v, 0.9, 0.97) // text: fg, card-fg, popover-fg, *-fg on surfaces
  }
  // Text on a brand colour turns dark once the brand colour is light.
  for (const k of ['accent-fg', 'danger-fg', 'success-fg', 'warning-fg']) if (k in out) out[k] = out.bg ?? '#0b1415'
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
 * What a custom brand colour brings with it, so a theme built from one colour stays whole: the focus ring, text that
 * reads on it (white or near-black, whichever passes 4.5:1), and a soft tint in its hue for hovers and selections, with
 * text that reads on that.
 */
export function brandTokens(accent: string): Record<'accent' | 'ring' | 'accent-fg' | 'accent-soft' | 'accent-soft-fg', string> {
  const [, , h] = toOklch(accent)
  const on = (bg: string) => (contrast('#ffffff', bg) >= 4.5 ? '#ffffff' : '#111827')
  const soft = fromOklch([0.95, 0.035, h])
  return { accent, ring: accent, 'accent-fg': on(accent), 'accent-soft': soft, 'accent-soft-fg': fromOklch([0.35, 0.09, h]) }
}
