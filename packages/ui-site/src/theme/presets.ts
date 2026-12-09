// The builder's presets: every token in light and dark. teal is theme.css exactly (a test checks it); the others change
// the brand colour and its text (the tints follow it), and pass WCAG AA on every pair the builder checks (also tested).
import type { Theme } from './model.ts'

const teal: Theme = {
  light: {
    'font': 'system-ui, sans-serif',
    'font-heading': 'var(--ui-font)',
    'font-mono': 'ui-monospace, monospace',
    'font-size': '0.875rem',
    'radius': '8px',
    'space': '4px',
    'bg': '#ffffff',
    'raised': '#ffffff',
    'overlay': '#ffffff',
    'fg': '#112323',
    'muted': '#576869',
    'border': '#c6d3d3',
    'accent': '#0b6e70',
    'accent-fg': '#ffffff',
    'danger': '#b42318',
    'shadow': '0 8px 24px rgb(0 0 0 / 0.14)',
    'danger-fg': '#ffffff',
    'input': '#869595',
    'success': '#067647',
    'success-fg': '#ffffff',
    'warning': '#8d5e00',
    'warning-fg': '#ffffff',
    'info': '#1f68bc',
    'info-fg': '#ffffff',
    'chart-1': '#0b6e70',
    'chart-2': '#c2410c',
    'chart-3': '#4f46e5',
    'chart-4': '#a21caf',
    'chart-5': '#15803d',
  },
  dark: {
    'bg': '#121a1a',
    'raised': '#1b2424',
    'overlay': '#252d2d',
    'fg': '#e6eded',
    'muted': '#9aa8a8',
    'border': '#2c3a3a',
    'accent': '#69a8a9',
    'accent-fg': '#0b1415',
    'danger': '#ff8a80',
    'shadow': '0 8px 24px rgb(0 0 0 / 0.5)',
    'danger-fg': '#0b1415',
    'input': '#6b7f7f',
    'success': '#47cd89',
    'success-fg': '#0b1415',
    'warning': '#fdb022',
    'warning-fg': '#0b1415',
    'info': '#80bdfb',
    'info-fg': '#0b1415',
    'chart-1': '#69a8a9',
    'chart-2': '#fdba74',
    'chart-3': '#a5b4fc',
    'chart-4': '#f0abfc',
    'chart-5': '#86efac',
  },
}

/** teal with another brand colour and its text (its ring and tints follow it: DERIVED in model.ts). */
function brand(light: [accent: string, fg: string], dark: [accent: string, fg: string]): Theme {
  const tint = (set: Record<string, string>, [accent, fg]: [string, string]) => ({ ...set, accent, 'accent-fg': fg })
  return { light: tint(teal.light, light), dark: tint(teal.dark, dark) }
}

export const presets = {
  teal,
  indigo: brand(['#4f46e5', '#ffffff'], ['#818cf8', '#0b1415']),
  rose: brand(['#be123c', '#ffffff'], ['#fb7185', '#0b1415']),
  amber: brand(['#b45309', '#ffffff'], ['#fbbf24', '#0b1415']),
  green: brand(['#15803d', '#ffffff'], ['#4ade80', '#0b1415']),
  neutral: brand(['#18181b', '#ffffff'], ['#fafafa', '#18181b']),
} satisfies Record<string, Theme>

export type PresetName = keyof typeof presets
