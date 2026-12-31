// The sidebar groups' icons: each name is a Lucide icon <icon> draws, and component libraries get names for their usual groups.
import { resolve } from 'node:path'
import { expect, test } from 'vitest'
import { resolveIcon } from 'clarusjs/icons'
import { GROUP_ICONS } from '../src/parts/icons.ts'

test('every group icon is in the Lucide set the theme depends on (#2135)', () => {
  const from = resolve(import.meta.dirname, '../src/parts/icon.tscl')
  for (const [name, icon] of Object.entries(GROUP_ICONS)) expect(resolveIcon(icon, from), `${name}: ${icon}`).toHaveProperty('data')
})

test("names for a component library's groups: form, pointer, table, panel, overlay, menu, chart, message, image, grid", () => {
  for (const name of ['form', 'pointer', 'table', 'panel', 'overlay', 'menu', 'chart', 'message', 'image', 'grid']) expect(GROUP_ICONS, name).toHaveProperty(name)
})
