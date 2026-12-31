// The sidebar groups' icons (#369), by name, from Lucide (@iconify-json/lucide, ISC licence): <icon> draws each one at
// build time (#2135), so nothing here reaches the browser.
import type { GroupIcon } from '../nav.ts'

export const GROUP_ICONS = {
  info: 'lucide:info',
  code: 'lucide:code',
  box: 'lucide:box',
  shield: 'lucide:shield',
  download: 'lucide:download',
  book: 'lucide:book',
  terminal: 'lucide:terminal',
  sparkles: 'lucide:sparkles',
  layers: 'lucide:layers',
  wrench: 'lucide:wrench',
  rocket: 'lucide:rocket',
  file: 'lucide:file',
  form: 'lucide:text-cursor-input',
  pointer: 'lucide:mouse-pointer-click',
  table: 'lucide:table',
  panel: 'lucide:panels-top-left',
  overlay: 'lucide:app-window',
  menu: 'lucide:menu',
  chart: 'lucide:chart-column',
  message: 'lucide:message-square',
  image: 'lucide:image',
  grid: 'lucide:layout-grid',
} as const satisfies Record<GroupIcon, `lucide:${string}`>
