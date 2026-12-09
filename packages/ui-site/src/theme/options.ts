// What the builder offers for the tokens that aren't colours. Links and saved themes are checked against these.
import { presets } from './presets.ts'

export type Option = { label: string; value: string; google?: string }
export const FONTS: Option[] = [
  { label: 'System', value: 'system-ui, sans-serif' },
  { label: 'Inter', value: "'Inter', system-ui, sans-serif", google: 'Inter' },
  { label: 'Geist', value: "'Geist', system-ui, sans-serif", google: 'Geist' },
  { label: 'Lora', value: "'Lora', Georgia, serif", google: 'Lora' },
  { label: 'Georgia', value: 'Georgia, serif' },
]
export const HEADINGS: Option[] = [{ label: 'Same as body', value: 'var(--ui-font)' }, ...FONTS]
export const MONOS: Option[] = [
  { label: 'System mono', value: 'ui-monospace, monospace' },
  { label: 'JetBrains Mono', value: "'JetBrains Mono', ui-monospace, monospace", google: 'JetBrains Mono' },
]
/** The base text size, in rem so it follows the reader's browser setting (13 to 18px at the default 16px). */
export const SIZES = ['0.8125rem', '0.875rem', '0.9375rem', '1rem', '1.125rem']
/** The spacing unit (--ui-space): every padding, margin and gap is a step of it. */
export const DENSITIES: Option[] = [
  { label: 'Compact', value: '3px' },
  { label: 'Default', value: '4px' },
  { label: 'Comfortable', value: '5px' },
]
/** [light, dark] shadow per choice. */
export const SHADOWS: Record<'none' | 'soft' | 'strong', [string, string]> = {
  none: ['none', 'none'],
  soft: [presets.teal.light.shadow!, presets.teal.dark.shadow!],
  strong: ['0 16px 40px rgb(0 0 0 / 0.28)', '0 16px 40px rgb(0 0 0 / 0.7)'],
}
