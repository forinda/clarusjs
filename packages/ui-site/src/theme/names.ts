// The --ui-* input tokens (without the --ui- prefix): what a theme sets. The rest are scales (SCALE) or derived from
// these (DERIVED), both in model.ts.
export const TOKEN_NAMES = [
  'font', 'radius', 'bg', 'raised', 'overlay', 'fg', 'muted', 'border', 'accent', 'accent-fg', 'danger', 'shadow',
  'danger-fg', 'input', 'font-heading', 'font-mono', 'font-size', 'success', 'success-fg', 'warning', 'warning-fg', 'info', 'info-fg', 'space',
  'chart-1', 'chart-2', 'chart-3', 'chart-4', 'chart-5',
] as const
