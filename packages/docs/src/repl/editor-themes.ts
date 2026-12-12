// The playground editor's settings (#1386): colour themes, font sizes and families, kept in localStorage. Every
// theme's colours are checked against its own background (test/repl-themes.test.ts: WCAG AA, 4.5:1).

export type Palette = {
  bg: string
  fg: string
  gutter: string // line numbers
  tag: string
  attr: string
  string: string
  keyword: string // script keywords, @if / @for blocks
  bind: string // functions, {{ holes }}
  literal: string // numbers, true, null
  comment: string
  accent: string // caret, selection, active line
}

export const palettes: Record<string, { label: string; colours: Palette }> = {
  light: {
    label: 'Light',
    colours: { bg: '#ffffff', fg: '#1f2328', gutter: '#6e7781', tag: '#0b6e70', attr: '#8a5a00', string: '#116329', keyword: '#0550ae', bind: '#6f42c1', literal: '#b3261e', comment: '#57606a', accent: '#0b6e70' },
  },
  dark: {
    label: 'Dark',
    colours: { bg: '#0d1117', fg: '#e6edf3', gutter: '#7d8590', tag: '#5fd3d5', attr: '#f2b705', string: '#7ee787', keyword: '#79c0ff', bind: '#d2a8ff', literal: '#ff8a80', comment: '#8b949e', accent: '#5fd3d5' },
  },
  'hc-light': {
    label: 'High contrast light',
    colours: { bg: '#ffffff', fg: '#000000', gutter: '#3d444c', tag: '#004f51', attr: '#6a4500', string: '#0b4b1f', keyword: '#003a8c', bind: '#4b2394', literal: '#8c1d16', comment: '#3d444c', accent: '#004f51' },
  },
  'hc-dark': {
    label: 'High contrast dark',
    colours: { bg: '#000000', fg: '#ffffff', gutter: '#c0c6cc', tag: '#7ff0f2', attr: '#ffd75f', string: '#9effa0', keyword: '#9fd3ff', bind: '#e2c6ff', literal: '#ffaaa0', comment: '#c0c6cc', accent: '#7ff0f2' },
  },
}

/** "site" follows the page: Light or Dark, as the site's theme (or the system's) is. */
export const THEMES = [{ key: 'site', label: 'Match site' }, ...Object.entries(palettes).map(([key, p]) => ({ key, label: p.label }))]

export const FONTS = [
  { key: 'jetbrains', label: 'JetBrains Mono', stack: "'JetBrains Mono', ui-monospace, monospace" },
  { key: 'system', label: 'System monospace', stack: 'ui-monospace, SFMono-Regular, Menlo, Consolas, monospace' },
  { key: 'fira', label: 'Fira Code (if installed)', stack: "'Fira Code', ui-monospace, monospace" },
  { key: 'cascadia', label: 'Cascadia Code (if installed)', stack: "'Cascadia Code', ui-monospace, monospace" },
  { key: 'menlo', label: 'Menlo (if installed)', stack: 'Menlo, ui-monospace, monospace' },
  { key: 'consolas', label: 'Consolas (if installed)', stack: 'Consolas, ui-monospace, monospace' },
]

/** How the panes sit (#1389); on phones the code and the preview are tabs whatever this is. */
export const LAYOUTS = [
  { key: 'side', label: 'Side by side' },
  { key: 'stacked', label: 'Stacked' },
  { key: 'preview', label: 'Preview only' },
]
/** The preview frame's width (#1389): the pane's, or a device's. */
export const DEVICES = [
  { key: 'full', label: 'Full width' },
  { key: '390', label: 'Phone · 390' },
  { key: '768', label: 'Tablet · 768' },
  { key: '1280', label: 'Laptop · 1280' },
]

export const SIZE = { min: 12, max: 24, default: 14 }

export type Settings = { theme: string; size: number; font: string; wrap: boolean; autoRun: boolean; layout: string; device: string }
export const defaults: Settings = { theme: 'site', size: SIZE.default, font: 'jetbrains', wrap: false, autoRun: true, layout: 'side', device: 'full' }

const KEY = 'clarusjs-repl-editor'

/** The saved settings, each checked (anything unknown or out of range is the default). */
export function load(): Settings {
  let saved: Partial<Settings> = {}
  try {
    saved = JSON.parse(localStorage.getItem(KEY) ?? '{}') ?? {}
  } catch {}
  return {
    theme: THEMES.some((t) => t.key === saved.theme) ? saved.theme! : defaults.theme,
    size: Number.isInteger(saved.size) && saved.size! >= SIZE.min && saved.size! <= SIZE.max ? saved.size! : defaults.size,
    font: FONTS.some((f) => f.key === saved.font) ? saved.font! : defaults.font,
    wrap: typeof saved.wrap === 'boolean' ? saved.wrap : defaults.wrap,
    autoRun: typeof saved.autoRun === 'boolean' ? saved.autoRun : defaults.autoRun,
    layout: LAYOUTS.some((l) => l.key === saved.layout) ? saved.layout! : defaults.layout,
    device: DEVICES.some((d) => d.key === saved.device) ? saved.device! : defaults.device,
  }
}

export function save(settings: Settings) {
  try {
    localStorage.setItem(KEY, JSON.stringify(settings))
  } catch {}
}

/** The palette a theme stands for, given whether the page is dark. */
export const paletteOf = (theme: string, dark: boolean): Palette => (palettes[theme] ?? palettes[dark ? 'dark' : 'light']).colours

/** The settings as CSS custom properties for the editor's box. Phones get 16px at least (iOS zooms into smaller). */
export function cssVars(settings: Settings, dark: boolean): Record<string, string> {
  const p = paletteOf(settings.theme, dark)
  const font = FONTS.find((f) => f.key === settings.font) ?? FONTS[0]
  return {
    ...Object.fromEntries(Object.entries(p).map(([k, v]) => [`--ed-${k}`, v])),
    '--ed-size': settings.size + 'px',
    '--ed-font': font.stack,
  }
}
