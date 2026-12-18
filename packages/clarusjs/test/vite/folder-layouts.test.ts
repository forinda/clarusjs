// A page's folder layouts and its app's root, for the editor (#847): the language server and the content mapper.
import { mkdirSync, mkdtempSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { resolve } from 'node:path'
import { expect, test } from 'vitest'
import { appRootOf, folderLayouts } from '../../src/vite/folder-layouts.ts'

test('appRootOf: the folder above src/pages, with either separator (TypeScript hands Windows paths with /)', () => {
  expect(appRootOf('/app/src/pages/docs/a.tscl')).toBe('/app')
  expect(appRootOf('D:/a/repo/site/src/pages/docs/a.tscl')).toBe('D:/a/repo/site')
  expect(appRootOf('D:\\a\\repo\\site\\src\\pages\\docs\\a.tscl')).toBe('D:\\a\\repo\\site')
  expect(appRootOf('/repo/src/pages/x/src/pages/a.tscl')).toBe('/repo/src/pages/x') // the innermost
  expect(appRootOf('/src/pages/a.tscl')).toBe('/')
  expect(appRootOf('C:/src/pages/a.tscl')).toBe('C:/') // a drive's root, not C: (that drive's current folder)
  expect(appRootOf('C:\\src\\pages\\a.tscl')).toBe('C:\\')
  expect(appRootOf('/app/src/components/a.tscl')).toBeUndefined()
})

test('folderLayouts: outermost first, as root paths; none for a + file or a file outside src/pages', () => {
  const root = mkdtempSync(resolve(tmpdir(), 'cl-folder-layouts-'))
  mkdirSync(resolve(root, 'src/pages/docs/deep'), { recursive: true })
  writeFileSync(resolve(root, 'src/pages/+layout.tscl'), '<slot />\n')
  writeFileSync(resolve(root, 'src/pages/docs/+layout.tscl'), '<slot />\n')
  expect(folderLayouts(root, resolve(root, 'src/pages/docs/deep/a.tscl'))).toEqual(['/src/pages/+layout.tscl', '/src/pages/docs/+layout.tscl'])
  expect(folderLayouts(root, resolve(root, 'src/pages/docs/+layout.tscl'))).toBeUndefined()
  expect(folderLayouts(root, resolve(root, 'src/a.tscl'))).toBeUndefined()
})

test('#847·8: X.tscl counts as inside X/: admin.tscl gets admin/+layout.tscl, as /admin\'s guards and config layouts already do', () => {
  const root = mkdtempSync(resolve(tmpdir(), 'clarus-fl-'))
  for (const f of ['src/pages/+layout.tscl', 'src/pages/admin/+layout.tscl', 'src/pages/blog/[slug]/+layout.tscl']) {
    mkdirSync(resolve(root, f, '..'), { recursive: true })
    writeFileSync(resolve(root, f), '<slot />\n')
  }
  expect(folderLayouts(root, resolve(root, 'src/pages/admin.tscl'))).toEqual(['/src/pages/+layout.tscl', '/src/pages/admin/+layout.tscl'])
  expect(folderLayouts(root, resolve(root, 'src/pages/blog/[slug].md'))).toEqual(['/src/pages/+layout.tscl', '/src/pages/blog/[slug]/+layout.tscl'])
  // index.tscl is its folder's page already; other names don't borrow a sibling folder's layout.
  expect(folderLayouts(root, resolve(root, 'src/pages/index.tscl'))).toEqual(['/src/pages/+layout.tscl'])
  expect(folderLayouts(root, resolve(root, 'src/pages/administrator.tscl'))).toEqual(['/src/pages/+layout.tscl'])
})
