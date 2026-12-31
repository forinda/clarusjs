// The lesson helpers in nav.ts.
import { expect, test } from 'vitest'
import { crumb, trail, groupOf, groupsOf, holds, isGroup, lessonOf, lessonLayoutOf, pager, sectionKey, topNav, drawerNav, type Section, type ThemeConfig, en, enWithin, say } from '../src/nav.ts'

test("#168: leave goes to the section's own page, or home when the section's link is one of its lessons", () => {
  const lessons = [{ title: 'A', href: '/learn/a' }, { title: 'B', href: '/learn/b' }]
  const section = (href: string): ThemeConfig => ({ brand: { text: 'x' }, sections: [{ key: 'tour', title: 'Learn', href, groups: [{ title: 'G', items: lessons }] }] satisfies Section[] })
  expect(lessonOf(section('/learn'), '/learn/b')).toMatchObject({ leave: '/learn', prev: '/learn/a', next: '', label: 'Learn · Lesson 2 of 2' })
  expect(lessonOf(section('/learn/a'), '/learn/b').leave).toBe('/')
  expect(lessonOf(section('/learn/a'), '/learn/a').leave).toBe('/')
  // A Learn section (config.learn) leads to its progress page.
  expect(lessonOf({ ...section('/learn/a'), learn: { section: 'tour', progress: '/learn/progress' } }, '/learn/a').leave).toBe('/learn/progress')
})

test('#658: lessonLayoutOf: frontmatter wins, then config, then split', () => {
  const config = (layout?: string) => ({ sections: [], learn: { section: 'learn', progress: '/learn/progress', ...(layout ? { layout } : {}) } }) as unknown as ThemeConfig
  expect(lessonLayoutOf(config('stacked'), { lessonLayout: 'split-reverse' })).toBe('split-reverse')
  expect(lessonLayoutOf(config('stacked'), { lessonLayout: 'stacked-reverse' })).toBe('stacked-reverse')
  expect(lessonLayoutOf(config('stacked'), { lessonLayout: 'sideways' })).toBe('stacked')
  expect(lessonLayoutOf(config('stacked'), undefined)).toBe('stacked')
  expect(lessonLayoutOf(config(), {})).toBe('split')
  expect(lessonLayoutOf({ sections: [] } as unknown as ThemeConfig, { lessonLayout: 'split' })).toBe('split')
})

test('#1353: course is the title of the group a lesson is in, empty outside every section', () => {
  const config: ThemeConfig = { brand: { text: 'x' }, sections: [{ key: 'learn', title: 'Learn', href: '/learn', groups: [{ title: 'First site', items: [{ title: 'A', href: '/learn/a' }] }, { title: 'More', items: [{ title: 'B', href: '/learn/b' }] }] }] }
  expect(lessonOf(config, '/learn/b').course).toBe('More')
  expect(lessonOf(config, '/elsewhere').course).toBe('')
})

test('#1354: the crumb names the section and the group, once when they have the same name', () => {
  const sections: Section[] = [
    { key: 'components', title: 'Components', href: '/components', groups: [{ title: 'Components', items: [{ title: 'Dialog', href: '/components/dialog' }] }] },
    { key: 'guide', title: 'Guide', href: '/guide', groups: [{ title: 'Templates', items: [{ title: 'Lists', href: '/guide/lists' }] }] },
  ]
  expect(crumb(sections, '/components/dialog')).toBe('Components')
  expect(crumb(sections, '/guide/lists')).toBe('Guide › Templates')
})

test("#1354: topNav puts sections that share a menu name in one entry, where the first of them is", () => {
  const s = (key: string, menu?: string): Section => ({ key, title: key, href: `/${key}`, groups: [], ...(menu ? { menu } : {}) })
  const sections = [s('learn'), s('guide', 'Docs'), s('sites', 'Docs'), s('repl'), s('api', 'Docs')]
  expect(topNav(sections).map((e) => [e.menu ?? '', e.sections.map((x) => x.key)])).toEqual([
    ['', ['learn']],
    ['Docs', ['guide', 'sites', 'api']],
    ['', ['repl']],
  ])
  // Without menus: one entry a section, as before.
  expect(topNav([s('a'), s('b')]).map((e) => e.sections[0]!.key)).toEqual(['a', 'b'])
})

// #1498: groups inside groups. The sidebar fixture: Guide › Database › Migrations › (Up, Down), then a page after it.
const nested: Section[] = [{
  key: 'guide', title: 'Guide', href: '/guide/start', groups: [
    { title: 'Basics', items: [{ title: 'Start', href: '/guide/start' }] },
    { title: 'Database', items: [
      { title: 'Overview', href: '/guide/db' },
      { title: 'Migrations', collapsed: true, items: [{ title: 'Up', href: '/guide/db/up' }, { title: 'Down', href: '/guide/db/down' }] },
      { title: 'Seeding', href: '/guide/db/seed' },
    ] },
  ],
}]

test('#1498: pages inside nested groups belong to their section, and prev/next walk the flattened order', () => {
  expect(sectionKey(nested, '/guide/db/down')).toBe('guide')
  expect(groupsOf(nested, '/guide/db/up').map((g) => g.title)).toEqual(['Basics', 'Database'])
  expect(pager(nested, '/guide/db').next.href).toBe('/guide/db/up')
  expect(pager(nested, '/guide/db/up')).toMatchObject({ prev: { href: '/guide/db' }, next: { href: '/guide/db/down' } })
  expect(pager(nested, '/guide/db/down').next.href).toBe('/guide/db/seed')
  expect(pager(nested, '/guide/db/seed').prev.href).toBe('/guide/db/down')
})

test('#1498: holds() finds a page at any depth: the current page\'s group chain', () => {
  const database = nested[0]!.groups[1]!
  const migrations = database.items[1]!
  expect(isGroup(migrations)).toBe(true)
  expect(isGroup(database.items[0]!)).toBe(false)
  expect(holds(database, '/guide/db/down')).toBe(true)
  expect(isGroup(migrations) && holds(migrations, '/guide/db/down')).toBe(true)
  expect(isGroup(migrations) && holds(migrations, '/guide/db/seed')).toBe(false)
  expect(crumb(nested, '/guide/db/up')).toBe('Guide › Database')
})

test('#1498: lessons in nested groups count, and their course is the top-level group', () => {
  const config: ThemeConfig = { brand: { text: 'x' }, sections: nested }
  expect(lessonOf(config, '/guide/db/up')).toMatchObject({ prev: '/guide/db', next: '/guide/db/down', total: 5, course: 'Database' })
})

test('#1192: groupOf gives the page\'s group (numbered from 1), its title, and the page\'s place in it', () => {
  const config: ThemeConfig = { brand: { text: 'x' }, sections: [{ key: 'book', title: 'Book', href: '/book', groups: [
    { title: 'Start', items: [{ title: 'A', href: '/a' }] },
    { title: 'Basics', items: [{ title: 'B', href: '/b' }, { title: 'More', items: [{ title: 'C', href: '/c' }, { title: 'D', href: '/d' }] }] },
  ] }] satisfies Section[] }
  expect(groupOf(config, '/c')).toEqual({ group: 2, title: 'Basics', page: 2, pages: 3 })
  expect(groupOf(config, '/a')).toEqual({ group: 1, title: 'Start', page: 1, pages: 1 })
  expect(groupOf(config, '/nowhere')).toBeUndefined()
})

test('#2142: an unlisted page under a sidebar item\'s path takes that item\'s section (the closest), by whole segments', () => {
  const sections: Section[] = [
    { key: 'guide', title: 'Guide', href: '/guide/intro', groups: [{ title: 'Start', items: [{ title: 'Home', href: '/' }, { title: 'Intro', href: '/guide/intro' }] }] },
    { key: 'reference', title: 'Reference', href: '/reference/a', groups: [{ title: 'Project', items: [{ title: 'Errors', href: '/errors' }, { title: 'Release notes', href: '/releases' }] }] },
    { key: 'more', title: 'More', href: '/more', groups: [{ title: 'Deep', items: [{ title: 'Deep notes', href: '/releases/archive' }] }] },
  ]
  expect(sectionKey(sections, '/errors/CL0003')).toBe('reference')
  expect(groupsOf(sections, '/errors/CL0003')).toBe(sections[1]!.groups)
  expect(sectionKey(sections, '/releases/0.30.0')).toBe('reference')
  expect(sectionKey(sections, '/releases/archive/old')).toBe('more') // the closest item wins
  expect(sectionKey(sections, '/errors-x')).toBe('') // a whole segment, not a prefix of one
  expect(sectionKey(sections, '/elsewhere')).toBe('') // a root item ('/') is no one's parent
  expect(sectionKey(sections, '/errors')).toBe('reference')
})

test('#1685: a page no sidebar item links to falls back to the section named by its first path segment, with no pager', () => {
  const sections: Section[] = [
    { key: 'guide', title: 'Guide', href: '/guide/intro', groups: [{ title: 'Start', items: [{ title: 'Intro', href: '/guide/intro' }, { title: 'Next', href: '/guide/next' }] }] },
    { key: 'api', title: 'API', href: '/api/one', groups: [{ title: 'All', items: [{ title: 'One', href: '/api/one' }] }] },
  ]
  expect(sectionKey(sections, '/guide/old-migration')).toBe('guide')
  expect(groupsOf(sections, '/guide/old-migration')).toBe(sections[0]!.groups)
  expect(sectionKey(sections, '/elsewhere/page')).toBe('') // no section by that name
  expect(sectionKey(sections, '/guide')).toBe('guide')
  // Not in the list: no previous or next page, and no lesson number
  expect(pager(sections, '/guide/old-migration')).toEqual({ prev: { title: '', href: '' }, next: { title: '', href: '' } })
  const config: ThemeConfig = { brand: { text: 'x' }, sections }
  expect(lessonOf(config, '/guide/old-migration')).toMatchObject({ prev: '', next: '', label: '', total: 0 }) // total 0: the lesson layout shows no "Lesson N of M"
  expect(crumb(sections, '/guide/old-migration')).toBe('')
})

// #1671: the theme's own English labels say so on a site in another language; on an English one they add nothing
test('#1671: en(config) is "en" for the theme\'s labels only when the site is not in English', () => {
  expect([undefined, 'en', 'en-GB', 'EN-us', 'fr', 'sw-KE', 'eno'].map((lang) => en({ lang } as never))).toEqual([undefined, undefined, undefined, undefined, 'en', 'en', 'en'])
})

test('#1671: say() gives the site\'s label, else the English one, with its {names} filled', () => {
  expect(say(undefined, 'onThisPage')).toBe('On this page')
  expect(say({ labels: { onThisPage: 'Sur cette page' } }, 'onThisPage')).toBe('Sur cette page')
  expect(say({}, 'results', { n: 3 })).toBe('3 results')
  expect(say({ labels: { noResults: 'Aucun résultat pour « {query} »' } }, 'noResults', { query: 'x' })).toBe('Aucun résultat pour « x »')
  expect(en({ lang: 'fr', labels: { search: 'Rechercher' } }, 'search')).toBeUndefined()
  expect(en({ lang: 'fr', labels: { search: 'Rechercher' } }, 'copy')).toBe('en')
})

// #1730 review: text inside an element marked English (its own label untranslated) names its own language
test('#1671: enWithin() gives a translated label inside an English-marked element the site\'s language', () => {
  const fr = { lang: 'fr', labels: { lightThemeSwitch: 'Thème clair (passer au sombre)' } }
  expect(enWithin(fr, 'lightThemeSwitch', 'lightTheme')).toBe('fr') // the button is lang="en" (its title isn't translated)
  expect(enWithin(fr, 'darkThemeSwitch', 'darkTheme')).toBe('en') // neither translated: English
  expect(enWithin({ lang: 'fr', labels: { lightTheme: 'Thème clair' } }, 'lightThemeSwitch', 'lightTheme')).toBe('en')
  expect(enWithin({ lang: 'fr', labels: { lightTheme: 'a', lightThemeSwitch: 'b' } }, 'lightThemeSwitch', 'lightTheme')).toBeUndefined() // inherits French
  expect(enWithin(undefined, 'lightThemeSwitch', 'lightTheme')).toBeUndefined()
})

test('trail: the crumb as links for a BreadcrumbList: the section, the group (at its first page), the page; one link per address', () => {
  const sections: Section[] = [
    { key: 'guide', title: 'Guide', href: '/guide', groups: [{ title: 'Templates', items: [{ title: 'Lists', href: '/guide/lists' }, { title: 'Slots', href: '/guide/slots' }] }] },
    { key: 'components', title: 'Components', href: '/components/dialog', groups: [{ title: 'Components', items: [{ title: 'Dialog', href: '/components/dialog' }, { title: 'Menu', href: '/components/menu' }] }] },
  ]
  expect(trail(sections, '/guide/slots', 'Slots')).toEqual([{ name: 'Guide', href: '/guide' }, { name: 'Templates', href: '/guide/lists' }, { name: 'Slots', href: '/guide/slots' }])
  // The group's first page is this page: it's named once, as the page
  expect(trail(sections, '/guide/lists', 'Lists')).toEqual([{ name: 'Guide', href: '/guide' }, { name: 'Lists', href: '/guide/lists' }])
  // A group named as its section is left out, as in the crumb; the section's own page has no trail
  expect(trail(sections, '/components/menu', 'Menu')).toEqual([{ name: 'Components', href: '/components/dialog' }, { name: 'Menu', href: '/components/menu' }])
  expect(trail(sections, '/components/dialog', 'Dialog')).toEqual([])
  expect(trail(sections, '/elsewhere', 'X')).toEqual([])
  // The section's own page, wherever the sidebar lists it, has none; a group's first page is past empty groups (#1886 review)
  const home: Section[] = [{ key: 'g', title: 'Guide', href: '/g/home', groups: [{ title: 'Start', items: [{ title: 'Intro', href: '/g/intro' }, { title: 'Home', href: '/g/home' }] }] }]
  expect(trail(home, '/g/home', 'Home')).toEqual([])
  const nested: Section[] = [{ key: 'g', title: 'Guide', href: '/g', groups: [{ title: 'Start', items: [{ title: 'Empty', items: [] }, { title: 'Intro', href: '/g/intro' }, { title: 'End', href: '/g/end' }] }] }]
  expect(trail(nested, '/g/end', 'End')).toEqual([{ name: 'Guide', href: '/g' }, { name: 'Start', href: '/g/intro' }, { name: 'End', href: '/g/end' }])
  // A group starting at the section's page: the section stands for it
  expect(trail([{ key: 'g', title: 'Guide', href: '/g/a', groups: [{ title: 'Basics', items: [{ title: 'A', href: '/g/a' }, { title: 'B', href: '/g/b' }] }] }], '/g/b', 'B')).toEqual([{ name: 'Guide', href: '/g/a' }, { name: 'B', href: '/g/b' }])
})

test('#1983: drawerNav lists the header entries the switch lacks (a menu as a group), then links; each address once', () => {
  const sec = (key: string, extra: Partial<Section> = {}): Section => ({ key, title: key[0]!.toUpperCase() + key.slice(1), href: `/${key}`, groups: [], ...extra })
  const nav = drawerNav({
    sections: [sec('learn'), sec('guide', { menu: 'Docs' }), sec('reference', { menu: 'Docs', switch: false }), sec('components', { menu: 'Docs', switch: false }), sec('repl', { switch: false })],
    links: [{ label: 'UI', href: 'https://ui.x' }],
    menuLinks: [{ label: 'Reference', href: '/reference' }, { label: 'Releases', href: '/releases' }, { label: 'UI', href: 'https://ui.x' }],
    social: [{ label: 'GitHub', href: 'https://github.com/x', icon: 'github' }],
  }, '/components/x')
  expect(nav).toEqual({
    menus: [{ title: 'Docs', open: true, links: [{ label: 'Reference', href: '/reference' }, { label: 'Components', href: '/components' }] }],
    links: [{ label: 'Repl', href: '/repl' }, { label: 'UI', href: 'https://ui.x' }, { label: 'Releases', href: '/releases' }, { label: 'GitHub', href: 'https://github.com/x' }],
  })
})
