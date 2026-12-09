import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { expect, test } from 'vitest'

const read = (path: string) => readFileSync(resolve(import.meta.dirname, path), 'utf8')
import { collapse, tokenRules } from './css.ts'


test('theme.css is ui.css\'s token rules, light and dark', () => {
  const theme = read('../src/theme.css')
  expect(collapse(theme)).toBe(tokenRules(read('../../ui/src/ui.css')))
  for (const token of ['bg', 'fg', 'muted', 'border', 'accent', 'accent-fg', 'accent-soft', 'danger', 'radius', 'shadow', 'font']) {
    expect(theme).toContain(`--ui-${token}:`)
  }
})

test('theme builder: names.ts lists the 29 input tokens theme.css defines (the scales, SCALE, come from --ui-space, --ui-radius and constants)', async () => {
  const { TOKEN_NAMES } = await import('../src/theme/names.ts')
  const { SCALE } = await import('../src/theme/model.ts')
  const scale = SCALE.map(([k]) => k)
  const root = read('../src/theme.css').match(/:root \{([^}]*)\}/)![1]!
  const defined = [...root.matchAll(/--ui-([\w-]+):/g)].map((m) => m[1]!)
  expect([...TOKEN_NAMES].sort()).toEqual(defined.filter((n) => !scale.includes(n)).sort())
  expect(TOKEN_NAMES).toHaveLength(29)
  expect(root).toContain('--ui-space: 4px;')
  expect(root).toContain('--ui-space-4: calc(var(--ui-space) * 4);')
  // Control heights follow the spacing unit too (30, 36 and 44px at 4px), never below 24px.
  expect(root).toContain('--ui-control-sm: max(24px, calc(var(--ui-space) * 7.5));')
  expect(root).toContain('--ui-control-md: max(24px, calc(var(--ui-space) * 9));')
  expect(root).toContain('--ui-control-lg: max(24px, calc(var(--ui-space) * 11));')
})

test('theme builder: tailwind.css maps every colour token, the radius and the fonts into @theme inline', () => {
  const tw = read('../src/tailwind.css')
  expect(tw).toMatch(/@theme inline \{/)
  const map: Record<string, string> = {
    background: 'bg', foreground: 'fg', card: 'card', 'card-foreground': 'card-fg', popover: 'popover', 'popover-foreground': 'popover-fg',
    primary: 'accent', 'primary-foreground': 'accent-fg', secondary: 'secondary', 'secondary-foreground': 'secondary-fg',
    muted: 'muted-bg', 'muted-foreground': 'muted', accent: 'accent-soft', 'accent-foreground': 'accent-soft-fg',
    destructive: 'danger', 'destructive-foreground': 'danger-fg', border: 'border', input: 'input', ring: 'ring',
    sidebar: 'sidebar', 'sidebar-foreground': 'sidebar-fg', 'sidebar-accent': 'sidebar-accent', 'sidebar-accent-foreground': 'sidebar-accent-fg',
    'sidebar-border': 'sidebar-border', success: 'success', 'success-foreground': 'success-fg', warning: 'warning', 'warning-foreground': 'warning-fg',
    info: 'info', 'info-foreground': 'info-fg',
  }
  for (const [tw_, ui] of Object.entries(map)) expect(tw, tw_).toContain(`--color-${tw_}: var(--ui-${ui});`)
  for (const n of [1, 2, 3, 4, 5]) expect(tw).toContain(`--color-chart-${n}: var(--ui-chart-${n});`)
  expect(tw).toContain('--radius-lg: var(--ui-radius);')
  expect(tw).toContain('--spacing: var(--ui-space);') // p-4, gap-6…: the same steps as the components
  for (const [f, ui] of [['sans', 'font'], ['heading', 'font-heading'], ['mono', 'font-mono']]) expect(tw).toContain(`--font-${f}: var(--ui-${ui});`)
})
