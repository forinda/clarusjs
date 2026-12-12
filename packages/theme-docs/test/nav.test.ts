// The lesson helpers in nav.ts.
import { expect, test } from 'vitest'
import { crumb, topNav, lessonOf, lessonLayoutOf, type Section, type ThemeConfig } from '../src/nav.ts'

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
