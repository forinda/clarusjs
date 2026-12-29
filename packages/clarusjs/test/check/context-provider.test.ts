// #864 P4: check warns where a page or layout uses a component that reads a context (without a default) and nothing
// around that use provides it, which fails at render. Silent wherever it can't tell (a package, a typed key it can't follow: #1749 follows the rest).
import { mkdirSync, mkdtempSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, resolve } from 'node:path'
import { expect, test, vi } from 'vitest'
import { check } from '../../src/cli/check.ts'

vi.setConfig({ testTimeout: 30_000 })
const typescript = resolve(import.meta.dirname, '../../node_modules/typescript')

function project(files: Record<string, string>): string {
  const root = mkdtempSync(resolve(tmpdir(), 'clarus-context-'))
  for (const [file, text] of Object.entries(files)) {
    mkdirSync(dirname(resolve(root, file)), { recursive: true })
    writeFileSync(resolve(root, file), text)
  }
  return root
}

const ITEM = '@context menu: { id: string }\n<li>{{ menu.id }}</li>\n'
const MENU = "<script lang=\"ts\">\n  provide('menu', { id: 'm' })\n</script>\n<ul><slot /></ul>\n"
const imp = (from: string, ...names: string[]) => names.map((n) => `@import ${n.replace(/-/g, '')} from '${from}${n}.tscl'\n`).join('')
const warnings = (root: string) => check({ root, typescript, lint: { 'multi-word-name': 'off' } }).diagnostics.filter((d) => d.code === 'context-provider')

test('#864: a reader used with no provider around it warns at the use, also through a component that uses it', () => {
  const root = project({
    'src/components/menu-item.tscl': ITEM,
    'src/components/bad-nav.tscl': `${imp('./', 'menu-item')}<nav><menuitem /></nav>\n`,
    'src/pages/index.tscl': `${imp('../components/', 'menu-item', 'bad-nav')}<div>\n  <menuitem />\n  <badnav />\n</div>\n`,
  })
  expect(warnings(root)).toEqual([
    { file: 'src/pages/index.tscl', line: 4, column: 3, severity: 'warning', code: 'context-provider', message: `<menuitem> reads context "menu" and nothing around it here provides it: put it inside a component that calls provide('menu', …), or give the read a default` },
    { file: 'src/pages/index.tscl', line: 5, column: 3, severity: 'warning', code: 'context-provider', message: `<badnav> reads context "menu" (through <menuitem>) and nothing around it here provides it: put it inside a component that calls provide('menu', …), or give the read a default` },
  ])
})

test('#864: a provider around the use, in a parent component, or in a layout, is silent; so is a read with a default', () => {
  const root = project({
    'src/components/menu-item.tscl': ITEM,
    'src/components/menu.tscl': MENU,
    'src/components/good-nav.tscl': `${imp('./', 'menu', 'menu-item')}<nav><menu><menuitem /></menu></nav>\n`,
    'src/components/soft-item.tscl': "@context menu: { id: string } = { id: 'none' }\n<li>{{ menu.id }}</li>\n",
    'src/pages/index.tscl': `${imp('../components/', 'menu', 'menu-item', 'good-nav', 'soft-item')}<div>\n  <menu><menuitem /></menu>\n  <goodnav />\n  <softitem />\n</div>\n`,
    'src/pages/app/+layout.tscl': "<script lang=\"ts\">\n  provide('menu', { id: 'app' })\n</script>\n<main><slot /></main>\n",
    'src/pages/app/index.tscl': `${imp('../../components/', 'menu-item')}<div><menuitem /></div>\n`,
  })
  expect(warnings(root)).toEqual([])
})

test("#864: a provider whose key can't be read (a typed key) around the use is silent", () => {
  const root = project({
    'src/components/keys.ts': "import { contextKey } from 'clarusjs/runtime'\nexport const menuKey = contextKey<{ id: string }>('menu')\n",
    'src/components/menu-item.tscl': ITEM,
    'src/components/typed-menu.tscl': "<script lang=\"ts\">\n  import { menuKey } from './keys.ts'\n  provide(menuKey, { id: 'm' })\n</script>\n<ul><slot /></ul>\n",
    'src/pages/index.tscl': `${imp('../components/', 'menu-item', 'typed-menu')}<typedmenu><menuitem /></typedmenu>\n`,
  })
  expect(warnings(root)).toEqual([])
})

test('#864: provide() is read from the script syntax: a comment inside the call counts, a call in a comment does not', () => {
  const root = project({
    'src/components/menu-item.tscl': ITEM,
    'src/components/spaced-menu.tscl': "<script lang=\"ts\">\n  provide /* the menu */ ('menu', { id: 'm' })\n</script>\n<ul><slot /></ul>\n",
    'src/components/fake-menu.tscl': "<script lang=\"ts\">\n  // provide('menu', { id: 'm' })\n  /* provide('menu', { id: 'm' }) */\n  const x = 1\n</script>\n<ul>{{ x }}<slot /></ul>\n",
    'src/pages/index.tscl': `${imp('../components/', 'menu-item', 'spaced-menu', 'fake-menu')}<div>\n  <spacedmenu><menuitem /></spacedmenu>\n  <fakemenu><menuitem /></fakemenu>\n</div>\n`,
  })
  expect(warnings(root).map((w) => `${w.line}:${w.column}`)).toEqual(['6:13'])
})

test('#864: a layout shared by routes with different config layouts is checked under each of them', () => {
  const root = project({
    'src/components/menu-item.tscl': ITEM,
    'src/layouts/menu.tscl': "<script lang=\"ts\">\n  provide('menu', { id: 'm' })\n</script>\n<main><slot /></main>\n",
    'src/pages/+layout.tscl': `${imp('../components/', 'menu-item')}<div><menuitem /><slot /></div>\n`,
    'src/pages/a.tscl': '<p>a</p>\n',
    'src/pages/b.tscl': '<p>b</p>\n',
  })
  const out = check({ root, typescript, lint: { 'multi-word-name': 'off' }, layouts: [{ layout: '/src/layouts/menu.tscl', include: ['/a'] }] }).diagnostics.filter((d) => d.code === 'context-provider')
  expect(out.map((w) => `${w.file}:${w.line}:${w.column}`)).toEqual(['src/pages/+layout.tscl:2:6'])
})

test('#864: a layout missing a context under two chains is said once', () => {
  const root = project({
    'src/layouts/x.tscl': '<main><slot /></main>\n',
    'src/layouts/y.tscl': '<main><slot /></main>\n',
    'src/pages/+layout.tscl': '@context menu: { id: string }\n<div>{{ menu.id }}<slot /></div>\n',
    'src/pages/a.tscl': '<p>a</p>\n',
    'src/pages/b.tscl': '<p>b</p>\n',
  })
  const out = check({ root, typescript, lint: { 'multi-word-name': 'off' }, layouts: [{ layout: '/src/layouts/x.tscl', include: ['/a'] }, { layout: '/src/layouts/y.tscl', include: ['/b'] }] }).diagnostics.filter((d) => d.code === 'context-provider')
  expect(out.map((w) => `${w.file}:${w.line}`)).toEqual(['src/pages/+layout.tscl:1'])
})

// #1749: a typed key (contextKey('menu'), a constant in a module both sides import) is read to its name, on both sides.
const KEYS = "import { contextKey } from 'clarusjs/runtime'\nexport const menuKey = contextKey<{ id: string }>('menu', { public: true })\nexport const otherKey = contextKey<{ id: string }>('other', { public: true })\n"
const KEYED_ITEM = "<script lang=\"ts\">\n  import { menuKey } from './keys.js'\n  const menu = defContext(menuKey)\n</script>\n<li>{{ menu.id }}</li>\n"
const keyedMenu = (key: string) => `<script lang="ts">\n  import { ${key} } from './keys'\n  provide(${key}, { id: 'm' })\n</script>\n<ul><slot /></ul>\n`

test('#1749: a reader through a typed key warns with the key\'s name where nothing provides it', () => {
  const root = project({
    'src/components/keys.ts': KEYS,
    'src/components/menu-item.tscl': KEYED_ITEM,
    'src/components/other-menu.tscl': keyedMenu('otherKey'),
    'src/pages/index.tscl': `${imp('../components/', 'menu-item', 'other-menu')}<div>\n  <menuitem />\n  <othermenu><menuitem /></othermenu>\n</div>\n`,
  })
  expect(warnings(root).map((w) => `${w.line}:${w.column} ${w.message}`)).toEqual([
    `4:3 <menuitem> reads context "menu" and nothing around it here provides it: put it inside a component that calls provide('menu', …), or give the read a default`,
    `5:14 <menuitem> reads context "menu" and nothing around it here provides it: put it inside a component that calls provide('menu', …), or give the read a default`,
  ])
})

test('#1749: a typed-key reader inside a provider of that key, by the key or by its name, is silent; so is a key check can\'t read', () => {
  const root = project({
    'src/components/keys.ts': KEYS,
    'src/components/menu-item.tscl': KEYED_ITEM,
    'src/components/far-item.tscl': "<script lang=\"ts\">\n  import { menuKey } from 'some-package'\n  const menu = defContext(menuKey)\n</script>\n<li>{{ menu.id }}</li>\n",
    'src/components/typed-menu.tscl': keyedMenu('menuKey'),
    'src/components/menu.tscl': MENU,
    'src/pages/index.tscl': `${imp('../components/', 'menu-item', 'far-item', 'typed-menu', 'menu')}<div>\n  <typedmenu><menuitem /></typedmenu>\n  <menu><menuitem /></menu>\n  <faritem />\n</div>\n`,
  })
  expect(warnings(root)).toEqual([])
})

test('#1749: an imported key is read through what its module exports: a same-named private constant there is not it', () => {
  const root = project({
    'src/components/remote.ts': "import { contextKey } from 'clarusjs/runtime'\nexport const remoteKey = contextKey<{ id: string }>('menu', { public: true })\n",
    'src/components/keys.ts': "import { contextKey } from 'clarusjs/runtime'\nconst menuKey = contextKey<{ id: string }>('other', { public: true })\nexport { remoteKey as menuKey } from './remote'\nexport const used = menuKey\n",
    'src/components/menu-item.tscl': KEYED_ITEM,
    'src/components/menu.tscl': MENU,
    'src/pages/index.tscl': `${imp('../components/', 'menu-item', 'menu')}<menu><menuitem /></menu>\n`,
  })
  expect(warnings(root)).toEqual([])
})

test('#1749: a keys.ts folder is read as its index.ts, and check does not stop at it', () => {
  const root = project({
    'src/components/keys.ts/index.ts': KEYS,
    'src/components/menu-item.tscl': KEYED_ITEM.replace('./keys.js', './keys.ts'),
    'src/pages/index.tscl': `${imp('../components/', 'menu-item')}<menuitem />\n`,
  })
  expect(warnings(root).map((w) => w.message)).toEqual([
    `<menuitem> reads context "menu" and nothing around it here provides it: put it inside a component that calls provide('menu', …), or give the read a default`,
  ])
})

const OTHER_ITEM = '@context other: { id: string }\n<li>{{ other.id }}</li>\n'

test('#1749: a provided key shadowed in a block is not read as the top-level one', () => {
  const root = project({
    'src/components/other-item.tscl': OTHER_ITEM,
    'src/components/inner-menu.tscl': "<script lang=\"ts\">\n  import { contextKey } from 'clarusjs/runtime'\n  const key = contextKey<{ id: string }>('menu')\n  {\n    const key = contextKey<{ id: string }>('other')\n    provide(key, { id: 'm' })\n  }\n</script>\n<ul><slot /></ul>\n",
    'src/pages/index.tscl': `${imp('../components/', 'other-item', 'inner-menu')}<innermenu><otheritem /></innermenu>\n`,
  })
  expect(warnings(root)).toEqual([])
})

const provider = (name: string) => `<script lang="ts">\n  provide('${name}', { id: 'm' })\n</script>\n<ul><slot /></ul>\n`

test("#1749: only clarusjs/runtime's contextKey names a key: a local function called contextKey does not", () => {
  const root = project({
    'src/components/keys.ts': "import { contextKey as makeKey } from 'clarusjs/runtime'\nconst contextKey = (_name: string) => makeKey<{ id: string }>('actual', { public: true })\nexport const menuKey = contextKey('label')\n",
    'src/components/menu-item.tscl': KEYED_ITEM,
    'src/components/actual.tscl': provider('actual'),
    'src/pages/index.tscl': `${imp('../components/', 'menu-item', 'actual')}<actual><menuitem /></actual>\n`,
  })
  expect(warnings(root)).toEqual([])
})

test('#2028: the warning names a component by its tag as written (kebab-case), not its import name', () => {
  const root = project({
    'src/components/menu-item.tscl': ITEM,
    'src/components/side-nav.tscl': "@import menuItem from './menu-item.tscl'\n<nav><menu-item /></nav>\n",
    'src/pages/index.tscl': "@import menuItem from '../components/menu-item.tscl'\n@import sideNav from '../components/side-nav.tscl'\n<div>\n  <menu-item />\n  <side-nav />\n</div>\n",
  })
  expect(warnings(root).map((w) => w.message.split(' and nothing')[0])).toEqual(['<menu-item> reads context "menu"', '<side-nav> reads context "menu" (through <menu-item>)'])
})

test('#2028 review: PascalCase and acronym import names give the tag as written', () => {
  const root = project({
    'src/components/menu-item.tscl': ITEM,
    'src/components/xml-viewer.tscl': "@import MenuItem from './menu-item.tscl'\n<nav><menu-item /></nav>\n",
    'src/pages/index.tscl': "@import MenuItem from '../components/menu-item.tscl'\n@import XMLViewer from '../components/xml-viewer.tscl'\n<div>\n  <menu-item />\n  <xml-viewer />\n</div>\n",
  })
  expect(warnings(root).map((w) => w.message.split(' and nothing')[0])).toEqual(['<menu-item> reads context "menu"', '<xml-viewer> reads context "menu" (through <menu-item>)'])
})
